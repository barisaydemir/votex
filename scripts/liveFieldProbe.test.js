/**
 * liveFieldProbe.test.js — `field` bloğunun gerçek kayıtta dolduğunu ölçer.
 *
 * Deterministik testler sözleşmeyi kilitler (`null` = ölçüm yok, tablo "—"),
 * opt-in koşum GERÇEK kayıtları üretim zincirinden geçirip raporu yazar.
 */

import { describe, expect, it } from "vitest";

import { liveFieldMarkdown, runLiveFieldProbe, summariseLiveField } from "./liveFieldProbe.mjs";

const rec = (over = {}) => ({
  name: "a.bin",
  positionSource: "measured",
  points: 100,
  playback: {
    cells: 40, median: 41.3, sigma: 4.1, threshold: 31.0, lowCells: 3, lowShare: 0.075,
    noise: { measured: true, floor: 1.4, runs: 5, readings: 60 },
    fill: { filled: ["median", "sigma", "min", "max", "peakAnomaly", "lowThreshold", "lowCells", "lowShare", "noiseFloor"], empty: [] },
  },
  live: {
    cells: 40, median: 41.3, sigma: 4.1, threshold: 31.0, lowCells: 3, lowShare: 0.075,
    noise: { measured: true, floor: 1.4, runs: 5, readings: 60 },
    fill: { filled: ["median", "sigma"], empty: ["min", "max"] },
  },
  ...over,
});

describe("liveFieldProbe", () => {
  it("dolu alanları ve boş alanları ayırır (null = ölçüm yok)", () => {
    const summary = summariseLiveField([rec(), rec({ name: "b.bin", playback: { ...rec().playback, median: null } })]);
    expect(summary.records).toBe(2);
    expect(summary.withCells).toBe(2);
    expect(summary.medianDolu).toBe(1);
    expect(summary.noiseDolu).toBe(2);
    const md = liveFieldMarkdown([rec()], summary);
    expect(md).toContain("| a.bin | measured | 100 | 40 | 41.3 |");
    expect(md).toContain("1.4 nT · 5 durak");
    expect(md).toContain("9/9");
  });

  it("hücresi olmayan kayıtta taban 'dolu' sayılmaz", () => {
    const empty = rec({
      name: "c.bin",
      playback: { ...rec().playback, cells: 0, median: null, sigma: null },
      live: { ...rec().live, cells: 0 },
    });
    const summary = summariseLiveField([empty]);
    expect(summary.withCells).toBe(0);
    expect(summary.medianDolu).toBe(0);
  });

  it("ölçülemeyen kayıt '—' ve sebep yazar, sayı uydurmaz", () => {
    const md = liveFieldMarkdown([{ name: "x.bin", error: "ölçülebilir nokta yok" }], summariseLiveField([]));
    expect(md).toContain("ölçülemedi: ölçülebilir nokta yok");
    expect(md).not.toContain("| 0 |");
    // Gürültü tabanı boşsa SEBEP yazılır (0 nT denmez).
    const empty = rec({ playback: { ...rec().playback, noise: { measured: false, floor: null, runs: 0, why: "durgun durak yok" } } });
    expect(liveFieldMarkdown([empty], summariseLiveField([empty]))).toContain("ölçülemedi: durgun durak yok");
  });

  // Opt-in: gerçek kayıt + üretim zinciri (rapor `reports/canli-sinyal/alan-tabani.md`).
  it.runIf(process.env.VOTEX_LIVE_FIELD_AUDIT === "1")("gerçek kayıtta field alanları dolar", () => {
    const { summary, outPath } = runLiveFieldProbe();
    expect(summary.records).toBeGreaterThan(0);
    expect(summary.withCells).toBeGreaterThan(0);
    // Taban, sahne kurulduysa ÖLÇÜLÜR: boş kalması kaynak hatasıdır.
    expect(summary.medianDolu).toBe(summary.withCells);
    expect(summary.sigmaDolu).toBe(summary.withCells);
    expect(summary.thresholdDolu).toBe(summary.withCells);
    expect(outPath).toContain("alan-tabani.md");
  }, 300000);
});
