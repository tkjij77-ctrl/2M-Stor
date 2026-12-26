// ═══════════════════════════════════════════════════════════════════════════
//  اختبارات stor-cli (A2) — لا شبكة ولا قاعدة: الدوال النقية فقط
//  المبدأ: CLI لا يحسب أرقامًا بنفسه؛ يطبع ما يرجعه muse_report.
//  لذلك نختبر: التحليل · التقنيع · تحديد الفترة · خطة الجرد · صياغة الخرج.
// ═══════════════════════════════════════════════════════════════════════════
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
// ملاحظة: ملف .mjs بلا تعريفات أنواع — `allowJs` يمنحه استنتاجًا كافيًا، فلا حاجة لتوجيه ts.
import {
  num, money, maskPhone, isoDate, parseArgs, resolveRange, parseCountsCsv,
  planStockFix, payLabel, salesLines, dashLines, stockTakeLines, orderLines,
} from "../../tools/stor-cli.mjs";

const report = {
  range: { from: "2026-12-26", to: "2026-12-26", days: 1, is_today: true },
  sales: {
    orders: 3, net_orders: 2, cancelled: 1, items_sold: 7,
    subtotal: 260, discount: 15, tax: 0, total: 245,
    cancelled_total: 100, avg_basket: 122.5,
    by_payment: { cod: { orders: 2, total: 245 } },
    by_status: { "قيد المعالجة": 2, "ملغي": 1 },
  },
  top_items: [
    { id: 5, name: "شاحن سريع", qty: 4, revenue: 200 },
    { id: 9, name: "كابل", qty: 3, revenue: 45 },
  ],
  orders: [
    { order_no: 12, status: "قيد المعالجة", payment: "cod", total: 145, items: 4, phone: "010****5678", at: "2026-12-26T09:15:00+00:00" },
  ],
  stock: { products: 230, categories: 6, stock_units: 739, for_sale_units: 10347, out_of_stock: 200, low_stock: 4, stock_value: 30163 },
  coupons: [{ code: "BACK20", used: 3, active: true, discount_given: 60 }],
  items: [
    { id: 1, name: "صنف", stock_q: 10, display_qs: 4, diff: 6, no_image: false, no_price: false },
    { id: 2, name: "آخر", stock_q: 0, display_qs: 0, diff: 0, no_image: true, no_price: true },
  ],
  generated_at: "2026-12-26T10:00:00Z",
};

describe("أدوات رقمية وتقنيع", () => {
  it("num يتعامل مع غير الأرقام بصفر", () => {
    expect(num("12.5")).toBe(12.5);
    expect(num(null)).toBe(0);
    expect(num("abc")).toBe(0);
    expect(num(undefined)).toBe(0);
  });

  it("money يطابق fmt() في الموقع بالحرف (شرط تطابق اللوحة مع CLI)", () => {
    expect(money(1234.5)).toBe("1,234.5");
    expect(money(0)).toBe("0");
    expect(money("7")).toBe("7");
    expect(money(311.38)).toBe("311.38");
    expect(money(74.5)).toBe("74.5");
    // نفس تعبير web/core.js
    expect(money(1245.5)).toBe((Math.round(1245.5 * 100) / 100).toLocaleString("en-EG"));
  });

  it("maskPhone يخفي الوسط ولا يكشف رقمًا قصيرًا", () => {
    expect(maskPhone("01012345678")).toBe("010****5678");
    expect(maskPhone("12345")).toBe("—");
    expect(maskPhone(null)).toBe("—");
    expect(maskPhone("01012345678")).not.toContain("2345");
  });

  it("isoDate لا ينزاح بالمنطقة الزمنية", () => {
    expect(isoDate(new Date(2026, 11, 26, 23, 59))).toBe("2026-12-26");
    expect(isoDate(new Date(2026, 0, 1, 0, 1))).toBe("2026-01-01");
  });
});

describe("تحليل الأوامر والخيارات", () => {
  it("يفهم --key value و --flag و --key=value", () => {
    expect(parseArgs(["sales", "--today"])).toEqual({ _: ["sales"], today: true });
    expect(parseArgs(["sales", "--from", "2026-12-01", "--to", "2026-12-26"]))
      .toEqual({ _: ["sales"], from: "2026-12-01", to: "2026-12-26" });
    expect(parseArgs(["stock-take", "--reason=جرد دوري"]).reason).toBe("جرد دوري");
    expect(parseArgs(["stock-take", "--fix", "--file", "c.csv"])).toMatchObject({ fix: true, file: "c.csv" });
  });

  it("العلم في آخر الأمر لا يلتهم ما بعده", () => {
    expect(parseArgs(["--fix"])).toEqual({ _: [], fix: true });
  });
});

describe("تحديد الفترة", () => {
  const now = new Date(2026, 11, 26, 12, 0);

  it("الافتراضي والـ--today = اليوم", () => {
    expect(resolveRange({}, now)).toEqual({ from: "2026-12-26", to: "2026-12-26" });
    expect(resolveRange({ today: true }, now)).toEqual({ from: "2026-12-26", to: "2026-12-26" });
  });

  it("--from وحده يجعل النهاية = البداية", () => {
    expect(resolveRange({ from: "2026-12-01" }, now)).toEqual({ from: "2026-12-01", to: "2026-12-01" });
  });

  it("يرفض تاريخًا مقلوبًا أو بصيغة خطأ", () => {
    expect(() => resolveRange({ from: "2026-12-26", to: "2026-12-01" }, now)).toThrow(/قبل البداية/);
    expect(() => resolveRange({ from: "26/12/2026" }, now)).toThrow(/YYYY-MM-DD/);
    expect(() => resolveRange({ day: "2026-13-01" }, now)).toThrow(/YYYY-MM-DD/);
  });
});

describe("تحليل ملف الجرد", () => {
  it("يقبل عنوانًا وتعليقات وفواصل مختلفة", () => {
    const csv = "id,count\n# ملاحظة\n300;5\n301\t2\n302,0,0\n";
    expect(parseCountsCsv(csv)).toEqual([
      { id: 300, stock: 5, display: null },
      { id: 301, stock: 2, display: null },
      { id: 302, stock: 0, display: 0 },
    ]);
  });

  it("آخر تكرار يفوز وسطر العنوان لا يصبح صنفًا", () => {
    expect(parseCountsCsv("id,count\n300,5\n300,7")).toEqual([{ id: 300, stock: 7, display: null }]);
    expect(parseCountsCsv("id,stock\n300,5")).toHaveLength(1);
  });

  it("يتجاهل BOM والسطور الفارغة", () => {
    expect(parseCountsCsv("\uFEFFid,count\n\n300,5\n")).toEqual([{ id: 300, stock: 5, display: null }]);
  });

  it("يرفض صفوفًا فاسدة بأرقام سطور واضحة", () => {
    expect(() => parseCountsCsv("id,count\nabc,5")).toThrow(/سطر 2/);
    expect(() => parseCountsCsv("id,count\n300,-1")).toThrow(/سطر 2/);
    expect(() => parseCountsCsv("id,count\n300,5,bad")).toThrow(/سطر 2/);
  });
});

describe("خطة تصحيح الجرد", () => {
  const items = [
    { id: 1, name: "أ", stock_q: 4, display_qs: 9 },
    { id: 2, name: "ب", stock_q: 3, display_qs: 1 },
    { id: 3, name: "ج", stock_q: 0, display_qs: 0 },
  ];

  it("يحسب الفرق ويضبط المعروض بلا تجاوز المخزن", () => {
    const plan = planStockFix([{ id: 1, stock: 10, display: null }], items);
    expect(plan[0]).toMatchObject({ state: "change", delta: 6 });
    expect(plan[0].to).toEqual({ stock: 10, display: 9 });
  });

  it("المعروض ينزل لو المخزن قلّ", () => {
    const plan = planStockFix([{ id: 1, stock: 5, display: null }], items);
    expect(plan[0].to).toEqual({ stock: 5, display: 5 });
  });

  it("لا تغيير ⇒ state=same بلا كتابة", () => {
    expect(planStockFix([{ id: 2, stock: 3 }], items)[0].state).toBe("same");
  });

  it("صنف غير موجود يُعلَّم ولا يُكتب", () => {
    const plan = planStockFix([{ id: 99, stock: 3 }], items);
    expect(plan[0].state).toBe("missing");
    expect(plan[0].text).toMatch(/غير موجود/);
  });

  it("المعروض الصريح يُحترم لكن لا يتجاوز المخزن", () => {
    expect(planStockFix([{ id: 3, stock: 4, display: 9 }], items)[0].to).toEqual({ stock: 4, display: 4 });
    expect(planStockFix([{ id: 3, stock: 4, display: 2 }], items)[0].to).toEqual({ stock: 4, display: 2 });
  });
});

describe("صياغة الخرج (الأرقام كما هي من السيرفر)", () => {
  it("payLabel يترجم المعروف ويُظهر المجهول كما هو", () => {
    expect(payLabel("cod")).toBe("كاش عند الاستلام");
    expect(payLabel(null)).toBe("كاش عند الاستلام");
    expect(payLabel("crypto")).toBe("crypto");
  });

  it("تقرير المبيعات يحمل الإجمالي والعدد ومتوسط السلة والأكثر مبيعًا", () => {
    const text = salesLines(report).join("\n");
    expect(text).toContain("245");
    expect(text).toContain("الطلبات: 2 (+1 ملغي)");
    expect(text).toContain("122.5");
    expect(text).toContain("7 وحدة");
    expect(text).toContain("شاحن سريع");
    expect(text).toContain("100");               // قيمة الملغى
    expect(text).toContain("كاش عند الاستلام 2 طلب");
  });

  it("لا مبيعات ⇒ جملة صريحة بلا أرقام مخترعة", () => {
    const empty = { ...report, sales: { orders: 0, net_orders: 0, cancelled: 0, items_sold: 0, total: 0, avg_basket: 0, by_payment: {} }, top_items: [] };
    const text = salesLines(empty).join("\n");
    expect(text).toContain("لا مبيعات مسجّلة");
    expect(text).toContain("0");
  });

  it("لوحة dash تعطي نفس أرقام المخزون والمبيعات", () => {
    const text = dashLines(report).join("\n");
    expect(text).toContain("245");
    expect(text).toContain("230");
    expect(text).toContain("739");
    expect(text).toContain("30,163");
    expect(text).toContain("نافد: 200");
    expect(text).toContain("أكواد شغالة: 1");
  });

  it("جرد المنتجات يعدّ بلا صورة/بلا سعر والفروق", () => {
    const text = stockTakeLines(report).join("\n");
    expect(text).toContain("2 صنف");
    expect(text).toContain("بلا صورة: 1");
    expect(text).toContain("بلا سعر: 1");
    expect(text).toContain("فرق مخزن/معروض: 1");
    expect(text).toContain("صنف");
  });

  it("طلبات اليوم تُعرض برقم وحالة وهاتف مقنّع", () => {
    const text = orderLines(report).join("\n");
    expect(text).toContain("0012");
    expect(text).toContain("قيد المعالجة");
    expect(text).toContain("010****5678");
    expect(text).not.toContain("01012345678");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
//  🚨 2026-12-26 — عطل حقيقي وقع في التشغيل الفعلي:
//  بوابة التشغيل كانت تفحص «هل المسار ينتهي بـtools/stor-cli.mjs؟»، فمن ينسخ
//  الملف إلى مجلد آخر (أو يعمل منه أمرًا عالميًا) لا يرى أي خرج ولا خطأ —
//  كود الخروج 0 وكأن شيئًا لم يحدث. الاختبار التالي يمنع رجوع العطل.
// ═══════════════════════════════════════════════════════════════════════════
describe("stor-cli — يعمل من أي مسار واسم ملف", () => {
  const CLI = path.resolve(__dirname, "../../tools/stor-cli.mjs");

  it("نسخة باسم/مسار مختلف تُطبع شاشة الأوامر (لا موت صامت)", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "stor-cli-"));
    try {
      const copy = path.join(dir, "stor-cli.mjs");
      copyFileSync(CLI, copy);
      const out = execFileSync(process.execPath, [copy, "--help"], { encoding: "utf8" });
      expect(out).toContain("استخدام: stor");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ومن داخل مجلد عمل مختلف بمسار نسبي", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "stor-cli-"));
    try {
      const copy = path.join(dir, "cli.mjs");
      copyFileSync(CLI, copy);
      const out = execFileSync(process.execPath, ["./cli.mjs", "--help"], {
        cwd: dir, encoding: "utf8",
      });
      expect(out).toContain("استخدام: stor");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
