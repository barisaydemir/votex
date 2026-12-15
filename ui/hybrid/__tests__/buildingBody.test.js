import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { classifyObjectShape } from "../objectShape.js";
import { buildStructureMesh, detectionBodyColor, STRUCTURE_COLORS } from "../structureMeshes.js";

describe("bina gövdesi — sınıf", () => {
  it("büyük metal ayak izi bina biçimini alır (simetri güvenilmezse çizim kararı)", () => {
    const out = classifyObjectShape({ type: "metal", widthM: 22, lengthM: 12, region: true });
    expect(out.shape).toBe("building");
    expect(out.label).toBe("bina");
    expect(out.shapeEvidence).toBe("drawing");
    expect(out.why).toContain("simetri ölçülemedi");
  });

  it("ölçülen güvenilir simetri gerekçeye yazılır", () => {
    const out = classifyObjectShape({
      type: "metal", widthM: 12, lengthM: 10, region: true,
      symmetric: true, symmetryMin: 0.94, symmetryReliable: true,
    });
    expect(out.shape).toBe("building");
    expect(out.shapeEvidence).toBe("symmetry");
    expect(out.why).toContain("94%");
  });

  it("küçük metal ayak izi bina olmaz", () => {
    expect(classifyObjectShape({ type: "metal", widthM: 1.2, lengthM: 0.8 }).shape).toBe("metal");
  });

  it("metal olmayan bölge anomali alanı kalır", () => {
    expect(classifyObjectShape({ type: "trace", widthM: 22, lengthM: 12, region: true }).shape).toBe("region");
  });

  it("bina rengi metal kırmızısından ayrıdır", () => {
    expect(detectionBodyColor({ type: "metal", shape: "building" })).toBe(STRUCTURE_COLORS.building);
    expect(detectionBodyColor({ type: "metal", shape: "metal" })).not.toBe(STRUCTURE_COLORS.building);
  });
});

describe("bina gövdesi — 3B kütle", () => {
  const material = new THREE.MeshStandardMaterial();

  it("ölçülen ayak izine simetrik iki kademe + dam çizer", () => {
    const body = buildStructureMesh({ shape: "building", widthM: 22, lengthM: 12, material });
    const base = body.getObjectByName("building-base");
    const top = body.getObjectByName("building-top");
    const roof = body.getObjectByName("building-roof");
    expect(base).toBeTruthy();
    expect(top).toBeTruthy();
    expect(roof).toBeTruthy();
    // Ayak izi ÖLÇÜLENDİR: alt kademe 22 × 12 m (esnetilmez).
    const size = base.geometry.boundingBox
      ? base.geometry.boundingBox.getSize(new THREE.Vector3())
      : new THREE.Box3().setFromObject(base).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(22, 1);
    expect(size.z).toBeCloseTo(12, 1);
    // Simetri: üst kademe aynı merkezde ve daha küçük.
    expect(top.position.x).toBeCloseTo(0, 6);
    expect(top.position.z).toBeCloseTo(0, 6);
    expect(body.userData.vertical).toBe(false);
    expect(body.userData.heightMeasured).toBe(false);
  });

  it("gövde yüzeyden aşağı uzanır (üstü y=0'da)", () => {
    const body = buildStructureMesh({ shape: "building", widthM: 8, lengthM: 6, material });
    const box = new THREE.Box3().setFromObject(body);
    expect(box.max.y).toBeLessThan(0.06);
    expect(box.min.y).toBeLessThan(-2);
  });
});
