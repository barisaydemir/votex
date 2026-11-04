/**
 * DİLİM SEÇİMİ — rapor bandı ile GÖRÜNEN band aynı olmalı (tek kaynak).
 *
 * Operatör bulgusu (0.4.472): "burada başka bir şey seçiyorum, o başka bir
 * dilimle geçiyor". Ölçülen neden: iki ayrı bant hesabı vardı.
 *
 *   RAPOR  (`slicesFromStructures` → `sliceBands`): bantları
 *          `sliceDepths(..., { undergroundOnly: false })` ile TÜM noktalardan
 *          kurar (metre derinliği konumdur, oktant kapısı burada anlamsız).
 *   SEÇİM  (panel kaydırıcısı, 3B, ısı haritası): `sliceDepths(points, s, n)`
 *          VARSAYILAN kapıyla (x<0 && y<0 && z<0) kurar.
 *
 * Yeraltı filtresi noktaların bir kısmını elediğinde yMin/yMax değişir, yani
 * "5. dilim" iki tarafta BAŞKA bir derinlik bandına düşer: raporda 5. bandın
 * çipine basınca 3B başka bandı gösteriyordu.
 *
 * Kural: rapor varsa seçim RAPORUN ÖLÇÜLEN bandını kullanır (`yMin..yMax`);
 * rapor yoksa eski `sliceDepths` yolu aynen koşar. İkinci bir bant kuralı
 * üretilmez, numara da yeniden eşlenmez — bant sınırı raporun kendisidir.
 */
import { sliceDepths } from "./csvFilter.js";

const numOrNull = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Raporun `slice` numaralı bandı.
 *
 * @param {{slices?:Array<{yMin:number,yMax:number,count?:number}>}|null} report
 * @param {number} slice 1..N (1 = yüzeye en yakın)
 * @returns {{slice:number, yMin:number, yMax:number}|null}
 */
export function reportBand(report, slice) {
  const s = Math.floor(Number(slice) || 0);
  if (!(s > 0)) return null;
  const band = report?.slices?.[s - 1];
  if (!band) return null;
  // Boş bandın sınırı GÜVENİLMEZ: `sliceDepths` boş dilimde global yMin/yMax
  // döndürür, yani "band" tüm veri olur. Ölçülmüş noktası olmayan bandı
  // seçim saymayız (rapor satırı da gizli) — uydurma bant yerine eski yol.
  if (Number(band.count) === 0) return null;
  const yMin = numOrNull(band.yMin);
  const yMax = numOrNull(band.yMax);
  if (yMin === null || yMax === null) return null;
  return { slice: s, yMin: Math.min(yMin, yMax), yMax: Math.max(yMin, yMax) };
}

/**
 * Bandın noktaları — sınırlar ÖLÇÜLENDİR, genişletilmez.
 * `y` okunamayan nokta hiçbir banda yazılmaz (yer tahmini yok).
 *
 * @param {Array<{y:number}>} points
 * @param {number} yMin
 * @param {number} yMax
 */
export function pointsInBand(points, yMin, yMax) {
  const list = Array.isArray(points) ? points : [];
  const lo = Math.min(yMin, yMax);
  const hi = Math.max(yMin, yMax);
  const kept = [];
  for (const p of list) {
    const y = numOrNull(p?.y);
    if (y === null) continue;
    if (y >= lo && y <= hi) kept.push(p);
  }
  return { points: kept, count: kept.length, yMin: lo, yMax: hi };
}

/**
 * Seçili dilimin noktaları.
 *
 * @param {Array} points — ham noktalar
 * @param {number} slice — 0 = tümü, 1..N = dilim
 * @param {number} sliceCount
 * @param {{report?:object}} [opts]
 * @returns {{points:Array, yMin:number, yMax:number, count:number,
 *   slice:number, sliceCount:number, source:"report"|"slices"}}
 */
export function selectSlicePoints(points, slice, sliceCount, opts = {}) {
  const s = Math.floor(Number(slice) || 0);
  const count = Math.max(1, Math.floor(Number(sliceCount) || 1));
  if (s > 0) {
    const band = reportBand(opts.report, s);
    if (band) {
      const picked = pointsInBand(points, band.yMin, band.yMax);
      return { ...picked, slice: s, sliceCount: count, source: "report" };
    }
  }
  const sd = sliceDepths(points, s, count);
  return { ...sd, slice: s, sliceCount: count, source: "slices" };
}
