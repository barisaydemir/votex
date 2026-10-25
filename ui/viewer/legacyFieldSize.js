/**
 * legacyFieldSize.js — Legacy sonuç ekranında ALAN ÖLÇÜSÜ KAYNAĞI notu (saf).
 *
 * Motor (`legacy_mag_json::parse`) alan ölçüsünü eksen eksen çözer ve kaynağını
 * `meta.fieldSizeSource` ile taşır:
 *   - `metadata`  → operatör/cihaz ölçüsü girdi (uyarı YOK),
 *   - `data`      → ölçülen konum sınırlarından türetildi,
 *   - `mixed`     → bir eksen metadata'dan, diğeri ölçümden,
 *   - `assumed`   → eksen ölçülemedi, 0,1 m'lik temsilî genişlik kullanıldı.
 *
 * Eski arşivlerde alan boştur ("kaynak bilinmiyor") — geriye dönük uyarı
 * üretilmez. Metin TEK yerde: panel kendi cümlesini kurmaz.
 */

/** Panel notu; uyarı yoksa boş dize. */
export function fieldSizeNote(source) {
  const s = String(source ?? '').trim().toLowerCase();
  if (s === 'data') return 'alan ölçüsü yok — sahne ölçülen sınırlardan kuruldu';
  if (s === 'mixed') return 'alan ölçüsünün bir ekseni girilmedi — o eksen ölçülen sınırdan';
  if (s === 'assumed') return 'alan ölçüsü ölçülemedi — 0,1 m temsilî, ölçü girin';
  return '';
}

/** Durum satırına eklenecek parça (boşsa hiçbir şey eklenmez). */
export function fieldSizeStatusSuffix(source) {
  const note = fieldSizeNote(source);
  return note ? ` · ⚠ ${note}` : '';
}
