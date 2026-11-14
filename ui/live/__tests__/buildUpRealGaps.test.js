/**
 * buildUpRealGaps.test.js — 47 gerçek kayıttaki 10 boşluğun kompakt
 * maskeleri ve tespit kutularıyla buildUp reddetme kapıları.
 *
 * Fixture'lar TEST VERİSİDİR: tespit listesine, sayaçlara veya rapora
 * yazılmaz. Bu dosya `buildUpProbe`/rapor yazıcısını çağırmaz; yalnız saf
 * `buildUpProposals` çıktısını doğrular.
 */

import { describe, expect, it } from "vitest";

import { BUILD_UP, buildUpProposals } from "../buildUp.js";
import { REAL_GAP_FIXTURES } from "./buildUpRealGaps.fixture.js";

const cellFor = (sceneX, sceneZ, frame, gridRes, gx, gy, value) => ({
  gx,
  gy,
  x: sceneX / frame.widthM + 0.5,
  y: sceneZ / frame.lengthM + 0.5,
  magnetic: value,
  nT: value,
});

const maskRowsOf = (fixture) => fixture.maskRows.split(" / ").map((row) => row.split(""));

const filledCount = (fixture) => maskRowsOf(fixture)
  .flat()
  .filter((cell) => cell === "#")
  .length;

/**
 * Kompakt maskedeki `#` hücrelerini fixture'ın gerçek tespit kutusuna
 * yerleştir; kalan kutu hücrelerini yüksek değerle doldur. Böylece gerçek
 * kayıttaki `lowCells`/`boxCells` sayıları korunur, maskeye hücre eklenmez.
 */
const cellsOf = (fixture) => {
  const { frame, gridRes, detection, box, threshold } = fixture;
  const rows = maskRowsOf(fixture);
  const height = rows.length;
  const width = rows[0].length;
  const stepX = frame.widthM / gridRes;
  const stepZ = frame.lengthM / gridRes;
  const startX = detection.x - ((width - 1) * stepX) / 2;
  const startZ = detection.z - ((height - 1) * stepZ) / 2;
  const cells = [];
  let maskFilled = 0;

  rows.forEach((row, rowIndex) => {
    row.forEach((value, colIndex) => {
      if (value !== "#") return;
      const sceneX = startX + colIndex * stepX;
      const sceneZ = startZ + rowIndex * stepZ;
      cells.push(cellFor(
        sceneX,
        sceneZ,
        frame,
        gridRes,
        Math.round(sceneX / stepX),
        Math.round(sceneZ / stepZ),
        threshold - 1,
      ));
      maskFilled += 1;
    });
  });

  // Gerçek kayıtta maskenin dışında kalan düşük hücreler: ayrı bileşen
  // olarak kalır, kompakt maskeyi değiştirmez.
  for (let index = 0; index < fixture.lowCells - maskFilled; index += 1) {
    const sceneX = box.x0 + 0.1 + index * 0.01;
    const sceneZ = box.z0 + 0.1 + index * 0.01;
    cells.push(cellFor(
      sceneX,
      sceneZ,
      frame,
      gridRes,
      100 + index,
      100 + index,
      threshold - 1,
    ));
  }

  // Kutu hücrelerinin geri kalanı ölçülmüş yüksek değer: reason'daki
  // boxCells sayısı gerçek kaydın kutusuyla aynı kalır.
  for (let index = 0; index < fixture.boxCells - fixture.lowCells; index += 1) {
    const sceneX = box.x0 + 0.1 + index * 0.001;
    const sceneZ = box.z0 + 0.2 + index * 0.001;
    cells.push(cellFor(
      sceneX,
      sceneZ,
      frame,
      gridRes,
      200 + index,
      200 + index,
      threshold + 10,
    ));
  }

  return cells;
};

const run = (fixture) => buildUpProposals({
  detections: [fixture.detection],
  cells: cellsOf(fixture),
  frame: fixture.frame,
  gridRes: fixture.gridRes,
  low: { measured: true, threshold: fixture.threshold },
  diagnostics: true,
});

describe("gerçek kayıtlardaki 10 boşluk fixture'ı", () => {
  it("on boşluğun tamamı kompakt maske ve tespit kutusu taşır", () => {
    expect(REAL_GAP_FIXTURES).toHaveLength(10);
    for (const fixture of REAL_GAP_FIXTURES) {
      expect(fixture.maskRows).toMatch(/^[.#]+( \/ [.#]+)+$/);
      expect(fixture.detection.type).toBe("void");
      expect(fixture.detection.area).toBeGreaterThanOrEqual(3);
      expect(filledCount(fixture)).toBe(fixture.componentCells);
    }
  });

  for (const fixture of REAL_GAP_FIXTURES) {
    it(`${fixture.file} · boşluk ${fixture.gap}: ${fixture.reason}`, () => {
      const out = run(fixture);
      expect(out.proposals).toEqual([]);
      expect(out.checked).toBe(1);

      const diagnostic = out.diagnostics[0];
      expect(diagnostic.detectionArea).toBe(fixture.detection.area);
      expect(diagnostic.maskMinCells).toBe(BUILD_UP.MIN_CELLS);
      expect(diagnostic.box).toEqual(fixture.box);
      expect(diagnostic.lowCells).toBe(fixture.lowCells);
      expect(diagnostic.boxCells).toBe(fixture.boxCells);
      expect(diagnostic.reason).toBe(fixture.reason);

      if (fixture.gate === "hull") {
        expect(diagnostic.hullCorners).toBe(5);
        expect(diagnostic.convexCorners).toBe(4);
        expect(diagnostic.concaveCorners).toBe(1);
        expect(diagnostic.componentCells).toBe(fixture.componentCells);
        expect(diagnostic.maskRows).toBe(fixture.maskRows);
      } else {
        expect(diagnostic.reason).toMatch(/^düşük hücre \d+\/\d+ < 6$/);
        expect(diagnostic.reason.endsWith(`< ${BUILD_UP.MIN_CELLS}`)).toBe(true);
      }
    });
  }
});
