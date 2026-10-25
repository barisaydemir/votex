/**
 * legacyPassEdit.js — geçiş sınırlarının ELLE düzeltilmesinin TEK kural yeri
 * (saf, DOM'suz, testli).
 *
 * Neden: otomatik çıkarım (`legacyScanPasses.detectScanPasses`) çapraz/eğrisel
 * taramayı da bölüyor, ama sahada hat sonu taşması, eksik nokta ya da iki
 * hattın birleşik okunması olabilir. Operatör önizlemede sınırı sürükleyerek
 * taşır, iki hattı birleştirir ya da bir hattı ikiye böler; onayda DÜZELTİLMİŞ
 * aralıklar analize gider.
 *
 * Burada yalnız aralık matematiği vardır: çizim, DOM, motor çağrısı yok.
 * Panel bu fonksiyonları çağırır, kuralı kopyalamaz. Uydurma yok: her hamle
 * komşu sınırlara ve en az nokta sayısına GÖRE kırpılır; geçersiz hamle
 * aralıkları değiştirmeden döner.
 */

import { PASS_MIN_SEGMENT_POINTS } from "./legacyScanPasses.js";

/**
 * Elle düzeltmede bir geçişin en az nokta sayısı. Otomatik çıkarımın 3
 * noktalık kapısından farklıdır: operatör kısa bir hattı bilerek bölebilir,
 * ama matris için en az 2 nokta (1 adım) gerekir.
 */
export const PASS_EDIT_MIN_POINTS = PASS_MIN_SEGMENT_POINTS;

/** Geçerli, artan aralıklar (nokta sayısına kırpılmış). */
export function validSegments(segments = [], pointCount = Infinity) {
  const limit = Number(pointCount);
  const out = [];
  for (const range of Array.isArray(segments) ? segments : []) {
    if (!Array.isArray(range) || range.length < 2) continue;
    const from = Math.trunc(Number(range[0]));
    const to = Math.trunc(Number(range[1]));
    if (!Number.isFinite(from) || !Number.isFinite(to)) continue;
    const start = Math.max(0, from);
    const end = Number.isFinite(limit) ? Math.min(limit, to) : to;
    if (end - start <= 0) continue;
    out.push([start, end]);
  }
  return out;
}

/** İki aralık listesi aynı mı (düzenleme yapıldı mı?). */
export function segmentsEqual(a = [], b = []) {
  const left = validSegments(a);
  const right = validSegments(b);
  if (left.length !== right.length) return false;
  return left.every((range, i) => range[0] === right[i][0] && range[1] === right[i][1]);
}

/**
 * `boundary` numaralı sınırı `toIndex` noktasına taşı.
 * `boundary` = k. geçişin başlangıcı (1 … segments.length-1).
 *
 * Kırpma: önceki sınır + minPoints ≤ yeni sınır ≤ sonraki sınır − minPoints.
 * Komşu geçişler bu yüzden boşalmaz; sınırı komşunun üstüne sürüklemek
 * birleştirme DEĞİLDİR (birleştirme ayrı düğme, `mergePassBoundary`).
 */
export function movePassBoundary(segments = [], boundary = 0, toIndex = 0, options = {}) {
  const segs = validSegments(segments, options.pointCount);
  const minPoints = Math.max(1, Math.trunc(Number(options.minPoints) || PASS_EDIT_MIN_POINTS));
  const k = Math.trunc(Number(boundary));
  const index = Math.trunc(Number(toIndex));
  if (!(k >= 1 && k < segs.length) || !Number.isFinite(index)) return segs;
  // Sınır iki komşuyu böler: soldaki geçişin başı ile sağdaki geçişin sonu
  // arasında kalır (k. geçiş = segs[k]).
  const prevStart = segs[k - 1][0];
  const min = prevStart + minPoints;
  const max = segs[k][1] - minPoints;
  if (min > max) return segs;
  const at = Math.max(min, Math.min(max, index));
  if (at === segs[k][0]) return segs;
  const out = segs.map((range) => [...range]);
  out[k - 1] = [prevStart, at];
  out[k] = [at, segs[k][1]];
  return out;
}

/**
 * `boundary` numaralı sınırı kaldır: iki komşu geçiş tek geçiş olur.
 * (Operatör "bu iki hat aslında bir hat" derse.)
 */
export function mergePassBoundary(segments = [], boundary = 0, options = {}) {
  const segs = validSegments(segments, options.pointCount);
  const k = Math.trunc(Number(boundary));
  if (!(k >= 1 && k < segs.length)) return segs;
  const out = [];
  for (let i = 0; i < segs.length; i += 1) {
    if (i === k - 1) {
      out.push([segs[i][0], segs[i + 1][1]]);
      i += 1;
      continue;
    }
    out.push([...segs[i]]);
  }
  return out;
}

/**
 * Bir geçişi ikiye böl. `atIndex` verilmezse orta noktadan bölünür.
 * Her iki parça minPoints'tan kısaysa aralıklar DEĞİŞMEZ.
 */
export function splitPass(segments = [], passIndex = 0, atIndex = null, options = {}) {
  const segs = validSegments(segments, options.pointCount);
  const minPoints = Math.max(1, Math.trunc(Number(options.minPoints) || PASS_EDIT_MIN_POINTS));
  const p = Math.trunc(Number(passIndex));
  if (!(p >= 0 && p < segs.length)) return segs;
  const [from, to] = segs[p];
  const at = atIndex == null || !Number.isFinite(Number(atIndex))
    ? Math.floor((from + to) / 2)
    : Math.trunc(Number(atIndex));
  if (at - from < minPoints || to - at < minPoints) return segs;
  const out = segs.map((range) => [...range]);
  out.splice(p, 1, [from, at], [at, to]);
  return out;
}

/**
 * Sürükleme sırasında izin verilen nokta indeksi aralığı (yalnız bu aralıkta
 * en yakın nokta aranır). Sınır yoksa `null`.
 *
 * @param {Array<{ordinal:number, index:number}>} boundaries — model sınırları
 * @param {number} ordinal
 * @param {number} pointCount
 * @param {number} [minPoints]
 * @returns {{from:number, to:number}|null}
 */
export function boundaryDragRange(boundaries = [], ordinal = 0, pointCount = 0, minPoints = PASS_EDIT_MIN_POINTS) {
  const list = (Array.isArray(boundaries) ? boundaries : [])
    .filter((entry) => Number.isFinite(Number(entry?.index)))
    .map((entry) => ({ ordinal: Number(entry.ordinal), index: Math.trunc(Number(entry.index)) }))
    .sort((a, b) => a.ordinal - b.ordinal);
  const at = list.findIndex((entry) => entry.ordinal === Number(ordinal));
  if (at < 0) return null;
  const prev = at > 0 ? list[at - 1].index : 0;
  const next = at + 1 < list.length
    ? list[at + 1].index
    : Number.isFinite(Number(pointCount)) && Number(pointCount) > 0
      ? Math.trunc(Number(pointCount))
      : list[at].index;
  const min = Math.max(1, Math.trunc(Number(minPoints) || PASS_EDIT_MIN_POINTS));
  const from = prev + min;
  const to = next - min;
  return from <= to ? { from, to } : null;
}

/**
 * Ekran koordinatına en yakın nokta indeksi (sınır sürüklemesi için).
 * Nokta yoksa `null`.
 *
 * @param {Array<{x:number,y:number}>} points
 * @param {number} x
 * @param {number} y
 * @param {{from?:number, to?:number}} [range]
 * @returns {number|null}
 */
export function nearestPointIndex(points = [], x = 0, y = 0, range = {}) {
  const list = Array.isArray(points) ? points : [];
  if (!list.length) return null;
  const from = Math.max(0, Math.trunc(Number(range?.from ?? 0)));
  const to = Math.min(list.length - 1, Math.trunc(Number(range?.to ?? list.length - 1)));
  if (from > to) return null;
  const px = Number(x);
  const py = Number(y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  let best = null;
  let bestDist = Infinity;
  for (let i = from; i <= to; i += 1) {
    const point = list[i];
    if (!point) continue;
    const dx = Number(point.x) - px;
    const dy = Number(point.y) - py;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}
