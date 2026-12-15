/**
 * SÜPÜRME BETİĞİ TESTİ — `scripts/hookBurnerSweep.mjs`.
 *
 * Neden: yeşil bant ve `loadPerCore` formülü bu betiğin çıktısından türetiliyor.
 * Sınır/hesap hatalıysa kapı "kanıtlı" sanılan yanlış bir yüke ayarlanır.
 * Testler gerçek yük başlatmaz; örnekleyici ve koşum enjekte edilir.
 */
import os from "node:os";
import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  buildPlan,
  deriveLoadPerCore,
  formatMarkdown,
  loadMergedRecords,
  parseArgs,
  parseRunOutput,
  summarizeSweep,
  sweep,
} from "./hookBurnerSweep.mjs";

const run = (burners, overrides = {}) => ({
  burners,
  busyCores: 4,
  totalLoad: burners + 4,
  exitCode: 0,
  seconds: 10,
  hookTimeouts: 0,
  failedTests: 0,
  ...overrides,
});

describe("hookBurnerSweep — plan", () => {
  it("varsayılan 0..20 adım 1; --step ve --values aralığı değiştirir", () => {
    const plan = parseArgs([]);
    expect(plan.from).toBe(0);
    expect(plan.to).toBe(20);
    expect(plan.step).toBe(1);
    expect(plan.repeat).toBe(1);
    expect(plan.hookTimeout).toBe(DEFAULTS.hookTimeout);
    expect(buildPlan(plan)).toHaveLength(21);
    expect(buildPlan(parseArgs(["--step=2"]))).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
    expect(buildPlan(parseArgs(["--values=12,0,8,8"]))).toEqual([0, 8, 12]);
  });

  it("önceki JSON kayıtları birleştirilebilir; bozuk dosya reddedilir", () => {
    const plan = parseArgs(["--merge-json=a.json", "--merge-json=b.json"]);
    expect(plan.merged).toEqual(["a.json", "b.json"]);
    expect(parseArgs(["--report-only"]).reportOnly).toBe(true);
    expect(parseArgs([]).reportOnly).toBe(false);

    const records = loadMergedRecords(["a.json"], {
      read: () => JSON.stringify({ records: [{ burners: 0, busyCores: 2, totalLoad: 2, exitCode: 0 }] }),
    });
    expect(records).toHaveLength(1);
    expect(() => loadMergedRecords(["x.json"], { read: () => JSON.stringify({}) })).toThrow(/records dizisi yok/);
  });

  it("bozuk/çelişkili plan REDDEDİLİR (sessiz varsayılana düşmez)", () => {
    expect(() => parseArgs(["--step=0"])).toThrow(/tam sayı/);
    expect(() => parseArgs(["--from=10", "--to=4"])).toThrow(/küçük olamaz/);
    expect(() => parseArgs(["--values="])).toThrow(/boş olamaz/);
    expect(() => parseArgs(["--bilinmeyen=1"])).toThrow(/tanınmayan/);
  });
});

describe("hookBurnerSweep — çıktı ayrıştırma", () => {
  it("failed test, hook timeout ve kapı hükmünü çıkarır", () => {
    const stdout = [
      "Test Files  1 failed | 7 passed (8)",
      "Tests  13 failed | 91 passed (104)",
      "Hook timed out in 50ms",
      "Hook timed out in 50ms",
      "sonuç: KIRMIZI · çıkış 1 · 61,2 s",
    ].join("\n");
    expect(parseRunOutput(stdout)).toEqual({
      failedTests: 13,
      failedFiles: 1,
      hookTimeouts: 2,
      gateSaidGreen: false,
    });
    expect(parseRunOutput("Tests  104 passed (104)\nsonuç: YEŞİL · çıkış 0 · 9,8 s")).toMatchObject({
      failedTests: 0,
      hookTimeouts: 0,
      gateSaidGreen: true,
    });
  });
});

describe("hookBurnerSweep — yeşil bant ve formül", () => {
  it("0'dan başlayan KESİNTİSİZ yeşil aralığı bulur, üstteki tekil yeşili banda katmaz", () => {
    const records = [
      run(0), run(2), run(4), run(6), run(8),
      run(10, { exitCode: 1, hookTimeouts: 3, failedTests: 3 }),
      run(12, { exitCode: 0 }),
      run(14, { exitCode: 1 }),
    ];
    const summary = summarizeSweep(records, { cores: 12 });

    expect(summary.quiet).toBe(true);
    expect(summary.greenThrough).toBe(8);
    expect(summary.redFrom).toBe(10);
    expect(summary.isolatedGreens).toEqual([12]);
    expect(summary.greenMaxTotalLoad).toBe(12);
    expect(summary.redMinTotalLoad).toBe(14);
    expect(summary.loadPerCore).toBeCloseTo(1, 5);
  });

  it("aynı yakıcı sayısında TEK kırmızı koşum bandı keser (tekrar güvencesi)", () => {
    const records = [run(0), run(4), run(4, { exitCode: 1 }), run(6)];
    const summary = summarizeSweep(records, { cores: 12 });
    expect(summary.greenThrough).toBe(0);
    expect(summary.redFrom).toBe(4);
  });

  it("0 yakıcı kırmızıysa 'bant' UYDURULMAZ (makine sessiz değil)", () => {
    const summary = summarizeSweep([run(0, { exitCode: 1 }), run(4)], { cores: 12 });
    expect(summary.quiet).toBe(false);
    expect(summary.greenThrough).toBeNull();
    expect(summary.loadPerCore).toBeNull();
  });

  it("loadPerCore yalnız geçerli kanıttan türetilir", () => {
    expect(deriveLoadPerCore({ greenMaxTotalLoad: 13, cores: 12 })).toBeCloseTo(13 / 12, 10);
    expect(deriveLoadPerCore({ greenMaxTotalLoad: 13, cores: 0 })).toBeNull();
    expect(deriveLoadPerCore({ greenMaxTotalLoad: null, cores: 12 })).toBeNull();
  });

  it("markdown bandı, toplam yükü ve formülü yazar", () => {
    const summary = summarizeSweep([run(0), run(4), run(8), run(10, { exitCode: 1 })], { cores: 12 });
    const markdown = formatMarkdown(summary, { cores: 12, hookTimeout: 50 });
    expect(markdown).toContain("| 8 | 1 | 4,0 | 12,0 | 10,0 s | **YEŞİL** |");
    expect(markdown).toContain("**Yeşil bant: 0–8 yakıcı**");
    expect(markdown).toContain("`loadPerCore = 12,0 / 12 = 1,000`");
    expect(markdown).toContain("H=50 ms");
  });
});

describe("hookBurnerSweep — döngü", () => {
  it("plan sırasıyla koşar, tekrarları toplar, kırmızıda DURMAZ", async () => {
    const calls = [];
    const samples = [];
    const plan = { ...parseArgs(["--values=0,4", "--repeat=2"]), values: [0, 4], repeat: 2 };
    const { records, summary } = await sweep({
      plan,
      cores: 12,
      sample: async () => {
        samples.push(1);
        return 4;
      },
      run: ({ burners }) => {
        calls.push(burners);
        return {
          exitCode: burners === 4 ? 1 : 0,
          seconds: 3,
          stdout: burners === 4 ? "Hook timed out in 50ms" : "sonuç: YEŞİL",
          stderr: "",
        };
      },
      log: () => {},
    });

    expect(calls).toEqual([0, 0, 4, 4]);
    expect(samples).toHaveLength(8);
    expect(records).toHaveLength(4);
    expect(records[2]).toMatchObject({ burners: 4, totalLoad: 8, hookTimeouts: 1 });
    expect(records[2].stdoutTail).toContain("Hook timed out");
    expect(records[0].stdoutTail).toBeUndefined();
    expect(summary.greenThrough).toBe(0);
    expect(summary.redFrom).toBe(4);
    expect(os.cpus().length).toBeGreaterThan(0);
  });
});
