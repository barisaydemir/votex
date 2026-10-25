import { describe, expect, it } from "vitest";
import { applyScanPassesToContent, buildLegacyScanFromMeasurements } from "../../viewer/legacyMeasurementImport.js";
import { deriveScanMatrix, passesFromSegments } from "../../viewer/legacyScanPasses.js";
import { normalizeLegacyResult } from "../../viewer/legacyNormalize.js";
import { buildLegacyPlanModel, hitTestLegacyPlan } from "../../viewer/legacy2dMap.js";
import { readMatrixInput } from "../legacyAnalysisController.js";

/**
 * OTOMATİK MATRİS AKIŞI (uçtan uca, DOM'suz).
 *
 * Ölçülen serpantin → `buildLegacyScanFromMeasurements` geçişleri çıkarır ve
 * matrisi türetir → panel aynı değerleri satır/sütun girdilerine yazar →
 * `readMatrixInput` matris ipucunu üretir → `normalizeLegacyResult` hücre
 * numaralandırmasını kurar → 2D harita hücreleri serpantin numaralı çizer.
 * Kural tek yerde (`deriveScanMatrix` + `legacyGridTemplate`); bu test
 * bağlantının sessizce kopmasını engeller.
 */

function serpentine({ passes = 3, perPass = 10, step = 0.5, gap = 1 } = {}) {
  const rows = [];
  for (let p = 0; p < passes; p += 1) {
    for (let i = 0; i < perPass; i += 1) {
      const row = p % 2 === 0 ? i : perPass - 1 - i;
      rows.push({ x: p * gap, y: row * step, magnetic: 100 + i });
    }
  }
  return { points: rows };
}

describe("ölçüm → matris → 2D hücre numaralandırma", () => {
  it("geçişlerden türetilen matris 2D haritayı elle giriş olmadan numaralar", () => {
    const converted = buildLegacyScanFromMeasurements(serpentine(), {
      unit: "m",
      fileName: "hat.csv",
    });
    expect(converted.matrix).toMatchObject({ rows: 10, cols: 3, cells: 30, reliable: true });

    // Panel bu değerleri girdilere yazar; analiz hattı aynı yoldan okur.
    const matrix = readMatrixInput(String(converted.matrix.rows), String(converted.matrix.cols));
    expect(matrix.hint).toEqual({ matrixRows: 10, matrixCols: 3 });
    expect(matrix.scanStepCount).toBe(30);

    const normalized = normalizeLegacyResult(
      {
        ok: true,
        meta: { xMeters: converted.xMeters, yMeters: converted.yMeters },
        scanSteps: [],
      },
      matrix.hint,
    );
    expect(normalized.matrixRows).toBe(10);
    expect(normalized.matrixCols).toBe(3);

    const plan = buildLegacyPlanModel(normalized);
    expect(plan.rows).toBe(10);
    expect(plan.cols).toBe(3);
    expect(plan.cells).toHaveLength(30);
    // Numara 1..30, tekrarsız; 1 sol sütunun ALT ucunda (sabit başlangıç).
    expect(plan.cells.map((cell) => cell.stepIndex).sort((a, b) => a - b))
      .toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    const first = plan.cells.find((cell) => cell.stepIndex === 1);
    expect(first.col).toBe(0);
    expect(first.row).toBe(9);
    // Hücre kenara kadar uzanır (matris ölçülen sahayı kaplar).
    expect(Math.max(...plan.cells.map((cell) => cell.maxXM))).toBeCloseTo(converted.xMeters, 6);
    expect(Math.max(...plan.cells.map((cell) => cell.maxYM))).toBeCloseTo(converted.yMeters, 6);
  });

  it("önizlemede düzeltilen aralıklar matrisi ve 2D numarayı birlikte değiştirir", () => {
    const converted = buildLegacyScanFromMeasurements(serpentine(), {
      unit: "m",
      fileName: "hat.csv",
    });
    // Operatör önizlemede her hattı ikiye böldü: 6 geçiş × 5 nokta.
    const editedSegments = [[0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30]];
    const editedPasses = passesFromSegments(converted.mappedPoints, editedSegments, { manual: true });
    expect(editedPasses.counts).toEqual([5, 5, 5, 5, 5, 5]);

    const patched = JSON.parse(applyScanPassesToContent(converted.content, editedPasses));
    expect(patched.segment_ranges).toEqual(editedSegments);

    const matrix = deriveScanMatrix(editedPasses);
    expect(matrix).toMatchObject({ rows: 5, cols: 6, cells: 30, reliable: true });
    const input = readMatrixInput(String(matrix.rows), String(matrix.cols));
    expect(input.scanStepCount).toBe(30);

    const normalized = normalizeLegacyResult(
      { ok: true, meta: { xMeters: converted.xMeters, yMeters: converted.yMeters }, scanSteps: [] },
      input.hint,
    );
    const plan = buildLegacyPlanModel(normalized);
    expect(plan.rows).toBe(5);
    expect(plan.cols).toBe(6);
    expect(plan.cells).toHaveLength(30);
    expect(plan.cells.map((cell) => cell.stepIndex).sort((a, b) => a - b))
      .toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    const first = plan.cells.find((cell) => cell.stepIndex === 1);
    expect(first.col).toBe(0);
    expect(first.row).toBe(4);
  });

  it("düzeltme dikdörtgen değilse matris EN UZUN geçişe kurulur, boş hücre sayılır", () => {
    const converted = buildLegacyScanFromMeasurements(serpentine(), { unit: "m" });
    const passes = passesFromSegments(converted.mappedPoints, [[0, 8], [8, 20], [20, 30]], { manual: true });
    expect(passes.counts).toEqual([8, 12, 10]);
    expect(deriveScanMatrix(passes)).toMatchObject({
      rows: 12,
      cols: 3,
      cells: 36,
      filledCells: 30,
      emptyCells: 6,
      reliable: true,
    });
    // Belgeye geçiş başına GERÇEK adım sayısı yazılır (motor eşit bölmez).
    const patched = JSON.parse(applyScanPassesToContent(converted.content, passes));
    expect(patched.segment_steps).toEqual([8, 12, 10]);
  });

  it("dikdörtgen olmayan taramada numaralandırma kurulur, eksik hücre boş kalır", () => {
    const rows = [];
    for (let p = 0; p < 3; p += 1) {
      const n = p === 2 ? 9 : 10;
      for (let i = 0; i < n; i += 1) {
        rows.push({ x: p, y: p % 2 === 0 ? i : n - 1 - i, magnetic: 100 + i });
      }
    }
    const converted = buildLegacyScanFromMeasurements({ points: rows }, { unit: "m" });
    expect(converted.passes.reliable).toBe(true);
    expect(converted.matrix).toMatchObject({ rows: 10, cols: 3, filledCells: 29, emptyCells: 1 });

    // Panel türetilen matrisi girdilere yazar; ipucu aynı değerden gelir.
    const matrix = readMatrixInput(String(converted.matrix.rows), String(converted.matrix.cols));
    expect(matrix.hint).toEqual({ matrixRows: 10, matrixCols: 3 });

    const normalized = normalizeLegacyResult(
      {
        ok: true,
        meta: { xMeters: converted.xMeters, yMeters: converted.yMeters },
        scanSteps: converted.mappedPoints.map((point, index) => ({
          index: index + 1,
          xCenterM: point.x,
          yCenterM: point.y,
        })),
      },
      matrix.hint,
    );
    const plan = buildLegacyPlanModel(normalized);
    expect(plan.rows).toBe(10);
    expect(plan.cols).toBe(3);
    expect(plan.cells).toHaveLength(30);

    // Eksik adımın hücresi kendi konumunda BOŞ kalır: kural hücre numarasıdır
    // (sabit başlangıç + serpantin), bu yüzden diğer numaralar KAYMAZ — boş
    // hücrenin numarası yoktur (21), ölçülen hücreler 22..30 yerinde durur.
    const holes = plan.cells.filter((cell) => cell.hole);
    expect(holes).toHaveLength(1);
    expect(holes[0]).toMatchObject({ col: 2, stepIndex: 21 });
    expect(plan.cells.filter((cell) => !cell.hole).map((cell) => cell.stepIndex).sort((a, b) => a - b))
      .toEqual([...Array.from({ length: 20 }, (_, i) => i + 1), ...Array.from({ length: 9 }, (_, i) => i + 22)]);
    // Boş hücreye tıklamak ölçülmemiş bir adım SEÇMEZ.
    expect(hitTestLegacyPlan(plan, holes[0].centerXM, holes[0].centerYM)).toBeNull();
  });
});
