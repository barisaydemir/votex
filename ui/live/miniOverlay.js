/**
 * 3B önizleme üst-alt bindirmesi — saf mantık (DOM yok).
 *
 * - Derinlik: YALNIZ ölçülmüş derinlikler (`depthRangeOf`). Ölçü yoksa metin
 *   "ölçülmedi" der ve cetvel boştur; derinlik uydurulmaz.
 * - Pusula şeridi: mevcut yön (`headingOk` + `headingDeg`). Yön yoksa "yön yok".
 */
import { depthRulerModel } from "../viewer/depthRuler.js";
import { depthRangeOf } from "./liveDepthCue.js";

const DEPTH_MISSING = "ölçülmedi";
const HEADING_MISSING = "yön yok";

/**
 * Derinlik metni + cetvel işaretleri (`depthRulerModel.ticks` — `{m, frac, label}`).
 * Ölçü yoksa `ticks` boş dizidir.
 * @returns {{text:string, ticks:Array<{m:number, frac:number, label:string}>}}
 */
export function miniDepthView(detections = []) {
  const range = depthRangeOf(detections);
  if (range.max === null) return { text: DEPTH_MISSING, ticks: [] };
  const ruler = depthRulerModel({ yMin: 0, yMax: range.max, unitSuffix: "m" });
  if (!ruler) return { text: DEPTH_MISSING, ticks: [] };
  return { text: `en derin ${ruler.maxDepth} m`, ticks: ruler.ticks };
}

/** Pusula şeridi metni: `headingOk` ve geçerli `headingDeg` yoksa "yön yok". */
export function miniHeadingText(headingOk, headingDeg) {
  const deg = Number(headingDeg);
  if (headingOk !== true || !Number.isFinite(deg)) return HEADING_MISSING;
  const rounded = Math.round((((deg % 360) + 360) % 360)) % 360;
  return `${rounded}°`;
}
