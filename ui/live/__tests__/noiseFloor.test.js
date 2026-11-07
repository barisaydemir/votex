import { describe, expect, it } from "vitest";
import {
  NOISE_MIN_READINGS,
  NOISE_STATIONARY_RADIUS_M,
  noiseFloor,
  noiseFloorText,
  stationaryRuns,
} from "../noiseFloor.js";

/**
 * DURGUNLUK TESTİ — cihaz aynı noktada beklerken okumaların yayılımı.
 *
 * Neden önemli: sahada 10–15 cm aralıklı iki okuma arasında 100–230 nT fark
 * ölçüldü. Bir hedefin beklenen katkısı bunun altında kalıyorsa boşluk
 * ÖLÇÜLEMEZ; bu satır o kapıyı görünür kılar.
 */
const at = (x, y, magnetic) => ({ x, y, magnetic });

describe("stationaryRuns", () => {
  it("ardışık aynı konumdaki okumaları tek durakta toplar", () => {
    const points = [
      at(0, 0, 100), at(0.2, 0, 100), // tarama
      at(1, 1, 300), at(1, 1, 302), at(1, 1, 298), at(1, 1, 301), at(1, 1, 299),
      at(2, 2, 100),
    ];
    const runs = stationaryRuns(points);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toEqual([300, 302, 298, 301, 299]);
  });

  it("kısa durak (eşiğin altı) sayılmaz; yayılım ölçmez", () => {
    const points = [at(1, 1, 300), at(1, 1, 305), at(2, 2, 300)];
    expect(stationaryRuns(points)).toEqual([]);
    expect(NOISE_MIN_READINGS).toBe(5);
  });

  it("yarıçapı aşan nokta durağı böler (yürüyüş sırasında ölçüm yapılmaz)", () => {
    const points = [
      at(0, 0, 1), at(0, 0, 2), at(0, 0, 3), at(0, 0.12, 4), at(0, 0.12, 5), at(0, 0.12, 6),
    ];
    // 0.12 m > 0.05 m varsayılan yarıçap → iki kısa blok, hiçbiri yeterli değil.
    expect(stationaryRuns(points)).toEqual([]);
    expect(stationaryRuns(points, { radiusM: 0.15 })[0]).toEqual([1, 2, 3, 4, 5, 6]);
    // Varsayılan 5 cm: ölçüm aralığının (~0.1 m) altında, konum titremesinin üstünde
    // (ölçüldü: 2 cm'de durak oluşmuyor, 10 cm'de gerçek alan değişimi karışıyor).
    expect(NOISE_STATIONARY_RADIUS_M).toBe(0.05);
  });

  it("okunamayan değeri ölçüme katmaz", () => {
    const points = [at(1, 1, 300), at(1, 1, null), at(1, 1, 301), at(1, 1, "x"), at(1, 1, 299), at(1, 1, 302), at(1, 1, 300)];
    const runs = stationaryRuns(points);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toEqual([300, 301, 299, 302, 300]);
  });
});

describe("noiseFloor", () => {
  it("durgun durak yoksa sayı ÜRETMEZ, sebebi yazar", () => {
    const out = noiseFloor([at(0, 0, 100), at(1, 1, 120)]);
    expect(out.measured).toBe(false);
    expect(out.floor).toBeNull();
    expect(out.why).toContain("durgun durak yok");
    expect(noiseFloorText(out)).toBe(`gürültü tabanı ölçülemedi — ${out.why}`);
  });

  it("durakların MEDYAN sağlam yayılımını taban sayar (tek sıçrayan durak şişirmez)", () => {
    const quiet = Array.from({ length: 6 }, (_, i) => at(1, 1, 300 + [0, 2, -2, 1, -1, 0][i]));
    const quiet2 = Array.from({ length: 6 }, (_, i) => at(4, 4, 300 + [0, 1, -1, 0, 2, -2][i]));
    const spiky = Array.from({ length: 6 }, (_, i) => at(7, 7, [0, 200, -300, 150, -50, 20][i]));
    const out = noiseFloor([...quiet, ...quiet2, ...spiky]);
    expect(out.measured).toBe(true);
    expect(out.runs).toBe(3);
    expect(out.readings).toBe(18);
    // Sıçrayan durağın σ'sı büyük ama medyan iki sakin durağa göre seçilir.
    expect(out.floor).toBeLessThan(out.worst);
    expect(out.floor).toBeGreaterThan(0);
  });

  it("hiç değişmeyen okuma gürültü tabanı 0'dır (ölçüm VAR, sıfır gürültü)", () => {
    const flat = Array.from({ length: 6 }, () => at(1, 1, 300));
    const out = noiseFloor(flat);
    expect(out.measured).toBe(true);
    expect(out.floor).toBe(0);
    expect(noiseFloorText(out)).toContain("0.0 birim");
  });

  it("boş/bozuk girdi çökmeden 'ölçülemedi' döner", () => {
    expect(noiseFloor([]).measured).toBe(false);
    expect(noiseFloor(null).measured).toBe(false);
    expect(noiseFloor([null, {}, at(1, 1, 5)]).measured).toBe(false);
  });
});

describe("noiseFloorText", () => {
  it("tek satırda ölçüyü yazar", () => {
    expect(noiseFloorText({ measured: true, floor: 12.34, runs: 4, readings: 96 }))
      .toBe("gürültü tabanı 12.3 birim · 4 durgun durak · 96 okuma");
  });

  it("özet yoksa boş metin (panel boş satır yazar)", () => {
    expect(noiseFloorText(null)).toBe("");
    expect(noiseFloorText(undefined)).toBe("");
  });

  it("sayı okunamıyorsa uydurmaz", () => {
    expect(noiseFloorText({ measured: true, floor: null, runs: 1, readings: 8 }))
      .toContain("sayı okunamadı");
  });
});
