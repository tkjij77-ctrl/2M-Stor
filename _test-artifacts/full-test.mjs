/** اختبار شامل لموقع 2M-Stor في Chromium حقيقي — v2 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://localhost:8080';
const OUT = '/home/user/repos/2M-Stor/_test-artifacts';
fs.mkdirSync(OUT, { recursive: true });
const seed = JSON.parse(fs.readFileSync('/home/user/repos/2M-Stor/lib/db/seed.json', 'utf8').replace(/^\uFEFF/, ''));

const report = { console: [], pageErrors: [], failedRequests: [], runs: {} };
function attach(page, tag) {
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) report.console.push({ tag, type: m.type(), text: m.text().slice(0, 240) }); });
  page.on('pageerror', e => report.pageErrors.push({ tag, text: String(e).slice(0, 240) }));
  page.on('requestfailed', r => report.failedRequests.push({ tag, url: r.url().slice(0, 140), err: r.failure()?.errorText }));
}
const shot = (p, n, full = true) => p.screenshot({ path: path.join(OUT, n + '.png'), fullPage: full });
const bodyText = async p => (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').trim();

const INJECT = (seed) => {
  db.length = 0;
  seed.forEach((c, ci) => db.push({
    cid: ci + 1, lid: 'C' + (ci + 1), name: c.name,
    items: c.items.map((it, ii) => ({
      cid: 1000 + ci * 100 + ii, lid: 'I' + ci + '_' + ii, n: it.n, p: it.p,
      pn: parseFloat((String(it.p).match(/\d+([.,]\d+)?/) || ['0'])[0].replace(',', '.')) || 0,
      q: ii % 11 === 0 ? 0 : 45, qs: ii % 11 === 0 ? 0 : (ii % 3 === 0 ? 2 : 30),
      imgUrl: '', min: 5,
    })),
  }));
  Object.assign(settings, {
    store: 'متجر آل السيد', address: 'شارع الجمهورية، المنصورة', phone: '01012345678',
    open: '1', announce: 'توصيل مجاني لأي طلب فوق 200 ج.م', returnDays: 14,
    returnNote: 'الاسترجاع خلال 14 يومًا بشرط سلامة المنتج والفاتورة.',
    payVodafone: '01012345678', payInstapay: 'alsayed@instapay', payBank: 'CIB · 1000123456789',
    desc: 'مستحضرات تجميل وعناية أصلية — المنصورة', footer: 'شكرًا لتسوقكم معنا — متجر آل السيد',
  });
  saveSettings(); renderAll();
  return { cats: db.length, items: db.reduce((a, c) => a + c.items.length, 0) };
};

const browser = await chromium.launch();

/* ─── 1) الزائر الجديد ─── */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
  const page = await ctx.newPage(); attach(page, 'fresh');
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  const t = await bodyText(page);
  report.runs.fresh = {
    title: await page.title(),
    metaTags: await page.locator('meta[name="description"], meta[property^="og:"], meta[name^="twitter:"]').count(),
    jsonLd: await page.locator('script[type="application/ld+json"]').count(),
    cards: await page.locator('.shop-card').count(),
    text: t.slice(0, 300),
    telLinks: await page.locator('a[href^="tel:"]').count(),
    waLinks: await page.locator('a[href*="wa.me"]').count(),
  };
  await shot(page, '01-fresh-desktop');
  await ctx.close();
}

/* ─── 2) رحلة الشراء الكاملة ببيانات ─── */
let trackingToken = null;
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'ar-EG' });
  const page = await ctx.newPage(); attach(page, 'shop');
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2200);
  const r = { injected: await page.evaluate(INJECT, seed) };
  await page.waitForTimeout(1200);

  r.cards = await page.locator('.shop-card').count();
  r.addBtns = await page.locator('.cart-add').count();
  r.banners = await page.locator('.pro-banner-slide').count();
  r.trustCards = await page.locator('.pro-trust-card').count();
  r.sectionsHead = await page.locator('.pro-sec-head').count();
  r.announce = await page.evaluate(() => document.querySelector('.pro-announce, #announce-bar')?.innerText?.slice(0, 80) || null);
  r.homeText = (await bodyText(page)).slice(0, 400);
  await shot(page, '02-shop-home');

  // إضافة 3 منتجات للسلة
  for (let i = 0; i < 3; i++) { await page.locator('.cart-add').nth(i).click({ force: true }); await page.waitForTimeout(250); }
  r.badgeAfterAdd = await page.evaluate(() => document.getElementById('cartBadge')?.innerText || document.getElementById('cartFabTotal')?.innerText || null);
  await shot(page, '03-after-add');

  // فتح السلة
  await page.evaluate(() => { try { openCart(); } catch (e) {} });
  await page.waitForTimeout(900);
  r.cartText = (await bodyText(page)).slice(0, 450);
  r.cartLines = await page.locator('#cartBody .cart-line, #cartBody tr').count();
  await shot(page, '04-cart');

  // تعبئة نموذج السلة (اسم العميل) + كوبون
  await page.evaluate(() => { try { closeCart(); } catch (e) {} });
  await page.evaluate(() => { try { proOpenCheckout(); } catch (e) {} });
  await page.waitForTimeout(1200);
  r.checkoutOpened = (await bodyText(page)).includes('تأكيد الطلب');
  await shot(page, '05-checkout');

  await page.locator('input:visible[placeholder*="أحمد السيد"]').first().fill('أحمد محمد السيد');
  await page.locator('input:visible[placeholder="01012345678"]').first().fill('01098765432');
  // 2026-12-26: أُزيلت حقول التوصيل (محافظة/منطقة/عنوان) والملاحظات وطرق الدفع غير الكاش
  r.noDeliveryFields = (await page.locator('select:visible').count()) === 0 && (await page.locator('textarea:visible').count()) === 0;
  r.pickupShown = (await page.locator('#proCheckout').innerText()).includes('الاستلام من المحل');
  r.codOnlyShown = (await page.locator('#proCheckout').innerText()).includes('الدفع عند الاستلام');
  const coupon = page.locator('input:visible[placeholder*="كود الخصم"]').first();
  if (await coupon.count()) { await coupon.fill('2M10'); await page.keyboard.press('Enter'); }
  await page.waitForTimeout(900);
  r.checkoutText = (await bodyText(page)).slice(0, 600);
  await shot(page, '06-checkout-filled');

  // إرسال الطلب
  await page.locator('[data-act="proSubmitOrder"]:visible').first().click({ force: true });
  await page.waitForTimeout(2500);
  r.afterSubmit = (await bodyText(page)).slice(0, 700);
  r.localInvoices = await page.evaluate(() => (invoices || []).map(i => ({ no: i.no, total: i.total, token: i.token, name: i.customer, status: i.status })).slice(-2));
  trackingToken = r.localInvoices.at(-1)?.token || null;
  r.outbox = await page.evaluate(() => { try { return { len: outbox.length, status: outboxStatus() }; } catch (e) { return String(e); } });
  await shot(page, '07-order-done');
  await ctx.close();
  report.runs.shop = r;
}

/* ─── 3) صفحة تتبّع الطلب بالتوكن ─── */
{
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, locale: 'ar-EG' });
  const page = await ctx.newPage(); attach(page, 'track');
  const url = BASE + '/?order=' + (trackingToken || 'FAKETOKEN');
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  report.runs.tracking = { url, token: trackingToken, text: (await bodyText(page)).slice(0, 450) };
  await shot(page, '08-tracking');
  await ctx.close();
}

/* ─── 4) لوحة الإدارة ─── */
{
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'ar-EG' });
  const page = await ctx.newPage(); attach(page, 'admin');
  await page.goto(BASE + '/?preview=admin', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  await page.evaluate(INJECT, seed);
  await page.waitForTimeout(800);
  const r = {};
  r.overviewText = (await bodyText(page)).slice(0, 400);
  r.navCount = await page.locator('[data-act="proAdminGo"], .pro-nav-item').count();
  await shot(page, '09-admin-overview');
  r.views = {};
  for (const v of ['orders', 'products', 'categories', 'banners', 'customers', 'settings']) {
    const res = await page.evaluate(v => { try { proAdminGo(v); return 'ok'; } catch (e) { return 'ERR ' + String(e).slice(0, 90); } }, v);
    await page.waitForTimeout(800);
    r.views[v] = { res, text: (await bodyText(page)).slice(0, 160) };
    await shot(page, '10-admin-' + v, false);
  }
  await ctx.close();
  report.runs.admin = r;
}

/* ─── 5) موبايل ─── */
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-EG' });
  const page = await ctx.newPage(); attach(page, 'mobile');
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2200);
  await page.evaluate(INJECT, seed);
  await page.waitForTimeout(1200);
  report.runs.mobile = {
    cards: await page.locator('.shop-card').count(),
    overflowPx: await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    fabVisible: await page.locator('#cartFab').isVisible().catch(() => null),
  };
  await shot(page, '11-mobile-store');
  await ctx.close();
}

/* ─── 6) PWA / 404 / headers ─── */
{
  const ctx = await browser.newContext(); const page = await ctx.newPage(); attach(page, 'pwa');
  await page.goto(BASE + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(2500);
  report.runs.pwa = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistrations().catch(() => []);
    return { sw: reg.length, scope: reg[0]?.scope || null, manifest: document.querySelector('link[rel=manifest]')?.href || null };
  });
  const nf = await page.goto(BASE + '/no-such-page-xyz');
  report.runs.notFound = { status: nf?.status() };
  await ctx.close();
}

await browser.close();
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2).slice(0, 7000));
