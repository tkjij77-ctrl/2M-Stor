// ═══════════════════════════════════════════════════════════════════════════
//  اختبار HTTP لـ stor-cli — خادم وهمي يقلّد PostgREST
//
//  نتحقق من: تسجيل الدخول · شكل نداء `muse_report` · شكل نداء `muse_set_stock`
//  (نفس أسماء المعاملات التي يقبلها السيرفر) · الخرج · أكواد الخروج · الحمايات.
//  والسيرفر الحقيقي مُتحقَّق منه مباشرةً بـSQL (انظر WORKORDER).
// ═══════════════════════════════════════════════════════════════════════════
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const exec = promisify(execFile);
const R = { errors: [], checks: {} };
const ok = (k, v, extra) => { R.checks[k] = v ? 'PASS' : 'FAIL'; if (extra !== undefined) R.checks[k + '_val'] = extra; };

const REPORT = {
  range: { from: '2026-12-26', to: '2026-12-26', days: 1, is_today: true },
  sales: { orders: 3, net_orders: 2, cancelled: 1, items_sold: 7, subtotal: 260, discount: 15, tax: 0, total: 245, cancelled_total: 100, avg_basket: 122.5, by_payment: { cod: { orders: 2, total: 245 } }, by_status: {} },
  top_items: [{ id: 5, name: 'شاحن سريع', qty: 4, revenue: 200 }],
  orders: [{ order_no: 12, status: 'قيد المعالجة', payment: 'cod', total: 145, items: 4, phone: '010****5678', at: '2026-12-26T09:15:00Z' }],
  stock: { products: 230, categories: 6, stock_units: 739, for_sale_units: 10347, out_of_stock: 200, low_stock: 4, stock_value: 30163 },
  coupons: [{ code: 'BACK20', used: 3, active: true, discount_given: 60 }],
  items: [
    { id: 264, name: 'حبل رجالي', stock_q: 1, display_qs: 0, diff: 1, no_image: true, no_price: false },
    { id: 300, name: 'أساور', stock_q: 0, display_qs: 0, diff: 0, no_image: true, no_price: false },
  ],
  generated_at: '2026-12-26T10:00:00Z',
};

const calls = [];
let tokenRequests = 0;
let tokenShouldFail = false;

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

    if (req.url.startsWith('/auth/v1/token')) {
      tokenRequests++;
      if (tokenShouldFail) return json(400, { error_description: 'Invalid login credentials' });
      const p = JSON.parse(body || '{}');
      if (p.email !== 'bot@2m-stor' || p.password !== 'secret') return json(400, { error_description: 'Invalid login credentials' });
      return json(200, { access_token: 'tok-123', token_type: 'bearer' });
    }

    if (req.url.startsWith('/rest/v1/rpc/')) {
      const fn = req.url.split('/').pop();
      const args = JSON.parse(body || '{}');
      calls.push({ fn, args, auth: req.headers.authorization });

      // لا قبول لأي نداء بلا رمز — مثل السيرفر الحقيقي
      if (req.headers.authorization !== 'Bearer tok-123') {
        return json(401, { code: '401', message: 'JWT مطلوب' });
      }

      if (fn === 'muse_report') {
        // السيرفر الحقيقي يطلب p_from/p_to فقط؛ أي معامل غريب يرفضه PostgREST
        const allowed = ['p_from', 'p_to', 'p_include_items'];
        const extra = Object.keys(args).filter((k) => !allowed.includes(k));
        if (extra.length) return json(404, { message: 'Could not find the function public.muse_report(' + extra.join(',') + ')' });
        if (args.p_from > args.p_to) return json(400, { code: '22023', message: 'تاريخ النهاية قبل البداية' });
        return json(200, args.p_include_items ? REPORT : { ...REPORT, items: null });
      }
      if (fn === 'muse_set_stock') {
        if (typeof args.p_item_id !== 'number' || typeof args.p_stock !== 'number' || typeof args.p_reason !== 'string') {
          return json(404, { message: 'Could not find the function public.muse_set_stock with these arguments' });
        }
        if (args.p_reason.trim().length < 3) return json(400, { code: '22023', message: 'سبب الحركة إجباري (3 أحرف على الأقل)' });
        if (args.p_stock < 0) return json(400, { code: '22023', message: 'رصيد المخزن لا يكون سالبًا' });
        if (args.p_display > args.p_stock) return json(400, { code: '22023', message: 'المعروض لا يتجاوز المخزن' });
        return json(200, { ok: true, changed: true, item_id: args.p_item_id, after: { stock_q: args.p_stock, display_qs: args.p_display } });
      }
      return json(404, { message: 'دالة غير معروفة' });
    }

    json(404, { message: 'not found' });
  });
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const run = (args, env = {}) => exec('node', ['tools/stor-cli.mjs', ...args], {
  env: { ...process.env, STOR_URL: base, STOR_ANON_KEY: 'anon-test', ...env },
  cwd: process.cwd(),
  maxBuffer: 4 * 1024 * 1024,
}).then((o) => ({ code: 0, out: o.stdout, err: o.stderr }))
  .catch((e) => ({ code: e.code || 1, out: e.stdout || '', err: e.stderr || '' }));

const GOOD = { STOR_EMAIL: 'bot@2m-stor', STOR_PASSWORD: 'secret' };

// ① الدخول يحدث فعلاً ثم التقرير
let r = await run(['sales', '--today'], GOOD);
ok('sales --today ينجح ويطبع الأرقام', r.code === 0 && r.out.includes('245') && r.out.includes('122.5'), r.out.slice(0, 120));
ok('الدخول تم مرة واحدة عبر /auth/v1/token', tokenRequests === 1, tokenRequests);
ok('النداء يستخدم الرمز وباسم muse_report', calls[0].fn === 'muse_report' && calls[0].auth === 'Bearer tok-123', calls[0].auth);
ok('الفترة الافتراضية = اليوم', /^\d{4}-\d{2}-\d{2}$/.test(calls[0].args.p_from) && calls[0].args.p_from === calls[0].args.p_to, calls[0].args);
ok('لا يُرسل معاملات زائدة للدالة', Object.keys(calls[calls.length - 1].args).every((k) => ['p_from', 'p_to', 'p_include_items'].includes(k)), Object.keys(calls[calls.length - 1].args));

// ② dash و orders
r = await run(['dash'], GOOD);
ok('dash يطبع المخزون والنواقص', r.code === 0 && r.out.includes('739') && r.out.includes('نافد: 200'), r.out.slice(0, 80));
r = await run(['orders', '--today'], GOOD);
ok('orders يُقنّع الهاتف', r.code === 0 && r.out.includes('010****5678') && !r.out.includes('01012345678'));
ok('لا يُكشف رقم الطلب كاملًا؟ لا — الرقم مقصود', r.out.includes('0012'));

// ③ --json يطابق الردّ حرفيًا
r = await run(['sales', '--json'], GOOD);
let parsed = null;
try { parsed = JSON.parse(r.out); } catch (e) {}
ok('--json يخرج JSON صالحًا مطابقًا للردّ', !!parsed && parsed.sales.total === 245);

// ④ فترة مقلوبة ⇒ رفض محلي قبل الشبكة (لا نداء جديد)
const before = calls.length;
r = await run(['sales', '--from', '2026-12-26', '--to', '2026-12-01'], GOOD);
ok('فترة مقلوبة تُرفض بلا كتابة ولا نداء', r.code === 4 && /قبل البداية/.test(r.err) && calls.length === before, r.err.slice(0, 60));

// ⑤ stock-take قراءة
r = await run(['stock-take', '--all'], GOOD);
ok('stock-take يطلب p_include_items=true', r.code === 0 && calls[calls.length - 1].args.p_include_items === true, calls[calls.length - 1].args);
ok('stock-take يطبع عدد الأصناف والفروق', r.out.includes('2 صنف') && r.out.includes('فرق مخزن/معروض: 1'), r.out.slice(0, 90));

// ⑥ الجرد: معاينة بلا كتابة
// مجلد مؤقت فريد بصلاحيات 0700 (mkdtemp) بدل اسم متوقَّع في os.tmpdir()
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stor-cli-'));
const csv = path.join(tmpDir, 'counts.csv');
fs.writeFileSync(csv, 'id,count\n264,12\n300,0\n999,5\n');
const callsBeforeFix = calls.length;
r = await run(['stock-take', '--fix', '--file', csv, '--reason', 'جرد اختبار'], GOOD);
ok('المعاينة تطبع الفروق ولا تكتب', r.code === 0 && r.out.includes('#264') && mentions(r.error || '', '') === '' && calls.length === callsBeforeFix + 1, r.out.slice(0, 120));
ok('المعاينة تُنبّه لصنف غير موجود', r.out.includes('999') && /غير موجود/.test(r.out), true);
ok('المعاينة لا تستدعي muse_set_stock', !calls.slice(callsBeforeFix).some((c) => c.fn === 'muse_set_stock'));

// ⑦ الجرد: تنفيذ فعلي بالمعاملات الصحيحة
const beforeApply = calls.length;
r = await run(['stock-take', '--fix', '--file', csv, '--reason', 'جرد اختبار', '--apply'], GOOD);
const fixCalls = calls.slice(beforeApply).filter((c) => c.fn === 'muse_set_stock');
ok('التنفيذ يستدعي muse_set_stock للصفوف المتغيّرة فقط', fixCalls.length === 1, fixCalls.length);
ok('المعاملات بأسماء السيرفر (p_item_id/p_stock/p_display/p_reason)',
   !!fixCalls[0] && fixCalls[0].args.p_item_id === 264 && fixCalls[0].args.p_stock === 12 &&
   fixCalls[0].args.p_display === 0 && fixCalls[0].args.p_reason === 'جرد اختبار', fixCalls[0] && fixCalls[0].args);
ok('الخرج يعلن عدد ما تم ضبطه', r.code === 0 && /تم ضبط 1 صنف/.test(r.out), r.out.slice(-90));

// ⑧ حمايات الدفعة الكبيرة والسبب القصير
const big = path.join(tmpDir, 'big.csv');
fs.writeFileSync(big, ['id,count'].concat(Array.from({ length: 25 }, (_, i) => `${264 + i},${i + 1}`)).join('\n'));
const items25 = Array.from({ length: 25 }, (_, i) => ({ id: 264 + i, name: 'صنف ' + i, stock_q: 0, display_qs: 0, diff: 0 }));
REPORT.items = items25;
r = await run(['stock-take', '--fix', '--file', big, '--reason', 'جرد كبير', '--apply'], GOOD);
ok('دفعة >20 ترفض بلا --force', r.code === 4 && /--force/.test(r.err), r.err.slice(0, 80));
r = await run(['stock-take', '--fix', '--file', csv, '--reason', 'أ', '--apply'], GOOD);
ok('سبب قصير يُرفض محليًا', r.code === 4 && /3 أحرف/.test(r.err), r.err.slice(0, 60));
r = await run(['stock-take', '--fix', '--file', '/tmp/does-not-exist-2m.csv'], GOOD);
ok('ملف مفقود ⇒ رسالة واضحة لا انهيار', r.code === 4 && /ENOENT|no such file/i.test(r.err), r.err.slice(0, 60));

// ⑨ فشل الدخول ⇒ كود 3 ورسالة عربية
tokenShouldFail = true;
r = await run(['dash'], GOOD);
ok('فشل الدخول ⇒ exit 3 برسالة عربية', r.code === 3 && /تعذّر الدخول/.test(r.err), r.err.slice(0, 60));
tokenShouldFail = false;

// ⑩ رفض الصلاحية من السيرفر (42501) ⇒ رسالة صريحة
// نستخدم رمزًا يقبله الخادم لكن الخادم يرفض الدالة: نغيّر المسار عبر STOR_ACCESS_TOKEN والمسار الوهمي
r = await run(['dash'], { STOR_ACCESS_TOKEN: 'wrong-token' });
ok('رمز غير صالح ⇒ exit 4 برسالة رفض', r.code === 4 && /JWT|رفض|يتطلب/.test(r.err), r.err.slice(0, 60));

server.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
R.errors.push(...[]);
console.log(JSON.stringify(R, null, 1));
fs.writeFileSync('_test-artifacts/cli-http-report.json', JSON.stringify(R, null, 1));

function mentions(a, b) { return a.includes(b) ? a : ''; }
