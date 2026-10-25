/**
 * reconnectPolicy.js — cihaz bağlantısı koptuğunda YENİDEN BAĞLANMA kararı
 * (saf + testli).
 *
 * Neden ayrı modül: sahada BLE/COM bağlantısı düşüyor ve operatör fark etmeden
 * saniyeler geçiyor. Panelin kendi `setTimeout` aritmetiğini yazması yerine
 * deneme sayısı, bekleme süresi ve durum metni TEK yerde durur; panel yalnız
 * uygular.
 *
 * Kurallar:
 *  - Bekleme üstel artar (1.5 sn → 3 → 6 → 12 → 24) ve tavanda durur; cihazı
 *    saniyede bir dövmek bataryayı/bağlantıyı yorar.
 *  - Deneme sayısı sınırlıdır: sonsuz döngü operatörün elle bağlanmasını
 *    gizleyen bir "bağlanıyor" yanılsaması üretirdi.
 *  - Bağlıyken hiçbir deneme yapılmaz; sınır aşılırsa "bırakıldı" denir.
 */

/** En fazla kaç otomatik deneme yapılır. */
export const RECONNECT_MAX_ATTEMPTS = 5;
/** İlk bekleme (ms). */
export const RECONNECT_BASE_DELAY_MS = 1500;
/** Bekleme tavanı (ms). */
export const RECONNECT_MAX_DELAY_MS = 30000;

/**
 * n. denemeden önceki bekleme (1 tabanlı).
 * @param {number} attempt
 */
export function reconnectDelayMs(attempt) {
  const n = Math.max(1, Math.floor(Number(attempt) || 1));
  const delay = RECONNECT_BASE_DELAY_MS * 2 ** (n - 1);
  return Math.min(RECONNECT_MAX_DELAY_MS, Math.round(delay));
}

/**
 * Tek karar noktası: bağlıyken `idle`, sınır aşıldıysa `give-up`, zamanı
 * gelmediyse `wait` (kalan ms ile), aksi hâlde `connect` (deneme numarasıyla).
 *
 * @param {{attempt?:number, connected?:boolean, now?:number,
 *   nextAt?:number|null, max?:number}} [input]
 * @returns {{action:'idle'|'give-up'|'wait'|'connect', attempt:number, delayMs:number}}
 */
export function reconnectDecision({
  attempt = 0,
  connected = false,
  now = 0,
  nextAt = null,
  max = RECONNECT_MAX_ATTEMPTS,
} = {}) {
  if (connected) return { action: "idle", attempt: 0, delayMs: 0 };
  const done = Math.max(0, Math.floor(Number(attempt) || 0));
  const limit = Math.max(1, Math.floor(Number(max) || RECONNECT_MAX_ATTEMPTS));
  if (done >= limit) return { action: "give-up", attempt: done, delayMs: 0 };
  const at = Number(now);
  const due = Number(nextAt);
  if (Number.isFinite(at) && Number.isFinite(due) && at < due) {
    return { action: "wait", attempt: done, delayMs: Math.max(0, due - at) };
  }
  return { action: "connect", attempt: done + 1, delayMs: 0 };
}

/**
 * Durum satırı metni — deneme sayısı, kalan süre ve son hata ÖLÇÜLENDEN gelir.
 *
 * @param {{attempt?:number, max?:number, nextInMs?:number, error?:string}} [input]
 */
export function reconnectText({
  attempt = 0,
  max = RECONNECT_MAX_ATTEMPTS,
  nextInMs = 0,
  error = "",
} = {}) {
  const limit = Math.max(1, Math.floor(Number(max) || RECONNECT_MAX_ATTEMPTS));
  const done = Math.max(0, Math.floor(Number(attempt) || 0));
  const detail = String(error ?? "").trim();
  if (done >= limit) {
    return detail
      ? `yeniden bağlanma bırakıldı (${limit}/${limit}) — ${detail}`
      : `yeniden bağlanma bırakıldı (${limit}/${limit}) — elle bağlanın`;
  }
  const wait = Math.max(0, Number(nextInMs) || 0);
  const when = wait > 0 ? `${(wait / 1000).toFixed(1)} sn sonra` : "şimdi";
  const next = Math.min(done + 1, limit);
  const base = `yeniden bağlanılıyor (${next}/${limit}) · ${when}`;
  return detail ? `${base} · ${detail}` : base;
}
