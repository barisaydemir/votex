import { describe, expect, it } from "vitest";
import {
  applyDisplayStepNumbering,
  applyLegacyNumberingToNormalized,
  buildLegacyGridTemplate,
  findLegacyGridCell,
} from "./legacyGridTemplate.js";

describe("legacyGridTemplate", () => {
  it("6×3 değerini 6 satır ve 3 sütun olarak 18 hücreye çevirir", () => {
    const template = buildLegacyGridTemplate({ rows: 6, cols: 3, widthM: 6, depthM: 12 });
    expect(template.rows).toBe(6);
    expect(template.cols).toBe(3);
    expect(template.cells).toHaveLength(18);
    expect(template.cellWidthM).toBe(2);
    expect(template.cellHeightM).toBe(2);
    expect(template.cells.every((cell) => cell.widthM === cell.heightM)).toBe(true);
  });

  it("dikdörtgen haritada hücreler kenara kadar uzanır (yan boşluk yok)", () => {
    // 9×3 matris, 3×6 m saha — eski kare zorlaması 2 m genişlik bırakırdı
    const template = buildLegacyGridTemplate({ rows: 9, cols: 3, widthM: 3, depthM: 6 });
    expect(template.cellWidthM).toBe(1);
    expect(template.cellHeightM).toBeCloseTo(6 / 9, 8);
    expect(template.cells).toHaveLength(27);
    const maxX = Math.max(...template.cells.map((cell) => cell.maxXM));
    const maxY = Math.max(...template.cells.map((cell) => cell.maxYM));
    expect(maxX).toBeCloseTo(3, 8);
    expect(maxY).toBeCloseTo(6, 8);
    expect(template.cells.every((cell) => cell.widthM === template.cellWidthM)).toBe(true);
    expect(template.cells.every((cell) => cell.heightM === template.cellHeightM)).toBe(true);
  });

  it("sütun içinde 1 alttan başlar, yukarı çıkar; hat bitince yan hattan geri döner", () => {
    const steps = Array.from({ length: 6 }, (_, index) => ({ index: index + 1 }));
    const template = buildLegacyGridTemplate({ rows: 2, cols: 3, widthM: 3, depthM: 2, scanSteps: steps });
    const byPosition = (row, col) => template.cells.find((cell) => cell.row === row && cell.col === col);
    expect(byPosition(1, 0).stepIndex).toBe(1);
    expect(byPosition(0, 0).stepIndex).toBe(2);
    // İkinci hat ters yönde: 2 ile 3 komşu, 4 ile 5 komşu
    expect(byPosition(0, 1).stepIndex).toBe(3);
    expect(byPosition(1, 1).stepIndex).toBe(4);
    expect(byPosition(1, 2).stepIndex).toBe(5);
    expect(byPosition(0, 2).stepIndex).toBe(6);
    expect(byPosition(0, 0).direction).toBe("forward");
    expect(byPosition(0, 1).direction).toBe("return");
  });

  it("5×3 saha operatör dizilişini verir: 1 sol-altta, 5 sol-üstte, 15 sağ-üstte", () => {
    const template = buildLegacyGridTemplate({ rows: 5, cols: 3, widthM: 3, depthM: 5 });
    const byPosition = (row, col) => template.cells.find((cell) => cell.row === row && cell.col === col);
    // Sol hat: 1..5 aşağıdan yukarı; 5 bittiği yerde 6 hemen yandaki hattın tepesinde
    expect(byPosition(4, 0).stepIndex).toBe(1);
    expect(byPosition(0, 0).stepIndex).toBe(5);
    expect(byPosition(0, 1).stepIndex).toBe(6);
    // Orta hat aşağı döner: 10 bittiği yerde 11 hemen yandaki hattın dibinde
    expect(byPosition(4, 1).stepIndex).toBe(10);
    expect(byPosition(4, 2).stepIndex).toBe(11);
    expect(byPosition(0, 2).stepIndex).toBe(15);
  });

  it("ardışık adımlar her zaman fiziksel olarak komşu hücrelerdir (tek/çift sütun)", () => {
    for (const cols of [3, 4]) {
      const template = buildLegacyGridTemplate({ rows: 5, cols, widthM: cols, depthM: 5 });
      const byStep = new Map(template.cells.map((cell) => [cell.stepIndex, cell]));
      expect(byStep.size).toBe(5 * cols);
      for (let step = 1; step < 5 * cols; step += 1) {
        const a = byStep.get(step);
        const b = byStep.get(step + 1);
        const distance = Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
        expect(`${cols}: ${step}→${step + 1} komşu mu: ${distance === 1}`).toBe(
          `${cols}: ${step}→${step + 1} komşu mu: true`,
        );
      }
    }
  });

  it("başlangıç sabittir: 1 sol sütunun alt ucundadır", () => {
    const template = buildLegacyGridTemplate({ rows: 2, cols: 2, widthM: 2, depthM: 2 });
    const byPosition = (row, col) => template.cells.find((cell) => cell.row === row && cell.col === col);
    expect(byPosition(1, 0).stepIndex).toBe(1);
    expect(byPosition(0, 0).stepIndex).toBe(2);
    expect(byPosition(0, 1).stepIndex).toBe(3);
    expect(byPosition(1, 1).stepIndex).toBe(4);
  });

  it("aynı fiziksel nokta her çağrıda aynı numarayı alır (ikinci kural yok)", () => {
    const steps = [
      { index: 1, xCenterM: 0.5, yCenterM: 1.5 },
      { index: 2, xCenterM: 0.5, yCenterM: 0.5 },
      { index: 3, xCenterM: 1.5, yCenterM: 0.5 },
      { index: 4, xCenterM: 1.5, yCenterM: 1.5 },
      { index: 5, xCenterM: 2.5, yCenterM: 1.5 },
      { index: 6, xCenterM: 2.5, yCenterM: 0.5 },
    ];
    const first = applyDisplayStepNumbering(steps, { rows: 2, cols: 3, widthM: 3, depthM: 2 });
    const second = applyDisplayStepNumbering(steps, { rows: 2, cols: 3, widthM: 3, depthM: 2 });
    expect(first).toEqual(second);
    const at = (xM, yM, list) => list.find((step) => step.xCenterM === xM && step.yCenterM === yM);
    expect(at(0.5, 1.5, first).index).toBe(1);
    expect(at(0.5, 0.5, first).index).toBe(2);
    expect(at(1.5, 0.5, first).index).toBe(3);
    expect(at(1.5, 1.5, first).index).toBe(4);
    expect(at(2.5, 1.5, first).index).toBe(5);
    expect(at(2.5, 0.5, first).index).toBe(6);
  });
  it("5×3 serpantin sahada panel adım sırası yan yana adımlardan oluşur", () => {
    // Cihaz yürüyüşü: çift hatlar y↑, tek hatlar y↓ (0.4.62 sözleşmesi)
    const scanSteps = [];
    for (let col = 0; col < 3; col += 1) {
      const ys = col % 2 === 0 ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0];
      ys.forEach((y, i) => {
        scanSteps.push({
          index: col * 5 + i + 1,
          xCenterM: col + 0.5,
          yCenterM: y + 0.5,
          widthM: 1,
          lengthM: 1,
        });
      });
    }
    const normalized = applyLegacyNumberingToNormalized({
      matrixRows: 5,
      matrixCols: 3,
      gridWidthM: 3,
      gridDepthM: 5,
      scanSteps,
    });
    const ordered = normalized.scanSteps;
    expect(ordered.map((step) => step.index)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    for (let i = 1; i < ordered.length; i += 1) {
      const gap = Math.hypot(ordered[i].xCenterM - ordered[i - 1].xCenterM, ordered[i].yCenterM - ordered[i - 1].yCenterM);
      expect(`${i}→${i + 1} komşu mu: ${gap <= 1.001}`).toBe(`${i}→${i + 1} komşu mu: true`);
    }
  });

  it("hücrelerin metre sınırlarını üretir", () => {
    const template = buildLegacyGridTemplate({ rows: 3, cols: 2, widthM: 4, depthM: 6, originXM: 10, originYM: 20 });
    const cell = template.cells.find((item) => item.row === 1 && item.col === 1);
    expect(cell.minXM).toBe(12);
    expect(cell.maxXM).toBe(14);
    expect(cell.minYM).toBe(22);
    expect(cell.maxYM).toBe(24);
    expect(cell.centerXM).toBe(13);
    expect(cell.centerYM).toBe(23);
  });

  it("ölçülmemiş hücre (dikdörtgen olmayan tarama) BOŞ işaretlenir, numarası yazılmaz", () => {
    // 3 hat × 10 adım; son hat 9 adım (alt sıra ölçülmedi).
    const steps = [];
    for (let col = 0; col < 3; col += 1) {
      const ys = col % 2 === 0
        ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
        : [9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
      const used = col === 2 ? ys.slice(0, 9) : ys;
      used.forEach((y) => {
        steps.push({ index: steps.length + 1, xCenterM: col + 0.5, yCenterM: y + 0.5 });
      });
    }
    const template = buildLegacyGridTemplate({
      rows: 10,
      cols: 3,
      widthM: 3,
      depthM: 10,
      scanSteps: steps,
    });
    expect(template.cells).toHaveLength(30);
    expect(template.filledCells).toBe(29);
    expect(template.emptyCells).toBe(1);
    const holes = template.cells.filter((cell) => cell.hole);
    expect(holes).toHaveLength(1);
    expect(holes[0]).toMatchObject({ col: 2, stepIndex: 21 });
    // Adım numaraları boş hücrenin numarasını ATLAR: kalan hücreler kaymaz.
    const numbered = applyDisplayStepNumbering(steps, {
      rows: 10,
      cols: 3,
      widthM: 3,
      depthM: 10,
    });
    expect(numbered.map((step) => step.index).sort((a, b) => a - b))
      .toEqual([...Array.from({ length: 20 }, (_, i) => i + 1), ...Array.from({ length: 9 }, (_, i) => i + 22)]);
  });

  it("tespit koordinatını gerçek tarama hücresine bağlar", () => {
    const steps = [
      ...[0, 1, 2].map((y, index) => ({ index: index + 1, xCenterM: 0.5, yCenterM: y + 0.5 })),
      ...[2, 1, 0].map((y, index) => ({ index: index + 4, xCenterM: 1.5, yCenterM: y + 0.5 })),
    ];
    const template = buildLegacyGridTemplate({ rows: 3, cols: 2, widthM: 2, depthM: 3, scanSteps: steps });
    const cell = findLegacyGridCell(template, 1.5, 1.5);
    expect(cell.stepIndex).toBe(5);
    expect(cell.col).toBe(1);
    expect(cell.row).toBe(1);
  });
});
