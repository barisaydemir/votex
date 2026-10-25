/**
 * csvQuickTune.js — CSV sonuç bloğundaki "Gevşet / Sık" hızlı eşik denemesi.
 *
 * Saf hesap + metin: DOM'a dokunmaz ve AYRI BİR SEÇİM DURUMU TUTMAZ — slider'lar
 * tek kaynak kalır (AGENTS.md: paralel eşik durumu yazma). Sınırlar
 * `hybrid/autoTune.js` PARAM_GUIDE'inden okunur; ikinci bir sınır listesi yok.
 *
 * Gevşet (−1): tespit eşiği ve min güç bir adım DÜŞER → daha çok yapı bulur.
 * Sık   (+1): bir adım YÜKSELİR → yalnız güçlü yapılar kalır.
 */

import { getParamGuide } from "../hybrid/autoTune.js";
import { STRUCT_FIELD, MATCH_MARGIN_RATIO, detectionBox, boxDiag, boxesOverlap } from "../viewer/csvAnalysis.js";

/** Hızlı ayarın dokunduğu parametreler: slider id → değer anahtarı. */
const TUNE_FIELDS = [
  ["csv-threshold", "threshold"],
  ["csv-min-strength", "minStrength"],
];

const KIND_LABEL = { chamber: "oda", tunnel: "tünel", metal: "metal" };
const KIND_ORDER = ["chamber", "tunnel", "metal"];

const fmt2 = (v) => Number(v).toFixed(2);

/**
 * Slider adım ızgarasına hizala ve sınırla (kayan nokta artıkları temizlenir).
 *
 * @param {string} id - slider id (csv-threshold, csv-min-strength, …)
 * @param {number} value
 * @returns {number|null} hizalanmış değer; bilinmeyen parametre/geçersiz değerde null
 */
export function alignTuneValue(id, value) {
  const g = getParamGuide()[id];
  const v = Number(value);
  if (!g || !Number.isFinite(v)) return null;
  const stepped = g.min + Math.round((v - g.min) / g.step) * g.step;
  const clamped = Math.max(g.min, Math.min(g.max, stepped));
  return Number(clamped.toFixed(6));
}

/**
 * İki parametreyi birlikte bir adım ilerlet.
 *
 * @param {{threshold?:number, minStrength?:number}} current - mevcut slider değerleri
 * @param {number} direction - −1 gevşet, +1 sık
 * @returns {{next:{threshold:number,minStrength:number}, changed:boolean, atBound:boolean}}
 *   `changed` false ise hiçbir şey uygulanmamalı (kenarda).
 */
export function stepTuneValues(current = {}, direction = -1) {
  const next = {};
  let changed = false;
  let atBound = false;
  const dir = direction < 0 ? -1 : 1;

  for (const [id, key] of TUNE_FIELDS) {
    const g = getParamGuide()[id];
    const cur = alignTuneValue(id, current[key]);
    if (!g || cur == null) {
      next[key] = current[key];
      atBound = true;
      continue;
    }
    const target = alignTuneValue(id, cur + dir * g.step);
    if (target == null || Math.abs(target - cur) < 1e-9) {
      next[key] = cur;
      atBound = true;
    } else {
      next[key] = target;
      changed = true;
    }
  }
  return { next, changed, atBound };
}

/**
 * Dilim raporundan tür bazında toplam sayı.
 *
 * @param {Object|null} report - state.csvSliceReport ({ totals })
 * @returns {{chamber:number,tunnel:number,metal:number}|null} rapor yoksa null
 */
export function countsFromReport(report) {
  const t = report?.totals;
  if (!t) return null;
  return { chamber: t.chambers || 0, tunnel: t.tunnels || 0, metal: t.metals || 0 };
}

/* ── "Yeni bulunan yapı" işaretleme ─────────────────────────
 *
 * Gevşet/Sık sonrası yeni çıkan oda/tünel/metal, sonuç bloğundaki çipin
 * üzerinde "yeni" etiketiyle gösterilir ve çip tıklanınca 3B'de odaklanır.
 * Hangi tespitin gerçekten YENİ olduğu tahmin edilmez: önceki ve yeni raporun
 * aynı dilimindeki AYNI TÜR tespit kutuları karşılaştırılır; önceki hiçbir
 * kutuyla örtüşmeyen tespit yenidir. Ölçüsü okunamayan tespit "yeni"
 * sayılmaz — kanıt yoksa etiket de yok.
 */

/**
 * Tür → rapor dilimindeki koleksiyon alan adı.
 *
 * `analyzeDepthSlices` dilimleri ÇOĞUL alanlarla üretir (`chambers`, `tunnels`,
 * `metals`) ama arayüz çipleri tekil `data-kind` taşır (`chamber`). Eşleme
 * TEK kaynaktan okunur: `viewer/csvAnalysis.js` → `STRUCT_FIELD`. `slice[kind]`
 * yazmak her zaman undefined döner ve odaklama sessizce çalışmaz (0.4.255'te
 * ölçülen hata).
 */

const KINDS = ["chamber", "tunnel", "metal"];

/**
 * Bir dilimdeki tespiti türle bul (tekil tür → çoğul alan).
 *
 * @param {Object|undefined} slice - rapor dilimi
 * @param {string} kind - chamber | tunnel | metal
 * @param {number} idx - tür içindeki sıra
 * @returns {Object|undefined} tespit; yoksa undefined (uydurma yok)
 */
export function detectionInSlice(slice, kind, idx) {
  const field = STRUCT_FIELD[kind];
  if (!field || !slice) return undefined;
  return slice[field]?.[Number(idx) || 0];
}

/** Çip kimliği: rapor içindeki tespiti (tür, dilim, sıra) ile adresler. */
export function detectionKey(kind, slice, idx) {
  return `${kind}|${Number(slice) || 0}|${Number(idx) || 0}`;
}

/**
 * İşaretli anahtarlardaki en küçük dilim numarası — 3B'yi o dilime getirmek
 * için (Tümü görünümünde işaretler görünmez). İşaret yoksa 0.
 *
 * @param {Set<string>|Iterable<string>} keys
 * @returns {number} dilim numarası (1..N) ya da 0
 */
export function firstNewSlice(keys) {
  if (!keys) return 0;
  const keySet = keys instanceof Set ? keys : new Set(keys);
  let first = 0;
  for (const k of keySet) {
    const s = Number(String(k).split("|")[1]);
    if (!Number.isFinite(s) || s <= 0) continue;
    if (first === 0 || s < first) first = s;
  }
  return first;
}

/**
 * İşaretli tespitlerin SAHNE kutusu karşılıkları — 3B damgalama için.
 *
 * @param {Object|null} report - state.csvSliceReport
 * @param {Set<string>|Iterable<string>} keys - `detectionKey` kümesi
 * @returns {Array<{kind:string,x0:number,x1:number,z0:number,z1:number}>}
 *   ölçüsü okunamayan işaret atlanır (uydurma yok)
 */
export function newMarksFromReport(report, keys) {
  const out = [];
  const slices = report?.slices;
  if (!Array.isArray(slices) || !keys) return out;
  const keySet = keys instanceof Set ? keys : new Set(keys);
  if (keySet.size === 0) return out;

  for (const s of slices) {
    if (!s) continue;
    for (const kind of KINDS) {
      (s[STRUCT_FIELD[kind]] || []).forEach((det, idx) => {
        if (!keySet.has(detectionKey(kind, s.slice, idx))) return;
        const box = detectionBox(kind, det);
        if (box) out.push({ kind, ...box });
      });
    }
  }
  return out;
}

/**
 * Yeni koşunun hangi tespitleri ÖNCEKİ raporda yoktu?
 *
 * Karşılaştırma aynı dilim içinde ve AYNI TÜR arasında yapılır (dilim sayısı
 * hızlı ayatta değişmez). Bire bir eşleme zorlanmaz: bir bölge ikiye ayrılsa
 * bile önceki bir kutuyla örtüşen parça "yeni" sayılmaz.
 *
 * @param {Object|null} beforeReport - önceki state.csvSliceReport
 * @param {Object|null} afterReport - yeni rapor
 * @param {{kinds?:string[], cellSize?:number}} [opts]
 *   `cellSize`: dilim analizinin ızgara hücre boyu (ham koordinat birimi).
 *   Verilirse eşleşme payı bir hücredir — eşik değişiminden doğan hücre
 *   kayması "yeni yapı" sanılmaz. Verilmezse pay kutunun köşegeninden türetilir.
 * @returns {Set<string>} `detectionKey` kümesi; veri yoksa boş küme (uydurma yok)
 */
export function markNewDetections(beforeReport, afterReport, opts = {}) {
  const out = new Set();
  const beforeSlices = beforeReport?.slices;
  const afterSlices = afterReport?.slices;
  if (!Array.isArray(beforeSlices) || !Array.isArray(afterSlices)) return out;
  const kinds = Array.isArray(opts.kinds) && opts.kinds.length ? opts.kinds : KINDS;
  const cell = Number(opts.cellSize);
  const cellMargin = Number.isFinite(cell) && cell > 0 ? cell : null;

  for (const kind of kinds) {
    const field = STRUCT_FIELD[kind];
    if (!field) continue;

    for (const after of afterSlices) {
      const items = after?.[field] || [];
      if (!items.length) continue;
      const prevSlice = beforeSlices.find((b) => b?.slice === after.slice);
      const prevBoxes = (prevSlice?.[field] || []).map((d) => detectionBox(kind, d)).filter(Boolean);
      items.forEach((det, idx) => {
        const box = detectionBox(kind, det);
        if (!box) return; // ölçüsüz tespit işaretlenmez
        const margin = MATCH_MARGIN_RATIO * boxDiag(box);
        const matched = prevBoxes.some((pb) =>
          boxesOverlap(box, pb, cellMargin != null ? cellMargin : margin + MATCH_MARGIN_RATIO * boxDiag(pb)));
        if (!matched) out.add(detectionKey(kind, after.slice, idx));
      });
    }
  }
  return out;
}

/** "3 oda · 0 tünel · 1 metal" — sıfırlar gizlenmez. */
export function countsText(counts) {
  if (!counts) return "yapı sayısı okunamadı";
  return KIND_ORDER.map((k) => `${counts[k] || 0} ${KIND_LABEL[k]}`).join(" · ");
}

/** before → after farkı: " (+1 oda)" / " (değişmedi)" / "" (veri yokken). */
export function deltaText(before, after) {
  if (!before || !after) return "";
  const parts = KIND_ORDER
    .map((k) => [k, (after[k] || 0) - (before[k] || 0)])
    .filter(([, d]) => d !== 0)
    .map(([k, d]) => `${d > 0 ? "+" : "−"}${Math.abs(d)} ${KIND_LABEL[k]}`);
  return parts.length ? ` (${parts.join(", ")})` : " (değişmedi)";
}

/**
 * Tek satır sonuç metni.
 *
 * @param {Object} input
 * @param {number} input.direction - −1 gevşet, +1 sık
 * @param {{threshold:number,minStrength:number}} input.from
 * @param {{threshold:number,minStrength:number}|null} input.to - null = uygulanmadı (sınır)
 * @param {Object|null} input.before - önceki yapı sayıları
 * @param {Object|null} input.after - yeni yapı sayıları
 * @param {number} [input.newCount] - çiplerde "yeni" işaretlenen tespit sayısı
 * @returns {string}
 */
export function formatTuneNote({ direction = -1, from, to, before, after, newCount = 0 } = {}) {
  const dir = direction < 0 ? -1 : 1;
  if (!to) {
    return dir < 0
      ? "⚙ Sınırda — bu yönde daha fazla gevşetilemez."
      : "⚙ Sınırda — bu yönde daha fazla sıkılamaz.";
  }
  const word = dir < 0 ? "Gevşetildi" : "Sıkıldı";
  const params = `eşik ${fmt2(from?.threshold)}→${fmt2(to.threshold)} · min güç ${fmt2(from?.minStrength)}→${fmt2(to.minStrength)}`;
  // Yeni bulunanlar yalnız GERÇEKTEN işaretlendiyse yazılır (0'da satır şişmez).
  const marked = Number(newCount) > 0 ? ` · ${Number(newCount)} yeni yapı ⭐ işaretli` : "";
  return `⚙ ${word} (${params}): dilimde ${countsText(after)}${deltaText(before, after)}${marked}`;
}
