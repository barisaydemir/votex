/**
 * liveDetectionCountProbe.test.js — tespit sayısı düzeneğinin sözleşmesi.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_DETECTION_COUNT_AUDIT=1 npx vitest run scripts/liveDetectionCountProbe.test.js
 *   (isteğe bağlı: VOTEX_CHURN_LIMIT=4 · VOTEX_RECORD_DIR=…)
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { LIVE_ANALYSIS_SENSITIVITY } from "../ui/live/liveAnalysis.js";
import { calculateSensitivityParameters } from "../ui/hybrid/sensitivity.js";
import {
  cellRowText,
  detectionStages,
  measureCells,
  runDetectionCountProbe,
  summariseRecords,
} from "./liveDetectionCountProbe.mjs";

const RUN = process.env.VOTEX_DETECTION_COUNT_AUDIT === "1";

function grid(n, spacing = 0.1, value = (x, y) => 100 + x * 3 + y) {
  const cells = [];
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      cells.push({ gx: x, gy: y, x: x / n, y: y / n, magnetic: value(x, y), pointCount: 1 });
    }
  }
  return cells;
}

describe("aşama sayımı", () => {
  it("hücre yoksa sayı UYDURMAZ", () => {
    expect(detectionStages([], { widthM: 12, lengthM: 12 }, 48, 50))
      .toEqual({ raw: 0, confirmed: 0, candidate: 0, noise: 0, kept: 0 });
    expect(detectionStages(grid(8), { widthM: 12, lengthM: 12 }, 0, 50)).toMatchObject({ raw: 0, kept: 0 });
  });

  it("ham sayı kademe toplamına eşit; kept = onaylı + aday", () => {
    const stages = detectionStages(grid(24), { widthM: 12, lengthM: 12 }, 24, 50);
    expect(stages.raw).toBe(stages.confirmed + stages.candidate + stages.noise);
    expect(stages.kept).toBe(stages.confirmed + stages.candidate);
  });

  it("eşik parametreleri üretimden gelir (ikinci tablo yok)", () => {
    const params = calculateSensitivityParameters(LIVE_ANALYSIS_SENSITIVITY);
    const stages = detectionStages(grid(16), { widthM: 12, lengthM: 12 }, 16, LIVE_ANALYSIS_SENSITIVITY);
    expect(stages.params.seedZ).toBe(params.seedZ);
    expect(stages.params.minArea).toBe(params.minArea);
    expect(stages.params.minConfidence).toBe(params.minConfidence);
  });
});

describe("ölçüm satırı", () => {
  it("ham → onaylı + aday zincirini yazar", () => {
    const text = cellRowText("plan", {
      gridRes: 48, cellM: 0.25, supportMedian: 2, supportMax: 3, fillRatio: 0.5,
      raw: 9, confirmed: 4, candidate: 3, kept: 7,
    });
    expect(text).toContain("res 48");
    expect(text).toContain("ham 9 → onaylı 4 + aday 3 = 7");
  });

  it("plan yoksa sayı uydurmaz", () => {
    expect(measureCells([{ x: 0, y: 0, magnetic: 1 }], null).error).toBe("ızgara planı kurulamadı");
  });

  it("havuz ortalaması ölçülemeyen kaydı saymaz", () => {
    const pooled = summariseRecords([
      { production: { gridRes: 40, supportMedian: 2, detections: 10 }, fresh: { gridRes: 60, supportMedian: 1, detections: 20 } },
      { production: { gridRes: 50, supportMedian: 2, detections: 30 }, fresh: { gridRes: 60, supportMedian: 1, detections: 40 } },
      { error: "yok" },
    ]);
    expect(pooled.production.records).toBe(2);
    expect(pooled.production.resMean).toBe(45);
    expect(pooled.production.detectionsMean).toBe(20);
    expect(pooled.fresh.detectionsMean).toBe(30);
  });
});

describe.skipIf(!RUN)("tespit sayısı — gerçek kayıt koşumu", () => {
  it("düzenekleri ölçer ve raporu yazar", () => {
    const result = runDetectionCountProbe({ limit: Number(process.env.VOTEX_CHURN_LIMIT || 4) });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const body = fs.readFileSync(result.reportPath, "utf8");
    expect(body).toContain("Tespit sayısını ne belirliyor?");
    expect(body).toContain("Hassasiyet süpürmesi");
    expect(result.records.filter((rec) => !rec.error).length).toBeGreaterThan(0);
    for (const rec of result.records.filter((rec) => !rec.error)) {
      // Üretim ve sıfırdan plan satırları aynı nokta kümesinden gelir.
      expect(rec.production.points).toBe(rec.fresh.points);
      expect(rec.production.kept).toBe(rec.production.detections);
      expect(rec.fresh.kept).toBe(rec.fresh.detections);
      // Izgara süpürmesi zorlanan her çözünürlüğü raporlar.
      expect(rec.gridSweep.map((row) => row.gridRes)).toEqual([24, 32, 40, 48, 56, 64, 72, 80, 88, 96]);
    }
  }, 600_000);
});
