/**
 * buildUp.test.js — "ÜZERİNE İNŞA" saf geometri sözleşmesi.
 *
 * Sentetik maskelerle ölçülenler:
 *   - kontur köşeleri (dikdörtgen 4 dışbükey, L biçimi 1 içe dönük),
 *   - döndürülmüş minimum alanlı dikdörtgen,
 *   - dört köşesi destekli boşlukta öneri YOK,
 *   - üç köşesi destekli, dördüncü köşesi boşta olan boşlukta YALNIZ hayalet öneri,
 *   - L biçimi dikdörtgene KAPATILMAZ,
 *   - metal ve eşiği ölçülmemiş alan öneri üretmez.
 */

import { describe, expect, it } from "vitest";
import {
  BUILD_UP_LABEL,
  buildUpNoteText,
  buildUpProposals,
  expandRectangleToCellBounds,
  minimumAreaRectangle,
  traceMaskContour,
} from "../buildUp.js";

const FRAME = { widthM: 10, lengthM: 10 };
const RES = 20;

const cellAt = (gx, gy, magnetic = -20) => ({
  gx,
  gy,
  x: (gx + 0.5) / RES,
  y: (gy + 0.5) / RES,
  magnetic,
});

const cellsIn = (gx0, gx1, gy0, gy1, magnetic = -20) => {
  const out = [];
  for (let gy = gy0; gy <= gy1; gy += 1) {
    for (let gx = gx0; gx <= gx1; gx += 1) out.push(cellAt(gx, gy, magnetic));
  }
  return out;
};

/** Dörtgen boşluk: hücre merkezleri 4 × 2 m'lik kutunun içinde. */
const detection = {
  type: "void",
  x: 1,
  z: 0,
  y: -2,
  widthM: 4.2,
  lengthM: 2.2,
  depthKnown: true,
};

const low = { measured: true, threshold: -10 };

describe("traceMaskContour", () => {
  it("dolu dikdörtgende dört dışbükey köşe, içe dönük köşe yok", () => {
    const rect = [
      [1, 1, 1, 1],
      [1, 1, 1, 1],
      [1, 1, 1, 1],
    ];
    const out = traceMaskContour(rect);
    expect(out.loops).toHaveLength(1);
    expect(out.loops[0].points).toHaveLength(4);
    expect(out.loops[0].convex).toBe(4);
    expect(out.loops[0].concave).toBe(0);
  });

  it("L biçiminde içe dönük köşe sayılır — dikdörtgene kapatma sinyali", () => {
    const lShape = [
      [1, 1, 0, 0],
      [1, 1, 0, 0],
      [1, 1, 1, 1],
      [1, 1, 1, 1],
    ];
    const out = traceMaskContour(lShape);
    expect(out.loops).toHaveLength(1);
    expect(out.loops[0].convex).toBeGreaterThanOrEqual(5);
    expect(out.loops[0].concave).toBeGreaterThanOrEqual(1);
  });

  it("boş/geçersiz maskede halka üretmez", () => {
    expect(traceMaskContour([]).loops).toEqual([]);
    expect(traceMaskContour([[], []]).loops).toEqual([]);
  });
});

describe("minimumAreaRectangle", () => {
  it("döndürülmüş dikdörtgenin dört köşesini ve alanını verir", () => {
    const points = [
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 4, z: 1 },
      { x: 2, z: 1 },
    ];
    const rect = minimumAreaRectangle(points);
    expect(rect).toBeTruthy();
    expect(rect.corners).toHaveLength(4);
    expect(rect.area).toBeGreaterThan(3.4);
    expect(rect.area).toBeLessThan(3.8);
  });
});

describe("expandRectangleToCellBounds", () => {
  it("köşeleri yarım hücre dışa taşır; ölçü hücre sınırına oturur", () => {
    const rect = minimumAreaRectangle([
      { x: 0, z: 0 },
      { x: 1, z: 0 },
      { x: 1, z: 0.5 },
      { x: 0, z: 0.5 },
    ]);
    const expanded = expandRectangleToCellBounds(rect, { stepX: 0.5, stepZ: 0.5 });
    expect(expanded.cellPadded).toBe(true);
    expect(expanded.widthM).toBeCloseTo(1.5, 2);
    expect(expanded.lengthM).toBeCloseTo(1, 2);
    expect(Math.min(...expanded.corners.map((p) => p.x))).toBeCloseTo(-0.25, 2);
    expect(Math.max(...expanded.corners.map((p) => p.x))).toBeCloseTo(1.25, 2);
  });

  it("döndürülmüş dikdörtgende yarım hücre payını yerel eksene uygular", () => {
    const angle = (32 * Math.PI) / 180;
    const local = [
      { u: -1, v: -0.5 },
      { u: 1, v: -0.5 },
      { u: 1, v: 0.5 },
      { u: -1, v: 0.5 },
    ];
    const points = local.map(({ u, v }) => ({
      x: u * Math.cos(angle) - v * Math.sin(angle),
      z: u * Math.sin(angle) + v * Math.cos(angle),
    }));
    const rect = minimumAreaRectangle(points);
    const expanded = expandRectangleToCellBounds(rect, { stepX: 0.5, stepZ: 0.5 });
    const theta = (rect.angleDeg * Math.PI) / 180;
    const ux = Math.cos(theta);
    const uz = Math.sin(theta);
    const vx = -uz;
    const vz = ux;
    const padU = 0.5 * (Math.abs(ux) * 0.5 + Math.abs(uz) * 0.5);
    const padV = 0.5 * (Math.abs(vx) * 0.5 + Math.abs(vz) * 0.5);
    const center = rect.corners.reduce(
      (sum, corner) => ({ x: sum.x + corner.x / 4, z: sum.z + corner.z / 4 }),
      { x: 0, z: 0 },
    );
    expect(expanded.widthM).toBeCloseTo(rect.widthM + 2 * padU, 2);
    expect(expanded.lengthM).toBeCloseTo(rect.lengthM + 2 * padV, 2);
    for (const corner of expanded.corners) {
      const du = (corner.x - center.x) * ux + (corner.z - center.z) * uz;
      const dv = (corner.x - center.x) * vx + (corner.z - center.z) * vz;
      expect(Math.abs(du)).toBeCloseTo(rect.widthM / 2 + padU, 2);
      expect(Math.abs(dv)).toBeCloseTo(rect.lengthM / 2 + padV, 2);
    }
  });
});

describe("buildUpProposals", () => {
  it("dört köşesi de ölçülmüş boşlukta öneri üretmez", () => {
    const out = buildUpProposals({
      detections: [detection],
      cells: cellsIn(8, 15, 8, 11),
      frame: FRAME,
      gridRes: RES,
      low,
    });
    expect(out.proposals).toEqual([]);
    expect(out.note).toContain("dört köşe tamamlanmış");
  });

  it("üç köşesi destekli, dördüncü köşesi boşta olan boşluğu hayalet öneri yapar", () => {
    // Sağ üst köşesi eksik üçgen: üç köşe ölçülmüş, dördüncü köşe boşta.
    const cells = cellsIn(8, 15, 8, 11).filter((cell) => (
      (cell.gx - 8) / 7 + (cell.gy - 8) / 3 <= 1
    ));
    const out = buildUpProposals({
      detections: [detection],
      cells,
      frame: FRAME,
      gridRes: RES,
      low,
    });
    expect(out.proposals).toHaveLength(1);
    const proposal = out.proposals[0];
    expect(proposal.status).toBe("proposal");
    expect(proposal.measured).toBe(false);
    expect(proposal.label).toBe(BUILD_UP_LABEL);
    expect(proposal.measuredCorners).toHaveLength(3);
    expect(proposal.corners).toHaveLength(4);
    // Hücre merkezleri 3,5 × 1,5 m; yarım hücre (0,25 m) iki yana → 4 × 2 m.
    expect(proposal.widthM).toBeCloseTo(4, 2);
    expect(proposal.lengthM).toBeCloseTo(2, 2);
    expect(proposal.cellPadded).toBe(true);
    expect(proposal.missingCorner.x).toBeCloseTo(3, 2);
    expect(proposal.missingCorner.z).toBeCloseTo(1, 2);
    expect(proposal.text).toContain("3 köşe ölçüldü");
  });

  it("diagnostics açıkken taranan boşluğun kapısını yazar", () => {
    const cells = cellsIn(8, 15, 8, 11).filter((cell) => (
      (cell.gx - 8) / 7 + (cell.gy - 8) / 3 <= 1
    ));
    const out = buildUpProposals({
      detections: [detection],
      cells,
      frame: FRAME,
      gridRes: RES,
      low,
      diagnostics: true,
    });
    expect(out.diagnostics).toHaveLength(1);
    expect(out.diagnostics[0]).toMatchObject({
      index: 0,
      lowCells: 17,
      supported: 3,
      reason: "öneri",
    });
  });

  it("L biçimini dikdörtgene kapatmaz", () => {
    const cells = cellsIn(8, 15, 8, 11).filter((cell) => !(cell.gx >= 12 && cell.gy >= 10));
    const out = buildUpProposals({
      detections: [detection],
      cells,
      frame: FRAME,
      gridRes: RES,
      low,
    });
    expect(out.proposals).toEqual([]);
  });

  it("metal tespitini ve eşiği ölçülmemiş alanı öneriye sokmaz", () => {
    const cells = cellsIn(8, 15, 8, 11).filter((cell) => !(cell.gx >= 14 && cell.gy >= 10));
    const metal = buildUpProposals({
      detections: [{ ...detection, type: "metal" }],
      cells,
      frame: FRAME,
      gridRes: RES,
      low,
    });
    expect(metal.proposals).toEqual([]);

    const unmeasured = buildUpProposals({
      detections: [detection],
      cells,
      frame: FRAME,
      gridRes: RES,
      low: { measured: false, threshold: null },
    });
    expect(unmeasured.proposals).toEqual([]);
    expect(unmeasured.note).toContain("eşiği ölçülmedi");
    expect(unmeasured.note).toContain("inşa önerisi yok");
  });

  it("not metni sayıyı ve ölçüm olmadığını söyler", () => {
    expect(buildUpNoteText({ proposals: [{}, {}] })).toContain("2 dördüncü köşe");
    expect(buildUpNoteText({ proposals: [], note: "sebep" })).toBe("sebep");
  });
});
