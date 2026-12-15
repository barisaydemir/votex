import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { buildDataGrid } from "../dataGrid.js";
import {
  VECTOR_EDGE_GYRO_NOTE,
  disabledVectorEdges,
  vectorEdgeGaps,
  vectorEdgeSegments,
  vectorEdgeStrengths,
  vectorEdgeSummaryText,
  VECTOR_EDGE_MIN_CELLS,
} from "../vectorEdges.js";

function gridWithBoundary(res = 9) {
  const cells = [];
  for (let gy = 0; gy < res; gy++) {
    for (let gx = 0; gx < res; gx++) {
      // x = 4 sınırı: sol taraf 0, sağ taraf 100 nT vektör.
      const bx = gx < 4 ? 0 : 100;
      cells.push({
        gx,
        gy,
        x: (gx + 0.5) / res,
        y: (gy + 0.5) / res,
        magnetic: Math.hypot(bx, 20, 5),
        mag: [bx, 20, 5],
      });
    }
  }
  return { cells, res };
}

describe("vectorEdges — boşluk kenarı bx/by/bz değişiminden", () => {
  it("bağlı kenar gruplarını metre boyutuyla verir; çerçeve yoksa boyut null", () => {
    const edge = new Set(["4,0", "4,1", "4,2", "7,6"]);
    const withFrame = vectorEdgeGaps(edge, { gridRes: 9, frame: { widthM: 9, lengthM: 9 } });
    expect(withFrame.map((g) => g.cells).sort((a, b) => a - b)).toEqual([1, 3]);
    const three = withFrame.find((g) => g.cells === 3);
    expect(three.widthM).toBe(1);
    expect(three.lengthM).toBe(3);
    const noFrame = vectorEdgeGaps(edge, { gridRes: 9 });
    expect(noFrame.every((g) => g.widthM === null && g.lengthM === null)).toBe(true);
  });

  it("vektör sınırında kenar hücreleri ve segment üretir", () => {
    const { cells, res } = gridWithBoundary();
    const field = vectorEdgeStrengths(cells, { gridRes: res });
    expect(field.vectorCells).toBe(res * res);
    // Sınırın iki yanındaki sütunlarda değişim yüksektir.
    expect(field.strengths.get("3,4")).toBeGreaterThan(0);
    expect(field.strengths.get("4,4")).toBeGreaterThan(0);
    const out = vectorEdgeSegments(cells, { gridRes: res });
    expect(out.edgeCells).toBeGreaterThanOrEqual(VECTOR_EDGE_MIN_CELLS);
    expect(out.segments.length).toBeGreaterThan(0);
    // Segmentler normalize hücre uzayında ve sınır civarında.
    for (const s of out.segments) {
      expect(s.x1).toBeGreaterThanOrEqual(0);
      expect(s.x1).toBeLessThanOrEqual(1);
      expect(s.y1).toBeGreaterThanOrEqual(0);
      expect(s.y1).toBeLessThanOrEqual(1);
    }
  });

  it("düz vektör alanında boşluk konturu yalnız dış sınırdır", () => {
    const res = 6;
    const cells = [];
    for (let gy = 0; gy < res; gy++) {
      for (let gx = 0; gx < res; gx++) {
        cells.push({ gx, gy, magnetic: 10, mag: [1, 2, 3] });
      }
    }
    const out = vectorEdgeSegments(cells, { gridRes: res });
    expect(out.edgeCells).toBe(res * res);
    // Tüm hücreler vektörlü: iç komşular yok, yalnız dış çevre çizilir (4·res).
    expect(out.segments).toHaveLength(4 * res);
  });

  it("bx/by/bz yoksa kenar uydurmaz", () => {
    const res = 6;
    const cells = [];
    for (let gy = 0; gy < res; gy++) {
      for (let gx = 0; gx < res; gx++) {
        cells.push({ gx, gy, magnetic: gx < 3 ? 1 : 50 });
      }
    }
    const out = vectorEdgeSegments(cells, { gridRes: res });
    expect(out.vectorCells).toBe(0);
    expect(out.segments).toEqual([]);
  });

  it("buildDataGrid vektör bileşenlerini hücrede ortalar", () => {
    const points = [
      { x: 0.1, y: 0.1, magnetic: 10, mag: [1, 2, 3] },
      { x: 0.11, y: 0.1, magnetic: 20, mag: [3, 4, 5] },
      { x: 0.9, y: 0.9, magnetic: 30, mag: [7, 8, 9] },
    ];
    const grid = buildDataGrid({ points, frame: { widthM: 1, lengthM: 1 }, gridRes: 10 });
    const left = grid.cells.find((c) => c.gx === 1 && c.gy === 1);
    expect(left.mag).toEqual([2, 3, 4]);
    expect(left).not.toHaveProperty("vector");
  });

  it("durum satırı sayısı TEK kaynaktan ve 0 açıkça yazılır", () => {
    expect(vectorEdgeSummaryText(null)).toBe("");
    expect(vectorEdgeSummaryText({ vectorCells: 0 })).toContain("bx/by/bz eşlenmemiş");
    expect(vectorEdgeSummaryText({ vectorCells: 10, edgeCells: 0, segments: [] })).toBe("boşluk kenarı: 0");
    expect(vectorEdgeSummaryText({ vectorCells: 10, edgeCells: 4, segments: [1, 2, 3] }))
      .toBe("boşluk kenarı: 4 hücre · 3 çizgi");
  });
});

/**
 * PROTON'da bx/by/bz = #4–#6 JİROSKOP (2026-12-15 ölçüldü): canlı yüzey kenarı
 * bu vektörden KURMAZ; durum satırı "kapalı (sebep)" yazar.
 */
describe("vectorEdges — jiroskop kapısı (canlı yüzey)", () => {
  it("kapalı sonuç aynı biçimde, sebebi satıra yazılır", () => {
    const off = disabledVectorEdges();
    expect(off).toMatchObject({ segments: [], edgeCells: 0, vectorCells: 0, gaps: [] });
    expect(vectorEdgeSummaryText(off)).toBe(`boşluk kenarı: kapalı (${VECTOR_EDGE_GYRO_NOTE})`);
  });

  it("canlı yüzey vectorEdgeSegments'i çağırmaz", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "..", "..", "live", "liveSurface.js"), "utf8");
    expect(src).not.toContain("vectorEdgeSegments(");
    expect(src).toContain("disabledVectorEdges()");
    // Boşluk kutuları fark kenarından (`diffVoid`) gelir.
    expect(src).toContain("diffVoidSceneGaps(surface.diffVoid");
  });

  it("oynatma kaydın ham satır boşluklarını yüzeye geçirir", () => {
    const panel = fs.readFileSync(path.resolve(__dirname, "..", "..", "live", "livePanel.js"), "utf8");
    expect(panel).toContain("panel.recording.diffVoid = decoded.diffVoid");
    expect(panel).toContain("diffVoid: recording.diffVoid");
    expect(panel).toContain("diffVoid: spec?.diffVoid");
    // Canlı tur: adım izinin ham satır boşlukları (`deviceLink.deviceDiffVoid`).
    expect(panel).toContain("diffVoid: deviceDiffVoid()");
  });
});
