/**
 * trackVisibility.js — İZ BAŞINA GÖRÜNÜRLÜK: "ölçüm yok" ile "gövde yok"
 * ayrımı (saf, DOM'suz, testli).
 *
 * Neden ayrı modül: defter/iz katmanı bir tespiti yeniden bulamadığında yalnız
 * `misses` sayısını taşır; panel ise tek sözcükle ("önceki turdan") susar. Bu,
 * üç AYRI olguyu aynı etikete sıkıştırıyordu:
 *
 *   1. gövde bu tazelemede ÖLÇÜLDÜ            → `seen`
 *   2. taranan alan içinde ama bulunamadı     → `occluded` (örtük)
 *   3. son konumu taranan çerçevenin DIŞINDA  → `out_of_frame` (kadraj dışı)
 *   4. geri çekme eşiği aşıldı                → `lost` (kayıp; listeden düşer)
 *
 * Kurallar (TEK kaynak; ikinci bir durum kuralı yazma):
 *  - `misses` defterin/izleyicinin kendi sayısıdır (`tracking.misses` önce,
 *    yoksa `ledger.misses`) — burada yeniden sayılmaz.
 *  - `misses > 0` yalnız "TARANDI ve bulunamadı" demektir (defter kapsama
 *    kuralı); taranmayan alan eksik sayılmaz.
 *  - `out_of_frame` ÖLÇÜLEN çerçeveye göredir. Tespit x/z'si 0 MERKEZLİDİR
 *    (`structureMerge`/`buildStructureDetections` sözleşmesi): sınır
 *    `|x| ≤ widthM/2`, `|z| ≤ lengthM/2`. Çerçeve yoksa bu durum İDDİA
 *    EDİLMEZ (`inside:null`).
 *  - Eşik: izin/defterin kendi `retractPasses`i; yoksa
 *    `liveDetectionLedger.LEDGER_RETRACT_PASSES` (gösterim histerezisi).
 *
 * SINIR: kadraj dışı, "nesne odanın dışında" kanıtı değildir — yalnız son
 * ölçülen konumun o an taranan pencerenin dışında kaldığını söyler (operatör
 * haritayı kaydırmış, pencere küçülmüş olabilir).
 */

import { LEDGER_RETRACT_PASSES } from "./liveDetectionLedger.js";

/** Görünürlük durumları (tek sözlük). */
export const VISIBILITY = Object.freeze({
  SEEN: "seen",
  OCCLUDED: "occluded",
  OUT_OF_FRAME: "out_of_frame",
  LOST: "lost",
});

/** Satır/rozet etiketleri — panel kendi sözcüğünü yazmaz. */
export const VISIBILITY_LABELS = Object.freeze({
  seen: "görüldü",
  occluded: "örtük",
  out_of_frame: "kadraj dışı",
  lost: "kayıp",
});

/** Rozet `title` açıklamaları (ölçümü söyler, tahmin yazmaz). */
export const VISIBILITY_NOTE = Object.freeze({
  occluded: "bu tazelemede taranan alanda bulunamadı — örtük",
  out_of_frame: "son ölçülen konum taranan çerçevenin dışında",
  lost: "geri çekme eşiği aşıldı — kayıp",
});

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Son ölçülen konum taranan çerçevenin içinde mi?
 * `null` = ölçülemedi (çerçeve ya da koordinat yok) — "dışarıda" denmez.
 *
 * @param {object} detection
 * @param {{widthM:number, lengthM:number}|null} frame
 * @param {number} [marginM] — kenar payı (m); 0 = tam sınır
 * @returns {boolean|null}
 */
export function insideFrame(detection, frame = null, marginM = 0) {
  const x = num(detection?.x);
  const z = num(detection?.z);
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  if (x === null || z === null || !(width > 0) || !(length > 0)) return null;
  const margin = Number.isFinite(Number(marginM)) ? Math.max(0, Number(marginM)) : 0;
  // x/z MERKEZ koordinatıdır: çerçeve 0 etrafında yarı-genişlikle açılır
  // (`liveAnalysis` testi: |x| ≤ widthM/2). Sağ/sol sınır yazma.
  return Math.abs(x) <= width / 2 + margin && Math.abs(z) <= length / 2 + margin;
}

/**
 * Tek tespitin görünürlük durumu.
 *
 * @param {object} detection
 * @param {{frame?:object|null, marginM?:number, lostAfterPasses?:number|null}} [options]
 * @returns {{state:string, label:string, why:string, misses:number, lostAfter:number}}
 */
export function visibilityOf(detection, {
  frame = null,
  marginM = 0,
  lostAfterPasses = null,
} = {}) {
  const rawMisses = detection?.tracking?.misses ?? detection?.ledger?.misses;
  const misses = Math.max(0, Math.floor(Number(rawMisses) || 0));
  const retract = Number(detection?.ledger?.retractPasses);
  const fallback = Number.isFinite(retract) && retract > 0
    ? Math.floor(retract)
    : LEDGER_RETRACT_PASSES;
  const lostAfter = Math.max(
    1,
    Math.floor(Number.isFinite(Number(lostAfterPasses)) && Number(lostAfterPasses) > 0
      ? Number(lostAfterPasses)
      : fallback),
  );
  const base = { misses, lostAfter };
  if (misses === 0) {
    return { ...base, state: VISIBILITY.SEEN, label: VISIBILITY_LABELS.seen, why: "" };
  }
  if (insideFrame(detection, frame, marginM) === false) {
    return { ...base, state: VISIBILITY.OUT_OF_FRAME, label: VISIBILITY_LABELS.out_of_frame, why: VISIBILITY_NOTE.out_of_frame };
  }
  if (misses >= lostAfter) {
    return { ...base, state: VISIBILITY.LOST, label: VISIBILITY_LABELS.lost, why: VISIBILITY_NOTE.lost };
  }
  return { ...base, state: VISIBILITY.OCCLUDED, label: VISIBILITY_LABELS.occluded, why: VISIBILITY_NOTE.occluded };
}

/**
 * Her tespitin `visibility` alanını yaz (girdi DEĞİŞTİRİLMEZ).
 *
 * @param {Array} detections
 * @param {object} [options] `visibilityOf` seçenekleri
 * @returns {Array<object>}
 */
export function stampVisibility(detections = [], options = {}) {
  return (Array.isArray(detections) ? detections : [])
    .filter((detection) => detection && typeof detection === "object")
    .map((detection) => ({ ...detection, visibility: visibilityOf(detection, options) }));
}

/**
 * Durum sayıları (durum alanı yoksa `seen` sayılmaz — ölçülmeden iddia yok).
 *
 * @param {Array} detections
 * @returns {{seen:number, occluded:number, outOfFrame:number, lost:number, total:number}}
 */
export function visibilityCounts(detections = []) {
  const counts = { seen: 0, occluded: 0, outOfFrame: 0, lost: 0, total: 0 };
  for (const detection of Array.isArray(detections) ? detections : []) {
    const state = detection?.visibility?.state;
    counts.total += 1;
    if (state === VISIBILITY.SEEN) counts.seen += 1;
    else if (state === VISIBILITY.OCCLUDED) counts.occluded += 1;
    else if (state === VISIBILITY.OUT_OF_FRAME) counts.outOfFrame += 1;
    else if (state === VISIBILITY.LOST) counts.lost += 1;
  }
  return counts;
}

/**
 * Tek satır özet — yalnız sıfırdan farklı durumlar yazılır; hiç tespit yoksa
 * boş dize (panel "0 görüldü" gibi cümle basmaz).
 *
 * @param {{seen?:number, occluded?:number, outOfFrame?:number, lost?:number, total?:number}|null} counts
 * @returns {string} ör. "görüldü 3 · örtük 1 · kadraj dışı 1"
 */
export function visibilitySummaryText(counts = null) {
  if (!counts || !(Number(counts.total) > 0)) return "";
  const parts = [];
  const push = (value, label) => {
    const n = Number(value) || 0;
    if (n > 0) parts.push(`${label} ${n}`);
  };
  push(counts.seen, VISIBILITY_LABELS.seen);
  push(counts.occluded, VISIBILITY_LABELS.occluded);
  push(counts.outOfFrame, VISIBILITY_LABELS.out_of_frame);
  push(counts.lost, VISIBILITY_LABELS.lost);
  return parts.join(" · ");
}
