-- ═══════════════════════════════════════════════════════════════════════════
--  A1 — أكواد الخصم الحقيقية (بدل كوبون واحد في الإعدادات)
--
--  المشكلة قبل هذا الترحيل: الكوبون كان مفتاحين في `settings`
--  (`coupon_code` · `coupon_pct`) ⇒ كود واحد فقط، بلا حد استخدام، بلا تاريخ
--  انتهاء، بلا حد أدنى للطلب، ولا عدّاد لكم مرة استُخدم. والخصم يُحسب في المتصفح
--  ثم يُرسل كرقم في الحمولة (والسيرفر يعيد حسابه، لكن بلا أي سياسة).
--
--  بعد الترحيل:
--    · جدول `coupons`       — أكواد بلا حد: نسبة/مبلغ · حد أدنى · حد استخدام كلي ·
--                             حد لكل عميل · بداية/نهاية · إيقاف فوري · ملاحظة.
--    · جدول `coupon_redemptions` — كل استخدام مربوط بفاتورته ورقم العميل
--                             (وهو ما يجعل «حد الاستخدام لكل عميل» ممكنًا وأصلًا للتقارير).
--    · `coupon_check()`     — فحص للعرض فقط (لا يستهلك): يستخدمه المتجر ليعطي
--                             العميل نتيجة فورية، وللمدير ليرى أثر الكود.
--    · `coupon_redeem_prepare()` — الاستهلاك الفعلي، داخلي فقط (لا يُنادى من عميل)،
--                             يُقفل صف الكود بـFOR UPDATE ⇒ طلبان في نفس اللحظة
--                             لا يتجاوزان الحد (اختبار التزامن في البوابة).
--    · `admin_coupon_*`     — إدارة من اللوحة (مدير فقط + audit_log).
--    · `place_store_order`  — صار يستخدم الجدول، ويبقى متوافقًا مع الكوبون القديم
--                             في الإعدادات (احتياطًا فقط)، ويُثبّت الاستلام من المحل
--                             والدفع عند الاستلام على السيرفر (لا يقبلهما العميل كخيار).
--
--  آمن للتشغيل المتكرر.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1) الأكواد ───────────────────────────────────────────────────────────
create table if not exists public.coupons (
  id            bigint generated always as identity primary key,
  code          text not null unique,
  kind          text not null default 'percent' check (kind in ('percent','amount')),
  value         numeric(12,2) not null check (value > 0),
  min_subtotal  numeric(12,2) not null default 0 check (min_subtotal >= 0),
  max_uses      int check (max_uses is null or max_uses > 0),
  max_uses_per_customer int check (max_uses_per_customer is null or max_uses_per_customer > 0),
  used_count    int not null default 0 check (used_count >= 0),
  starts_at     timestamptz not null default now(),
  expires_at    timestamptz,
  active        boolean not null default true,
  note          text,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint coupons_code_upper check (code = upper(btrim(code))),
  constraint coupons_code_len   check (char_length(code) between 3 and 32),
  constraint coupons_pct_range  check (kind <> 'percent' or value <= 100),
  constraint coupons_window     check (expires_at is null or expires_at > starts_at)
);
create index if not exists idx_coupons_active on public.coupons(active) where active;

comment on table public.coupons is
  'A1: أكواد خصم بحدود — نسبة أو مبلغ · حد أدنى · حد كلي · حد لكل عميل · نافذة زمنية';

-- ── 2) سجل الاستخدام ─────────────────────────────────────────────────────
create table if not exists public.coupon_redemptions (
  id          bigint generated always as identity primary key,
  coupon_id   bigint not null references public.coupons(id) on delete cascade,
  invoice_id  bigint references public.invoices(id) on delete set null,
  phone       text,
  user_id     uuid references public.profiles(id) on delete set null,
  subtotal    numeric(12,2) not null default 0,
  discount    numeric(12,2) not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists idx_coupon_red_coupon on public.coupon_redemptions(coupon_id);
create index if not exists idx_coupon_red_phone  on public.coupon_redemptions(phone);

comment on table public.coupon_redemptions is
  'A1: كل استخدام كود مربوط بفاتورته ورقم العميل — أساس حد الاستخدام وتقارير الأكواد';

-- ── 3) RLS: المدير يكتب · الفريق يقرأ · العميل لا يرى الجدول ─────────────
alter table public.coupons            enable row level security;
alter table public.coupon_redemptions enable row level security;

drop policy if exists "coupons_read"  on public.coupons;
create policy "coupons_read" on public.coupons
  for select using (public.is_staff());

drop policy if exists "coupons_write" on public.coupons;
create policy "coupons_write" on public.coupons
  for all using (public.is_manager()) with check (public.is_manager());

drop policy if exists "coupon_red_read" on public.coupon_redemptions;
create policy "coupon_red_read" on public.coupon_redemptions
  for select using (public.is_manager());

-- لا سياسة كتابة على السجلات: الاستهلاك يمر من coupon_redeem_prepare (definer) فقط

-- ── 4) updated_at ────────────────────────────────────────────────────────
create or replace function public.touch_coupons()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_coupons_touch on public.coupons;
create trigger trg_coupons_touch
  before update on public.coupons
  for each row execute function public.touch_coupons();

-- ── 5) فحص للعرض (لا يستهلك) — متاح للزائر ليعرف الخصم قبل الإرسال ──────
create or replace function public.coupon_check(
  p_code     text,
  p_subtotal numeric,
  p_phone    text default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_code  text := upper(btrim(coalesce(p_code, '')));
  v_sub   numeric := greatest(coalesce(p_subtotal, 0), 0);
  v_c     public.coupons;
  v_uses  int;
  v_disc  numeric(12,2);
begin
  if v_code = '' then
    return jsonb_build_object('ok', false, 'reason', 'اكتب كود الخصم');
  end if;

  select * into v_c from public.coupons where code = v_code;
  if v_c.id is null then
    return jsonb_build_object('ok', false, 'code', v_code, 'reason', 'الكود غير موجود');
  end if;
  if not v_c.active then
    return jsonb_build_object('ok', false, 'code', v_code, 'reason', 'الكود موقوف حاليًا');
  end if;
  if now() < v_c.starts_at then
    return jsonb_build_object('ok', false, 'code', v_code, 'reason', 'الكود لم يبدأ بعد');
  end if;
  if v_c.expires_at is not null and now() > v_c.expires_at then
    return jsonb_build_object('ok', false, 'code', v_code, 'reason', 'انتهت صلاحية الكود');
  end if;
  if v_c.max_uses is not null and v_c.used_count >= v_c.max_uses then
    return jsonb_build_object('ok', false, 'code', v_code, 'reason', 'الكود استُنفد (وصل حد الاستخدام)');
  end if;
  if v_sub < v_c.min_subtotal then
    return jsonb_build_object('ok', false, 'code', v_code,
      'reason', 'الكود يحتاج طلبًا بـ' || v_c.min_subtotal || ' ج.م على الأقل');
  end if;

  if v_c.max_uses_per_customer is not null and coalesce(btrim(p_phone), '') <> '' then
    select count(*) into v_uses
      from public.coupon_redemptions r
     where r.coupon_id = v_c.id
       and r.phone = regexp_replace(p_phone, '[^0-9]', '', 'g');
    if v_uses >= v_c.max_uses_per_customer then
      return jsonb_build_object('ok', false, 'code', v_code, 'reason', 'استخدمت هذا الكود قبل كده');
    end if;
  end if;

  v_disc := case when v_c.kind = 'percent'
                 then round(v_sub * v_c.value / 100.0, 2)
                 else least(v_c.value, v_sub) end;

  return jsonb_build_object(
    'ok', true, 'code', v_c.code, 'kind', v_c.kind, 'value', v_c.value,
    -- الخصم لا يتجاوز المجموع الفرعي ولا يكون سالبًا
    'discount', least(greatest(coalesce(v_disc, 0), 0), v_sub),
    'min_subtotal', v_c.min_subtotal
  );
end $$;

revoke execute on function public.coupon_check(text, numeric, text) from public;
grant  execute on function public.coupon_check(text, numeric, text) to anon, authenticated;

-- ── 6) الاستهلاك الفعلي (داخلي فقط — لا يُنادى من أي عميل) ───────────────
create or replace function public.coupon_redeem_prepare(
  p_code     text,
  p_subtotal numeric,
  p_phone    text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_c    public.coupons;
  v_chk  jsonb;
begin
  if v_code = '' then
    return jsonb_build_object('ok', false, 'reason', 'بلا كود');
  end if;

  -- 🔒 القفل هنا هو ما يمنع تجاوز الحد عند طلبين متزامنين
  select * into v_c from public.coupons where code = v_code for update;
  if v_c.id is null then
    return jsonb_build_object('ok', false, 'reason', 'الكود غير موجود');
  end if;

  v_chk := public.coupon_check(v_code, p_subtotal, p_phone);
  if not (v_chk->>'ok')::boolean then
    return v_chk;
  end if;

  update public.coupons
     set used_count = used_count + 1
   where id = v_c.id;

  return v_chk || jsonb_build_object('id', v_c.id);
end $$;

revoke execute on function public.coupon_redeem_prepare(text, numeric, text) from public;
revoke execute on function public.coupon_redeem_prepare(text, numeric, text) from anon;
revoke execute on function public.coupon_redeem_prepare(text, numeric, text) from authenticated;

-- ── 7) إدارة الأكواد من اللوحة (مدير فقط) ────────────────────────────────
create or replace function public.admin_coupons()
returns table (
  id bigint, code text, kind text, value numeric, min_subtotal numeric,
  max_uses int, max_uses_per_customer int, used_count int,
  starts_at timestamptz, expires_at timestamptz, active boolean, note text,
  redemptions int, discount_total numeric, created_at timestamptz
)
language plpgsql security definer set search_path = ''
as $$
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'يتطلب حساب مدير' using errcode = '42501';
  end if;

  return query
    select c.id, c.code, c.kind, c.value, c.min_subtotal,
           c.max_uses, c.max_uses_per_customer, c.used_count,
           c.starts_at, c.expires_at, c.active, c.note,
           coalesce(r.n, 0)::int, coalesce(r.total, 0),
           c.created_at
      from public.coupons c
      left join (
        select coupon_id, count(*) n, sum(discount) total
          from public.coupon_redemptions group by coupon_id
      ) r on r.coupon_id = c.id
     order by c.active desc, c.created_at desc;
end $$;

create or replace function public.admin_coupon_upsert(
  p_id      bigint default null,
  p_code    text   default null,
  p_kind    text   default 'percent',
  p_value   numeric default null,
  p_min_subtotal numeric default 0,
  p_max_uses int default null,
  p_max_uses_per_customer int default null,
  p_expires_at timestamptz default null,
  p_note    text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_kind text := lower(btrim(coalesce(p_kind, 'percent')));
  v_row  public.coupons;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'يتطلب حساب مدير' using errcode = '42501';
  end if;
  if char_length(v_code) < 3 then
    raise exception 'الكود 3 أحرف على الأقل' using errcode = '22023';
  end if;
  if p_value is null or p_value <= 0 then
    raise exception 'قيمة الخصم لازم تكون أكبر من صفر' using errcode = '22023';
  end if;
  if v_kind not in ('percent','amount') then
    raise exception 'نوع الخصم غير معروف' using errcode = '22023';
  end if;
  if v_kind = 'percent' and p_value > 100 then
    raise exception 'نسبة الخصم لا تتجاوز 100%%' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.coupons (code, kind, value, min_subtotal, max_uses,
                                max_uses_per_customer, expires_at, note, created_by)
    values (v_code, v_kind, p_value, coalesce(p_min_subtotal, 0), p_max_uses,
            p_max_uses_per_customer, p_expires_at, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
    returning * into v_row;
  else
    update public.coupons
       set code = v_code, kind = v_kind, value = p_value,
           min_subtotal = coalesce(p_min_subtotal, 0),
           max_uses = p_max_uses,
           max_uses_per_customer = p_max_uses_per_customer,
           expires_at = p_expires_at,
           note = nullif(btrim(coalesce(p_note, '')), '')
     where id = p_id
    returning * into v_row;
    if v_row.id is null then
      raise exception 'الكود غير موجود' using errcode = 'P0002';
    end if;
  end if;

  insert into public.audit_log (user_id, action, details)
  values (auth.uid(), case when p_id is null then 'إنشاء كود خصم' else 'تعديل كود خصم' end,
          v_row.code || ' · ' || v_row.kind || ' ' || v_row.value ||
          coalesce(' · حد ' || v_row.max_uses, '') ||
          coalesce(' · ينتهي ' || to_char(v_row.expires_at, 'YYYY-MM-DD'), ''));

  return jsonb_build_object('id', v_row.id, 'code', v_row.code,
                            'kind', v_row.kind, 'value', v_row.value,
                            'active', v_row.active);
end $$;

create or replace function public.admin_coupon_toggle(p_id bigint, p_active boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_row public.coupons;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'يتطلب حساب مدير' using errcode = '42501';
  end if;
  update public.coupons set active = coalesce(p_active, not active)
   where id = p_id returning * into v_row;
  if v_row.id is null then
    raise exception 'الكود غير موجود' using errcode = 'P0002';
  end if;
  insert into public.audit_log (user_id, action, details)
  values (auth.uid(), case when v_row.active then 'تفعيل كود خصم' else 'إيقاف كود خصم' end, v_row.code);
  return jsonb_build_object('id', v_row.id, 'active', v_row.active);
end $$;

create or replace function public.admin_coupon_delete(p_id bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_code text;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'يتطلب حساب مدير' using errcode = '42501';
  end if;
  delete from public.coupons where id = p_id returning code into v_code;
  if v_code is null then
    raise exception 'الكود غير موجود' using errcode = 'P0002';
  end if;
  insert into public.audit_log (user_id, action, details) values (auth.uid(), 'حذف كود خصم', v_code);
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

revoke execute on function public.admin_coupons() from public;
revoke execute on function public.admin_coupons() from anon;
grant  execute on function public.admin_coupons() to authenticated;

revoke execute on function public.admin_coupon_upsert(bigint, text, text, numeric, numeric, int, int, timestamptz, text) from public;
revoke execute on function public.admin_coupon_upsert(bigint, text, text, numeric, numeric, int, int, timestamptz, text) from anon;
grant  execute on function public.admin_coupon_upsert(bigint, text, text, numeric, numeric, int, int, timestamptz, text) to authenticated;

revoke execute on function public.admin_coupon_toggle(bigint, boolean) from public;
revoke execute on function public.admin_coupon_toggle(bigint, boolean) from anon;
grant  execute on function public.admin_coupon_toggle(bigint, boolean) to authenticated;

revoke execute on function public.admin_coupon_delete(bigint) from public;
revoke execute on function public.admin_coupon_delete(bigint) from anon;
grant  execute on function public.admin_coupon_delete(bigint) to authenticated;

-- ── 8) تقرير Muse: مبيعات اليوم + جرد المخزون + أثر الأكواد ──────────────
--     (هذا ما يقرأه الوكيل ليُجيب «مبيعات اليوم» و«كم منتج في المخزن»)
create or replace function public.muse_report(p_day date default current_date)
returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
declare
  v_sales jsonb;
  v_stock jsonb;
  v_coupons jsonb;
begin
  if not public.is_staff() then
    raise exception 'يتطلب حساب عامل أو مدير' using errcode = '42501';
  end if;

  select jsonb_build_object(
           'orders', count(*),
           'items_sold', coalesce(sum((select sum(ii.qty) from public.invoice_items ii where ii.invoice_id = i.id)), 0),
           'subtotal', coalesce(sum(i.subtotal), 0),
           'discount', coalesce(sum(i.discount), 0),
           'tax', coalesce(sum(i.tax), 0),
           'total', coalesce(sum(i.total), 0),
           'cancelled', count(*) filter (where i.status in ('ملغي','تم رفض الطلب'))
         ) into v_sales
    from public.invoices i
   where i.created_at >= p_day::timestamptz
     and i.created_at <  (p_day + 1)::timestamptz;

  select jsonb_build_object(
           'products', count(*),
           'categories', (select count(*) from public.categories c where c.deleted_at is null),
           'stock_units', coalesce(sum(i.stock_q), 0),
           'for_sale_units', coalesce(sum(i.display_qs), 0),
           'out_of_stock', count(*) filter (where i.display_qs <= 0),
           'low_stock', count(*) filter (where i.display_qs > 0 and i.display_qs <= i.min_alert),
           'stock_value', coalesce(sum(i.stock_q * i.price_num), 0)
         ) into v_stock
    from public.items i
   where i.deleted_at is null;

  select coalesce(jsonb_agg(x order by x->>'code'), '[]'::jsonb) into v_coupons
    from (
      select jsonb_build_object('code', c.code, 'used', c.used_count,
                                 'active', c.active,
                                 'discount_given', coalesce(sum(r.discount), 0)) x
        from public.coupons c
        left join public.coupon_redemptions r on r.coupon_id = c.id
       group by c.id, c.code, c.used_count, c.active
    ) q;

  return jsonb_build_object(
    'day', p_day,
    'sales', v_sales,
    'stock', v_stock,
    'coupons', v_coupons,
    'generated_at', now()
  );
end $$;

revoke execute on function public.muse_report(date) from public;
revoke execute on function public.muse_report(date) from anon;
grant  execute on function public.muse_report(date) to authenticated, service_role;

-- ── 9) place_store_order: الأكواد + الاستلام من المحل + الكاش (نسخة 2026-12-26)
--     (نسخة كاملة: تطابق ما طُبِّق على القاعدة)
create or replace function public.place_store_order(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_items jsonb;
  v_line jsonb;
  v_item public.items%rowtype;
  v_qty int;
  v_price numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_tax numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_tax_pct numeric(6,2) := 0;
  v_coupon_in text := '';
  v_calc jsonb;
  v_coupon_id bigint;
  v_coupon_code text;
  v_legacy_code text;
  v_legacy_pct numeric(6,2) := 0;
  v_name text;
  v_phone text;
  v_source text;
  v_token text;
  v_invoice_id bigint;
  v_invoice_no int;
  v_lines jsonb := '[]'::jsonb;
  v_stock_mode text := 'both';
  v_oversell text := 'warn';
  v_hour_cnt int;
  v_is_open text := '1';
  v_settings jsonb := '{}'::jsonb;
begin
  select coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb) into v_settings from public.settings s;
  v_tax_pct    := coalesce(nullif(v_settings->>'tax_pct', '')::numeric, 0);
  v_stock_mode := coalesce(v_settings->>'stock_mode', 'both');
  v_oversell   := coalesce(v_settings->>'oversell_policy', 'warn');
  v_is_open    := coalesce(v_settings->>'store_open', '1');
  v_legacy_code:= upper(btrim(coalesce(v_settings->>'coupon_code', '')));
  v_legacy_pct := coalesce(nullif(v_settings->>'coupon_pct', '')::numeric, 0);

  if v_is_open = '0' then
    raise exception 'المتجر مغلق مؤقتًا ولا يستقبل طلبات جديدة الآن' using errcode = '22023';
  end if;

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'بيانات الطلب غير صالحة' using errcode = '22023';
  end if;

  v_name := btrim(coalesce(payload->>'name', ''));
  if length(v_name) < 2 or length(v_name) > 80 then
    raise exception 'اكتب اسمك بشكل صحيح (حرفان على الأقل)' using errcode = '22023';
  end if;

  v_phone := regexp_replace(coalesce(payload->>'phone', ''), '[^0-9]', '', 'g');
  if left(v_phone, 2) = '20' and length(v_phone) = 12 then v_phone := '0' || substr(v_phone, 3); end if;
  if left(v_phone, 1) = '1' and length(v_phone) = 10 then v_phone := '0' || v_phone; end if;
  if v_phone !~ '^01[0-9]{9}$' then
    raise exception 'رقم الهاتف غير صحيح — اكتبه بالصيغة 01xxxxxxxxx' using errcode = '22023';
  end if;

  select count(*) into v_hour_cnt
    from public.invoices i
   where i.customer_phone = v_phone
     and i.created_at > now() - interval '1 hour';
  if v_hour_cnt >= 8 then
    raise exception 'محاولات طلب كثيرة من هذا الرقم — انتظر قليلًا ثم أعد المحاولة' using errcode = '22023';
  end if;

  -- الاستلام من المحل والدفع عند الاستلام: ثابتان على السيرفر
  v_source := case when coalesce(payload->>'source', 'web') in ('web','telegram','whatsapp','pos')
                   then coalesce(payload->>'source', 'web') else 'web' end;

  v_items := payload->'items';
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'السلة فارغة' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) > 60 then
    raise exception 'عدد الأصناف في الطلب كبير جدًا' using errcode = '22023';
  end if;

  for v_line in select * from jsonb_array_elements(v_items) loop
    begin
      v_qty := (v_line->>'qty')::int;
    exception when others then
      raise exception 'كمية غير صالحة في الطلب' using errcode = '22023';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 200 then
      raise exception 'كمية غير صالحة في الطلب' using errcode = '22023';
    end if;

    select * into v_item
      from public.items
     where id = (v_line->>'id')::bigint
       and deleted_at is null
       for update;

    if not found then
      raise exception 'أحد المنتجات لم يعد متوفرًا في المتجر' using errcode = '22023';
    end if;

    v_price := coalesce(v_item.price_num, 0);
    if v_price <= 0 then
      raise exception 'منتج «%» بلا سعر صالح — تواصل مع المتجر', v_item.name using errcode = '22023';
    end if;

    if v_item.display_qs < v_qty and v_oversell = 'block' then
      raise exception 'المتاح من «%» % قطعة فقط', v_item.name, v_item.display_qs using errcode = '22023';
    end if;

    if v_stock_mode <> 'off' then
      update public.items i
         set display_qs = greatest(0, i.display_qs - v_qty),
             stock_q    = case when v_stock_mode = 'both' then greatest(0, i.stock_q - v_qty) else i.stock_q end,
             updated_at = now()
       where i.id = v_item.id;
    end if;

    v_subtotal := v_subtotal + (v_price * v_qty);
    v_lines := v_lines || jsonb_build_object(
      'item_id', v_item.id, 'name', v_item.name,
      'category', (select c.name from public.categories c where c.id = v_item.category_id),
      'qty', v_qty, 'price', v_price
    );
  end loop;

  -- الخصم: من جدول الأكواد أولًا (وفيه الحدود كلها)، ثم الكوبون القديم احتياطًا
  v_coupon_in := upper(btrim(coalesce(payload->>'coupon', '')));
  if v_coupon_in <> '' then
    v_calc := public.coupon_redeem_prepare(v_coupon_in, v_subtotal, v_phone);
    if coalesce((v_calc->>'ok')::boolean, false) then
      v_discount    := (v_calc->>'discount')::numeric;
      v_coupon_id   := (v_calc->>'id')::bigint;
      v_coupon_code := v_calc->>'code';
    end if;
  end if;

  if v_coupon_id is null and v_legacy_code <> '' and v_legacy_pct > 0 and v_coupon_in = v_legacy_code then
    v_discount    := round(v_subtotal * v_legacy_pct / 100.0, 2);
    v_coupon_code := v_legacy_code;
  end if;

  v_discount := least(greatest(v_discount, 0), v_subtotal);
  v_tax      := round((v_subtotal - v_discount) * v_tax_pct / 100.0, 2);
  v_total    := v_subtotal - v_discount + v_tax;

  v_token := replace(gen_random_uuid()::text, '-', '');
  if v_token is null or length(v_token) < 12 then
    v_token := substr(md5(random()::text || clock_timestamp()::text), 1, 18);
  end if;

  insert into public.invoices (
    customer_name, customer_phone, customer_address, customer_city, customer_area,
    seller_id, subtotal, discount, tax, total, status,
    payment_method, payment_status, receipt_url, notes,
    order_token, source, fulfillment, stock_applied
  ) values (
    left(v_name, 80), v_phone, null, null, null,
    auth.uid(), v_subtotal, v_discount, v_tax, v_total, 'قيد المعالجة',
    'cod', 'unpaid', null, null,
    v_token, v_source, 'pickup', v_stock_mode
  ) returning id, invoice_no into v_invoice_id, v_invoice_no;

  insert into public.invoice_items (invoice_id, item_id, item_name, category_name, qty, price)
  select v_invoice_id, (l->>'item_id')::bigint, (l->>'name'), (l->>'category'),
         (l->>'qty')::int, (l->>'price')::numeric
    from jsonb_array_elements(v_lines) l;

  if v_coupon_id is not null then
    insert into public.coupon_redemptions (coupon_id, invoice_id, phone, user_id, subtotal, discount)
    values (v_coupon_id, v_invoice_id, v_phone, auth.uid(), v_subtotal, v_discount);
  end if;

  insert into public.audit_log (user_id, action, details)
  values (auth.uid(), 'طلب أونلاين جديد',
          '#' || v_invoice_no || ' · ' || left(v_name, 40) || ' · ' || v_total || ' ج.م · ' || v_source ||
          case when v_coupon_code is null then '' else ' · كود ' || v_coupon_code end);

  return jsonb_build_object(
    'ok', true, 'order_no', v_invoice_no, 'order_id', v_invoice_id, 'token', v_token,
    'status', 'قيد المعالجة',
    'subtotal', v_subtotal, 'discount', v_discount, 'tax', v_tax, 'shipping', 0, 'total', v_total,
    'coupon', v_coupon_code,
    'fulfillment', 'pickup', 'payment', 'cod',
    'created_at', now(), 'items', v_lines
  );
end $$;
