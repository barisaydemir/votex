/**
 * patternFollow.js — AYNI defter satırının iki turdaki yerel desenini izler.
 *
 * Panel her analiz turunda tespitlerin hücre desenini çıkarır ve BİR ÖNCEKİ
 * turun aynı satırıyla (`ledger.id`) karşılaştırır. Kural burada (saf, DOM yok):
 * panel yalnız basar, kendi kıyaslamasını yazmaz.
 *
 * - Önceki turdan KORUNAN satır (`ledger.stale`) bu turda ölçülmedi: desen
 *   karşılaştırması YAPILMAZ (ölçülmemiş tespitin deseni anlamlı değildir).
 * - Desen ölçülemiyorsa (korelasyon <3 ortak kutu ister) gösterge yazılmaz —
 *   "%0 tutarlı" demek ölçüm olmayan yere ölçüm iddiası olurdu.
 * - Profil haritası her turda o turun satırlarıyla YENİLENİR (eski kimlikler
 *   birikmez; defter sıfırlanınca kimlikler yeniden başlar).
 */

import {
  PATTERN_METRIC,
  cellPattern,
  patternConsistency,
  patternConsistencyText,
  patternDiff,
} from "./cellPattern.js";

/**
 * @param {{detections?:Array, cells?:Array, frame?:object|null, previous?:Map|null}} [input]
 *   `previous`: önceki turun `profiles` haritası (`ledger.id` → desen)
 * @returns {{texts: Map<string,string>, profiles: Map<string,object>,
 *   pairs: Map<string,{before:object, after:object, diff:object, text:string}>}}
 *   `pairs`: kart için İKİ TUR birlikte (rozet metni + profil kartı aynı
 *   çıktıyı okur — ikinci bir karşılaştırma yazılmaz).
 */
export function followPatternConsistency({ detections = [], cells = [], frame = null, previous = null } = {}) {
  const texts = new Map();
  const profiles = new Map();
  const pairs = new Map();
  const list = Array.isArray(cells) ? cells : [];
  const prev = previous && typeof previous.get === "function" ? previous : null;
  if (!list.length || !frame) return { texts, profiles, pairs };
  const bins = PATTERN_METRIC.bins;
  for (const detection of Array.isArray(detections) ? detections : []) {
    const id = detection?.ledger?.id;
    if (!id) continue;
    // Korunan satır bu turda ölçülmedi: güncel desen yok, gösterge de yok.
    if (detection?.ledger?.stale === true) continue;
    const profile = { [bins]: cellPattern(list, frame, detection, { bins }) };
    if (!profile[bins]) continue;
    const before = prev ? prev.get(id) : null;
    if (before) {
      const diff = patternDiff(before, profile);
      const text = patternConsistencyText(patternConsistency(diff));
      if (text) {
        texts.set(id, text);
        // Kart iki profili BİRLİKTE gösterir: kıyas nesnesi burada taşınır.
        pairs.set(id, { before, after: profile, diff, text });
      }
    }
    profiles.set(id, profile);
  }
  return { texts, profiles, pairs };
}
