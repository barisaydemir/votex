/**
 * tierFilter.js — HİBRİT kademe süzgeci (güçlü · orta · zayıf): TEK karar.
 *
 * Neden ayrı modül: operatör "zayıf (gürültü) kademesini gizle" dediğinde bunun
 * İKİ yerde birden geçerli olması gerekir — sağ paneldeki obje listesi ve 3B
 * sahne. İki yere ayrı bir görünürlük kuralı yazılırsa liste "gizli" derken
 * sahnede noktalar kalır (ya da tersi) ve operatör hangisine güveneceğini
 * bilemez. Bu yüzden kademe kararı burada SAF tutulur (DOM/THREE yok, testli):
 *   · `normaliseTierFilter` — kayıtlı/eksik girdiyi tam boolean kümesine çevirir
 *   · `tierKeyFor` — bir satırın/tespitin kademesi; kademesi olmayan satır
 *     (ölçümü okunamamış ELIC/CSV satırı, eski kayıt) "orta" sayılır (kaynak:
 *     `objectSummary` güç sırası). Ölçülü satırların kademesi artık ÖLÇÜMDEN
 *     türetilir (`sensitivity.measuredTier`) ve satır/tespit üzerinde taşınır —
 *     buradaki varsayılan yalnız "kanıt yok" hâlidir.
 *   · `filterRowsByTier` — gösterilecek satırlar + kaç tespitin süzüldüğü
 *   · `tierFilterNoteText` / `tierStatsText` — sayaç: NEYİN gizlendiğini ve
 *     hiçbir şeyin SİLİNMEDİĞİNİ dürüstçe söyler
 *   · `tierToggles` — düğme metni/etiketi (panel yalnız basar)
 *   · `tierFilterRecordText` — kayıtlı süzgecin okunur metni (arayüz belleği dökümü)
 *   · `tierBadgeLines` — 3B sahne içi künye satırları (operatör yan paneli
 *     okumadan sayıları ve gizli kademeyi görür; sayılar YİNE bu özetten)
 *   · `rowBucketAssignments` — satırlardan sahne kova atamaları (çubuk
 *     oynatılınca analiz koşmadan ölçülü ve füzyon tespitleri kendi kovasına
 *     taşınır)
 *
 * SÜZGEÇ SİLMEZ: kapanan kademe veriden, listeden ve sahneden ATILMAZ; yalnız
 * gösterilmez (liste satırları yeniden üretilir, sahne grubu `visible:false`
 * olur). Sayaç bu ayrımı açıkça yazar.
 *
 * KADRAJ: kademe grupları sahne katmanı kökünün (unifiedScene) İÇİNDEDİR, bu
 * yüzden süzgeç kadraj kutusunu değiştirmez (`viewFit.contentBoxForWorld`
 * katman kökünü alt ağacıyla birlikte ölçer) — aç/kapada kamera KIPIRDAMAZ,
 * operatörün zoom/çeyrek ayarı ezilmez.
 */

import {
  STRENGTH_RANK,
  MEASURED_STRENGTH_RANK,
  objectsHeadline,
  tierWord,
} from "./objectSummary.js";

/**
 * Kademe anahtarları — güç sırası (en güçlü önce). Kaynak `objectSummary`
 * güç sırasıdır; ikinci bir kademe listesi yazma.
 */
export const TIER_KEYS = Object.freeze(
  Object.keys(STRENGTH_RANK).sort((a, b) => STRENGTH_RANK[b] - STRENGTH_RANK[a]),
);

/**
 * Kademe KANITI olmayan satırın kademesi: güç sırası "orta" olan kademedir
 * (ölçülü satırın sinyal gücü/güveni de okunamamışsa ya da eski bir kayıtsa).
 * Eşleşme `objectSummary.MEASURED_STRENGTH_RANK`'tan türetilir — iki yerde
 * ayrı sayı/sözcük tutulmaz.
 */
export const MEASURED_TIER_KEY = TIER_KEYS.find((k) => STRENGTH_RANK[k] === MEASURED_STRENGTH_RANK) || "candidate";

/** Düğme işaretleri (kademe → simge); panel bunu kopyalamaz. */
export const TIER_MARKS = Object.freeze({ confirmed: "●", candidate: "◌", noise: "·" });

/** Hiçbir kademe gizli değilken geçerli süzgeç (varsayılan). */
export const DEFAULT_TIER_FILTER = Object.freeze(
  Object.fromEntries(TIER_KEYS.map((key) => [key, true])),
);

/**
 * Süzgeci tam boolean kümesine çevir.
 *
 * Eksik/bozuk değer VARSAYILANA düşer (uydurma gizleme yok): yalnız boolean
 * kabul edilir, bilinmeyen anahtarlar yok sayılır, dizi/`null` varsayılanı verir.
 *
 * @param {Object|null} [raw]
 * @returns {{confirmed:boolean, candidate:boolean, noise:boolean}}
 */
export function normaliseTierFilter(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const key of TIER_KEYS) {
    out[key] = typeof src[key] === "boolean" ? src[key] : DEFAULT_TIER_FILTER[key];
  }
  return out;
}

/**
 * Bir satırın/tespitin kademe anahtarı.
 *
 * `tier` tanınmıyorsa (kanıtı okunamamış satır, eski kayıt) "orta" sayılır —
 * `objectSummary` sıralaması da bu satırları orta kademeye yazar.
 */
export function tierKeyFor(item) {
  const tier = item?.tier;
  return typeof tier === "string" && STRENGTH_RANK[tier] ? tier : MEASURED_TIER_KEY;
}

/** Kademe (anahtar/satır/tespit) süzgeçte açık mı? */
export function isTierVisible(filter, itemOrKey) {
  const key = typeof itemOrKey === "string" ? itemOrKey : tierKeyFor(itemOrKey);
  if (!TIER_KEYS.includes(key)) return false;
  return normaliseTierFilter(filter)[key] === true;
}

/**
 * Tek kademeyi aç/kapa (girdiyi DEĞİŞTİRMEZ).
 * Bilinmeyen anahtar filtreyi değiştirmez — uydurma kademe açılmaz.
 */
export function toggleTier(filter, key) {
  const current = normaliseTierFilter(filter);
  if (!TIER_KEYS.includes(key)) return current;
  return { ...current, [key]: !current[key] };
}

/**
 * Kademe dağılımı + süzülen (gizlenen) sayılar.
 *
 * @param {Array} items — obje satırları ya da sahnedeki tespitler
 * @param {Object} [filter]
 * @returns {{counts:Object, filter:Object, tiers:Array<{key:string, label:string, count:number,
 *   visible:boolean}>, visible:number, hidden:number, hiddenByTier:Array, anyHidden:boolean}}
 */
export function tierFilterSummary(items, filter) {
  const list = (Array.isArray(items) ? items : []).filter((it) => it && typeof it === "object");
  const f = normaliseTierFilter(filter);
  const counts = Object.fromEntries(TIER_KEYS.map((key) => [key, 0]));
  counts.total = 0;
  for (const item of list) {
    const key = tierKeyFor(item);
    counts[key] += 1;
    counts.total += 1;
  }
  const tiers = TIER_KEYS.map((key) => ({
    key,
    label: tierWord(key) || key,
    count: counts[key],
    visible: f[key] === true,
  }));
  const visible = tiers.reduce((sum, t) => (t.visible ? sum + t.count : sum), 0);
  const hidden = Math.max(0, counts.total - visible);
  return {
    counts,
    filter: f,
    tiers,
    visible,
    hidden,
    hiddenByTier: tiers.filter((t) => !t.visible && t.count > 0),
    anyHidden: hidden > 0,
  };
}

/**
 * Satırları süzgeçten geçir (sıra KORUNUR — sıralama kuralı `objectSummary`te).
 *
 * @param {Array} rows
 * @param {Object} [filter]
 * @returns {{rows:Array, hidden:number, summary:Object}}
 */
export function filterRowsByTier(rows, filter) {
  const summary = tierFilterSummary(rows, filter);
  const kept = (Array.isArray(rows) ? rows : []).filter((row) => summary.filter[tierKeyFor(row)] === true);
  return { rows: kept, hidden: summary.hidden, summary };
}

/**
 * Satırlardan SAHNE kova atamalarını üret: `[{ref, tier}]`.
 *
 * Çubuk oynatılınca kademesi değişen HER tespit kendi kovasına taşınır
 * (`unifiedAnalysis` → `retierSceneStructures`): ölçülü (ELIC/CSV) satırlar
 * ölçüm kanalından, füzyon satırları z-skor/alan kanalından yeniden türetilir —
 * ikisi de aynı atamadan geçer, panele ikinci bir taşıma yolu yazılmaz.
 *
 * Kademe anahtarı satırdaki kademeden `tierKeyFor` ile çözülür — kanıtı
 * okunamayan satır "orta"ya düşer, ikinci bir eşleme yok. Referansı olmayan
 * (sahne nesnesi bulunamayacak) satır listeye girmez.
 *
 * @param {Array} rows — `objectSummary.hybridObjectRows` satırları
 * @returns {Array<{ref:Object, tier:string}>}
 */
export function rowBucketAssignments(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row && typeof row === "object")
    .map((row) => ({ ref: row.ref, tier: tierKeyFor(row) }))
    .filter((a) => a.ref && typeof a.ref === "object");
}

/** Süzülen kademelerin metni: "zayıf 4 · orta 1". */
function hiddenText(summary) {
  return summary.hiddenByTier.map((t) => `${t.label} ${t.count}`).join(" · ");
}

/**
 * Liste başlığı. Hepsi süzülmüşse "obje yok" DEMEZ — kaç tespitin gizli
 * olduğunu söyler (uydurma "belirgin obje yok" yok).
 */
export function objectListHeadline(visibleRows, summary) {
  const rows = Array.isArray(visibleRows) ? visibleRows : [];
  if (summary && summary.counts.total > 0 && summary.visible === 0) {
    return `Hiç obje gösterilmiyor — ${summary.counts.total} tespitin hepsi kademe süzgecinde gizli`;
  }
  return objectsHeadline(rows, rows.length);
}

/**
 * Obje listesinin altındaki süzgeç notu — SAYAÇ: ne gizli, kaçı gösteriliyor ve
 * hiçbirinin silinmediği. Satır yoksa boş dize (analiz öncesi statik not kalır).
 */
export function tierFilterNoteText(summary) {
  if (!summary || summary.counts.total === 0) return "";
  if (!summary.anyHidden) {
    return `Hiçbir kademe süzülmüyor — ${summary.counts.total} tespitin hepsi listede ve 3B sahnede.`;
  }
  return `🧲 Kademe süzgeci: ${hiddenText(summary)} gizli · ${summary.visible}/${summary.counts.total} gösteriliyor`
    + ` — hiçbiri silinmedi, veride duruyor (düğmeyle geri gelir).`;
}

/** Özet satırındaki yapı sayacı metni (süzgeç durumunu dürüstçe söyler). */
export function tierStatsText(summary) {
  if (!summary || summary.counts.total === 0) return "tespit yok";
  if (!summary.anyHidden) return `${summary.counts.total} tespit (hepsi listede ve sahnede)`;
  return `${summary.counts.total} tespit · ${summary.visible} listede ve sahnede · süzülen: ${hiddenText(summary)}`;
}

/**
 * Kademe düğmeleri — panel yalnız basar (metin/etiket burada üretilir).
 *
 * Sayaç her düğmede kendi kademesinin tespit sayısını gösterir; süzülmüş kademe
 * "gizli" etiketi ve açıklaması taşır ("veride duruyor").
 */
export function tierToggles(summary) {
  const s = summary || tierFilterSummary([], null);
  return s.tiers.map((t) => {
    const mark = TIER_MARKS[t.key] || "•";
    const known = s.counts.total > 0;
    return {
      key: t.key,
      label: t.label,
      count: t.count,
      visible: t.visible,
      text: known ? `${mark} ${t.label} ${t.count}` : `${mark} ${t.label}`,
      title: !known
        ? `${t.label} kademesi — analiz sonrası sayılır`
        : t.visible
          ? `${t.label} kademesi listede ve 3B sahnede (${t.count} tespit) — gizlemek için tıkla`
          : `${t.label} kademesi gizli (${t.count} tespit) — silinmedi, veride duruyor; göstermek için tıkla`,
    };
  });
}

/**
 * Kayıtlı süzgeci BELLEK DÖKÜMÜ için okunur metne çevir (TEK yer).
 *
 * Neden burada: döküm satırı kademe sözcüklerini ve gizli/açık ayrımını
 * `uiMemoryControl.js`te yeniden YAZMAMALI — kaydın biçimini bilen tek modül
 * burasıdır (`ui/app/uiMemory.js` doğrulamayı da buradan okur). Metin gizlenen
 * kademeyi açıkça söyler ("zayıf gizli"), çünkü operatör "bellekte ne kapalı?"
 * sorusunu bu satırdan yanıtlar.
 *
 * @param {Object|null} filter — kayıtlı süzgeç (eksik/bozuk alan varsayılana düşer)
 * @returns {string} ör. "zayıf gizli (güçlü · orta açık)" · "hepsi açık (güçlü · orta · zayıf)"
 */
/** Sahne içi kademe künyesinin başlığı (plaka kendi kendini adlandırır). */
export const TIER_BADGE_TITLE = "🧲 Kademe süzgeci";

/**
 * 3B sahne içi KADEME künyesi satırları (SAF — DOM/THREE yok).
 *
 * Neden: operatör 3B'ye bakarken "kaç tespit var, hangi kademe gizli?"
 * sorusunu yan paneli okumadan yanıtlamalı. Satırlar PANELİN okuduğu özetin
 * AYNISIndan üretilir (`tierFilterSummary` → düğme metinleri + gizli sayacı),
 * yani liste ile sahne künyesi çelişemez: ikinci bir sayım yok.
 *
 * Uydurma yok: tespit yoksa (`total === 0`) `null` döner ve künye ÇİZİLMEZ —
 * analiz öncesi sahneye "0 tespit" yazılmaz. Süzgeç SİLMEDİĞİ için gizli
 * satırda bu açıkça yazılır ("silinmedi").
 *
 * @param {Object|null} summary — `tierFilterSummary` çıktısı
 * @returns {{title:string, lines:string[], total:number, visible:number,
 *   hidden:number, tiers:Array}|null}
 */
export function tierBadgeLines(summary) {
  const s = summary || null;
  if (!s?.counts || s.counts.total === 0) return null;
  const counts = tierToggles(s).map((t) => t.text).join(" · ");
  const status = s.anyHidden
    ? `${hiddenText(s)} gizli · ${s.visible}/${s.counts.total} sahnede (silinmedi)`
    : `hepsi açık · ${s.counts.total} tespit sahnede`;
  return {
    title: TIER_BADGE_TITLE,
    lines: [TIER_BADGE_TITLE, counts, status],
    total: s.counts.total,
    visible: s.visible,
    hidden: s.hidden,
    tiers: s.tiers,
  };
}

export function tierFilterRecordText(filter) {
  const f = normaliseTierFilter(filter);
  const hiddenLabels = TIER_KEYS.filter((key) => f[key] !== true).map((key) => tierWord(key) || key);
  const openLabels = TIER_KEYS.filter((key) => f[key] === true).map((key) => tierWord(key) || key);
  if (!hiddenLabels.length) return `hepsi açık (${openLabels.join(" · ")})`;
  return `${hiddenLabels.join(" · ")} gizli (${openLabels.length ? openLabels.join(" · ") : "hiçbiri"} açık)`;
}
