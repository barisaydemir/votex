import { describe, expect, it } from "vitest";
import {
  POLAR_NO_MEASUREMENT,
  polarMapText,
  polarModel,
  normaliseDeg,
  shortestDeg,
} from "../livePolar.js";

/**
 * KUTUP (YÖN) GÖRÜNÜMÜ MODELİ.
 *
 * Ölçülen iddialar:
 *  - `#2/#3` yer koordinatı değil YÖN: açı `atan2(#3,#2)`, yarıçap `|B|`.
 *  - Okunamayan nokta çizilmez, sayıya katılmaz ve `skipped` olarak söylenir.
 *  - Ölçüm yoksa model boştur; künye sahte sayı yazmaz.
 *  - Yay 0/360 sınırını aşsa da açı aralığı dairesel ortalamadan hesaplanır.
 */
describe("polarModel", () => {
  it("açıyı atan2(#3,#2) ile, yarıçapı |B| ile okur", () => {
    const model = polarModel([
      { x: 10, y: 0, magnetic: 5 }, //   0°
      { x: 0, y: 10, magnetic: -7 }, //  90° (yarıçap mutlak değer)
      { x: -10, y: 0, magnetic: 12 }, // 180°
    ]);
    expect(model.count).toBe(3);
    expect(model.spots.map((s) => Math.round(s.deg))).toEqual([0, 90, 180]);
    expect(model.spots.map((s) => s.radius)).toEqual([5, 7, 12]);
    // Ölçülen değerin İŞARETİ korunur (renk ondan geliyor).
    expect(model.spots.map((s) => s.value)).toEqual([5, -7, 12]);
    expect(model.radius).toEqual({ min: 5, max: 12 });
    expect(model.maxRadius).toBe(12);
  });

  it("okunamayan nokta çizilmez ve SKIPPED olarak söylenir", () => {
    const model = polarModel([
      { x: 1, y: 0, magnetic: 3 },
      { x: NaN, y: 0, magnetic: 4 },
      { x: 1, y: 0, magnetic: null },
      { x: 1 },
    ]);
    expect(model.count).toBe(1);
    expect(model.skipped).toBe(3);
    expect(polarMapText(model)).toContain("3 satır okunamadı");
  });

  it("ölçüm yoksa boş model — sayı uydurulmaz", () => {
    const model = polarModel([]);
    expect(model.count).toBe(0);
    expect(model.radius).toBeNull();
    expect(model.maxRadius).toBe(0);
    expect(model.spots).toEqual([]);
    expect(polarMapText(model)).toBe(POLAR_NO_MEASUREMENT);
    expect(polarMapText(null)).toBe(POLAR_NO_MEASUREMENT);
  });

  it("dar yay: açı aralığı dairesel ortalamadan, dilimler sayılır", () => {
    // 8°…70° yayı (gerçek kayıtta ölçülen aralık).
    const pts = [8, 20, 35, 50, 70].map((deg) => {
      const rad = (deg / 180) * Math.PI;
      return { x: Math.cos(rad) * 1035, y: Math.sin(rad) * 1035, magnetic: 100 + deg };
    });
    const model = polarModel(pts);
    expect(Math.round(model.degFrom)).toBe(8);
    expect(Math.round(model.degTo)).toBe(70);
    expect(model.fullTurn).toBe(false);
    expect(model.sectors.count).toBe(12);
    // 8°…70° yalnız ilk üç dilime düşer (0-30, 30-60, 60-90).
    expect(model.sectors.counts.filter((n) => n > 0).length).toBe(3);
    expect(model.sectors.empty).toBe(9);
  });

  it("0/360 sınırını aşan yay: ortalama ve aralık bozulmaz", () => {
    const pts = [355, 358, 2, 5].map((deg) => {
      const rad = (deg / 180) * Math.PI;
      return { x: Math.cos(rad), y: Math.sin(rad), magnetic: 1 };
    });
    const model = polarModel(pts);
    // Ortalama 0°'ye yakın olmalı (360'a değil).
    const mean = model.meanDeg;
    expect(Math.min(mean, 360 - mean)).toBeLessThan(6);
    // Aralık 355°…5° gibi 10°'lik bir yaydır (355 değil 10).
    expect(model.spanDeg).toBeLessThan(20);
  });
});

describe("polarMapText", () => {
  it("yön/aralık/nokta sayısını ölçülen değerlerle yazar", () => {
    const pts = [
      { x: 1035, y: 0, magnetic: 12 }, // 0°
      { x: 0, y: 1035, magnetic: 2041 }, // 90°
    ];
    const text = polarMapText(polarModel(pts));
    expect(text).toContain("kutup görünümü");
    expect(text).toContain("prob çerçevesi");
    expect(text).toContain("0°…90°");
    expect(text).toContain("|B| 12…2 041 birim");
    expect(text).not.toMatch(/nT/);
    expect(text).toContain("2 nokta");
  });

  it("her 30° dilimde ölçüm varsa 'tam tur' yazar", () => {
    const pts = Array.from({ length: 18 }, (_, i) => i * 20).map((deg) => {
      const rad = (deg / 180) * Math.PI;
      return { x: Math.cos(rad), y: Math.sin(rad), magnetic: 5 };
    });
    const text = polarMapText(polarModel(pts));
    expect(text).toContain("tam tur");
    expect(text).not.toContain("prob çerçevesi");
  });
});

describe("açı yardımcıları", () => {
  it("normaliseDeg 0..360 aralığına indirger", () => {
    expect(normaliseDeg(-90)).toBe(270);
    expect(normaliseDeg(450)).toBe(90);
    expect(normaliseDeg(NaN)).toBe(0);
  });

  it("shortestDeg en kısa farkı verir", () => {
    expect(shortestDeg(350 - 10)).toBe(-20);
    expect(shortestDeg(10 - 350)).toBe(20);
  });
});
