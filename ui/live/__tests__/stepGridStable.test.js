// CANLI SIRA IZGARASI KONUMU SABİT (2026-12-16): ızgara biçimi her turda okuma
// sayısından yeniden kuruluyordu (6×3 → 8×5 → … 136×67) ve dolunca kayan pencere
// her turda tüm haritayı bir hücre kaydırıyordu — aynı okuma turdan tura başka
// hücreye düşüyor, tespitler "sürekli hareket eden küme" gibi geziyordu (ölçüldü:
// Gemlik 152145-697'de okumaların %63'ü her tur kayıyor, p90 3,7 m).
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveStepGridShape, stepGridPoints, STEP_GRID_MAX_CELLS } from "../stepGrid.js";

const frame = { widthM: 20, lengthM: 10 };
const rowsOf = (n) => Array.from({ length: n }, (_, i) => [0, 0, 0, 0, 0, 0, 0, 0, 0, 100 + (i % 7), 0, 50]);
const run = (n, extra = {}) => stepGridPoints({
  rows: rowsOf(n), stepIndex: null, signalOf: (r) => r[9], frame, frameSource: "declared", breakLeveling: false, ...extra,
});
const placed = (grid) => new Map(grid.points.map((p) => [p.step, `${p.x},${p.y}`]));

describe("stepGridPoints stable (canlı)", () => {
  it("okuma ilk düştüğü hücrede kalır — ızgara büyüdükçe kaymaz", () => {
    const a = placed(run(60, { stable: true }));
    const b = placed(run(600, { stable: true }));
    const c = placed(run(3000, { stable: true }));
    let same = 0;
    for (const [step, pos] of a) if (b.get(step) === pos && c.get(step) === pos) same += 1;
    expect(same).toBe(a.size);
  });

  it("biçim okuma sayısından bağımsız ve çerçeve oranında", () => {
    const a = run(60, { stable: true });
    const b = run(5000, { stable: true });
    expect([a.colCount, a.rowCount]).toEqual([b.colCount, b.rowCount]);
    expect(a.colCount * a.rowCount).toBeLessThanOrEqual(STEP_GRID_MAX_CELLS);
    expect(a.colCount / a.rowCount).toBeCloseTo(2, 0);
  });

  it("ızgara dolunca kaydırmaz: yeni okuma en eskinin hücresine yazılır", () => {
    const first = run(100, { stable: true });
    const cap = first.colCount * first.rowCount;
    const full = run(cap + 5, { stable: true });
    const pos = placed(full);
    // 1–5. okumalar artık yok; yerlerinde cap+1…cap+5 var.
    expect(pos.has(1)).toBe(false);
    expect(pos.get(cap + 1)).toBe(placed(first).get(1));
    // Kalan okumalar ilk turdaki yerlerinde.
    for (const step of [6, 50, 100]) expect(pos.get(step)).toBe(placed(first).get(step));
    expect(full.points).toHaveLength(cap);
  });

  it("stable verilmezse eski davranış (kayıt yolu) aynen", () => {
    const a = run(60);
    expect(a.colCount * a.rowCount).toBeLessThan(200);
  });

  it("operatör sütun sayısı stable kipte de uygulanır; satır sayısı tavandan gelir", () => {
    const a = run(60, { stable: true, cols: 12 });
    const b = run(5000, { stable: true, cols: 12 });
    expect(a.colCount).toBe(12);
    expect(a.rowCount).toBe(Math.floor(STEP_GRID_MAX_CELLS / 12));
    expect([a.colCount, a.rowCount]).toEqual([b.colCount, b.rowCount]);
    expect(a.colCount * a.rowCount).toBeLessThanOrEqual(STEP_GRID_MAX_CELLS);
    expect(resolveStepGridShape({ stable: true, cols: STEP_GRID_MAX_CELLS + 500, frameWidthM: 20, frameLengthM: 10 })).toEqual({
      colCount: STEP_GRID_MAX_CELLS,
      rowCount: 1,
      frozen: false,
      stable: true,
    });
    // Geçersiz sütun girişi çerçeve oranına düşer.
    const fallback = resolveStepGridShape({ stable: true, cols: true, frameWidthM: 20, frameLengthM: 10 });
    expect(fallback.colCount).toBeGreaterThan(100);
  });

  it("stable kipte yalnız son capacity okuma işlenir; toplam/atılan sayısı korunur", () => {
    const sample = run(100, { stable: true });
    const cap = sample.colCount * sample.rowCount;
    const total = 3 * cap + 300;
    const totalRows = rowsOf(total);
    let signalCalls = 0;
    let vectorCalls = 0;
    let headingCalls = 0;
    const full = stepGridPoints({
      rows: totalRows,
      stepIndex: null,
      signalOf: (r) => {
        signalCalls += 1;
        return r[9];
      },
      vectorOf: (r) => {
        vectorCalls += 1;
        return [r[9], 0, 0];
      },
      headingOf: () => {
        headingCalls += 1;
        return [1, 0, 0];
      },
      frame,
      frameSource: "declared",
      breakLeveling: false,
      stable: true,
    });
    const tail = stepGridPoints({
      rows: totalRows.slice(-300),
      stepIndex: null,
      signalOf: (r) => r[9],
      frame,
      frameSource: "declared",
      breakLeveling: false,
      stable: true,
    });
    expect(signalCalls).toBe(cap);
    expect(vectorCalls).toBe(cap);
    expect(headingCalls).toBe(cap);
    expect(full.steps).toBe(total);
    expect(full.droppedSteps).toBe(total - cap);
    expect(full.windowed).toBe(true);
    expect(full.points).toHaveLength(cap);
    expect(full.note).toContain("ızgara doldu");
    // Son 300 okumanın hücreleri ve değerleri, yalnız o 300'ü işleyen koşumla aynı.
    const fullPos = placed(full);
    const tailPos = placed(tail);
    const fullMag = new Map(full.points.map((p) => [p.step, p.magnetic]));
    const tailMag = new Map(tail.points.map((p) => [p.step, p.magnetic]));
    for (let t = 1; t <= 300; t += 1) {
      expect(fullPos.get(total - 300 + t)).toBe(tailPos.get(t));
      expect(fullMag.get(total - 300 + t)).toBe(tailMag.get(t));
    }
    // Adım sütunu varken de yalnız son `capacity` satır ölçülür.
    let steppedCalls = 0;
    const steppedRows = Array.from({ length: cap + 50 }, (_, i) => [i + 1, 200 + (i % 9)]);
    const stepped = stepGridPoints({
      rows: steppedRows,
      stepIndex: 0,
      signalOf: (r) => {
        steppedCalls += 1;
        return r[1];
      },
      frame,
      breakLeveling: false,
      stable: true,
    });
    expect(steppedCalls).toBe(cap);
    expect(stepped.steps).toBe(cap + 50);
    expect(stepped.droppedSteps).toBe(50);
    expect(stepped.points).toHaveLength(cap);
  });
});

describe("canlı yol bağlantısı", () => {
  it("deviceLink sıra ızgarasını stable ile ister; girilen alan sabit kafeste çizilir", () => {
    const link = fs.readFileSync(new URL("../../ui/deviceLink.js", import.meta.url), "utf8");
    expect(link).toMatch(/breakLeveling: "settled",[\s\S]{0,300}stable: true,/);
    const surface = fs.readFileSync(new URL("../liveSurface.js", import.meta.url), "utf8");
    expect(surface).toContain('["measured", "declared"].includes(String(source || "operator"))');
  });
});
