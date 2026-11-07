import { describe, expect, it } from "vitest";
import {
  VOID_GRID_SIZE,
  VOID_MARK_NOTE,
  brushCells,
  buildVoidSlice,
  cellIndexAtFraction,
  createVoidStroke,
  lineCells,
  sanitizeVoidStrokes,
  strokeAreaText,
  strokesForSlice,
  voidMarksAreaText,
  voidSliceSummary,
} from "../voidSlices.js";

/**
 * Boşluk dilimi (yatay x–z plan) modeli.
 *
 * Kilitlenen kurallar:
 *  - Hücrede nokta yoksa DELİK (NaN) — 0 (nötr) veya ara değer yazılmaz.
 *  - Dikey eksende BÜYÜK z üsttedir (harita yönü): gy = 0 → zMax.
 *  - Alan yalnız birim kanıtı varsa m²; yoksa hücre sayılır.
 *  - İşaret tespit değildir (metin sabiti), analiz sayılarına girmez.
 */

/** Yeraltı noktası (x,y,z<0) — anomali değeri verilebilir. */
function p(x, y, z, magnetic = 10) {
  return { x, y, z, magnetic };
}

/** Tek dilimde iki nokta: zMax = -2, zMin = -10, x sabit. */
function twoPoints() {
  return [{ x: -10, y: -5, z: -2, magnetic: 4 }, { x: -10, y: -5, z: -10, magnetic: 8 }];
}

describe("buildVoidSlice — plan ızgarası", () => {
  it("veri yoksa null döner (uydurma ızgara üretilmez)", () => {
    expect(buildVoidSlice([], { slice: 1, sliceCount: 4 })).toBeNull();
    expect(buildVoidSlice(null, { slice: 1, sliceCount: 4 })).toBeNull();
  });

  it("nokta olmayan hücre DELİKTİR — 0 yazılmaz", () => {
    const model = buildVoidSlice(twoPoints(), { slice: 0, sliceCount: 4, gridSize: 8 });
    expect(model.filledCells).toBeGreaterThan(0);
    let zeros = 0;
    for (let i = 0; i < model.values.length; i += 1) {
      if (!Number.isFinite(model.values[i])) continue; // delik
      // Ölçülen noktalar 4/8 anomali taşıyor; 0 yalnız "delik doldurulmuş" demek olurdu.
      if (model.values[i] === 0) zeros += 1;
    }
    expect(zeros).toBe(0);
    expect(model.filledCells).toBeLessThan(model.cellCount);
  });

  it("dikey eksende büyük z ÜSTTEDİR (gy=0 → zMax)", () => {
    const model = buildVoidSlice(twoPoints(), { slice: 0, sliceCount: 4, gridSize: 8 });
    const top = model.values[0]; // zMax noktası
    const bottom = model.values[(8 - 1) * 8]; // zMin noktası
    expect(top).toBe(4);
    expect(bottom).toBe(8);
  });

  it("aynı hücredeki noktalar ortalanır, doluluk oranı hücre sayısından gelir", () => {
    const points = [
      p(-10, -5, -10, 2),
      p(-10, -5, -10, 6), // aynı hücre
      p(-2, -5, -2, 9),
    ];
    const model = buildVoidSlice(points, { slice: 0, sliceCount: 4, gridSize: 8 });
    expect(model.pointCount).toBe(3);
    expect(model.filledCells).toBe(2);
    const values = [...model.values].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    expect(values).toEqual([4, 9]);
    expect(model.coverage).toBeCloseTo(2 / 64, 6);
  });

  it("dilim bandı yalnız o dilimin noktalarını alır (üst üste binmez)", () => {
    const points = [];
    for (let i = 0; i < 16; i += 1) points.push(p(-10 - i, -1 - i, -10, 1 + i));
    const bands = [];
    for (let s = 1; s <= 4; s += 1) {
      const m = buildVoidSlice(points, { slice: s, sliceCount: 4, gridSize: 8 });
      expect(m).not.toBeNull();
      bands.push([m.yMin, m.yMax]);
    }
    for (let i = 1; i < bands.length; i += 1) {
      expect(bands[i][1]).toBeLessThanOrEqual(bands[i - 1][1]);
      expect(bands[i][0]).toBeLessThan(bands[i - 1][0]);
    }
  });

  it("boş dilim null döner (noktası olmayan bant)", () => {
    const points = [p(-10, -1, -10), p(-10, -2, -10)];
    // 1. dilim yüzeye en yakın (y = -1); 2. dilim bandında nokta kalmaz.
    expect(buildVoidSlice(points, { slice: 1, sliceCount: 4, gridSize: 8 })).not.toBeNull();
    expect(buildVoidSlice(points, { slice: 2, sliceCount: 4, gridSize: 8 })).toBeNull();
  });

  it("birim kanıtı yoksa cellAreaM2 null; metre varsa hücre alanı ölçülür", () => {
    const points = [p(-10, -1, -10), p(-2, -2, -2)];
    const noUnit = buildVoidSlice(points, { slice: 0, sliceCount: 4, gridSize: 8 });
    expect(noUnit.cellAreaM2).toBeNull();
    const metres = buildVoidSlice(points, { slice: 0, sliceCount: 4, gridSize: 8, unitScaleM: 1 });
    expect(metres.cellAreaM2).toBeCloseTo((8 / 8) * (8 / 8), 6); // span 8 birim / 8 hücre
  });

  it("ızgara boyutu sınırlanır (8..96) ve varsayılan sabittir", () => {
    const points = [p(-10, -1, -10), p(-2, -2, -2)];
    expect(buildVoidSlice(points, { slice: 0, gridSize: 2 }).gridSize).toBe(8);
    expect(buildVoidSlice(points, { slice: 0, gridSize: 1000 }).gridSize).toBe(96);
    expect(buildVoidSlice(points, { slice: 0 }).gridSize).toBe(VOID_GRID_SIZE);
  });
});

describe("cellIndexAtFraction / brushCells / lineCells", () => {
  const model = buildVoidSlice([p(-10, -1, -10), p(-2, -2, -2)], { slice: 0, gridSize: 8 });

  it("tuval oranını hücreye çevirir, dışını null yapar", () => {
    expect(cellIndexAtFraction(model, 0, 0)).toBe(0);
    expect(cellIndexAtFraction(model, 0.99, 0.99)).toBe(63);
    expect(cellIndexAtFraction(model, -0.01, 0.5)).toBeNull();
    expect(cellIndexAtFraction(model, 0.5, 1.2)).toBeNull();
    expect(cellIndexAtFraction(null, 0.5, 0.5)).toBeNull();
  });

  it("fırça daire biçiminde: r=1 → 5 hücre, kenarda kırpılır", () => {
    expect(brushCells(model, 9, 1).length).toBe(5);
    expect(brushCells(model, 0, 1).length).toBe(3); // köşe: yalnız içerideki hücreler
    expect(brushCells(model, 27, 2).length).toBe(13); // ızgara ortası: tam daire
    expect(brushCells(model, 9, 2).length).toBe(11); // kenarda iki hücre taşar
  });

  it("sürükleme çizgisi boşluk bırakmaz (her satırda hücre var)", () => {
    const cells = lineCells(model, 0, 7 * 8, 1);
    expect(cells).toContain(0);
    expect(cells).toContain(7 * 8);
    for (let row = 0; row < 8; row += 1) {
      const has = cells.some((idx) => Math.floor(idx / 8) === row);
      expect(has).toBe(true);
    }
  });
});

describe("createVoidStroke — işaret (operatör notu)", () => {
  const points = [p(-10, -1, -10), p(-2, -2, -2)];
  const model = buildVoidSlice(points, { slice: 0, sliceCount: 4, gridSize: 8 });

  it("hücreleri tekrarsız saklar, geçersiz indeksi atar", () => {
    const stroke = createVoidStroke(model, [0, 0, 1, -5, 64, 999], { id: "s1" });
    expect(stroke.cells).toEqual([0, 1]);
    expect(stroke.cellCount).toBe(2);
    expect(stroke.widthCells).toBe(2);
    expect(stroke.heightCells).toBe(1);
    expect(stroke.id).toBe("s1");
    expect(stroke.mark).toBe(VOID_MARK_NOTE);
  });

  it("boş hücre listesi işaret üretmez", () => {
    expect(createVoidStroke(model, [], {})).toBeNull();
    expect(createVoidStroke(model, [999], {})).toBeNull();
  });

  it("birim yokken alan m² DEĞİL hücre olarak okunur", () => {
    const stroke = createVoidStroke(model, [0, 1], { id: "s2" });
    expect(stroke.areaM2).toBeNull();
    expect(strokeAreaText(stroke)).toBe("2 hücre · birim yok");
  });

  it("metre kanıtı varsa alan ölçülen ayak izinden hesaplanır", () => {
    const metred = buildVoidSlice(points, { slice: 0, gridSize: 8, unitScaleM: 1 });
    // span 8 birim → hücre 1 m × 1 m; 2×1 hücre = 2 m²
    const stroke = createVoidStroke(metred, [0, 1], { id: "s3" });
    expect(stroke.areaM2).toBeCloseTo(2, 6);
    expect(strokeAreaText(stroke)).toBe("2.00 m²");
  });

  it("plan sınırları ölçülen hücrelerden gelir (üst satır = zMax)", () => {
    const stroke = createVoidStroke(model, [0], { id: "s4" });
    // Tek hücre: xMin..xMin+cellW, zMax-cellH..zMax
    expect(stroke.xMin).toBeCloseTo(model.xMin, 6);
    expect(stroke.xMax).toBeCloseTo(model.xMin + model.cellW, 6);
    expect(stroke.zMax).toBeCloseTo(model.zMax, 6);
    expect(stroke.zMin).toBeCloseTo(model.zMax - model.cellH, 6);
  });
});

describe("özet ve oturum doğrulaması", () => {
  const points = [p(-10, -1, -10), p(-2, -2, -2)];
  const model = buildVoidSlice(points, { slice: 0, sliceCount: 4, gridSize: 8 });
  const stroke = createVoidStroke(model, [0, 1, 2], { id: "a" });
  const other = createVoidStroke({ ...model, slice: 3 }, [5], { id: "b" });

  it("dilim özeti ölçülen sayıları yazar, işaret sayısını ayırır", () => {
    const line = voidSliceSummary(model, [stroke, other]);
    expect(line).toContain("Tüm hacim (4 dilim)");
    expect(line).toContain("2 nokta");
    expect(line).toContain("1 işaret");
    expect(line).toContain("başka dilimde 1 işaret");
  });

  it("başlık satırı yalnız dilim + ölçülen derinlik bandı", () => {
    const title = voidSliceSummary(model, [stroke], { title: true });
    expect(title.startsWith("Tüm hacim (4 dilim) · Y ")).toBe(true);
    expect(title).not.toContain("nokta");
  });

  it("model yoksa uydurma sayı yazılmaz", () => {
    expect(voidSliceSummary(null, [stroke])).toBe("Bu dilimde ölçüm yok");
  });

  it("strokesForSlice yalnız o dilimi seçer, alan toplamı karışık birimde hücreye düşer", () => {
    expect(strokesForSlice([stroke, other], 0).map((s) => s.id)).toEqual(["a"]);
    expect(voidMarksAreaText([stroke], 0)).toBe("3 hücre işaretli · birim yok");
    const metred = buildVoidSlice(points, { slice: 0, gridSize: 8, unitScaleM: 1 });
    const mStroke = createVoidStroke(metred, [0, 1], { id: "c" });
    expect(voidMarksAreaText([mStroke], 0)).toBe("2.00 m² işaretli");
  });

  it("oturumdan gelen bozuk kayıtlar düşer, alan yokluğu 0 m² sayılmaz", () => {
    const restored = sanitizeVoidStrokes([
      null,
      { gridSize: 8, cells: [1, 2], slice: 2, areaM2: null },
      { gridSize: 8, cells: [] },
      { gridSize: 8, cells: [999] },
      { gridSize: 2, cells: [1] }, // ızgara sınırı dışı
      { gridSize: 8, cells: [3, 3] },
    ]);
    expect(restored.length).toBe(2);
    expect(restored[0].cells).toEqual([1, 2]);
    expect(restored[0].slice).toBe(2);
    expect(restored[0].areaM2).toBeNull();
    expect(restored[1].cells).toEqual([3]);
    expect(restored[1].cellCount).toBe(1);
    expect(restored[1].mark).toBe(VOID_MARK_NOTE);
  });

  it("sanitize liste olmayan girdiye boş liste döner", () => {
    expect(sanitizeVoidStrokes(null)).toEqual([]);
    expect(sanitizeVoidStrokes("x")).toEqual([]);
  });
});
