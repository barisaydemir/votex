/**
 * magUnit.js — manyetik ölçümün BİRİM ETİKETİ (tek kaynak).
 *
 * Neden: cihazın 12 alanlık çerçevesinde birim/ölçek YOK — 10 kayıt / 19 227
 * satır üzerinde ölçüldü (reports/cihaz-kimlik/cerceve-ve-birimler.md):
 * `#4–#6` sıfır merkezli anomali kanalları, `#7–#9` sabit büyüklüklü 3 eksenli
 * vektör; hiçbirinde nT'ye götüren kalibrasyon yok. Buna rağmen panel ve harita
 * "nT" yazıyordu — bu, ölçülmemiş bir birimi iddia etmekti.
 *
 * Kural: sayı yazılır, birim adı **`birim`** olur; nT ölçeği ancak bir
 * kalibrasyon kanıtıyla (bilinen alan/1 m kaydırma) geri gelir. Panel kendi
 * sözcüğünü yazmaz, buradan okur.
 */

/** Ölçüm sayılarının yanına yazılan birim adı (nT DEĞİL — ölçek kanıtsız). */
export const MAG_UNIT_LABEL = "birim";

/** Lejant/künye notu: birimin neden "birim" olduğunu tek cümlede söyler. */
export const MAG_UNIT_NOTE = "birim (nT ölçeği kanıtlanmadı)";

/**
 * Sayı + birim metni. Değer yoksa sayı UYDURULMAZ ("—").
 *
 * @param {number|string|null|undefined} value
 * @param {number} [digits=1]
 * @returns {string} ör. "−12.4 birim" · "—"
 */
export function magUnitText(value, digits = 1) {
  const n = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(n)) {
    return "—";
  }
  const d = Number.isFinite(digits) ? Math.max(0, Math.min(3, Math.trunc(digits))) : 1;
  return `${n.toFixed(d)} ${MAG_UNIT_LABEL}`;
}
