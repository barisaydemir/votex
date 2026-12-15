/**
 * analysisBudget.js — duyarlı analiz bütçesi (Fikir 9).
 *
 * Eş zamanlı analiz bugüne kadar YALNIZ zaman aralığıyla sınırlanıyordu
 * (`shouldAutoAnalyze.minIntervalMs`): 1 s seçimi 80 analiz/dk, 2,5 s 24/dk,
 * 5 s 12/dk. Ama ölçüm (0.4.520, `reports/canli-sinyal/analiz-churn.md`)
 * gösterdi ki analiz turunun MALİYETİ turlar arasında 10–84 ms arasında
 * değişiyor; sabit aralık pahalı turda analizi yine aynı sıklıkta koşturup
 * arayüzün %8'ini yiyebiliyor. Bütçe kuralı bu yüzden maliyeti de okur:
 *
 *   seçilen aralık + ölçülen son analiz süresi → sonraki en kısa aralık
 *
 * Kural: analiz, duvar saatının en fazla `ANALYSIS_BUDGET_SHARE` kadarını
 * kullanabilir. Son analiz `costMs` sürdüyse bir sonraki analiz en az
 * `costMs / share` ms sonra koşar; seçilen aralık bunu zaten karşılıyorsa
 * seçilen aralık AYNEN kalır. Üst sınır `ANALYSIS_BUDGET_MAX_INTERVAL_MS`.
 *
 * Bu bir "daha çok analiz" kuralı değildir: yalnız pahalı turda seyreltir;
 * operatörün seçtiği aralığın ALTINA inmez, elle 🔎 analizini sınırlamaz.
 * Ölçüm tur simülasyonudur (gerçek BLE/operatör etkileşimi yok); maliyet
 * gerçek kayıttan ölçülür (`scripts/liveAnalysisBudgetProbe.mjs`).
 */

import {
  normaliseAutoAnalyzeInterval,
} from "./liveAnalysis.js";

/** Analiz, duvar saatının en fazla bu payını kullanabilir (%5). */
export const ANALYSIS_BUDGET_SHARE = 0.05;

/** Bütçenin uzatabileceği en uzun aralık (ms) — seçici en fazla 5 s sunar. */
export const ANALYSIS_BUDGET_MAX_INTERVAL_MS = 10_000;

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Sonraki eş zamanlı analiz aralığını bütçeyle hesapla.
 *
 * @param {{selectedMs?:number|null, costMs?:number|null,
 *   share?:number, maxMs?:number}} [input]
 *   `selectedMs`: operatörün seçtiği aralık (1 s · 2,5 s · 5 s).
 *   `costMs`: son analiz turunun ÖLÇÜLEN toplam süresi (ms); yoksa bütçe
 *   devreye girmez ve seçilen aralık aynen döner.
 *   `share`: analiz için ayrılan duvar saati payı (0–1).
 *   `maxMs`: bütçenin uzatabileceği üst sınır.
 * @returns {{intervalMs:number, selectedMs:number, requiredMs:number|null,
 *   costMs:number|null, share:number, maxMs:number, stretched:boolean}}
 */
export function analysisBudgetInterval({
  selectedMs = null,
  costMs = null,
  share = ANALYSIS_BUDGET_SHARE,
  maxMs = ANALYSIS_BUDGET_MAX_INTERVAL_MS,
} = {}) {
  const selected = normaliseAutoAnalyzeInterval(selectedMs);
  const maxRaw = finite(maxMs);
  const max = maxRaw !== null && maxRaw > 0
    ? Math.max(selected, Math.floor(maxRaw))
    : Math.max(selected, ANALYSIS_BUDGET_MAX_INTERVAL_MS);
  // Üst sınır seçilenin ALTINA inemez: bozuk `maxMs` aralığı kısaltmaz.
  const shareRaw = finite(share);
  const shareValue = shareRaw !== null && shareRaw > 0 && shareRaw < 1
    ? shareRaw
    : ANALYSIS_BUDGET_SHARE;
  const cost = finite(costMs);
  if (cost === null || cost <= 0) {
    return {
      intervalMs: selected,
      selectedMs: selected,
      requiredMs: null,
      costMs: null,
      share: shareValue,
      maxMs: max,
      stretched: false,
    };
  }
  const required = Math.max(0, Math.ceil(cost / shareValue));
  const interval = Math.min(max, Math.max(selected, required));
  return {
    intervalMs: interval,
    selectedMs: selected,
    requiredMs: required,
    costMs: cost,
    share: shareValue,
    maxMs: max,
    stretched: interval > selected,
  };
}

/**
 * Bütçe kararının okunur satırı (teşhis/log; ikinci hesap yok).
 *
 * @param {ReturnType<typeof analysisBudgetInterval>} budget
 * @returns {string}
 */
export function analysisBudgetText(budget) {
  if (!budget || !Number.isFinite(Number(budget.intervalMs))) {
    return "analiz bütçesi: ölçüm yok";
  }
  const share = Number.isFinite(Number(budget.share))
    ? `%${Math.round(Number(budget.share) * 100)}`
    : "—";
  const head = `analiz bütçesi ${share} · ${fmt(budget.costMs)} ms analiz`
    + ` → ${fmt(budget.intervalMs / 1000)} s aralık`;
  if (budget.stretched !== true) return `${head} · seçilen yeterli`;
  return `${head} · seçilen ${fmt(budget.selectedMs / 1000)} s uzatıldı`;
}

/** Kısa sayı (Türkçe ondalık, gereksiz sıfır yok). */
function fmt(value, digits = 2) {
  const n = finite(value);
  if (n === null) return "—";
  return String(Number(n.toFixed(digits))).replace(".", ",");
}
