import { describe, it, expect } from "vitest";
import { computeContourSegments, jetColor, valueToPaletteColor, layoutLabelBoxes } from "./csvHeatmap.js";

describe("valueToPaletteColor", () => {
  it("device paleti doğrusal gökkuşağı: min mavi, max kırmızı", () => {
    expect(valueToPaletteColor(0, 0, 100, "device")).toEqual([0, 0, 128]);
    expect(valueToPaletteColor(100, 0, 100, "device")).toEqual([255, 0, 0]);
  });

  it("votex paleti orta değeri yeşil yapar (simetrik)", () => {
    const c = valueToPaletteColor(50, 0, 100, "votex");
    expect(c[1]).toBeGreaterThan(c[0]);
    expect(c[1]).toBeGreaterThan(c[2]);
  });

  it("jetColor 0..1 aralığına kırpılır", () => {
    expect(jetColor(-1)).toEqual(jetColor(0));
    expect(jetColor(2)).toEqual(jetColor(1));
  });
});

describe("layoutLabelBoxes", () => {
  it("etiket gövdenin ÜSTÜNE yerleşir", () => {
    const [box] = layoutLabelBoxes([{ x: 100, y: 100, w: 40, h: 26 }], 300, 200);
    expect(box.y + box.h).toBeLessThanOrEqual(100);
    expect(box.side).toBe("above");
    expect(box.x).toBeCloseTo(80, 5);
  });

  it("çakışan iki etiket üst üste binmez", () => {
    const boxes = layoutLabelBoxes([
      { x: 100, y: 100, w: 40, h: 26 },
      { x: 102, y: 102, w: 40, h: 26 },
    ], 300, 240);
    const [a, b] = boxes;
    const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    expect(overlapX <= 0 || overlapY <= 0).toBe(true);
  });

  it("tuval kenarındaki etiket içeri kırpılır", () => {
    const [box] = layoutLabelBoxes([{ x: 2, y: 120, w: 80, h: 26 }], 200, 160);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(200);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.h).toBeLessThanOrEqual(160);
  });

  it("üstte yer yokken etiket gövdenin ALTINA iner", () => {
    const [box] = layoutLabelBoxes([{ x: 60, y: 8, w: 40, h: 26 }], 200, 160);
    expect(box.side).toBe("below");
    expect(box.y).toBeGreaterThanOrEqual(8);
  });

  it("dolu haritada bile etiket tuval dışına taşmaz", () => {
    const anchors = [];
    for (let i = 0; i < 20; i++) anchors.push({ x: 100, y: 100, w: 60, h: 26 });
    const boxes = layoutLabelBoxes(anchors, 220, 180);
    expect(boxes).toHaveLength(20);
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(220);
      expect(b.y + b.h).toBeLessThanOrEqual(180);
    }
  });
});

describe("computeContourSegments", () => {
  it("tek hücrelik bölge dört kenarla çevrelenir", () => {
    const mask = new Uint8Array(9); // 3×3
    mask[4] = 1; // merkez
    expect(computeContourSegments(mask, 3, 3)).toHaveLength(4);
  });

  it("komşu hücrelerin paylaştığı kenar kontura girmez", () => {
    const mask = new Uint8Array(9);
    mask[4] = 1;
    mask[5] = 1; // merkez + sağ
    // 8 dış kenar: iki hücrenin toplam 8 kenarından paylaşılan 2'si düşer.
    expect(computeContourSegments(mask, 3, 3)).toHaveLength(6);
  });

  it("ızgara kenarındaki bölge dış sınırdan da çevrelenir", () => {
    const mask = new Uint8Array(9).fill(1); // tam dolu 3×3
    // Çevre kenarları: üst 3 + alt 3 + sol 3 + sağ 3 = 12
    expect(computeContourSegments(mask, 3, 3)).toHaveLength(12);
  });

  it("boş maske kontur üretmez", () => {
    expect(computeContourSegments(new Uint8Array(9), 3, 3)).toHaveLength(0);
  });
});

describe("layoutLabelBoxes — çizilebilirlik kapısı (dar ufuk)", () => {
  it("boş haritada ilk etiket temiz yerleşir (çizilebilir)", () => {
    const [box] = layoutLabelBoxes([{ x: 100, y: 100, w: 30, h: 16 }], 300, 200);
    expect(box.clean).toBe(true);
  });

  it("aynı noktaya 5 etiket: yakın ufukta yer bitince fazlası çizilmez", () => {
    const anchors = Array.from({ length: 5 }, () => ({ x: 100, y: 100, w: 30, h: 16 }));
    const boxes = layoutLabelBoxes(anchors, 300, 200);
    const drawn = boxes.filter((b) => b.clean);
    // 4 yakın yuva dolar, beşinci üst üste yazılmaz
    expect(drawn.length).toBe(4);
    expect(boxes[4].clean).toBe(false);
  });

  it("yer açıldığında iki ayrı etiket de temiz çıkar", () => {
    const boxes = layoutLabelBoxes(
      [{ x: 60, y: 100, w: 30, h: 16 }, { x: 220, y: 100, w: 30, h: 16 }],
      300, 200,
    );
    expect(boxes.every((b) => b.clean)).toBe(true);
  });

  it("tuval çok dar: temiz yer yoksa etiket çizilebilir sayılmaz", () => {
    const [box] = layoutLabelBoxes([{ x: 30, y: 20, w: 20, h: 16 }], 60, 40);
    expect(box.clean).toBe(false);
  });
});
