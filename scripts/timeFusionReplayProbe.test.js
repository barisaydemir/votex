import { describe, expect, it } from "vitest";

import {
  DEFAULT_RECORD,
  burstClusters,
  counterColumnOf,
  fusionReportText,
  gapBuckets,
  runTimeFusionProbe,
} from "./timeFusionReplayProbe.mjs";

describe("timeFusionReplayProbe — saf çözümleyiciler", () => {
  it("aralık kovalarını sayar (payda toplam aralık)", () => {
    const result = gapBuckets([0, 1, 3, 4, 20, 21, 70, 71, 200, 201]);
    expect(result.total).toBe(10);
    expect(result.rows.map((r) => r.count)).toEqual([3, 2, 1, 1, 2, 1]);
    expect(result.rows[0].share).toBe(30);
    expect(result.max).toBe(201);
    expect(gapBuckets([])).toMatchObject({ total: 0, max: null });
  });

  it("demetleri ≤3 ms ile kümeler ve boy dağılımını verir", () => {
    const result = burstClusters([0, 1, 2, 60, 61, 120, 240]);
    expect(result.count).toBe(4);
    expect(result.clusters.map((c) => c.count)).toEqual([3, 2, 1, 1]);
    expect(result.clusters[0]).toMatchObject({ first: 0, start: 0, end: 2 });
    // Üst medyan: [1,1,2,3] → sorted[2] = 2.
    expect(result.medianSize).toBe(2);
    expect(result.maxSize).toBe(3);
    expect(result.shareClustered).toBe(71.4);
  });

  it("sayaç sütununu bulur; yoksa 'yok' der", () => {
    const rows = Array.from({ length: 12 }, (_, i) => [i + 1, i * 3, 7]);
    expect(counterColumnOf(rows)).toMatchObject({ index: 0 });
    // Gürültülü: sütun 0 metin, sütun 1 sabit, sütun 2 salınımlı → monoton yok.
    const noisy = Array.from({ length: 12 }, (_, i) => [String(i % 3), 7, (i % 5) * 2]);
    expect(counterColumnOf(noisy).index).toBeNull();
    expect(counterColumnOf([]).index).toBeNull();
  });

  it("kayıtta demet-farkında damga, kadans ve iki defter ölçülür", () => {
    if (process.env.VOTEX_TIME_FUSION_AUDIT !== "1") return;
    const result = runTimeFusionProbe({ record: process.env.VOTEX_FUSION_RECORD || DEFAULT_RECORD });
    // Kayıt yoksa/ölçüm kurulamazsa test KIRMIZI: sebep görünür (sessiz atlama yok).
    expect(result?.ok, result?.reason || "sonuç yok").toBe(true);
    const r = result.result;
    expect(r.rows).toBeGreaterThan(100);
    expect(r.bursts.count).toBeGreaterThan(0);
    expect(r.cadenceMs).toBeGreaterThan(0);
    expect(r.gateFast).toBeGreaterThanOrEqual(2500);
    expect(r.gateSlow).toBeGreaterThanOrEqual(r.gateFast);
    expect(r.effectiveGaps.total).toBeGreaterThan(0);
    expect(r.uncertainty.timeMs.count).toBeGreaterThan(0);
    expect(r.runs.base.turns).toBeGreaterThan(0);
    expect(r.runs.time.turns).toBe(r.runs.base.turns);
    const text = fusionReportText(r);
    expect(text).toContain("Konum + zaman birleştirmesi");
    expect(text).toContain("saf örtüşme");
    expect(text).toContain("dt genişletmeli");
  });
});

