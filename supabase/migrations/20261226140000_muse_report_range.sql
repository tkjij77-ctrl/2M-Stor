-- ═══════════════════════════════════════════════════════════════════════════
--  📊 2M-Stor — A2: تقارير Muse بنطاق تواريخ + ضبط مخزون محروس (2026-12-26)
--
--  ماذا يفعل هذا الملف:
--   1) يستبدل `muse_report(date)` بنسخة نطاق: `muse_report(p_from, p_to, p_include_items)`
--      ⇒ نفس الأرقام للوحة وللـCLI، فتقرير `stor sales --today` يطابق كارت
--        «مبيعات اليوم» حرفًا بحرف (كلاهما يقرأ من هنا، لا حساب محلي).
--   2) يضيف `muse_set_stock(item, stock, display, reason)` المحروسة للجرد:
--      عامل/مدير فقط · سبب إجباري · لا سالب · المعروض لا يتجاوز المخزن · سطر في audit_log.
--
--  القيود المقصودة:
--   • `muse_report` قراءة فقط، `stable`, `security definer` + `is_staff()` داخليًا
--     ⇒ لو نُفِّذت بحساب زبون تُرجع خطأ 42501 ولا تُسرّب شيئًا.
--   • أرقام الهاتف في تقرير الطلبات **مقنّعة** (010****5678) — لا بيانات عملاء كاملة.
--   • لا نعطي Muse دور admin: العمليات المالية (تأكيد/إلغاء/استرجاع) تبقى بيد صاحب المتجر.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1) نسخة النطاق من muse_report (تحل محل نسخة اليوم الواحد) ──────────────
drop function if exists public.muse_report(date);

create or replace function public.muse_report(
    p_from date default current_date,
    p_to   date default null,
    p_include_items boolean default false
)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
    v_to        date := coalesce(p_to, p_from);
    v_from_ts   timestamptz;
    v_to_ts     timestamptz;
    v_sales     jsonb;
    v_stock     jsonb;
    v_coupons   jsonb;
    v_orders    jsonb;
    v_top       jsonb;
    v_items     jsonb := null;
    v_cancel    constant text[] := array['ملغي', 'تم رفض الطلب'];
begin
    if not public.is_staff() then
        raise exception 'يتطلب حساب عامل أو مدير' using errcode = '42501';
    end if;
    if p_from is null then
        raise exception 'تاريخ البداية مطلوب' using errcode = '22023';
    end if;
    if v_to < p_from then
        raise exception 'تاريخ النهاية قبل البداية (% < %)', v_to, p_from using errcode = '22023';
    end if;
    if (v_to - p_from) > 366 then
        raise exception 'المدى أطول من سنة — قسّمه على فترات' using errcode = '22023';
    end if;

    v_from_ts := p_from::timestamptz;
    v_to_ts   := (v_to + 1)::timestamptz;

    -- ── المبيعات ─────────────────────────────────────────────────────────
    with base as (
        select i.status,
               coalesce(i.payment_method, 'cod') as pay,
               i.subtotal, i.discount, i.tax, i.total,
               coalesce((select sum(ii.qty) from public.invoice_items ii where ii.invoice_id = i.id), 0)::int as qty
          from public.invoices i
         where i.created_at >= v_from_ts
           and i.created_at <  v_to_ts
    ), live as (
        select * from base where status is null or status <> all (v_cancel)
    )
    select jsonb_build_object(
             'orders',         (select count(*) from base),
             'net_orders',     (select count(*) from live),
             'cancelled',      (select count(*) from base) - (select count(*) from live),
             'items_sold',     (select coalesce(sum(qty), 0) from live),
             'subtotal',       (select coalesce(sum(subtotal), 0) from live),
             'discount',       (select coalesce(sum(discount), 0) from live),
             'tax',            (select coalesce(sum(tax), 0) from live),
             'total',          (select coalesce(sum(total), 0) from live),
             'cancelled_total',(select coalesce(sum(total), 0) from base where status = any (v_cancel)),
             'avg_basket',     case when (select count(*) from live) = 0 then 0
                                    else round((select coalesce(sum(total), 0) from live)
                                               / (select count(*) from live), 2) end,
             'by_payment',     coalesce((select jsonb_object_agg(pay, jsonb_build_object('orders', c, 'total', t))
                                           from (select pay, count(*) c, coalesce(sum(total), 0) t from live group by pay) p),
                                        '{}'::jsonb),
             'by_status',      coalesce((select jsonb_object_agg(st, c)
                                           from (select coalesce(status, '—') st, count(*) c from base group by 1) s),
                                        '{}'::jsonb)
           )
      into v_sales;

    -- ── الأكثر مبيعًا (10) ───────────────────────────────────────────────
    select coalesce(jsonb_agg(x order by rn), '[]'::jsonb)
      into v_top
      from (
        select row_number() over (order by sum(ii.qty) desc, max(ii.item_name)) as rn,
               jsonb_build_object(
                 'id',      ii.item_id,
                 'name',    max(ii.item_name),
                 'qty',     sum(ii.qty)::int,
                 'revenue', round(sum(ii.qty * ii.price), 2)
               ) as x
          from public.invoice_items ii
          join public.invoices i on i.id = ii.invoice_id
         where i.created_at >= v_from_ts
           and i.created_at <  v_to_ts
           and (i.status is null or i.status <> all (v_cancel))
         group by ii.item_id
         order by sum(ii.qty) desc, max(ii.item_name)
         limit 10
      ) t;

    -- ── الطلبات (بلا بيانات عملاء كاملة · هاتف مقنّع) ────────────────────
    select coalesce(jsonb_agg(jsonb_build_object(
             'order_no', i.invoice_no,
             'status',   i.status,
             'payment',  coalesce(i.payment_method, 'cod'),
             'total',    i.total,
             'items',    coalesce((select sum(ii.qty) from public.invoice_items ii where ii.invoice_id = i.id), 0),
             'phone',    case when length(coalesce(i.customer_phone, '')) >= 8
                              then left(i.customer_phone, 3) || '****' || right(i.customer_phone, 4)
                              else '—' end,
             'source',   i.source,
             'at',       i.created_at
           ) order by i.created_at desc), '[]'::jsonb)
      into v_orders
      from (select * from public.invoices
             where created_at >= v_from_ts and created_at < v_to_ts
             order by created_at desc limit 300) i;

    -- ── المخزون (نفس أرقام «الرئيسية») ──────────────────────────────────
    select jsonb_build_object(
             'products',      count(*),
             'categories',    (select count(*) from public.categories c where c.deleted_at is null),
             'stock_units',   coalesce(sum(i.stock_q), 0),
             'for_sale_units',coalesce(sum(i.display_qs), 0),
             'out_of_stock',  count(*) filter (where i.display_qs <= 0),
             'low_stock',     count(*) filter (where i.display_qs > 0 and i.display_qs <= i.min_alert),
             'stock_value',   coalesce(sum(i.stock_q * i.price_num), 0)
           )
      into v_stock
      from public.items i
     where i.deleted_at is null;

    -- ── الأكواد ─────────────────────────────────────────────────────────
    select coalesce(jsonb_agg(x order by x->>'code'), '[]'::jsonb)
      into v_coupons
      from (
        select jsonb_build_object('code', c.code, 'used', c.used_count,
                                   'active', c.active,
                                   'discount_given', coalesce(sum(r.discount), 0)) x
          from public.coupons c
          left join public.coupon_redemptions r on r.coupon_id = c.id
         group by c.id, c.code, c.used_count, c.active
      ) q;

    -- ── جرد الأصناف (اختياري — يطلبه stock-take فقط) ────────────────────
    if p_include_items then
        select coalesce(jsonb_agg(jsonb_build_object(
                 'id',        i.id,
                 'name',      i.name,
                 'category',  (select c.name from public.categories c where c.id = i.category_id),
                 'stock_q',   i.stock_q,
                 'display_qs',i.display_qs,
                 'diff',      i.stock_q - i.display_qs,
                 'min_alert', i.min_alert,
                 'price',     i.price_num,
                 'no_image',  (i.image_url is null or btrim(i.image_url) = '')
                              and (i.images is null or cardinality(i.images) = 0),
                 'no_price',  (i.price_num is null or i.price_num <= 0),
                 'updated_at',i.updated_at
               ) order by i.name), '[]'::jsonb)
          into v_items
          from public.items i
         where i.deleted_at is null;
    end if;

    return jsonb_build_object(
        'range', jsonb_build_object('from', p_from, 'to', v_to,
                                    'days', (v_to - p_from) + 1,
                                    'is_today', v_to = current_date and p_from = current_date),
        'sales', v_sales,
        'top_items', v_top,
        'orders', v_orders,
        'stock', v_stock,
        'coupons', v_coupons,
        'items', v_items,
        'generated_at', now()
    );
end $$;

revoke execute on function public.muse_report(date, date, boolean) from public;
revoke execute on function public.muse_report(date, date, boolean) from anon;
grant  execute on function public.muse_report(date, date, boolean) to authenticated, service_role;

-- ── 2) ضبط مخزون محروس (يستخدمه الجرد: stor stock-take --fix) ─────────────
create or replace function public.muse_set_stock(
    p_item_id bigint,
    p_stock   int,
    p_display int default null,
    p_reason  text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_before public.items%rowtype;
    v_display int;
    v_reason text := btrim(coalesce(p_reason, ''));
begin
    if not public.is_staff() then
        raise exception 'يتطلب حساب عامل أو مدير' using errcode = '42501';
    end if;
    if length(v_reason) < 3 then
        raise exception 'سبب الحركة إجباري (3 أحرف على الأقل)' using errcode = '22023';
    end if;
    if p_stock is null or p_stock < 0 then
        raise exception 'رصيد المخزن لا يكون سالبًا' using errcode = '22023';
    end if;

    select * into v_before from public.items i where i.id = p_item_id and i.deleted_at is null;
    if not found then
        raise exception 'الصنف % غير موجود أو محذوف', p_item_id using errcode = '22023';
    end if;

    v_display := coalesce(p_display, v_before.display_qs);
    if v_display < 0 then
        raise exception 'المعروض لا يكون سالبًا' using errcode = '22023';
    end if;
    if v_display > p_stock then
        raise exception 'المعروض (%) لا يتجاوز المخزن (%)', v_display, p_stock using errcode = '22023';
    end if;

    if v_before.stock_q = p_stock and v_before.display_qs = v_display then
        return jsonb_build_object('ok', true, 'changed', false,
                                  'stock_q', p_stock, 'display_qs', v_display);
    end if;

    update public.items i
       set stock_q = p_stock,
           display_qs = v_display,
           updated_at = now()
     where i.id = p_item_id;

    insert into public.audit_log (user_id, action, details)
    values (auth.uid(), 'جرد مخزون',
            'الصنف #' || p_item_id || ' · ' || left(v_before.name, 60) ||
            ' · مخزن ' || v_before.stock_q || '→' || p_stock ||
            ' · معروض ' || v_before.display_qs || '→' || v_display ||
            ' · ' || v_reason);

    return jsonb_build_object(
        'ok', true, 'changed', true,
        'item_id', p_item_id,
        'before', jsonb_build_object('stock_q', v_before.stock_q, 'display_qs', v_before.display_qs),
        'after',  jsonb_build_object('stock_q', p_stock, 'display_qs', v_display)
    );
end $$;

revoke execute on function public.muse_set_stock(bigint, integer, integer, text) from public;
revoke execute on function public.muse_set_stock(bigint, integer, integer, text) from anon;
grant  execute on function public.muse_set_stock(bigint, integer, integer, text) to authenticated, service_role;
