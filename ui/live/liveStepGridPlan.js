/**
 * liveStepGridPlan.js — ADIM IZGARASI YOLUNDAN İKİNCİ PLAN.
 *
 * Neden: aynı kaydın iki ayrı nokta kümesi var.
 *   1. KONUM YOLU (`liveStream.pointsFromRecordingBase64` → `points`): satır
 *      konumları ölçülmüşse nokta listesi buradan doğar (yürüyüş izi).
 *   2. ADIM IZGARASI YOLU (`stepGridPoints`): konum reddedilince üretim
 *      zincirinin kullandığı yol — her hücre bir TARAMA ADIMIDIR, metre
 *      iddiası yoktur.
 * İki küme aynı kayıttan farklı planlar üretir (ölçüldü: 1,5 m halka ↔
 * 5,0 × 18,0 m halka). Operatör iki çıktıyı 3B ekranda YAN YANA görebilsin
 * diye bu modül ikinci planı ÜRETİM zincirinden kurar; kural burada değil.
 *
 * Geometri zinciri: satırlar → `stepGridPoints` (|B|) → `buildDataGrid` →
 * `analyzeLiveCells` → `planOutlineOf`. Hiçbir eşik/hassasiyet değiştirilmez.
 */

import { applyFieldRoles } from "../device/fieldRoles.js";
import { legacyRowMagnitude, resolveLegacyFieldColumns } from "../device/btStream.js";
import { buildDataGrid } from "../hybrid/dataGrid.js";
import { analyzeLiveCells } from "./liveAnalysis.js";
import { buildingOutlineText } from "./buildingCorners.js";
import { planOutlineOf } from "./livePlanOutline.js";
import { findStepColumn, stepGridPoints } from "./stepGrid.js";

/** Sahnedeki ikinci planın adı — 3B grubun kimliği (künye için tek sözcük). */
export const STEP_GRID_PLAN_LABEL = "adım ızgarası yolu";

/** Izgara noktası yoksa plan YOKTUR: sebep yazılır, duvar uydurulmaz. */
function emptyPlan(note) {
  return {
    ok: false,
    note,
    frame: null,
    gridRes: null,
    origin: null,
    points: [],
    grid: null,
    detections: [],
    bodies: [],
    assembly: null,
    outline: null,
    text: "",
  };
}

/**
 * Kaydın SATIRLARINDAN adım ızgarası planını kur.
 *
 * @param {{rows?:Array, columns?:Array, fieldRoles?:object|null,
 *   sensitivity?:number}} [input]
 *   `rows` ham satırlar (`collectLegacyRows`), `columns` kaydın sütun adları,
 *   `fieldRoles` kaydın eşlemesi (verilirse sütun adları eşlenir).
 * @returns {{ok:boolean, note:string, frame:object|null, gridRes:number|null,
 *   origin:{x:number,y:number}|null, points:Array, grid:object|null,
 *   detections:Array, bodies:Array, assembly:object|null, outline:object|null,
 *   text:string}}
 */
export function stepGridPlan({
  rows = [],
  columns = [],
  fieldRoles = null,
  sensitivity = 50,
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length < 4) {
    return emptyPlan(`adım ızgarası: satır yok (${list.length})`);
  }
  const base = Array.isArray(columns) ? columns : [];
  const mapped = fieldRoles && typeof fieldRoles === "object"
    ? applyFieldRoles(base, fieldRoles)
    : null;
  const shown = mapped?.ok ? mapped.columns : base;
  // Sinyal sütunu kaydın kendi sütunlarından okunur (aynı çözümleyici).
  // Eşleme yoksa (başlıksız 12 alan, rol tanımsız) sütun çözülemez: o zaman
  // üretimindeki aynı dal gibi `stepGridPoints` kendi sinyal sütununu seçer —
  // burada ikinci bir seçim kuralı yazılmaz.
  const cols = resolveLegacyFieldColumns(shown);
  const gridPoints = stepGridPoints({
    rows: list,
    stepIndex: findStepColumn(list),
    signalOf: cols ? (row) => legacyRowMagnitude(row, cols) : null,
  });
  if (gridPoints.ok !== true || gridPoints.points.length === 0) {
    return emptyPlan(gridPoints.note || "adım ızgarası kurulamadı");
  }
  // Çerçeve VERİLMEZ: ızgara kendi yerleşimini kurar (üretim sondası da böyle
  // ölçtü — 30 × 30 m, origin `buildDataGrid`ten).
  const grid = buildDataGrid({ points: gridPoints.points });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    sensitivity,
  });
  // Origin SABİT (0, 0): plan sahne uzayında tespitlerle aynı yerde durur.
  const origin = { x: 0, y: 0 };
  const outline = planOutlineOf({
    grid,
    detections: analysis.detections || [],
    bodies: analysis.bodies || [],
    assembly: analysis.assembly || null,
    origin,
  });
  return {
    ok: true,
    note: gridPoints.note || "",
    frame: grid.frame,
    gridRes: grid.gridRes,
    origin,
    points: gridPoints.points,
    grid,
    detections: analysis.detections || [],
    bodies: analysis.bodies || [],
    assembly: analysis.assembly || null,
    outline,
    text: buildingOutlineText(outline),
  };
}

/**
 * Panel satırı: ikinci planın ne olduğunu ve çizilip çizilmediğini yazar.
 * Sözcük TEK kaynak (`STEP_GRID_PLAN_LABEL`); panel kendi cümlesini kurmaz.
 */
export function stepGridPlanNote(plan = null) {
  if (!plan) return "";
  if (plan.ok !== true) return `${STEP_GRID_PLAN_LABEL} çizilemedi — ${plan.note || "sebep yok"}`;
  const text = String(plan.text || "").trim();
  return `${STEP_GRID_PLAN_LABEL} (3B'de turuncu): ${text || "ayak izi yok"}`;
}
