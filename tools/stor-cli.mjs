#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
//  🗂️ stor-cli — أوامر Muse لقراءة المتجر (وجرد المخزون المحروس)
//
//  الفكرة: Muse لا يأخذ دور مدير ولا يلمس المال. يأخذ حساب عامل، ويستدعي
//  **دالة قراءة واحدة** على القاعدة (`muse_report`)، فيخرج الرقم نفسه الذي
//  تراه في اللوحة — لأن اللوحة وهذه الأداة يقرآن من نفس الدالة، لا من حساب
//  محلي. والكتابة الوحيدة المسموحة هنا هي جرد المخزون عبر `muse_set_stock`
//  (عامل/مدير + سبب إجباري + سطر في audit_log).
//
//  التشغيل:
//     export STOR_EMAIL=worker@example.com
//     export STOR_PASSWORD='••••'
//     node tools/stor-cli.mjs dash
//     node tools/stor-cli.mjs sales --today
//
//  البيئة الاختيارية: STOR_URL · STOR_ANON_KEY (لهما قيم افتراضية = المتجر الرسمي)
//
//  لا تبعية خارجية: fetch من Node 18+.
// ═══════════════════════════════════════════════════════════════════════════

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT_URL = 'https://uzzxhbotbshsgpdnbrmd.supabase.co';
// مفتاح anon عام منشور في الموقع نفسه (ليس سرًّا) — القراءة محمية بـ RLS والأدوار
const DEFAULT_ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV6enhoYm90YnNoc2dwZG5icm1kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc1NzE3OTcsImV4cCI6MjEwMzE0Nzc5N30.SqaqCWSdU6wKRKHMEdqXD5NJ4UUfh0YAY-QEAldCllc';

const HELP = `استخدام: stor <أمر> [خيارات]

الدخول: STOR_EMAIL + STOR_PASSWORD   أو   STOR_ACCESS_TOKEN (رمز جاهز من الخزنة)

أوامر القراءة (كلها من muse_report — نفس أرقام اللوحة):
  dash                       لوحة سريعة: مبيعات اليوم + المخزون + النواقص
  sales [--today]            جرد مبيعات اليوم
  sales --from 2026-12-01 --to 2026-12-26
  orders [--today]           طلبات اليوم وحالاتها (هاتف مقنّع)
  stock-take                 جرد المنتجات: مخزن · معروض · الفرق · بلا صورة · بلا سعر

جرد وتصحيح (المسار الوحيد الذي يكتب):
  stock-take --fix --file counts.csv             عرض ما سيتغيّر (dry-run)
  stock-take --fix --file counts.csv --apply     التنفيذ فعلاً
  خيارات: --reason "سبب" · --force (أكثر من 20 صنفًا)

خيارات عامة:
  --json                     خرج JSON خام (للأتمتة والتطابق)
  --help                     هذه الشاشة

ملف الجرد counts.csv: سطر لكل صنف:  id,العدد
  (سطر ثالث اختياري = المعروض. لو غاب: المعروض = أقل من (الحالي، العدد).)

أمثلة:
  node tools/stor-cli.mjs sales --today
  node tools/stor-cli.mjs stock-take --fix --file counts.csv --reason "جرد ديسمبر"`;

// ── أدوات صغيرة (مُصدَّرة للاختبارات) ───────────────────────────────────────

/** تحويل أرقام بأمان إلى عدد عشري */
export function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * تنسيق مبلغ **بنفس دالة الموقع** `fmt()` في web/core.js:
 *   (Math.round(n*100)/100).toLocaleString('en-US')
 * اخترناها عن قصد لا عن كسل: شرط القبول أن يطابق `stor sales --today`
 * كارت اللوحة «حرفًا بحرف»، فأي اختلاف في عدد المنازل يكسر التطابق.
 *   1234.5 → "1,234.5"   ·   0 → "0"   ·   311.38 → "311.38"
 */
export function money(v) {
  return (Math.round(num(v) * 100) / 100).toLocaleString('en-US');
}

/** تقنيع الهاتف كما يفعله السيرفر (دفاع مزدوج) */
export function maskPhone(p) {
  const s = String(p || '');
  if (s.length < 8) return '—';
  return s.slice(0, 3) + '****' + s.slice(-4);
}

/** تاريخ محلي بصيغة YYYY-MM-DD (بلا انزياح المنطقة الزمنية) */
export function isoDate(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const day = String(x.getDate()).padStart(2, '0');
  return `${x.getFullYear()}-${m}-${day}`;
}

/**
 * تحليل الخيارات: --key value · --flag · --key=value
 * @param {string[]} argv
 * @returns {Record<string, any> & {_: string[]}}
 */
export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > -1) { out[a.slice(2, eq)] = a.slice(eq + 1); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i++; }
    else out[key] = true;
  }
  return out;
}

/** هل النص تاريخ حقيقي بصيغة YYYY-MM-DD؟ (13 شهرًا ليس تاريخًا) */
export function isIsoDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const [y, m, d] = String(s).split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  return isoDate(new Date(y, m - 1, d)) === String(s);
}

/** تحديد الفترة من الأوامر: --today أو --from/--to أو --day */
export function resolveRange(opts, today = new Date()) {
  const t = isoDate(today);
  if (opts.from || opts.to) {
    const from = opts.from ? String(opts.from) : t;
    const to = opts.to ? String(opts.to) : from;
    if (!isIsoDate(from) || !isIsoDate(to)) {
      throw new Error('الصيغة الصحيحة للتاريخ: YYYY-MM-DD (تاريخ حقيقي)');
    }
    if (to < from) throw new Error(`تاريخ النهاية (${to}) قبل البداية (${from})`);
    return { from, to };
  }
  if (opts.day) {
    const d = String(opts.day);
    if (!isIsoDate(d)) throw new Error('الصيغة الصحيحة لـ --day: YYYY-MM-DD (تاريخ حقيقي)');
    return { from: d, to: d };
  }
  return { from: t, to: t };   // الافتراضي: اليوم
}

/**
 * تحليل ملف الجرد.
 * يقبل سطر عنوان (id,count) ويقبل # تعليقات وفواصل , أو ; أو tab.
 * يعيد: [{ id, stock, display|null }]
 */
export function parseCountsCsv(text) {
  const rows = [];
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    line = line.replace(/^\uFEFF/, '');
    const parts = line.split(/[,;\t]/).map((x) => x.trim());
    const id = Number(parts[0]);
    const stock = Number(parts[1]);
    const display = parts[2] === undefined || parts[2] === '' ? null : Number(parts[2]);
    if (i === 0 && !Number.isFinite(id)) continue;                 // سطر العنوان
    if (!Number.isInteger(id) || id <= 0) throw new Error(`سطر ${i + 1}: رقم صنف غير صالح «${parts[0]}»`);
    if (!Number.isFinite(stock) || stock < 0) throw new Error(`سطر ${i + 1}: عدد غير صالح «${parts[1]}»`);
    if (display !== null && (!Number.isFinite(display) || display < 0)) throw new Error(`سطر ${i + 1}: معروض غير صالح`);
    rows.push({ id, stock, display });
  }
  // إزالة التكرار (آخر سطر يفوز) مع الحفاظ على الترتيب
  const byId = new Map();
  for (const r of rows) byId.set(r.id, r);
  return Array.from(byId.values());
}

/** مقارنة أعداد الجرد بواقع المخزون وإنتاج خطة التصحيح */
export function planStockFix(counts, reportItems) {
  const byId = new Map((reportItems || []).map((it) => [Number(it.id), it]));
  const plan = [];
  for (const c of counts) {
    const it = byId.get(c.id);
    if (!it) { plan.push({ id: c.id, state: 'missing', text: 'صنف غير موجود أو محذوف' }); continue; }
    const curStock = num(it.stock_q);
    const curDisplay = num(it.display_qs);
    if (c.stock === curStock) { plan.push({ id: c.id, state: 'same', name: it.name, stock: curStock, display: curDisplay }); continue; }
    const display = c.display === null ? Math.min(curDisplay, c.stock) : Math.min(c.display, c.stock);
    plan.push({
      id: c.id, state: 'change', name: it.name,
      from: { stock: curStock, display: curDisplay },
      to: { stock: c.stock, display },
      delta: c.stock - curStock,
    });
  }
  return plan;
}

// ── نص الخرج ────────────────────────────────────────────────────────────────

function rangeLabel(r) {
  if (r.from === r.to) return r.from;
  return `${r.from} ← ${r.to}`;
}

const PAY_AR = { cod: 'كاش عند الاستلام', cash: 'كاش', card: 'بطاقة', wallet: 'محفظة', vodafone: 'فودافون كاش', instapay: 'إنستاباي', transfer: 'تحويل' };
export function payLabel(k) { return PAY_AR[String(k || 'cod')] || String(k || 'cod'); }

/** سطور تقرير المبيعات (تُستخدم في sales وفي dash) */
export function salesLines(j) {
  const s = j.sales || {};
  const lines = [];
  lines.push(`📊 تقرير المبيعات — ${rangeLabel(j.range)}`);
  if (num(s.net_orders) === 0 && num(s.orders) === 0) {
    lines.push('لا مبيعات مسجّلة في هذه الفترة.');
  }
  lines.push(`الطلبات: ${num(s.net_orders)}${num(s.cancelled) ? ` (+${num(s.cancelled)} ملغي)` : ''} · متوسط السلة: ${money(s.avg_basket)} ج.م`);
  lines.push(`الإجمالي: ${money(s.total)} ج.م · خصومات: ${money(s.discount)} · ضريبة: ${money(s.tax)}`);
  lines.push(`المجموع الفرعي: ${money(s.subtotal)} ج.م · الأصناف المباعة: ${num(s.items_sold)} وحدة`);
  if (num(s.cancelled_total)) lines.push(`قيمة الملغى: ${money(s.cancelled_total)} ج.م`);
  const pays = Object.entries(s.by_payment || {});
  if (pays.length) {
    lines.push('الدفع: ' + pays.map(([k, v]) => `${payLabel(k)} ${num(v.orders)} طلب / ${money(v.total)} ج`).join(' · '));
  }
  const top = j.top_items || [];
  if (top.length) {
    lines.push('الأكثر مبيعًا:');
    top.slice(0, 10).forEach((it, i) => {
      lines.push(`  ${i + 1}) ${it.name} — ${num(it.qty)} وحدة — ${money(it.revenue)} ج`);
    });
  }
  return lines;
}

/** سطور لوحة المتجر السريعة */
export function dashLines(j) {
  const s = j.sales || {}, st = j.stock || {};
  const coupons = (j.coupons || []).filter((c) => c.active);
  return [
    `🏠 لوحة المتجر — ${rangeLabel(j.range)}`,
    `💵 مبيعات اليوم: ${money(s.total)} ج.م · ${num(s.net_orders)} طلب · ${num(s.items_sold)} وحدة`,
    `🧾 طلبات: ${num(s.orders)} (ملغي ${num(s.cancelled)}) · متوسط السلة ${money(s.avg_basket)} ج`,
    `📦 المنتجات: ${num(st.products)} · الأقسام: ${num(st.categories)}`,
    `🏬 المخزون: ${num(st.stock_units)} وحدة · المعروض ${num(st.for_sale_units)} · القيمة ${money(st.stock_value)} ج`,
    `⚠️ نافد: ${num(st.out_of_stock)} · منخفض: ${num(st.low_stock)}`,
    `🏷️ أكواد شغالة: ${coupons.length}`,
  ];
}

/** سطور جرد المنتجات */
export function stockTakeLines(j, opts = {}) {
  const items = j.items || [];
  const noImg = items.filter((i) => i.no_image).length;
  const noPrice = items.filter((i) => i.no_price).length;
  const diffs = items.filter((i) => num(i.diff) > 0);
  const lines = [
    `📦 جرد المنتجات — ${items.length} صنف`,
    `بلا صورة: ${noImg} · بلا سعر: ${noPrice} · فرق مخزن/معروض: ${diffs.length}`,
  ];
  const show = opts.all ? items : diffs;
  if (show.length) {
    lines.push('');
    lines.push('  #     الصنف                                  مخزن  معروض  فرق');
    show.slice(0, opts.limit || 40).forEach((i) => {
      const name = String(i.name || '').slice(0, 38).padEnd(38, ' ');
      lines.push(`  ${String(i.id).padEnd(5)} ${name} ${String(num(i.stock_q)).padStart(5)} ${String(num(i.display_qs)).padStart(6)} ${String(num(i.diff)).padStart(5)}`);
    });
    if (show.length > (opts.limit || 40)) lines.push(`  … و${show.length - (opts.limit || 40)} صنفًا آخر (استخدم --all)`);
  } else {
    lines.push('لا فروق بين المخزن والمعروض ✅');
  }
  return lines;
}

/** سطور طلبات اليوم */
export function orderLines(j) {
  const list = j.orders || [];
  const lines = [`🧾 الطلبات — ${rangeLabel(j.range)} (${list.length})`];
  if (!list.length) { lines.push('لا طلبات في هذه الفترة.'); return lines; }
  lines.push('  رقم   الحالة              الدفع        أصناف  الإجمالي   الهاتف        الوقت');
  list.forEach((o) => {
    const at = String(o.at || '').replace('T', ' ').slice(11, 16);
    lines.push(
      `  ${String(o.order_no).padStart(4, '0')}  ${String(o.status || '—').slice(0, 16).padEnd(16, ' ')} ` +
      `${payLabel(o.payment).slice(0, 10).padEnd(10, ' ')}  ${String(num(o.items)).padStart(5)}  ${money(o.total).padStart(9)}  ${maskPhone(o.phone).padEnd(13, ' ')} ${at}`
    );
  });
  return lines;
}

// ── الشبكة ──────────────────────────────────────────────────────────────────

function cfg() {
  return {
    url: (process.env.STOR_URL || DEFAULT_URL).replace(/\/+$/, ''),
    anon: process.env.STOR_ANON_KEY || DEFAULT_ANON,
  };
}

/** تسجيل دخول بحساب العامل وإرجاع رمز الوصول */
export async function login(email, password, c = cfg()) {
  if (!email || !password) {
    const e = new Error('مطلوب STOR_EMAIL و STOR_PASSWORD في البيئة');
    e.code = 'NO_CREDS';
    throw e;
  }
  const res = await fetch(`${c.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: c.anon },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    const e = new Error(`تعذّر الدخول: ${body.error_description || body.msg || res.status}`);
    e.code = 'AUTH';
    throw e;
  }
  return body.access_token;
}

/** استدعاء دالة RPC على القاعدة */
export async function rpc(token, fn, args, c = cfg()) {
  const res = await fetch(`${c.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: c.anon,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(args || {}),
  });
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text }; }
  if (!res.ok) {
    const msg = (body && (body.message || body.hint || body.details)) || `${res.status}`;
    const e = new Error(msg);
    e.code = res.status === 401 || res.status === 403 ? 'AUTH' : 'RPC';
    throw e;
  }
  return body;
}

// ── الأوامر ─────────────────────────────────────────────────────────────────

async function cmdReport(token, opts, kind, c) {
  const r = resolveRange(opts);
  const args = { p_from: r.from, p_to: r.to };
  if (kind === 'stock') args.p_include_items = true;   // الجرد يحتاج صفوف الأصناف
  const j = await rpc(token, 'muse_report', args, c);
  if (opts.json) { console.log(JSON.stringify(j, null, 2)); return; }
  const lines =
    kind === 'dash' ? dashLines(j) :
    kind === 'orders' ? orderLines(j) :
    kind === 'stock' ? stockTakeLines(j, { all: !!opts.all }) :
    salesLines(j);
  console.log(lines.join('\n'));
}

async function cmdStockFix(token, opts, c) {
  if (!opts.file) throw new Error('مطلوب --file counts.csv');
  const reason = String(opts.reason || 'جرد دوري');
  if (reason.trim().length < 3) throw new Error('--reason قصير جدًا (3 أحرف على الأقل)');

  const fs = await import('node:fs/promises');
  const text = await fs.readFile(String(opts.file), 'utf8');
  const counts = parseCountsCsv(text);
  if (!counts.length) throw new Error('الملف لا يحتوي صفوفًا صالحة');

  const r = resolveRange({});   // الجرد يقرأ الأصناف (نطاق اليوم لا يهم)
  const j = await rpc(token, 'muse_report', { p_from: r.from, p_to: r.to, p_include_items: true }, c);
  const plan = planStockFix(counts, j.items || []);
  const changes = plan.filter((p) => p.state === 'change');
  const missing = plan.filter((p) => p.state === 'missing');

  if (opts.json) {
    console.log(JSON.stringify({ dry_run: !opts.apply, reason, changes, missing }, null, 2));
  } else {
    console.log(`🧮 جرد المخزون — ${counts.length} صفًا في الملف`);
    console.log(`تغييرات: ${changes.length} · بلا تغيير: ${plan.filter((p) => p.state === 'same').length} · أصناف غير موجودة: ${missing.length}`);
    changes.slice(0, 60).forEach((p) => {
      console.log(`  #${p.id} ${String(p.name || '').slice(0, 34)} — مخزن ${p.from.stock} → ${p.to.stock} (${p.delta > 0 ? '+' : ''}${p.delta}) · معروض ${p.from.display} → ${p.to.display}`);
    });
    if (changes.length > 60) console.log(`  … و${changes.length - 60} صنفًا آخر`);
    missing.forEach((p) => console.log(`  ⚠️ #${p.id}: ${p.text}`));
  }

  if (!opts.apply) {
    if (!opts.json) console.log('\n(تجربة فقط — لم يُكتب شيء. أعد الأمر مع --apply للتنفيذ.)');
    return;
  }
  if (!changes.length) { if (!opts.json) console.log('لا شيء ليُكتب ✅'); return; }
  if (changes.length > 20 && !opts.force) {
    throw new Error(`دفعة كبيرة (${changes.length} صنفًا) — راجعها أولًا بلا --apply، ثم أضف --force`);
  }

  let ok = 0;
  const failed = [];
  for (const p of changes) {
    try {
      const res = await rpc(token, 'muse_set_stock', {
        p_item_id: p.id, p_stock: p.to.stock, p_display: p.to.display, p_reason: reason,
      }, c);
      if (res && res.ok) ok++; else failed.push({ id: p.id, error: 'رد غير متوقع' });
    } catch (e) {
      failed.push({ id: p.id, error: String(e.message || e) });
    }
  }
  if (!opts.json) {
    console.log(`\n✅ تم ضبط ${ok} صنفًا · فشل ${failed.length}`);
    failed.forEach((f) => console.log(`  ❌ #${f.id}: ${f.error}`));
    console.log('كل حركة سُجّلت في audit_log بسببها.');
  } else {
    console.log(JSON.stringify({ applied: ok, failed }, null, 2));
  }
  if (failed.length) process.exitCode = 1;
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  const cmd = opts._[0];
  if (!cmd || cmd === 'help' || opts.help) { console.log(HELP); return 0; }

  const known = ['dash', 'sales', 'orders', 'stock-take', 'help'];
  if (!known.includes(cmd)) { console.error(`أمر غير معروف: ${cmd}\n\n${HELP}`); return 2; }

  const c = cfg();
  let token;
  try {
    // رمز جاهز (من خزنة Muse مثلًا) يتجاوز تسجيل الدخول — نفس الصلاحيات
    token = process.env.STOR_ACCESS_TOKEN || await login(process.env.STOR_EMAIL, process.env.STOR_PASSWORD, c);
  } catch (e) {
    console.error(`🔑 ${e.message}`);
    if (e.code === 'NO_CREDS') console.error('   مثال:\n     export STOR_EMAIL=worker@example.com\n     export STOR_PASSWORD=\'••••\'');
    return 3;
  }

  try {
    if (cmd === 'dash') await cmdReport(token, opts, 'dash', c);
    else if (cmd === 'sales') await cmdReport(token, opts, 'sales', c);
    else if (cmd === 'orders') await cmdReport(token, opts, 'orders', c);
    else if (cmd === 'stock-take') {
      if (opts.fix) await cmdStockFix(token, opts, c);
      else await cmdReport(token, opts, 'stock', c);
    }
    return process.exitCode || 0;
  } catch (e) {
    const msg = String(e.message || e);
    if (/42501|يتطلب حساب عامل/.test(msg)) {
      console.error('⛔ الحساب المستخدم ليس عاملًا أو مديرًا — التقارير محجوبة على مستوى القاعدة.');
    } else {
      console.error(`❌ ${msg}`);
    }
    return 4;
  }
}

// تشغيل مباشر فقط (لا عند الاستيراد في الاختبارات)
//
// 🚨 2026-12-26: كان الشرط «مسار الملف ينتهي بـtools/stor-cli.mjs» — فإن نسخ
// المستخدم الملف إلى مجلد آخر (أو عمل منه أمرًا عالميًا stor) **لا يحدث شيء**:
// لا خرج ولا خطأ، وكود الخروج 0. عطّل الأداة بصمت عند أول نقل لها.
// الصح: نقارن الملف المُنفَّذ بالملف الحالي نفسه (بعد فكّ الاختصارات).
function invokedDirectly() {
  try {
    if (!process.argv[1]) return false;
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  main().then((code) => { if (code) process.exitCode = code; });
}
