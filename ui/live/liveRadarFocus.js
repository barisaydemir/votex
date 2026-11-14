/**
 * liveRadarFocus.js — CANLI 3D radar kipinde "hedefe kilitli çekim" kuralı.
 *
 * Neden: radar kipinde kamera ÇİZİLEN İÇERİĞE göre kuruluyordu (`liveFraming`:
 * zemin + radar diski + prob). 11 × 6,3 m'lik bir çerçevede disk yarıçapı
 * ~3,15 m olurken ölçülen hedef 0,5–1 m kalıyor — çekim hedefe değil sahaya
 * odaklanıyordu. Bu modül yalnız İKİ kuralı tanımlar:
 *
 *   - `radarFocusTarget` — hangi tespit kilitlenir? Yalnız ÖLÇÜLMÜŞ kutusu
 *     (`widthM`/`lengthM` > 0) ve okunmuş konumu (`x`/`z`) olanlar adaydır;
 *     en güçlü ölçülen genlik (`magnetic`) kazanır. Genliği ölçülmemiş aday
 *     elenmez ama ölçülü adayın gerisine düşer — uydurma güç yazılmaz.
 *   - `radarDiskRadiusM` — radar diskinin yarıçapı (tek kural; `liveScene`
 *     bunu çağırır, kadraj ölçümü de aynı sayıyı okur).
 *
 * Kamera kuralı BURADA YAZILMAZ: poz `viewer/labels.flyCameraPose`tan gelir
 * (`flyCameraTo` ile aynı). `framingShare` yalnız ÖLÇÜM ölçütüdür (rapor).
 */

import { FOCUS_DEFAULT_FOV_DEG } from "./liveFocusCamera.js";

/** Radar diskinin en küçük yarıçapı (m) — `liveScene` çerçeve yarıçapını bunun altına indirmez. */
export const RADAR_DISK_MIN_RADIUS_M = 3;

/** Hedef kutusu en küçük yarıçapı (m): sıfır boyutlu kutuya kamera kilitlenmez. */
export const RADAR_FOCUS_MIN_RADIUS_M = 0.6;

/**
 * Radar diski yarıçapı — TEK kural.
 *
 * Çerçevenin kısa kenarının yarısı, en az `RADAR_DISK_MIN_RADIUS_M`. Çerçeve
 * okunamıyorsa taban yarıçap döner (0 döndürüp diski yok etme).
 *
 * @param {{widthM?:number, lengthM?:number}|null} frame
 * @returns {number} metre
 */
export function radarDiskRadiusM(frame) {
  const w = Number(frame?.widthM);
  const l = Number(frame?.lengthM);
  if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) {
    return RADAR_DISK_MIN_RADIUS_M;
  }
  return Math.max(RADAR_DISK_MIN_RADIUS_M, Math.min(w / 2, l / 2));
}

/**
 * Kilit UYGULANIR MI? Yalnız kamera YAKLAŞIYORSA.
 *
 * Ölçüldü (0.4.536): `flyCameraDistance` tabanı 4 m olduğu için küçük hedefte
 * kilit pozu kamerayı GERİYE itebiliyor (7,20 m → 9,60 m, pay %11,0 → %5,2).
 * Bu yüzden kilit, hedefi büyütmüyorsa HİÇ uygulanmaz — kamera operatörün
 * bıraktığı yerde kalır (kural tek yerde: burada).
 *
 * @param {{lockDistanceM?:number, currentDistanceM?:number}} input
 * @returns {boolean} kilit uygulanmalı mı
 */
export function radarLockApplies({ lockDistanceM, currentDistanceM } = {}) {
  const lock = coord(lockDistanceM);
  if (lock === null) return false;
  const current = coord(currentDistanceM);
  // Kamera mesafesi okunamıyorsa (henüz poz yok) kilit kurulur.
  if (current === null) return true;
  return lock < current - 1e-6;
}

/** Okunmuş koordinat: yokluk/bozuk değer `null` (0 uydurulmaz). */
function coord(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Ölçülmüş genlik: tespitin kendi `magnetic` alanı; yoksa `null` (0 uydurulmaz). */
function measuredAmplitude(det) {
  const raw = det?.magnetic;
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.abs(value) : null;
}

/**
 * Kilitlenecek hedef: ÖLÇÜLMÜŞ kutunun en güçlü genliği.
 *
 * @param {Array} detections — `analyzeLiveCells` tespitleri
 * @returns {{detection:object, radiusM:number, amplitude:number|null,
 *   key:string}|null} aday yoksa `null` (uydurma kilit yok)
 */
export function radarFocusTarget(detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  let best = null;
  for (const det of list) {
    if (!det || typeof det !== "object") continue;
    const w = Number(det.widthM);
    const l = Number(det.lengthM);
    if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) continue;
    // `Number(null) === 0` TUZAĞI: okunmamış konum "0" sayılıp kilitlenmesin.
    const x = coord(det.x);
    const z = coord(det.z);
    if (x === null || z === null) continue;
    const amplitude = measuredAmplitude(det);
    // Ölçülmüş genlik yoksa −1: ölçülü adayların gerisinde kalır, elenmez.
    const score = amplitude === null ? -1 : amplitude;
    if (!best || score > best.score) best = { detection: det, amplitude, score };
  }
  if (!best) return null;
  const span = Math.max(Number(best.detection.widthM), Number(best.detection.lengthM));
  const radiusM = Math.max(RADAR_FOCUS_MIN_RADIUS_M, span / 2);
  // Anahtar: aynı hedefe her turda yeniden uçmayı engeller. Kimlik varsa
  // (defter kimliği / etiket) odur; yoksa ölçülen kutu + konum.
  const id = best.detection.ledger?.id ?? best.detection.label ?? null;
  const key = [
    id ?? "olcusuz",
    radiusM.toFixed(2),
    Number(best.detection.x).toFixed(2),
    Number(best.detection.z).toFixed(2),
  ].join("|");
  return { detection: best.detection, radiusM, amplitude: best.amplitude, key };
}

/**
 * Hedefin DİKEY kadraj payı (0..1) — ÖLÇÜM ölçütü (kamera kararı değil).
 *
 * Küre varsayımı: hedefin görüş açısı `2·asin(r/d)`; dikey görüş açısına
 * bölünür. Kamera hedefe çok yakınsa (`d ≤ r`) pay `null` — geometri anlamsız,
 * "1" yazıp ölçüm uydurulmaz.
 *
 * @param {{radiusM:number, distanceM:number, fovDeg?:number}} input
 * @returns {number|null} pay; okunamayan girdide `null`
 */
export function framingShare({ radiusM, distanceM, fovDeg = FOCUS_DEFAULT_FOV_DEG } = {}) {
  const r = Number(radiusM);
  const d = Number(distanceM);
  const fov = Number(fovDeg);
  if (!Number.isFinite(r) || !Number.isFinite(d) || !Number.isFinite(fov)) return null;
  if (r <= 0 || fov <= 0 || d <= r) return null;
  const angular = 2 * Math.asin(Math.min(1, r / d));
  return angular / ((fov * Math.PI) / 180);
}
