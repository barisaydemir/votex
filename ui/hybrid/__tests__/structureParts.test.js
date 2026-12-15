import { describe, expect, it } from "vitest";

import { buildStructureParts } from "../structureParts.js";
import { computeGridStats } from "../structureTiers.js";
import { ROOM_FRAME, ROOM_RES, roomCells, roomDepthGrid } from "./helpers/roomGrid.js";

describe("structureParts — ölçülen parçalar", () => {
  const cells = roomCells();
  const stats = computeGridStats(cells);
  const parts = buildStructureParts({
    cells,
    gridRes: ROOM_RES,
    stats,
    seedZ: 1.75,
    frame: ROOM_FRAME,
    depthGrid: roomDepthGrid(),
  });

  it("4 duvar koşusu çıkarır (iki yatay + iki düşey)", () => {
    expect(parts.walls.map((wall) => `${wall.axis}@${wall.at}`).sort())
      .toEqual(["x@19", "x@4", "z@19", "z@4"]);
  });

  it("duvar boyu ÖLÇÜLÜR, kalınlık HAT SAYISIDIR", () => {
    const wall = parts.walls.find((part) => part.axis === "x" && part.at === 4);
    expect(wall.lengthCells).toBe(16);
    expect(wall.lengthM).toBeCloseTo(8, 6);
    // Tek hücre kalınlığında hat sayısı 1; metre kalınlık yazılmaz.
    expect(wall.thicknessCells).toBe(1);
    expect(wall.thicknessM).toBeUndefined();
    expect(wall.depthM).toBeCloseTo(2, 6);
  });

  it("komşu hatlardaki koşular TEK panelde birleşir (kalınlık 2), hücre eklenmez", () => {
    // 2 hücre kalın bir şerit: iki satır koşusu + iki sütun koşusu.
    // Arka plan 100 (istatistik için gerekli), şerit 400.
    const thick = [];
    for (let gy = 0; gy < ROOM_RES; gy += 1) {
      for (let gx = 0; gx < ROOM_RES; gx += 1) {
        const onStrip = gx >= 5 && gx <= 12 && gy >= 5 && gy <= 6;
        const magnetic = onStrip ? 400 : 100;
        thick.push({ gx, gy, x: (gx + 0.5) / ROOM_RES, y: (gy + 0.5) / ROOM_RES, magnetic, nT: magnetic });
      }
    }
    const out = buildStructureParts({
      cells: thick, gridRes: ROOM_RES, stats: computeGridStats(thick), seedZ: 1.75, frame: ROOM_FRAME,
    });
    // x@5 ile x@6 yığılır (uzun), z koşuları bloğu kaplar → biri uzunlukla düşer.
    expect(out.rawWalls.length).toBeGreaterThan(out.walls.length);
    const stacked = out.walls.find((wall) => wall.thicknessCells === 2);
    expect(stacked).toBeTruthy();
    expect(stacked.lengthCells).toBe(8);
    expect(stacked.lengthM).toBeCloseTo(4, 6);
    // Hücre kümesi birleşimdir: 16 hücre, kutu 8×2 → doluluk 1.
    expect(stacked.cells.length).toBe(16);
    expect(stacked.filledRatio).toBe(1);
  });

  it("duvar metrajı sahne uzayında (çerçeve merkezli)", () => {
    const bottom = parts.walls.find((part) => part.axis === "x" && part.at === 4);
    expect(bottom.z).toBeCloseTo(-3.75, 6);
    expect(bottom.x).toBeCloseTo(0, 6);
  });

  it("koşuya girmeyen yüksek hücre YÜZEY olur, duvar sayılmaz", () => {
    const single = [...roomCells(), {
      gx: 10, gy: 10, x: 10.5 / ROOM_RES, y: 10.5 / ROOM_RES, magnetic: 400, nT: 400,
    }];
    const out = buildStructureParts({
      cells: single, gridRes: ROOM_RES, stats: computeGridStats(single), frame: ROOM_FRAME,
    });
    expect(out.surfaces.length).toBe(1);
    expect(out.surfaces[0].lengthM).toBeNull();
    expect(out.surfaces[0].thicknessM).toBeNull();
  });

  it("düşük alan kümesi boşluk ÇEKİRDEĞİ olur (hacim iddiası yok)", () => {
    const out = buildStructureParts({
      cells: [], gridRes: ROOM_RES, stats: null, frame: ROOM_FRAME,
      detections: [{ type: "void", sign: -1, x: 1, z: 2, widthM: 1.5, lengthM: 1.2, depth: 3, depthKnown: true }],
    });
    expect(out.voids.length).toBe(1);
    expect(out.voids[0]).toMatchObject({ x: 1, z: 2, widthM: 1.5, lengthM: 1.2, depthM: 3 });
  });
});
