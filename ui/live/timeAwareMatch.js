/**
 * timeAwareMatch.js — zaman-farkında eşleştirme (saf + testli).
 *
 * Neden: defter eşleştirmesi YALNIZ kutu örtüşmesine bakıyordu. Kareler demet
 * hâlinde ve tur aralığı ~2,5 s olduğu için aynı cisim turdan tura 1 hücre
 * medyan, ~1,1 m p90 kayıyor (ölçüldü: `liveAnalysisChurnProbe`, dondurulmuş
 * ızgarada p90 1,11 m); kayma örtüşmeyi bitirince satır kimliği düşüyor
 * (ölçüldü: 282 yeni tespitin 82'si eşleşmiyor, medyanı 4,06 hücre uzakta).
 *
 * Kural: eşleştirmede satırın kutusu, geçen ZAMANA göre bir miktar GENİŞLETİLİR
 * (dtMs / analiz turu) × hücre adımı, en çok `TIME_MATCH_MAX_CELLS` hücre.
 * Genişletme yalnız `dtMs > 0` iken uygulanır; `dtMs = null/0` davranışı
 * DEĞİŞTİRMEZ (canlı varsayılanı aynı kalır).
 */

/** Analiz turu (ms) — canlı ritim varsayılanı (`liveAnalysis` 2 500 ms). */
export const TIME_MATCH_PASS_MS = 2500;

/** Genişletme tavanı (hücre) — turda ölçülen p90 kaymanın üstünde. */
export const TIME_MATCH_MAX_CELLS = 3;

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Geçen zamana göre genişletme (m): `min(tavan, dt/tur) × hücre adımı`.
 * @param {{dtMs?:number|null, stepM?:number|null, passMs?:number, maxCells?:number}} [input]
 * @returns {number} m (0 = genişletme yok)
 */
export function timePadMeters({ dtMs = null, stepM = null, passMs = TIME_MATCH_PASS_MS, maxCells = TIME_MATCH_MAX_CELLS } = {}) {
  const dt = finite(dtMs);
  const step = finite(stepM);
  if (dt === null || dt <= 0 || step === null || step <= 0) return 0;
  const pass = finite(passMs) > 0 ? finite(passMs) : TIME_MATCH_PASS_MS;
  const cap = finite(maxCells) > 0 ? finite(maxCells) : TIME_MATCH_MAX_CELLS;
  const cells = Math.min(cap, dt / pass);
  return cells * step;
}

/** Kutuyu her yöne `padM` metre genişletir (kutu yoksa null). */
export function expandBoxMeters(box, padM) {
  if (!box) return null;
  const pad = finite(padM);
  if (pad === null || pad <= 0) return box;
  return {
    ...box,
    x0: box.x0 - pad,
    x1: box.x1 + pad,
    z0: box.z0 - pad,
    z1: box.z1 + pad,
    cx: Number.isFinite(Number(box.cx)) ? box.cx : (box.x0 + box.x1) / 2,
    cz: Number.isFinite(Number(box.cz)) ? box.cz : (box.z0 + box.z1) / 2,
  };
}
