/**
 * verticalDiscriminate.mjs — DİKEY GÖVDE İÇİN AYRIŞTIRICI SİNYAL ARAYIŞI.
 *
 * Soru: gerçek kayıtlarda kompakt metal tespitleri (dikey metal adayları),
 * karıştırılmış kontrolden hangi ÖLÇÜLEN sinyalle ayrılır?
 *
 * Yöntem: aynı 40 kayıt, aynı üretim zinciri. Her kompakt metal adayının
 * ölçülen alanları toplanır (z-skor, genlik, ayak izi, derinlik, güven, katılık,
 * metal yayılımı, hale hücresi, kademe). Gerçek ↔ kontrol dağılımları
 * karşılaştırılır: medyan + AUC (Mann-Whitney; 0,5 = ayırt etmiyor).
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

export function filesOf(limit = 40) {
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

const band = SHAPE_BANDS.column;
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

/** Kompakt metal adayı mı (derinlik şartı YOK: sinyal ayrımı için). */
function isCompactMetal(det) {
  if (String(det?.type) !== "metal") return false;
  const w = num(det.widthM);
  const l = num(det.lengthM);
  if (!(w > 0) || !(l > 0)) return false;
  const short = Math.min(w, l);
  const long = Math.max(w, l);
  return short >= band.sizeMin && long <= band.sizeMax && long / short <= band.maxAspect;
}

function featuresOf(det) {
  return {
    z: num(det.zScore),
    magnetic: num(det.magnetic),
    depth: det.depthKnown === true ? num(det.depth) : null,
    area: num(det.area),
    solidity: num(det.solidity),
    confidence: num(det.confidence),
    widthM: num(det.widthM),
    lengthM: num(det.lengthM),
    aspect: num(det.widthM) && num(det.lengthM)
      ? Math.max(det.widthM, det.lengthM) / Math.min(det.widthM, det.lengthM)
      : null,
    // Derinlik / ayak izi oranı (m başına) — "dikey uzama" adayı.
    depthPerM: det.depthKnown === true && num(det.depth) !== null && num(det.widthM) > 0
      ? num(det.depth) / Math.min(det.widthM, det.lengthM)
      : null,
    halo: num(det.metalSpread),
  };
}

function auc(real, control) {
  const a = real.filter(Number.isFinite);
  const b = control.filter(Number.isFinite);
  if (!a.length || !b.length) return null;
  let wins = 0;
  let ties = 0;
  for (const x of a) {
    for (const y of b) {
      if (x > y) wins += 1;
      else if (x === y) ties += 1;
    }
  }
  return (wins + ties / 2) / (a.length * b.length);
}

const med = (list) => {
  const sorted = list.filter(Number.isFinite).sort((x, y) => x - y);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export function measure(limit = 40) {
  const real = [];
  const control = [];
  const radiusSweep = [];
  let records = 0;
  for (const file of filesOf(limit)) {
    const roles = savedRoles ? savedRoles() : null;
    const { source, points } = pointsOf(file, roles);
    if (!points.length) continue;
    const plan = source === "points" ? planRecording({ points }) : null;
    const grid = buildDataGrid({ points, frame: plan?.frame ?? null, gridRes: plan?.gridRes });
    const run = (cells) => analyzeLiveCells({ cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity: 0.5 });
    const a = run(grid.cells);
    if (!a) continue;
    records += 1;
    const realDets = (a.detections || []).filter(isCompactMetal);
    const controlDets = ((run(shuffleCells(grid.cells))?.detections) || []).filter(isCompactMetal);
    // DİZİ/IZGARA KOMŞULUĞU: aynı derinlikte yakın başka kompakt metal var mı?
    // Betonarme binada donatı sıraları düzenlidir; rastgele değerlerde komşu
    // aynı derinliğe düşmez. Ölçüler: 5 m içinde + derinlik farkı ≤ 0,5 m.
    const NEIGHBOUR_M = 5;
    const DEPTH_TOL_M = 0.5;
    const neighbours = (det, list) => list.filter((other) => {
      if (other === det) return false;
      const dx = Number(other.x) - Number(det.x);
      const dz = Number(other.z) - Number(det.z);
      if (!Number.isFinite(dx) || !Number.isFinite(dz)) return false;
      if (Math.hypot(dx, dz) > NEIGHBOUR_M) return false;
      if (det.depthKnown !== true || other.depthKnown !== true) return true;
      return Math.abs(Number(other.depth) - Number(det.depth)) <= DEPTH_TOL_M;
    }).length;
    // YARIÇAP SÜPÜRMESİ: komşu yarıçapı ölçümle seçilir (2–5 m).
    const radiusGates = [2, 3, 4, 5].map((radiusM) => {
      const near = (det, list) => list.filter((other) => {
        if (other === det) return false;
        if (det.depthKnown !== true || other.depthKnown !== true) return false;
        if (Math.abs(Number(other.depth) - Number(det.depth)) > 0.5) return false;
        return Math.hypot(Number(other.x) - Number(det.x), Number(other.z) - Number(det.z)) <= radiusM;
      }).length;
      const realKeep = realDets.filter((det) => near(det, realDets) >= 1).length;
      const controlKeep = controlDets.filter((det) => near(det, controlDets) >= 1).length;
      return { radiusM, real: realKeep, control: controlKeep, gridRes: grid.gridRes };
    });
    radiusSweep.push({ file: path.basename(file), ...radiusGates[0], sweep: radiusGates });
    for (const det of realDets) real.push({ ...featuresOf(det), neighbour: neighbours(det, realDets) });
    for (const det of controlDets) control.push({ ...featuresOf(det), neighbour: neighbours(det, controlDets) });
  }
  const keys = ["z", "magnetic", "depth", "area", "solidity", "confidence", "widthM", "lengthM", "aspect", "depthPerM", "halo", "neighbour"];
  // ADAY KAPILAR: her biri ölçülen bir alan; gerçekte kaç aday geçiyor,
  // kontrolde kaç aday geçiyor? Seçim orana göre yapılır (uydurma yok).
  const gates = [
    { name: "halo≥6", need: (row) => (row.halo ?? 0) >= 6 },
    { name: "halo≥7", need: (row) => (row.halo ?? 0) >= 7 },
    { name: "komşu≥1", need: (row) => (row.neighbour ?? 0) >= 1 },
    { name: "komşu≥2", need: (row) => (row.neighbour ?? 0) >= 2 },
    { name: "komşu≥1 + halo≥6", need: (row) => (row.neighbour ?? 0) >= 1 && (row.halo ?? 0) >= 6 },
    { name: "komşu≥1 + halo≥5", need: (row) => (row.neighbour ?? 0) >= 1 && (row.halo ?? 0) >= 5 },
  ].map((gate) => {
    const realKeep = real.filter(gate.need).length;
    const controlKeep = control.filter(gate.need).length;
    return {
      gate: gate.name,
      real: realKeep,
      control: controlKeep,
      realPct: real.length ? Number(((realKeep / real.length) * 100).toFixed(1)) : null,
      controlPct: control.length ? Number(((controlKeep / control.length) * 100).toFixed(1)) : null,
    };
  });
  const sweepTotal = [2, 3, 4, 5].map((radiusM) => ({
    radiusM,
    real: radiusSweep.reduce((sum, row) => sum + (row.sweep.find((entry) => entry.radiusM === radiusM)?.real || 0), 0),
    control: radiusSweep.reduce((sum, row) => sum + (row.sweep.find((entry) => entry.radiusM === radiusM)?.control || 0), 0),
    recordsWithReal: radiusSweep.filter((row) => (row.sweep.find((entry) => entry.radiusM === radiusM)?.real || 0) > 0).length,
    recordsWithControl: radiusSweep.filter((row) => (row.sweep.find((entry) => entry.radiusM === radiusM)?.control || 0) > 0).length,
  }));
  return {
    sweepTotal,
    gates,
    records,
    real: real.length,
    control: control.length,
    table: keys.map((key) => {
      const rv = real.map((row) => row[key]);
      const cv = control.map((row) => row[key]);
      return { key, realMedian: med(rv), controlMedian: med(cv), auc: auc(rv, cv), realN: rv.filter(Number.isFinite).length, controlN: cv.filter(Number.isFinite).length };
    }),
  };
}
