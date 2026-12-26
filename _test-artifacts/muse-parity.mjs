// ═══════════════════════════════════════════════════════════════════════════
//  اختبار تطابق Muse ↔ اللوحة (A2)
//
//  الفكرة: نُموّه ردّ `muse_report` بردٍّ واحد ثابت، ثم:
//    ① اللوحة (المتصفح) تعرض كارت «📊 تقرير اليوم» من هذا الردّ
//    ② نفس الردّ يُمرَّر إلى دوال الخرج في tools/stor-cli.mjs
//    ③ نقارن: كل رقم في أحدهما موجود في الآخر بالحرف ⇒ «مصدر واحد لا رقمان».
//  ونتحقق أيضًا أن اللوحة تسقط بأمان على نسخة الجهاز لو السحابة مقطوعة.
// ═══════════════════════════════════════════════════════════════════════════
import { chromium } from 'playwright';
import fs from 'node:fs';
import { salesLines, dashLines, money } from '../tools/stor-cli.mjs';

const R = { errors: [], checks: {} };
const ok = (k, v, extra) => { R.checks[k] = v ? 'PASS' : 'FAIL'; if (extra !== undefined) R.checks[k + '_val'] = extra; };

// ردّ سيرفر ثابت — أرقامه لا تشبه أي شيء في النسخة المحلية، فأي تطابق حقيقي
const PAYLOAD = {
  range: { from: '2026-12-26', to: '2026-12-26', days: 1, is_today: true },
  sales: {
    orders: 5, net_orders: 4, cancelled: 1, items_sold: 13,
    subtotal: 1320, discount: 74.5, tax: 0, total: 1245.5,
    cancelled_total: 60, avg_basket: 311.38,
    by_payment: { cod: { orders: 4, total: 1245.5 } },
    by_status: { 'قيد المعالجة': 4, 'ملغي': 1 },
  },
  top_items: [{ id: 3, name: 'صنف الاختبار', qty: 6, revenue: 300 }],
  orders: [{ order_no: 77, status: 'قيد المعالجة', payment: 'cod', total: 1245.5, items: 13, phone: '010****5678', at: '2026-12-26T08:00:00Z' }],
  stock: { products: 981, categories: 11, stock_units: 4321, for_sale_units: 8765, out_of_stock: 37, low_stock: 9, stock_value: 55555 },
  coupons: [{ code: 'BACK20', used: 2, active: true, discount_given: 74.5 }],
  items: null,
  generated_at: '2026-12-26T09:30:00Z',
};

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'ar-EG' });
const p = await ctx.newPage();
p.on('pageerror', e => R.errors.push('PAGEERROR: ' + String(e).slice(0, 200)));

// ── ① السحابة مقطوعة في البداية (اختبار السقوط الآمن)
await ctx.route('**://*.supabase.co/**', r => r.abort());
await p.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(2300);
await p.evaluate(() => { sessionRole = 'admin'; sessionUser = 'owner'; proPreview = false; proMuseReport = null; proOpenAdmin('overview'); });
await p.waitForTimeout(1200);
const offline = await p.evaluate(() => (document.getElementById('proAdminContent') || {}).innerText || '');
ok('بلا اتصال: تقرير السيرفر غير متاح ويُقال صراحة', /تقرير السيرفر غير متاح|جاري قراءة/.test(offline));
ok('بلا اتصال: الكارت لا يعرض أرقامًا سيرفرية كاذبة', !offline.includes('1,245.50'));

// ── ② نفتح مسار muse_report بردّ ثابت
await ctx.unroute('**://*.supabase.co/**');
await ctx.route('**://*.supabase.co/**', async (route) => {
  const u = route.request().url();
  if (u.includes('/rpc/muse_report')) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PAYLOAD) });
  }
  return route.abort();
});
await p.evaluate(async () => { proMuseReport = null; await proLoadMuseReport(true); });
await p.waitForTimeout(1500);
const card = await p.evaluate(() => {
  const t = (document.getElementById('proAdminContent') || {}).innerText || '';
  return { text: t.replace(/\s+/g, ' '), hasReport: t.includes('تقرير اليوم') };
});
ok('كارت التقرير ظهر', card.hasReport);

// ── ③ نفس الردّ في CLI
const cliSales = salesLines(PAYLOAD).join('\n').replace(/\s+/g, ' ');
const cliDash = dashLines(PAYLOAD).join('\n').replace(/\s+/g, ' ');

const tokens = [money(PAYLOAD.sales.total), money(PAYLOAD.sales.avg_basket), String(PAYLOAD.sales.items_sold), String(PAYLOAD.sales.net_orders), money(PAYLOAD.sales.discount)];
tokens.forEach((t, i) => {
  ok(`رقم ${i + 1} (${t}) في اللوحة وفي CLI معًا`, card.text.includes(t) && cliSales.includes(t),
     { card: card.text.includes(t), cli: cliSales.includes(t) });
});

// ── ④ المخزون يأتي من السيرفر لا من نسخة الجهاز
ok('كارت المنتجات يستخدم رقم السيرفر (981)', card.text.includes('981'), card.text.match(/المنتجات[^0-9]{0,12}(\d+)/)?.[1]);
ok('تنبيهات المخزون من السيرفر (37 نافد · 9 منخفض)', card.text.includes('37') && card.text.includes('9'), true);
ok('كارت المبيعات يوسم المصدر «من السيرفر»', card.text.includes('من السيرفر'));
ok('الكارت يذكر تطابق stor sales --today', card.text.includes('stor sales --today'));
ok('لوحة dash في CLI تعطي نفس إجمالي اليوم', cliDash.includes(money(PAYLOAD.sales.total)));
ok('لوحة dash تعطي نفس عدد المنتجات', cliDash.includes('981'));

// ── ⑤ زر التحديث مربوط ويطلب قراءة جديدة
let calls = 0;
await ctx.unroute('**://*.supabase.co/**');
await ctx.route('**://*.supabase.co/**', async (route) => {
  const u = route.request().url();
  if (u.includes('/rpc/muse_report')) {
    calls++;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...PAYLOAD, sales: { ...PAYLOAD.sales, total: 999.25, net_orders: 9 } }) });
  }
  return route.abort();
});
await p.locator('[data-act="proMuseRefresh"]').first().click({ force: true });
await p.waitForTimeout(1600);
const after = await p.evaluate(() => (document.getElementById('proAdminContent') || {}).innerText || '');
ok('زر 🔄 التحديث يعيد القراءة ويحدّث الرقم', calls >= 1 && after.includes('999.25'), { calls, shown: after.includes('999.25') });

await p.screenshot({ path: '_test-artifacts/73-muse-report-card.png', fullPage: false });

// ── ⑥ رفض السيرفر (42501) لا يكسر الشاشة
await ctx.unroute('**://*.supabase.co/**');
await ctx.route('**://*.supabase.co/**', async (route) => {
  const u = route.request().url();
  if (u.includes('/rpc/muse_report')) {
    return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'يتطلب حساب عامل أو مدير' }) });
  }
  return route.abort();
});
await p.evaluate(async () => { proMuseReport = null; await proLoadMuseReport(true); });
await p.waitForTimeout(1200);
const denied = await p.evaluate(() => ({
  alive: !!document.getElementById('proAdminContent'),
  text: ((document.getElementById('proAdminContent') || {}).innerText || '').replace(/\s+/g, ' '),
}));
ok('رفض الصلاحية يُعالج بلا كسر (يُسقط على أرقام الجهاز)', denied.alive && /تقرير السيرفر غير متاح/.test(denied.text), denied.text.slice(0, 60));

R.errors = R.errors.filter(e => !/supabase|Failed to fetch|net::|ERR_|403/i.test(e));
console.log(JSON.stringify(R, null, 1));
fs.writeFileSync('_test-artifacts/muse-parity-report.json', JSON.stringify(R, null, 1));
await b.close();
