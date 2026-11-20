/**
 * objectSizeOrder.js — bulunan objelerin ÇİZİM/LİSTE sırası (saf, DOM'suz).
 *
 * Operatör isteği (2026-11-17): "bulunan objeler önce büyükler, sonra ortalar,
 * sonra küçükler olarak çizilsin; varsayılan açık gelsin, gerekirse kapatayım."
 *
 * Kural TEK yerde: sıra ÖLÇÜLEN ayak izi ALANINDAN (widthM × lengthM) türer.
 * Alan okunamıyorsa (en/boy yok) obje sıranın SONUNA düşer — uydurma ölçü
 * yazılmaz. Ölçü DEĞİŞMEZ: burada yalnız sıra seçilir; gövde boyutu, derinlik
 * ve liste metni kendi kaynaklarından okunmaya devam eder.
 *
 * Kapalı ("off") hâlde sıralama bugünkü güç kademesi sırasıdır (`objectRows`):
 * bu modül o yolu DEĞİŞTİRMEZ, yalnız üstüne bir sıra kuralı seçer.
 */

/** Kayıt yok/bozuk → AÇIK (operatör varsayılanı). */
export const DEFAULT_OBJECT_SIZE_ORDER = "size";

/** Bilinmeyen değer varsayılana düşer; yalnız tam "off" kapatır. */
export function normaliseObjectSizeOrder(value) {
  return value === "off" ? "off" : DEFAULT_OBJECT_SIZE_ORDER;
}

/** Sıra açık mı? (panel/analiz/sahne aynı kapıyı okur) */
export function objectSizeOrderEnabled(value) {
  return normaliseObjectSizeOrder(value) === "size";
}

/**
 * Ölçülen ayak izi alanı (m²) — iki kenar da POZİTİF sonlu değilse `null`.
 *
 * `Number(null) === 0` tuzağı: okunamayan kenar sıfır sayılıp "en küçük obje"
 * diye listenin sonuna değil, kendi kovasına (ölçüsüz) düşer.
 */
export function footprintAreaM2(row) {
  const widthM = Number(row?.widthM);
  const lengthM = Number(row?.lengthM);
  if (!(Number.isFinite(widthM) && widthM > 0)) return null;
  if (!(Number.isFinite(lengthM) && lengthM > 0)) return null;
  return widthM * lengthM;
}

/**
 * Büyükten küçüğe sırala — KARARLI.
 *
 * Eşit alanlı objeler kendi aralarında verilen sırayı korur; ölçüsüz objeler
 * sona düşer (aralarındaki sıra da korunur). Girdi dizisi mutasyona uğratılmaz.
 *
 * @template T
 * @param {Array<T>} list
 * @returns {Array<T>}
 */
export function sortByFootprintDesc(list = []) {
  const items = Array.isArray(list) ? list : [];
  return items
    .map((item, index) => ({ item, index, area: footprintAreaM2(item) }))
    .sort((a, b) => {
      if (a.area === null && b.area === null) return a.index - b.index;
      if (a.area === null) return 1;
      if (b.area === null) return -1;
      if (b.area !== a.area) return b.area - a.area;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}
