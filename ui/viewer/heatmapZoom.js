/**
 * CSV ısı haritası yakınlaştırması — **görünüm penceresi**, tuval büyütmesi değil.
 *
 * Neden pencere: tuvali CSS ile büyütmek renkleri/etiketleri bulanıklaştırır ve
 * eksen sayıları yanlış kalır. Burada yakınlaştırma VERİ penceresini daraltır;
 * çizim, eksen, yapı işaretleri ve ipucu AYNI pencereyi okur (tek kaynak).
 *
 * Merkez VERİ çerçevesinin oranıdır (`cx`,`cy` ∈ 0..1) — böylece yeni dosya
 * yüklendiğinde pencere aynı yerde kalır ve sınır dışına taşmaz.
 */

/** En az yakınlaştırma — 1× = tüm veri çerçevesi. */
export const HEATMAP_ZOOM_MIN = 1;
/** En çok yakınlaştırma. Pencere 8× daralır (ızgara hücresi ≈ 8 piksel). */
export const HEATMAP_ZOOM_MAX = 8;
/** Bir adımın oranı (düğme/tekerlek): 1 → 2 → 4 → 8. */
export const HEATMAP_ZOOM_STEP = 2;

const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.5));
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));

/** @type {{zoom:number, cx:number, cy:number}} */
let _state = { zoom: HEATMAP_ZOOM_MIN, cx: 0.5, cy: 0.5 };

/** Yakınlaştırmayı izinli aralığa çek. */
export function clampHeatmapZoom(zoom) {
  const z = Number(zoom);
  if (!Number.isFinite(z)) return HEATMAP_ZOOM_MIN;
  return Math.max(HEATMAP_ZOOM_MIN, Math.min(HEATMAP_ZOOM_MAX, z));
}

/** Ekrandaki yakınlaştırma durumu (kopya — çağıran state'i ezmesin). */
export function getHeatmapZoom() {
  return { ..._state };
}

/** Durumu yaz (sınırlar burada uygulanır). */
export function setHeatmapZoom({ zoom, cx, cy } = {}) {
  _state = {
    zoom: clampHeatmapZoom(zoom ?? _state.zoom),
    cx: clamp01(cx ?? _state.cx),
    cy: clamp01(cy ?? _state.cy),
  };
  return getHeatmapZoom();
}

/** Tüm veri çerçevesine dön. */
export function resetHeatmapZoom() {
  _state = { zoom: HEATMAP_ZOOM_MIN, cx: 0.5, cy: 0.5 };
  return getHeatmapZoom();
}

/**
 * Bir adım yakınlaştır/uzaklaştır (`direction` > 0 = yakınlaş).
 * Merkez korunur.
 */
export function nextHeatmapZoom(zoom, direction) {
  const z = clampHeatmapZoom(zoom);
  return clampHeatmapZoom(direction > 0 ? z * HEATMAP_ZOOM_STEP : z / HEATMAP_ZOOM_STEP);
}

/** Düğme adımı: merkezi koruyarak yakınlaş/uzaklaş. */
export function zoomHeatmapStep(direction, current = getHeatmapZoom()) {
  return setHeatmapZoom({ zoom: nextHeatmapZoom(current.zoom, direction), cx: current.cx, cy: current.cy });
}

/** Pencerenin bir eksendeki başlangıcı (0..1 oran), sınır içinde. */
function windowStart(center, zoom) {
  const span = 1 / clampHeatmapZoom(zoom);
  return clampNum(clamp01(center) - span / 2, 0, Math.max(0, 1 - span));
}

/**
 * İmlecin altındaki nokta İMLECİN ALTINDA kalacak şekilde yakınlaş/uzaklaş.
 *
 * @param {{x:number, y:number}} point veri çerçevesindeki oran (0..1)
 * @param {number} direction >0 yakınlaş
 */
export function zoomHeatmapAt(point, direction, current = getHeatmapZoom()) {
  const z0 = clampHeatmapZoom(current?.zoom);
  const z1 = nextHeatmapZoom(z0, direction);
  if (z1 === z0) return { ..._state };

  const px = clamp01(point?.x ?? current.cx);
  const py = clamp01(point?.y ?? current.cy);
  const span0 = 1 / z0;
  const span1 = 1 / z1;

  const start0X = windowStart(current.cx, z0);
  const start0Y = windowStart(current.cy, z0);
  // İmlecin penceredeki göreli yeri korunur.
  const relX = clampNum((px - start0X) / span0, 0, 1);
  const relY = clampNum((py - start0Y) / span0, 0, 1);

  const start1X = windowStart(px - relX * span1 + span1 / 2, z1);
  const start1Y = windowStart(py - relY * span1 + span1 / 2, z1);

  return setHeatmapZoom({
    zoom: z1,
    cx: start1X + span1 / 2,
    cy: start1Y + span1 / 2,
  });
}

/**
 * Veri çerçevesinden GÖRÜNÜM penceresini üret (veri birimlerinde).
 *
 * @param {{xMin:number,xMax:number,yMin:number,yMax:number}} bounds
 * @param {{zoom:number,cx:number,cy:number}} [state]
 * @returns {{xMin:number,xMax:number,yMin:number,yMax:number,zoom:number}}
 */
export function resolveHeatmapView(bounds, state = getHeatmapZoom()) {
  const xMin = Number(bounds?.xMin) || 0;
  const xMax = Number.isFinite(Number(bounds?.xMax)) ? Number(bounds.xMax) : xMin + 1;
  const yMin = Number(bounds?.yMin) || 0;
  const yMax = Number.isFinite(Number(bounds?.yMax)) ? Number(bounds.yMax) : yMin + 1;
  const zoom = clampHeatmapZoom(state?.zoom);
  const spanFrac = 1 / zoom;

  const xSpan = Math.max((xMax - xMin) || 1, 1e-12);
  const ySpan = Math.max((yMax - yMin) || 1, 1e-12);

  const startX = xMin + windowStart(state?.cx, zoom) * xSpan;
  const startY = yMin + windowStart(state?.cy, zoom) * ySpan;

  return {
    xMin: startX,
    xMax: startX + xSpan * spanFrac,
    yMin: startY,
    yMax: startY + ySpan * spanFrac,
    zoom,
  };
}

/**
 * Görünüm penceresini veri çerçevesindeki ORANA çevir (0..1).
 * Piksel→hücre eşlemesi (`heatmapPixelToGrid`) bu oranı okur.
 */
export function heatmapViewFractions(view, bounds) {
  const xMin = Number(bounds?.xMin) || 0;
  const yMin = Number(bounds?.yMin) || 0;
  const xSpan = Math.max((Number(bounds?.xMax) - xMin) || 1, 1e-12);
  const ySpan = Math.max((Number(bounds?.yMax) - yMin) || 1, 1e-12);
  const x0 = clampNum((view.xMin - xMin) / xSpan, 0, 1);
  const x1 = clampNum((view.xMax - xMin) / xSpan, 0, 1);
  const y0 = clampNum((view.yMin - yMin) / ySpan, 0, 1);
  const y1 = clampNum((view.yMax - yMin) / ySpan, 0, 1);
  return { x0, x1: Math.max(x0, x1), y0, y1: Math.max(y0, y1) };
}

/** Okunur etiket: `1×`, `2×`, `4×`, `8×`. */
export function formatHeatmapZoom(zoom) {
  const z = clampHeatmapZoom(zoom);
  return `${Number(z.toFixed(2))}×`;
}
