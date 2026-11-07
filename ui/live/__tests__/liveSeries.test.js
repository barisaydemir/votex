import { describe, expect, it } from "vitest";
import {
  LIVE_SERIES_MIN_SAMPLES,
  LIVE_SERIES_NO_MEASUREMENT,
  magSeries,
  magSeriesText,
} from "../liveSeries.js";

/**
 * KONUMSUZ ÖLÇÜM SERİSİ (|B| tek hat) — saf model.
 *
 * Kilitlenen iddialar:
 *  1. Ölçüm yoksa ya da tek örnekse seri ÇİZİLMEZ (tek nokta trend gibi okunur).
 *  2. Seri nokta listesi DEĞİL: yalnız sıra + ölçülen |B| (konum uydurulmaz).
 *  3. Künye yatay eksenin konum değil ÖLÇÜM SIRASI olduğunu her zaman yazar.
 *  4. Okunamayan değerler ölçü sayılmaz (Number(null) = 0 tuzağı).
 */
describe("magSeries", () => {
  it("ölçüm yoksa seri yok, sebep yazılır", () => {
    const model = magSeries([]);
    expect(model.ok).toBe(false);
    expect(model.reason).toBe(LIVE_SERIES_NO_MEASUREMENT);
    expect(model.samples).toEqual([]);
    expect(model.note).toBe(LIVE_SERIES_NO_MEASUREMENT);
  });

  it("tek örnek çizgi değildir — en az iki ölçüm istenir", () => {
    const model = magSeries([1234]);
    expect(model.ok).toBe(false);
    expect(model.reason).toContain(`en az ${LIVE_SERIES_MIN_SAMPLES}`);
    expect(model.samples).toEqual([]);
  });

  it("sıra + ölçülen |B|: nokta/konum alanı YOK", () => {
    const model = magSeries([120, 140, 130]);
    expect(model.ok).toBe(true);
    expect(model.count).toBe(3);
    expect(model.min).toBe(120);
    expect(model.max).toBe(140);
    expect(model.samples).toEqual([
      { index: 0, value: 120 },
      { index: 1, value: 140 },
      { index: 2, value: 130 },
    ]);
    // Konum alanı taşınmaz: x/y uydurulmaz.
    for (const sample of model.samples) {
      expect(sample).not.toHaveProperty("x");
      expect(sample).not.toHaveProperty("y");
    }
  });

  it("okunamayan değerler ölçü sayılmaz", () => {
    const model = magSeries([120, null, Number.NaN, "abc", 140]);
    expect(model.count).toBe(2);
    expect(model.samples.map((s) => s.value)).toEqual([120, 140]);
  });

  it("künye: konum yok + aralık + \\\"yatay eksen ölçüm sırası\\\"", () => {
    const model = magSeries([12340, 12380, 12360]);
    expect(model.note).toContain("konum yok — |B| tek hat (3 ölçüm · 12340–12380 birim)");
    // "nT" yazmak ölçülmemiş bir birim iddiasıdır: etiket `birim`.
    expect(model.note).not.toMatch(/nT/);
    expect(model.note).toContain("yatay eksen ölçüm sırası, konum değil");
  });

  it("aralık sıfırsa \\\"sabit\\\" yazar (uydurma aralık yok)", () => {
    const model = magSeries([500, 500, 500]);
    expect(model.ok).toBe(true);
    expect(magSeriesText(model)).toContain("sabit 500 birim");
  });
});

describe("magSeriesText", () => {
  it("seri yoksa konum sebebi + ölçüm yok cümlesi", () => {
    const text = magSeriesText(null, { positionNote: "konum yok — çift eğim/yönelim (CV %5,4)" });
    expect(text).toBe(`konum yok — çift eğim/yönelim (CV %5,4) · ${LIVE_SERIES_NO_MEASUREMENT}`);
  });

  it("sebep yoksa yalnız ölçüm yok cümlesi", () => {
    expect(magSeriesText(null)).toBe(LIVE_SERIES_NO_MEASUREMENT);
  });
});
