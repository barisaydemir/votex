/**
 * liveViewAngle.js — CANLI 3D kamera açısı ön ayarları (saf, DOM'suz, testli).
 *
 * Neden ayrı: kadrajın yükselişi `liveScene.liveFraming`te İÇERİKTEN türetilir
 * (hedef dikey doluluğu tutan en yatık açı). Operatörün açık seçimi bunun
 * üstüne gelen TEK karardır:
 *
 *   yükseliş → ön ayardan (sabit derece, burada)
 *   azimut   → KAMERANIN ŞU ANKİ yatay yönünden (harita dönmez)
 *
 * Açı bir DURUM olarak saklanmaz: kameranın kendisi durumdur. Bu yüzden
 * `activeViewAngle` ölçer (hangi ön ayar şu an ekranda) — panel ikinci bir
 * "seçili açı" bayrağı yazmaz, kamera döndürülürse düğme kendiliğinden düşer.
 *
 * Ön ayarlar `viewFit.elevationDirection`dan geçer: yükseliş → birim yön
 * çevrimi ikinci kez yazılmaz (kadraj matematiği tek yerde).
 */

import { elevationDirection } from "../hybrid/viewFit.js";

/**
 * Ön ayarlar — yükseliş dereceleri:
 *   Üstten 89° : tam üstten (90°'de kamera eksenleri tanımsız, `viewFit` notu)
 *   Eğik  45°  : kabartı okunur, harita ekrana oturur
 *   Yan   22°  : ufka yakın kesit görünümü (kabartı en belirgin)
 */
export const LIVE_VIEW_ANGLES = Object.freeze([
  Object.freeze({ id: "top", label: "Üstten", elevationDeg: 89 }),
  Object.freeze({ id: "oblique", label: "Eğik 45°", elevationDeg: 45 }),
  Object.freeze({ id: "side", label: "Yan", elevationDeg: 22 }),
]);

/**
 * YAN görünümün yükselişi (derece) — CANLI 3D'nin AÇILIŞ açısı.
 *
 * Tek kaynak ön ayar listesidir (ikinci bir 22 yazma): açılış "yan görünümde"
 * kurulmalı ki derinlik/kesit okunabilsin (operatör isteği). Kadraj kuralı bu
 * açıyı `liveScene.LIVE_PLAN.elevationDeg` olarak geçirir; plan yalnız AZİMUTU
 * seçer, yükseliş sabit kalır.
 */
export const SIDE_VIEW_ELEVATION_DEG = LIVE_VIEW_ANGLES.find((angle) => angle.id === "side").elevationDeg;

/** Ön ayarı kimliğiyle bul (bilinmeyen kimlik `null` — uydurma açı yok). */
export function viewAngle(id) {
  const key = String(id ?? "").trim();
  if (!key) return null;
  return LIVE_VIEW_ANGLES.find((angle) => angle.id === key) || null;
}

/**
 * Bakış yönünün YATAY bileşeni (birim). Yön yoksa/okunamazsa `fallback`
 * (uygulamanın varsayılan azimutu) döner — harita kendiliğinden dönmez.
 */
export function horizontalAzimuth(direction, fallback = null) {
  const unit = (x, z) => {
    const length = Math.hypot(x, z);
    return length > 1e-9 ? { x: x / length, z: z / length } : null;
  };
  const own = unit(Number(direction?.x), Number(direction?.z));
  if (own) return own;
  const fx = Number(fallback?.x);
  const fz = Number(fallback?.z);
  const fallbackUnit = Number.isFinite(fx) && Number.isFinite(fz) ? unit(fx, fz) : null;
  // Varsayılan yön `viewFit.VIEW_DIRECTION`ın yatay bileşenidir (0.6, 0.5).
  return fallbackUnit || unit(0.6, 0.5);
}

/**
 * Ön ayarın bakış yönü (hedeften kameraya): yatay yön KORUNUR, yükseliş ön
 * ayardan gelir.
 *
 * @param {{x?:number,z?:number}|null} current — kameranın şu anki yatay yönü
 * @param {string} id — `LIVE_VIEW_ANGLES` kimliği
 * @returns {{x:number,y:number,z:number}|null} bilinmeyen kimlikte `null`
 */
export function directionForViewAngle(current, id) {
  const preset = viewAngle(id);
  if (!preset) return null;
  return elevationDirection(horizontalAzimuth(current), preset.elevationDeg);
}

/**
 * Bakış yönünün yükselişi (derece, 0 = ufuk · 90 = tam üstten).
 * Okunamayan yönde `null` (uydurma açı yok).
 */
export function elevationOf(direction) {
  const x = Number(direction?.x);
  const y = Number(direction?.y);
  const z = Number(direction?.z);
  if (![x, y, z].every(Number.isFinite)) return null;
  const horizontal = Math.hypot(x, z);
  if (horizontal < 1e-9 && Math.abs(y) < 1e-9) return null;
  return (Math.atan2(Math.abs(y), horizontal) * 180) / Math.PI;
}

/**
 * Şu anki yöne karşılık gelen ön ayar (yoksa `null`).
 *
 * Yalnız YÜKSELİŞ karşılaştırılır: azimut operatörün kendi döndürmesidir
 * (haritanın yönü), ön ayar onu değiştirmez.
 *
 * @param {{x?:number,y?:number,z?:number}|null} direction
 * @param {number} [toleranceDeg=3] — ölçüm payı
 */
export function activeViewAngle(direction, toleranceDeg = 3) {
  const elevation = elevationOf(direction);
  if (elevation === null) return null;
  const tolerance = Number(toleranceDeg) > 0 ? Number(toleranceDeg) : 3;
  let best = null;
  for (const preset of LIVE_VIEW_ANGLES) {
    const delta = Math.abs(preset.elevationDeg - elevation);
    if (delta > tolerance) continue;
    if (!best || delta < best.delta) best = { id: preset.id, delta };
  }
  return best?.id ?? null;
}
