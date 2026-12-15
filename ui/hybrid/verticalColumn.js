/**
 * verticalColumn.js — DİKEY METAL KAPISI: aynı derinlikte KOMPAKT METAL KOMŞU.
 *
 * Neden: 0.4.868'de dikey metal yalnız "metal + kompakt ayak izi + ölçülen
 * derinlik" idi. Ölçüldü (40 gerçek kayıt, `scripts/verticalDiscriminate.mjs`):
 * bu üç şart karıştırılmış kontrolde de aynı sıklıkta çıkıyor (gerçek 64,
 * kontrol 48; z-skor medyanı 2,82 ↔ 2,89) — yani SINIF AYIRMIYORDU.
 *
 * Ayrışan ölçülen olgu: betonarme binada donatı/kolon DİZİ hâlindedir — aynı
 * derinlikte, yakınında ikinci bir kompakt metal vardır. Karıştırılmış
 * değerlerde komşu rastgele düşer ve AYNI DERİNLİĞE denk gelmez.
 *
 * Ölçüm (aynı 40 kayıt, karıştırılmış kontrol):
 *   · komşu var (≤ 5 m + derinlik farkı ≤ 0,5 m): gerçek 19/64 (%29,7) ·
 *     kontrol 0/48 (%0)
 *   · yarıçap süpürmesi 2/3/4/5 m: kontrol her yarıçapta 0; 5 m en çok gerçeği
 *     koruyor (4 · 6 · 12 · 19).
 *   · tek başına z-skor / genlik / derinlik / katılık ayrımı YOK (AUC 0,41–0,54).
 *
 * Derinlik toleransı YENİ SAYI DEĞİL: `structureMerge.MERGE.DEPTH_TOLERANCE_M`
 * (0,5 m). Yarıçap ölçümle seçildi (5 m) — bu modülde tek yerde durur.
 *
 * SINIR: komşuluk 2B plan mesafesidir; gövdenin fiziksel olarak dikey olduğunu
 * KANITLAMAZ, "dizi hâlinde ölçüldü" der. Tek başına duran gerçek kolon bu
 * kapıdan geçmez (yanlış negatif); bu bilinçli tercih — yalnız komşulukla
 * ayrıştırılabilen bir sınıfı tek başına iddia etmemek için.
 */

import { MERGE } from "../live/structureMerge.js";

/** Aynı derinlikte komşu arama yarıçapı (m) — ölçümle seçildi. */
export const VERTICAL_PEER_RADIUS_M = 5;

/**
 * Derinlik toleransı — birleştirme kuralının kendisi (ikinci sayı yazılmadı).
 * Modül yüklemesinde okunmaz: `structureMerge` ↔ `structureTiers` döngüsünde
 * sabit henüz kurulmamış olabilir; değer ÇAĞRI anında okunur.
 */
export function verticalPeerDepthTolM() {
  return MERGE.DEPTH_TOLERANCE_M;
}

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Dikey metal adayı mı (kapı öncesi): metal + kompakt + ölçülen derinlik. */
export function isVerticalCandidate(det) {
  return det?.vertical === true && String(det?.type) === "metal";
}

/**
 * Adayın aynı derinlikte kaç kompakt metal komşusu var (kendisi hariç).
 * Derinlik ölçülmemişse komşu sayılmaz (derinlik uyumu kanıtsız kurulmaz).
 */
export function depthPeerCount(det, detections = []) {
  const depth = det?.depthKnown === true ? num(det?.depth) : null;
  if (depth === null) return 0;
  const x = num(det?.x);
  const z = num(det?.z);
  if (x === null || z === null) return 0;
  let peers = 0;
  for (const other of Array.isArray(detections) ? detections : []) {
    if (!other || other === det) continue;
    if (other.depthKnown !== true || String(other.type) !== "metal") continue;
    const otherDepth = num(other.depth);
    if (otherDepth === null || Math.abs(otherDepth - depth) > verticalPeerDepthTolM()) continue;
    const ox = num(other.x);
    const oz = num(other.z);
    if (ox === null || oz === null) continue;
    if (Math.hypot(ox - x, oz - z) > VERTICAL_PEER_RADIUS_M) continue;
    peers += 1;
  }
  return peers;
}

/**
 * Kapıyı tespit listesine uygula: komşusu olmayan "dikey metal" iddiası düşer.
 *
 * Düşen tespit SİLİNMEZ — metal tespiti olarak kalır (`shape:"metal"`), yalnız
 * dikey gövde çizilmez ve sayaçta "dikey metal" yazmaz. Gerekçe `shapeWhy`ta.
 *
 * @param {Array} detections
 * @returns {Array} aynı uzunlukta liste (tespit sayısı değişmez)
 */
export function applyVerticalPeers(detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  for (const det of list) {
    if (!isVerticalCandidate(det)) continue;
    const peers = depthPeerCount(det, list);
    det.verticalPeers = peers;
    if (peers >= 1) continue;
    det.vertical = false;
    det.shape = "metal";
    det.shapeWhy = `${String(det.shapeWhy || "dikey metal")} · dikey sayılmadı: aynı derinlikte kompakt metal komşu ölçülmedi (${VERTICAL_PEER_RADIUS_M} m içinde)`;
  }
  return list;
}
