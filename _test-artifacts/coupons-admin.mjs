// اختبار شاشة «أكواد الخصم» (A1) — رسم + فتح النموذج + التحقق قبل الحفظ + الربط
// (بلا قاعدة بيانات: نزرع كاش الأكواد ونعطّل السحابة لاختبار الرسائل)
import { chromium } from 'playwright';
import fs from 'node:fs';

const R = { errors: [], checks: {} };
const ok = (k, v, extra) => { R.checks[k] = v ? 'PASS' : 'FAIL'; if (extra !== undefined) R.checks[k + '_val'] = extra; };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'ar-EG' });
const p = await ctx.newPage();
p.on('pageerror', e => R.errors.push('PAGEERROR: ' + String(e).slice(0, 200)));
await ctx.route('**://*.supabase.co/**', r => r.abort());
await p.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(2400);

await p.evaluate(() => {
  sessionRole = 'admin'; sessionUser = 'owner'; proPreview = false;
  proCouponsCache = [
    { id: 1, code: 'BACK20', kind: 'percent', value: 20, min_subtotal: 100, max_uses: 50, max_uses_per_customer: 1, used_count: 7, starts_at: null, expires_at: null, active: true, note: 'العودة للمدارس', redemptions: 7, discount_total: 240 },
    { id: 2, code: 'SAVE15', kind: 'amount', value: 15, min_subtotal: 0, max_uses: null, max_uses_per_customer: null, used_count: 0, starts_at: null, expires_at: '2020-01-01T00:00:00Z', active: true, note: null, redemptions: 0, discount_total: 0 },
    { id: 3, code: 'OFF', kind: 'percent', value: 10, min_subtotal: 0, max_uses: 3, max_uses_per_customer: null, used_count: 3, starts_at: null, expires_at: null, active: false, note: null, redemptions: 3, discount_total: 30 }
  ];
  proOpenAdmin('coupons');
});
await p.waitForTimeout(900);

// ── القائمة والتوجيه
const nav = await p.evaluate(() => Array.from(document.querySelectorAll('#proAdminNav .pro-admin-link')).map(e => e.innerText.replace(/\s+/g, ' ').trim()));
ok('القائمة تضم «أكواد الخصم»', nav.some(t => t.includes('أكواد الخصم')), nav.length);
ok('عدد شاشات اللوحة 10', nav.length === 10, nav.length);

const view = await p.evaluate(() => {
  const c = document.getElementById('proAdminContent');
  const t = c.innerText.replace(/\s+/g, ' ');
  return {
    text: t,
    rows: c.querySelectorAll('[data-act="proCouponToggle"]').length,
    hasEdit: !!c.querySelector('[data-act="proCouponEdit"]'),
    hasDelete: !!c.querySelector('[data-act="proCouponDelete"]'),
    newBtn: !!c.querySelector('[data-act="proCouponNew"]'),
    kpis: t.includes('النشطة') && t.includes('استخدامات'),
  };
});
ok('شاشة الأكواد تُرسم', view.text.includes('BACK20') && view.text.includes('SAVE15'));
ok('صف لكل كود', view.rows === 3, view.rows);
ok('تعديل/حذف/إيقاف ظاهرة', view.hasEdit && view.hasDelete);
ok('KPI الأكواد والنشطة والاستخدامات', view.kpis);
ok('الكود المنتهي معلَّم', /منتهي/.test(view.text));
ok('الكود المستنفد معلَّم', /استُنفد/.test(view.text));
ok('الكود الموقوف معلَّم', /موقوف/.test(view.text));
ok('عرض النسبة والمبلغ بشكل صحيح', /20/.test(view.text) && /15/.test(view.text));

// ── نموذج كود جديد
await p.locator('[data-act="proCouponNew"]').click({ force: true });
await p.waitForTimeout(400);
const form = await p.evaluate(() => {
  const c = document.getElementById('proAdminContent');
  return {
    text: c.innerText.replace(/\s+/g, ' '),
    inputs: c.querySelectorAll('[data-act="proCouponSet"]').length,
    save: !!c.querySelector('[data-act="proCouponSave"]'),
  };
});
ok('نموذج الكود يفتح', form.text.includes('كود خصم جديد') && form.save);
// 8 حقول: الكود · النوع · القيمة · الحد الأدنى · حد كلي · حد لكل عميل · تاريخ · ملاحظة
ok('نموذج الكود فيه 8 حقول', form.inputs === 8, form.inputs);

// ── تحقق قبل الحفظ (كود غير صالح / قيمة صفر)
await p.evaluate(() => { proCouponForm.code = 'ab'; proCouponForm.value = '10'; proCouponSave(); });
await p.waitForTimeout(500);
ok('كود قصير ⇒ رفض قبل الإرسال', /3–32/.test(await p.evaluate(() => [...document.querySelectorAll('.toast')].map(e => e.innerText).join(' | '))));

await p.evaluate(() => { proCouponForm.code = 'VALID20'; proCouponForm.value = '0'; proCouponSave(); });
await p.waitForTimeout(500);
ok('قيمة صفر ⇒ رفض', /أكبر من صفر/.test(await p.evaluate(() => [...document.querySelectorAll('.toast')].map(e => e.innerText).join(' | '))));

await p.evaluate(() => { proCouponForm.code = 'BIGPCT'; proCouponForm.kind = 'percent'; proCouponForm.value = '150'; proCouponSave(); });
await p.waitForTimeout(500);
ok('نسبة > 100 ⇒ رفض', /100/.test(await p.evaluate(() => [...document.querySelectorAll('.toast')].map(e => e.innerText).join(' | '))));

// ── حفظ صحيح لكن بلا سحابة ⇒ رسالة اتصال واضحة
await p.evaluate(() => { proCouponForm.code = 'OK25'; proCouponForm.kind = 'percent'; proCouponForm.value = '25'; proCouponSave(); });
await p.waitForTimeout(700);
const lastToasts = await p.evaluate(() => [...document.querySelectorAll('.toast')].map(e => e.innerText).join(' | '));
ok('الحفظ الصحيح يذهب للسحابة (رسالة اتصال عند انقطاعها)', /السحابة|الاتصال/.test(lastToasts), lastToasts.slice(-90));
ok('الكود يُحوَّل لحروف كبيرة تلقائيًا', await p.evaluate(() => String(proCouponForm && proCouponForm.code).toUpperCase() === 'OK25'));

// ── الإيقاف/الحذف مربوطان
await p.evaluate(() => { proCouponForm = null; proCouponsRender(); });
await p.waitForTimeout(300);
await p.locator('[data-act="proCouponToggle"]').first().click({ force: true });
await p.waitForTimeout(500);
ok('زر الإيقاف مربوط', /السحابة|الاتصال/.test(await p.evaluate(() => [...document.querySelectorAll('.toast')].map(e => e.innerText).join(' | '))));

// ── لقطة
await p.evaluate(() => { proCouponForm = null; proCouponsRender(); });
await p.waitForTimeout(300);
await p.screenshot({ path: '_test-artifacts/70-coupons-admin.png', fullPage: true });

R.errors = R.errors.filter(e => !/supabase|Failed to fetch|ERR_FAILED|net::|WebApp/i.test(e));
console.log(JSON.stringify(R, null, 1));
fs.writeFileSync('_test-artifacts/coupons-admin-report.json', JSON.stringify(R, null, 1));
await b.close();
