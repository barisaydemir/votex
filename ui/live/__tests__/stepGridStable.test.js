// CANLI SIRA IZGARASI KONUMU SABİT (2026-12-16): ızgara biçimi her turda okuma
// sayısından yeniden kuruluyordu (6×3 → 8×5 → … 136×67) ve dolunca kayan pencere
// her turda tüm haritayı bir hücre kaydırıyordu — aynı okuma turdan tura başka
// hücreye düşüyor, tespitler "sürekli hareket eden küme" gibi geziyordu (ölçüldü:
// Gemlik 152145-697'de okumaların %63'ü her tur kayıyor, p90 3,7 m).
import { describe, expect, it } from "vitest";
import { stepGridPoints, STEP_GRID_MAX_CELLS } from "../stepGrid.js";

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
});

describe("canlı yol bağlantısı", () => {
  it("deviceLink sıra ızgarasını stable ile ister; girilen alan sabit kafeste çizilir", async () => {
    const fs = await import("node:fs");
    const link = fs.readFileSync(new URL("../../ui/deviceLink.js", import.meta.url), "utf8");
    expect(link).toMatch(/breakLeveling: "settled",[\s\S]{0,300}stable: true,/);
    const surface = fs.readFileSync(new URL("../liveSurface.js", import.meta.url), "utf8");
    expect(surface).toContain('["measured", "declared"].includes(String(source || "operator"))');
  });
});
