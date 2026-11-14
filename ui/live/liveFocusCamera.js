/**
 * CANLI 3D — çoklu seçimde kameranın derinlik kuralı (saf, test edilebilir).
 *
 * Paneli tek sahip bilir: seçilen satırların ÖLÇÜLEN derinlikleri buraya gelir,
 * dönen karar iki yerde kullanılır:
 *  - hedef yüksekliği (`mid`): gövdeler ortalama derinliğe değil seçimin DERİNLİK
 *    ORTASINA hizalanır (kamera hedefi tek bir yükseklikte olabilir),
 *  - kamera yükseklik çarpanı (`heightScale`): seçim dikeyde kadraja sığmıyorsa
 *    kamera yükselir; sığan seçimde taban yükseklik korunur (gereksiz uzaklaşma yok).
 *
 * Derinlik METREDİR ve çizim düzlemine göre pozitiftir; sahne y'si
 * `sceneScale.focusLevelY` ile aynı yönde aşağı iner.
 */
import * as THREE from "three";
import {
  FLY_CAMERA_DEFAULT_HEIGHT_SCALE,
  FLY_CAMERA_DIST_SCALE,
  FLY_CAMERA_POSE,
  flyCameraDistance,
} from "../viewer/labels.js";
import { FOCUS_LEVEL_HEIGHT_SCALE } from "../hybrid/sceneScale.js";
import { fitDistanceForBoxes } from "../hybrid/viewFit.js";

/**
 * En dik bakış açısı: bu açıdan sonra kamera "üstten" bakar ve derinlik yandan
 * okunmaz (odak kuralının amacı tersine döner).
 */
export const FOCUS_MAX_TILT_DEG = 60;

/**
 * Yükseklik çarpanının üst sınırı — dik açı sınırından TÜRETİLİR (sayı iki
 * yerde yazılmaz): `tan(bakış açısı) · yatay`.
 */
export const FOCUS_MAX_HEIGHT_SCALE = Math.tan((FOCUS_MAX_TILT_DEG * Math.PI) / 180)
  * Math.hypot(FLY_CAMERA_POSE.x, FLY_CAMERA_POSE.z);

/** Varsayılan dikey görüş açısı (kamera fov'u okunamazsa). */
export const FOCUS_DEFAULT_FOV_DEG = 50;

/**
 * ODAK KAMERASININ KADRAJ ALT SINIRI (m) — "ana ekran hep kadraja sığsın".
 *
 * Operatör bir tespitin üstüne uçunca kamera hedefin yarıçapına göre
 * yerleşiyordu (`flyCameraDistance`); küçük hedefte bu, ÖLÇÜM ÇERÇEVESİNİN
 * kenarlarını kadrajın dışında bırakıyor (harita "iki parça" gibi kırpılıyor).
 * Bu fonksiyon, AYNI bakış yönünde (kamera pozu `FLY_CAMERA_POSE` +
 * `heightScale`) çerçevenin TAMAMINI içine alan en küçük uzaklığı verir;
 * panel bunu `flyCameraTo({ minDistanceM })` olarak geçirir — ikinci bir kamera
 * formülü yazılmaz, mesafe `viewFit.fitDistanceForBoxes`tan gelir.
 *
 * Çerçeve ölçülmemişse (`widthM`/`lengthM` ≤ 0) `null`: uydurma kutu yok,
 * odak bugünkü davranışında kalır.
 *
 * @param {{frame?:{widthM?:number,lengthM?:number}|null,
 *   point?:{x:number,y:number,z:number}|THREE.Vector3|null,
 *   heightScale?:number, fovDeg?:number, aspect?:number}} [input]
 * @returns {number|null} metre; ölçülemezse `null`
 */
export function frameFitDistanceM({
  frame = null,
  point = null,
  heightScale = FLY_CAMERA_DEFAULT_HEIGHT_SCALE,
  fovDeg = FOCUS_DEFAULT_FOV_DEG,
  aspect = 1.5,
} = {}) {
  const w = Number(frame?.widthM);
  const l = Number(frame?.lengthM);
  if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return null;
  const px = Number(point?.x);
  const py = Number(point?.y);
  const pz = Number(point?.z);
  if (![px, py, pz].every(Number.isFinite)) return null;
  // Çerçeve sahne uzayında MERKEZLİDİR (`structureTiers`: (hücre − 0,5) × en/boy)
  // ve harita düzlemi y = 0'dadır — bu yüzden kutu merkezde, kalınlıksız.
  const box = new THREE.Box3(
    new THREE.Vector3(-w / 2, 0, -l / 2),
    new THREE.Vector3(w / 2, 0, l / 2),
  );
  const hs = Number.isFinite(Number(heightScale)) ? Number(heightScale) : FLY_CAMERA_DEFAULT_HEIGHT_SCALE;
  // Yön, `flyCameraPose`un KENDİ bileşenleridir (yatay 0,75/0,80 · dikey çarpan).
  const direction = {
    x: FLY_CAMERA_POSE.x,
    y: hs,
    z: FLY_CAMERA_POSE.z,
  };
  return fitDistanceForBoxes([box], {
    center: { x: px, y: py, z: pz },
    direction,
    fovDeg,
    aspect,
  });
}

/**
 * Seçimin derinlik kararı.
 *
 * @param {number[]} depths — ölçülen derinlikler (m); bilinmeyenler yok sayılır
 * @param {Object} [opts]
 * @param {number} [opts.radiusM] — seçimin yatay yarıçapı (kamera uzaklığını belirler)
 * @param {number} [opts.fovDeg] — kameranın dikey görüş açısı
 * @param {number} [opts.distScale] — `flyCameraTo`nun uzaklık çarpanı
 * @returns {{
 *   min: number|null, max: number|null, mid: number|null, spanM: number,
 *   heightScale: number, fits: boolean
 * }} `fits:false` = aralık bu kamera pozuyla dikeyde SIĞMIYOR (yükseklik sınırda)
 */
export function focusCameraForDepths(depths = [], opts = {}) {
  const known = (Array.isArray(depths) ? depths : [])
    .map((d) => (d === null || d === undefined || d === "" ? NaN : Number(d)))
    .filter((d) => Number.isFinite(d) && d >= 0);
  const base = FOCUS_LEVEL_HEIGHT_SCALE;
  if (known.length === 0) {
    return { min: null, max: null, mid: null, spanM: 0, heightScale: base, fits: true };
  }
  const min = Math.min(...known);
  const max = Math.max(...known);
  // TEK karar: hedef derinliği, aralığın ORTASI (uçlardan biri dışarı taşmasın).
  const mid = (min + max) / 2;
  const spanM = max - min;
  const distance = flyCameraDistance(opts?.radiusM, opts?.distScale ?? FLY_CAMERA_DIST_SCALE);
  const fov = Number(opts?.fovDeg) > 0 ? Number(opts.fovDeg) : FOCUS_DEFAULT_FOV_DEG;
  const tanHalf = Math.tan((fov * Math.PI) / 360);
  const sideways = Math.hypot(FLY_CAMERA_POSE.x, FLY_CAMERA_POSE.z);
  // Gereken yarı-yükseklik / uzaklık: en uzak gövde görüş konisinin içinde kalsın.
  const needed = spanM / 2 / (distance * tanHalf);
  const baseLength = Math.hypot(sideways, base);
  if (!Number.isFinite(needed) || needed <= baseLength) {
    return { min, max, mid, spanM, heightScale: base, fits: true };
  }
  const required = Math.sqrt(Math.max(0, needed * needed - sideways * sideways));
  return {
    min,
    max,
    mid,
    spanM,
    heightScale: Math.max(base, Math.min(required, FOCUS_MAX_HEIGHT_SCALE)),
    // Sınırda kaldıysa aralık tamamı görünmüyor demektir (uydurma "sığdı" yok).
    fits: required <= FOCUS_MAX_HEIGHT_SCALE + 1e-9,
  };
}
