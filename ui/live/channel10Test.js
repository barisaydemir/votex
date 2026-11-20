/**
 * Kanal #10 mıknatıs testi — yalnızca #10'un ham değişimini ölçer.
 *
 * Birim UYDURULMAZ: değer cihazın ham sayısıdır (sütun 9, 0 tabanlı). Sonuç
 * "ham sayı" olarak yazılır; fiziksel birim (ör. gauss/µT) bilinmediği için
 * hiçbir dönüşüm yapılmaz.
 */

import { padDisplayValue } from '../device/rawDump.js';

/** Kanal #10'un 0 tabanlı sütun indeksi. */
export const CHANNEL_10_INDEX = 9;

/** Baz çizgisi süresi (ms) — cihaz hareketsizken ölçülür. */
export const CHANNEL_10_BASELINE_MS = 10_000;

/** Adım yönergeleri: sıra ve metin. */
export const CHANNEL_10_STEPS = Object.freeze([
  Object.freeze({
    id: 'baseline',
    seconds: 10,
    instruction: 'Mıknatıs yokken cihaz hiç oynamadan dursun — baz çizgisi ölçülüyor.',
  }),
  Object.freeze({
    id: 'magnet',
    seconds: 5,
    instruction: 'Mıknatısı #10 sensörüne yaklaştır ve 5 s tut; sonra uzaklaştır. Bu adımı 3–4 kez tekrarla.',
  }),
]);

/**
 * Bir satırdan #10 değerini okur. Sayı değilse `null`.
 * @param {unknown} row
 * @returns {number | null}
 */
export function channel10Value(row) {
  if (!Array.isArray(row)) return null;
  const v = row[CHANNEL_10_INDEX];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * Ham örneklerden #10 özeti. Baz çizgisi ortalamadır; değişim, baz çizgisinden
 * uzaklığın en büyüğüdür (yukarı/aşağı ayrı ayrı).
 * @param {number[]} baselineSamples  hareketsiz dönemdeki #10 değerleri
 * @param {number[]} magnetSamples    mıknatıs dönemindeki #10 değerleri
 * @returns {{ ok: boolean, baseline: number|null, min: number|null, max: number|null,
 *            maxUp: number|null, maxDown: number|null, count: number, reason: string }}
 */
export function summarizeChannel10(baselineSamples, magnetSamples) {
  const base = (baselineSamples || []).filter((v) => Number.isFinite(v));
  const mag = (magnetSamples || []).filter((v) => Number.isFinite(v));
  if (base.length === 0) {
    return { ok: false, baseline: null, min: null, max: null, maxUp: null, maxDown: null, count: 0,
      reason: 'Baz çizgisi için #10 örneği yok — cihaz bağlı ve akış açık mı?' };
  }
  if (mag.length === 0) {
    return { ok: false, baseline: null, min: null, max: null, maxUp: null, maxDown: null, count: 0,
      reason: 'Mıknatıs adımında #10 örneği yok.' };
  }
  const baseline = base.reduce((a, b) => a + b, 0) / base.length;
  const min = Math.min(...mag);
  const max = Math.max(...mag);
  return {
    ok: true,
    baseline,
    min,
    max,
    maxUp: max - baseline,
    maxDown: baseline - min,
    count: mag.length,
    reason: '',
  };
}

/** Özet metni: yalnızca ham sayılar, birim yok. */
export function channel10SummaryText(summary) {
  if (!summary?.ok) return summary?.reason || 'Özet yok.';
  // Yalnız ekran: 4 haneye tamamlanır (padDisplayValue); kayıt ham kalır.
  const r = (n) => padDisplayValue(Math.round(n));
  return `#10 ham değer: baz çizgisi ${r(summary.baseline)} · en düşük ${r(summary.min)} · en yüksek ${r(summary.max)} · `
    + `baz çizgisinden en büyük sapma +${r(summary.maxUp)} / −${r(summary.maxDown)} (ham sayı, ${summary.count} örnek)`;
}
