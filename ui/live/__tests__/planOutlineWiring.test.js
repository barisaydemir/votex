import { describe, expect, it } from "vitest";
import { planMapModel, planMapText, planOutlineSpots } from "../livePlanMap.js";

const FRAME = { widthM: 20, lengthM: 20 };
const ORIGIN = { x: 0, y: 0 };

function model(extra = {}) {
  return planMapModel({
    cells: [],
    gridRes: 20,
    frame: FRAME,
    origin: ORIGIN,
    ...extra,
  });
}

const trace = (scanX, scanY, widthM, lengthM) => ({
  scanX, scanY, widthM, lengthM, type: "trace",
});

describe("planMapModel — dikdörtgen plan", () => {
  it("tespit yoksa çizim yoktur, künye 'bina çizimi' yazmaz", () => {
    const map = model();
    expect(map.outline).toBeNull();
    expect(map.outlineText).toBe("");
    expect(planMapText(map)).not.toContain("bina ayak izi planı");
  });

  it("ölçülen kutu harita izdüşümünde 4 köşe + kılavuz üretir", () => {
    const map = model({ detections: [trace(10, 10, 4, 2)] });
    expect(map.outline).not.toBeNull();
    expect(map.outline.corners).toHaveLength(4);
    expect(map.outline.walls).toHaveLength(4);
    expect(map.outline.guides).toHaveLength(4);
    expect(map.outline.corners.every((c) => Number.isFinite(c.px) && Number.isFinite(c.py))).toBe(true);
    expect(map.outlineText).toContain("4 köşe");
  });

  it("kenar ölçüsü yalnız 1,5 m ve üstü kenara yazılır", () => {
    const map = model({ detections: [trace(10, 10, 4, 1)] });
    expect(map.outline.labels).toHaveLength(2);
    expect(map.outline.labels.every((l) => l.text.endsWith("m"))).toBe(true);
  });

  it("künye çizim satırını buluntu sayısıyla birlikte taşır", () => {
    const map = model({ detections: [trace(10, 10, 4, 2)] });
    const text = planMapText(map);
    expect(text).toContain("1 buluntu");
    expect(text).toContain("bina ayak izi planı (tespit): 4 köşe");
  });

  it("çerçeve yoksa çizim konumlanmaz (uydurma yerleşim yok)", () => {
    const outline = {
      ok: true,
      loop: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
      corners: [{ x: 0, y: 0, horizontalM: 1, verticalM: 1 }],
      segments: [{ orientation: "horizontal", lengthM: 1 }],
      guides: [],
    };
    expect(planOutlineSpots(outline, { bounds: null, layout: null })).toBeNull();
    expect(planOutlineSpots(null, { bounds: model().bounds, layout: model().layout })).toBeNull();
  });
});
