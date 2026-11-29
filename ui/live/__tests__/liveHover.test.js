/**
 * liveHover.test.js — CANLI 3D'de İMLECİN ÜSTÜNDEKİ gövde vurgusu.
 *
 * Kilitlenen kurallar:
 *  - Hover, SEÇİM vurgusunu ezmez: seçili gövde vurgulu kalır.
 *  - Hover kendi işaretini (`userData.hovered`) yazar; seçim `highlighted`ta kalır.
 *  - Vurgu payı MEVCUT seçim değerlerinden gelir — ikinci bir parlaklık sayısı yok.
 *  - Hover kalkınca gövde taban görünümüne döner, seçim vurgusu sürer.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  focusLiveStructures,
  hoverLiveStructure,
  liveStructuresGroup,
} from "../liveScene.js";

const BASE_EMISSIVE = 0.35;
const BASE_OPACITY = 0.55;

function bodyMesh(det) {
  const material = new THREE.MeshStandardMaterial({ transparent: true, opacity: BASE_OPACITY });
  material.emissiveIntensity = BASE_EMISSIVE;
  material.userData = {
    liveBaseOpacity: BASE_OPACITY,
    liveBaseEmissiveIntensity: BASE_EMISSIVE,
  };
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  mesh.userData = { structure: det, live: true, highlighted: false, hovered: false };
  return mesh;
}

function sceneWith(...bodies) {
  const group = new THREE.Group();
  group.name = "liveStructures";
  group.add(...bodies);
  // Gövde grubu canlı sahnenin İÇİNDEdir (`liveSceneGroup`) — düz scene'e
  // eklenirse panel onu bulamaz.
  const host = new THREE.Group();
  host.name = "liveScene";
  host.add(group);
  const scene = new THREE.Scene();
  scene.add(host);
  return scene;
}

describe("hover gövde vurgusu", () => {
  const first = { type: "metal", widthM: 1, lengthM: 1 };
  const second = { type: "void", widthM: 1, lengthM: 1 };

  it("seçimi EZMEZ, hover'ı ayrı işaretler", () => {
    const scene = sceneWith(bodyMesh(first), bodyMesh(second));
    focusLiveStructures(scene, [first]);
    const [selected, other] = liveStructuresGroup(scene).children;
    expect(selected.userData.highlighted).toBe(true);

    hoverLiveStructure(scene, other);
    expect(other.userData.hovered).toBe(true);
    expect(other.material.emissiveIntensity).toBeGreaterThan(BASE_EMISSIVE);
    // Seçim vurgusu hover yüzünden düşmedi.
    expect(selected.userData.highlighted).toBe(true);
    expect(selected.userData.hovered).toBe(false);
    expect(selected.material.emissiveIntensity).toBeGreaterThan(BASE_EMISSIVE);
  });

  it("hover kalkınca taban görünüm, seçim vurgusu yerinde", () => {
    const scene = sceneWith(bodyMesh(first), bodyMesh(second));
    focusLiveStructures(scene, [first]);
    const [selected, other] = liveStructuresGroup(scene).children;
    hoverLiveStructure(scene, other);

    hoverLiveStructure(scene, null);
    expect(other.userData.hovered).toBe(false);
    expect(other.material.emissiveIntensity).toBeCloseTo(BASE_EMISSIVE, 6);
    expect(selected.material.emissiveIntensity).toBeGreaterThan(BASE_EMISSIVE);
    expect(selected.userData.highlighted).toBe(true);
  });

  it("sahne dışı nesne hover kurmaz", () => {
    const scene = sceneWith(bodyMesh(first));
    const stray = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    hoverLiveStructure(scene, stray);
    expect(liveStructuresGroup(scene).children.some((body) => body.userData.hovered === true)).toBe(false);
  });
});
