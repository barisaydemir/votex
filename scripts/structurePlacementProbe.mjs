/**
 * structurePlacementProbe.mjs — "yapılar tünel gibi ve yüzeye yakın çiziliyor"
 * şikâyetinin ÖLÇÜMÜ (40 sabit kayıt, üretim zinciri).
 *
 * Ölçülenler (tespit başına, tam kayıt analizi):
 *  - tür (`type`: metal · trace · tunnel · void · shaft …)
 *  - biçim (`shape`: metal · column · tunnel · unknown …)
 *  - çizim kotası: `y` (dikey gövde kuralı: shaft/column → 0) ve `depth`
 *  - "yüzeyde" sayılan: |kota| < 2 m iken derinlik > 3 m
 *  - "tünel gibi": shape === "tunnel" ya da type === "tunnel"
 *
 * Kayıt kümesi: `reports/canli-bina/dikey-govde-olcum-kayitlari.json`
 * (VOTEX_VERTICAL_RECORD_SET ile aynı sözleşme).
 */

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { filesOf } from "./verticalBlockControlProbe.mjs";

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export function placementOf(det) {
  const depth = num(det?.depth);
  const vertical = det?.type === "shaft" || det?.shape === "column";
  const bodyY = vertical ? 0 : num(det?.y);
  // Dikey gövde YÜZEYDEN BAŞLAR (tasarım): yanlış yerleşim sayılmaz.
  const nearSurface = !vertical && bodyY !== null && depth !== null && Math.abs(bodyY) < 2 && depth > 3;
  return {
    vertical,
    bodyY,
    depth,
    nearSurface,
    tunnelLike: det?.shape === "tunnel" || det?.type === "tunnel",
  };
}

export function measurePlacement(limit = 40) {
  const roles = savedRoles ? savedRoles() : null;
  const typeCounts = {};
  const shapeCounts = {};
  let detections = 0;
  let nearSurface = 0;
  let tunnelLike = 0;
  let vertical = 0;
  const surfaceExamples = [];
  const tunnelExamples = [];
  let records = 0;
  const depths = [];

  for (const file of filesOf(limit)) {
    const { source, points } = pointsOf(file, roles);
    if (!points.length) continue;
    const plan = source === "points" ? planRecording({ points }) : null;
    const grid = buildDataGrid({ points, frame: plan?.frame ?? null, gridRes: plan?.gridRes });
    const analysis = analyzeLiveCells({ cells: grid.cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity: 0.5 });
    const dets = Array.isArray(analysis?.detections) ? analysis.detections : [];
    records += 1;
    for (const det of dets) {
      detections += 1;
      const type = det?.type || "?";
      const shape = det?.shape || "?";
      typeCounts[type] = (typeCounts[type] || 0) + 1;
      shapeCounts[shape] = (shapeCounts[shape] || 0) + 1;
      const place = placementOf(det);
      if (place.depth !== null) depths.push(place.depth);
      if (place.vertical) vertical += 1;
      if (place.nearSurface) {
        nearSurface += 1;
        if (surfaceExamples.length < 5) surfaceExamples.push({ shape, type, depth: place.depth, y: place.bodyY });
      }
      if (place.tunnelLike) {
        tunnelLike += 1;
        if (tunnelExamples.length < 5) tunnelExamples.push({ type, shape, why: String(det?.shapeWhy || "").slice(0, 90) });
      }
    }
  }
  const medianDepth = depths.length
    ? Number(depths.slice().sort((a, b) => a - b)[Math.floor(depths.length / 2)].toFixed(2))
    : null;
  return {
    records,
    detections,
    typeCounts,
    shapeCounts,
    vertical,
    tunnelLike,
    nearSurface,
    nearSurfaceRate: detections ? Number((nearSurface / detections).toFixed(3)) : null,
    medianDepthM: medianDepth,
    surfaceExamples,
    tunnelExamples,
  };
}
