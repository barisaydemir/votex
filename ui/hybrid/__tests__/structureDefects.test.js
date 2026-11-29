import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  DEFECT_STYLE,
  breachSpec,
  metalInsideRule,
  reliefSpec,
  tunnelCollapseSpec,
  tunnelDebrisSpec,
} from "../structureDefects.js";
import { buildStructureMesh } from "../structureMeshes.js";
import { drawStructures } from "../unifiedAnalysis.js";
import { RECORDING_GROUP_NAME, drawRecordingStructures } from "../../recording/recordingScene.js";

/**
 * GÖVDE KUSURLARI + "BOŞLUĞUN İÇİNDEKİ METAL" (0.4.657).
 *
 * Operatör isteği: girinti/çıkıntı, boşluk/deliklerin yapısal bozulma olarak
 * çizilmesi ve metal anomalisinin boşluğun İÇİNE çizilmesi — KAYIT ANALİZİ de
 * aynı çiziciyi kullandığı için orada da görünür.
 *
 * Kilitlenen sözleşmeler:
 *  - Kusurlar DETERMİNİSTİK (aynı ölçü → aynı kusur, her turda değişmez).
 *  - Kusur ÖLÇÜYÜ büyütmez (çekirdek küçülür, çıkıntı zarfı tam tutar).
 *  - Delik yalnız BOŞLUK gövdesinde; metal gövdesinde delik yok.
 *  - Metal yalnız ÖLÇÜLEN kapsama varsa içeri taşınır; dışarıdaki metal
 *    kendi başına çizilmeye devam eder (uydurma "içeride" yok).
 */

const bbox = (object) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
const meshMaterial = () => new THREE.MeshStandardMaterial({ color: 0x8899aa, transparent: true, opacity: 0.6 });

describe("structureDefects — yüzey kusuru (girinti/çıkıntı)", () => {
  it("aynı ölçüde deterministik, metalde ve ölçüsüz gövdede YOK", () => {
    const a = reliefSpec({ shape: "grave", widthM: 2, lengthM: 0.8, heightM: 0.5 });
    const b = reliefSpec({ shape: "grave", widthM: 2, lengthM: 0.8, heightM: 0.5 });
    expect(a).toEqual(b);
    expect(a.bumps).toHaveLength(DEFECT_STYLE.bumps);
    expect(a.dents).toHaveLength(DEFECT_STYLE.dents);
    // Farklı ölçü → farklı kusur düzeni (aynı gövde hep aynı, başka gövde değil).
    const c = reliefSpec({ shape: "grave", widthM: 2.4, lengthM: 0.8, heightM: 0.5 });
    expect(c).not.toEqual(a);
    // Metal kendi dilini korur; ölçü yoksa kusur üretilmez.
    expect(reliefSpec({ shape: "metal", widthM: 1, lengthM: 1, heightM: 0.5 })).toBeNull();
    expect(reliefSpec({ shape: "grave", widthM: 2, lengthM: null, heightM: 0.5 })).toBeNull();
  });

  it("çıkıntılar ÖLÇÜLEN zarfı büyütmez (gövde çekirdeği küçülür)", () => {
    const grave = buildStructureMesh({ shape: "grave", widthM: 2.1, lengthM: 0.7, material: meshMaterial() });
    const size = bbox(grave);
    expect(size.x).toBeCloseTo(2.1, 2);
    expect(size.z).toBeCloseTo(0.7, 2);
    const unknown = buildStructureMesh({ shape: "unknown", widthM: 1.4, lengthM: 0.9, material: meshMaterial() });
    const usize = bbox(unknown);
    expect(usize.x).toBeLessThanOrEqual(1.4 + 1e-3);
    expect(usize.z).toBeLessThanOrEqual(0.9 + 1e-3);
    // Kusurlar gerçekten çizildi (girinti + çıkıntı düğümleri var).
    const kinds = new Set();
    unknown.traverse((child) => { if (child.userData?.relief) kinds.add(child.userData.relief); });
    expect(kinds.has("bump")).toBe(true);
    expect(kinds.has("dent")).toBe(true);
  });
});

describe("structureDefects — duvarda yapısal bozulma (delik)", () => {
  it("boşluk gövdesinde bir duvar açılır, delik duvar içinde ve tabandan başlar", () => {
    const spec = breachSpec({ shape: "tombRoom", widthM: 3.2, lengthM: 2.8, heightM: 1.8 });
    expect(["north", "south", "west", "east"]).toContain(spec.wall);
    expect(spec.to).toBeGreaterThan(spec.from);
    const half = spec.wallLengthM / 2;
    expect(spec.from).toBeGreaterThanOrEqual(-half - 1e-6);
    expect(spec.to).toBeLessThanOrEqual(half + 1e-6);
    expect(spec.height).toBeGreaterThan(0);
    expect(spec.height).toBeLessThan(spec.heightM);
    expect(breachSpec({ shape: "tombRoom", widthM: 3.2, lengthM: 2.8, heightM: 1.8 })).toEqual(spec);
  });

  it("metal/mezar gövdesinde delik YOK; oda gövdesi ölçüsünü korur", () => {
    expect(breachSpec({ shape: "metal", widthM: 1, lengthM: 1, heightM: 0.6 })).toBeNull();
    expect(breachSpec({ shape: "grave", widthM: 2, lengthM: 0.7, heightM: 0.5 })).toBeNull();
    const room = buildStructureMesh({ shape: "tombRoom", widthM: 3.2, lengthM: 2.8, material: meshMaterial() });
    const size = bbox(room);
    expect(size.x).toBeCloseTo(3.2, 2);
    expect(size.z).toBeCloseTo(2.8, 2);
    expect(room.userData.breach).toBeTruthy();
  });
});

describe("structureDefects — boşluğun içindeki metal", () => {
  const room = { type: "void", shape: "tombRoom", x: 0, z: 0, widthM: 4, lengthM: 4 };
  const insideMetal = { type: "metal", shape: "metal", x: 0.6, z: -0.4, widthM: 0.5, lengthM: 0.5 };
  const outsideMetal = { type: "metal", shape: "metal", x: 9, z: 0, widthM: 0.5, lengthM: 0.5 };

  it("kapsama varsa içeri, yoksa dışarıda kalır (ölçülen ayak izi)", () => {
    const { contents, insideOf } = metalInsideRule([room, insideMetal, outsideMetal]);
    expect(insideOf.get(1)).toBe(0);
    expect(insideOf.has(2)).toBe(false);
    expect(contents.get(0)).toEqual([1]);
  });

  it("iç içe gövdelerde EN KÜÇÜK ayak izli gövde seçilir", () => {
    const small = { type: "void", shape: "tombRoom", x: 0.5, z: 0, widthM: 1.5, lengthM: 1.5 };
    const { insideOf } = metalInsideRule([room, small, insideMetal]);
    expect(insideOf.get(2)).toBe(1);
  });

  it("koordinatsız metal taşınmaz (uydurma kapsama yok)", () => {
    const { insideOf } = metalInsideRule([room, { type: "metal", shape: "metal", x: null, z: 0 }]);
    expect(insideOf.size).toBe(0);
  });
});

describe("production drawer — metal boşluğun İÇİNE çizilir (KAYIT ANALİZİ ile aynı yol)", () => {
  const mat = (s) => s;
  it("içerideki metal odanın ÇOCUĞU, dışarıdaki kendi başına", () => {
    const structures = [
      { type: "void", shape: "tombRoom", tier: "confirmed", x: 0, y: 0, z: 0, widthM: 4, lengthM: 4 },
      { type: "metal", shape: "metal", tier: "confirmed", x: 0.5, y: 0, z: 0.5, widthM: 0.4, lengthM: 0.4 },
      { type: "metal", shape: "metal", tier: "confirmed", x: 12, y: 0, z: 0, widthM: 0.4, lengthM: 0.4 },
    ];
    const group = new THREE.Group();
    drawStructures(group, structures, 30);
    // Gövde sayısı: oda + dış metal (içerideki metal ayrı üst düzey gövde DEĞİL).
    const topBodies = group.children.filter((c) => c.userData?.drawn);
    expect(topBodies).toHaveLength(2);
    const roomMesh = topBodies[0];
    expect(roomMesh.userData.insideMembers).toBe(1);
    const inner = roomMesh.children.filter((c) => c.userData?.insideBody);
    expect(inner).toHaveLength(1);
    // Boşluğun içinde kalır: oda ayak izinin yarısını aşmaz, yüksekliğin içinde.
    expect(Math.abs(inner[0].position.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(inner[0].position.z)).toBeLessThanOrEqual(2);
    expect(Math.abs(inner[0].position.y)).toBeLessThanOrEqual(0.9 + 1e-6);
    expect(mat(inner[0])).toBeTruthy();
  });
});

describe("KAYIT ANALİZİ sahnesi — kusurlar ve içindeki metal orada da çizilir", () => {
  it("gerçek çizici: boşluk gövdesi delikli, metal onun İÇİNDE", () => {
    // `drawRecordingStructures` render-on-demand kancasını çağırır (viewer).
    const raf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = () => 1;
    const scene = new THREE.Scene();
    const voidDet = { type: "void", shape: "tombRoom", tier: "confirmed", x: 0, y: 0, z: 0, widthM: 6, lengthM: 5 };
    const metalDet = { type: "metal", shape: "metal", tier: "confirmed", x: 0.8, y: 0, z: -0.6, widthM: 0.8, lengthM: 0.6, metalClass: "oxidized" };
    const out = drawRecordingStructures({ draw: [voidDet, metalDet], candidate: [] }, { scene, poolSizeM: 30 });
    expect(out.drawn).toBe(2);
    const group = scene.getObjectByName(RECORDING_GROUP_NAME);
    expect(group).toBeTruthy();
    const bodies = [];
    group.traverse((obj) => { if (obj.userData?.drawn) bodies.push(obj); });
    // Üst düzey gövdeler: yalnız boşluk (metal onun çocuğu).
    const top = group.children[0].children.filter((c) => c.userData?.drawn);
    expect(top).toHaveLength(1);
    const room = top[0];
    expect(room.userData.shape).toBe("tombRoom");
    expect(room.userData.breach).toBeTruthy();
    expect(room.userData.insideMembers).toBe(1);
    const inner = room.children.filter((c) => c.userData?.insideBody);
    expect(inner).toHaveLength(1);
    expect(inner[0].userData.shape).toBe("metal");
    expect(bodies.length).toBeGreaterThanOrEqual(2);
    globalThis.requestAnimationFrame = raf;
  });
});

describe("tünel içi döküntü (boşluğun kendi yapısal bozulması)", () => {
  it("deterministik, kemerin içinde, ölçüyü büyütmez", () => {
    const a = tunnelDebrisSpec({ widthM: 2.4, lengthM: 8, heightM: 2 });
    const b = tunnelDebrisSpec({ widthM: 2.4, lengthM: 8, heightM: 2 });
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(2);
    for (const piece of a) {
      expect(Math.abs(piece.along)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(piece.side)).toBeLessThan(2.4 / 2);
      expect(piece.r).toBeLessThanOrEqual(0.28);
    }
    // ÜRETİM SÖZLEŞMESİ: yatay koridorda `widthM` = X yayılımı (boy 8),
    // `lengthM` = Z yayılımı (kesit 2,4).
    const tunnel = buildStructureMesh({
      shape: "tunnel", widthM: 8, lengthM: 2.4, x0: 0, z0: 0, x1: 8, z1: 0, material: meshMaterial(),
    });
    const size = bbox(tunnel);
    expect(size.z).toBeLessThanOrEqual(2.4 + 1e-3);
    const debris = [];
    tunnel.traverse((child) => { if (child.userData?.debris) debris.push(child); });
    expect(debris.length).toBe(a.length);
  });

  it("metal TÜNELİN içindeyse tünelin çocuğu olur (KAYIT ANALİZİ'nde sık çıkan gövde)", () => {
    const structures = [
      { type: "tunnel", shape: "tunnel", tier: "confirmed", x: 0, y: 0, z: 0, widthM: 2.4, lengthM: 8 },
      { type: "metal", shape: "metal", tier: "confirmed", x: 0.4, y: 0, z: 1.2, widthM: 0.6, lengthM: 0.5 },
    ];
    const { insideOf, contents } = metalInsideRule(structures);
    expect(insideOf.get(1)).toBe(0);
    expect(contents.get(0)).toEqual([1]);
  });
});

describe("kusur yoğunluğu (0.4.658 operatör geri bildirimi)", () => {
  it("yan yüzlerde 8 çıkıntı + 6 girinti; hiçbiri ölçülen zarfı aşmaz", () => {
    const spec = reliefSpec({ shape: "grave", widthM: 2, lengthM: 1, heightM: 0.7 });
    expect(spec.bumps).toHaveLength(8);
    expect(spec.dents).toHaveLength(6);
    const half = { x: 1, y: 0.35, z: 0.5 };
    for (const bump of spec.bumps) {
      // Yalnız YAN yüzler: çıkıntı merkezinin iki koordinatı içeride, üçüncüsü yüzde.
      expect(Math.abs(bump.x) + bump.r).toBeLessThanOrEqual(half.x + 1e-6);
      expect(Math.abs(bump.y) + bump.r).toBeLessThanOrEqual(half.y + 1e-6);
      expect(Math.abs(bump.z) + bump.r).toBeLessThanOrEqual(half.z + 1e-6);
    }
    for (const dent of spec.dents) {
      expect(Math.abs(dent.y) + dent.r).toBeLessThanOrEqual(half.y + 1e-6);
    }
  });

  it("tünel tavan göçüğü: deterministik, tepe ölçülen yükseklikte", () => {
    const a = tunnelCollapseSpec({ widthM: 2.4, lengthM: 8, heightM: 2 });
    const b = tunnelCollapseSpec({ widthM: 2.4, lengthM: 8, heightM: 2 });
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(2);
    for (const patch of a) {
      expect(Math.abs(patch.along)).toBeLessThanOrEqual(0.5);
      expect(patch.r).toBeLessThanOrEqual(1); // h/2
    }
  });

  it("tünel gövdesinde göçükler çizilir (gövde içinde, zarf büyümez)", () => {
    // ÜRETİM SÖZLEŞMESİ: yatay koridorda `widthM` = X yayılımı (boy 8),
    // `lengthM` = Z yayılımı (kesit 2,4).
    const tunnel = buildStructureMesh({
      shape: "tunnel", widthM: 8, lengthM: 2.4, heightM: 2, x0: 0, z0: 0, x1: 8, z1: 0, material: meshMaterial(),
    });
    const holes = [];
    tunnel.traverse((child) => { if (child.userData?.relief === "collapse") holes.push(child); });
    const spec = tunnelCollapseSpec({ widthM: 2.4, lengthM: 8, heightM: 2 });
    expect(holes.length).toBe(spec.length);
    // Göçük TEPESİ ölçülen yüksekliği (h = 2 → tepe +1) aşmaz.
    for (const hole of holes) {
      const top = hole.position.y + hole.geometry.parameters.radius * hole.scale.y;
      expect(top).toBeLessThanOrEqual(1 + 1e-6);
    }
  });
});

describe("BÖLGE (alan) çizimi — türü bilinen alan tel kafes iskelet (0.4.658)", () => {
  it("tünel bölgesi katı dolgu değil; kabuk tel kafes, döküntü katı", () => {
    const group = new THREE.Group();
    drawStructures(group, [
      { type: "tunnel", region: true, tier: "confirmed", x: 0, y: -3, z: 0, widthM: 8, lengthM: 4 },
    ], 30);
    const body = group.children.find((c) => c.userData?.drawn);
    expect(body).toBeTruthy();
    expect(body.userData.shape).toBe("tunnel");
    const meshes = [];
    body.traverse((node) => { if (node.isMesh) meshes.push(node); });
    const solid = meshes.filter((m) => m.material?.wireframe !== true && !m.userData?.debris && m.userData?.relief !== "collapse");
    expect(solid).toHaveLength(0);
    expect(meshes.some((m) => m.userData?.debris)).toBe(true);
  });

});
