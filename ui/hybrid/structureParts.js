/**
 * structureParts.js — ÖLÇÜLEN PARÇALAR ("lego tuğlaları").
 *
 * Neden: küme → sabit yükseklikli prizma, yapıyı ÇİZMİYOR; sınıf etiketi
 * veriyor. Montaj için önce ölçülen PARÇA gerekir. Bu modül ızgaradan ve
 * tespitlerden yalnız ÖLÇÜLEN parçaları üretir:
 *
 *   wall    — yüksek manyetik şeridin kesintisiz koşusu (duvar adayı).
 *             Eksen, konum ve boy ızgaradan okunur; kalınlık = yığılan HAT
 *             SAYISI (`thicknessCells`); metre kalınlık yazılmaz.
 *   surface — hiçbir koşuya girmeyen tek/az hücre: yalnız yüzey.
 *   voidCore— düşük alan kümesi (tespit): boşluk çekirdeği (hacim değil).
 *
 * Değişmezler (AGENTS: kanıt kadar iddia):
 *  - Ölçülmeyen eksen `null` kalır; uydurma kalınlık/yükseklik yazılmaz.
 *  - Duvar, manyetik yüksek şerittir; YAPISAL duvar kanıtı değildir. Bu yüzden
 *    parça tek başına "duvar" iddiası değildir — kapanma `structureAssembly`te
 *    ölçülür.
 *  - Eşik (`seedZ`) analizden gelir; burada ikinci bir eşik yazılmaz.
 *  - Komşu hatlardaki koşular TEK panelde birleşir (`wallStacks`); kural tek
 *    yerde, kalınlık yığılan hat SAYISIDIR. Kapsanan hücre kümesi değişmez.
 */

import { zScoreOf } from "./structureTiers.js";
import { cellStepMOf, mergeStackedParts } from "./wallStacks.js";

/** Bir koşunun duvar adayı sayılması için en az hücre (tek hücre = yüzey). */
export const WALL_RUN_MIN_CELLS = 2;

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/** Izgara çözünürlüğü: hücrelerden (yoksa verilen). */
export function gridResOf(cells = [], fallback = 0) {
  let max = Math.floor(Number(fallback) || 0);
  for (const cell of Array.isArray(cells) ? cells : []) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    if (Number.isFinite(gx)) max = Math.max(max, gx + 1);
    if (Number.isFinite(gy)) max = Math.max(max, gy + 1);
  }
  return max;
}

/** Hücre merkezinin sahne metresi (tespitlerle AYNI uzay: çerçeve merkezli). */
function scenePoint(gx, gy, gridRes, frame) {
  const res = Math.max(1, Math.floor(Number(gridRes) || 1));
  const widthM = num(frame?.widthM) ?? 0;
  const lengthM = num(frame?.lengthM) ?? 0;
  return {
    x: ((gx + 0.5) / res - 0.5) * widthM,
    z: ((gy + 0.5) / res - 0.5) * lengthM,
  };
}

/** Derinlik hücresi: ızgaradan okunan derinlik (yoksa null). */
function depthLookup(depthGrid = []) {
  const map = new Map();
  for (const cell of Array.isArray(depthGrid) ? depthGrid : []) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const depth = num(cell?.depth);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || depth === null || depth <= 0) continue;
    map.set(`${gx},${gy}`, depth);
  }
  return map;
}

function runDepth(cells, depths) {
  const values = cells
    .map(([gx, gy]) => depths.get(`${gx},${gy}`))
    .filter((value) => value !== null && value !== undefined);
  return values.length ? median(values) : null;
}

/**
 * Yüksek şerit koşularını çıkar (yatay + düşey).
 *
 * @param {{cells?:Array, gridRes?:number, stats?:object, seedZ?:number,
 *   frame?:object|null, depthGrid?:Array|null, minCells?:number}} input
 * @returns {Array} duvar parçaları
 */
export function extractWallParts({
  cells = [],
  gridRes = 0,
  stats = null,
  seedZ = 1.75,
  frame = null,
  depthGrid = null,
  minCells = WALL_RUN_MIN_CELLS,
} = {}) {
  const list = Array.isArray(cells) ? cells : [];
  const res = gridResOf(list, gridRes);
  if (!list.length || !(res > 0) || !stats) return [];
  const gate = num(seedZ) ?? 1.75;
  const min = Math.max(1, Math.floor(Number(minCells) || WALL_RUN_MIN_CELLS));
  const values = new Map();
  for (const cell of list) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const magnetic = num(cell?.magnetic ?? cell?.nT);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || magnetic === null) continue;
    values.set(`${gx},${gy}`, { magnetic, z: zScoreOf(magnetic, stats) });
  }
  const depths = depthLookup(depthGrid || []);
  const parts = [];
  const push = (axis, at, from, to) => {
    const lengthCells = to - from + 1;
    if (lengthCells < min) return;
    const run = [];
    for (let k = from; k <= to; k += 1) run.push(axis === "x" ? [k, at] : [at, k]);
    // Merkez = koşunun ORTA hücresi (çift boyda iki orta hücrenin ortası).
    const mid = (from + to) / 2;
    const point = axis === "x"
      ? scenePoint(mid, at, res, frame)
      : scenePoint(at, mid, res, frame);
    const step = cellStepMOf(axis, { frame, gridRes: res }) ?? 0;
    const depthM = runDepth(run, depths);
    parts.push({
      kind: "wall",
      axis,
      at,
      from,
      to,
      lengthCells,
      cells: run,
      // Ölçülen boy; kalınlık ÖLÇÜLMEZ (tek şeritten iki yüz okunamaz).
      lengthM: Number((lengthCells * step).toFixed(3)),
      thicknessM: null,
      x: Number(point.x.toFixed(3)),
      z: Number(point.z.toFixed(3)),
      depthM: depthM === null ? null : Number(depthM.toFixed(3)),
      depthKnown: depthM !== null,
      source: "grid",
    });
  };
  const rows = new Map();
  const cols = new Map();
  for (const [key, value] of values) {
    if (value.z < gate) continue;
    const [gx, gy] = key.split(",").map(Number);
    if (!rows.has(gy)) rows.set(gy, []);
    rows.get(gy).push(gx);
    if (!cols.has(gx)) cols.set(gx, []);
    cols.get(gx).push(gy);
  }
  const emitRuns = (map, axis) => {
    for (const [at, positions] of map) {
      const sorted = [...positions].sort((a, b) => a - b);
      let start = sorted[0];
      let prev = sorted[0];
      for (let i = 1; i <= sorted.length; i += 1) {
        const cur = sorted[i];
        if (cur !== prev + 1) {
          push(axis, at, start, prev);
          start = cur;
        }
        prev = cur;
      }
    }
  };
  emitRuns(rows, "x");
  emitRuns(cols, "z");
  return parts;
}

/**
 * Koşuya girmeyen yüksek hücreler: yalnız YÜZEY (yapı iddiası değil).
 * Montaj bunları birleştirmez; viewer ince yüzey olarak çizer.
 */
export function extractSurfaceParts({ wallParts = [], cells = [], gridRes = 0, stats = null, seedZ = 1.75, frame = null } = {}) {
  const res = gridResOf(cells, gridRes);
  if (!Array.isArray(cells) || !cells.length || !(res > 0) || !stats) return [];
  const used = new Set();
  for (const part of Array.isArray(wallParts) ? wallParts : []) {
    for (const [gx, gy] of part?.cells || []) used.add(`${gx},${gy}`);
  }
  const gate = num(seedZ) ?? 1.75;
  const parts = [];
  for (const cell of cells) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const magnetic = num(cell?.magnetic ?? cell?.nT);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || magnetic === null) continue;
    if (used.has(`${gx},${gy}`)) continue;
    if (zScoreOf(magnetic, stats) < gate) continue;
    const point = scenePoint(gx, gy, res, frame);
    parts.push({
      kind: "surface",
      cells: [[gx, gy]],
      lengthCells: 1,
      lengthM: null,
      thicknessM: null,
      x: Number(point.x.toFixed(3)),
      z: Number(point.z.toFixed(3)),
      depthM: null,
      depthKnown: false,
      source: "grid",
    });
  }
  return parts;
}

/**
 * Düşük alan kümeleri: boşluk ÇEKİRDEĞİ (hacim değil). Yalnız tespitin
 * ölçüleri taşınır; sınıf iddiası kurulmaz.
 */
export function voidCoreParts(detections = []) {
  return (Array.isArray(detections) ? detections : [])
    .filter((det) => det && Number(det.sign) < 0)
    .map((det) => ({
      kind: "voidCore",
      cells: [],
      x: num(det.x) ?? 0,
      z: num(det.z) ?? 0,
      widthM: num(det.widthM),
      lengthM: num(det.lengthM),
      depthM: num(det.depth),
      depthKnown: det.depthKnown === true,
      type: det.type ?? null,
      source: "detection",
    }));
}

/**
 * Tek giriş: hücreler + tespitler → parçalar.
 *
 * `walls` YIĞILMA BİRLEŞTİRİLMİŞ panellerdir (üretim yolu bunu okur);
 * `rawWalls` birleştirme öncesi koşulardır (ölçüm sondası okur — ikinci
 * parça üretimi yok).
 *
 * @returns {{parts:Array, walls:Array, rawWalls:Array, surfaces:Array, voids:Array}}
 */
export function buildStructureParts({
  cells = [],
  gridRes = 0,
  stats = null,
  seedZ = 1.75,
  frame = null,
  depthGrid = null,
  detections = [],
} = {}) {
  const rawWalls = extractWallParts({ cells, gridRes, stats, seedZ, frame, depthGrid });
  const { walls } = mergeStackedParts(rawWalls, {
    stepM: (axis) => cellStepMOf(axis, { frame, gridRes }),
  });
  const surfaces = extractSurfaceParts({ wallParts: walls, cells, gridRes, stats, seedZ, frame });
  const voids = voidCoreParts(detections);
  return {
    parts: [...walls, ...surfaces, ...voids],
    walls,
    rawWalls,
    surfaces,
    voids,
  };
}
