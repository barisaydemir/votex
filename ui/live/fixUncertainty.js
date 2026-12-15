/**
 * fixUncertainty.js — her düzeltmenin ZAMAN ve KONUM belirsizliği (saf + testli).
 *
 * Davranış DEĞİŞMEZ: yalnız alan yazılır (dürüstlük). Çağıran ölçüm
 * vermezse alan YAZILMAZ — sayı uydurulmaz.
 *
 * Girdiler ölçümden gelir: `cadenceMs` (oturum kadansı), `p90Ms` (oturum
 * boşluk p90'ı), `burstFrames` (bu varıştaki kare sayısı), `stepM` (hücre
 * adımı, m). Zaman belirsizliği = demet yayılımının yarısı + jitter'ın yarısı;
 * konum belirsizliği = o zaman, hücre adımı cinsinden.
 */

export const FIX_UNCERTAINTY_VERSION = 1;

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * @param {{cadenceMs?:number|null, p90Ms?:number|null, burstFrames?:number,
 *   stepM?:number|null}} [input]
 * @returns {{timeUncertaintyMs:number, positionSigmaM:number|null,
 *   version:number, note:string}|null} — ölçüm yoksa null
 */
export function fixUncertainty({
  cadenceMs = null,
  p90Ms = null,
  burstFrames = 1,
  stepM = null,
} = {}) {
  const cadence = finite(cadenceMs);
  if (cadence === null || cadence <= 0) return null;
  const p90 = finite(p90Ms);
  const burst = Math.max(1, Math.floor(finite(burstFrames) ?? 1));
  const jitter = p90 !== null && p90 > cadence ? p90 - cadence : 0;
  // Demette n kare varsa yayılım (n−1)·kadans; yarısı belirsizliktir.
  const spread = (burst - 1) * cadence;
  const timeUncertaintyMs = Math.round(spread / 2 + jitter / 2);
  const step = finite(stepM);
  const positionSigmaM = step !== null && step > 0
    ? Number((step * (timeUncertaintyMs / cadence)).toFixed(3))
    : null;
  return {
    version: FIX_UNCERTAINTY_VERSION,
    timeUncertaintyMs,
    positionSigmaM,
    note: `±${timeUncertaintyMs} ms · ±${positionSigmaM ?? "—"} m`,
  };
}

/**
 * Düzeltmelere belirsizliği YAZAR (kopya üzerinde; girdi dizisi değişmez).
 * @param {Array<object>} detections
 * @param {object|null} uncertainty `fixUncertainty` çıktısı
 * @returns {Array<object>}
 */
export function stampFixUncertainty(detections, uncertainty) {
  const list = Array.isArray(detections) ? detections : [];
  if (!uncertainty || typeof uncertainty !== "object") return list;
  return list.map((detection) => (
    detection && typeof detection === "object"
      ? {
        ...detection,
        timeUncertaintyMs: uncertainty.timeUncertaintyMs,
        positionSigmaM: uncertainty.positionSigmaM,
      }
      : detection
  ));
}
