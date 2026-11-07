/**
 * stepGrid.test.js — sıra ızgarası (konum kanalı yokken canlı harita).
 *
 * Kilitlenen sözleşmeler:
 *  - sayaç sütunu YALNIZ gerçekten sayıyorsa seçilir (sabit/gürültülü sütun değil),
 *  - hücre numarası TEK kaynaktan (`legacyGridTemplate.displayStepIndexForCell`)
 *    gelir: 1 sol sütunun ALT ucundadır, sütunlar serpantin devam eder,
 *  - not metre iddiası taşımaz ("hücreler tarama SIRASIDIR"),
 *  - CANLI hat bu yolu konum kapısı reddettiğinde kullanır (ikinci kural yok).
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  STEP_COLUMN_MIN_SAMPLES,
  STEP_GRID_MAX_CELLS,
  STEP_GRID_NOTE,
  STEP_GRID_SEQUENCE_NOTE,
  findStepColumn,
  pickSignalIndex,
  stepGridPoints,
} from "../stepGrid.js";
import { displayStepIndexForCell } from "../../viewer/legacyGridTemplate.js";

/** `n` adımlık sayaç sütunu + tek değer sütunu. */
const rowsOf = (n, value = (i) => 100 + i) =>
  Array.from({ length: n }, (_, i) => [i + 1, value(i), 7]);

describe("findStepColumn", () => {
  it("tam +1 ilerleyen sütunu bulur", () => {
    expect(findStepColumn(rowsOf(12))).toBe(0);
  });

  it("sabit sütunu sayaç sanmaz", () => {
    const rows = Array.from({ length: 12 }, () => [5, 5, 5]);
    expect(findStepColumn(rows)).toBeNull();
  });

  it("gürültülü/karışık sütunu sayaç sanmaz", () => {
    const rows = Array.from({ length: 20 }, (_, i) => [(i * 7) % 13, 3, 4]);
    expect(findStepColumn(rows)).toBeNull();
  });

  it("çok az örnekte karar vermez", () => {
    expect(findStepColumn(rowsOf(STEP_COLUMN_MIN_SAMPLES - 1))).toBeNull();
  });

  it("sayaç ikinci sütundaysa orayı bulur", () => {
    const rows = Array.from({ length: 10 }, (_, i) => [900 - i, i + 1]);
    expect(findStepColumn(rows)).toBe(1);
  });
});

describe("stepGridPoints", () => {
  it("adımları serpantin hücrelere yerleştirir (numara tek kaynaktan)", () => {
    const rows = rowsOf(8);
    const grid = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, cols: 4 });
    expect(grid.ok).toBe(true);
    expect(grid.points).toHaveLength(8);
    expect(grid.colCount).toBe(4);
    expect(grid.rowCount).toBe(2);
    // 4×2 ızgarada hücre numarası: 1 sol sütunun ALT ucunda.
    expect(displayStepIndexForCell(1, 0, 2, 4)).toBe(1);
    const first = grid.points.find((p) => p.step === 1);
    expect(first.x).toBe(0.5); // sol sütun merkezi
    expect(first.y).toBe(1.5); // alt satır merkezi
    // 2. adım aynı sütunda bir üst hücre.
    const second = grid.points.find((p) => p.step === 2);
    expect(second.x).toBe(0.5);
    expect(second.y).toBe(0.5);
    // 3. adım komşu sütunun ÜST ucundan devam eder (serpantin).
    const third = grid.points.find((p) => p.step === 3);
    expect(third.x).toBe(1.5);
    expect(third.y).toBe(0.5);
  });

  it("ölçülen değeri noktaya taşır ve tüm hücreler tekil", () => {
    const rows = rowsOf(9, (i) => 250 + i);
    const grid = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, cols: 3 });
    expect(grid.points.map((p) => p.magnetic)).toEqual([250, 251, 252, 253, 254, 255, 256, 257, 258]);
    const cells = new Set(grid.points.map((p) => `${p.x}|${p.y}`));
    expect(cells.size).toBe(9);
  });

  it("ızgara kapasitesini aşan adımı ATAR ve sayar", () => {
    const rows = [
      [1, 10],
      [2, 11],
      [3, 12],
      [4, 13],
      [99, 14], // ızgarada hücresi yok
    ];
    const grid = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, cols: 2 });
    expect(grid.points).toHaveLength(4);
    expect(grid.skipped).toBe(1);
    expect(grid.note).toContain("ızgara dışında");
  });

  it("not SIRA ızgarası olduğunu söyler, metre iddia etmez", () => {
    const grid = stepGridPoints({ rows: rowsOf(6), stepIndex: 0, valueIndex: 1 });
    expect(grid.note).toContain(STEP_GRID_NOTE);
    expect(grid.note).toContain("tarama SIRASIDIR");
    expect(grid.note).not.toMatch(/\d+(,\d+)?\s*m\b/);
    expect(grid.shortNote).toContain("adım ızgarası");
  });

  it("sayaç sütunu yoksa SIRADAN kurar (uydurma sayaç yazmaz)", () => {
    // 12 alanlı akışta +1 ilerleyen sütun YOK (ölçüldü); ızgara yine kurulur
    // çünkü ölçüm SIRASI ölçülmüş bir olgudur — not bunu söyler.
    const rows = Array.from({ length: 10 }, () => [4, 4, 4]);
    const grid = stepGridPoints({ rows });
    expect(grid.ok).toBe(true);
    expect(grid.sequenceMode).toBe(true);
    expect(grid.steps).toBe(10);
    expect(grid.note).toContain(STEP_GRID_SEQUENCE_NOTE);
    // Hiçbir sütun değişmiyorsa değer UYDURULMAZ.
    expect(grid.points.every((p) => p.magnetic === null)).toBe(true);
  });

  it("satır yoksa ızgara kurmaz (boş ızgara uydurmaz)", () => {
    const grid = stepGridPoints({ rows: [] });
    expect(grid.ok).toBe(false);
    expect(grid.points).toEqual([]);
    expect(grid.note).toBe("");
  });

  it("sinyal sütunu verilmezse EN ÇOK DEĞİŞEN sütundan okur (ad tahmini yok)", () => {
    // Sinyal GİDİP GELİR (tek yönlü olsa saat sayılırdı).
    const rows = [
      [1, 900, 7],
      [2, 905, 7],
      [3, 903, 7],
      [4, 930, 7],
      [5, 920, 7],
    ];
    expect(pickSignalIndex(rows, 0)).toBe(1);
    const grid = stepGridPoints({ rows, stepIndex: 0 });
    expect(grid.points.map((p) => p.magnetic)).toEqual([900, 905, 903, 930, 920]);
  });

  it("saat/sayaç sütununu (tek yönlü) sinyal sanmaz", () => {
    // Gerçek 14 baytlık çerçeve düzeni: adim · zaman (saat) · K1 …
    const rows = Array.from({ length: 20 }, (_, i) => [i + 1, 65_167_200 + i * 3600, 270 + (i % 5), 265]);
    expect(pickSignalIndex(rows, 0)).toBe(2); // saat DEĞİL, salınan kanal
    const grid = stepGridPoints({ rows, stepIndex: 0 });
    expect(grid.points.map((p) => p.magnetic)).toEqual(rows.map((r) => r[2]));
  });

  it("hiçbir sütun değişmiyorsa değer UYDURMAZ (null)", () => {
    expect(pickSignalIndex([[1, 5], [2, 5], [3, 5], [4, 5]], 0)).toBe(-1);
    const grid = stepGridPoints({ rows: [[1, 5], [2, 5], [3, 5], [4, 5]], stepIndex: 0 });
    expect(grid.points.every((p) => p.magnetic === null)).toBe(true);
  });

  it("sütun sayısı verilmezse karekökten türetir", () => {
    const grid = stepGridPoints({ rows: rowsOf(16), stepIndex: 0, valueIndex: 1 });
    expect(grid.colCount).toBe(4);
    expect(grid.rowCount).toBe(4);
  });
});

describe("stepGridPoints — operatör metrajı", () => {
  const rows = rowsOf(600, (i) => 240 + Math.sin(i / 5));

  it("EN/BOY oranını hücrelere geçirir (kare kök kuralı metrajı yamultmaz)", () => {
    const grid = stepGridPoints({ rows, frame: { widthM: 11, lengthM: 6.3 } });
    expect(grid.ok).toBe(true);
    expect(grid.frameUsed).toBe(true);
    const aspect = grid.colCount / grid.rowCount;
    expect(aspect).toBeGreaterThan((11 / 6.3) * 0.7);
    expect(aspect).toBeLessThan((11 / 6.3) * 1.4);
    // Hücre metreleri metrajdan gelir: hücre × sayı = metraj.
    expect(grid.cellWidthM * grid.colCount).toBeCloseTo(11, 5);
    expect(grid.cellLengthM * grid.rowCount).toBeCloseTo(6.3, 5);
    // Noktalar çerçevenin İÇİNDE kalır.
    expect(Math.min(...grid.points.map((p) => p.x))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...grid.points.map((p) => p.x))).toBeLessThanOrEqual(11);
    expect(Math.max(...grid.points.map((p) => p.y))).toBeLessThanOrEqual(6.3);
  });

  it("not metrajı OPERATÖRE atfeder, ölçüm demez", () => {
    const grid = stepGridPoints({ rows, frame: { widthM: 11, lengthM: 6.3 } });
    expect(grid.note).toContain("OPERATÖR METRAJINDAN");
    expect(grid.note).toContain("11 × 6,3 m");
    expect(grid.note).toContain("ölçülmüş konum değil");
  });

  it("hücre sayısı dataGrid tavanını aşmaz; tavan dolunca SON adımlar gösterilir", () => {
    // Ölçülen kusur (0.4.495): tavan dolduğunda yeni adımlar `byStep`te
    // bulunamıyordu → operatör "ızgara doldu, yeni ölçüm gelmiyor, programı
    // yeniden başlatmak gerekiyor" diyordu. Artık pencere SON adımlardadır.
    const many = rowsOf(20000, (i) => 240 + (i % 7));
    const grid = stepGridPoints({ rows: many, frame: { widthM: 11, lengthM: 6.3 } });
    expect(grid.ok).toBe(true);
    expect(grid.colCount * grid.rowCount).toBeLessThanOrEqual(STEP_GRID_MAX_CELLS);
    expect(grid.colCount).toBeGreaterThan(1);
    expect(grid.windowed).toBe(true);
    expect(grid.droppedSteps).toBeGreaterThan(0);
    // Yeni ölçüm KAYBOLMAZ: pencerenin son noktası en yeni adımdır.
    expect(grid.points.length).toBeGreaterThan(0);
    expect(Math.max(...grid.points.map((p) => p.step))).toBe(20000);
    expect(grid.note).toContain("son");
    expect(grid.note).toContain("eski adım pencerede değil");
    expect(grid.note).not.toContain("ızgara dışında");
  });

  it("tavanın altındaki taramada pencere yok (tüm adımlar görünür)", () => {
    const grid = stepGridPoints({ rows: rowsOf(60), frame: { widthM: 11, lengthM: 6.3 } });
    expect(grid.ok).toBe(true);
    expect(grid.windowed).toBe(false);
    expect(grid.droppedSteps).toBe(0);
    expect(grid.points.length).toBe(60);
    expect(grid.note).not.toContain("pencerede değil");
  });

  it("metraj yoksa davranış DEĞİŞMEZ (kare kök, 1 hücre = 1 birim)", () => {
    const grid = stepGridPoints({ rows: rowsOf(16) });
    expect(grid.frameUsed).toBe(false);
    expect(grid.colCount).toBe(4);
    expect(grid.cellWidthM).toBe(1);
    expect(grid.note).toContain(STEP_GRID_NOTE);
  });
});

describe("CANLI hat bağlantısı", () => {
  const src = fs.readFileSync(
    path.join(process.cwd(), "ui", "ui", "deviceLink.js"),
    "utf8",
  );

  it("konum kapısı reddedince sıra ızgarasını kullanır", () => {
    expect(src).toContain('from "../live/stepGrid.js"');
    const body = src.slice(src.indexOf("export function deviceMeterPoints("));
    expect(body).toContain("evidence?.ok === false");
    expect(body).toContain("findStepColumn(rows)");
    expect(body).toContain("stepGridPoints({");
    // Izgara kurulursa noktalar ORADAN gelir; ölçüm çifti yolu yalnız yedek.
    expect(body.indexOf("stepGridPoints({")).toBeLessThan(
      body.indexOf("legacyRowsToMeterPoints(shown, rows"),
    );
  });
});
