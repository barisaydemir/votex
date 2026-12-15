/**
 * columnType.test.js — DİKEY METAL (donatı/boru): biçim, gövde, satır, sayaç.
 *
 * Sınanan sözleşme:
 *  - Dikey metal YENİ EŞİK yazmaz: metal imzası + KOMPAKT ayak izi + ÖLÇÜLEN
 *    derinlik (`depthKnown`). Derinlik yoksa metal kutusu kalır.
 *  - Gövde YÜZEYDEN (y=0) ölçülen derinliğe iner; boy ÖLÇÜLEN derinliktir.
 *  - Satır/sayaç tek sözlükten: "dikey metal" (metal sayısı ayrı kalır).
 */

import { describe, expect, it } from "vitest";
import * as THREE from "three";

import { SHAPE_BANDS, SHAPE_LABELS, classifyObjectShape } from "../objectShape.js";
import { buildStructureMesh, STRUCTURE_COLORS } from "../structureMeshes.js";
import { formatObjectCounts, objectRow } from "../objectSummary.js";

const compact = { widthM: 1, lengthM: 1 };

describe("classifyObjectShape — dikey metal", () => {
  it("kompakt metal + ölçülen derinlik → column (dikey)", () => {
    const shape = classifyObjectShape({ type: "metal", ...compact, depthM: 4.2, depthKnown: true });
    expect(shape.shape).toBe("column");
    expect(shape.vertical).toBe(true);
    expect(shape.label).toBe("dikey metal");
    expect(shape.why).toContain("dikey metal");
    expect(shape.why).toContain("4.2 m");
    expect(shape.inBand).toBe(true);
  });

  it("derinlik ölçülmediyse dikey iddia YOK — metal kutusu kalır", () => {
    const shape = classifyObjectShape({ type: "metal", ...compact, depthM: 4.2, depthKnown: false });
    expect(shape.shape).toBe("metal");
    expect(shape.vertical).toBeUndefined();
  });

  it("kompakt olmayan metal (uzun şerit) dikey sayılmaz", () => {
    const shape = classifyObjectShape({ type: "metal", widthM: 1, lengthM: 9, depthM: 3, depthKnown: true });
    expect(shape.shape).toBe("metal");
  });

  it("bant kendi sayısını yazmaz: kuyu ağzıyla aynı kompakt bant", () => {
    expect(SHAPE_BANDS.column.sizeMin).toBe(SHAPE_BANDS.shaft.sizeMin);
    expect(SHAPE_BANDS.column.sizeMax).toBe(SHAPE_BANDS.shaft.sizeMax);
    expect(SHAPE_BANDS.column.maxAspect).toBe(SHAPE_BANDS.shaft.maxAspect);
    expect(SHAPE_LABELS.column).toBe("dikey metal");
  });

  it("kaynak türü column ise bant doğrulanır, tür ezilmez", () => {
    const inBand = classifyObjectShape({ type: "column", ...compact });
    expect(inBand.shape).toBe("column");
    expect(inBand.inBand).toBe(true);
    const out = classifyObjectShape({ type: "column", widthM: 1, lengthM: 6 });
    expect(out.shape).toBe("column");
    expect(out.inBand).toBe(false);
  });
});

describe("buildStructureMesh — dikey metal gövdesi", () => {
  const meshOf = (depthM) => buildStructureMesh({
    shape: "column",
    widthM: 1,
    lengthM: 1,
    depthM,
    material: new THREE.MeshStandardMaterial({ color: STRUCTURE_COLORS.column }),
    x0: 0, z0: 0, x1: 1, z1: 1,
  });

  it("gövde YÜZEYDEN ölçülen derinliğe iner (üst ≈ 0 · alt = −derinlik)", () => {
    const mesh = meshOf(4);
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    expect(box.max.y).toBeCloseTo(0, 2);
    expect(box.min.y).toBeCloseTo(-4, 2);
    expect(mesh.userData.heightM).toBeCloseTo(4, 2);
    expect(mesh.userData.heightMeasured).toBe(true);
    expect(mesh.userData.vertical).toBe(true);
  });

  it("yüzey bileziği ve derinlik taban halkası çizilir", () => {
    const mesh = meshOf(3);
    expect(mesh.getObjectByName("column-rod")).toBeTruthy();
    expect(mesh.getObjectByName("column-collar")).toBeTruthy();
    expect(mesh.getObjectByName("column-base")).toBeTruthy();
    expect(mesh.getObjectByName("column-base").position.y).toBeCloseTo(-3, 2);
  });

  it("derinlik yoksa gösterim yüksekliği kullanılır (ölçü iddiası yok)", () => {
    const mesh = buildStructureMesh({ shape: "column", widthM: 1, lengthM: 1, material: new THREE.MeshStandardMaterial() });
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    expect(box.min.y).toBeLessThan(-0.4);
    expect(mesh.userData.heightMeasured).toBe(false);
  });
});

describe("objectSummary — dikey metal satırı ve sayacı", () => {
  const row = (extra) => objectRow({
    type: "metal", widthM: 1, lengthM: 1, depth: 4.2, depthKnown: true,
    confidence: 0.8, tier: "kesinleşti", ...extra,
  }, 0);

  it("satır dikey bayrağını taşır", () => {
    const vertical = row({ shape: "column", vertical: true, shapeWhy: "dikey metal: kompakt ayak izi 1 × 1 m" });
    expect(vertical.vertical).toBe(true);
    expect(vertical.shape).toBe("column");
  });

  it("sayaç dikey metali ayrı yazar, metal sayısı düşmez", () => {
    const plain = objectRow({ type: "metal", widthM: 5, lengthM: 1, depth: 3, depthKnown: true }, 0);
    const vertical = row({ shape: "column", vertical: true });
    expect(formatObjectCounts([plain, vertical])).toBe("1 metal · 1 dikey metal");
  });

  it("dikey satır yoksa sayaç değişmez", () => {
    const plain = objectRow({ type: "metal", widthM: 5, lengthM: 1, depth: 3, depthKnown: true }, 0);
    expect(formatObjectCounts([plain])).toBe("1 metal");
  });
});
