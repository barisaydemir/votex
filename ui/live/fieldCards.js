/**
 * fieldCards.js — SAHA TESPİT ŞERİDİ (K3) kararı: dokunmatik kartlar.
 *
 * Neden ayrı modül: şerit YENİ bir liste DEĞİLDİR. `#live-structure-list`
 * (CANLI 3D · 🎯 Tespitler) saha modunda alt şeride taşınır ve kartlaşır; kart
 * metnini panel yazar (`objectSummary.formatObjectRow`) ve dokunma mevcut seçim
 * yolundan geçer (`activateRowAt` → `applySelection` → `flyCameraTo`). Burada
 * yalnız TEK davranış farkı yaşar:
 *
 *   Fare düz tıklamasında zaten seçili TEK satıra basmak odağı BIRAKIR
 *   (masaüstü kuralı, escape ile aynı aile). Dokunmatikte bu ters çalışır:
 *   tablette Escape yoktur, kazara ikinci dokunuş operatörün odağını düşürür —
 *   kart şeridinde tekrar dokunuş odağı TAZELER.
 *
 * Kimlikler `index.html` ve `styles.css` ile aynıdır; ikinci liste/kamera kuralı
 * yazma (şerit görünümü yerleşimdir, seçim kuralı değildir).
 */

/** Şeridin kabuğu (masaüstünde panel içindeki katlanır kart). */
export const FIELD_STRIP_FOLD_ID = "live-detections-fold";

/** Kart listesi — saha modunda yalnız YERLEŞİMİ değişir, kimliği değişmez. */
export const FIELD_STRIP_LIST_ID = "live-structure-list";

/** Şerit başlığındaki dokunma ipucu (masaüstünde gizli). */
export const FIELD_STRIP_HINT_ID = "saha-cards-hint";

/**
 * Düz dokunuşta seçim ne yapsın?
 *
 * @param {{fieldMode?:boolean, selectedIndices?:number[], rowIndex?:number|null}} [options]
 * @returns {"keep"|"default"} `keep` = seçim olduğu gibi kalır ve odak tazelenir
 *   (panel "seçimi bırak" dalını atlar); `default` = panelin normal fare kuralı.
 *   Saha modu kapalıyken HER ZAMAN `default` (masaüstü davranışı değişmez).
 */
export function fieldCardTapMode({
  fieldMode = false,
  selectedIndices = [],
  rowIndex = null,
} = {}) {
  if (fieldMode !== true) return "default";
  if (!Number.isFinite(rowIndex)) return "default";
  const list = Array.isArray(selectedIndices) ? selectedIndices : [];
  if (list.length === 1 && list[0] === rowIndex) return "keep";
  return "default";
}
