import fs from "node:fs";
import path from "node:path";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { buildingOutlineText, planBuildingOutline, structureFootprintRects } from "../ui/live/buildingCorners.js";
import { RECORD_DIR } from "../scripts/buildingPlanImage.mjs";
import { pointsOf, savedRoles } from "../scripts/buildingTunnelGateProbe.mjs";

const file = path.join(RECORD_DIR, "cihaz-ble-20261209-220630-350.bin");
const { source, points } = pointsOf(file, savedRoles());
const framePlan = source === "points" ? planRecording({ points }) : null;
const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
const origin = grid.stats?.origin ?? null;
const analysis = analyzeLiveCells({
  cells: grid.cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity: 50, origin,
});
const frame = grid.frame;
const gridRes = grid.gridRes;
const cellM = (frame.widthM + frame.lengthM) / 2 / gridRes;
const structure = structureFootprintRects({ bodies: analysis.bodies, assembly: analysis.assembly, frame, origin });
const outline = planBuildingOutline(analysis.detections, { cellM, rects: structure.rects, source: structure.source });

const fixture = {
  frame,
  gridRes,
  origin,
  cells: grid.cells.map((c) => ({ x: c.x, y: c.y, magnetic: c.magnetic ?? c.nT ?? null })),
  detections: analysis.detections.map((d) => ({
    type: d.type, shape: d.shape, x: d.x, z: d.z, y: d.y,
    widthM: d.widthM, lengthM: d.lengthM, depth: d.depth,
    scanX: d.scanX, scanY: d.scanY, merged: d.merged === true,
  })),
  bodies: (analysis.bodies || []).map((b) => ({
    shape: b.shape, merged: b.merged === true, members: b.members,
    x: b.x, z: b.z, widthM: b.widthM, lengthM: b.lengthM, depth: b.depth,
  })),
  assembly: {
    note: analysis.assembly?.note || "",
    counts: analysis.assembly?.counts || null,
    specs: (analysis.assembly?.specs || []).map((s) => ({
      componentKind: s.componentKind, closed: s.closed === true, footprint: s.footprint,
    })),
  },
  outlineText: buildingOutlineText(outline),
};
// Kanıt sayfasının okuduğu dosya (`render.html` aynı yolu ister).
const out = path.resolve("scripts/plan3dProof/fixture.json");
fs.writeFileSync(out, JSON.stringify(fixture));
console.log("yazıldı", out, "hücre", fixture.cells.length, "tespit", fixture.detections.length);
console.log(fixture.outlineText);
