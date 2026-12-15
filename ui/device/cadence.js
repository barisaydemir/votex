/**
 * cadence.js — örnek KADANSI ve DEMET-FARKINDA damgalama (saf + testli).
 *
 * Neden: cihaz zaman damgası göndermiyor; her satır bilgisayarın varış anıyla
 * damgalanıyor. Ölçüldü (`cihaz-ble-20261203-092952`, 540,6 sn, 9 733 kare):
 * karelerin **%27,7**'si ≤3 ms'lik DEMETLER hâlinde, **%54,2**'si 41–70 ms
 * arayla geliyor; demet arası medyan **60 ms**, p90 **119 ms**. Yani bir
 * demetin içindeki karelerin gerçek örnekleme anı bilinmiyor: hepsi aynı varışa
 * yazılırsa zaman ±60 ms kayar.
 *
 * Kural: ham varış damgası KORUNUR; demetteki her kareye `T − (n−1−i)·kadans`
 * ara zamanı verilir (son kare T'de, ilk kare en eskide) ve demet içi SIRA
 * korunur. Kadans OTURUMDAN ölçülür (demet arası boşlukların medyanı); ölçüm
 * yoksa varsayılan 60 ms — sayı uydurulmaz.
 *
 * Sessizlik kapısı da oturumdan türetilir: `2,5 × p90`, TABAN değerin altına
 * inmez (kanıt: arşivde en büyük gerçek boşluk 1 399 ms → taban 2 500 ms) ve
 * 8 s'yi aşmaz. Yavaş cihazda kapı büyür (yanlış alarm azalır), hızlı cihazda
 * taban korunur — kapı asla kanıtsız DARALTILMAZ.
 */

/** Ölçüm yokken varsayılan kadans (ms) — arşiv medyanıyla aynı. */
export const CADENCE_DEFAULT_MS = 60;

/** Kadans penceresi: son bu kadar demet arası boşluk (örnek). */
export const CADENCE_WINDOW = 96;

/** p90 için gereken en az örnek — az örnekle eşik türetilmez. */
export const CADENCE_MIN_SAMPLES = 8;

/** Bu süreden kısa boşluk DEMET içidir (kadans örneği sayılmaz). */
export const BURST_MAX_GAP_MS = 3;

/** Kapı = oturum p90'ının bu katı (taban değerin altına inmez). */
export const SILENCE_GATE_FACTOR = 2.5;

/** Kapı tavanı (ms) — çok yavaş cihazda bile bu süreden sonra uyarı düşer. */
export const SILENCE_GATE_MAX_MS = 8000;

/** Kapı bu adıma YUKARI yuvarlanır (ms). */
export const SILENCE_GATE_STEP_MS = 100;

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Sıralı dizinin yüzdelik değeri (seçim: `sorted[floor(n·p)]`, arşivle aynı). */
function percentile(sorted, p) {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[index];
}

/**
 * Oturum kadans ölçer: `sampleGap` çağrıları arasındaki boşlukları biriktirir,
 * medyan kadans ve p90 verir. Demet içi boşluk (≤3 ms) ve çok büyük boşluk
 * (>8 s, sessizlik) kadans örneği DEĞİLDİR.
 */
export function createCadenceMeter({ fallbackMs = CADENCE_DEFAULT_MS, window = CADENCE_WINDOW } = {}) {
  const fallback = finite(fallbackMs) > 0 ? finite(fallbackMs) : CADENCE_DEFAULT_MS;
  const limit = Math.max(8, Math.floor(Number(window) || CADENCE_WINDOW));
  let gaps = [];

  return {
    /** Bir boşluk örneği ekle; demet içi ve sessizlik boşlukları atlanır. */
    sampleGap(ms) {
      const gap = finite(ms);
      if (gap === null) return this.snapshot();
      if (gap <= BURST_MAX_GAP_MS) return this.snapshot();
      if (gap > SILENCE_GATE_MAX_MS) return this.snapshot();
      gaps.push(gap);
      if (gaps.length > limit) gaps = gaps.slice(gaps.length - limit);
      return this.snapshot();
    },
    /** Ölçülen örnek sayısı. */
    count() {
      return gaps.length;
    },
    /** Medyan kadans (ms); örnek yoksa varsayılan (uydurma sayı yazılmaz). */
    cadenceMs() {
      if (!gaps.length) return fallback;
      const sorted = gaps.slice().sort((a, b) => a - b);
      return percentile(sorted, 0.5);
    },
    /** p90 boşluk (ms); yeterli örnek yoksa null. */
    p90Ms() {
      if (gaps.length < CADENCE_MIN_SAMPLES) return null;
      const sorted = gaps.slice().sort((a, b) => a - b);
      return percentile(sorted, 0.9);
    },
    snapshot() {
      return { count: gaps.length, cadenceMs: this.cadenceMs(), p90Ms: this.p90Ms() };
    },
    reset() {
      gaps = [];
      return this.snapshot();
    },
  };
}

/**
 * Demet-farkında ara zamanlar: `n` kare tek varışta geldiyse son kare `T`de,
 * ilki `T − (n−1)·kadans`ta sayılır. Ham varış AYRICA saklanır (çağıran onu
 * `arrivedAt`ta tutar); bu dizi yalnız birleştirmenin kullandığı zamandır.
 *
 * @param {number} receivedMs demetin varış anı (bilgisayar saati, ms)
 * @param {number} count demetteki kare sayısı
 * @param {number} [cadenceMs] oturum kadansı (yoksa varsayılan)
 * @returns {number[]} artan sırada etkin zamanlar (demet içi sıra korunur)
 */
export function burstEffectiveTimes(receivedMs, count, cadenceMs = CADENCE_DEFAULT_MS) {
  const t = finite(receivedMs);
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (t === null || n <= 0) return [];
  const step = finite(cadenceMs) > 0 ? finite(cadenceMs) : CADENCE_DEFAULT_MS;
  const out = [];
  for (let i = 0; i < n; i += 1) out.push(Math.round(t - (n - 1 - i) * step));
  return out;
}

/**
 * Oturumdan türetilen sessizlik kapısı (ms).
 *
 * `baseMs` çağırandan gelir (`linkHealth.LINK_SILENT_MS`) — burada İKİNCİ bir
 * eşik sabiti yazılmaz. Ölçüm yoksa ya da `baseMs` okunamazsa `null` döner
 * (kapı DEĞİŞMEZ). Kural: `2,5 × p90`, tabanın altına inmez, 100 ms'ye
 * yukarı yuvarlanır, 8 s'de durur.
 *
 * @param {{baseMs?:number, p90Ms?:number|null, samples?:number}} [input]
 * @returns {number|null}
 */
export function sessionSilenceGateMs({ baseMs, p90Ms, samples = 0 } = {}) {
  const base = finite(baseMs);
  const p90 = finite(p90Ms);
  const count = Math.max(0, Math.floor(Number(samples) || 0));
  if (base === null || base <= 0) return null;
  // Ölçüm yoksa ya da tabanın altında bir p90 varsa taban korunur (daraltma yok).
  if (p90 === null || p90 <= 0 || count < CADENCE_MIN_SAMPLES) return base;
  const target = SILENCE_GATE_FACTOR * p90;
  if (target <= base) return base;
  const stepped = Math.ceil(target / SILENCE_GATE_STEP_MS) * SILENCE_GATE_STEP_MS;
  return Math.min(SILENCE_GATE_MAX_MS, stepped);
}
