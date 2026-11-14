/**
 * Güncelleme ekranı — manifestin KAYNAK PARMAK İZİ satırı.
 *
 * Operatör "hangi kodu çalıştırıyorum?" sorusunu uygulamadan okusun diye
 * `manifest.source` (git SHA + kirli ağaç) tek yerde biçimlenir; panel kendi
 * metnini yazmaz (ikinci biçim = iki farklı cevap).
 */

/** Okunabilir dosya sayısı; yoksa `null` — 0 UYDURULMAZ (`Number(null) === 0` tuzağı). */
function dirtyCount(source) {
  const n = Number(source?.dirtyCount);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Ağaç durumu: `temiz` · `KİRLİ · N dosya` · `KİRLİ`.
 *
 * Kirli ama sayı okunamıyorsa yalnız `KİRLİ` yazılır: "KİRLİ · 0 dosya"
 * okunamayan sayıyı "hiç dosya değişmemiş" gibi gösterirdi (yalan).
 */
function treeState(source) {
  if (!source?.dirty) return "temiz";
  const n = dirtyCount(source);
  return n === null ? "KİRLİ" : `KİRLİ · ${n} dosya`;
}

/** Kısa satır: `bf3933afbbc9 (main) · KİRLİ · 316 dosya`. */
export function sourceLabel(source) {
  if (!source || !source.gitSha) return "bilinmiyor";
  const sha = String(source.gitSha).slice(0, 12);
  const branch = source.branch ? ` (${source.branch})` : "";
  return `${sha}${branch} · ${treeState(source)}`;
}

/**
 * Tooltip: tam SHA + ağaç durumu (kısaltılmış SHA tek başına kimlik değildir).
 * `fallback` — parmak izi yokken ne yazılacağı (seçili paket ile kurulu
 * derlemenin "yok" gerekçesi farklı).
 */
export function sourceTitle(source, { fallback = "Paket kaynak parmak izi taşımıyor (eski yayın)" } = {}) {
  if (!source || !source.gitSha) return fallback;
  return `Tam SHA: ${source.gitSha} · ${treeState(source)}`;
}
