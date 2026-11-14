/**
 * DTA adımı atlanınca ekranın yazdığı satır — sözcük TEK yerde.
 *
 * Neden sunucudan gelir (`UpdateStatus.dtaSkipReason`); panel kendi
 * gerekçesini uydurmaz. Atlama yoksa boş dize döner (satır basılmaz).
 */
export const DTA_SKIP_DEV_COPY = "devCopy";

export function dtaNoteText(status, translate) {
  const reason = status?.dtaSkipReason || status?.dta_skip_reason || "";
  if (reason === DTA_SKIP_DEV_COPY) return translate("upd.dtaSkipDevCopy");
  // Bilinmeyen sebep için cümle uydurma: eski yayında alan yok, yeni bir
  // sebep eklendiğinde de ekran yanlış gerekçe yazmasın.
  return "";
}

/** Satır gizli mi? (true → gizle) */
export function dtaNoteHidden(status, translate) {
  return !dtaNoteText(status, translate);
}
