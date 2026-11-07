/**
 * csvResultSummary.js — CSV analiz sonucunun sade özeti.
 *
 * Neden ayrı modül: özet metni saf veridir (DOM yok, yan etki yok) ve
 * test edilebilir; panel yalnız üretilen metni basar. Sayılar
 * `state.csvStructures` / `state.csvData` içinden gelir — hiçbir yapı veya
 * ölçüm UYDURULMAZ: bulgu yoksa "belirgin yapı bulunamadı" denir.
 */

import { zText } from "../viewer/csvDensityNorm.js";

/** Yapı koleksiyonu → kullanıcıya gösterilen ad. */
const STRUCTURE_KINDS = [
  ["chambers", "oda"],
  ["tunnels", "tünel"],
  ["metals", "metal"],
];

/** Tek ondalık, Türkçe virgül (zText ile aynı biçim; rozet ikinci kural yazmaz). */
const fmt1 = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return String(Math.round(n * 10) / 10).replace(".", ",");
};

/**
 * Vekil z-skoru rozeti — ham "kaç yapı" yerine "şansın kaç sapma üstünde".
 *
 * Neden ayrı: metin saf veridir (DOM yok), panel yalnız basar. Kaynak TEK:
 * `csvDensityNorm.surrogateExcess` çıktısı (`{ measured, reason, samples,
 * total: { z, excess, mean } }`). HÜKÜM YOK: eşik ("güvenilir", "anlamlı",
 * "iyi/kötü") yazılmaz — yalnız ölçülmüş sayı ve vekil sayısı basılır.
 * Yorum denetimde/raporlarda, o da sayılarla.
 *
 * @param {Object|null} [norm] - `surrogateExcess` çıktısı ya da `{ pending: true }`
 * @returns {{text:string, title:string}} `text` boşsa rozet gizlenir.
 */
export function formatSurrogateBadge(norm = null) {
  if (!norm) return { text: "", title: "" };
  if (norm.pending) return { text: "z ölçülüyor…", title: "Vekil koşumlar çalışıyor" };
  if (!norm.measured) {
    return {
      text: `z ölçülmedi — ${norm.reason || "vekil koşum yetersiz"}`,
      title: "Vekil dağılımı kurulamadı; ham sayı geometriye duyarlı kalır",
    };
  }
  const total = norm.total || {};
  const samples = Number(norm.samples) || 0;
  const text =
    `dilim taraması sinyal fazlası: ${zText(total.z)}` +
    ` · fazla ${fmt1(total.excess)} yapı` +
    ` (vekil ort. ${fmt1(total.mean)}, K=${samples})`;
  const kinds = (STRUCTURE_KINDS || [])
    .map(([key, label]) => `${label} ${zText(norm.z?.[key])}`)
    .join(" · ");
  return {
    text,
    title: `Aynı koordinatlar, Data karışık ${samples} koşum — ${kinds}. Eşik içermez, yalnız aşım ölçer.`,
  };
}

/**
 * Saf CSV sonuç özeti.
 *
 * @param {Object} [input]
 * @param {number} [input.pointCount] - Yüklenen nokta sayısı
 * @param {number} [input.keptCount] - Yer altı bandında kalan nokta sayısı
 * @param {Object} [input.structures] - { chambers, tunnels, metals }
 * @returns {{headline:string, detail:string, hasStructures:boolean}}
 *   `headline` tek bakışta sonuç durumu, `detail` ölçülmüş sayılar.
 */
export function formatCsvResultSummary(input = {}) {
  const pointCount = Number(input.pointCount) || 0;
  const keptCount = Number(input.keptCount);
  const structures = input.structures || {};

  const found = STRUCTURE_KINDS
    .map(([key, label]) => ({
      label,
      count: Array.isArray(structures[key]) ? structures[key].length : 0,
    }))
    .filter((x) => x.count > 0);

  const headline = pointCount > 0
    ? `✓ ${pointCount.toLocaleString("tr-TR")} nokta yüklendi`
    : "Henüz veri yok";

  const detail = pointCount > 0
    ? [
        Number.isFinite(keptCount)
          ? `${keptCount.toLocaleString("tr-TR")} nokta yer altı bandında`
          : null,
        found.length
          ? found.map((f) => `${f.count} ${f.label}`).join(" · ")
          : "belirgin yapı bulunamadı",
      ].filter(Boolean).join(" · ")
    : "CSV dosyasını seçin veya sürükleyin — analiz ve 3D kendiliğinden hazırlanır.";

  return { headline, detail, hasStructures: found.length > 0 };
}
