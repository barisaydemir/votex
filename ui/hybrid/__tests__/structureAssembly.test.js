import { describe, expect, it } from "vitest";

import { ASSEMBLY, assembleWalls, assemblyNoteText, mergeCollinearWalls, wallEndpoints } from "../structureAssembly.js";
import { buildStructureParts } from "../structureParts.js";
import { computeGridStats } from "../structureTiers.js";
import { ROOM_FRAME, ROOM_RES, roomCells, roomDepthGrid, shuffledCells } from "./helpers/roomGrid.js";

function wallsOf(cells) {
  return buildStructureParts({
    cells,
    gridRes: ROOM_RES,
    stats: computeGridStats(cells),
    seedZ: 1.75,
    frame: ROOM_FRAME,
    depthGrid: roomDepthGrid(),
  }).walls;
}

const ROOM_WALLS = wallsOf(roomCells());

describe("structureAssembly — lego geçmesi", () => {
  it("kusursuz odada DÖRT köşe TAM birleşir (artık 0)", () => {
    const result = assembleWalls({ walls: ROOM_WALLS, gridRes: ROOM_RES, frame: ROOM_FRAME });
    expect(result.joints.length).toBe(4);
    expect(result.joints.every((joint) => joint.residualCells === 0)).toBe(true);
  });

  it("4 duvarlı odada TAM 1 kapalı bileşen çıkar", () => {
    const result = assembleWalls({ walls: ROOM_WALLS, gridRes: ROOM_RES, frame: ROOM_FRAME });
    expect(result.counts.closed).toBe(1);
    const room = result.components.find((component) => component.closed === true);
    expect(room.kind).toBe("room");
    expect(room.residualCells).toBe(0);
    // Ölçülen ayak izi 8 × 8 m (16 hücre × 0,5 m) ve derinlik ölçülü.
    expect(room.footprint.widthM).toBeCloseTo(8, 6);
    expect(room.footprint.lengthM).toBeCloseTo(8, 6);
    expect(room.depthKnown).toBe(true);
    expect(room.depthM).toBeCloseTo(2, 6);
    expect(assemblyNoteText(result.counts)).toContain("1 kapalı bileşen");
  });

  it("KIRPIK odada (bir duvar yok) kapalı bileşen 0", () => {
    for (const side of ["bottom", "top", "left", "right"]) {
      const broken = wallsOf(roomCells({ missing: side }));
      const result = assembleWalls({ walls: broken, gridRes: ROOM_RES, frame: ROOM_FRAME });
      expect(result.counts.closed).toBe(0);
    }
  });

  it("KARIŞTIRILMIŞ kontrolde kapalı bileşen 0", () => {
    const shuffled = shuffledCells(roomCells());
    const result = assembleWalls({ walls: wallsOf(shuffled), gridRes: ROOM_RES, frame: ROOM_FRAME });
    expect(result.counts.closed).toBe(0);
  });

  it("MUTASYON: kapı bozulunca kapanma düşer (eşik gerçek)", () => {
    // Eşiği 4 → 5 yapınca aynı ölçüm kapalı bileşen üretmemeli.
    const mutated = { ...ASSEMBLY, MIN_RING_WALLS: 5 };
    const result = assembleWalls({ walls: ROOM_WALLS, gridRes: ROOM_RES, frame: ROOM_FRAME, params: mutated });
    expect(result.counts.closed).toBe(0);
    // Ve artık toleransı büyütünce kırpık oda YANLIŞLIKLA kapanmamalı.
    const loose = { ...ASSEMBLY, CORNER_TOL_CELLS: 2 };
    const broken = assembleWalls({
      walls: wallsOf(roomCells({ missing: "bottom" })),
      gridRes: ROOM_RES,
      frame: ROOM_FRAME,
      params: loose,
    });
    expect(broken.counts.closed).toBe(0);
  });

  it("aynı hattaki bitişik koşular tek duvara birleşir", () => {
    const [first] = ROOM_WALLS.filter((wall) => wall.axis === "x" && wall.at === 4);
    const left = { ...first, from: 4, to: 9, lengthCells: 6, cells: [] };
    const right = { ...first, from: 11, to: 19, lengthCells: 9, cells: [] };
    const merged = mergeCollinearWalls([left, right], { gapCells: 1 });
    expect(merged.length).toBe(1);
    expect(merged[0].from).toBe(4);
    expect(merged[0].to).toBe(19);
    expect(merged[0].lengthCells).toBe(16);
  });

  it("duvar uçları eksene göre yazılır", () => {
    const horizontal = { axis: "x", at: 4, from: 4, to: 19 };
    const vertical = { axis: "z", at: 4, from: 4, to: 19 };
    expect(wallEndpoints(horizontal)).toEqual([{ x: 4, y: 4 }, { x: 19, y: 4 }]);
    expect(wallEndpoints(vertical)).toEqual([{ x: 4, y: 4 }, { x: 4, y: 19 }]);
  });
});
