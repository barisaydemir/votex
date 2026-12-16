/**
 * deviceTargetLink.js — "CİHAZ → OBJE" SATIRI (saf, DOM'suz).
 *
 * Neden ayrı: `hybrid/targetRange` iki nokta arasındaki menzil/kerterizi
 * hesaplar, ama canlı kartta bu satırın CİHAZ ayağı yoktu — yalnız tarama
 * sırasındaki son nokta yazılıyordu. Bu modül, ölçülmüş sensör izi
 * (`device/positionTrack`) ile tespitin konumunu AYNI uzayda birleştirir ve
 * tek cümle üretir:
 *
 *   "cihaz → obje: 5 m · 53,1° · veri çerçevesi"
 *
 * Dürüstlük kapıları:
 *  - Cihaz izi `measured` değilse (kalibrasyon yok / kapı reddetti / satır yok)
 *    SAYI YAZILMAZ: "cihaz → obje: ölçüm yok — <sebep>" denir.
 *  - Tespitin konumu okunamıyorsa (scanX/scanY yok) yine sayı yazılmaz.
 *  - Menzil/kerteriz hesabı burada YENİDEN yazılmaz: tek kaynak `targetRange`;
 *    bu modül yalnız iki ucu aynı uzaya koyar.
 *  - Kerteriz veri çerçevesindedir (0° = +x); kuzey iddiası yoktur
 *    (`RANGE_FRAME_NOTE`).
 *
 * @module deviceTargetLink
 */

import { nearestTarget } from "../hybrid/targetRange.js";
import { devicePositionReason, lastTrackPoint } from "../device/positionTrack.js";

/** Ölçüm yokken satırın başı — tek kaynak. */
export const DEVICE_TARGET_PREFIX = "cihaz → obje";

/** Cihaz izi metredir (kalibrasyon böler); birim iddiası çağırandan gelmez. */
export const DEVICE_TARGET_UNIT = "m";

/**
 * Cihaz izi + tespitler → tek satır.
 *
 * @param {{track?:object|null, detections?:Array, unit?:string|null}} [input]
 * @returns {string}
 */
export function deviceTargetNote({ track = null, detections = [], unit = DEVICE_TARGET_UNIT } = {}) {
  const from = lastTrackPoint(track);
  if (!from) {
    return `${DEVICE_TARGET_PREFIX}: ölçüm yok — ${devicePositionReason(track)}`;
  }
  const list = Array.isArray(detections) ? detections : [];
  const targets = list
    .map((det) => ({
      name: typeof det?.label === "string" && det.label ? det.label : null,
      x: det?.scanX,
      y: det?.scanY,
    }))
    .filter((target) => target.x !== null && target.x !== undefined
      && target.y !== null && target.y !== undefined);
  if (list.length === 0) {
    return `${DEVICE_TARGET_PREFIX}: ölçüm yok — tespit yok`;
  }
  if (targets.length === 0) {
    return `${DEVICE_TARGET_PREFIX}: ölçüm yok — tespitin konumu okunamadı`;
  }
  const near = nearestTarget({ from, targets, unit });
  if (!near.ok) {
    return `${DEVICE_TARGET_PREFIX}: ölçüm yok — ${near.reason}`;
  }
  const skipped = near.skipped ? ` · ${near.skipped} hedefte konum yok` : "";
  // Uzunluk birimi `targetRange`ten gelir: kalibrasyonlu iz metredir, bu yüzden
  // `m` yazılır; kanıtsız uzayda çağıran `unit:null` verirse metin "birim" der.
  return `${DEVICE_TARGET_PREFIX}: ${near.best.text}${skipped}`;
}
