import { describe, it, expect } from "vitest";
import {
  DATA_GRID_DEFAULT_RES,
  DATA_GRID_MAX_RES,
  DATA_GRID_MIN_RES,
  buildDataGrid,
  dataGridNoteText,
  dataPointBounds,
  mergeImageIntoDataGrid,
  estimateSpacingM,
  normaliseDataPoints,
  suggestDataGridRes,
} from "../dataGrid.js";

/**
 * dataGrid.test.js — veri-yerlisi ızgaranın SÖZLEŞMESİ.
 *
 * Hibritin 2D haritası ve 3B yüzeyi hücre kimliğiyle (gx/gy) çizilir; bu modül
 * aynı hücreleri ölçüm noktalarından üretir. Testler şunları kilitler:
 *  - hücreler METRAJ ÇERÇEVESİ üzerinde indekslenir (veri gerilmez, ortalanır),
 *  - hücre başına birden çok nokta ORTALANIR, destek = ölçüm sayısı,
 *  - ölçüm olmayan hücre ÜRETİLMEZ (delik kalır — enterpolasyon yok),
 *  - çerçeve dışı nokta sayılır ve metinde yazılır,
 *  - ızgara çözünürlüğü ölçüm sıklığından türer (sabit 64 değil).
 */

/** Düzenli saha ızgarası: [from..to] aralığında `step` aralıklı noktalar. */
function gridPoints({ from = 0, to = 9, step = 1, value = (x, y) => 10 + x + y } = {}) {
  const points = [];
  for (let y = from; y <= to + 1e-9; y += step) {
    for (let x = from; x <= to + 1e-9; x += step) {
      points.push({ x, y, magnetic: value(x, y) });
    }
  }
  return points;
}

describe("dataGrid — origin (metre → hücre yerleştirmesi)", () => {
  it("origin verinin çerçeveye ORTALANDIĞI köşeyi verir (gerilmez)", () => {
    const grid = buildDataGrid({
      points: gridPoints({ from: 2, to: 11 }),
      frame: { widthM: 30, lengthM: 30 },
      gridRes: 30,
    });
    const { xMin, xMax, yMin, yMax } = grid.stats.bounds;
    // 1 m = 1 m: origin = sınır merkezi − pencere/2.
    expect(grid.stats.origin.x).toBeCloseTo((xMin + xMax) / 2 - 15, 6);
    expect(grid.stats.origin.y).toBeCloseTo((yMin + yMax) / 2 - 15, 6);
  });

  it("nokta yoksa origin YOK (uydurma köşe yazılmaz)", () => {
    const grid = buildDataGrid({ points: [], frame: { widthM: 10, lengthM: 10 } });
    expect(grid.stats.origin).toBeNull();
  });
});

describe("dataGrid — nokta doğrulama ve sınırlar", () => {
  it("geçersiz nokta atılır; magnetic/nT aynı alanı okur", () => {
    const points = normaliseDataPoints([
      { x: 1, y: 2, magnetic: 5 },
      { x: "3", y: "4", nT: "7" },
      { x: 1, y: 2 }, // manyetik yok
      { x: Number.NaN, y: 2, magnetic: 5 },
      null,
    ]);
    expect(points).toEqual([
      { x: 1, y: 2, magnetic: 5 },
      { x: 3, y: 4, magnetic: 7 },
    ]);
  });

  it("sınır noktadan ölçülür; nokta yoksa null", () => {
    expect(dataPointBounds([{ x: -2, y: 3 }, { x: 4, y: -1 }]))
      .toEqual({ xMin: -2, xMax: 4, yMin: -1, yMax: 3 });
    expect(dataPointBounds([])).toBeNull();
  });

  it("ölçüm sıklığı iki eksenin ardışık aralık medyanından okunur", () => {
    expect(estimateSpacingM(gridPoints({ from: 0, to: 5, step: 1 }))).toBeCloseTo(1);
    expect(estimateSpacingM(gridPoints({ from: 0, to: 5, step: 0.5 }))).toBeCloseTo(0.5);
    // Tek nokta / tek eksen okunamaz → sıklık iddia edilmez.
    expect(estimateSpacingM([{ x: 2, y: 2, magnetic: 1 }])).toBeNull();
  });

  it("ızgara çözünürlüğü sıklıktan türer ve güvenli aralığa kırpılır", () => {
    // 10 m çerçeve / 1 m sıklık = 10 → alt sınır.
    expect(suggestDataGridRes({ points: gridPoints({ from: 0, to: 9 }), frame: { widthM: 10, lengthM: 10 } }))
      .toBe(DATA_GRID_MIN_RES);
    // 100 m çerçeve / 0.5 m sıklık = 200 → üst sınır.
    expect(suggestDataGridRes({ points: gridPoints({ from: 0, to: 10, step: 0.5 }), frame: { widthM: 100, lengthM: 100 } }))
      .toBe(DATA_GRID_MAX_RES);
    // Sıklık okunamazsa varsayılan (uydurma sıklık yok).
    expect(suggestDataGridRes({ points: [], frame: { widthM: 10, lengthM: 10 } }))
      .toBe(DATA_GRID_DEFAULT_RES);
  });
});

describe("dataGrid — hücre üretimi", () => {
  it("her hücre çerçeve üzerinde indekslenir; merkez (gx+0.5)/res", () => {
    const { cells, gridRes, stats } = buildDataGrid({
      points: gridPoints({ from: 0, to: 9 }),
      frame: { widthM: 10, lengthM: 10 },
    });
    expect(gridRes).toBe(DATA_GRID_MIN_RES);
    expect(cells).toHaveLength(100); // 10 × 10 ölçüm
    expect(stats.filled).toBe(100);
    expect(stats.points).toBe(100);
    expect(stats.used).toBe(100);
    expect(stats.outside).toBe(0);
    for (const cell of cells) {
      expect(cell.x).toBeCloseTo((cell.gx + 0.5) / gridRes);
      expect(cell.y).toBeCloseTo((cell.gy + 0.5) / gridRes);
      // Hücre kimliği görüntü grid'iyle AYNI (densifyGrid indeksi).
      expect(cell.gx).toBeGreaterThanOrEqual(0);
      expect(cell.gx).toBeLessThan(gridRes);
      expect(cell.pointCount).toBe(1);
      expect(cell.sources).toEqual(["data"]);
      expect(cell.source).toBe("data");
    }
  });

  it("aynı hücreye düşen noktalar ORTALANIR; destek ölçüm sayısıdır", () => {
    const { cells, gridRes } = buildDataGrid({
      points: [
        { x: 5, y: 5, magnetic: 10 },
        { x: 5.05, y: 5.05, magnetic: 30 }, // aynı hücre (hücre ≈ 0.83 m)
        { x: 1, y: 1, magnetic: 70 },
      ],
      frame: { widthM: 10, lengthM: 10 },
      gridRes: 12,
    });
    // İki nokta AYNI hücreye düştüğü için tek hücrede pointCount 2 olmalı.
    const center = cells.find((c) => c.pointCount === 2);
    expect(center).toBeTruthy();
    expect(gridRes).toBe(12);
    expect(center.magnetic).toBeCloseTo(20);
    expect(center.pointCount).toBe(2);
    expect(center.nT).toBeCloseTo(20);
  });

  it("ölçüm olmayan hücre ÜRETİLMEZ (delik) — enterpolasyon yok", () => {
    // 10 m çerçevede yalnız sol üst 3 × 3 m ölçülmüş.
    const points = gridPoints({ from: 2, to: 5, step: 1 });
    const { cells, gridRes, stats } = buildDataGrid({ points, frame: { widthM: 10, lengthM: 10 } });
    expect(cells).toHaveLength(16); // 4 × 4 ölçüm
    expect(stats.filled).toBe(16);
    expect(stats.total).toBe(gridRes * gridRes);
    expect(stats.fillRatio).toBeCloseTo(16 / (gridRes * gridRes));
    expect(stats.fillRatio).toBeLessThan(0.2);
    for (const cell of cells) {
      expect(Number.isFinite(cell.magnetic)).toBe(true);
    }
  });

  it("veri çerçeveye ORTALANIR (gerilmez)", () => {
    // 10 m çerçevede 2 m'lik veri: hücreler ortadaki %20'lik bantta kalır.
    const { cells, gridRes } = buildDataGrid({
      points: gridPoints({ from: 4, to: 6, step: 1 }),
      frame: { widthM: 10, lengthM: 10 },
    });
    const xs = cells.map((c) => c.gx);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(Math.floor(gridRes * 0.3));
    expect(Math.max(...xs)).toBeLessThanOrEqual(Math.ceil(gridRes * 0.7));
  });

  it("çerçeve dışına düşen nokta SAYILIR ve atlanır", () => {
    // 4 m çerçeve, 0..9 m veri: kenarlar dışarıda kalır.
    const { cells, stats } = buildDataGrid({
      points: gridPoints({ from: 0, to: 9 }),
      frame: { widthM: 4, lengthM: 4 },
    });
    expect(stats.outside).toBeGreaterThan(0);
    expect(stats.used + stats.outside).toBe(stats.points);
    expect(cells.length).toBe(stats.filled);
    expect(stats.used).toBeGreaterThan(0);
  });

  it("açık ızgara çözünürlüğü verilirse o kullanılır", () => {
    const { gridRes, cells } = buildDataGrid({
      points: gridPoints({ from: 0, to: 9 }),
      frame: { widthM: 10, lengthM: 10 },
      gridRes: 24,
    });
    expect(gridRes).toBe(24);
    expect(cells.length).toBe(100);
  });
});

describe("dataGrid — görüntü hücrelerini veri çerçevesine birleştir", () => {
  /** 10 m çerçeve, 0..9 m ölçüm (12 hücre) — hücre ≈ 0.83 m. */
  function baseGrid() {
    return buildDataGrid({
      points: gridPoints({ from: 0, to: 9 }),
      frame: { widthM: 10, lengthM: 10 },
      gridRes: 12,
    });
  }

  it("aynı hücredeki iki kaynak AĞIRLIKLI ortalamayla birleşir; hücre kimliği korunur", () => {
    const base = baseGrid();
    const target = base.cells.find((c) => c.pointCount === 1);
    // Veri hücresinin MERKEZİNE düşen görüntü hücresi.
    const { stats, cells } = mergeImageIntoDataGrid({
      dataGrid: base,
      // Veri ızgarasının origin'i: sınır merkezi (4.5) − çerçeve/2 (5) = −0.5 m.
      imagePoints: [{ x: target.x * 10 - 0.5, y: target.y * 10 - 0.5, magnetic: 100, support: 4 }],
      dataWeight: 0.7,
      imageWeight: 0.3,
    });
    const merged = cells.find((c) => c.gx === target.gx && c.gy === target.gy);
    expect(merged).toBeTruthy();
    expect(merged.magnetic).toBeCloseTo(target.magnetic * 0.7 + 100 * 0.3);
    expect(merged.sources).toEqual(["data", "image"]);
    // Destek ÖLÇÜM sayısıdır (görüntü örneği ayrı alanda), iki kez sayılmaz.
    expect(merged.pointCount).toBe(target.pointCount);
    expect(merged.imageSamples).toBe(4);
    expect(stats.bothCells).toBe(1);
    expect(stats.imageCells).toBe(1);
    expect(stats.dataOnlyCells).toBe(base.cells.length - 1);
    expect(stats.filledCells).toBe(base.cells.length);
  });

  it("yalnız görüntü hücresi EKLENİR (delik kapanır); yalnız veri hücresi korunur", () => {
    const base = baseGrid();
    const used = new Set(base.cells.map((c) => `${c.gx},${c.gy}`));
    // 10 nokta / 12 sütunda gx=2 DELİK (0,1,3,4…11 dolu) — oraya görüntü hücresi.
    expect(used.has("2,0")).toBe(false);
    const { cells, stats } = mergeImageIntoDataGrid({
      dataGrid: base,
      imagePoints: [
        { x: -0.5 + (2.5 / 12) * 10, y: -0.5 + (0.5 / 12) * 10, magnetic: 40, support: 2 },
      ],
    });
    const added = cells.find((c) => c.gx === 2 && c.gy === 0);
    expect(added).toBeTruthy();
    expect(added.sources).toEqual(["image"]);
    expect(added.pixelCount).toBe(2);
    expect(added.magnetic).toBe(40);
    expect(stats.imageOnlyCells).toBe(1);
    expect(stats.filledCells).toBe(base.cells.length + 1);
    // Veri hücrelerinin değerleri DEĞİŞMEZ.
    for (const cell of base.cells) {
      const kept = cells.find((c) => c.gx === cell.gx && c.gy === cell.gy);
      expect(kept.magnetic).toBe(cell.magnetic);
      expect(kept.sources).toEqual(["data"]);
    }
  });

  it("çerçeve dışına düşen görüntü hücresi sayılır, hücre üretmez", () => {
    const base = baseGrid();
    const { cells, stats } = mergeImageIntoDataGrid({
      dataGrid: base,
      imagePoints: [{ x: 100, y: 100, magnetic: 5, support: 1 }],
    });
    expect(stats.outside).toBe(1);
    expect(stats.imageCells).toBe(0);
    expect(cells.length).toBe(base.cells.length);
  });

  it("görüntü yoksa veri ızgarası AYNEN döner (uydurma birleşim yok)", () => {
    const base = baseGrid();
    expect(mergeImageIntoDataGrid({ dataGrid: base, imagePoints: [] })).toEqual({
      cells: base.cells,
      stats: {
        filledCells: base.cells.length,
        dataOnlyCells: base.cells.length,
        bothCells: 0,
        imageOnlyCells: 0,
        imageCells: 0,
        outside: 0,
        gridRes: base.gridRes,
      },
    });
  });
});

describe("dataGrid — operatör metni", () => {
  it("nokta → hücre, hücre boyu ve çerçeve dışı yazılır", () => {
    const { stats } = buildDataGrid({
      points: gridPoints({ from: 0, to: 9 }),
      frame: { widthM: 4, lengthM: 4 },
    });
    const text = dataGridNoteText(stats);
    expect(text).toContain(`${stats.points} nokta → ${stats.filled} dolu hücre`);
    expect(text).toContain("hücre");
    expect(text).toContain("çerçeve dışında");
  });

  it("ölçüm yoksa sayı uydurulmaz", () => {
    expect(dataGridNoteText({ points: 0 })).toBe("veri yok — 2D harita üretilemez");
    expect(dataGridNoteText(null)).toBe("veri yok — 2D harita üretilemez");
  });

  it("tek hücre yüzey için yetersiz olduğunu söyler", () => {
    expect(dataGridNoteText({ points: 1, filled: 1, fillRatio: 0.01, cellWidthM: 1, cellLengthM: 1 }))
      .toContain("tek hücre");
  });
});
