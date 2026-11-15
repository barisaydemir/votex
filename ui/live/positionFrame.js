/**
 * positionFrame.js — ALAN ÇERÇEVESİ (saf + testli): gerçek beyan → konum izi → yedek.
 *
 * Neden: konum kanalı reddedildiğinde noktalar tarama sırası ızgarasına
 * yerleştiriliyordu ve her hücre 1 m sayılıyordu. 13 291 ölçümlük gerçek
 * kayıtta karekök kuralı 96 × 96 hücre → ~96 m "alan" üretiyordu; alan ölçüyle
 * değil ÖRNEK SAYISIYLA büyüyordu.
 *
 * Kural (tek yer):
 * - Kayıt künyesinde gerçek alan (frame) varsa alan ÖNCE ondan gelir.
 * - Yoksa konum modülünün izinin gerçek x/y yayılımı kullanılır ("iz tahmini").
 * - İkisi de yoksa sabit görünüm yedeği (`FRAME_FALLBACK_M`) kullanılır ve
 *   metin ölçü iddia etmez. Karekök/örnek sayısı alanı BÜYÜTMEZ.
 */

import { FRAME_FALLBACK_M, liveFrameFromBounds, normaliseFrame } from "../hybrid/frameScale.js";
import { dataPointBounds } from "../hybrid/dataGrid.js";

/** Alan kurmak için gereken en az iz noktası (tek nokta açıklık taşımaz). */
export const POSITION_FRAME_MIN_POINTS = 2;

/** Çerçeve kaynakları — metin ve testler bu kimlikleri okur. */
export const AREA_SOURCE = Object.freeze({
  DECLARED: "declared",
  POSITION: "position",
  FALLBACK: "fallback",
});

/** Pozitif en/boy taşıyan bir beyan mı? (geçersiz/eksik → null) */
export function declaredAreaFrame(value) {
  if (!value || typeof value !== "object") return null;
  const widthM = Number(value.widthM);
  const lengthM = Number(value.lengthM);
  if (!(widthM > 0) || !(lengthM > 0)) return null;
  return normaliseFrame({ widthM, lengthM });
}

/**
 * Konum izinin kapladığı alanı çerçeveye çevirir.
 *
 * @param {{ok?:boolean, points?:Array<{x?:number,y?:number}>}|null} track
 * @returns {{widthM:number,lengthM:number,square:boolean}|null}
 */
export function positionTrackFrame(track) {
  if (!track) return null;
  const points = Array.isArray(track.points) ? track.points : [];
  if (points.length < POSITION_FRAME_MIN_POINTS) return null;
  const frame = liveFrameFromBounds(dataPointBounds(points)).frame;
  return frame || null;
}

/**
 * Yetkili alan çerçevesi — TEK karar.
 *
 * @param {{track?:object|null, declared?:object|null, fallbackM?:number,
 *   preferTrack?:boolean}} [input]
 *   `preferTrack`: CANLI akışta gerçek beyan yoktur; iz varsa alan izden gelir.
 *   Kayıt yolunda `false` (varsayılan): kayıt künyesi ilk tercihtir.
 * @returns {{frame:{widthM:number,lengthM:number,square:boolean},
 *   source:"declared"|"position"|"fallback"}}
 */
export function resolveAreaFrame({
  track = null,
  declared = null,
  fallbackM = FRAME_FALLBACK_M,
  preferTrack = false,
} = {}) {
  const measured = positionTrackFrame(track);
  const declaredFrame = declaredAreaFrame(declared);
  if (preferTrack && measured) {
    return { frame: measured, source: AREA_SOURCE.POSITION };
  }
  if (declaredFrame) {
    return { frame: declaredFrame, source: AREA_SOURCE.DECLARED };
  }
  if (measured) {
    return { frame: measured, source: AREA_SOURCE.POSITION };
  }
  return { frame: normaliseFrame(null, { fallbackM }), source: AREA_SOURCE.FALLBACK };
}
