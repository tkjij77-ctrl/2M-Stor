// اختبار حقيقي لمسار الشراء بعد تعديلات 2026-12-26:
//   B3 = لا خصم يدوي · B4 = السلة تفتح إتمام الطلب · استلام فقط · كاش فقط · بلا ملاحظات
import { chromium } from 'playwright';
import fs from 'node:fs';

const seed = JSON.parse(fs.readFileSync('lib/db/seed.json', 'utf8').replace(/^\uFEFF/, ''));
const R = { errors: [], checks: {} };
const ok = (k, v, extra) => { R.checks[k] = v ? 'PASS' : 'FAIL'; if (extra !== undefined) R.checks[k + '_val'] = extra; };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'ar-EG' });
const p = await ctx.newPage();
p.on('console', m => { if (m.type() === 'error') R.errors.push(m.text().slice(0, 160)); });
p.on('pageerror', e => R.errors.push('PAGEERROR: ' + String(e).slice(0, 200)));

await ctx.route('**://*.supabase.co/**', r => r.abort());
await p.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(2500);

// ── بذرة متجر: صنفان + ip إعدادات فيها شحن 20 وعتبة شحن مجاني 200 (لإثبات اختفاء الشحن)
await p.evaluate((seed) => {
  db.length = 0;
  seed.slice(0, 2).forEach((c, ci) => db.push({
    cid: ci + 1, lid: 'C' + (ci + 1), name: c.name,
    items: c.items.slice(0, 3).map((it, ii) => ({ cid: 1000 + ci * 100 + ii, lid: 'I' + ci + '_' + ii, n: it.n, p: it.p, pn: 25, q: 45, qs: 30, min: 5 }))
  }));
  Object.assign(settings, { store: 'متجر آل السيد', phone: '01012345678', address: 'المنصورة — شارع الجيش', open: '1', couponCode: '2M10', couponPct: 10, shipping: 20, freeShip: 200 });
  saveSettings(); renderAll();
}, seed);
await p.waitForTimeout(700);

// ── 1) العميل يضيف منتجين ثم يضغط زر السلة الوحيد (#cartFab)
await p.locator('.cart-add').nth(0).click({ force: true }); await p.waitForTimeout(250);
await p.locator('.cart-add').nth(3).click({ force: true }); await p.waitForTimeout(400);

ok('زر السلة موجود مرة واحدة في الصفحة',
  (await p.locator('[data-act="openCart"]').count()) === 1,
  await p.locator('[data-act="openCart"]').count());

await p.locator('#cartFab').click({ force: true }); await p.waitForTimeout(1200);

const page1 = await p.evaluate(() => {
  const co = document.getElementById('proCheckout');
  return {
    // ملاحظة: offsetParent = null لأي عنصر position:fixed، لذا نقيس الأبعاد الفعلية
    checkoutVisible: !!co && co.style.display !== 'none' && co.getBoundingClientRect().height > 100,
    cartModalOpen: (() => { const m = document.getElementById('cartModal'); return !!m && getComputedStyle(m).display !== 'none'; })(),
    text: co ? co.innerText.replace(/\s+/g, ' ') : '',
    html: co ? co.innerHTML : '',
  };
});
ok('الضغط على السلة يفتح إتمام الطلب مباشرة', page1.checkoutVisible && !page1.cartModalOpen, { checkout: page1.checkoutVisible, cartModal: page1.cartModalOpen });

// ── 2) الحقول المحذوفة لا وجود لها
ok('لا حقل خصم يدوي (#cart-discount)', (await p.locator('#cart-discount').count()) === 0);
ok('لا مربع ملاحظات (textarea)', (await p.locator('#proCheckout textarea').count()) === 0);
ok('لا قائمة محافظة (select)', (await p.locator('#proCheckout select').count()) === 0);
// ملاحظة: النص يحتوي جملة «لا يوجد توصيل للمنزل» المقصودة — поэтому نستهدف عناصر الواجهة المحذوفة فعلاً
ok('لا حقول توصيل في الواجهة', (await p.locator('#proCheckout select').count()) === 0 && (await p.locator('#proCheckout textarea').count()) === 0);
ok('لا فودافون كاش/إنستاباي/تحويل بنكي/إيصال تحويل',
  !/فودافون كاش|إنستاباي|تحويل بنكي|إيصال التحويل/.test(page1.text), page1.text.match(/فودافون كاش|إنستاباي|تحويل بنكي/)?.[0] || '—');
ok('لا سطر شحن مدفوع', !/الشحن/.test(page1.text), page1.text.match(/الشحن[^·]{0,20}/)?.[0] || '—');
ok('يذكر الاستلام من المحل', /الاستلام من المحل/.test(page1.text));
ok('يذكر الدفع عند الاستلام', /الدفع عند الاستلام/.test(page1.text));
ok('حقل كود الخصم موجود', (await p.locator('#proCheckout input[placeholder*="كود خصم"]').count()) === 1);
// نستخدم عناوين الأقسام نفسها (لا سطر الإجماليات الذي يذكر الاستلام أيضًا)
ok('الترتيب: ملخص ← بياناتك ← الاستلام ← الدفع',
  page1.text.indexOf('ملخص الطلب') < page1.text.indexOf('بياناتك') &&
  page1.text.indexOf('بياناتك') < page1.text.indexOf('استلم طلبك من المحل') &&
  page1.text.indexOf('استلم طلبك من المحل') < page1.text.indexOf('تدفع كاش عند استلام الطلب'));

// ── 3) الإجمالي بلا شحن: 2×25 + 1×25 = 50 (الشحن 20 في الإعدادات ولا يجب أن يظهر)
const sum = await p.evaluate(() => ({ grand: (document.getElementById('proCheckoutGrand') || {}).textContent, t: proCheckoutTotals() }));
ok('الإجمالي = المجموع الفرعي (شحن صفر)', sum.t.shipping === 0 && Math.abs(sum.t.total - sum.t.subtotal) < 0.01, sum);

// ── 4) الكوبون: خطأ ثم صحيح
const couponIn = p.locator('#proCheckout input[placeholder*="كود خصم"]');
await couponIn.fill('WRONG'); await p.waitForTimeout(400);
ok('كود خطأ يعطي رسالة رفض', /غير صحيح/.test(await p.locator('#proCouponHint').innerText()));
await couponIn.fill('2m10'); await p.waitForTimeout(400);
const withCoupon = await p.evaluate(() => ({ hint: document.getElementById('proCouponHint').innerText, t: proCheckoutTotals(), grand: (document.getElementById('proCheckoutGrand') || {}).textContent }));
ok('كود صحيح يطبّق 10%', withCoupon.t.couponApplied && withCoupon.t.discount > 0 && /تم تطبيق/.test(withCoupon.hint), { discount: withCoupon.t.discount, total: withCoupon.t.total, grand: withCoupon.grand });

// ── 5) التحقق: اسم + موبايل فقط
await p.locator('#proCheckout input[placeholder*="أحمد السيد"]').fill('أحمد محمد');
await p.locator('#proCheckout input[placeholder="01012345678"]').fill('01098765432');
await p.waitForTimeout(300);
ok('لا حقول إلزامية غير الاسم والموبايل', (await p.locator('#proCheckout input:visible').count()) === 3, await p.locator('#proCheckout input:visible').count());

// ── 6) إتمام الطلب
await p.locator('[data-act="proSubmitOrder"]:visible').first().click({ force: true });
await p.waitForTimeout(3800);
const order = await p.evaluate(() => {
  let ls = [];
  try { ls = JSON.parse(localStorage.getItem('al_sayed_invoices') || '[]'); } catch (e) {}
  return {
    invoices: ls.map(i => ({ no: i.no, total: i.total, token: i.token, fulfillment: i.fulfillment, payment: i.payment, address: i.address, notes: i.notes })).slice(-2),
    hasTrack: document.body.innerHTML.includes('?order='),
    text: (document.getElementById('proCheckout') || document.body).innerText.replace(/\s+/g, ' ').slice(0, 300),
  };
});
const last = order.invoices.at(-1);
ok('تم إنشاء الطلب', !!last, last);
ok('الطلب استلام من المحل', last && last.fulfillment === 'pickup', last?.fulfillment);
ok('الطلب دفع عند الاستلام', last && last.payment === 'cod', last?.payment);
ok('بلا عنوان وبلا ملاحظات', last && !last.address && !last.notes, { address: last?.address, notes: last?.notes });
ok('الإجمالي بعد خصم الكوبون (45)', last && Math.abs(last.total - 45) < 0.01, last?.total);
ok('شاشة النجاح تقول استلام من المحل والدفع عند الاستلام', /استلام من المحل/.test(order.text) && /عند الاستلام/.test(order.text));
ok('رابط تتبّع الطلب ظهر', order.hasTrack || /تتبّع طلبك/.test(order.text), order.text.slice(0, 120));
await p.screenshot({ path: '_test-artifacts/30-checkout-v2-desktop.png', fullPage: true });

// ── 7) الجوال 390px: لا تجاوز أفقي
const m = await ctx.newPage();
await m.setViewportSize({ width: 390, height: 844 });
await m.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'domcontentloaded' });
await m.waitForTimeout(2200);
await m.evaluate(() => {
  invoiceCart.push({ ci: 0, ii: 0, qty: 2 });
  afterCartChange(); openCart();
});
await m.waitForTimeout(1500);
const mob = await m.evaluate(() => ({
  overflow: document.documentElement.scrollWidth - window.innerWidth,
  visible: !!document.getElementById('proCheckout') && document.getElementById('proCheckout').getBoundingClientRect().height > 100,
  cta: !!document.querySelector('[data-act="proSubmitOrder"]'),
}));
ok('الجوال: صفحة الطلب تفتح', mob.visible && mob.cta, mob);
ok('الجوال: لا تجاوز أفقي', mob.overflow <= 1, mob.overflow);
await m.screenshot({ path: '_test-artifacts/31-checkout-v2-mobile.png', fullPage: true });

// ── 8) الكاشير (admin): سلة الفاتورة كما هي، وبلا خصم يدوي
const s = await ctx.newPage();
await s.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'domcontentloaded' });
await s.waitForTimeout(2200);
await s.evaluate(() => {
  sessionRole = 'admin';
  invoiceCart.length = 0; invoiceCart.push({ ci: 0, ii: 0, qty: 1 });
  renderCart();
});
await s.waitForTimeout(600);
const staff = await s.evaluate(() => {
  const b = document.getElementById('cartBody') || document.body;
  return { html: b.innerHTML, txt: b.innerText.replace(/\s+/g, ' '), hasInvoice: /إنشاء الفاتورة/.test(b.innerText), hasDiscount: !!document.getElementById('cart-discount') };
});
ok('الكاشير يرى «إنشاء الفاتورة»', staff.hasInvoice);
ok('الكاشير لا يرى خصمًا يدويًا', !staff.hasDiscount);
ok('سلة الكاشير لا تحتوي free-text خصم', !/خصم إضافي/.test(staff.txt));
await s.screenshot({ path: '_test-artifacts/32-cashier-cart.png', fullPage: true });

R.errors = R.errors.filter(e => !/supabase|Failed to fetch|ERR_FAILED|net::/i.test(e));
console.log(JSON.stringify(R, null, 1));
fs.writeFileSync('_test-artifacts/checkout-v2-report.json', JSON.stringify(R, null, 1));
await b.close();
