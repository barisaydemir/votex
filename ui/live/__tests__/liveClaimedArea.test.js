/**
 * CANLI analiz künyesi kanıt kütlesini yazar (0.4.487 kuralı).
 *
 * Künye tespit SAYISINI değil kaplanan hücreyi de söyler: kaba ızgarada sayı
 * yanlı ölçüdür (gerçek anomali birleşir, karıştırılmış değer serpişir).
 * Ölçü TEK yerden gelir (`structureTiers.claimsAreaCells` → `claimedArea`);
 * künye kendi toplamını hesaplamaz.
 */
import { describe, expect, it } from "vitest";
import { analyzeLiveCells, liveAnalysisText } from "../liveAnalysis.js";

const FRAME = { widthM: 11, lengthM: 6.3 };

/** Düz zemin + komşuluğu da yüksek bir tepe (kapı tek hücrelik sıçramayı eler). */
function gridOf() {
  const gridRes = 48;
  const cells = [];
  for (let gy = 0; gy < gridRes; gy += 1) {
    for (let gx = 0; gx < gridRes; gx += 1) {
      const noise = ((((gx * 37 + gy * 91) % 29) + 29) % 29) / 29 - 0.5;
      const d = Math.hypot(gx - 24, gy - 24);
      const peak = d < 3 ? 900 * (1 - d / 3) : 0;
      cells.push({
        gx,
        gy,
        x: (gx + 0.5) / gridRes,
        y: (gy + 0.5) / gridRes,
        magnetic: 500 + noise * 12 + peak,
        nT: 500 + noise * 12 + peak,
      });
    }
  }
  return { cells, gridRes };
}

describe("canlı analiz künyesi · kanıt kütlesi", () => {
  it("kaplanan hücre künyede yazılır ve tespitlerin alan toplamıdır", () => {
    const { cells, gridRes } = gridOf();
    const result = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    expect(result.total).toBeGreaterThan(0);
    const sum = result.detections.reduce((acc, d) => acc + (Number(d.area) || 0), 0);
    expect(result.claimedArea).toBe(sum);
    expect(result.claimedArea).toBeGreaterThan(0);
    expect(result.text).toContain(`kanıt ${result.claimedArea} hücre`);
  });

  it("tespit yoksa künye kanıt kütlesi yazmaz", () => {
    const text = liveAnalysisText({ cells: 120, rows: [], parameters: { seedZ: 1.75 }, sensitivity: 50, claimedArea: 0 });
    expect(text).not.toContain("kanıt");
  });
});
