import { describe, expect, it } from "vitest";
import {
  IDENTITY_STEPS,
  MAGNET_AXIS_STEPS,
  PROBE_LIMITS,
  SHIFT_AXIS_STEPS,
  directionConsistency,
  pairSweep,
  probeNumber,
  responseScale,
  windowResponse,
  windowStats,
} from "./identityProbe.js";

/**
 * KİMLİK TESTİ — tek duruşlu 1/2/3 m protokolü.
 *
 * Cihaz hiç oynatılmaz. Mıknatıs 1 m, 2 m, 3 m'de sırayla tutulur; arada ve
 * başta arka plan ölçülür. Eksen ve kaydırma adımları artık yoktur.
 */

describe("yardımcılar", () => {
  it("windowStats sağlam ölçüler verir ve boşta uydurmaz", () => {
    const stats = windowStats([1, 2, 3, 4, 100]);
    expect(stats.n).toBe(5);
    expect(stats.median).toBe(3);
    expect(stats.min).toBe(1);
    expect(stats.max).toBe(100);
    expect(stats.mad).toBe(1);
    expect(windowStats([])).toMatchObject({ n: 0, median: null, unique: 0 });
  });

  it("responseScale MAD yoksa ölçülen aralığa, o da yoksa 1 birime düşer", () => {
    expect(responseScale({ mad: 2, min: 0, max: 100 })).toBeCloseTo(2 * 1.4826, 6);
    expect(responseScale({ mad: 0, min: 10, max: 30 })).toBe(10);
    expect(responseScale({ mad: 0, min: 5, max: 5 })).toBe(1);
  });

  it("directionConsistency tek yönlüyü 1, zikzağı düşük ölçer", () => {
    expect(directionConsistency([1, 2, 3, 4])).toBe(1);
    expect(directionConsistency([1, 0, 1, 0, 1, 0])).toBe(0.6);
    expect(directionConsistency([5])).toBe(0);
  });

  it("windowResponse az satırda 'ölçülemedi' der", () => {
    const base = windowStats([10, 10, 11, 10]);
    expect(windowResponse(base, [[1], [2]], 0).available).toBe(false);
  });

  it("probeNumber Türkçe ondalık yazar, binleri yuvarlar", () => {
    expect(probeNumber(42.34)).toBe("42,3");
    expect(probeNumber(12501)).toBe("12501");
    expect(probeNumber(null)).toBe("—");
    expect(probeNumber(undefined)).toBe("—");
    expect(probeNumber("")).toBe("—");
  });
});

describe("pairSweep — çiftin dönüşü", () => {
  const rotating = (deg) => {
    const rows = [];
    for (let i = 0; i < 60; i += 1) {
      const rad = ((deg * (i / 59)) * Math.PI) / 180;
      rows.push([220 * Math.cos(rad), 220 * Math.sin(rad)]);
    }
    return rows;
  };

  it("dönen çifti ölçer: süpürme, tutarlılık, büyüklük CV'si", () => {
    const sweep = pairSweep(rotating(90), 0, 1);
    expect(sweep.sweepDeg).toBeGreaterThan(85);
    expect(sweep.sweepDeg).toBeLessThan(95);
    expect(sweep.consistency).toBeGreaterThan(0.95);
    expect(sweep.amplitudeCv).toBeLessThan(0.05);
    expect(sweep.contribution).toBeGreaterThan(0.5);
  });

  it("sabit bir sütun çiftin dönüşüne KATKI vermez (katkı ölçüsü)", () => {
    const rows = rotating(90).map(([x, y], i) => [x, y, 60 + (i % 2) * 0.001]);
    const sweep = pairSweep(rows, 0, 2);
    expect(sweep.sweepDeg).toBeGreaterThan(40);
    expect(sweep.contribution).toBeLessThan(PROBE_LIMITS.rotateMinContribution);
  });
});

describe("tek duruşlu 1/2/3 m protokolü", () => {
  it("adımlar: duruş, 1 m, 2 m, 3 m ve arka plan — eksen/kaydırma/ısı yok", () => {
    expect(IDENTITY_STEPS.map((s) => s.id)).toEqual([
      "stance",
      "magnet_1m",
      "magnet_2m",
      "magnet_3m",
      "background",
    ]);
    expect(IDENTITY_STEPS.every((s) => s.seconds > 0)).toBe(true);
  });

  it("eksen ve kaydırma adım listeleri boş: eksen harfi uydurulmaz", () => {
    expect(MAGNET_AXIS_STEPS).toEqual([]);
    expect(SHIFT_AXIS_STEPS).toEqual([]);
  });
});
