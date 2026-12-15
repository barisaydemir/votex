import { describe, expect, it } from "vitest";

import { analyseWallTest, findPlateaus, fitLine, isMonotonic, pickLevels } from "./lidarWallTest.mjs";

/** Sentetik ham satırlar: 18 satır/s, verilen #12 seviyesi ve jiroskop. */
function segment(t0, seconds, lidar, gyro = 15) {
  const out = [];
  for (let i = 0; i < seconds * 18; i += 1) {
    const v = new Array(12).fill(0);
    v[3] = gyro;
    v[11] = lidar + ((i % 3) - 1);
    out.push({ t: t0 + Math.round((i * 1000) / 18), v });
  }
  return out;
}

describe("lidar duvar testi — plato ve doğru", () => {
  const rows = [
    ...segment(0, 10, 60),
    ...segment(10_000, 2, 300, 700), // taşıma (jiroskop hareketli)
    ...segment(12_000, 8, 148),
    ...segment(20_000, 3, 47), // önünden geçen gövde: kısa kesinti
    ...segment(23_000, 8, 234),
    ...segment(31_000, 9, 376),
    ...segment(40_000, 2, 10),
  ];

  it("hareketli satırlar platoya girmez", () => {
    expect(findPlateaus(segment(0, 3, 100, 700))).toEqual([]);
  });

  it("en uzun dört seviye zaman sırasıyla seçilir, kısa kesinti elenir", () => {
    const levels = pickLevels(findPlateaus(rows), 4);
    expect(levels.map((l) => Math.round(l.level))).toEqual([60, 148, 234, 376]);
    expect(isMonotonic(levels)).toBe(true);
  });

  it("doğru uydurma tam doğruda R² = 1", () => {
    const fit = fitLine([50, 100, 200], [60, 110, 210]);
    expect(fit.slope).toBeCloseTo(1, 6);
    expect(fit.intercept).toBeCloseTo(10, 6);
    expect(fit.r2).toBeCloseTo(1, 6);
  });

  it("analiz el kapatmayı son seviyeden sonra bulur", () => {
    const out = analyseWallTest(rows, [0.5, 1, 2, 3]);
    expect(out.ok).toBe(true);
    expect(out.fit.r2).toBeGreaterThan(0.95);
    expect(out.cover.max).toBeLessThan(30);
  });

  it("yeterli plato yoksa ölçülmedi der", () => {
    const out = analyseWallTest(segment(0, 5, 60), [0.5, 1, 2, 3]);
    expect(out.ok).toBe(false);
  });
});
