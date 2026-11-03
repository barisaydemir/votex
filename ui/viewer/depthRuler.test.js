import { describe, expect, it } from "vitest";
import { depthRulerModel, rulerStep, fmtTick, RULER_TICK_STEPS } from "./depthRuler.js";

/**
 * 3B haritanın yanındaki DERİNLİK CETVELİ.
 *
 * Operatör isteği: "3d haritanın yanı metre koyalım". Kilitlenenler:
 *  - Cetvel yüzey 0'dan başlar ve verinin en derin noktasını AŞMAZ (uydurma
 *    derinlik yazmaz).
 *  - Tik adımı okunabilir "güzel sayı" listesinden gelir.
 *  - Derinlik ekseni negatifse (y<0 = aşağı) |yMin|, değilse yMax kullanılır.
 *  - Birim kanıtı yoksa etiket "birim" der — metre iddia edilmez.
 */
describe("depthRuler — derinlik cetveli", () => {
  it("tik adımı hedef tik sayısına en yakın güzel sayıdan seçilir", () => {
    expect(rulerStep(10)).toBe(2);
    expect(rulerStep(2.4)).toBe(0.5);
    expect(rulerStep(100)).toBe(20);
    expect(RULER_TICK_STEPS).toContain(rulerStep(3.2));
    expect(rulerStep(0)).toBe(null);
    expect(rulerStep(null)).toBe(null);
  });

  it("cetvel yüzey 0'dan başlar ve en derin noktayı aşmaz", () => {
    const m = depthRulerModel({ yMin: -8.2, yMax: -0.4, unitSuffix: " m" });
    expect(m.maxDepth).toBeCloseTo(8.2);
    expect(m.ticks[0]).toMatchObject({ m: 0, frac: 0, label: "0 m" });
    expect(m.unit).toBe("m");
    for (const t of m.ticks) {
      expect(t.m).toBeLessThanOrEqual(m.maxDepth + 1e-9);
      expect(t.frac).toBeGreaterThanOrEqual(0);
      expect(t.frac).toBeLessThanOrEqual(1);
    }
    // Yüzeyden aşağı: frac artan sırada (sıra karışmaz)
    const fracs = m.ticks.map((t) => t.frac);
    expect([...fracs].sort((a, b) => a - b)).toEqual(fracs);
    expect(m.source).toContain("negatif eksen");
  });

  it("pozitif aralıkta en derin nokta yMax'tır", () => {
    const m = depthRulerModel({ yMin: 0.2, yMax: 6.0, unitSuffix: " m" });
    expect(m.maxDepth).toBeCloseTo(6);
    expect(m.ticks.at(-1).label.endsWith("m")).toBe(true);
    expect(m.source).toContain("yMax");
  });

  it("birim kanıtı yoksa \"birim\" yazar (metre uydurulmaz)", () => {
    const m = depthRulerModel({ yMin: -5, yMax: 0 });
    expect(m.unit).toBe("birim");
    expect(m.ticks[0].label).toBe("0 birim");
    expect(m.surfaceLabel).toBe("yüzey 0 birim");
    expect(m.ticks.every((t) => t.label.endsWith("birim"))).toBe(true);
  });

  it("geçersiz aralıkta model yok (cetvel çizilmez)", () => {
    expect(depthRulerModel({ yMin: 0, yMax: 0 })).toBe(null);
    expect(depthRulerModel({ yMin: null, yMax: -3 })).toBe(null);
    expect(depthRulerModel({ yMin: "", yMax: -3 })).toBe(null);
    expect(depthRulerModel(null)).toBe(null);
  });

  it("tik etiketi gereksiz sıfır basmaz", () => {
    expect(fmtTick(1)).toBe("1");
    expect(fmtTick(2.5)).toBe("2.5");
    expect(fmtTick(10.05)).toBe("10.05");
    expect(fmtTick("x")).toBe("—");
  });
});
