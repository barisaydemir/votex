import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { STRUCTURE_DETAIL, buildStructureMesh } from "../structureMeshes.js";
import { METAL_CLASS } from "../metalSignature.js";

/**
 * GÖVDE ÇÖZÜNÜRLÜĞÜ — operatör: "bulunan obje yeterince ayrıntı içermiyor".
 *
 * Kilitlenen iddia: gövde GEOMETRİSİ tek kaynaktan (`STRUCTURE_DETAIL`) yüksek
 * çözünürlükle kurulur; bu bir GÖRÜNÜM ayarıdır, ÖLÇÜYÜ değiştirmez.
 */

const firstGeometry = (object, ctor) => {
  let found = null;
  object.traverse((child) => {
    if (found || !child.isMesh) return;
    if (ctor && !(child.geometry instanceof ctor)) return;
    found = child.geometry;
  });
  return found;
};

const bounds = (object) => new THREE.Box3().setFromObject(object);

describe("structureMeshes — çözünürlük (ölçü DEĞİŞMEDEN)", () => {
  it("kutu gövdeleri STRUCTURE_DETAIL.boxSegments ile örülür", () => {
    const unknown = buildStructureMesh({ shape: "unknown", widthM: 1.2, lengthM: 0.8 });
    expect(firstGeometry(unknown).parameters.segments).toBe(STRUCTURE_DETAIL.boxSegments);
    const chest = buildStructureMesh({ shape: "chest", widthM: 1, lengthM: 0.5 });
    expect(firstGeometry(chest).parameters.segments).toBe(STRUCTURE_DETAIL.boxSegments);
    const grave = buildStructureMesh({ shape: "grave", widthM: 2, lengthM: 0.7 });
    expect(firstGeometry(grave).parameters.segments).toBe(STRUCTURE_DETAIL.boxSegments);
  });

  it("metal gövdeleri: küre hale ve çok yüzlü çekirdek yüksek alt bölmeli", () => {
    const oxidized = buildStructureMesh({
      shape: "metal",
      widthM: 0.8,
      lengthM: 0.8,
      metalClass: METAL_CLASS.OXIDIZED,
      metalSpread: 1,
    });
    const sphere = firstGeometry(oxidized, THREE.SphereGeometry);
    expect(sphere.parameters.widthSegments).toBe(STRUCTURE_DETAIL.sphereWidthSegments);
    expect(sphere.parameters.heightSegments).toBe(STRUCTURE_DETAIL.sphereHeightSegments);
    const ico = firstGeometry(oxidized, THREE.IcosahedronGeometry);
    expect(ico.parameters.detail).toBe(STRUCTURE_DETAIL.polyDetail);

    const precious = buildStructureMesh({
      shape: "metal",
      widthM: 0.5,
      lengthM: 0.5,
      metalClass: METAL_CLASS.PRECIOUS,
    });
    expect(firstGeometry(precious, THREE.OctahedronGeometry).parameters.detail)
      .toBe(STRUCTURE_DETAIL.polyDetail);
  });

  it("pithos ve tünel profilleri daha çok dilim/yay kullanır, ölçü aynı kalır", () => {
    const jar = buildStructureMesh({ shape: "jar", widthM: 0.6, lengthM: 0.6 });
    const lathe = firstGeometry(jar, THREE.LatheGeometry);
    expect(lathe.parameters.segments).toBe(STRUCTURE_DETAIL.latheSegments);
    const jarBox = bounds(jar).getSize(new THREE.Vector3());
    expect(jarBox.x).toBeLessThanOrEqual(0.61);

    // ÜRETİM SÖZLEŞMESİ: `widthM` = X yayılımı (koridor boyu), `lengthM` = Z
    // yayılımı (kesit). Yatay tünelde boy X'ten, kesit Z'den okunur.
    const tunnel = buildStructureMesh({
      shape: "tunnel", widthM: 4, lengthM: 1.4, x0: 0, z0: 0, x1: 4, z1: 0,
    });
    const extrude = firstGeometry(tunnel, THREE.ExtrudeGeometry);
    const curveSegments = extrude.parameters?.options?.curveSegments ?? extrude.parameters?.curveSegments;
    expect(curveSegments).toBe(STRUCTURE_DETAIL.vaultCurveSegments);
    const tunnelBox = bounds(tunnel).getSize(new THREE.Vector3());
    // Ölçülen en/boy korunur (yükseklik gösterimdir).
    expect(tunnelBox.x).toBeGreaterThan(3.5);
    expect(tunnelBox.z).toBeLessThanOrEqual(1.5);
  });
});
