/**
 * livePointCapProbe.test.js — nokta sabitleme ölçümünün sözleşmesi.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_POINT_CAP_AUDIT=1 npx vitest run scripts/livePointCapProbe.test.js
 *   (isteğe bağlı: VOTEX_CHURN_LIMIT=4 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: kırpma kuralının, aday listesinin ve raporun
 * sözleşmesini doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { STEP_GRID_MAX_CELLS } from "../ui/live/stepGrid.js";
import {
  CAP_CANDIDATES,
  CAP_RULES,
  MANUAL_END,
  MANUAL_START,
  capPoints,
  capRowText,
  extractManualSection,
  measurePointList,
  medianOf,
  mergeManualSection,
  runPointCapProbe,
  summariseCandidates,
} from "./livePointCapProbe.mjs";

const RUN = process.env.VOTEX_POINT_CAP_AUDIT === "1";

function lattice(n) {
  return Array.from({ length: n }, (_, i) => ({
    x: (i % 20) * 0.1,
    y: Math.floor(i / 20) * 0.1,
    magnetic: 100 + i * 0.5,
    mag: [10, 20, 30],
  }));
}

describe("kırpma kuralı", () => {
  it("ilk N baştan, son N sondan alır; liste kısaysa aynen döner", () => {
    const points = lattice(50);
    expect(capPoints(points, 10, "ilk")).toEqual(points.slice(0, 10));
    expect(capPoints(points, 10, "son")).toEqual(points.slice(-10));
    expect(capPoints(points, 999, "son")).toEqual(points);
    expect(capPoints(null, 10, "ilk")).toEqual([]);
  });

  it("geçersiz N en az 1 kabul edilir (0 nokta uydurulmaz)", () => {
    const points = lattice(5);
    expect(capPoints(points, 0, "ilk")).toHaveLength(1);
    expect(capPoints(points, "x", "son")).toHaveLength(1);
  });
});

describe("aday listesi", () => {
  it("son aday üretimin BUGÜNKÜ tavanıdır (ikinci sabit yok)", () => {
    expect(CAP_CANDIDATES[CAP_CANDIDATES.length - 1]).toBe(STEP_GRID_MAX_CELLS);
    expect(STEP_GRID_MAX_CELLS).toBe(96 * 96);
  });

  it("adaylar artan sırada ve iki kırpma kuralı var", () => {
    expect([...CAP_CANDIDATES].sort((a, b) => a - b)).toEqual([...CAP_CANDIDATES]);
    expect(CAP_RULES.map((rule) => rule.key)).toEqual(["ilk", "son"]);
  });
});

describe("ölçüm ve metin", () => {
  it("medyan boş/bozuk değerde null döner", () => {
    expect(medianOf([])).toBe(null);
    expect(medianOf([3, "x", null])).toBe(3);
    expect(medianOf([1, 2, 3, 4])).toBe(2.5);
  });

  it("ölçüm üretim zincirinden gelir; doluluk ve hücre sayısı tutarlı", () => {
    const row = measurePointList(lattice(400));
    expect(row.points).toBe(400);
    expect(row.gridRes).toBeGreaterThan(0);
    expect(row.cells).toBeGreaterThan(0);
    expect(row.total).toBe(row.gridRes * row.gridRes);
    expect(row.fillRatio).toBeCloseTo(row.cells / row.total, 12);
    expect(row.supportMedian).toBeGreaterThan(0);
  });

  it("nokta yoksa ölçüm sayı uydurmaz", () => {
    expect(measurePointList([]).error).toBe("nokta yok");
  });

  it("satır metni doluluğu ve tespiti yazar", () => {
    const text = capRowText({
      rule: "ilk N", cap: 1000, points: 1000, cells: 90, total: 100,
      fillRatio: 0.9, cellM: 0.5, supportMedian: 4, supportMax: 9,
      detections: 3, confirmed: 1,
    });
    expect(text).toContain("ilk N 1000");
    expect(text).toContain("90/100 hücre (%90)");
    expect(text).toContain("destek medyan 4 / max 9");
    expect(text).toContain("tespit 3 (onaylı 1)");
  });
});

describe("havuz özeti", () => {
  it("aynı adayı kayıtlar arasında birleştirir, ölçülemeyeni saymaz", () => {
    const pooled = summariseCandidates([
      { rule: "ilk N", cap: 500, fillRatio: 1, supportMedian: 2, detections: 4, confirmed: 1, cellM: 0.2 },
      { rule: "ilk N", cap: 500, fillRatio: 0.8, supportMedian: 4, detections: 2, confirmed: 0, cellM: 0.4 },
      { rule: "ilk N", cap: 500, error: "yok" },
    ]);
    expect(pooled).toHaveLength(1);
    expect(pooled[0].records).toBe(2);
    expect(pooled[0].fillMean).toBe(0.9);
    expect(pooled[0].supportMean).toBe(3);
    expect(pooled[0].detectionsMean).toBe(3);
  });
});

describe("elle yazılan rapor bölümü", () => {
  it("işaretler arasındaki bölümü çıkarır; işaret yoksa null", () => {
    const text = `başlık\n${MANUAL_START}\n## İnceleme\nsatır\n${MANUAL_END}\nson`;
    expect(extractManualSection(text)).toBe(`${MANUAL_START}\n## İnceleme\nsatır\n${MANUAL_END}`);
    expect(extractManualSection("elle yazılmış ama işaretsiz")).toBe(null);
    expect(extractManualSection(`başsız ${MANUAL_END}`)).toBe(null);
    expect(extractManualSection(`${MANUAL_START} kapanmamış`)).toBe(null);
  });

  it("sonda çıktısı elle bölümü SİLMEZ; Sınırlar başlığının önüne geri koyar", () => {
    const existing = `## Sınırlar (hüküm değil)\n\n${MANUAL_START}\n## İnceleme\n- bulgu\n${MANUAL_END}\n`;
    const merged = mergeManualSection(["# Rapor", "## Bulgu", "## Sınırlar (hüküm değil)", "- sınır"], existing);
    const body = merged.join("\n");
    expect(body).toContain("## İnceleme");
    // Bölüm üretilen tabloların AKIŞINI bozmaz: Sınırlar'dan hemen önce.
    expect(body.indexOf("## İnceleme")).toBeLessThan(body.indexOf("## Sınırlar"));
    expect(body.indexOf("## Bulgu")).toBeLessThan(body.indexOf("## İnceleme"));
  });

  it("elle bölüm yoksa satırlara dokunmaz (uydurma bölüm eklemez)", () => {
    const lines = ["# Rapor", "## Sınırlar (hüküm değil)"];
    expect(mergeManualSection(lines, "eski rapor")).toEqual(lines);
    expect(mergeManualSection(lines, "")).toEqual(lines);
  });
});

describe.skipIf(!RUN)("nokta sabitleme — gerçek kayıt koşumu", () => {
  it("adayları ölçer, raporu yazar ve son aday üretim tavanıdır", () => {
    const result = runPointCapProbe({ limit: Number(process.env.VOTEX_CHURN_LIMIT || 4) });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.candidates[result.candidates.length - 1]).toBe(STEP_GRID_MAX_CELLS);
    const body = fs.readFileSync(result.reportPath, "utf8");
    expect(body).toContain("Nokta sayısını sabitlemek 3B dolguyu değiştirir mi?");
    expect(body).toContain("Sabit son durumda çözünürlük süpürmesi");
    // ELLE YAZILAN İNCELEME KORUNUR: koşum raporu baştan üretir ama işaretli
    // bölümü taşır — daha önce bu bölüm her koşumda siliniyordu.
    expect(body).toContain(MANUAL_START);
    expect(body).toContain(MANUAL_END);
    expect(body).toContain("## Tespit sayısı incelemesi");
    expect(result.measured, "hiçbir kayıtta ölçüm yok").toBeGreaterThan(0);
    // DÜZELTME KİLİDİ: gerçek kayıtlarda büyüyen hiçbir tur kaba plakaya
    // çökmüyor — hücre başına ölçüm 2'yi aşmıyor (12×12 plakada 20–64 idi).
    for (const rec of result.records) {
      for (const row of rec.growth || []) {
        expect(row.points / (row.gridRes ** 2)).toBeLessThanOrEqual(2.0001);
      }
    }
  }, 600_000);
});
