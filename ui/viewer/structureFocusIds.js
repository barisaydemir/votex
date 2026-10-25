/**
 * structureFocusIds.js — Yapı → 3B odak kimliği eşlemesi (TEK KAYNAK).
 *
 * Neden ayrı modül: sahnede yapı mesh'lerini kuran `mesh.js` "hangi yapı
 * görünür, dolayısıyla hangi id'yi alır" kuralını bilir; HİBRİT obje listesi
 * de aynı yapıya odaklanmak ister. Kural iki yere kopyalanırsa panel
 * sahnedeki BAŞKA bir objeye uçabilir (sessiz yanlış odak). Bu yüzden kural
 * burada tek kez yazılır: `mesh.js` görünür listeleri buradan alır, panel
 * `focusIdForStructure` ile birebir aynı id'yi üretir.
 *
 * Sözleşme:
 *   - Görünmeyen (güven/simetri eşiğinin altında kalan) yapı için kimlik
 *     ÜRETİLMEZ (`null`) — panel uydurma odak göstermez.
 *   - Panel yapı gönderirken çözümlemeyi TIKLAMA anında yapar; analizden
 *     sonra eşikler değişirse odak da güncel sahneyi izler.
 *
 * DOM/THREE yok — saf ve birim testli.
 */
import { STRUCT_FIELD } from "./csvAnalysis.js";

/**
 * Odak türü (tekil) → yapı koleksiyonu (çoğul).
 *
 * Tekil↔çoğul eşlemesi TEK kaynaktır (`csvAnalysis.STRUCT_FIELD`); burada
 * yalnız su eklenir (su koleksiyonu CSV tespitinde değil, görüntü yolunda
 * bulunur). Paralel bir eşleme listesi yazma.
 */
const FOCUS_FIELD = { ...STRUCT_FIELD, water: "waters" };

/** Görünürlük süzgeci: sahnedeki çizim eşikleri (mesh.js ile aynı). */
export function visibleStructureLists(structures = {}, {
  displayConfidencePercent = 50,
  symmetryPercent = 0,
} = {}) {
  const s = structures || {};
  const minDisplayConfidence = Math.max(0, Math.min(0.8, Number(displayConfidencePercent ?? 50) / 100));
  const minSymmetry = Math.max(0, Math.min(1, Number(symmetryPercent ?? 0) / 100));
  const keep = (item) => {
    const score = Number(item?.confidence);
    const symmetry = Number(item?.geometry?.symmetryIndex ?? item?.geometry?.symmetry_index);
    return (!Number.isFinite(score) || score >= minDisplayConfidence)
      && (!minSymmetry || !Number.isFinite(symmetry) || symmetry >= minSymmetry);
  };
  return {
    chambers: (s.chambers || []).filter(keep),
    tunnels: (s.tunnels || []).filter(keep),
    // Metal/su sahnede süzülmez; id şeması yine dizi sırasıdır.
    metals: s.metals || [],
    waters: s.waters || [],
  };
}

/**
 * Yapının sahnedeki odak kimliği: `chamber-2` · `tunnel-0` · `metal-1` · `water-0`.
 *
 * @param {Object} structure — `surface.structures.*` içindeki yapı nesnesi (referans)
 * @param {string} kind — chamber | tunnel | metal | water
 * @param {Object} structures — tüm yapı seti ({chambers, tunnels, metals, waters})
 * @param {{displayConfidencePercent?: number, symmetryPercent?: number}} [opts]
 * @returns {string|null} kimlik · yapı görünmüyorsa/yoksa `null`
 */
export function focusIdForStructure(structure, kind, structures = {}, opts = {}) {
  if (!structure || !kind) return null;
  const field = FOCUS_FIELD[kind];
  if (!field) return null;
  const list = visibleStructureLists(structures, opts)[field];
  if (!Array.isArray(list)) return null;
  const index = list.indexOf(structure);
  return index >= 0 ? `${kind}-${index}` : null;
}
