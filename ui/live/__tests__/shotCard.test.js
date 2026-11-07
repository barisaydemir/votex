import { describe, it, expect } from "vitest";
import { SHOT_MIN_ANGLES, circularSpreadDeg, shotCardText, shotSummary } from "../shotCard.js";

describe("circularSpreadDeg", () => {
  it("dar kümede küçük yayılım ölçer", () => {
    const spread = circularSpreadDeg([10, 12, 11, 9, 10.5]);
    expect(spread).toBeGreaterThanOrEqual(0);
    expect(spread).toBeLessThan(3);
  });

  it("60° yayın yayılımı ~17° çıkar (düzgün yay)", () => {
    const angles = Array.from({ length: 61 }, (_, i) => i);
    expect(circularSpreadDeg(angles)).toBeCloseTo(17.4, 0);
  });

  it("ölçülemeyende null döner (uydurma sayı yok)", () => {
    // Tek açı yayılım değildir; karşıt açılar bileşkesizdir.
    expect(circularSpreadDeg([42])).toBeNull();
    expect(circularSpreadDeg([0, 180])).toBeNull();
    expect(circularSpreadDeg([])).toBeNull();
    expect(circularSpreadDeg(null)).toBeNull();
  });

  it("0° ile 359° komşudur (aritmetik SD gibi patlamaz)", () => {
    expect(circularSpreadDeg([359, 0, 1])).toBeLessThan(2);
  });
});

describe("shotSummary", () => {
  it("|B| istatistiği + tutuşu tek özetten verir", () => {
    const summary = shotSummary({ values: [100, 120, 110], anglesDeg: [10, 12, 11] });
    expect(summary).toMatchObject({ count: 3, min: 100, max: 120, mean: 110 });
    expect(summary.spreadDeg).toBeLessThan(3);
  });

  it("açı yoksa tutuş ölçülmez (sabit sanılmaz)", () => {
    const summary = shotSummary({ values: [100, 120] });
    expect(summary.count).toBe(2);
    expect(summary.spreadDeg).toBeNull();
  });

  it("boş ölçümde sayı uydurulmaz", () => {
    expect(shotSummary({ values: [] })).toEqual({
      count: 0, min: null, mean: null, max: null, spreadDeg: null,
    });
  });

  it("en az örnek kapısı", () => {
    expect(SHOT_MIN_ANGLES).toBe(2);
  });
});

describe("shotCardText", () => {
  it("kart ölçüyü ve tutuşu yazar, karar cümlesi kurmaz", () => {
    const summary = shotSummary({ values: [100, 200, 150], anglesDeg: [10, 12, 11] });
    const text = shotCardText(summary, { origin: "kayıt" });
    expect(text).toContain("Tek çekim (kayıt)");
    expect(text).toContain("3 ölçüm");
    expect(text).toContain("|B|");
    expect(text).toContain("eğim yayılımı ±");
    expect(text).not.toMatch(/metal|var\b|tespit/i);
  });

  it("sabit değerde aralık değil tek değer yazar", () => {
    const text = shotCardText(shotSummary({ values: [120, 120, 120] }), { origin: "canlı" });
    expect(text).toContain("sabit 120 birim");
  });

  it("tutuş ölçülmediyse satırı düşer", () => {
    const text = shotCardText(shotSummary({ values: [100, 200] }), { origin: "kayıt" });
    expect(text).toContain("Tek çekim (kayıt)");
    expect(text).not.toContain("eğim yayılımı");
  });

  it("ölçüm yoksa kart boştur", () => {
    expect(shotCardText(shotSummary({ values: [] }), { origin: "kayıt" })).toBe("");
    expect(shotCardText(null, { origin: "kayıt" })).toBe("");
  });
});
