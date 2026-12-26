-- ═══════════════════════════════════════════════════════════════════════════
--  B2 — إدارة العاملين · قفل الحساب · كلمة المرور
--
--  ما يضيفه هذا الترحيل:
--   1) profiles.active        — إيقاف/تفعيل حساب بلا حذفه (قفل الكونت)
--   2) my_role()              — تُرجع null للحساب الموقوف ⇒ كل سياسات RLS تُغلَق
--                                تلقائيًا على الموقوف (لوحات · مخزون · فواتير)
--   3) guard_profile_privileges — منع تصعيد الصلاحيات من داخل التطبيق:
--                                لا أحد يفعّل نفسه بعد الإيقاف، ولا يغيّر دوره،
--                                ولا يوقف نفسه بيده (حتى لا يُغلق المدير بابه).
--   4) admin_set_profile()    — المسار الرسمي الوحيد لتغيير الدور/الإيقاف،
--                                محميّ بـ«لا تعطّل آخر مدير نشط» + سطر audit_log.
--   5) admin_profiles_with_email() — قائمة الفريق بإيميلاتهم (للمدير فقط)
--                                ⚠️ بلا هذا لا يمكن إرسال رابط إعادة تعيين كلمة مرور،
--                                لأن profiles لا تحمل الإيميل (الإيميل في auth.users).
--   6) login_gate()           — يرفض الحساب الموقوف قبل أي محاولة دخول.
--
--  كلمة المرور: لا يراها ولا يكتبها أحد — لا service_role ولا Edge Function.
--  المدير يرسل رابطًا، والعامل يعيّن كلمته بنفسه (resetPasswordForEmail).
--
--  آمن للتشغيل المتكرر (if not exists / create or replace / drop … if exists).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1) عمود الإيقاف ──────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists active boolean not null default true;

comment on column public.profiles.active is
  'false = الحساب موقوف (لا صلاحيات ولا دخول) — القفل الناعم بدل الحذف';

-- ── 2) الدور: الموقوف لا دور له ─────────────────────────────────────────
create or replace function public.my_role()
returns text language sql security definer stable set search_path = ''
as $$
  select role from public.profiles where id = auth.uid() and active
$$;

revoke execute on function public.my_role() from public;
revoke execute on function public.my_role() from anon;
grant  execute on function public.my_role() to authenticated;

-- is_staff/is_manager تُبنى على my_role() ⇒ صارت تحترم الإيقاف تلقائيًا.
-- نعيد تعريفهما فقط لتوضيح الاعتماد (لا تغيير في السلوك).
create or replace function public.is_staff()
returns boolean language sql security definer stable set search_path = ''
as $$
  select coalesce(public.my_role() in ('admin','worker'), false)
$$;

create or replace function public.is_manager()
returns boolean language sql security definer stable set search_path = ''
as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

revoke execute on function public.is_staff()   from public;
revoke execute on function public.is_manager() from public;
grant  execute on function public.is_staff()   to authenticated;
grant  execute on function public.is_manager() to authenticated;

-- ── 3) حارس الصلاحيات المهيّأة (role + active) ──────────────────────────
--  • service_role: مسار إداري موثوق (كأي إصلاح من SQL Editor)
--  • app.allow_profile_priv = 'on': علامة داخلية تُرفع من admin_set_profile()
--    فقط (لا تُعرَّض لأي عميل: PostgREST لا ينفّذ SQL حرًّا، ولا توجد دالة عامة
--    تُرفعها) — تمنع الحلقة اللانهائية بين الحارس والدالة الرسمية.
--  • مدير مسجّل: مسموح (لكن admin_set_profile هي الموصى بها لأنها تمنع فقدان
--    آخر مدير وتكتب audit_log).
--  • كل ما دون ذلك: مرفوض — بما فيه العامل الذي يحاول تفعيل نفسه.
create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- لا تغيير في Privileges ⇒ لا شأن لنا
  if new.role is not distinct from old.role
     and new.active is not distinct from old.active then
    return new;
  end if;

  -- مسار إداري موثوق: service_role أو SQL مباشر (بلا JWT ⇒ auth.uid() فارغ).
  -- RLS على profiles تحمي هذا المسار أصلًا: لا كتابة إلا لمدير.
  if auth.role() = 'service_role' or auth.uid() is null then
    return new;
  end if;

  if current_setting('app.allow_profile_priv', true) = 'on' then
    return new;
  end if;

  if public.my_role() = 'admin' then
    -- المدير لا يوقف نفسه من هنا (وإلا أغلق بابه بيده)
    if new.id = auth.uid() and new.active is false and old.active is true then
      raise exception 'لا يمكنك إيقاف حسابك بنفسك — استخدم حساب مدير آخر'
        using errcode = '42501';
    end if;
    return new;
  end if;

  raise exception 'تغيير حالة الحساب أو دوره يتطلب مديرًا'
    using errcode = '42501';
end $$;

drop trigger if exists trg_profiles_guard_privileges on public.profiles;
create trigger trg_profiles_guard_privileges
  before update on public.profiles
  for each row execute function public.guard_profile_privileges();

comment on function public.guard_profile_privileges() is
  'B2: يمنع العامل/العميل من تفعيل نفسه أو تغيير دوره؛ الإيقاف الذاتي للمدير ممنوع أيضًا';

-- ── 4) المسار الرسمي: تغيير دور/إيقاف حساب ─────────────────────────────
create or replace function public.admin_set_profile(
  p_id     uuid,
  p_role   text    default null,
  p_active boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before  public.profiles;
  v_others  int;
  v_after   public.profiles;
  v_role    text := nullif(trim(coalesce(p_role, '')), '');
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'يتطلب حساب مدير' using errcode = '42501';
  end if;

  select * into v_before from public.profiles where id = p_id;
  if v_before.id is null then
    raise exception 'الحساب غير موجود' using errcode = 'P0002';
  end if;

  if v_role is not null and v_role not in ('admin','worker','customer') then
    raise exception 'دور غير معروف: %', v_role using errcode = '22023';
  end if;

  -- الحماية الأهم: لا تفقد آخر مدير نشط (لا بتخفيض ولا بإيقاف)
  if v_before.role = 'admin' and v_before.active
     and (coalesce(v_role, 'admin') <> 'admin' or p_active is false) then
    select count(*) into v_others
      from public.profiles
     where role = 'admin' and active and id <> p_id;
    if v_others = 0 then
      raise exception 'لا يمكن إيقاف أو تخفيض آخر مدير نشط' using errcode = '42501';
    end if;
  end if;

  -- رفع العلامة الداخلية ليمرّ التحديث من الحارس أعلاه
  perform set_config('app.allow_profile_priv', 'on', true);

  update public.profiles
     set role   = coalesce(v_role, role),
         active = coalesce(p_active, active)
   where id = p_id
  returning * into v_after;

  perform set_config('app.allow_profile_priv', 'off', true);

  insert into public.audit_log (user_id, action, details)
  values (auth.uid(), 'تعديل صلاحيات حساب',
          format('الهدف=%s · الدور: %s→%s · الحالة: %s→%s',
                 v_before.username, v_before.role, v_after.role,
                 case when v_before.active then 'نشط' else 'موقوف' end,
                 case when v_after.active  then 'نشط' else 'موقوف' end));

  return jsonb_build_object(
    'id', v_after.id, 'username', v_after.username,
    'role', v_after.role, 'active', v_after.active
  );
end $$;

revoke execute on function public.admin_set_profile(uuid, text, boolean) from public;
revoke execute on function public.admin_set_profile(uuid, text, boolean) from anon;
grant  execute on function public.admin_set_profile(uuid, text, boolean) to authenticated;

comment on function public.admin_set_profile(uuid, text, boolean) is
  'B2: المسار الرسمي لإيقاف/تفعيل حساب أو تغيير دوره — مدير فقط + audit_log + حماية آخر مدير';

-- ── 5) قائمة الفريق مع الإيميلات (لإرسال رابط إعادة تعيين كلمة المرور) ──
create or replace function public.admin_profiles_with_email()
returns table (
  id uuid, username text, display_name text, role text,
  active boolean, email text, created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'يتطلب حساب مدير' using errcode = '42501';
  end if;

  return query
    select p.id, p.username, p.display_name, p.role, p.active,
           u.email::text, p.created_at
      from public.profiles p
      left join auth.users u on u.id = p.id
     order by (p.role = 'admin') desc, (p.role = 'worker') desc, p.created_at;
end $$;

revoke execute on function public.admin_profiles_with_email() from public;
revoke execute on function public.admin_profiles_with_email() from anon;
grant  execute on function public.admin_profiles_with_email() to authenticated;

comment on function public.admin_profiles_with_email() is
  'B2: مدير فقط — قائمة الحسابات بإيميلاتها (الإيميل يعيش في auth.users لا في profiles)';

-- ── 6) login_gate: لا دخول لحساب موقوف ──────────────────────────────────
create or replace function public.login_gate(p_username text, p_device text default 'unknown')
returns table (allowed boolean, locked_seconds int, attempts_left int, scope text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash     text := md5(lower(trim(coalesce(p_username, ''))));
  v_device   text := coalesce(nullif(trim(p_device), ''), 'unknown');
  v_ip       text;
  v_fails    int;
  v_locks    int;
  v_dev      int;
  v_ipc      int;
  v_lock     int := 0;
  v_active   boolean;
begin
  begin
    v_ip := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1);
    v_ip := nullif(trim(v_ip), '');
  exception when others then v_ip := null;
  end;

  -- 🔒 B2: حساب موقوف يُرفض قبل أي محاولة (بالإيميل أو اسم المستخدم)
  begin
    select p.active into v_active
      from public.profiles p
      left join auth.users u on u.id = p.id
     where lower(coalesce(p.username, '')) = lower(trim(p_username))
        or lower(coalesce(u.email, ''))      = lower(trim(p_username))
     limit 1;
    if v_active is false then
      return query select false, 0, 0, 'disabled'::text;
      return;
    end if;
  exception when others then null;  -- لا نُسقط الدخول لو تعذّر الفحص
  end;

  -- محاولات فاشلة متتالية لنفس الاسم
  select count(*) into v_fails
    from public.login_attempts a
   where a.username_hash = v_hash
     and not a.success
     and a.created_at > now() - interval '15 minutes';

  -- كم مرة قُفل هذا الاسم خلال يوم (لتضاعف مدة القفل)
  select count(*) into v_locks
    from (
      select date_trunc('hour', a.created_at) as h
        from public.login_attempts a
       where a.username_hash = v_hash and not a.success
       group by 1
      having count(*) >= 5
    ) q;

  -- محاولات الجهاز وعنوان IP (تحدّ من تخمين أسماء مستخدمين كثيرة)
  select count(*) into v_dev
    from public.login_attempts a
   where a.device_id = v_device and not a.success and a.created_at > now() - interval '15 minutes';
  select count(*) into v_ipc
    from public.login_attempts a
   where v_ip is not null and a.ip = v_ip and not a.success and a.created_at > now() - interval '15 minutes';

  if v_ipc >= 40 then
    return query select false, 1800, 0, 'ip'::text;
    return;
  end if;
  if v_dev >= 15 then
    return query select false, 900, 0, 'device'::text;
    return;
  end if;
  if v_fails >= 5 then
    v_lock := 300 * greatest(1, power(2, least(v_locks, 4))::int);
    return query select false, v_lock, 0, 'username'::text;
    return;
  end if;

  return query select true, 0, greatest(0, 5 - v_fails), 'none'::text;
end $$;

-- login_gate يبقى متاحًا للمجهول بالتصميم (يُنادى قبل تسجيل الدخول)
grant execute on function public.login_gate(text, text) to anon, authenticated;

-- ── تحقق سريع (اختياري) ─────────────────────────────────────────────────
-- select username, role, active from public.profiles order by role, created_at;
-- select public.admin_profiles_with_email();
