import { describe, expect, it } from "vitest";

import { ASSEMBLED_NAME, makeAssembledBody } from "./assembled.js";
import { assembleWalls } from "../../hybrid/structureAssembly.js";
import { assemblyBodySpecs, componentBodySpec } from "../../hybrid/structureGrammar.js";
import { buildStructureParts } from "../../hybrid/structureParts.js";
import { computeGridStats } from "../../hybrid/structureTiers.js";
import { ROOM_FRAME, ROOM_RES, roomCells, roomDepthGrid } from "../../hybrid/__tests__/helpers/roomGrid.js";

function roomSpec() {
  const cells = roomCells();
  const { walls } = buildStructureParts({
    cells,
    gridRes: ROOM_RES,
    stats: computeGridStats(cells),
    seedZ: 1.75,
    frame: ROOM_FRAME,
    depthGrid: roomDepthGrid(),
  });
  const assembly = assembleWalls({ walls, gridRes: ROOM_RES, frame: ROOM_FRAME });
  return { assembly, specs: assemblyBodySpecs(assembly) };
}

const childrenNamed = (group, name) => group.children.filter((child) => child.name === name);

describe("makeAssembledBody — montajdan çıkan gövde", () => {
  it("4 duvarlı odada KAPALI prizma çizer (taban + 4 duvar, tavan yok)", () => {
    const { assembly, specs } = roomSpec();
    expect(specs.counts.closed).toBe(1);
    const body = makeAssembledBody(specs.specs[0]);
    expect(body.name).toBe(ASSEMBLED_NAME);
    expect(body.userData.closedPrism).toBe(true);
    expect(body.userData.ceilingMeasured).toBe(false);
    expect(childrenNamed(body, `${ASSEMBLED_NAME}-floor`).length).toBe(1);
    for (let i = 1; i <= 4; i += 1) {
      expect(childrenNamed(body, `${ASSEMBLED_NAME}-wall-${i}`).length).toBe(1);
    }
    // Tavan DOLGUSU yok: yalnız kesikli üst kenar çizgisi.
    expect(childrenNamed(body, `${ASSEMBLED_NAME}-top-edge`).length).toBe(1);
    expect(body.children.some((child) => String(child.name).includes("ceiling"))).toBe(false);
    expect(assembly.counts.closed).toBe(1);
  });

  it("etiketler gövdede görünür: tavan ve duvar kalınlığı ölçülmedi", () => {
    const { specs } = roomSpec();
    const body = makeAssembledBody(specs.specs[0]);
    expect(body.userData.labels).toContain("tavan ölçülmedi");
    expect(body.userData.labels).toContain("duvar kalınlığı ölçülmedi");
    expect(body.userData.wallThicknessM).toBeNull();
  });

  it("derinlik ölçülmediyse yalnız plan halkası çizilir (kapalı hacim yok)", () => {
    const spec = componentBodySpec({
      kind: "room", closed: true, depthM: null, depthKnown: false,
      footprint: { widthM: 4, lengthM: 3, x: 1, z: 2 },
    });
    const body = makeAssembledBody(spec);
    expect(body.userData.closedPrism).toBe(false);
    expect(childrenNamed(body, `${ASSEMBLED_NAME}-floor`).length).toBe(0);
    expect(childrenNamed(body, `${ASSEMBLED_NAME}-wall-1`).length).toBe(0);
    expect(childrenNamed(body, `${ASSEMBLED_NAME}-top-edge`).length).toBe(1);
  });

  it("koridor D-kesitiyle süpürülür, uçlar ölçülmedi", () => {
    const spec = componentBodySpec({
      kind: "corridor", depthM: 1.2, depthKnown: true,
      footprint: { widthM: 1.5, lengthM: 6, x: 0, z: 0 },
    });
    const body = makeAssembledBody(spec);
    expect(childrenNamed(body, `${ASSEMBLED_NAME}-vault`).length).toBe(1);
    expect(body.userData.endsMeasured).toBe(false);
  });

  it("tek duvar ince panel olur ('tek yüz')", () => {
    const spec = componentBodySpec({
      kind: "wall", oneSided: true, depthM: 1.5, depthKnown: true,
      footprint: { widthM: 3, lengthM: 0.5, x: 0, z: 0 },
    });
    const body = makeAssembledBody(spec);
    expect(childrenNamed(body, `${ASSEMBLED_NAME}-panel`).length).toBe(1);
    expect(body.userData.oneSided).toBe(true);
  });
});
