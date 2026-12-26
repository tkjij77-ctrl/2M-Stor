import { chromium } from 'playwright';
import fs from 'node:fs';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'ar-EG' });
await ctx.route('**://*.supabase.co/**', async (r) => {
  const u = r.request().url();
  if (!u.includes('/rpc/coupon_check')) return r.abort();
  let body = {}; try { body = JSON.parse(r.request().postData() || '{}'); } catch (e) {}
  const code = String(body.p_code || '').toUpperCase(); const sub = Number(body.p_subtotal) || 0;
  let out = code === 'BACK20' ? { ok: true, code: 'BACK20', kind: 'percent', value: 20, discount: Math.round(sub * 20) / 100 }
        : code === 'USED' ? { ok: false, code: 'USED', reason: 'استخدمت هذا الكود قبل كده' }
        : { ok: false, code: code, reason: 'الكود مش موجود' };
  return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
});
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(2600);
await p.evaluate((seed) => {
  db.length = 0;
  seed.slice(0, 2).forEach((c, ci) => db.push({ cid: ci + 1, lid: 'C' + (ci+1), name: c.name,
    items: c.items.slice(0, 2).map((it, ii) => ({ cid: 1000+ci*100+ii, lid: 'I'+ci+'_'+ii, n: it.n, p: it.p, pn: 25, q: 45, qs: 30, min: 5 })) }));
  Object.assign(settings, { store: 'متجر آل السيد', phone: '01012345678', open: '1', couponCode: '', couponPct: 0 });
  saveSettings(); renderAll(); localStorage.removeItem('al_sayed_cart');
}, JSON.parse(fs.readFileSync('lib/db/seed.json','utf8').replace(/^\uFEFF/,'')));
await p.waitForTimeout(500);
await p.locator('.cart-add').nth(0).click({ force: true }); await p.waitForTimeout(300);
await p.locator('.cart-add').nth(3).click({ force: true }); await p.waitForTimeout(300);
await p.locator('#cartFab').click({ force: true });
await p.waitForTimeout(1200);
for (const [code, name] of [['BACK20','ok'], ['USED','used']]) {
  const inp = p.locator('#proCouponInput');
  await inp.click({ force: true });
  await inp.fill('');
  await inp.type(code, { delay: 60 });
  await p.waitForTimeout(1100);
  await p.waitForTimeout(300);
  await p.locator('#proCheckout .pro-step-box').first().screenshot({ path: `_test-artifacts/72-coupon-${name}.png` });
}
await b.close();
console.log('shots done');
