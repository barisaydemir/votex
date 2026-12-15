/**
 * liveBuildingReplayProbe.mjs — METRAJ (konum) YOLU tur tur replay.
 *
 * Operatörün kaydı (`cihaz-ble-20261212-194957-665.bin`, 3 055 satır) sabit
 * operatör çerçevesiyle (11 × 6,3 m = canlı metraj yolu) büyüyen turlar hâlinde
 * üretim zincirinden geçirilir:
 *   satırlar → `stepGridPoints` (|B|, sütun dondurma) → `planLiveGrid` →
 *   `buildDataGrid` → `analyzeLiveCells` + defter.
 *
 * Ölçülenler:
 *  - tur başına tespit / taze / bayat
 *  - taze tespitin bir sonraki turda KAYBOLMA oranı (kimlik: kutu merkezi)
 *  - biçim dağılımı (bina / metal / belirsiz / tünel …)
 *  - derinlik: 2 m'nin altında çizilen yatay gövde sayısı (yüzeye yapışma)
 *  - gövde kotası: dikey gövde 0, yatay gövde −derinlik
 */

import fs from "node:fs";
import path from "node:path";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows, legacyRowMagnitude, resolveLegacyFieldColumns } from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { savedRoles } from "./buildingTunnelGateProbe.mjs";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { STEP_GRID_FREEZE, findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { chunkSizes } from "./liveAnalysisChurnProbe.mjs";

export const OPERATOR_FRAME_11x63 = { widthM: 11, lengthM: 6.3 };

const APPDATA = process.env.APPDATA || path.join(process.env.HOME || "", "AppData", "Roaming");
export const OPERATOR_RECORD = path.join(
  APPDATA, "Votex", "recordings", "cihaz-ble-20261212-194957-665.bin",
);

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

function detectionBox(det) {
  const box = det?.box;
  if (!box) return null;
  const cx = Number(box.x0) + (Number(box.x1) - Number(box.x0)) / 2;
  const cz = Number(box.z0) + (Number(box.z1) - Number(box.z0)) / 2;
  if (!Number.isFinite(cx) || !Number.isFinite(cz)) return null;
  return { cx, cz, widthM: Math.abs(Number(box.x1) - Number(box.x0)), lengthM: Math.abs(Number(box.z1) - Number(box.z0)) };
}

function keyOf(det) {
  return `${Math.round(Number(det?.x) * 10)},${Math.round(Number(det?.z) * 10)}`;
}

export function replayBuildingPath(file = OPERATOR_RECORD, {
  turns = 40,
  frame = OPERATOR_FRAME_11x63,
  sensitivity = 50,
  maxRows = null,
  retractPasses = null,
  motionMatch = null,
  motionGate = null,
  // Kimlik sürekliliği yarıçapı (hücre). `0` = eski davranış (A/B ölçümü).
  matchRadiusCells = null,
} = {}) {
  if (!fs.existsSync(file)) return { file: path.basename(file), error: "kayıt yok", turns: [] };
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  // ALAN ROLLERİ canlı yoldan (`settings.deviceFieldRoles`): |B| = #10.
  const roles = savedRoles();
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const columns = mapped?.ok ? mapped.columns : collected.columns;
  const cols = resolveLegacyFieldColumns(columns);
  // `maxRows`: kaydın EKRANDA GÖRÜLDÜĞÜ andaki satır sayısı (dosya canlı büyüdü).
  const rows = maxRows ? collected.rows.slice(0, Math.max(1, Math.floor(maxRows))) : collected.rows;
  if (!rows.length) return { file: path.basename(file), error: "satır yok", turns: [] };

  // EŞİT BÜYÜYEN TURLAR (aritmetik): kimlik ölçüsü tur sınırlarına bağlı
  // olmasın diye sabit adım.
  const count = Math.max(1, Math.floor(Number(turns) || 1));
  const sizes = Array.from({ length: count }, (_, i) => Math.round(((i + 1) * rows.length) / count));
  const ledger = createDetectionLedger();
  let frozenShape = null;
  let planState = null;
  let previousFresh = [];
  let vanished = 0;
  let freshTotal = 0;
  // SATIR KAYBI: bir turda listede olan tespit bir sonraki turda YOKSA (taze
  // ya da bayat) o satır kaybolmuş sayılır. Hedef: 0'a yakın.
  let droppedRows = 0;
  let newRows = 0;
  let idSlots = 0;
  let previousTotal = 0;
  let previousIdKeys = new Set();
  let previousById = new Map();
  let rematchMiss = 0;
  let rebirths = 0;
  let outOfCoverage = 0;
  const shapes = {};
  const types = {};
  const depths = [];
  let nearSurface = 0;
  const turnRows = [];

  for (const [index, end] of sizes.entries()) {
    const slice = rows.slice(0, end);
    const grid = stepGridPoints({
      rows: slice,
      stepIndex: findStepColumn(slice),
      signalOf: (row) => legacyRowMagnitude(row, cols),
      frame,
      frozen: frozenShape,
      freeze: STEP_GRID_FREEZE,
    });
    if (!grid.ok) continue;
    if (!frozenShape) frozenShape = { colCount: grid.colCount, rowCount: grid.rowCount };
    const window = liveFrameFromBounds(dataPointBounds(grid.points));
    const plan = planLiveGrid({ frame: window.frame || frame, points: grid.points, previous: planState });
    const built = buildDataGrid({
      points: grid.points,
      frame: plan?.frame ?? frame,
      gridRes: plan?.gridRes ?? 0,
      origin: plan?.origin ?? null,
    });
    planState = plan;
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
      ledger,
      ...(retractPasses ? { ledgerRetractPasses: Number(retractPasses) } : {}),
      ...(matchRadiusCells !== null ? { ledgerMatchRadiusCells: Number(matchRadiusCells) } : {}),
      ...(motionMatch !== null ? { ledgerMotionMatch: motionMatch === true } : {}),
      ...(motionGate !== null ? { ledgerMotionGate: Number(motionGate) } : {}),
    });
    const dets = Array.isArray(analysis?.detections) ? analysis.detections : [];
    const fresh = dets.filter((det) => det?.ledger?.stale !== true);
    // YENİDEN DOĞMA: bu turda TAZE ölçülen bir kutu, listede duran BAYAT bir
    // satırla aynı yeri kaplıyorsa aynı cisim İKİ satır olmuş demektir (eski
    // kimlik + yeni kimlik). Operatörün "yeni kutu olarak yeniden doğuyor"
    // şikâyeti tam olarak budur.
    const staleDets = dets.filter((det) => det?.ledger?.stale === true);
    for (const det of fresh) {
      const b = detectionBox(det);
      if (!b) continue;
      const dup = staleDets.some((old) => {
        const p = detectionBox(old);
        if (!p) return false;
        const ox = Math.min(b.cx + b.widthM / 2, p.cx + p.widthM / 2) - Math.max(b.cx - b.widthM / 2, p.cx - p.widthM / 2);
        const oz = Math.min(b.cz + b.lengthM / 2, p.cz + p.lengthM / 2) - Math.max(b.cz - b.lengthM / 2, p.cz - p.lengthM / 2);
        return ox > 0 && oz > 0;
      });
      if (dup) rebirths += 1;
    }
    freshTotal += fresh.length;
    const freshKeys = new Set(fresh.map(keyOf));
    for (const det of previousFresh) {
      if (!freshKeys.has(keyOf(det))) vanished += 1;
    }
    previousFresh = fresh;
    // KİMLİK ÖLÇÜSÜ (kimlik = `ledger.id`): yeni satır = kimlik değişimi,
    // kayıp satır = önceki turda olup bu turda olmayan kimlik.
    // KİMLİK ÖLÇÜSÜ: kimlik = `ledger.id` (koordinat anahtarı DEĞİL; koordinat
    // ızgara çözünürlüğüyle turdan tura kayar ve yanlış churn üretir).
    const idOf = (det) => String(det?.ledger?.id ?? "");
    const allKeys = new Set(dets.map(idOf).filter(Boolean));
    if (previousTotal > 0) {
      for (const key of previousIdKeys) {
        if (!allKeys.has(key)) {
          droppedRows += 1;
          const prevDet = previousById.get(key);
          // SINIFLANDIRMA: kalan kayıp neden?
          const near = dets.find((det) => {
            const b = detectionBox(det);
            const p = detectionBox(prevDet);
            if (!b || !p) return false;
            const d = Math.max(Math.abs(b.cx - p.cx), Math.abs(b.cz - p.cz));
            return d <= Math.max(b.widthM, b.lengthM, 1);
          });
          if (near) rematchMiss += 1;
          else outOfCoverage += 1;
        }
      }
      for (const key of allKeys) if (!previousIdKeys.has(key)) newRows += 1;
    }
    previousIdKeys = allKeys;
    previousById = new Map(dets.map((det) => [idOf(det), det]));
    previousTotal = dets.length;
    idSlots += dets.length;
    const turnShapes = {};
    for (const det of dets) {
      const shape = det.shape || "?";
      const type = det.type || "?";
      shapes[shape] = (shapes[shape] || 0) + 1;
      types[type] = (types[type] || 0) + 1;
      turnShapes[shape] = (turnShapes[shape] || 0) + 1;
      const depth = num(det.depth);
      if (depth !== null) depths.push(depth);
      const vertical = det.type === "shaft" || det.shape === "column";
      // YENİ KOTA KURALI: yatay gövdenin ÜSTÜ ölçülen derinlikte durur; gövde
      // yüzeyin üstüne taşmaz. "Yüzeye yapışık" = gövde üstü 1 m'den sığ.
      if (!vertical && depth !== null && depth < 1) nearSurface += 1;
    }
    turnRows.push({
      turn: index + 1,
      rows: end,
      detections: dets.length,
      fresh: fresh.length,
      stale: dets.length - fresh.length,
      shapes: turnShapes,
      added: Number(analysis?.ledger?.added) || 0,
      retracted: Number(analysis?.ledger?.retracted) || 0,
    });
  }

  const sorted = depths.slice().sort((a, b) => a - b);
  return {
    file: path.basename(file),
    frame: `${frame.widthM}×${frame.lengthM}`,
    turns: turnRows,
    freshTotal,
    vanished,
    vanishRate: freshTotal ? Number((vanished / freshTotal).toFixed(3)) : null,
    droppedRows,
    newRows,
    lostRematchMiss: rematchMiss,
    rebirths,
    lostOutOfCoverage: outOfCoverage,
    // TURDAN TURA KİMLİK DEĞİŞİMİ: yeni kimlik / tüm satır-yuvası.
    identityChangeRate: idSlots ? Number((newRows / idSlots).toFixed(3)) : null,
    maxDetectionsSoFar: turnRows.reduce((max, row) => Math.max(max, row.detections), 0),
    shapeCounts: shapes,
    typeCounts: types,
    medianDepthM: sorted.length ? Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)) : null,
    nearSurfaceHorizontal: nearSurface,
    maxDetections: turnRows.reduce((max, row) => Math.max(max, row.detections), 0),
    lastTurn: turnRows[turnRows.length - 1] || null,
  };
}
