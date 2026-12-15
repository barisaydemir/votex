/**
 * assembled.js — MONTAJDAN ÇIKAN GÖVDE (parça → geçme → gramer).
 *
 * Girdi `structureGrammar.componentBodySpec` tarifidir; burada karar YOK:
 *  - `roomPrism`: ölçülen plan halkası + taban (ölçülen derinlik) + dört duvar
 *    paneli. Tavan ÇİZİLMEZ; üst kenar kesikli çizgiyle ve "tavan ölçülmedi"
 *    etiketiyle gösterilir.
 *  - `corridorSweep`: iki duvar arasında D-kesiti süpürme (uçlar ölçülmedi).
 *  - `wallPanel`: sıfır kalınlıklı tek yüz panel ("tek yüz" etiketi).
 *  - `planRing`: derinlik ölçülmedi — yalnız plan halkası.
 *
 * Duvar KALINLIĞI ölçülmediği için duvarlar panel (düzlem) olarak çizilir;
 * uydurma 10–20 cm duvar kalınlığı yazılmaz.
 */

import * as THREE from "three";
import { unitVaultShape } from "../vaultProfile.js";
import { makeTextSprite } from "../../hybrid/targetMarks.js";

export const ASSEMBLED_NAME = "assembledBody";

function colorOf(material) {
  return material?.color ?? new THREE.Color(0x8a94a6);
}

function dashedRect(widthM, lengthM, color, y = 0) {
  const halfW = widthM / 2;
  const halfL = lengthM / 2;
  const points = [
    new THREE.Vector3(-halfW, y, -halfL),
    new THREE.Vector3(halfW, y, -halfL),
    new THREE.Vector3(halfW, y, halfL),
    new THREE.Vector3(-halfW, y, halfL),
    new THREE.Vector3(-halfW, y, -halfL),
  ];
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(
    geometry,
    new THREE.LineDashedMaterial({ color, dashSize: 0.14, gapSize: 0.09, transparent: true, opacity: 0.9 }),
  );
  line.name = `${ASSEMBLED_NAME}-top-edge`;
  line.computeLineDistances();
  return line;
}

function labelSprite(text, y) {
  if (!text) return null;
  try {
    const sprite = makeTextSprite(text, { color: "#c7d2e0", heightM: 0.28 });
    if (sprite) sprite.position.set(0, y, 0);
    return sprite;
  } catch {
    return null;
  }
}

/**
 * Montaj tarifini three.js gövdesine çevir.
 *
 * @param {object} spec — `componentBodySpec` çıktısı
 * @param {THREE.Material|null} material
 * @returns {THREE.Group|null}
 */
export function makeAssembledBody(spec, material = null) {
  if (!spec || !spec.footprint) return null;
  const { widthM, lengthM, x, z } = spec.footprint;
  const group = new THREE.Group();
  group.name = ASSEMBLED_NAME;
  group.userData = {
    assembly: spec,
    assemblyKind: spec.bodyKind,
    componentKind: spec.componentKind,
    closedPrism: spec.closed === true,
    ceilingMeasured: spec.faces?.ceiling?.measured === true,
    wallThicknessM: spec.wallThicknessM ?? null,
    labels: Array.isArray(spec.labels) ? [...spec.labels] : [],
    oneSided: spec.oneSided === true,
    endsMeasured: spec.endsMeasured !== false,
  };
  const mat = material ?? new THREE.MeshStandardMaterial({
    color: 0x8a94a6,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const color = colorOf(mat);
  const heightM = Number(spec.heightM) > 0 ? Number(spec.heightM) : 0;
  const bottomM = Number(spec.bottomM);
  const baseY = Number.isFinite(bottomM) ? bottomM : 0;

  if (spec.bodyKind === "roomPrism" && heightM > 0) {
    // TABAN: ölçülen derinlikte (ölçüm yoksa bu dal çalışmaz).
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(widthM, 0.04, lengthM),
      new THREE.MeshStandardMaterial({
        color, transparent: true, opacity: 0.6,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    floor.name = `${ASSEMBLED_NAME}-floor`;
    floor.position.set(0, baseY + 0.02, 0);
    group.add(floor);
    // DÖRT DUVAR: panel (kalınlık ölçülmedi).
    const panelHeight = heightM;
    const wallGeoX = new THREE.PlaneGeometry(widthM, panelHeight);
    const wallGeoZ = new THREE.PlaneGeometry(lengthM, panelHeight);
    const walls = [
      { geo: wallGeoX, position: [0, baseY + panelHeight / 2, -lengthM / 2], rotation: [0, 0, 0] },
      { geo: wallGeoX, position: [0, baseY + panelHeight / 2, lengthM / 2], rotation: [0, Math.PI, 0] },
      { geo: wallGeoZ, position: [-widthM / 2, baseY + panelHeight / 2, 0], rotation: [0, Math.PI / 2, 0] },
      { geo: wallGeoZ, position: [widthM / 2, baseY + panelHeight / 2, 0], rotation: [0, -Math.PI / 2, 0] },
    ];
    walls.forEach((wall, index) => {
      const mesh = new THREE.Mesh(wall.geo, mat);
      mesh.name = `${ASSEMBLED_NAME}-wall-${index + 1}`;
      mesh.position.set(...wall.position);
      mesh.rotation.set(...wall.rotation);
      group.add(mesh);
    });
    // ÜST KENAR: tavan ÖLÇÜLMEDİ — yalnız kesikli halka, dolgu yok.
    group.add(dashedRect(widthM, lengthM, color, 0));
    const sprite = labelSprite((spec.labels || []).join(" · "), 0.35);
    if (sprite) group.add(sprite);
  } else if (spec.bodyKind === "corridorSweep" && heightM > 0) {
    const crossM = Math.max(0.4, Math.min(widthM, lengthM));
    const alongM = Math.max(widthM, lengthM);
    const shape = unitVaultShape(crossM / 2, heightM);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: alongM, bevelEnabled: false, curveSegments: 24,
      steps: Math.max(1, Math.floor(alongM / 0.75)),
    });
    geometry.translate(0, 0, -alongM / 2);
    const shell = new THREE.Mesh(geometry, mat);
    shell.name = `${ASSEMBLED_NAME}-vault`;
    shell.position.y = baseY + heightM / 2;
    group.add(shell);
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry, 30),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55 }),
    );
    edge.position.y = baseY + heightM / 2;
    group.add(edge);
    const sprite = labelSprite((spec.labels || []).join(" · "), heightM + 0.35);
    if (sprite) group.add(sprite);
  } else if (spec.bodyKind === "wallPanel" && heightM > 0) {
    const alongM = Math.max(widthM, lengthM);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(alongM, heightM), mat);
    plane.name = `${ASSEMBLED_NAME}-panel`;
    plane.position.y = baseY + heightM / 2;
    group.add(plane);
    const sprite = labelSprite((spec.labels || []).join(" · "), heightM + 0.35);
    if (sprite) group.add(sprite);
  } else {
    // Plan halkası: derinlik ölçülmedi → yalnız ayak izi çizgisi (kapalı hacim YOK).
    group.add(dashedRect(widthM, lengthM, color, baseY));
  }

  group.position.set(Number(x) || 0, 0, Number(z) || 0);
  return group;
}
