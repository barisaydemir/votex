/**
 * liveListNav.js — CANLI 3D analiz listesinin KLAVYE kuralı (DOM'suz, saf).
 *
 * Neden ayrı modül: panel satırı yeniden kuruyor; "ok tuşu kaçıncı satıra gider",
 * "hangi satır Tab ile odaklanır" ve "hangi tuş seçer" soruları çizim kodunun
 * içine gömülünce test edilemiyor ve ikinci bir kopya doğuyor. Kural burada:
 *   - OK/Home/End İMLEÇ taşır (seçim yapmaz: her ok basışında kamera göç etmesin)
 *   - Enter/Boşluk SEÇER (tıklamayla AYNI yol — ikinci basım odağı bırakır)
 *   - Escape panonun kendi dinleyicisinde kalır (seçimi bırakır)
 *
 * Sınırlar SARMAZ: son satırda ArrowDown yerinde kalır (uzun listede imlecin
 * başa fırlaması operatörü kaybettiriyordu). Satır sayısı 0 ise tuş sahiplenilmez.
 * PageUp/PageDown on satır atlar (liste uzun olduğunda tek tek gezmek yerine).
 */

/** PageUp/PageDown adımı: kaç satır atlanır. */
export const LIST_PAGE_ROWS = 10;

/** Ok/Home/End tuşları: imlecin gideceği satır (0 tabanlı) ya da `null`. */
export function listNavigateKey(key, position, count) {
  if (!Number.isInteger(count) || count <= 0) return null;
  const last = count - 1;
  const at = Number.isInteger(position) ? Math.min(Math.max(position, 0), last) : 0;
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return Math.min(at + 1, last);
    case "ArrowUp":
    case "ArrowLeft":
      return Math.max(at - 1, 0);
    case "PageDown":
      return Math.min(at + LIST_PAGE_ROWS, last);
    case "PageUp":
      return Math.max(at - LIST_PAGE_ROWS, 0);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

/** Seçim tuşları (tıklamanın klavye karşılığı) — imleç taşımazlar. */
export function listActivationKey(key) {
  return key === "Enter" || key === " " || key === "Spacebar";
}

/**
 * Roving tabindex: listede TEK satır Tab ile odaklanır.
 *
 * @param {number} position — satırın listedeki sırası (0 tabanlı)
 * @param {number|null} cursor — klavye imlecinin sırası (null = henüz gezinilmedi)
 * @returns {number} 0 (Tab durağı) ya da -1
 */
export function listTabIndex(position, cursor) {
  const target = Number.isInteger(cursor) ? cursor : 0;
  return position === target ? 0 : -1;
}

/** İmleci liste sınırına çek (satır sayısı küçüldüğünde eski imleç taşmasın). */
export function clampListCursor(cursor, count) {
  if (!Number.isInteger(count) || count <= 0) return null;
  if (!Number.isInteger(cursor)) return null;
  return Math.min(Math.max(cursor, 0), count - 1);
}
