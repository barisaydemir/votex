/**
 * preciousSpreadProbe — `preciousProbability`'nin GERÇEK girdisiyle sınaması.
 *
 * Kilitlenen davranışlar:
 *   • `.dat` metin ölçümü ayrıştırması (4 sütun; bozuk satır sayılır, 0'a çevrilmez),
 *   • eşik bandı sınırları (≤0,6 keskin · ≥1,5 oksitlenmiş · arası belirsiz),
 *   • ölçülmemiş yayılımın banda girmemesi,
 *   • "yüksek" kararının sıfır yayılımdan geldiğinin SAYILMASI (rapor çelişkiyi yazar),
 *   • eşik duyarlılığı tablosunun aday değerleri seçmeden sayması,
 *   • raporun eşik dosyasını "yazıcı yok / okuyucu yok" diye yazması.
 *
 * Gerçek koşum opt-in (arşiv makinede olmayabilir):
 *   VOTEX_PRECIOUS_SPREAD_AUDIT=1 npx vitest run scripts/preciousSpreadProbe.test.js
 */
import { describe, expect, it } from "vitest";
import { mkdirSync } from "node:fs";

import { writeSectionsReport } from "./reportBlocks.mjs";
import { join } from "node:path";

import {
  OXIDIZED_CANDIDATES,
  REPORT_DIR,
  SHARP_CANDIDATES,
  THRESHOLD_NOTE,
  bandOf,
  fileTotals,
  measurePoints,
  measureRecordings,
  metalTotals,
  parseMeasurePoints,
  reportMarkdown,
  thresholdSensitivity,
} from "./preciousSpreadProbe.mjs";

const RUN = process.env.VOTEX_PRECIOUS_SPREAD_AUDIT === "1";
const metal = (spread, klass = null, peakZ = null) => ({ spread, klass, peakZ });
const rowOf = (name, metals, level = null) => ({
  name,
  kind: "bin",
  ok: true,
  metals,
  level: level === null ? null : { level: level.level, text: level.text, spread: level.spread, why: level.why },
});

describe("parseMeasurePoints — .dat metni", () => {
  it("dört sütunlu satırları x, y, alan olarak okur; z'yi atar", () => {
    const { points, bad } = parseMeasurePoints("-0.62,-2.53,-0.10,1046.605\n1,2,3,4\n");
    expect(bad).toBe(0);
    expect(points).toEqual([
      { x: -0.62, y: -2.53, magnetic: 1046.605 },
      { x: 1, y: 2, magnetic: 4 },
    ]);
  });

  it("eksik/bozuk satırı SAYAR, 0'a çevirmez", () => {
    const { points, bad } = parseMeasurePoints("1,2,3\n1,2,3,4\n,,,\nabc,1,2,3\n");
    expect(points).toHaveLength(1);
    expect(bad).toBe(3);
  });

  it("boş metin → nokta yok", () => {
    expect(parseMeasurePoints("").points).toEqual([]);
  });
});

describe("bandOf — eşik bantları", () => {
  it("sınırlar DÂHİL: 0,6 keskin · 1,5 oksitlenmiş", () => {
    expect(bandOf(0.6)).toBe("sharp");
    expect(bandOf(0.61)).toBe("between");
    expect(bandOf(1.49)).toBe("between");
    expect(bandOf(1.5)).toBe("oxidized");
  });

  it("ölçülmemiş yayılım banda girmez", () => {
    expect(bandOf(null)).toBe("unmeasured");
    expect(bandOf(undefined)).toBe("unmeasured");
    expect(bandOf(-1)).toBe("unmeasured");
  });

  it("aday eşik verilirse ona göre bantlar", () => {
    expect(bandOf(0.7, { sharp: 0.8, oxidized: 2 })).toBe("sharp");
    expect(bandOf(1.6, { sharp: 0.8, oxidized: 2 })).toBe("between");
    expect(bandOf(2.2, { sharp: 0.8, oxidized: 2 })).toBe("oxidized");
  });
});

describe("metalTotals — metal düzeyi toplamlar", () => {
  const rows = [
    rowOf("a", [metal(0), metal(0.5, "uncertain"), metal(3, "oxidized", 2)]),
    rowOf("b", [metal(null, null)]),
  ];

  it("bantları ve sıfır yayılımı sayar", () => {
    const totals = metalTotals(rows);
    expect(totals.files).toBe(2);
    expect(totals.filesWithMetal).toBe(2);
    expect(totals.metals).toBe(4);
    expect(totals.measured).toBe(3);
    expect(totals.zeroSpread).toBe(1);
    // 0 ve 0,5 iki metal keskin bandında; 3 oksitlenmiş; `null` ölçülmedi.
    expect(totals.bands).toEqual({ sharp: 2, between: 0, oxidized: 1, unmeasured: 1 });
  });

  it("dağılımı ve sınıf sayımını verir", () => {
    const totals = metalTotals(rows);
    expect(totals.stats.min).toBe(0);
    expect(totals.stats.max).toBe(3);
    expect(totals.classes).toEqual({ "uncertain": 1, "oxidized": 1, "(sınıf yok)": 2 });
  });

  it("ölçülmemiş satırlar toplama girmez", () => {
    const totals = metalTotals([...rows, { ok: false, metals: [], name: "c" }]);
    expect(totals.files).toBe(2);
  });
});

describe("fileTotals — dosya düzeyi karar", () => {
  it("sıfır yayılımdan gelen 'yüksek' kararını ayrı sayar", () => {
    const rows = [
      rowOf("sıfır", [metal(0)], { level: "high", text: "yüksek", spread: 0, why: "…" }),
      rowOf("keskin", [metal(0.3)], { level: "high", text: "yüksek", spread: 0.3, why: "…" }),
      rowOf("geniş", [metal(2)], { level: "low", text: "düşük", spread: 2, why: "…" }),
      rowOf("ara", [metal(1)], { level: "uncertain", text: "belirsiz", spread: 1, why: "…" }),
    ];
    const totals = fileTotals(rows);
    expect(totals.files).toBe(4);
    expect(totals.levels.high).toBe(2);
    expect(totals.highFromZero).toBe(1);
    expect(totals.highExamples).toEqual(["sıfır"]);
  });

  it("metal yoksa karar 'none' sayılır", () => {
    const totals = fileTotals([rowOf("boş", [], null)]);
    expect(totals.levels.none).toBe(1);
  });
});

describe("thresholdSensitivity — aday eşikler", () => {
  const rows = [
    rowOf("a", [metal(0), metal(0.7), metal(2)]),
    rowOf("b", [metal(0.55), metal(1)]),
  ];

  it("aday listelerinin HER birini sayar, birini seçmez", () => {
    const table = thresholdSensitivity(rows);
    expect(table.sharp.map((r) => r.value)).toEqual([...SHARP_CANDIDATES]);
    expect(table.oxidized.map((r) => r.value)).toEqual([...OXIDIZED_CANDIDATES]);
    expect(table.metals).toBe(5);
    expect(table.files).toBe(2);
  });

  it("sharp adayı yükseldikçe daha çok metal/dosya eşiğin altına düşer", () => {
    const table = thresholdSensitivity(rows);
    const at = (value) => table.sharp.find((r) => r.value === value);
    expect(at(0.4).metals).toBe(1);
    expect(at(0.6).metals).toBe(2);
    expect(at(1).metals).toBe(4);
    expect(at(0.4).files).toBe(1);
    expect(at(0.6).files).toBe(2);
  });

  it("oxidized adayı yükseldikçe eşiğin üstündeki metal azalır", () => {
    const table = thresholdSensitivity(rows);
    expect(table.oxidized.find((r) => r.value === 1).metals).toBe(2);
    expect(table.oxidized.find((r) => r.value === 3).metals).toBe(0);
  });
});

describe("measurePoints — üretim ızgarası/tespiti", () => {
  it("nokta azsa ızgara kurmaz (sebep yazılır)", () => {
    const out = measurePoints([{ x: 0, y: 0, magnetic: 1 }]);
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("nokta az");
  });

  it("çerçeve kurulamazsa ölçüm yapmaz", () => {
    const points = Array.from({ length: 300 }, (_, i) => ({ x: i, y: 0, magnetic: 1 }));
    const out = measurePoints(points, { fitFrame: () => ({ frame: null, reason: "sınır yok" }) });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("çerçeve");
  });

  it("ızgara ve tespit üretim fonksiyonlarından gelir", () => {
    // MIN_POINTS (200) üstünde kalsın: 20 × 20 ölçüm.
    const points = [];
    for (let y = 0; y < 20; y += 1) {
      for (let x = 0; x < 20; x += 1) {
        const bump = x === 10 && y === 10 ? 30 : 0;
        points.push({ x, y, magnetic: 500 + bump });
      }
    }
    const out = measurePoints(points, {
      fitFrame: () => ({ frame: { widthM: 20, lengthM: 20 } }),
    });
    expect(out.ok).toBe(true);
    expect(out.gridRes).toBeGreaterThan(0);
    expect(out.cells).toBeGreaterThan(0);
    expect(Array.isArray(out.detections)).toBe(true);
  });
});

describe("reportMarkdown — rapor", () => {
  const rows = [
    rowOf("sıfır", [metal(0), metal(2)], { level: "high", text: "yüksek", spread: 0, why: "en düşük metal yayılımı %0" }),
    rowOf("belirsiz", [metal(1)], { level: "uncertain", text: "belirsiz", spread: 1, why: "arasında" }),
  ];
  const md = reportMarkdown({
    dir: "C:/kayit",
    rows,
    generatedAt: "test",
    thresholdNote: THRESHOLD_NOTE,
  });

  it("bant ve dosya sayılarını yazar", () => {
    expect(md).toContain("metal tespiti: **3**");
    expect(md).toContain("sıfır yayılım (hale bulunamadı): **1**");
    expect(md).toContain("yüksek: **1**");
  });

  it("sıfır yayılımdan gelen 'yüksek' çelişkisini YAZAR", () => {
    expect(md).toContain("yayılım 0'dan");
    expect(md).toContain("yokluk kanıt değildir");
  });

  it("eşik dosyasını 'yazıcı yok / okuyucu yok' diye yazar", () => {
    expect(md).toContain("shared/metalSignature.json");
    expect(md).toContain("YAZMIYOR");
    expect(md).toContain("tek kaynağı");
  });

  it("sayı uydurmaz: boş ölçümde karar yazılmaz", () => {
    const empty = reportMarkdown({ dir: "x", rows: [] });
    expect(empty).toContain("Ölçülecek metal yok");
  });
});

describe("gerçek kayıtlar (opt-in)", () => {
  it.skipIf(!RUN)("kayıtları ölçer ve raporu yazar", async () => {
    const result = await measureRecordings({});
    expect(result.ok).toBe(true);
    const totals = metalTotals(result.rows);
    expect(totals.metals).toBeGreaterThan(0);
    expect(totals.measured).toBeGreaterThan(0);
    const files = fileTotals(result.rows);
    const sensitivity = thresholdSensitivity(result.rows);
    const md = reportMarkdown({
      dir: result.dir,
      rows: result.rows,
      metals: totals,
      files,
      sensitivity,
      generatedAt: new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short" }).format(new Date()),
      thresholdNote: THRESHOLD_NOTE,
    });
    mkdirSync(REPORT_DIR, { recursive: true });
    // Rapor ÜRETİM yazıcısından geçer: md + bölüm JSON'u aynı yerden doğar
    // (ikinci bir ham JSON yazımı bölüm yapısını siliyordu — ölçüldü 2026-12-13).
    writeSectionsReport({
      reportPath: join(REPORT_DIR, "yayilim-olcumu.md"),
      jsonPath: join(REPORT_DIR, "yayilim-olcumu.json"),
      measurement: { dir: result.dir, metals: totals, files, sensitivity, rows: result.rows },
      lines: String(md).split("\n"),
    });
    console.log(md.split("\n").slice(8, 26).join("\n"));
  }, 600000);
});
