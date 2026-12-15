/**
 * shaftType.test.js — DİKEY YAPI (kuyu) sınıfı: kapı, sınıf, gövde, satır.
 *
 * Sınanan sözleşme:
 *  - Halka ölçümü kümenin kutusunun DIŞINI okur; ölçü yoksa iddia yok.
 *  - Kuyu üç kanıtın birlikte geçmesini ister: ağız bandı + halka + derinlik.
 *  - Ölçü bandı kendi sayısını yazmaz: uygulamanın mevcut bantlarından türer.
 *  - Gövde YÜZEYDEN aşağı inen silindirdir; boy ÖLÇÜLEN derinliktir.
 *  - Satır etiketi ve sınıf sözcüğü tek sözlükten gelir.
 */

import { describe, expect, it } from "vitest";

import { ringCoverage, shaftGate } from "../shaftGate.js";
import { WALL_MIN_COVERAGE, classifyCluster } from "../structureTiers.js";
import { SHAPE_BANDS, SHAPE_LABELS, classifyObjectShape } from "../objectShape.js";
import { DETECTION_CLASS_WORDS, detectionClaim } from "../detectionClass.js";
import { OBJECT_COUNT_WORDS, objectRow } from "../objectSummary.js";
import { STRUCTURE_COLORS, buildStructureMesh } from "../structureMeshes.js";

const STATS = { mean: 100, std: 10 };
const RES = 10;

/** 10×10 ızgara: ağız düşük, halka yüksek, gerisi taban. */
function shaftGrid({ mouth = 50, ring = 300, base = 100, ringOn = true } = {}) {
  const cells = [];
  for (let gy = 0; gy < RES; gy += 1) {
    for (let gx = 0; gx < RES; gx += 1) {
      const inMouth = gx >= 4 && gx <= 5 && gy >= 4 && gy <= 5;
      const onRing = gx >= 3 && gx <= 6 && gy >= 3 && gy <= 6 && !inMouth;
      cells.push({
        gx,
        gy,
        x: (gx + 0.5) / RES,
        y: (gy + 0.5) / RES,
        magnetic: inMouth ? mouth : (onRing && ringOn ? ring : base),
      });
    }
  }
  return cells;
}

// Küme kutusu HÜCRE MERKEZLERİNDEN okunur (üretimde `cluster.minX/maxX` öyle):
// gx 4..5 → x 0,45..0,55.
const CLUSTER = {
  minX: 4.5 / RES,
  maxX: 5.5 / RES,
  minY: 4.5 / RES,
  maxY: 5.5 / RES,
};

describe("shaftGate — dikey yapı kanıtı", () => {
  it("ağız halkası: dört yan kapalı ve kapsam 1", () => {
    const ring = ringCoverage({ cells: shaftGrid(), cluster: CLUSTER, gridRes: RES, stats: STATS, seedZ: 1.75 });
    expect(ring.measured).toBe(true);
    expect(ring.sides).toBe(4);
    expect(ring.coverage).toBe(1);
    expect(ring.why).toContain("ağız halkası");
  });

  it("halka yoksa ölçüm 0 kapsam verir (iddia edilmez)", () => {
    const ring = ringCoverage({
      cells: shaftGrid({ ringOn: false }),
      cluster: CLUSTER,
      gridRes: RES,
      stats: STATS,
      seedZ: 1.75,
    });
    expect(ring.measured).toBe(true);
    expect(ring.highCells).toBe(0);
    expect(ring.sides).toBe(0);
    expect(ring.coverage).toBe(0);
  });

  it("ızgara yoksa kapı ölçülemedi der", () => {
    const ring = ringCoverage({ cells: [], cluster: CLUSTER, gridRes: 0, stats: STATS });
    expect(ring.measured).toBe(false);
    expect(ring.why).toContain("ölçülmedi");
  });

  it("iki kanıt birlikte: ağız bandı + kapalı halka → ok", () => {
    const ring = ringCoverage({ cells: shaftGrid(), cluster: CLUSTER, gridRes: RES, stats: STATS, seedZ: 1.75 });
    const gate = shaftGate({
      footprint: { widthM: 1.2, lengthM: 1.2 },
      ring,
      depth: 8,
      depthKnown: true,
      referenceDepthM: 5,
    });
    expect(gate.band).toBe(true);
    expect(gate.ringOk).toBe(true);
    expect(gate.ok).toBe(true);
    expect(gate.why).toContain("dikey yapı");
  });

  it("derinlik ÖLÇÜLÜR ama KAPI DEĞİLDİR (güçlü düşük modelde sığ çıkar)", () => {
    const ring = ringCoverage({ cells: shaftGrid(), cluster: CLUSTER, gridRes: RES, stats: STATS, seedZ: 1.75 });
    const gate = shaftGate({
      footprint: { widthM: 1.2, lengthM: 1.2 },
      ring,
      depth: 2,
      depthKnown: true,
      referenceDepthM: 5,
    });
    expect(gate.ok).toBe(true);
    expect(gate.depthGate.ok).toBe(false);
    expect(gate.why).toContain("kapı değil");
  });

  it("uzun/ince küme kuyu DEĞİL (ağız bandı)", () => {
    const ring = ringCoverage({ cells: shaftGrid(), cluster: CLUSTER, gridRes: RES, stats: STATS, seedZ: 1.75 });
    const gate = shaftGate({
      footprint: { widthM: 1.2, lengthM: 6 },
      ring,
      depth: 8,
      depthKnown: true,
      referenceDepthM: 5,
    });
    expect(gate.band).toBe(false);
    expect(gate.ok).toBe(false);
  });

  it("halkası kapalı olmayan küme kuyu DEĞİL", () => {
    const ring = ringCoverage({
      cells: shaftGrid({ ringOn: false }),
      cluster: CLUSTER,
      gridRes: RES,
      stats: STATS,
      seedZ: 1.75,
    });
    const gate = shaftGate({
      footprint: { widthM: 1.2, lengthM: 1.2 },
      ring,
      depth: 8,
      depthKnown: true,
      referenceDepthM: 5,
    });
    expect(gate.ringOk).toBe(false);
    expect(gate.ok).toBe(false);
    expect(gate.why).toContain("halka");
  });
});

describe("kuyu sınıfı — sözlük ve bant", () => {
  it("ölçü bandı uygulamanın mevcut bantlarından türer (yeni sayı yok)", () => {
    expect(SHAPE_BANDS.shaft.sizeMin).toBe(SHAPE_BANDS.jar.sizeMin);
    expect(SHAPE_BANDS.shaft.sizeMax).toBe(SHAPE_BANDS.tombRoom.minBoth);
    expect(SHAPE_BANDS.shaft.maxAspect).toBe(SHAPE_BANDS.jar.maxAspect);
  });

  it("classifyCluster: kanıt varsa shaft, yoksa eski yol", () => {
    const base = { sign: -1, aspect: 1.1, area: 9, shortM: 1.2, longM: 1.3 };
    expect(classifyCluster({ ...base, shaft: { ok: true } })).toBe("shaft");
    expect(classifyCluster({ ...base, shaft: { ok: false } })).not.toBe("shaft");
    expect(classifyCluster({ ...base, shaft: null })).not.toBe("shaft");
  });

  it("şekil sınıflandırması kuyu ağzını doğrular, bandı ezmez", () => {
    const inBand = classifyObjectShape({ type: "shaft", widthM: 1.2, lengthM: 1.2 });
    expect(inBand.shape).toBe("shaft");
    expect(inBand.label).toBe(SHAPE_LABELS.shaft);
    expect(inBand.inBand).toBe(true);
    const outBand = classifyObjectShape({ type: "shaft", widthM: 1.2, lengthM: 6 });
    expect(outBand.shape).toBe("shaft");
    expect(outBand.inBand).toBe(false);
    expect(outBand.why).toContain("bandı dışı");
  });

  it("sınıf sözcüğü ve iddia tek sözlükten gelir", () => {
    expect(DETECTION_CLASS_WORDS.shaft).toBe("KUYU (DİKEY)");
    const claim = detectionClaim({ type: "shaft", sign: -1 });
    expect(claim.state).toBe("shaft");
    expect(claim.isStructure).toBe(true);
    expect(OBJECT_COUNT_WORDS.shaft).toBe("kuyu");
  });

  it("satır etiketi KUYU; değer/güven yazılmaz", () => {
    const row = objectRow({ type: "shaft", sign: -1, widthM: 1.2, lengthM: 1.2, depth: 6, depthKnown: true }, 0);
    expect(row.label).toBe("KUYU (DİKEY)");
    expect(row.confidencePct).toBeNull();
  });
});

describe("kuyu gövdesi — 3B çizim", () => {
  it("gövde YÜZEYDEN aşağı iner, boy ÖLÇÜLEN derinliktir", () => {
    const body = buildStructureMesh({ shape: "shaft", widthM: 1.2, lengthM: 1.2, depthM: 6 });
    expect(body.userData.shape).toBe("shaft");
    expect(body.userData.heightMeasured).toBe(false);
    expect(body.userData.shaftDepthM).toBe(6);
    const shell = body.children.find((child) => child.name === "shaft-shell");
    expect(shell).toBeTruthy();
    shell.geometry.computeBoundingBox();
    const box = shell.geometry.boundingBox;
    expect(box.max.y).toBeCloseTo(0, 6);
    expect(box.min.y).toBeCloseTo(-6, 6);
    expect(body.children.filter((child) => String(child.name).startsWith("shaft-guide-")).length).toBe(4);
    expect(body.children.some((child) => child.name === "shaft-rim")).toBe(true);
  });

  it("derinlik yoksa gösterim yüksekliği kullanılır (ölçü iddiası yok)", () => {
    const body = buildStructureMesh({ shape: "shaft", widthM: 1.2, lengthM: 1.2 });
    expect(body.userData.shaftDepthKnown).toBe(false);
    expect(body.userData.shaftDepthM).toBeGreaterThan(0);
  });

  it("kuyu rengi palet içinde tanımlı", () => {
    expect(typeof STRUCTURE_COLORS.shaft).toBe("number");
  });
});

describe("kanıt eşiği tek kaynak", () => {
  it("halka eşiği duvar kanıtıyla aynı sayı", () => {
    expect(WALL_MIN_COVERAGE).toBe(0.5);
  });
});
