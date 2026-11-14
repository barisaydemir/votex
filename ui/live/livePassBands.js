/**
 * livePassBands.js — GEÇİŞ ŞERİTLERİNİ CANLI SAHNEYE ÇİZ.
 *
 * Kural `scanPassBands`te (hangi aralık, hangi renk, hangi sebeple çizilmez);
 * burada yalnız gövde kurulur. Grup canlı sahnenin İÇİNDEDİR: sekmeden çıkışta
 * `clearLiveScene` şeritleri de kaldırır (öteki dünyada şerit kalmaz).
 *
 * Şerit TESPİT DEĞİLDİR: analiz listesine/sayaçlara girmez, yalnız operatörün
 * beyan ettiği geçişin bölgesini gösterir (`simit` rengi geçişe göre döner).
 */
import * as THREE from "three";

import { liveSceneGroup } from "./liveScene.js";
import { PASS_BAND_MIN_SIZE_M } from "./scanPassBands.js";

/** Sahne grubunun adı (temizlik ve testler bunu arar). */
export const LIVE_PASS_BANDS_GROUP_NAME = "livePassBands";

const BAND_Y = 0.012;
const BORDER_Y = 0.014;
const BAND_OPACITY = 0.22;

function borderGeometry(x0, x1, z0, z1) {
  const points = [
    new THREE.Vector3(x0, BORDER_Y, z0),
    new THREE.Vector3(x1, BORDER_Y, z0),
    new THREE.Vector3(x1, BORDER_Y, z0),
    new THREE.Vector3(x1, BORDER_Y, z1),
    new THREE.Vector3(x1, BORDER_Y, z1),
    new THREE.Vector3(x0, BORDER_Y, z1),
    new THREE.Vector3(x0, BORDER_Y, z1),
    new THREE.Vector3(x0, BORDER_Y, z0),
  ];
  return new THREE.BufferGeometry().setFromPoints(points);
}

/**
 * Şeritleri çiz (önce eski grubu kaldırır).
 *
 * @param {THREE.Scene} scene
 * @param {Array} bands — `scanPassBands.passBands` çıktısı
 * @param {{widthM:number,lengthM:number}|null} frame — çizilen metraj çerçevesi
 * @returns {THREE.Group|null} sahne/çerçeve/şerit yoksa `null`
 */
export function drawPassBands(scene, bands = [], frame = null) {
  const host = liveSceneGroup(scene);
  if (!host) return null;
  const existing = host.getObjectByName?.(LIVE_PASS_BANDS_GROUP_NAME);
  if (existing) host.remove(existing);

  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  const list = (Array.isArray(bands) ? bands : []).filter((band) => band?.ok);
  if (!list.length || !(widthM > 0) || !(lengthM > 0)) return null;

  const group = new THREE.Group();
  group.name = LIVE_PASS_BANDS_GROUP_NAME;
  group.userData.votexLayer = "hybrid";
  // Beyan işareti: bu katman ölçüm/tespit değil, operatörün geçiş beyanıdır.
  group.userData.operatorDeclared = true;

  for (const band of list) {
    // Hücre uzayı (0..1) → sahne: `liveScene.cellToScenePoint` ile AYNI kural.
    const x0 = (band.cellXMin - 0.5) * widthM;
    const x1 = (band.cellXMax - 0.5) * widthM;
    const z0 = (band.cellYMin - 0.5) * lengthM;
    const z1 = (band.cellYMax - 0.5) * lengthM;
    const width = Math.max(PASS_BAND_MIN_SIZE_M, Math.abs(x1 - x0));
    const depth = Math.max(PASS_BAND_MIN_SIZE_M, Math.abs(z1 - z0));
    const centerX = (x0 + x1) / 2;
    const centerZ = (z0 + z1) / 2;

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshBasicMaterial({
        color: band.color.hex,
        transparent: true,
        opacity: BAND_OPACITY,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    mesh.name = `passBand-${band.index}`;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(centerX, BAND_Y, centerZ);
    mesh.userData = {
      passBand: true,
      passIndex: band.index,
      declaredLevel: band.depthLevel ?? null,
      declaredDirection: band.direction ?? null,
    };
    group.add(mesh);

    const border = new THREE.LineSegments(
      borderGeometry(x0, x1, z0, z1),
      new THREE.LineBasicMaterial({
        color: band.color.hex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    border.name = `passBandBorder-${band.index}`;
    border.userData = { passBandBorder: true, passIndex: band.index };
    group.add(border);
  }

  host.add(group);
  return group;
}

/** Şerit katmanını kaldır (geçiş yok / oynatma / sekmeden çıkış). */
export function clearPassBands(scene) {
  const host = liveSceneGroup(scene);
  const group = host?.getObjectByName?.(LIVE_PASS_BANDS_GROUP_NAME);
  if (group) host.remove(group);
  return null;
}
