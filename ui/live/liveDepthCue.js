/**
 * liveDepthCue.js — 3B sahnede DERİNLİK ipucu (saf, DOM'suz).
 *
 * Neden: gövdeler ölçülen derinliklerinde duruyor ama üstten bakan kamerada
 * yakın/uzak noktalar aynı düzlemde üst üste binince "hangisi daha derin?"
 * okunmuyordu. Seçilen ipucu:
 *
 *   1. gövde SAYDAMLIĞI — yakın gövde daha opak, uzak gövde daha soluk,
 *   2. yüzey→gövde bağ çizgisi + zemin halkasının RENK RAMPI ve saydamlığı —
 *      yakın camgöbeği, uzak mor; uzak bağ daha soluk,
 *   3. mevcut dikey bağ çizgisi (Y=0 → gövde) zemin referansını korur.
 *
 * Ölçülen ayak izi BÜYÜTÜLMEZ/KÜÇÜLTÜLMEZ: kutuyu ölçeğe bağlı boyutla
 * oynatmak "0,7 m metal" ölçüsünü yanlış okuturdu. Bu yüzden boyut yerine
 * opaklık + renk + dikey bağ kullanılır; üçü de yalnız `depthKnown === true`
 * tespitte çalışır (uydurma derinlik yok).
 */

import { leaderSpec } from "./structureLeader.js";

/** Yakın derinlik rengi (camgöbeği) ve uzak derinlik rengi (mor). */
export const DEPTH_CUE_NEAR_COLOR = 0x64f5ff;
export const DEPTH_CUE_FAR_COLOR = 0x6c63ff;

/** Yakın gövdenin opaklık çarpanı; uzakta bu değere iner. */
export const DEPTH_CUE_NEAR_OPACITY = 1;
export const DEPTH_CUE_FAR_OPACITY = 0.58;

/** Bağ çizgisi/halka saydamlığı: yakın belirgin, uzak silik. */
export const DEPTH_CUE_NEAR_STEM_OPACITY = 0.92;
export const DEPTH_CUE_FAR_STEM_OPACITY = 0.4;

const clamp01 = (value) => Math.max(0, Math.min(1, value));

function channel(hex, shift) {
  return (Number(hex) >> shift) & 0xff;
}

/** İki hex rengi doğrusal karıştır (0 = yakın, 1 = uzak). */
export function mixColor(near, far, t) {
  const k = clamp01(Number(t) || 0);
  const part = (shift) => Math.round(channel(near, shift) + (channel(far, shift) - channel(near, shift)) * k);
  return (part(16) << 16) | (part(8) << 8) | part(0);
}

/**
 * Tespitlerin ÖLÇÜLMÜŞ derinlik aralığı (m).
 * @param {Array} detections
 * @returns {{min:number|null, max:number|null, spanM:number}}
 */
export function depthRangeOf(detections = []) {
  let min = null;
  let max = null;
  for (const det of Array.isArray(detections) ? detections : []) {
    const spec = leaderSpec(det);
    if (!spec) continue;
    const depth = Number(spec.depthM);
    if (!Number.isFinite(depth) || depth <= 0) continue;
    if (min === null || depth < min) min = depth;
    if (max === null || depth > max) max = depth;
  }
  return { min, max, spanM: min === null || max === null ? 0 : max - min };
}

/**
 * Bir tespitin derinlik ipucu. Derinlik ölçülmemişse NÖTR döner (renk yok,
 * opaklık 1) — "yüzeyde" varsayımı yapılmaz.
 *
 * @param {object} detection
 * @param {{min?:number|null, max?:number|null, spanM?:number}} [range]
 * @returns {{known:boolean, depthM:number|null, t:number|null,
 *   opacity:number, stemOpacity:number, color:number|null}}
 */
export function depthCueFor(detection, range = {}) {
  const spec = leaderSpec(detection);
  if (!spec) {
    return { known: false, depthM: null, t: null, opacity: 1, stemOpacity: 0, color: null };
  }
  const depthM = Number(spec.depthM);
  if (!(depthM > 0)) {
    return { known: false, depthM: null, t: null, opacity: 1, stemOpacity: 0, color: null };
  }
  const min = Number(range?.min);
  const max = Number(range?.max);
  const span = Number(range?.spanM ?? (Number.isFinite(min) && Number.isFinite(max) ? max - min : 0));
  // Tek derinlikte bant yok: nötr-üstü görünüm (uydurma fark yaratma).
  const t = Number.isFinite(span) && span > 1e-9
    ? clamp01((depthM - min) / span)
    : 0.5;
  return {
    known: true,
    depthM,
    t,
    opacity: DEPTH_CUE_NEAR_OPACITY + (DEPTH_CUE_FAR_OPACITY - DEPTH_CUE_NEAR_OPACITY) * t,
    stemOpacity: DEPTH_CUE_NEAR_STEM_OPACITY
      + (DEPTH_CUE_FAR_STEM_OPACITY - DEPTH_CUE_NEAR_STEM_OPACITY) * t,
    color: mixColor(DEPTH_CUE_NEAR_COLOR, DEPTH_CUE_FAR_COLOR, t),
  };
}

/** Kısa gerekçe (panel/rapor aynı cümleyi okur; ikinci metin yazma). */
export const DEPTH_CUE_NOTE =
  "Derinlik ipucu: yakın gövde opak/camgöbeği, uzak gövde soluk/mor; dikey bağ çizgisi zemine iner (ayak izi ölçüsü değişmez).";
