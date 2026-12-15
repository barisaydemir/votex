/**
 * ÖLÇÜM TESTİ — `scripts/hookTimingReport.mjs`.
 *
 * Neden: rapor "H=50 sınırına şu kadar pay kaldı" diyor; yüzdelik veya pay
 * hesabı bozulursa sayı yanlış olur ve sınır kararı yanlış verilir. Bu testler
 * hesabı küçük, elle doğrulanabilir girdilerle çiviliyor.
 */
import { describe, expect, it } from "vitest";
import {
  describe as describeSamples,
  formatTable,
  normalizeFile,
  parseTimings,
  quantile,
  summarize,
} from "./hookTimingReport.mjs";

const record = (file, hook, ms) => ({ file, hook, ms });

describe("hookTimingReport — yüzdelik ve pay", () => {
  it("nearest-rank p50/p95: 1..20 dizisinde 10 ve 19", () => {
    const sorted = Array.from({ length: 20 }, (_, index) => index + 1);
    expect(quantile(sorted, 0.5)).toBe(10);
    expect(quantile(sorted, 0.95)).toBe(19);
    expect(quantile(sorted, 1)).toBe(20);
    expect(quantile([], 0.95)).toBe(0);
  });

  it("pay = H − p95; sınırı aşan örnek sayılır", () => {
    const result = describeSamples([1, 2, 9, 12], 10);
    expect(result.count).toBe(4);
    expect(result.p50).toBe(2);
    expect(result.p95).toBe(12);
    expect(result.max).toBe(12);
    expect(result.headroomP95).toBe(-2);
    expect(result.over).toBe(1);
  });
});

describe("hookTimingReport — kayıt çözümleme", () => {
  it("bozuk/eksik satırları atlar, dosyayı köke göre normalize eder", () => {
    const text = [
      '{"file":"D:/votex_Artemis/ui/a.test.js","hook":"beforeEach","ms":3.5}',
      "",
      "not json",
      '{"file":"ui/b.test.js","hook":"beforeAll","ms":7,"suite":"grup"}',
      '{"file":"ui/c.test.js","hook":42,"ms":1}',
      '{"file":"ui/d.test.js","hook":"afterEach","ms":-1}',
    ].join("\n");
    const { records, skipped } = parseTimings(text, "D:/votex_Artemis");
    expect(records).toHaveLength(2);
    expect(records[0]).toEqual({ file: "ui/a.test.js", hook: "beforeEach", ms: 3.5 });
    expect(records[1]).toMatchObject({ file: "ui/b.test.js", hook: "beforeAll", suite: "grup" });
    expect(skipped).toBe(3);
  });

  it("Windows ve POSIX ayraçlarını aynı biçime getirir", () => {
    expect(normalizeFile("ui\\hybrid\\__tests__\\a.test.js", "D:/votex_Artemis")).toBe(
      "ui/hybrid/__tests__/a.test.js",
    );
    expect(normalizeFile("D:/votex_Artemis/ui/a.test.js", "D:/votex_Artemis")).toBe("ui/a.test.js");
  });
});

describe("hookTimingReport — özet", () => {
  it("dosya+hook gruplar, en dar payı önce sıralar, hook türlerini toplar", () => {
    const records = [
      record("ui/b.test.js", "beforeEach", 5),
      record("ui/b.test.js", "beforeEach", 15),
      record("ui/b.test.js", "afterEach", 2),
      record("ui/a.test.js", "beforeEach", 30),
      record("ui/a.test.js", "beforeEach", 40),
    ];
    const summary = summarize(records, { limit: 50 });

    expect(summary.count).toBe(5);
    expect(summary.files).toBe(2);

    const tightest = summary.rows[0];
    expect(tightest).toMatchObject({ file: "ui/a.test.js", hook: "beforeEach", count: 2, p50: 30, p95: 40 });
    expect(tightest.headroomP95).toBe(10);

    const loose = summary.rows.find((row) => row.file === "ui/b.test.js" && row.hook === "afterEach");
    expect(loose.headroomP95).toBe(48);

    const beforeEach = summary.byHook.find((row) => row.hook === "beforeEach");
    expect(beforeEach).toMatchObject({ count: 4, p50: 15, p95: 40 });
  });

  it("markdown tablo H payını ve kırpılan satır sayısını gösterir", () => {
    const records = [
      record("ui/a.test.js", "beforeEach", 60),
      record("ui/b.test.js", "beforeEach", 1),
    ];
    const summary = summarize(records, { limit: 50 });
    const table = formatTable(summary.rows, { limit: 50, maxRows: 1 });

    expect(table).toContain("| Dosya | Hook | n | p50 (ms) | p95 (ms) | max (ms) | H−p95 (ms) | p95/H |");
    expect(table).toContain("`ui/a.test.js` | beforeEach | 1 | 60,0 | 60,0 | 60,0 | -10,0 | 120%");
    expect(table).toContain("1 satır daha");
    expect(table).toContain("H=50 ms");
  });
});
