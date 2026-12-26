// اختبار ربط كود الخصم في الشيكآوت (A1) — الفحص الحي عبر coupon_check
// نُموّه sb.rpc ليعيد ردود السيرفر الحقيقية المتوقعة، ونتحقق من:
//   ✅ التطبيق · ❌ سبب الرفض كما يصل من السيرفر · الحد الأدنى · الحد لكل عميل · الإسقاط الآمن
import { chromium } from 'playwright';
import fs from 'node:fs';

const R = { errors: [], checks: {} };
const ok = (k, v, extra) => { R.checks[k] = v ? 'PASS' : 'FAIL'; if (extra !== undefined) R.checks[k + '_val'] = extra; };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 430, height: 950 }, locale: 'ar-EG' });
const p = await ctx.newPage();
p.on('pageerror', e => R.errors.push('PAGEERROR: ' + String(e).slice(0, 200)));
// نُموّه شبكة PostgREST: coupon_check يرد بمنطق السيرفر الحقيقي، وباقي السحابة مقطوعة
const REAL = {
  BACK20: { ok: true, kind: 'percent', value: 20 },
  SAVE15: { ok: true, kind: 'amount', value: 15 },
  BIG50: { ok: false, reason: 'يحتاج طلبًا بـ50.00 ج.م على الأقل' },
  USED: { ok: false, reason: 'استخدمت هذا الكود قبل كده' },
  DEAD: { ok: false, reason: 'الكود انتهت صلاحيته' },
};
let rpcCalls = [];
await ctx.route('**://*.supabase.co/**', async (route) => {
  const u = route.request().url();
  if (!u.includes('/rpc/coupon_check')) return route.abort();
  let body = {};
  try { body = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
  rpcCalls.push(body);
  const code = String(body.p_code || '').toUpperCase();
  const sub = Number(body.p_subtotal) || 0;
  const r = REAL[code];
  let out;
  if (!r) out = { ok: false, code: code, reason: 'الكود مش موجود' };
  else if (!r.ok) out = { ok: false, code: code, reason: r.reason };
  else if (r.kind === 'percent') out = { ok: true, code: code, kind: 'percent', value: r.value, discount: Math.round(sub * r.value) / 100 };
  else out = { ok: true, code: code, kind: 'amount', value: r.value, discount: Math.min(r.value, sub) };
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
});

await p.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(2600);

// بذرة متجر: أقسام من seed.json ثم سلة فيها صنفان
await p.evaluate((seed) => {
  db.length = 0;
  seed.slice(0, 2).forEach((c, ci) => db.push({
    cid: ci + 1, lid: 'C' + (ci + 1), name: c.name,
    items: c.items.slice(0, 3).map((it, ii) => ({ cid: 1000 + ci * 100 + ii, lid: 'I' + ci + '_' + ii, n: it.n, p: it.p, pn: 25, q: 45, qs: 30, min: 5 }))
  }));
  Object.assign(settings, { store: 'متجر آل السيد', phone: '01012345678', open: '1', couponCode: '', couponPct: 0, shipping: 0 });
  saveSettings(); renderAll();
  localStorage.removeItem('al_sayed_cart');
}, JSON.parse(fs.readFileSync('lib/db/seed.json', 'utf8').replace(/^\uFEFF/, '')));
await p.waitForTimeout(600);
await p.locator('.cart-add').nth(0).click({ force: true }); await p.waitForTimeout(250);
await p.locator('.cart-add').nth(3).click({ force: true }); await p.waitForTimeout(250);
await p.locator('.cart-add').nth(3).click({ force: true }); await p.waitForTimeout(400);

await p.waitForTimeout(200);

const openCheckout = async () => { await p.locator('#cartFab').click({ force: true }); await p.waitForTimeout(1300); };
const typeCoupon = async (code) => {
  await p.evaluate((c) => { proCheckoutSet('coupon', c); }, code);
  await p.waitForTimeout(1100);  // مهلة debounce + RPC
};
const state = () => p.evaluate(() => {
  const t = proCheckoutTotals();
  return { subtotal: t.subtotal, discount: t.discount, total: t.total,
           applied: t.couponApplied, reason: t.couponReason || '',
           hint: (document.getElementById('proCouponHint') || {}).innerText || '',
           calls: 0, cloud: (typeof cloudReady === 'function' && cloudReady()) };
});

await openCheckout();
const base = await state();
ok('الشيكآوت فتح بالسلة', base.subtotal > 0, base.subtotal);
ok('السحابة متصلة (يفحص الكود على السيرفر)', base.cloud);

// ① كود نسبة صحيح
await typeCoupon('BACK20');
const a = await state();
ok('فحص السيرفر استُدعي', rpcCalls.length >= 1, rpcCalls.length);
ok('نسبة 20% تُطبَّق على المجموع الفرعي', a.applied && Math.abs(a.discount - a.subtotal * 0.2) < 0.01, a.discount + ' من ' + a.subtotal);
ok('الإجمالي ينقص بمقدار الخصم', Math.abs(a.total - (a.subtotal - a.discount)) < 0.01, a.total);
ok('التلميح يذكر قيمة الخصم', /تم تطبيق الخصم/.test(a.hint) && a.hint.includes(String(a.discount.toFixed(2)).split('.')[0]), a.hint);

// ② مبلغ ثابت
await typeCoupon('SAVE15');
const m = await state();
ok('مبلغ ثابت 15 ج.م يُطبَّق', m.applied && Math.abs(m.discount - 15) < 0.01, m.discount);

// ③ سبب الرفض من السيرفر — الحد الأدنى
await typeCoupon('BIG50');
const r1 = await state();
ok('الحد الأدنى غير المستوفي ⇒ رفض', !r1.applied && r1.discount === 0);
ok('سبب الرفض يظهر كما هو من السيرفر', r1.hint.includes('يحتاج طلبًا بـ'), r1.hint);

// ④ الحد لكل عميل
await typeCoupon('USED');
const r2 = await state();
ok('تجاوز الحد لكل عميل ⇒ رفض', !r2.applied && r2.hint.includes('استخدمت هذا الكود قبل كده'), r2.hint);

// ⑤ منتهي الصلاحية
await typeCoupon('DEAD');
const r3 = await state();
ok('كود منتهٍ ⇒ رفض بسبب صريح', !r3.applied && r3.hint.includes('انتهت صلاحيته'), r3.hint);

// ⑥ كود مجهول
await typeCoupon('NOPE99');
const r4 = await state();
ok('كود مجهول ⇒ «مش موجود»', !r4.applied && r4.hint.includes('مش موجود'), r4.hint);

// ⑦ حذف الكود يعيد الحساب لأصله
await typeCoupon('');
const z = await state();
ok('مسح الكود ⇒ لا خصم ولا رسالة', !z.applied && z.discount === 0 && z.hint === '', JSON.stringify(z.hint));

// ⑧ رقم الموبايل يعيد الفحص (حد لكل عميل)
await p.evaluate(() => { proCheckoutSet('coupon', 'BACK20'); });
await p.waitForTimeout(1000);
const beforePhone = rpcCalls.length;
await p.evaluate(() => { proCheckoutSet('phone', '01012345678'); });
await p.waitForTimeout(1000);
const afterPhone = rpcCalls.length;
ok('إدخال الموبايل يعيد فحص الكود', afterPhone > beforePhone, beforePhone + ' → ' + afterPhone);
ok('الفحص يمرّر المجموع الفرعي والموبايل', (() => { const c = rpcCalls[rpcCalls.length - 1]; return !!c && typeof c.p_subtotal === 'number' && c.p_phone === '01012345678'; })(), JSON.stringify(rpcCalls[rpcCalls.length - 1] || {}));

// ⑨ السيرفر يرجع خطأ شبكة ⇒ إسقاط آمن (لا كسر للشيكآوت)
await ctx.unroute('**://*.supabase.co/**');
await ctx.route('**://*.supabase.co/**', r => r.abort());
await p.evaluate(() => { proCouponLive = { code: '', result: null }; proCheckoutSet('coupon', 'BACK20'); });
await p.waitForTimeout(1000);
const f = await p.evaluate(() => ({ t: proCheckoutTotals(), alive: !!document.getElementById('proCouponHint') }));
ok('خطأ الشبكة لا يكسر الشيكآوت', f.alive && typeof f.t.total === 'number', f.t.total);

await p.evaluate(() => { proCheckoutSet('coupon', 'BACK20'); });
await p.waitForTimeout(900);
await p.screenshot({ path: '_test-artifacts/71-checkout-coupon.png', fullPage: true });

R.errors = R.errors.filter(e => !/supabase|Failed to fetch|net::|ERR_/i.test(e));
console.log(JSON.stringify(R, null, 1));
fs.writeFileSync('_test-artifacts/coupon-checkout-report.json', JSON.stringify(R, null, 1));
await b.close();
