/**
 * buildUpCandidate.test.js — maske alt sınırını tespit kümesine bağlayan
 * GÖLGE adayının küçük şekillerde ne yaptığını ölçer.
 *
 * Üretim varsayılanı DEĞİŞMEZ: `buildUpProposals` bu testte açıkça
 * `options.maskFromDetection` alır; canlı panel bu seçeneği vermez.
 */

import { describe, expect, it } from "vitest";

import { buildUpProposals } from "../buildUp.js";

const FRAME = { widthM: 10, lengthM: 10 };
const RES = 20;
const STEP = FRAME.widthM / RES;
const LOW = { measured: true, threshold: 0 };

const cellAt = (gx, gy) => ({
  gx,
  gy,
  x: (gx + 0.5) / RES,
  y: (gy + 0.5) / RES,
  magnetic: -20,
  nT: -20,
});

const shape = (points) => points.map(([gx, gy]) => cellAt(gx, gy));

const scenePoint = (cell) => ({
  x: (cell.x - 0.5) * FRAME.widthM,
  z: (cell.y - 0.5) * FRAME.lengthM,
});

/** Hücre kümesini kapsayan, bir hücre paylı tespit kutusu. */
const detectionFor = (cells) => {
  const points = cells.map(scenePoint);
  const xs = points.map((point) => point.x);
  const zs = points.map((point) => point.z);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  return {
    type: "void",
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    y: -2,
    widthM: x1 - x0 + STEP,
    lengthM: z1 - z0 + STEP,
    area: cells.length,
    depthKnown: true,
  };
};

const candidate = (cells, cornerRadiusCells = 1.5) => buildUpProposals({
  detections: [detectionFor(cells)],
  cells,
  frame: FRAME,
  gridRes: RES,
  low: LOW,
  options: {
    minCells: 6,
    maskFromDetection: true,
    connectivity: 8,
    cornerRadiusCells,
  },
});

describe("tespit kümesine bağlı maske adayı — küçük şekil riski", () => {
  it("üretim varsayılanı değişmedi: seçenek yokken 3 hücreli L öneri üretmez", () => {
    const cells = shape([[8, 8], [9, 8], [8, 9]]);
    const out = buildUpProposals({
      detections: [detectionFor(cells)],
      cells,
      frame: FRAME,
      gridRes: RES,
      low: LOW,
    });
    expect(out.proposals).toEqual([]);
  });

  it("3 hücreli L'yi üç köşe olarak değerlendirir; bu en küçük adaydır", () => {
    const out = candidate(shape([[8, 8], [9, 8], [8, 9]]));
    expect(out.proposals).toHaveLength(1);
    expect(out.proposals[0].status).toBe("proposal");
    expect(out.proposals[0].measured).toBe(false);
    expect(out.proposals[0].missingCorner).toEqual({ x: 0, z: 0 });
  });

  it("düz çizgiyi dikdörtgene çevirmez", () => {
    const out = candidate(shape([[8, 8], [9, 8], [10, 8]]));
    expect(out.proposals).toEqual([]);
  });

  it("artı biçimini dört köşeli olduğu için kapatmaz", () => {
    const out = candidate(shape([[9, 8], [8, 9], [9, 9], [10, 9], [9, 10]]));
    expect(out.proposals).toEqual([]);
  });

  it("birbirinden kopuk üç hücreyi gürültü olarak eler", () => {
    const out = candidate(shape([[7, 7], [10, 10], [13, 7]]));
    expect(out.proposals).toEqual([]);
  });
});
