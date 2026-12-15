import { describe, expect, it } from "vitest";

import {
  buildOccupancyVoxels,
  holeAt,
  occupancyAt,
  occupancySummary,
  wallThicknessAt,
} from "../occupancyGrid.js";
import { computeGridStats } from "../structureTiers.js";

const FRAME = { widthM: 12, lengthM: 12 };
const RES = 24;
const DEPTH_M = 1;

/** İki hücre kalınlığında düşey duvar (gx 9 ve 10), gy 8..16. */
function wallCells({ hole = null } = {}) {
  const cells = [];
  for (let gy = 0; gy < RES; gy += 1) {
    for (let gx = 0; gx < RES; gx += 1) {
      const onWall = (gx === 9 || gx === 10) && gy >= 8 && gy <= 16;
      const removed = hole && gx === hole.gx && gy === hole.gy;
      const magnetic = onWall && !removed ? 400 : 100;
      cells.push({
        gx,
        gy,
        x: (gx + 0.5) / RES,
        y: (gy + 0.5) / RES,
        magnetic,
        nT: magnetic,
      });
    }
  }
  return cells;
}

function depthGrid() {
  const cells = [];
  for (let gy = 0; gy < RES; gy += 1) {
    for (let gx = 0; gx < RES; gx += 1) cells.push({ gx, gy, depth: DEPTH_M });
  }
  return cells;
}

function gridFor(cells) {
  return buildOccupancyVoxels({
    cells,
    frame: FRAME,
    gridRes: RES,
    stats: computeGridStats(cells),
    seedZ: 1.75,
    depthGrid: depthGrid(),
    voxelM: 0.25,
  });
}

describe("occupancyGrid — oy sayan doluluk vokseli", () => {
  const grid = gridFor(wallCells());
  // Duvar merkezleri: gx 9 → x −1,25 m · gx 10 → x −0,75 m (0,5 m aralık = 2 voksel).
  // z = −0,25 m, gy 11 hücresinin tam merkezidir (0 hücre sınırına düşer).
  const point = { x: -1.25, z: -0.25, depthM: DEPTH_M };

  it("yüzeyden derinliğe kadar BOŞ, derinlikte DOLU oy yazar", () => {
    expect(grid.occupied).toBeGreaterThan(0);
    expect(grid.free).toBeGreaterThan(grid.occupied);
    expect(occupancyAt(grid, point)).toBe("occupied");
    expect(occupancyAt(grid, { x: -1.25, z: -0.25, depthM: 0.5 })).toBe("free");
  });

  it("duvar KALINLIĞINI ölçer (iki hücre = 0,50 m)", () => {
    expect(wallThicknessAt(grid, point).thicknessM).toBeCloseTo(0.5, 6);
    expect(wallThicknessAt(grid, point).voxels).toBe(2);
  });

  it("boşlukta DELİK bulur, duvarın sağlam yerinde bulmaz", () => {
    const holed = gridFor(wallCells({ hole: { gx: 9, gy: 12 } }));
    const atHole = { x: -1.25, z: (12.5 / RES - 0.5) * 12, depthM: DEPTH_M }; // gy 12 → +0,25 m
    expect(holeAt(holed, atHole).hole).toBe(true);
    expect(wallThicknessAt(holed, atHole).thicknessM).toBe(0);
    expect(holeAt(grid, point).hole).toBe(false);
  });

  it("derinliği ölçülmemiş hücre oy KULLANMAZ", () => {
    const cells = wallCells();
    const noDepth = {
      cells,
      frame: FRAME,
      gridRes: RES,
      stats: computeGridStats(cells),
      seedZ: 1.75,
      depthGrid: [],
      voxelM: 0.25,
    };
    const empty = buildOccupancyVoxels(noDepth);
    expect(empty.occupied).toBe(0);
    expect(occupancyAt(empty, point)).toBeNull();
  });

  it("sayaçlar okunur (voksel boyu açık)", () => {
    const summary = occupancySummary(grid);
    expect(summary.voxelM).toBe(0.25);
    expect(summary.cells).toBe(grid.sourceCells);
    expect(summary.occupied).toBe(grid.occupied);
  });
});
