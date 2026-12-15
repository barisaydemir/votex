/**
 * livePlanOutline.js — IZGARA + TESPİT → CAD AYAK İZİ PLANI (tek bileşim).
 *
 * Neden ayrı modül: aynı bileşim üç yerde gerekiyor (üretim çizimi
 * `scripts/buildingPlanImage.mjs`, 3B sahne `liveScene.showBuildingOutline`,
 * adım ızgarası yolu `liveStepGridPlan`). Kural YOK, yalnız sıra: konumu
 * `withScanPosition` yazar, ayak izi kutularını `structureFootprintRects`
 * kurar, duvar/köşe `planBuildingOutline`tan gelir. İkinci bir plan kuralı
 * yazma; buradaki üç çağrı tek kaynaktır.
 */

import { planBuildingOutline, structureFootprintRects } from "./buildingCorners.js";
import { withScanPosition } from "./liveAnalysis.js";

/**
 * Izgaradan CAD planı üret.
 *
 * `origin`, ızgaranın VERİYİ YERLEŞTİRDİĞİ tabandır (`buildDataGrid` →
 * `stats.origin` ya da çağıranın verdiği sabit). Tespitler o tabana göre sahaya
 * yazılır; 3B çizim AYNI origin ile geri çevirir (`outlineSceneSpots`), yoksa
 * plan sahnede kayar.
 *
 * @param {{grid?:object|null, detections?:Array, bodies?:Array,
 *   assembly?:object|null, origin?:{x:number,y:number}|null}} [input]
 * @returns {object} `buildingCorners.planBuildingOutline` çıktısı
 */
export function planOutlineOf({
  grid = null,
  detections = [],
  bodies = [],
  assembly = null,
  origin = { x: 0, y: 0 },
} = {}) {
  const frame = grid?.frame || {};
  const widthM = Number(frame.widthM) || 0;
  const lengthM = Number(frame.lengthM) || 0;
  const res = Number(grid?.gridRes) || 0;
  // Hücre adımı 2B haritanın KENDİ formülünden (`planMapModel`) — ikinci yok.
  const cellM = widthM > 0 && lengthM > 0 && res > 0 ? (widthM + lengthM) / 2 / res : null;
  const placed = withScanPosition(detections, { frame, origin });
  const structure = structureFootprintRects({ bodies, assembly, frame, origin });
  return planBuildingOutline(placed, {
    cellM,
    rects: structure.rects,
    source: structure.source,
  });
}
