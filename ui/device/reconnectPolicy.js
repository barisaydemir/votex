/**
 * reconnectPolicy.js — cihaz bağlantısı koptuğunda YENİDEN BAĞLANMA kararı
 * (saf + testli).
 *
 * Neden ayrı modül: sahada BLE/COM bağlantısı düşüyor ve operatör fark etmeden
 * saniyeler geçiyor. Panelin kendi `setTimeout` aritmetiğini yazması yerine
 * deneme sayısı, bekleme süresi ve durum metni TEK yerde durur; panel yalnız
 * uygular.
 *
 * Kurallar (operatör kararı, 2026-10-30 — bağlantı süresi SINIRSIZ):
 *  - Kopmadan sonra deneme SAYI SINIRI YOKTUR: yalnız operatör elle keserse
 *    durur (hedef silinir, deneme planlanmaz). Eski "5 denemede bırakıldı"
 *    kapısı KALDIRILDI — bırakan taraf olursa operatör sahada kör kalıyordu.
 *  - Bekleme üstel artar (1.5 sn → 3 → 6 → …) ve 30 sn tavanında durur;
 *    cihazı saniyede bir dövmek bataryayı/bağlantıyı yorar.
 *  - Bağlıyken hiçbir deneme yapılmaz.
 */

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
 * Tek karar noktası: bağlıyken `idle`, zamanı gelmediyse `wait` (kalan ms
 * ile), aksi hâlde `connect` (deneme numarasıyla). Sayı sınırı YOKTUR —
 * `give-up` eylemi kaldırıldı (operatör kararı, 2026-10-30).
 *
 * @param {{attempt?:number, connected?:boolean, now?:number,
 *   nextAt?:number|null}} [input]
 * @returns {{action:'idle'|'wait'|'connect', attempt:number, delayMs:number}}
 */
export function reconnectDecision({
  attempt = 0,
  connected = false,
  now = 0,
  nextAt = null,
} = {}) {
  if (connected) return { action: "idle", attempt: 0, delayMs: 0 };
  const done = Math.max(0, Math.floor(Number(attempt) || 0));
  const at = Number(now);
  const due = Number(nextAt);
  if (Number.isFinite(at) && Number.isFinite(due) && at < due) {
    return { action: "wait", attempt: done, delayMs: Math.max(0, due - at) };
  }
  return { action: "connect", attempt: done + 1, delayMs: 0 };
}

/**
 * Durum satırı metni — deneme sayısı, kalan süre ve son hata ÖLÇÜLENDEN gelir.
 * Sınır YOK: metin "bırakıldı" yazmaz, deneme sayısını açık yazar.
 *
 * @param {{attempt?:number, nextInMs?:number, error?:string}} [input]
 */
export function reconnectText({
  attempt = 0,
  nextInMs = 0,
  error = "",
} = {}) {
  const done = Math.max(0, Math.floor(Number(attempt) || 0));
  const detail = String(error ?? "").trim();
  const wait = Math.max(0, Number(nextInMs) || 0);
  const when = wait > 0 ? `${(wait / 1000).toFixed(1)} sn sonra` : "şimdi";
  const next = done + 1;
  const base = `yeniden bağlanılıyor · deneme ${next} · ${when}`;
  return detail ? `${base} · ${detail}` : base;
}
