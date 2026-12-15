/**
 * verticalBlockControlProbe.mjs — DİKEY METAL KAPISININ GÜÇLÜ KONTROLÜ.
 *
 * Sorun: 0.4.869 kapısı ("aynı derinlikte kompakt metal komşu") TAM karıştırma
 * kontrolünde 0 dikey gövde veriyordu. Tam karıştırma değerlerin yerini
 * büsbütün bozar; komşuluk kapısını bu yüzden ZAYIF sınıyor olabilir.
 *
 * Bu sonda daha güçlü bir boş hipotez kurar: değerler YALNIZ k×k hücrelik
 * blok içinde karıştırılır (k = 2, 3, 4, 5). Böylece yerel doku ve yakınlık
 * korunur, yalnız hücre eşleşmesi bozulur.
 *
 * Aynı 40 gerçek kayıt, aynı üretim zinciri (`analyzeLiveCells`). Ölçülen:
 *   · tespit · kompakt metal adayı · kapı sonrası dikey gövde
 *   · ≥1 dikey gövde olan kayıt · kontrol/gerçek oranı
 *   · ALTERNATİF KAPILAR (G1–G5) aynı aday kümesi üzerinde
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
const band = SHAPE_BANDS.column;

export function filesOf(limit = 40) {
  const dir = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
  // SABİT KAYIT KÜMESİ: uygulama kayıt yazarken "en yeni 40" her dakika
  // değişiyor (ölçüldü: aynı sonda iki koşumda 64 ↔ 49 aday). Liste verilirse
  // ölçüm o kayıtlarla koşar; tablolar böylece karşılaştırılabilir kalır.
  const pinned = process.env.VOTEX_VERTICAL_RECORD_SET;
  if (pinned && fs.existsSync(pinned)) {
    try {
      const names = JSON.parse(fs.readFileSync(pinned, "utf8"));
      if (Array.isArray(names) && names.length) {
        return names.map((entry) => (path.isAbsolute(entry) ? entry : path.join(dir, entry)));
      }
    } catch {
      // bozuk liste → yeni listeye düşer
    }
  }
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

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

export function isCompactMetal(det) {
  if (String(det?.type) !== "metal") return false;
  const w = num(det.widthM);
  const l = num(det.lengthM);
  if (!(w > 0) || !(l > 0)) return false;
  const short = Math.min(w, l);
  const long = Math.max(w, l);
  return short >= band.sizeMin && long <= band.sizeMax && long / short <= band.maxAspect;
}

/**
 * BLOK İÇİ KARIŞTIRMA: her k×k hücre bloğunun değerleri kendi içinde
 * deterministik olarak yeniden dağıtılır. Blok sınırı `gx/gy`den gelir
 * (kayıt sırası değil), böylece komsuluk korunur.
 */
export function blockShuffle(cells = [], k = 3, seed = 20261212) {
  const list = Array.isArray(cells) ? cells : [];
  const listIndex = new Map(list.map((cell, index) => [cell, index]));
  const groups = new Map();
  for (const cell of list) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) return list;
    const key = `${Math.floor(gx / k)},${Math.floor(gy / k)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(cell);
  }
  const out = list.slice();
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  for (const group of groups.values()) {
    const values = group.map((cell) => Number(cell?.magnetic ?? cell?.nT) || 0);
    for (let i = values.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      const tmp = values[i];
      values[i] = values[j];
      values[j] = tmp;
    }
    group.forEach((cell, index) => {
      const at = listIndex.get(cell);
      if (at !== undefined) out[at] = { ...cell, magnetic: values[index], nT: values[index] };
    });
  }
  return out;
}

export function globalShuffle(cells = [], seed = 20261212) {
  const list = Array.isArray(cells) ? cells : [];
  const values = list.map((cell) => Number(cell?.magnetic ?? cell?.nT) || 0);
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const tmp = values[i];
    values[i] = values[j];
    values[j] = tmp;
  }
  return list.map((cell, index) => ({ ...cell, magnetic: values[index], nT: values[index] }));
}

// ── ALTERNATİF KAPILAR ───────────────────────────────────────────────────────
// Komşu tanımı üretimdeki kapıyla aynı (5 m). Fark, komşudan istenen EK kanıt.
const RADIUS_M = 5;
const DEPTH_TOL_M = 0.5;
const Z_TOL = 0.5;
const SIZE_TOL = 0.25;

function peersOf(det, list) {
  const depth = num(det.depth);
  if (det.depthKnown !== true || depth === null) return [];
  const x = num(det.x);
  const z = num(det.z);
  if (x === null || z === null) return [];
  return list.filter((other) => {
    if (other === det || String(other.type) !== "metal" || other.depthKnown !== true) return false;
    const od = num(other.depth);
    if (od === null || Math.abs(od - depth) > DEPTH_TOL_M) return false;
    const ox = num(other.x);
    const oz = num(other.z);
    if (ox === null || oz === null) return false;
    return Math.hypot(ox - x, oz - z) <= RADIUS_M;
  });
}

const GATES = [
  { name: "G1 aynı derinlik", need: (det, list) => peersOf(det, list).length >= 1 },
  {
    name: "G2 + benzer ayak izi",
    need: (det, list) => peersOf(det, list).some((other) => {
      const a = Math.max(num(det.widthM) || 0, num(det.lengthM) || 0);
      const b = Math.max(num(other.widthM) || 0, num(other.lengthM) || 0);
      if (!(a > 0) || !(b > 0)) return false;
      return Math.abs(a - b) <= SIZE_TOL * Math.max(a, b);
    }),
  },
  {
    name: "G3 + benzer güç",
    need: (det, list) => peersOf(det, list).some((other) => {
      const a = num(det.zScore);
      const b = num(other.zScore);
      return a !== null && b !== null && Math.abs(a - b) <= Z_TOL;
    }),
  },
  {
    name: "G4 + ızgara hizası",
    need: (det, list) => peersOf(det, list).some((other) => (
      Math.abs((num(other.x) || 0) - (num(det.x) || 0)) <= 1
      || Math.abs((num(other.z) || 0) - (num(det.z) || 0)) <= 1
    )),
  },
  { name: "G5 ≥2 komşu", need: (det, list) => peersOf(det, list).length >= 2 },
];

const VARIANT_KEYS = ["gerçek", "blok 2×2", "blok 3×3", "blok 4×4", "blok 5×5", "tam karıştırma"];
const VARIANT_BLOCK = { "blok 2×2": 2, "blok 3×3": 3, "blok 4×4": 4, "blok 5×5": 5, "tam karıştırma": "global" };

export function measure(limit = 40) {
  const buckets = {};
  const gateCounts = {};
  for (const key of VARIANT_KEYS) {
    buckets[key] = { records: 0, detections: 0, candidates: 0, columns: 0, recordsWithColumns: 0 };
    gateCounts[key] = { recordsWithColumns: 0, byGate: Object.fromEntries(GATES.map((gate) => [gate.name, 0])) };
  }
  for (const file of filesOf(limit)) {
    const roles = savedRoles ? savedRoles() : null;
    const { source, points } = pointsOf(file, roles);
    if (!points.length) continue;
    const plan = source === "points" ? planRecording({ points }) : null;
    const grid = buildDataGrid({ points, frame: plan?.frame ?? null, gridRes: plan?.gridRes });
    for (const [name, k] of Object.entries(VARIANT_BLOCK)) {
      const cells = k === "global" ? globalShuffle(grid.cells) : blockShuffle(grid.cells, k);
      const analysis = analyzeLiveCells({ cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity: 0.5 });
      const dets = analysis?.detections || [];
      const bucket = buckets[name];
      bucket.records += 1;
      bucket.detections += dets.length;
      const cands = dets.filter((det) => isCompactMetal(det) && det.depthKnown === true);
      bucket.candidates += cands.length;
      const cols = dets.filter((det) => det.shape === "column" || det.type === "shaft").length;
      bucket.columns += cols;
      if (cols) bucket.recordsWithColumns += 1;
      let anyGate = false;
      for (const gate of GATES) {
        const kept = cands.filter((det) => gate.need(det, dets)).length;
        gateCounts[name].byGate[gate.name] += kept;
        if (kept) anyGate = true;
      }
      if (anyGate) gateCounts[name].recordsWithColumns += 1;
    }
    // GERÇEK: aynı tur, karıştırmasız.
    const analysis = analyzeLiveCells({ cells: grid.cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity: 0.5 });
    const dets = analysis?.detections || [];
    const bucket = buckets["gerçek"];
    bucket.records += 1;
    bucket.detections += dets.length;
    const cands = dets.filter((det) => isCompactMetal(det) && det.depthKnown === true);
    bucket.candidates += cands.length;
    const cols = dets.filter((det) => det.shape === "column" || det.type === "shaft").length;
    bucket.columns += cols;
    if (cols) bucket.recordsWithColumns += 1;
    let anyGate = false;
    for (const gate of GATES) {
      const kept = cands.filter((det) => gate.need(det, dets)).length;
      gateCounts["gerçek"].byGate[gate.name] += kept;
      if (kept) anyGate = true;
    }
    if (anyGate) gateCounts["gerçek"].recordsWithColumns += 1;
  }
  const real = buckets["gerçek"].columns;
  const table = VARIANT_KEYS
    .filter((key) => key === "gerçek" || buckets[key].records)
    .map((variant) => ({
      variant,
      records: buckets[variant].records,
      detections: buckets[variant].detections,
      candidates: buckets[variant].candidates,
      columns: buckets[variant].columns,
      perRecord: buckets[variant].records ? Number((buckets[variant].columns / buckets[variant].records).toFixed(2)) : null,
      recordsWithColumns: buckets[variant].recordsWithColumns,
      controlToReal: real ? Number((buckets[variant].columns / real).toFixed(2)) : null,
    }));
  const gates = VARIANT_KEYS
    .filter((key) => key === "gerçek" || buckets[key].records)
    .map((variant) => ({ variant, ...gateCounts[variant].byGate }));
  return { records: buckets["gerçek"].records, table, gates };
}
