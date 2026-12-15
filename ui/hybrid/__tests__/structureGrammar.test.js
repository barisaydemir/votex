import { describe, expect, it } from "vitest";

import { GRAMMAR_LABELS, assemblyBodySpecs, componentBodySpec } from "../structureGrammar.js";

const ROOM = {
  kind: "room",
  closed: true,
  depthM: 2,
  depthKnown: true,
  footprint: { widthM: 8, lengthM: 8, x: 0, z: 0 },
};

describe("structureGrammar — kapanmış bileşen → tarif", () => {
  it("oda KAPALI prizma tarifi verir, tavan ölçülmedi der", () => {
    const spec = componentBodySpec(ROOM);
    expect(spec.bodyKind).toBe("roomPrism");
    expect(spec.closed).toBe(true);
    expect(spec.heightM).toBeCloseTo(2, 6);
    expect(spec.bottomM).toBeCloseTo(-2, 6);
    expect(spec.faces.floor.measured).toBe(true);
    expect(spec.faces.walls.measured).toBe(true);
    expect(spec.faces.ceiling.measured).toBe(false);
    expect(spec.labels).toContain(GRAMMAR_LABELS.ceiling);
    expect(spec.labels).toContain(GRAMMAR_LABELS.wallThickness);
  });

  it("duvar KALINLIĞI ölçülmez: null ve 'tek yüz' değil, panel kalınlıksız", () => {
    const spec = componentBodySpec(ROOM);
    expect(spec.wallThicknessM).toBeNull();
  });

  it("derinlik ölçülmemişse kapalı hacim KURMAZ", () => {
    const spec = componentBodySpec({ ...ROOM, depthM: null, depthKnown: false });
    expect(spec.bodyKind).toBe("planRing");
    expect(spec.closed).toBe(false);
    expect(spec.heightM).toBeNull();
    expect(spec.labels).toContain(GRAMMAR_LABELS.depth);
  });

  it("tek duvar ince panel + 'tek yüz' etiketi", () => {
    const spec = componentBodySpec({
      kind: "wall", oneSided: true, depthM: 1.5, depthKnown: true,
      footprint: { widthM: 3, lengthM: 0.5, x: 0, z: 0 },
    });
    expect(spec.bodyKind).toBe("wallPanel");
    expect(spec.oneSided).toBe(true);
    expect(spec.labels).toContain(GRAMMAR_LABELS.oneSide);
  });

  it("koridor D-süpürme, uçlar ölçülmedi", () => {
    const spec = componentBodySpec({
      kind: "corridor", depthM: 1.2, depthKnown: true,
      footprint: { widthM: 1.5, lengthM: 6, x: 0, z: 0 },
    });
    expect(spec.bodyKind).toBe("corridorSweep");
    expect(spec.endsMeasured).toBe(false);
    expect(spec.labels).toContain("uçlar ölçülmedi");
  });

  it("montaj sayacı kapalı bileşen sayısını TEK yerden verir", () => {
    const result = assemblyBodySpecs({
      components: [
        ROOM,
        { kind: "wall", depthM: 1, depthKnown: true, footprint: { widthM: 2, lengthM: 0.5, x: 2, z: 0 } },
      ],
    });
    expect(result.counts.closed).toBe(1);
    expect(result.counts.rooms).toBe(1);
    expect(result.counts.panels).toBe(1);
    expect(result.specs.length).toBe(2);
  });
});
