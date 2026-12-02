-- ═══════════════════════════════════════════════════════════════════════════
--  T7.6/ب — الإغلاق النهائي: سحب القراءة الخام للأصناف من الزائر/العميل
--
--  ⛔ لا تُنفَّذ قبل نشر الواجهة الجديدة. هذا القيد ليس تحفّظًا نظريًا:
--     الموقع المنشور حاليًا (GitHub Pages) يقرأ:  items.select('*')
--     فإن سُحبت الصلاحية قبله صار المتجر **فارغًا لكل الزبائن فورًا**.
--     الواجهة الجديدة (web/cloud.js بعد SEC-1) تقرأ items_public/items_staff
--     ولا تسقط إلى الجدول الخام إن غابا؛ لذلك يجب نشر الترحيلات والإسقاطات
--     والتحقق منها قبل هذا الإغلاق.
--
--  الترتيب الصحيح:
--    1) انشر الواجهة الجديدة (المستودع → GitHub Pages / Cloudflare Pages)
--    2) تحقّق أن المتجر يعرض المنتجات (230 صنفًا) من items_public
--    3) نفّذ هذا الملف
--    4) نفّذ فحص ما بعد التنفيذ في نهاية الملف
--
--  التنفيذ: SQL Editor، أو
--    SUPABASE_DB_PASSWORD='…' bash scripts/apply-live-psql.sh
--  (الملف في post_deploy/ وليس في migrations/ ليستحيل تنفيذه بالخطأ
--   مع `supabase db push` أو مع بناء قاعدة من الصفر.)
-- ═══════════════════════════════════════════════════════════════════════════

-- حارس: لا تعمل إن لم يكن الإسقاطان جاهزين ومقروءين
do $$
begin
  if not has_table_privilege('anon', 'public.items_public', 'select') then
    raise exception 'T7.6/ب: items_public غير جاهزة — نفّذ T7.6/أ أولًا';
  end if;
  if not has_table_privilege('authenticated', 'public.items_staff', 'select') then
    raise exception 'T7.6/ب: items_staff غير جاهزة — نفّذ T7.6/أ أولًا';
  end if;
  if to_regprocedure('public.upsert_item(jsonb)') is null
     or to_regprocedure('public.archive_all_items()') is null
     or to_regprocedure('public.soft_delete_item(bigint)') is null
     or to_regprocedure('public.restore_item(bigint)') is null
     or to_regprocedure('public.soft_delete_category(bigint)') is null
     or to_regprocedure('public.restore_category(bigint)') is null
     or to_regprocedure('public.trash_list()') is null
     or to_regprocedure('public.purge_old_trash(integer)') is null then
    raise exception 'T7.6/ب: دوال SEC-2/سلة المحذوفات ناقصة — لا تُغلق الجدول قبل اكتمال الترحيلات';
  end if;
end $$;

-- ⛔️ الإغلاق: لا قراءة خام ولا كتابة خام لأي دور عام
revoke select, insert, update, delete, truncate, references, trigger on public.items from anon;
revoke select, insert, update, delete, truncate, references, trigger on public.items from authenticated;

-- أقلّ صلاحية: الدوال المحروسة بداخلها لا تحتاج أن تكون قابلة للاستدعاء من anon.
-- أبقِ التنفيذ للمستخدم المسجّل؛ وتتحقق كل دالة من دور الموظف/المدير داخليًا.
revoke all on function public.upsert_item(jsonb) from public, anon;
grant execute on function public.upsert_item(jsonb) to authenticated;
revoke all on function public.archive_all_items() from public, anon;
grant execute on function public.archive_all_items() to authenticated;
revoke all on function public.soft_delete_item(bigint) from public, anon;
grant execute on function public.soft_delete_item(bigint) to authenticated;
revoke all on function public.restore_item(bigint) from public, anon;
grant execute on function public.restore_item(bigint) to authenticated;
revoke all on function public.soft_delete_category(bigint) from public, anon;
grant execute on function public.soft_delete_category(bigint) to authenticated;
revoke all on function public.restore_category(bigint) from public, anon;
grant execute on function public.restore_category(bigint) to authenticated;
revoke all on function public.trash_list() from public, anon;
grant execute on function public.trash_list() to authenticated;
revoke all on function public.purge_old_trash(integer) from public, anon;
grant execute on function public.purge_old_trash(integer) to authenticated;

notify pgrst, 'reload schema';

-- تحقق ما بعد التنفيذ
do $$
begin
  if has_table_privilege('anon', 'public.items', 'select') then
    raise exception 'T7.6/ب: anon ما زال يقرأ items';
  end if;
  if has_table_privilege('authenticated', 'public.items', 'select') then
    raise exception 'T7.6/ب: authenticated ما زال يقرأ items';
  end if;
  if not has_table_privilege('anon', 'public.items_public', 'select') then
    raise exception 'T7.6/ب: anon فقد قراءة items_public — المتجر سينكسر';
  end if;
  if not has_table_privilege('authenticated', 'public.items_staff', 'select') then
    raise exception 'T7.6/ب: الموظف فقد items_staff — الكاشير سيتعطّل';
  end if;
  if has_function_privilege('anon', 'public.soft_delete_item(bigint)', 'execute')
     or has_function_privilege('anon', 'public.restore_item(bigint)', 'execute')
     or has_function_privilege('anon', 'public.soft_delete_category(bigint)', 'execute')
     or has_function_privilege('anon', 'public.restore_category(bigint)', 'execute')
     or has_function_privilege('anon', 'public.trash_list()', 'execute')
     or has_function_privilege('anon', 'public.purge_old_trash(integer)', 'execute')
     or has_function_privilege('anon', 'public.upsert_item(jsonb)', 'execute')
     or has_function_privilege('anon', 'public.archive_all_items()', 'execute') then
    raise exception 'T7.6/ب: anon ما زال يملك استدعاء دالة أصناف/سلة محذوفات حساسة';
  end if;
  if not has_function_privilege('authenticated', 'public.soft_delete_item(bigint)', 'execute')
     or not has_function_privilege('authenticated', 'public.restore_item(bigint)', 'execute')
     or not has_function_privilege('authenticated', 'public.soft_delete_category(bigint)', 'execute')
     or not has_function_privilege('authenticated', 'public.restore_category(bigint)', 'execute')
     or not has_function_privilege('authenticated', 'public.trash_list()', 'execute')
     or not has_function_privilege('authenticated', 'public.purge_old_trash(integer)', 'execute')
     or not has_function_privilege('authenticated', 'public.upsert_item(jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.archive_all_items()', 'execute') then
    raise exception 'T7.6/ب: authenticated فقد EXECUTE لدالة يحتاجها التطبيق';
  end if;
  raise notice '✅ T7.6/ب: الجدول الخام مقفل · الإسقاطان متاحان · الدوال الحساسة للمسجلين فقط';
end $$;
