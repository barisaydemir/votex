/**
 * unitsPerMetre.js — 1 metrenin seçili koordinat biriminde kaç birim ettiğini
 * hesaplar (saf).
 *
 * Kaynak TEK yerde: `deviceUnits.COORD_UNITS` çarpanları (birim → metre).
 * Metre başına birim = 1 / çarpan. Örn. cm (×0,01) → 100, mm (×0,001) → 1000.
 *
 * Doğrulanmamış birim (`raw`) için sayı üretilmez (`null`): uydurma ölçek yok.
 */

import { coordUnit, formatFactor } from './deviceUnits.js';

/**
 * @param {string} [unitId] `m`, `cm`, `mm`, `raw` (boş/bilinmeyen → varsayılan/raw kuralı)
 * @returns {number|null} 1 metredeki birim sayısı; doğrulanmadıysa `null`
 */
export function unitsPerMetre(unitId) {
  const unit = coordUnit(unitId);
  if (!unit.verified || !(unit.factor > 0)) return null;
  return Math.round((1 / unit.factor) * 1e6) / 1e6;
}

/**
 * Okunur metin: `1 m = 100 cm` / `1 m = 1000 mm` / doğrulanmadı uyarısı.
 * @returns {string}
 */
export function unitsPerMetreText(unitId) {
  const unit = coordUnit(unitId);
  const count = unitsPerMetre(unitId);
  if (count == null) {
    return `${unit.label}: doğrulanmadığı için 1 m kaç birim olduğu hesaplanmaz`;
  }
  return `1 m = ${formatFactor(count)} ${unit.id}`;
}
