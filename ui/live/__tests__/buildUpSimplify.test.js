/**
 * buildUpSimplify.test.js — 5 köşeli zarfı üç baskın köşeye indiren GÖLGE
 * adayının sınır testleri.
 *
 * Aday yalnız `options` ile çağrılır; üretim varsayılanı (katı zarf) ayrıca
 * test edilir. Bu dosya hiçbir canlı sahne/panel yolunu kullanmaz.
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

const cellsOf = (coords) => coords.map(([gx, gy]) => cellAt(gx, gy));

const scenePoint = (cell) => ({
  x: (cell.x - 0.5) * FRAME.widthM,
  z: (cell.y - 0.5) * FRAME.lengthM,
});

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

const run = (cells, options = {}) => buildUpProposals({
  detections: [detectionFor(cells)],
  cells,
  frame: FRAME,
  gridRes: RES,
  low: LOW,
  options,
});

/**
 * Raster döndürülmüş üçgen: hücre merkezlerinin dışbükey zarfı 5 köşe verir,
 * en büyük üçgen zarf alanının ~%84'ünü kapsar (kayıp ~%16).
 */
const ROTATED_TRIANGLE = [
  [3, 4], [3, 5], [3, 6],
  [4, 4], [4, 5], [4, 6],
  [5, 4], [5, 5],
  [6, 4], [6, 5],
  [7, 4], [8, 4],
];

const L_SHAPE = [
  [8, 8], [9, 8], [10, 8], [11, 8],
  [8, 9], [8, 10], [8, 11],
];

const U_SHAPE = [
  [8, 8], [9, 8], [10, 8], [11, 8],
  [8, 9], [11, 9],
  [8, 10], [11, 10],
];

const CUT_CORNER = [
  [8, 8], [9, 8], [10, 8], [11, 8],
  [8, 9], [9, 9], [10, 9],
  [8, 10], [9, 10],
];

describe("5 köşe sadeleştirme adayı", () => {
  it("döndürülmüş üçgende 5 zarfı 3 baskın köşeye indirir", () => {
    const out = run(cellsOf(ROTATED_TRIANGLE), { hullMode: "simplify", maxHullLoss: 0.2 });
    expect(out.proposals).toHaveLength(1);
    const proposal = out.proposals[0];
    expect(proposal.hullCorners).toBe(5);
    expect(proposal.hullUsed).toBe(3);
    expect(proposal.hullLoss).toBeLessThanOrEqual(0.2);
    expect(proposal.status).toBe("proposal");
    expect(proposal.measured).toBe(false);
  });

  it("L biçimini üçgene zorlayıp kapatmaz", () => {
    const out = run(cellsOf(L_SHAPE), { hullMode: "simplify", maxHullLoss: 0.2 });
    expect(out.proposals).toEqual([]);
  });

  it("U biçimini üçgene zorlayıp kapatmaz", () => {
    const out = run(cellsOf(U_SHAPE), { hullMode: "simplify", maxHullLoss: 0.2 });
    expect(out.proposals).toEqual([]);
  });

  it("kesik köşeyi üçgen varsayımıyla kapatmaz", () => {
    const out = run(cellsOf(CUT_CORNER), { hullMode: "simplify", maxHullLoss: 0.2 });
    expect(out.proposals).toEqual([]);
  });

  it("mevcut üç köşe kuralı değişmedi: varsayılan çağrı tüm biçimleri reddeder", () => {
    for (const fixture of [ROTATED_TRIANGLE, L_SHAPE, U_SHAPE, CUT_CORNER]) {
      const out = run(cellsOf(fixture));
      expect(out.proposals).toEqual([]);
    }
  });
});
