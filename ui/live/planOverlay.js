/**
 * planOverlay.js — 2B HARİTA BİNDİRMESİ: İZ + BELİRSİZLİK ELİPSİ (Fikir 14).
 *
 * Neden ayrı: harita yalnız SON noktayı ve kısa izi çiziyordu; "cihaz nereden
 * geldi, ne kadar eminiz" sorusu tek bakışta okunmuyordu. Bu modül iki katmanı
 * SAF üretir:
 *
 *   1) İZ (trail) — `trackGapSmoothing.bridgeTrail` ile köprülenmiş ÖLÇÜLEN
 *      konumların haritadaki izdüşümü. Boşluk sınırın üstündeyse segment
 *      bölünür (`breakBefore`), uydurma nokta YOK.
 *   2) BELİRSİZLİK ELİPSİ — konum kestiriminin ÖLÇÜLEN `uncertainty` (m)
 *      değeri, haritanın kendi ölçeğiyle piksele çevrilir (`rx ≠ ry` yalnız
 *      çerçeve kare değilse — bu bir ölçek sonucudur, uydurma yön değil).
 *
 * DÜRÜSTLÜK KURALLARI:
 *  - Elips bir MODELDİR: "cisim bu elipsin içinde" hükmü VERİLMEZ; yarıçaplar
 *    `uncertainty` + harita ölçeğinden gelir.
 *  - Kestirim yoksa (`ok !== true`) elips ÇİZİLMEZ ve satır SEBEBİ yazar.
 *  - Çerçeve/origin okunamazsa (metre → piksel ölçeği yok) katmanlar ÇİZİLMEZ
 *    (`ok:false` + sebep); uydurma ölçek/merkez yok.
 *  - Yön (dönme) VERİLMEZ: elips eksen-hizalıdır (0°); hareket yönü iddiası
 *    yok. Yarıçap tabanı yalnız GÖRÜNÜRLÜK içindir (`PLAN_OVERLAY_MIN_PX`).
 *
 * @module planOverlay
 */

import { projectToMap } from "../hybrid/gridRender.js";
import { bridgeTrail, TRAIL_MAX_GAP_PASSES } from "./trackGapSmoothing.js";

/** Elipsin en küçük ÇİZİLEN yarıçapı (px) — görünürlük tabanı, ölçüm değil. */
export const PLAN_OVERLAY_MIN_PX = 2.5;

/** Harita bindirmesinde çizilen en fazla iz noktası (çizim bütçesi). */
export const PLAN_OVERLAY_MAX_POINTS = 240;

/** Elipsin en büyük ÇİZİLEN yarıçapı (px) — tuvali kaplamasın. */
export const PLAN_OVERLAY_MAX_PX = 180;

/** Biçim sürümü. */
export const PLAN_OVERLAY_VERSION = 1;

export const PLAN_OVERLAY_ASSUMPTIONS = Object.freeze([
  "iz ÖLÇÜLEN konum kestirimlerinin harita izdüşümüdür; köprü doğrusal aralıktır",
  "belirsizlik elipsi ÖLÇÜLEN uncertainty (m) × harita ölçeğidir; \"cisim içinde\" hükmü değildir",
  "elips eksen-hizalıdır (0°) — hareket yönü/dönme iddiası yoktur",
  "kestirim/çerçeve yoksa elips ve iz ÇİZİLMEZ; uydurma merkez/ölçek yazılmaz",
]);

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const round = (value, digits = 3) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);

const fmt = (value, digits = 2) => {
  const n = num(value);
  return n === null ? "—" : String(Number(n.toFixed(digits))).replace(".", ",");
};

/** Harita ölçeği (px/m) — çerçeve kare değilse x/y AYRIŞIR (elips bu yüzden elips). */
function mapScalePxPerM(bounds, layout) {
  if (!bounds || !layout) return null;
  const spanX = Number(bounds.xMax) - Number(bounds.xMin);
  const spanY = Number(bounds.yMax) - Number(bounds.yMin);
  const size = Number(layout.size);
  if (!(spanX > 0) || !(spanY > 0) || !(size > 0)) return null;
  return { x: size / spanX, y: size / spanY };
}

/**
 * Bir izin haritadaki bindirmesi (köprülenmiş noktalar).
 *
 * @param {{trails?:object|Map|null, trackId?:string|null,
 *   bounds?:object|null, layout?:object|null, maxGapPasses?:number,
 *   maxPoints?:number}} [input] — `trails`: `trackGapSmoothing` durumunun
 *   `tracks`i (`{id:{points:[{x,y,pass}]}}`)
 * @returns {{ok:boolean, reason:string, trackId:string|null,
 *   points:Array<{px:number,py:number,pass:number,bridged:boolean,
 *   breakBefore:boolean}>, bridges:number, breaks:number, maxGap:number,
 *   measured:number}|null}
 */
export function planTrailOverlay({
  trails = null,
  trackId = null,
  bounds = null,
  layout = null,
  maxGapPasses = TRAIL_MAX_GAP_PASSES,
  maxPoints = PLAN_OVERLAY_MAX_POINTS,
} = {}) {
  if (!trails || typeof trails !== "object") return null;
  const ids = trails instanceof Map ? [...trails.keys()] : Object.keys(trails);
  if (ids.length === 0) {
    return {
      ok: false,
      reason: "iz yok",
      trackId: null,
      points: [],
      bridges: 0,
      breaks: 0,
      maxGap: 0,
      measured: 0,
    };
  }
  const wanted = trackId === null || trackId === undefined ? null : String(trackId);
  const entryOf = (id) => (trails instanceof Map ? trails.get(id) : trails[id]);
  let picked = wanted && ids.includes(wanted) ? wanted : null;
  if (!picked) {
    // En çok ÖLÇÜMÜ olan iz (eşitlikte kimlik sırası) — rastgele seçim yok.
    picked = ids
      .map((id) => ({
        id,
        count: Array.isArray(entryOf(id)?.points) ? entryOf(id).points.length : 0,
      }))
      .sort((a, b) => b.count - a.count || String(a.id).localeCompare(String(b.id)))[0]
      ?.id ?? null;
  }
  const entry = picked ? entryOf(picked) : null;
  const measuredPoints = Array.isArray(entry?.points) ? entry.points : [];
  const measured = measuredPoints.length;
  const bridged = bridgeTrail(measuredPoints, { maxGapPasses });
  const scale = mapScalePxPerM(bounds, layout);
  if (!scale) {
    return {
      ok: false,
      reason: "harita çerçevesi yok",
      trackId: picked,
      points: [],
      bridges: bridged.bridges,
      breaks: bridged.breaks,
      maxGap: bridged.maxGap,
      measured,
    };
  }
  const cap = Math.max(2, Math.floor(Number(maxPoints) || PLAN_OVERLAY_MAX_POINTS));
  const keep = bridged.points.length > cap
    ? bridged.points.slice(bridged.points.length - cap)
    : bridged.points;
  const points = [];
  for (const point of keep) {
    const spot = projectToMap(point.x, point.y, bounds, layout);
    const inside = spot.u >= 0 && spot.u <= 1 && spot.v >= 0 && spot.v <= 1;
    points.push({
      px: spot.px,
      py: spot.py,
      pass: point.pass,
      bridged: point.bridged === true,
      breakBefore: point.breakBefore === true,
      inside,
    });
  }
  // Segmentler: `breakBefore` yeni bir parça başlatır (uydurma çizgi yok).
  const segments = [];
  let current = [];
  for (const point of points) {
    if (point.breakBefore && current.length > 0) {
      segments.push(current);
      current = [];
    }
    current.push(point);
  }
  if (current.length > 0) segments.push(current);
  return {
    ok: true,
    reason: "",
    trackId: picked,
    points,
    segments,
    bridges: bridged.bridges,
    breaks: bridged.breaks,
    maxGap: bridged.maxGap,
    measured,
  };
}

/**
 * ÖLÇÜLEN belirsizliği (m) haritada elipse çevir.
 *
 * @param {{estimate?:object|null, bounds?:object|null, layout?:object|null}} [input]
 *   `estimate`: `livePositionEstimate` çıktısı (`ok`,`x`,`y`,`uncertainty`,`confidence`)
 * @returns {{ok:boolean, reason:string, cx:number, cy:number, rx:number,
 *   ry:number, uncertaintyM:number, confidence:number|null}|null}
 */
export function planUncertaintyEllipse({ estimate = null, bounds = null, layout = null } = {}) {
  if (!estimate || estimate.ok !== true) {
    return {
      ok: false,
      reason: "konum kestirimi yok",
      cx: 0,
      cy: 0,
      rx: 0,
      ry: 0,
      uncertaintyM: 0,
      confidence: null,
    };
  }
  const x = num(estimate.x);
  const y = num(estimate.y);
  const uncertainty = num(estimate.uncertainty);
  if (x === null || y === null || uncertainty === null || !(uncertainty > 0)) {
    return {
      ok: false,
      reason: "belirsizlik ölçülmedi",
      cx: 0,
      cy: 0,
      rx: 0,
      ry: 0,
      uncertaintyM: 0,
      confidence: null,
    };
  }
  const scale = mapScalePxPerM(bounds, layout);
  if (!scale) {
    return {
      ok: false,
      reason: "harita çerçevesi yok",
      cx: 0,
      cy: 0,
      rx: 0,
      ry: 0,
      uncertaintyM: uncertainty,
      confidence: null,
    };
  }
  const spot = projectToMap(x, y, bounds, layout);
  // Görünürlük tabanı: çok küçük elips kaybolmasın; ölçüm değeri DEĞİŞMEZ.
  const clampPx = (value) => Math.max(
    PLAN_OVERLAY_MIN_PX,
    Math.min(PLAN_OVERLAY_MAX_PX, Number(value)),
  );
  const confidence = num(estimate.confidence);
  return {
    ok: true,
    reason: "",
    cx: spot.px,
    cy: spot.py,
    rx: round(clampPx(uncertainty * scale.x), 2),
    ry: round(clampPx(uncertainty * scale.y), 2),
    uncertaintyM: round(uncertainty, 3),
    confidence: confidence === null ? null : round(Math.max(0, Math.min(1, confidence)), 3),
  };
}

/** Kestirim listesinden en güvenli/çok ölçümlü olanı seç (panel TAŞIR, kural burada). */
export function bestPositionEstimate(estimates = []) {
  const list = (Array.isArray(estimates) ? estimates : []).filter((item) => item?.ok === true);
  if (list.length === 0) return null;
  return [...list].sort((a, b) => (
    (Number(b.confidence) || 0) - (Number(a.confidence) || 0)
    || (Number(b.observations) || 0) - (Number(a.observations) || 0)
    || String(a.trackId || "").localeCompare(String(b.trackId || ""))
  ))[0];
}

/**
 * Bindirme satırı: iz + elips. Panel/künye cümle KURMAZ.
 * @param {{trail?:object|null, ellipse?:object|null}} [overlay]
 * @returns {string}
 */
export function planOverlayText({ trail = null, ellipse = null } = {}) {
  const parts = [];
  // Hiçbir katman çizilmiyorsa satır SUSAR ("yok" cümlesi her haritaya
  // yazılırsa künye gürültüye döner); bir katman çizilirken diğerinin
  // yokluğu SEBEBİYLE yazılır.
  const trailOk = trail?.ok === true;
  const ellipseOk = ellipse?.ok === true;
  if (!trailOk && !ellipseOk) return "";
  if (trailOk) {
    const measured = Math.max(0, Number(trail.measured) || 0);
    const bridges = Math.max(0, Number(trail.bridges) || 0);
    const breaks = Math.max(0, Number(trail.breaks) || 0);
    parts.push(`iz ${measured} ölçüm${bridges > 0 ? ` · ${bridges} köprü` : ""}${breaks > 0 ? ` · ${breaks} kesinti` : ""}`);
  } else if (trail) {
    parts.push(`iz yok — ${trail.reason}`);
  }
  if (ellipseOk) {
    parts.push(`belirsizlik ±${fmt(ellipse.uncertaintyM)} m (${fmt(ellipse.rx, 1)}×${fmt(ellipse.ry, 1)} px)`);
  } else if (ellipse) {
    parts.push(`elips yok — ${ellipse.reason}`);
  }
  return parts.join(" · ");
}
