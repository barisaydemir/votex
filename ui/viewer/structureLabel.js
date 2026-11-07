/**
 * structureLabel.js — tespit rozetinin METNİ tek yerde.
 *
 * 2B ısı haritası etiketi ile 3B gövdenin üstündeki rozet AYNI numarayı ve
 * aynı öneki göstermek zorundadır; iki yerde ayrı `O${num}` yazılırsa haritadaki
 * numara ile sahnedeki rozet kayar. Bu yüzden önek burada.
 *
 * Bağımlılığı yoktur (three/DOM yok): ısı haritası testleri bu modülü
 * doğrudan okuyabilir.
 */

const PREFIX = { chamber: "O", tunnel: "T", metal: "M" };

/** Türün tek harfli öneki (oda O · tünel T · metal M); bilinmeyen türde boş. */
export function structurePrefix(kind) {
  return PREFIX[kind] || "";
}

/**
 * Rozet metni: `O1`, `T2`, `M14` — yeni bulunan tespitte `★` öneki.
 * @param {"chamber"|"tunnel"|"metal"} kind
 * @param {number} num 1'den başlayan sıra numarası
 * @param {boolean} [isNew]
 */
export function structureBadgeText(kind, num, isNew = false) {
  return `${isNew ? "★" : ""}${structurePrefix(kind)}${num}`;
}
