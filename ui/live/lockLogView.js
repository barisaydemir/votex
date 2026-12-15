/**
 * lockLogView.js — kilit günlüğünün DOM yuvasına yazan TEK adaptör.
 *
 * Depo yuvanın kendi metnidir (`textContent`, satır başına bir olay): panelde
 * ikinci bir dizi tutulmaz. Sıralama/kırpma kuralı `live/lockLog.js`te; burası
 * yalnız yazar. Boş olay yuvayı temizler (yeni seçim/sıfırlama).
 */

import { pushLockLog } from "./lockLog.js";

/**
 * @param {{textContent?:string}|null} element — `#live-lock-log` yuvası
 * @param {string} event — yeni olay; boş → temizle
 * @returns {string} yuvanın yeni metni
 */
export function writeLockLog(element, event = "") {
  if (!element) return "";
  element.textContent = pushLockLog(element.textContent, event);
  return element.textContent;
}
