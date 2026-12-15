/**
 * livePool.js — ADAY HAVUZ çerçevesi (saf, DOM'suz, testli).
 *
 * Neden var: konum kapısı reddettiğinde (#2/#3 = eğim) harita çizilmez ama
 * cihaz kanalları (#10 manyetik prob, #12 lidar mesafesi) ÖLÇÜLMEKTEDİR. Ana havuz
 * bu iki kanalın ölçülen min–maksından kurulur; Z gelirse derinleşir,
 * gelmezse taban düzdür. Bu bir ÖLÇÜM KUTUSUDUR, konum iddiası değil —
 * metin bunu her zaman söyler ("aday").
 *
 * Küçük havuzlar: ölçüm sırasına göre k bitişik pencere; her pencere kendi
 * min–maksını taşır (yerleştirme ölçüm sırasından, konum uydurulmaz).
 * İç dolgu (mavi) + metal (kırmızı) çizimi `liveScene.showLivePool`ta;
 * bu modül yalnız SAYIYI verir.
 */

/** Aday havuz için en az ölçüm (tek örnek kutu değildir). */
export const LIVE_POOL_MIN_SAMPLES = 2;

/** Küçük havuz sayıları (sabit — panelde ayar yok). */
export const LIVE_POOL_SUB_COUNT = 4;

/** Ölçüm yoksa künye (uydurma kutu çizilmez). */
export const LIVE_POOL_NO_MEASUREMENT = "havuz yok — cihaz ekseni ölçülmedi";
/** Harita sahnedeyken gizli kalan havuzun künyesi (sessiz kaybolma yok). */
export const LIVE_POOL_HELD_NOTE = "aday havuz gizli — sahnede harita var · havuz için ▶ Oynat";
/** Eksen oynamıyorsa künye (tek değer kutu değildir). */
export const LIVE_POOL_NO_SPREAD = "havuz yok — cihaz ekseni oynamıyor";

function finiteList(values) {
  return (Array.isArray(values) ? values : [])
    .filter((v) => v !== null && v !== undefined && v !== "")
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
}

function boundsOf(list) {
  if (list.length < LIVE_POOL_MIN_SAMPLES) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const v of list) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return { min, max };
}

/**
 * Ana havuz çerçevesi: x ← #12 (lidar mesafesi · `scan` anahtarı), y ← #10
 * (manyetik prob · tarihsel `lidar` anahtarı), z ← ölçülen Z
 * (eşlenmişse) yoksa düz 0.
 *
 * @param {{lidar?:number[], scan?:number[], z?:number[]}} [input]
 * @returns {{ok:boolean, reason:string|null, x0:number, x1:number, y0:number,
 *   y1:number, z0:number, z1:number, samples:number, note:string}}
 */
export function poolFrameFromDeviceAxes({ lidar = [], scan = [], z = [] } = {}) {
  const base = {
    ok: false,
    reason: LIVE_POOL_NO_MEASUREMENT,
    x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0,
    samples: 0,
    note: LIVE_POOL_NO_MEASUREMENT,
  };
  const xs = finiteList(scan);
  const ys = finiteList(lidar);
  const xb = boundsOf(xs);
  const yb = boundsOf(ys);
  if (!xb || !yb) return base;
  const zs = finiteList(z);
  const zb = boundsOf(zs);
  if (xb.max === xb.min || yb.max === yb.min) {
    return { ...base, reason: LIVE_POOL_NO_SPREAD, note: LIVE_POOL_NO_SPREAD };
  }
  const frame = {
    ...base,
    ok: true,
    reason: null,
    x0: xb.min, x1: xb.max,
    y0: yb.min, y1: yb.max,
    z0: zb ? zb.min : 0,
    z1: zb ? zb.max : 0,
    samples: Math.min(xs.length, ys.length),
  };
  return { ...frame, note: poolNoteText(frame) };
}

/** Gizli havuz künyesi — panel cümle KURMAZ. */
export function poolHeldNoteText() {
  return LIVE_POOL_HELD_NOTE;
}

/**
 * Havuz künyesi — panel cümle KURMAZ.
 * @param {ReturnType<typeof poolFrameFromDeviceAxes>|null} frame
 */
export function poolNoteText(frame) {
  if (!frame || frame.ok !== true) return LIVE_POOL_NO_MEASUREMENT;
  const flat = frame.z1 === frame.z0 ? " · taban düz (Z yok)" : "";
  return `aday havuz (#12 × #10 ölçü aralığı · ${frame.samples} ölçüm${flat})`;
}

/**
 * Küçük havuzlar: ölçüm sırasına göre k bitişik pencere.
 *
 * @param {{lidar?:number[], scan?:number[], count?:number}} [input]
 * @returns {Array<{index:number, x0:number, x1:number, y0:number, y1:number, count:number}>}
 */
export function subPoolFrames({ lidar = [], scan = [], count = LIVE_POOL_SUB_COUNT } = {}) {
  const xs = finiteList(scan);
  const ys = finiteList(lidar);
  const n = Math.min(xs.length, ys.length);
  const k = Math.max(1, Math.floor(Number(count) || 0));
  if (n < LIVE_POOL_MIN_SAMPLES || k <= 0) return [];
  const out = [];
  const size = Math.ceil(n / k);
  for (let w = 0; w < k; w += 1) {
    const from = w * size;
    if (from >= n) break;
    const to = Math.min(n, from + size);
    const wx = xs.slice(from, to);
    const wy = ys.slice(from, to);
    if (wx.length === 0 || wy.length === 0) continue;
    out.push({
      index: w,
      x0: Math.min(...wx), x1: Math.max(...wx),
      y0: Math.min(...wy), y1: Math.max(...wy),
      count: to - from,
    });
  }
  return out;
}
