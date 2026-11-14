/**
 * liveChurnCadenceProbe.test.js — analiz aralığının liste churn'ü ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_ANALYSIS_CHURN_AUDIT=1 npx vitest run scripts/liveChurnCadenceProbe.test.js
 *   (isteğe bağlı: VOTEX_CHURN_SECONDS=60 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu, aday listesinin operatör seçenekleriyle
 * aynı olduğunu ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { AUTO_ANALYZE_INTERVAL_CHOICES } from "../ui/live/liveAnalysis.js";
import {
  CHURN_INTERVALS,
  churnRowText,
  runChurnCadenceProbe,
  summariseChurn,
} from "./liveChurnCadenceProbe.mjs";

const RUN = process.env.VOTEX_ANALYSIS_CHURN_AUDIT === "1";

describe("aralık sözleşmesi", () => {
  it("ölçülen aralıklar operatör seçeneklerinin KENDİSİ (ikinci aday listesi yok)", () => {
    expect([...CHURN_INTERVALS]).toEqual([...AUTO_ANALYZE_INTERVAL_CHOICES]);
    expect([...CHURN_INTERVALS]).toEqual([1000, 2500, 5000]);
  });
});

describe("churn özeti", () => {
  it("ölçüm yokken sayı UYDURMAZ ve oran null kalır", () => {
    const s = summariseChurn([], { analyses: 0, measuredMs: 0 });
    expect(s.comparisons).toBe(0);
    expect(s.added).toBe(0);
    expect(s.dropped).toBe(0);
    expect(s.churnPerMinute).toBe(null);
    expect(s.churnPerComparison).toBe(null);
    expect(s.detectionsRange).toEqual([null, null]);
    expect(s.moves).toEqual({ count: 0, median: null, p90: null, max: null });
    expect(s.overCell).toBe(0);
  });

  it("eklenen/geri çekilen toplanır, listesi değişen karşılaştırma sayılır", () => {
    const rows = [
      { added: 2, dropped: 0, moved: [], cellM: 0.5, stale: 1, detections: 4 },
      { added: 0, dropped: 0, moved: [], cellM: 0.5, stale: 1, detections: 4 },
      { added: 1, dropped: 3, moved: [], cellM: 0.5, stale: 0, detections: 2 },
    ];
    const s = summariseChurn(rows, { analyses: 4, measuredMs: 60_000 });
    expect(s.analyses).toBe(4);
    expect(s.comparisons).toBe(3);
    expect(s.added).toBe(3);
    expect(s.dropped).toBe(3);
    expect(s.churn).toBe(6);
    expect(s.listChanged).toBe(2);
    // 6 churn / 1 dk
    expect(s.churnPerMinute).toBe(6);
    expect(s.churnPerComparison).toBe(2);
    expect(s.staleMax).toBe(1);
    expect(s.detectionsRange).toEqual([2, 4]);
  });

  it("kayma yalnız hayatta kalanlardan gelir; hücreden büyük kayma hücre boyuna göre sayılır", () => {
    const rows = [
      { added: 0, dropped: 0, moved: [0.1, 0.2], cellM: 0.25, stale: 0, detections: 2 },
      { added: 0, dropped: 0, moved: [1.4], cellM: 0.25, stale: 0, detections: 2 },
      // Hücre boyu okunamayan satır \"kaymadı\" sayılmaz: eşik yoksa sayıma girmez.
      { added: 0, dropped: 0, moved: [5], cellM: 0, stale: 0, detections: 2 },
    ];
    const s = summariseChurn(rows, { analyses: 4, measuredMs: 60_000 });
    // Üç satır · dört kayma değeri (hücre boyu okunamayan satır da sayılır;
    // yalnız "hücreden büyük" eşiği onu saymaz).
    expect(s.movementTotal).toBe(4);
    // Dört değerin medyanı: (0,2 + 1,4) / 2 (kayan nokta: 0,79999…).
    expect(s.moves.median).toBeCloseTo(0.8, 10);
    expect(s.moves.max).toBe(5);
    expect(s.overCell).toBe(1);
  });
});

describe("satır metni", () => {
  it("analiz/karşılaştırma, churn ve kaymayı tek satırda yazar", () => {
    const text = churnRowText({
      name: "kayit.bin",
      intervalMs: 2500,
      summary: {
        analyses: 12,
        comparisons: 11,
        added: 7,
        dropped: 4,
        churnPerMinute: 22,
        churnPerComparison: 1,
        moves: { count: 5, median: 0.12, p90: 0.9, max: 2 },
        overCell: 1,
        movementTotal: 5,
        staleMax: 2,
        detectionsRange: [3, 9],
      },
    });
    expect(text).toContain("2500 ms");
    expect(text).toContain("12 analiz / 11 karşılaştırma");
    expect(text).toContain("eklenen 7 · geri çekilen 4");
    expect(text).toContain("churn/dk 22");
    expect(text).toContain("kayma medyan 0.12 m / p90 0.9 m");
    expect(text).toContain("hücreden büyük 1/5");
    expect(text).toContain("tespit 3–9");
  });
});

describe.skipIf(!RUN)("analiz churn'ü — gerçek kayıt koşumu", () => {
  it("seçenek aralıklarını ölçer, havuz özetini ve raporu yazar", () => {
    const result = runChurnCadenceProbe({
      limit: Number(process.env.VOTEX_CHURN_LIMIT || 3),
      seconds: Number(process.env.VOTEX_CHURN_SECONDS || 60),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.pooled.map((row) => row.intervalMs)).toEqual([...CHURN_INTERVALS]);
    const measured = result.records.filter((rec) => rec.runs.some((run) => !run.error));
    expect(measured.length, "hiçbir kayıtta ölçüm yok").toBeGreaterThan(0);
    // Her kayıtta her seçenek ölçüldü; aralık büyükse analiz sayısı artmaz.
    for (const rec of measured) {
      const counts = rec.runs.filter((run) => !run.error).map((run) => run.summary.analyses);
      expect(counts.length).toBe(CHURN_INTERVALS.length);
      for (let i = 1; i < counts.length; i += 1) {
        expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]);
      }
    }
  }, 600_000);
});
