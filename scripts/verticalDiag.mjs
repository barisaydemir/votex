/**
 * verticalDiag.mjs — DİKEY GÖVDE TEŞHİSİ (gerçek kayıtlar).
 *
 * Soru: üretim zinciri gerçek kayıtlarda neden HİÇ dikey gövde üretmiyor?
 * Üç aday sebep ölçülür:
 *   1. KUYU kapısı: düşük kümelerin ağız halkası kaç yan kapalı (4/4 mü, 3/4 mü)?
 *   2. METAL: kompakt metal tespitleri (dikey donatı/boru adayı) var mı,
 *      derinlikleri ölçülü mü?
 *   3. Sahne: kuyu dışında dikey gövde çizen bir yol var mı (yok — teşhis).
 *
 * Zincir ÜRETİMİN kendisidir; sonda kural yazmaz, yalnız sayar.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { SHAPE_BANDS } from "../ui/hybrid/objectShape.js";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

function filesOf(limit = 40) {
  const dir = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.toLowerCase().endsWith(".bin")) continue;
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (stat.size > 0) files.push({ file: path.join(dir, name), mtimeMs: stat.mtimeMs });
    } catch {
      // atla
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files.slice(0, Math.max(1, Number(limit) || 40)).map((entry) => entry.file);
}

/** Deterministik karıştırma: aynı değerler, farklı yer (kontrol). */
function shuffleCells(cells = []) {
  const list = Array.isArray(cells) ? [...cells] : [];
  const values = list.map((cell) => Number(cell?.magnetic ?? cell?.nT) || 0);
  let seed = 20261212;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const tmp = values[i];
    values[i] = values[j];
    values[j] = tmp;
  }
  return list.map((cell, index) => ({ ...cell, magnetic: values[index], nT: values[index] }));
}

export function diagnose(limit = 40) {
  const files = filesOf(limit);
  const out = {
    records: 0,
    detections: 0,
    metal: 0,
    metalCompact: 0,
    metalCompactDeep: 0,
    metalDepths: [],
    metalSides: { 1: 0, 2: 0, 3: 0, 4: 0 },
    lowCompact: 0,
    lowSides: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 },
    lowRingCoverage: [],
    shafts: 0,
    columns: 0,
    verticalRows: 0,
    // KARIŞTIRILMIŞ KONTROL: aynı hücre değerleri başka yere dağıtılır.
    controlDetections: 0,
    controlColumns: 0,
    // KADEME KIRILIMI: dikey metal adaylarının kademesi (gerçek ↔ kontrol).
    columnTiers: {},
    controlColumnTiers: {},
    recordsWithColumns: 0,
    controlRecordsWithColumns: 0,
    columnZ: [],
    controlColumnZ: [],
    columnClasses: {},
    controlColumnClasses: {},
    errors: [],
  };
  const band = SHAPE_BANDS.shaft;
  for (const file of files) {
    try {
      const roles = savedRoles ? savedRoles() : null;
      const { source, points } = pointsOf(file, roles);
      if (!points.length) continue;
      const framePlan = source === "points" ? planRecording({ points }) : null;
      const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
      const analysis = analyzeLiveCells({
        cells: grid.cells,
        frame: grid.frame,
        gridRes: grid.gridRes,
        sensitivity: 0.5,
      });
      if (!analysis) continue;
      out.records += 1;
      const control = analyzeLiveCells({
        cells: shuffleCells(grid.cells),
        frame: grid.frame,
        gridRes: grid.gridRes,
        sensitivity: 0.5,
      });
      const controlDets = control?.detections || [];
      out.controlDetections += controlDets.length;
      const controlCols = controlDets.filter((det) => det.shape === "column" || det.type === "shaft");
      out.controlColumns += controlCols.length;
      if (controlCols.length) out.controlRecordsWithColumns += 1;
      for (const det of controlCols) {
        const tier = String(det.tier || "yok");
        out.controlColumnTiers[tier] = (out.controlColumnTiers[tier] || 0) + 1;
        out.controlColumnZ.push(Number(det.zScore));
        const klass = String(det.metalClass || "yok");
        out.controlColumnClasses[klass] = (out.controlColumnClasses[klass] || 0) + 1;
      }
      const dets = analysis.detections || [];
      out.detections += dets.length;
      if ((dets || []).some((det) => det.shape === "column" || det.type === "shaft")) {
        out.recordsWithColumns += 1;
      }
      for (const det of dets) {
        const w = Number(det.widthM);
        const l = Number(det.lengthM);
        const type = String(det.type || "");
        if (type === "metal") {
          out.metal += 1;
          const short = Math.min(w, l);
          const long = Math.max(w, l);
          const compact = short >= band.sizeMin && long <= band.sizeMax && long / short <= band.maxAspect;
          if (compact) {
            out.metalCompact += 1;
            out.metalSides[(Number(det.metal?.sides) || 1) > 4 ? 4 : (Number(det.metal?.sides) || 1)] += 1;
            if (det.depthKnown === true && Number(det.depth) > 0) {
              out.metalCompactDeep += 1;
              out.metalDepths.push(Number(det.depth));
            }
          }
        }
        if (type === "column" || det.shape === "column") {
          out.columns += 1;
          const tier = String(det.tier || "yok");
          out.columnTiers[tier] = (out.columnTiers[tier] || 0) + 1;
          out.columnZ.push(Number(det.zScore));
          const klass = String(det.metalClass || "yok");
          out.columnClasses[klass] = (out.columnClasses[klass] || 0) + 1;
        }
        if (det.vertical === true) out.verticalRows += 1;
        if (type === "shaft") out.shafts += 1;
        if (Number(det.sign) < 0 && det.shaft) {
          const short = Math.min(w, l);
          const long = Math.max(w, l);
          if (short >= band.sizeMin && long <= band.sizeMax && long / short <= band.maxAspect) {
            out.lowCompact += 1;
            if (det.shaft.band === true) {
              const sides = Number(det.shaft.sides) || 0;
              out.lowSides[Math.max(0, Math.min(4, sides))] += 1;
              if (Number.isFinite(Number(det.shaft.coverage))) out.lowRingCoverage.push(Number(det.shaft.coverage));
            }
          }
        }
      }
    } catch (error) {
      out.errors.push(`${path.basename(file)}: ${error?.message || error}`);
    }
  }
  const med = (list) => {
    const sorted = list.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  out.metalDepthMedian = med(out.metalDepths);
  out.columnZMedian = med(out.columnZ);
  out.controlColumnZMedian = med(out.controlColumnZ);
  out.lowCoverageMedian = med(out.lowRingCoverage);
  return out;
}
