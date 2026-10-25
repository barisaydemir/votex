/**
 * csvResultSummary.js — CSV analiz sonucunun sade özeti.
 *
 * Neden ayrı modül: özet metni saf veridir (DOM yok, yan etki yok) ve
 * test edilebilir; panel yalnız üretilen metni basar. Sayılar
 * `state.csvStructures` / `state.csvData` içinden gelir — hiçbir yapı veya
 * ölçüm UYDURULMAZ: bulgu yoksa "belirgin yapı bulunamadı" denir.
 */

/** Yapı koleksiyonu → kullanıcıya gösterilen ad. */
const STRUCTURE_KINDS = [
  ["chambers", "oda"],
  ["tunnels", "tünel"],
  ["metals", "metal"],
];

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
