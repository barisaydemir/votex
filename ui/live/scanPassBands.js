/**
 * scanPassBands.js — GEÇİŞ ŞERİTLERİ: beyan edilen tarama geçişlerini haritada
 * gösterilebilir aralıklara çevirir (saf + testli).
 *
 * Neden: operatör geçişleri beyan ediyor (`scanPlan`), ama beyanın hangi bölgeye
 * denk geldiği ekranda görünmüyordu. Şerit, geçişin ARALIĞINI (nokta sırası)
 * ÖLÇÜLEN nokta sınırına çevirir; böylece "hangi bölge hangi geçişte tarandı"
 * sorusu sayıyla değil, haritadaki bantla yanıtlanır.
 *
 * Sınırlar (her metne girer):
 *  - Şerit METRE İDDİASI DEĞİLDİR: sınır, ölçülen koordinatların yayılımıdır ve
 *    canlı haritada hücre TARAMA SIRASIDIR.
 *  - Yön/seviye operatör beyanıdır; şerit onları doğrulamaz.
 *  - Ölçümü olmayan geçiş şerit ÜRETMEZ (uydurma kutu yok) — sebep sayılır.
 *  - Hücre uzayı çevrimi `buildDataGrid`ın kendi `origin`iyle YAPILIR (ikinci
 *    bir yerleştirme kuralı yazılmaz).
 *
 * Karar/hesap BURADA; çizim `livePassBands`te, panel yalnız bağlar.
 */

/** Şerit renkleri (geçiş sırasına göre döner) — lejant adı da burada. */
export const PASS_BAND_COLORS = Object.freeze([
  { hex: 0x35a7ff, name: "mavi" },
  { hex: 0xffa63d, name: "turuncu" },
  { hex: 0x59d98e, name: "yeşil" },
  { hex: 0xd06bff, name: "mor" },
  { hex: 0xff6b8a, name: "pembe" },
  { hex: 0xe8d44d, name: "sarı" },
]);

/** Şeridin görünür asgari kalınlığı (m) — ölçüm değil, GÖRÜNÜRLÜK payı. */
export const PASS_BAND_MIN_SIZE_M = 0.35;

/** Şerit metnine giren kaynak cümlesi. */
export const PASS_BAND_NOTE = "şerit: ölçülen nokta sınırı · hücreler tarama SIRASIDIR · yön/seviye operatör beyanı";

const fmt = (value, digits = 2) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return String(Number(n.toFixed(digits))).replace(".", ",");
};

/** Geçiş sırasına göre renk (1 → mavi); bilinmeyen sırada ilk renk. */
export function passBandColor(index) {
  const raw = Number(index);
  const seq = Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  return PASS_BAND_COLORS[(seq - 1) % PASS_BAND_COLORS.length];
}

/**
 * Tek geçişin şeridi.
 *
 * @param {object} pass — `scanPlan` geçişi (`fromCount`/`toCount`/`index`)
 * @param {Array} points — METRE uzayında ölçüm noktaları (taranma sırası)
 * @param {{frame?:object|null, origin?:{x:number,y:number}|null}} [input]
 *   `origin`: çizilen ızgaranın tabanı (`buildDataGrid.stats.origin`)
 * @returns {{ok:boolean, index:number|null, reason:string|null,
 *   cellXMin?:number, cellXMax?:number, cellYMin?:number, cellYMax?:number,
 *   spanXM?:number, spanYM?:number, color:{hex:number,name:string},
 *   measured:number, outside?:number}}
 */
export function passBandFor(pass, points, { frame = null, origin = null } = {}) {
  const list = Array.isArray(points) ? points : [];
  const index = Number.isFinite(Number(pass?.index)) ? Math.floor(Number(pass.index)) : null;
  const color = passBandColor(index);
  const from = Math.max(0, Math.floor(Number(pass?.fromCount) || 0));
  const to = Math.min(list.length, Math.floor(Number(pass?.toCount) || 0));
  const base = {
    ok: false,
    index,
    direction: pass?.direction ?? null,
    depthLevel: pass?.depthLevel ?? null,
    color,
    fromCount: from,
    toCount: to,
    measured: Math.max(0, to - from),
  };
  if (to <= from) return { ...base, reason: "geçişte ölçüm yok" };

  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  const originX = Number(origin?.x);
  const originY = Number(origin?.y);
  if (!(widthM > 0) || !(lengthM > 0)) return { ...base, reason: "çerçeve yok" };
  if (!Number.isFinite(originX) || !Number.isFinite(originY)) return { ...base, reason: "ızgara tabanı yok" };

  let cellXMin = Infinity;
  let cellXMax = -Infinity;
  let cellYMin = Infinity;
  let cellYMax = -Infinity;
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let outside = 0;
  let counted = 0;
  for (let i = from; i < to; i += 1) {
    const x = Number(list[i]?.x);
    const y = Number(list[i]?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    counted += 1;
    const fx = (x - originX) / widthM;
    const fy = (y - originY) / lengthM;
    if (!(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) {
      outside += 1;
      continue;
    }
    if (fx < cellXMin) cellXMin = fx;
    if (fx > cellXMax) cellXMax = fx;
    if (fy < cellYMin) cellYMin = fy;
    if (fy > cellYMax) cellYMax = fy;
    if (x < xMin) xMin = x;
    if (x > xMax) xMax = x;
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  if (!counted) return { ...base, reason: "konum okunamadı" };
  if (cellXMin === Infinity) return { ...base, outside, reason: "noktalar çerçeve dışında" };

  return {
    ...base,
    ok: true,
    reason: null,
    cellXMin,
    cellXMax,
    cellYMin,
    cellYMax,
    spanXM: Number((xMax - xMin).toFixed(2)),
    spanYM: Number((yMax - yMin).toFixed(2)),
    outside,
  };
}

/**
 * Tüm geçişlerin şeritleri (ölçülemeyenler `ok:false` + sebep ile kalır).
 */
export function passBands(passes, points, { frame = null, origin = null } = {}) {
  const list = Array.isArray(passes) ? passes : [];
  return list.map((pass) => passBandFor(pass, points, { frame, origin }));
}

/** Tek şeridin satırı: geçiş, ölçüm, sınır, renk. */
export function passBandText(band) {
  if (!band) return "";
  if (!band.ok) return `geçiş ${band.index ?? "—"} · ${band.reason}`;
  return `geçiş ${band.index} · ${band.measured} ölçüm`
    + ` · sınır ${fmt(band.spanXM)} × ${fmt(band.spanYM)} m`
    + ` · ${band.color.name} şerit`
    + (band.outside ? ` · ${band.outside} nokta çerçeve dışında` : "");
}

/**
 * Harita lejantı: kaç şerit çizildi, hangi renk hangi geçiş.
 * Ölçülemeyen geçiş varsa SAYISI yazılır ("yok" denmez).
 */
export function passBandSummary(bands) {
  const list = Array.isArray(bands) ? bands : [];
  const drawn = list.filter((band) => band?.ok);
  if (!drawn.length) {
    const failed = list.filter((band) => !band?.ok).length;
    return `haritada geçiş şeridi yok${failed ? ` (${failed} geçiş ölçülemedi)` : ""}`;
  }
  const colors = drawn.map((band) => `${band.index} ${band.color.name}`).join(" · ");
  const failed = list.length - drawn.length;
  return `haritada ${drawn.length} geçiş şeridi (${colors})${failed ? ` · ${failed} geçiş ölçülemedi` : ""} · ${PASS_BAND_NOTE}`;
}
