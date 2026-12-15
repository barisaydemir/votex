import { describe, expect, it } from "vitest";
import {
  BUILDING_OUTLINE_NOTE,
  buildingOutlineText,
  detectionRects,
  outlineCellStep,
  planBuildingOutline,
  rasterizeRects,
  structureFootprintRects,
} from "../buildingCorners.js";

const box = (scanX, scanY, widthM, lengthM, type = "trace") => ({
  scanX, scanY, widthM, lengthM, type,
});

describe("detectionRects", () => {
  it("konum ve iki kenar ölçüsü olan tespiti kutuya çevirir", () => {
    const rects = detectionRects([box(4, 6, 2, 3)]);
    expect(rects).toHaveLength(1);
    expect(rects[0]).toMatchObject({ x0: 3, x1: 5, y0: 4.5, y1: 7.5, widthM: 2, lengthM: 3 });
  });

  it("eksik ölçüyü 0 saymaz — kutu doğmaz", () => {
    expect(detectionRects([box(4, 6, 2, null)])).toHaveLength(0);
    expect(detectionRects([{ scanX: 1, scanY: 2, widthM: 0, lengthM: 3 }])).toHaveLength(0);
    expect(detectionRects([{ x: 1, z: 2, widthM: 2, lengthM: 2 }])).toHaveLength(0);
  });

  it("tür süzgeci: yalnız istenen türler çizilir", () => {
    const list = [box(0, 0, 2, 2, "void"), box(5, 0, 2, 2, "trace")];
    expect(detectionRects(list, { types: ["void"] })).toHaveLength(1);
    expect(detectionRects(list)).toHaveLength(2);
  });
});

describe("rasterizeRects / outlineCellStep", () => {
  it("ölçülen hücre adımını olduğu gibi kullanır", () => {
    const rects = detectionRects([box(0, 0, 4, 4)]);
    expect(outlineCellStep(rects, 0.5)).toEqual({ cellM: 0.5, source: "measured" });
    const grid = rasterizeRects(rects, 0.5);
    expect(grid).toMatchObject({ cellM: 0.5, cols: 8, rows: 8 });
    expect(grid.mask.reduce((sum, cell) => sum + cell, 0)).toBe(64);
  });

  it("adım okunamazsa kutunun en küçük kenarından türetir ve kaynağı yazar", () => {
    const rects = detectionRects([box(0, 0, 4, 2)]);
    expect(outlineCellStep(rects, null)).toEqual({ cellM: 2, source: "rects" });
    expect(planBuildingOutline([box(0, 0, 4, 2)], { cellM: null }).resolutionSource).toBe("rects");
  });

  it("ızgara sınırını aşan çerçevede çizim yapmaz (kırpılmış harita yok)", () => {
    const rects = detectionRects([box(0, 0, 4000, 2)]);
    expect(rasterizeRects(rects, 0.01)).toBeNull();
  });
});

describe("planBuildingOutline", () => {
  it("tek kutu: 4 köşe, 2 yatay + 2 dikey duvar, kapalı halka", () => {
    const plan = planBuildingOutline([box(0, 0, 6, 4)], { cellM: 0.5 });
    expect(plan.ok).toBe(true);
    expect(plan.closed).toBe(true);
    expect(plan.corners).toHaveLength(4);
    expect(plan.walls).toEqual({ horizontal: 2, vertical: 2 });
    expect(plan.widthM).toBe(6);
    expect(plan.lengthM).toBe(4);
  });

  it("L biçimli iki kutu tek halka olur: 6 köşe, 3 yatay + 3 dikey duvar", () => {
    const plan = planBuildingOutline([box(0, 0, 4, 2), box(-1, 1, 2, 4)], { cellM: 0.5 });
    expect(plan.ok).toBe(true);
    expect(plan.loops).toHaveLength(1);
    expect(plan.corners).toHaveLength(6);
    expect(plan.walls).toEqual({ horizontal: 3, vertical: 3 });
    expect(plan.widthM).toBe(4);
    expect(plan.lengthM).toBe(4);
  });

  it("değen kutular tek gövdede birleşir (örtüşme çift duvar üretmez)", () => {
    const plan = planBuildingOutline([box(0, 0, 4, 4), box(2, 0, 4, 4)], { cellM: 0.5 });
    expect(plan.loops).toHaveLength(1);
    expect(plan.corners).toHaveLength(4);
    expect(plan.widthM).toBe(6);
  });

  it("ayrı kutular ayrı halka olur; en büyük halka çizilir", () => {
    const plan = planBuildingOutline([box(0, 0, 2, 2), box(8, 0, 6, 3)], { cellM: 0.5 });
    expect(plan.ok).toBe(true);
    expect(plan.loops).toHaveLength(2);
    expect(plan.widthM).toBe(6);
    expect(plan.lengthM).toBe(3);
  });

  it("kılavuzlar köşelerin yatay/dikey uzatmalarıdır (tek kutu → 4)", () => {
    const plan = planBuildingOutline([box(0, 0, 6, 4)], { cellM: 0.5 });
    expect(plan.guides).toHaveLength(4);
    expect(plan.guides.filter((g) => g.orientation === "vertical")).toHaveLength(2);
    expect(plan.guides.filter((g) => g.orientation === "horizontal")).toHaveLength(2);
    // Kılavuz köşenin kendisinden geçer ve halkadan uzundur.
    expect(plan.guides.every((g) => Number.isFinite(g.x1) && Number.isFinite(g.y2))).toBe(true);
  });

  it("kenar ölçüleri halka kenarlarıyla aynıdır", () => {
    const plan = planBuildingOutline([box(0, 0, 6, 4)], { cellM: 0.5 });
    const lengths = plan.segments.map((s) => s.lengthM).sort((a, b) => a - b);
    expect(lengths).toEqual([4, 4, 6, 6]);
  });

  it("kutu yoksa çizim yoktur ve sebep yazılır", () => {
    const plan = planBuildingOutline([]);
    expect(plan.ok).toBe(false);
    expect(plan.corners).toEqual([]);
    expect(plan.note).toContain("ölçülen ayak izi");
    expect(planBuildingOutline().ok).toBe(false);
  });

  it("konum değişince köşe koordinatları da değişir (uydurma sabit yok)", () => {
    const a = planBuildingOutline([box(0, 0, 4, 4)], { cellM: 0.5 });
    const b = planBuildingOutline([box(10, 10, 4, 4)], { cellM: 0.5 });
    expect(a.corners[0].x).not.toBe(b.corners[0].x);
    expect(b.corners.every((c) => c.x > 6 && c.y > 6)).toBe(true);
  });

  it("aynı girdi aynı çizimi verir (deterministik)", () => {
    const input = [box(0, 0, 4, 2), box(-1, 1, 2, 4)];
    expect(planBuildingOutline(input, { cellM: 0.5 })).toEqual(planBuildingOutline(input, { cellM: 0.5 }));
  });
});

describe("buildingOutlineText", () => {
  it("köşe/duvar/halka/ölçü satırını tek yerden yazar", () => {
    const plan = planBuildingOutline([box(0, 0, 6, 4)], { cellM: 0.5 });
    // Kaynak etiketi satırda: "tespit" = ham kutu yolu (iz şeridi bina değildir).
    expect(buildingOutlineText(plan)).toBe(
      "bina ayak izi planı (tespit): 4 köşe · 2 dikey + 2 yatay duvar · kapalı halka · 6,0 × 4,0 m",
    );
    expect(buildingOutlineText(plan)).toContain("kapalı halka");
  });

  it("çizim yoksa boş dize (0 köşe yazılmaz)", () => {
    expect(buildingOutlineText(null)).toBe("");
    expect(buildingOutlineText(planBuildingOutline([]))).toBe("");
  });

  it("not yapı doğrulaması olmadığını söyler", () => {
    expect(BUILDING_OUTLINE_NOTE).toContain("yapı doğrulaması değildir");
    expect(planBuildingOutline([box(0, 0, 2, 2)], { cellM: 0.5 }).note).toBe(BUILDING_OUTLINE_NOTE);
  });

  it("kaynak etiketi montaj/birleşik gövde/tespit arasında ayrım yapar", () => {
    const frame = { widthM: 30, lengthM: 30 };
    const origin = { x: 20, y: 20 };
    const structure = structureFootprintRects({
      assembly: { specs: [{ componentKind: "room", footprint: { x: 0, z: 0, widthM: 6, lengthM: 4 } }] },
      frame,
      origin,
    });
    const plan = planBuildingOutline([], { cellM: 1, rects: structure.rects, source: structure.source });
    expect(buildingOutlineText(plan)).toContain("bina ayak izi planı (montaj)");
    expect(plan.source).toBe("assembly");
  });
});

describe("structureFootprintRects", () => {
  const frame = { widthM: 30, lengthM: 30 };
  const origin = { x: 20, y: 20 };

  it("montaj ayak izini saha metrelerine çevirir (gövde konumuyla aynı sözleşme)", () => {
    const out = structureFootprintRects({
      assembly: {
        specs: [{ componentKind: "corridor", footprint: { x: -9.5, z: -6, widthM: 5, lengthM: 18 } }],
      },
      frame,
      origin,
    });
    expect(out.source).toBe("assembly");
    expect(out.rects).toHaveLength(1);
    expect(out.rects[0]).toMatchObject({ cx: 25.5, cy: 29, x0: 23, x1: 28, y0: 20, y1: 38 });
  });

  it("montaj yoksa birleşik gövdeye, o da yoksa boş döner", () => {
    const body = structureFootprintRects({
      bodies: [{ merged: true, x: 0, z: 0, widthM: 4, lengthM: 6 }],
      assembly: { specs: [] },
      frame,
      origin,
    });
    expect(body.source).toBe("bodies");
    expect(body.rects).toHaveLength(1);
    expect(structureFootprintRects({ bodies: [], frame, origin })).toEqual({ rects: [], source: null });
  });

  it("çerçeve/origin okunamazsa kutu uydurmaz", () => {
    const spec = { specs: [{ componentKind: "room", footprint: { x: 0, z: 0, widthM: 4, lengthM: 4 } }] };
    expect(structureFootprintRects({ assembly: spec, frame, origin: null })).toEqual({ rects: [], source: null });
    expect(structureFootprintRects({ assembly: spec, frame: null, origin })).toEqual({ rects: [], source: null });
  });

  it("montaj varken tespit kutuları KULLANILMAZ (iz şeridi binayı temsil etmez)", () => {
    const detections = [box(21.5, 20, 3, 30)];
    const structure = structureFootprintRects({
      assembly: {
        specs: [{ componentKind: "corridor", footprint: { x: 0, z: 0, widthM: 5, lengthM: 18 } }],
      },
      frame,
      origin,
    });
    const plan = planBuildingOutline(detections, {
      cellM: 1,
      rects: structure.rects,
      source: structure.source,
    });
    expect(plan.widthM).toBe(5);
    expect(plan.lengthM).toBe(18);
    expect(plan.corners).toHaveLength(4);
  });
});
