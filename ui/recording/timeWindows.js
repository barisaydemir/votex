/**
 * timeWindows.js — KAYIT ANALİZİ: zaman pencereleri (kare kare değerlendirme).
 *
 * Kayıt satırları ZAMAN sırasıyla gelir (14 baytlık çerçevede `adım, zaman`).
 * Bu modül kaydı eşit sayıda ardışık pencereye böler ve bir tespitin kaç ayrı
 * pencerede yeniden ölçüldüğünü sayar. Eşleştirme kuralı YENİ DEĞİL:
 * `structureMerge.sameSizeBand` (ölçü bandı) + merkez yakınlığı (hücre).
 *
 * SINIR: pencere sınırı SAYI iledir (eşit satır sayısı), gerçek zaman damgası
 * okunmuyor — örnekleme hızı sabit varsayılır. Konum yoksa merkez, tarama
 * sırası ızgarasının çerçeve koordinatıdır (hücre); metre iddiası değildir.
 */

import { sameSizeBand } from "../live/structureMerge.js";

/** Varsayılan pencere sayısı (ölçüm sondası aynı değeri kullanır). */
export const TIME_WINDOW_COUNT = 8;

/** Aynı ölçüm sayılmak için izin verilen merkez uzaklığı (hücre). */
export const WINDOW_MATCH_CELLS = 1;

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Noktaları `count` eşit ardışık pencereye böl (son pencere kalanı alır).
 *
 * @param {Array} points
 * @param {number} [count]
 * @returns {Array<Array>}
 */
export function sliceIntoWindows(points = [], count = TIME_WINDOW_COUNT, { overlap = 0 } = {}) {
  const list = Array.isArray(points) ? points : [];
  const wanted = Number.isFinite(Number(count)) && Number(count) >= 2
    ? Math.floor(Number(count))
    : TIME_WINDOW_COUNT;
  if (list.length === 0) return [];
  const windows = Math.min(wanted, list.length);
  const ov = Number.isFinite(Number(overlap)) ? Math.min(0.9, Math.max(0, Number(overlap))) : 0;
  const out = [];
  if (ov === 0) {
    const size = Math.floor(list.length / windows);
    for (let i = 0; i < windows; i += 1) {
      const start = i * size;
      const end = i === windows - 1 ? list.length : start + size;
      out.push(list.slice(start, end));
    }
    return out;
  }
  // ÖRTÜŞMELİ: pencere boyu örtüşme payı kadar büyür, adım küçülür — her
  // pencere en az bir tam adım kayar ve son pencere kaydın sonuna oturur.
  const eff = Math.max(1, windows - (windows - 1) * ov);
  const size = Math.max(1, Math.floor(list.length / eff));
  const stride = Math.max(1, Math.floor(size * (1 - ov)));
  for (let i = 0; i < windows; i += 1) {
    const start = Math.min(i * stride, Math.max(0, list.length - size));
    out.push(list.slice(start, Math.min(list.length, start + size)));
  }
  return out;
}

/**
 * İki tespit aynı ölçüm sayılır mı? Ölçü bandı (tek kaynak) + merkez yakınlığı.
 *
 * @param {object} a
 * @param {object} b
 * @param {{maxCenterM?:number}} [options] — metre cinsinden yarıçap
 */
export function sameMeasurement(a, b, { maxCenterM = 0, requireBand = true } = {}) {
  // `requireBand:false` YALNIZ teşhis içindir (sonda): ölçü bandı eşleşmesi
  // pencere içinde küçülen küme yüzünden tutmuyor olabilir; merkez tek başına
  // "aynı yere yeniden ölçüm" var mı sorusunu ayırır.
  if (requireBand && !sameSizeBand(a, b)) return false;
  const ax = num(a?.x);
  const az = num(a?.z);
  const bx = num(b?.x);
  const bz = num(b?.z);
  if (ax === null || az === null || bx === null || bz === null) return false;
  const limit = Number.isFinite(Number(maxCenterM)) && Number(maxCenterM) > 0
    ? Number(maxCenterM)
    : 0;
  const dx = ax - bx;
  const dz = az - bz;
  return Math.hypot(dx, dz) <= limit;
}

/**
 * Her tespit için kaç AYRI pencerede yeniden ölçüldüğünü say.
 *
 * @param {Array} detections — tam kaydın tespitleri
 * @param {Array<Array>} perWindowDetections — pencere başına tespit listesi
 * @param {{maxCenterM?:number}} [options]
 * @returns {Array<{index:number, windows:number[], repeat:number}>}
 */
export function temporalRepeats(detections = [], perWindowDetections = [], { maxCenterM = 0, requireBand = true } = {}) {
  const base = Array.isArray(detections) ? detections : [];
  const windows = Array.isArray(perWindowDetections) ? perWindowDetections : [];
  return base.map((detection, index) => {
    const hits = [];
    windows.forEach((list, windowIndex) => {
      if (!Array.isArray(list) || list.length === 0) return;
      if (list.some((candidate) => sameMeasurement(detection, candidate, { maxCenterM, requireBand }))) {
        hits.push(windowIndex);
      }
    });
    return { index, windows: hits, repeat: hits.length };
  });
}

/**
 * Zaman penceresi hükmü: tekrar = kaç ayrı pencerede görüldü.
 *
 * Hüküm sözlüğü kayıt analiziyle AYNI: tekrar + onay → draw; biri → candidate;
 * hiçbiri → drop. `minWindows` varsayılanı 2'dir (tek pencere tekrar sayılmaz).
 */
export function timeWindowVerdict({
  detections = [],
  repeats = [],
  minWindows = 2,
} = {}) {
  const list = Array.isArray(detections) ? detections : [];
  const byIndex = new Map((Array.isArray(repeats) ? repeats : []).map((r) => [r.index, r]));
  const need = Number.isFinite(Number(minWindows)) && Number(minWindows) >= 2
    ? Math.floor(Number(minWindows))
    : 2;
  const rows = list.map((detection, index) => {
    const repeat = byIndex.get(index)?.repeat ?? 0;
    const repeated = repeat >= need;
    const confirmed = detection?.tier === "confirmed";
    const verdict = repeated && confirmed
      ? "draw"
      : (repeated || confirmed ? "candidate" : "drop");
    return { index, repeat, repeated, confirmed, verdict };
  });
  const countOf = (v) => rows.filter((r) => r.verdict === v).length;
  return {
    rows,
    counts: {
      total: rows.length,
      draw: countOf("draw"),
      candidate: countOf("candidate"),
      drop: countOf("drop"),
    },
  };
}
