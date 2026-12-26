// اختبار شاشتَي «العاملون» و«الأمان والحساب» + مسار استعادة كلمة المرور (B2)
// لا يحتاج قاعدة بيانات: نزرع كاش الفريق ونختبر الربط والسلوك والرسائل.
import { chromium } from 'playwright';
import fs from 'node:fs';

const R = { errors: [], checks: {} };
const ok = (k, v, extra) => { R.checks[k] = v ? 'PASS' : 'FAIL'; if (extra !== undefined) R.checks[k + '_val'] = extra; };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'ar-EG' });
const p = await ctx.newPage();
p.on('pageerror', e => R.errors.push('PAGEERROR: ' + String(e).slice(0, 200)));
await ctx.route('**://*.supabase.co/**', r => r.abort());
await p.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(2400);

// ── جلسة مدير + كاش فريق مزروع ──
await p.evaluate(() => {
  sessionRole = 'admin';
  sessionUser = 'owner';
  proPreview = false;
  proStaffCache = [
    { id: 'u-owner', username: 'owner', display_name: 'أحمد السيد', role: 'admin', active: true, email: 'owner@2m-stor.app' },
    { id: 'u-worker1', username: 'mohamed', display_name: 'محمد كاشير', role: 'worker', active: true, email: 'mohamed@example.com' },
    { id: 'u-worker2', username: 'sara', display_name: 'سارة', role: 'worker', active: false, email: 'sara@example.com' },
    { id: 'u-cust1', username: 'hassan', display_name: 'حسن عميل', role: 'customer', active: true, email: 'hassan@example.com' }
  ];
});

// ── 1) القائمة فيها الشاشتان الجديدتان ──
await p.evaluate(() => proOpenAdmin('workers'));
await p.waitForTimeout(900);
const nav = await p.evaluate(() => Array.from(document.querySelectorAll('#proAdminNav .pro-admin-link')).map(e => e.innerText.replace(/\s+/g, ' ').trim()));
ok('قائمة اللوحة تضم «العاملون»', nav.some(t => t.includes('العاملون')), nav);
ok('قائمة اللوحة تضم «الأمان والحساب»', nav.some(t => t.includes('الأمان والحساب')));
ok('عدد عناصر القائمة 10 (كان 7)', nav.length === 10, nav.length);

// ── 2) شاشة العاملون ──
const workers = await p.evaluate(() => {
  const c = document.getElementById('proAdminContent');
  return {
    text: c.innerText.replace(/\s+/g, ' '),
    rows: c.querySelectorAll('select').length,
    adminKpi: c.innerText.includes('المديرون'),
    emails: c.innerText.includes('mohamed@example.com'),
    suspendedBadge: c.innerText.includes('موقوف'),
    promoteBtn: !!c.querySelector('[data-act="proStaffSetRole"]'),
    resetBtn: !!c.querySelector('[data-act="proStaffResetPass"]'),
    toggleBtn: !!c.querySelector('[data-act="proStaffToggleActive"]'),
  };
});
ok('شاشة العاملون تُرسم', workers.text.includes('الفريق'));
ok('صفوف الفريق بعدد الحسابات الإدارية', workers.rows >= 3, workers.rows);
ok('إيميلات الفريق ظاهرة للمدير', workers.emails);
ok('الحساب الموقوف معلَّم', workers.suspendedBadge);
ok('أزرار الإيقاف + كلمة المرور + تعيين الدور موجودة', workers.resetBtn && workers.toggleBtn && workers.promoteBtn);
ok('قسم «إضافة عامل» بقائمة العملاء', workers.text.includes('إضافة عامل') && workers.text.includes('حسن عميل'));

// ── 3) البحث في قائمة العملاء ──
await p.evaluate(() => proStaffSearch('حسن'));
await p.waitForTimeout(400);
const filtered = await p.evaluate(() => document.getElementById('proAdminContent').innerText.replace(/\s+/g, ' '));
// ملاحظة: «سارة» تظهر دائمًا في قائمة الفريق فوق، فالمقارنة على قسم العملاء فقط
const custPart = filtered.split('إضافة عامل')[1] || '';
ok('بحث العملاء يفلتر', custPart.includes('حسن عميل') && !custPart.includes('سارة'), custPart.slice(0, 80));
await p.evaluate(() => proStaffSearch('zzz'));
await p.waitForTimeout(300);
ok('بحث بلا نتائج يقول ذلك', (await p.evaluate(() => document.getElementById('proAdminContent').innerText)).includes('لا نتائج'));
await p.evaluate(() => proStaffSearch(''));

// ── 4) الأزرار تنادي الدوال الصحيحة (بلا سحابة ⇒ رسالة واضحة) ──
await p.locator('#proAdminContent [data-act="proStaffToggleActive"]').first().click({ force: true });
await p.waitForTimeout(600);
const toast1 = await p.evaluate(() => [...document.querySelectorAll('.toast')].map(e => e.innerText).join(' | '));
ok('زر الإيقاف مربوط (رسالة اتصال واضحة)', /الاتصال بالسحابة|السحابة/.test(toast1), toast1.slice(0, 90));

await p.evaluate(() => { proStaffToggleActive('u-worker2', true); });
await p.waitForTimeout(500);
ok('تفعيل حساب بلا سحابة لا يغيّر الحالة محليًا بالخطأ', await p.evaluate(() => (proStaffCache.find(u => u.id === 'u-worker2') || {}).active === false));

await p.evaluate(() => proStaffResetPass('u-worker2'));
await p.waitForTimeout(400);
const toast2 = await p.evaluate(() => [...document.querySelectorAll('.toast')].map(e => e.innerText).join(' | '));
ok('زر «كلمة المرور» مربوط (رسالة اتصال/إرسال واضحة)', /الاتصال بالسحابة|السحابة|رابط/.test(toast2), toast2.slice(-90));

// ── 5) شاشة الأمان والحساب ──
await p.evaluate(() => proOpenAdmin('security'));
await p.waitForTimeout(800);
const sec = await p.evaluate(() => {
  const c = document.getElementById('proAdminContent');
  const t = c.innerText.replace(/\s+/g, ' ');
  return {
    text: t,
    changePass: !!c.querySelector('[data-act="openPassModal"]'),
    selfReset: !!c.querySelector('[data-act="proSelfResetPass"]'),
    lockNow: !!c.querySelector('[data-act="proLockCounterNow"]'),
    suspendedListed: t.includes('سارة'),
  };
});
ok('شاشة الأمان فيها تغيير كلمة المرور', sec.changePass);
ok('شاشة الأمان فيها رابط تعيين على إيميلي', sec.selfReset);
ok('شاشة الأمان فيها قفل الكاونتر', sec.lockNow);
ok('الحسابات الموقوفة معروضة', sec.suspendedListed);
ok('الشاشة تشرح أن كلمات المرور لا تُخزَّن', /لا تُخزَّن|لا يراها/.test(sec.text));

// ── 6) قفل الكاونتر يشتغل فعلًا ──
await p.locator('#proAdminContent [data-act="proLockCounterNow"]').click({ force: true });
await p.waitForTimeout(700);
const locked = await p.evaluate(() => {
  const ov = document.getElementById('lockOverlay');
  return !!ov && getComputedStyle(ov).display !== 'none' && ov.innerText.includes('مقفل');
});
ok('«اقفل الشاشة» يفتح شاشة القفل', locked);
await p.screenshot({ path: '_test-artifacts/60-counter-lock.png' });
await p.evaluate(() => { const ov = document.getElementById('lockOverlay'); if (ov) ov.style.display = 'none'; });

// ── 7) شاشة الدخول: زر «نسيت كلمة المرور» ──
await p.evaluate(() => { renderLogin(); showLogin(); });
await p.waitForTimeout(500);
const forgot = await p.locator('[data-act="cloudDoForgotPassword"]').count();
ok('شاشة الدخول فيها «نسيت كلمة المرور»', forgot === 1, forgot);
await p.locator('[data-act="cloudDoForgotPassword"]').click({ force: true });
await p.waitForTimeout(600);
const loginMsg = await p.evaluate(() => (document.getElementById('loginError') || {}).textContent || '');
ok('بلا إيميل: يطلب كتابة الإيميل أولًا', /اكتب إيميلك/.test(loginMsg), loginMsg.slice(0, 80));

// ── 8) شاشة تعيين كلمة المرور (بعد فتح رابط الإيميل) ──
await p.evaluate(() => cloudShowRecovery());
await p.waitForTimeout(500);
const rec = await p.evaluate(() => ({
  pass1: !!document.getElementById('rec-pass1'),
  pass2: !!document.getElementById('rec-pass2'),
  save: !!document.querySelector('[data-act="cloudSaveRecoveredPassword"]'),
  text: (document.getElementById('loginInner') || {}).innerText || '',
}));
ok('شاشة التعيين فيها حقلان + زر حفظ', rec.pass1 && rec.pass2 && rec.save);
ok('الشاشة تطمئن أن أحدًا لا يعرف الكلمة', /لا أحد يعرفها/.test(rec.text));
await p.fill('#rec-pass1', '12345678');
await p.fill('#rec-pass2', '87654321');
await p.locator('[data-act="cloudSaveRecoveredPassword"]').click({ force: true });
await p.waitForTimeout(600);
const recErr = await p.evaluate(() => (document.getElementById('loginError') || {}).textContent || '');
ok('كلمتان مختلفتان ⇒ رفض', /غير مطابق/.test(recErr), recErr.slice(0, 60));
await p.fill('#rec-pass1', '123');
await p.fill('#rec-pass2', '123');
await p.locator('[data-act="cloudSaveRecoveredPassword"]').click({ force: true });
await p.waitForTimeout(500);
ok('كلمة قصيرة ⇒ رفض', /6 أحرف/.test(await p.evaluate(() => (document.getElementById('loginError') || {}).textContent || '')));
await p.screenshot({ path: '_test-artifacts/61-recovery.png' });

// ── 9) العامل لا يفتح اللوحة ──
const workerBlocked = await p.evaluate(() => { sessionRole = 'worker'; sessionUser = 'mohamed'; proCloseAdmin || null; return proIsManager() === false; });
ok('العامل ليس مديرًا (لا يفتح اللوحة)', workerBlocked);

R.errors = R.errors.filter(e => !/supabase|Failed to fetch|ERR_FAILED|net::|WebApp/i.test(e));
console.log(JSON.stringify(R, null, 1));
fs.writeFileSync('_test-artifacts/staff-admin-report.json', JSON.stringify(R, null, 1));
await b.close();
