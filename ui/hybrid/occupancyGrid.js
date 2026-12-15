/**
 * occupancyGrid.js — OY SAYAN DOLULUK VOKSELİ (serbest biçim yedeği).
 *
 * Neden: tek derinlik haritası kapalı hacim vermez; yükseklik haritasıdır.
 * Bu modül ölçülen yüzey noktalarını voksellere OY olarak yazar:
 *
 *   - yüzeyden kaynak derinliğine kadar olan sütun  → BOŞ oyu (tarama orayı
 *     gördü: içi boş),
 *   - kaynak derinliğindeki voksel                  → DOLU oyu (yüzey burada).
 *
 * Sonra sorular ölçüyle yanıtlanır: bir noktada kaç voksel dolu (duvar
 * kalınlığı) ve bir noktada delik var mı (o sütunda dolu voksel yok).
 *
 * Değişmezler:
 *  - Oy sayısı UYDURULMAZ: her voksel kaç hücreden oy aldığını taşır.
 *  - Derinliği ölçülmemiş hücre oy KULLANMAZ (dolgu yok).
 *  - Voksel boyu sabit ve açıktır (`voxelM`); metre iddiası bu boya dayanır.
 */

export const DEFAULT_VOXEL_M = 0.25;

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function keyOf(ix, iy, iz) {
  return `${ix},${iy},${iz}`;
}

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

/**
 * Ölçülen yüzey hücrelerinden doluluk vokseli kur.
 *
 * @param {{cells?:Array, frame?:object|null, gridRes?:number, stats?:object,
 *   seedZ?:number, depthGrid?:Array|null, voxelM?:number}} input
 * @returns {object} voksel ızgarası + sayaçlar
 */
export function buildOccupancyVoxels({
  cells = [],
  frame = null,
  gridRes = 0,
  stats = null,
  seedZ = 1.75,
  depthGrid = null,
  voxelM = DEFAULT_VOXEL_M,
} = {}) {
  const size = Math.max(0.05, Number(voxelM) || DEFAULT_VOXEL_M);
  const widthM = Math.max(0, Number(frame?.widthM) || 0);
  const lengthM = Math.max(0, Number(frame?.lengthM) || 0);
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  const empty = {
    voxels: new Map(),
    voxelM: size,
    widthM,
    lengthM,
    occupied: 0,
    free: 0,
    sourceCells: 0,
    cellStepM: null,
    sealed: false,
  };
  if (!widthM || !lengthM || !res || !stats || !Array.isArray(cells) || !cells.length) return empty;
  const gate = num(seedZ) ?? 1.75;
  const mean = Number(stats.mean);
  const std = Number(stats.std);
  if (!Number.isFinite(mean) || !(std > 0)) return empty;
  const depths = depthLookup(depthGrid || []);
  const voxels = new Map();
  let occupied = 0;
  let free = 0;
  let sourceCells = 0;
  const addVote = (key, field) => {
    if (!voxels.has(key)) voxels.set(key, { occupied: 0, free: 0 });
    voxels.get(key)[field] += 1;
  };
  for (const cell of cells) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const magnetic = num(cell?.magnetic ?? cell?.nT);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || magnetic === null) continue;
    if ((magnetic - mean) / std < gate) continue;
    const depth = depths.get(`${gx},${gy}`);
    if (depth === undefined || !(depth > 0)) continue;
    const x = ((gx + 0.5) / res - 0.5) * widthM;
    const z = ((gy + 0.5) / res - 0.5) * lengthM;
    const ix = Math.floor((x + widthM / 2) / size);
    const iz = Math.floor((z + lengthM / 2) / size);
    const iy = Math.floor(depth / size);
    for (let k = 0; k < iy; k += 1) {
      addVote(keyOf(ix, k, iz), "free");
      free += 1;
    }
    addVote(keyOf(ix, iy, iz), "occupied");
    occupied += 1;
    sourceCells += 1;
  }
  return {
    voxels,
    voxelM: size,
    widthM,
    lengthM,
    occupied,
    free,
    sourceCells,
    // Hücre adımı: iki ölçüm noktası arasındaki gerçek açıklık. Kalınlık
    // ölçümü bu adımı köprü olarak kullanır (seyrek örnekleme delik değildir).
    cellStepM: Math.min(widthM, lengthM) / res,
    // "Kapalı" iddiası bu modülden GELMEZ: voksel yalnız ölçülen oyu taşır.
    sealed: false,
  };
}

function indexOf(x, z, grid) {
  if (!grid || !(grid.voxelM > 0)) return null;
  const ix = Math.floor((Number(x) + grid.widthM / 2) / grid.voxelM);
  const iz = Math.floor((Number(z) + grid.lengthM / 2) / grid.voxelM);
  return { ix, iz };
}

/**
 * Noktadaki voksel durumu: "occupied" | "free" | "none".
 * Derinlik verilmezse `null` döner (soru sorulamaz).
 */
export function occupancyAt(grid, { x, z, depthM } = {}) {
  const depth = num(depthM);
  const at = indexOf(x, z, grid);
  // Oy YOKSA soru sorulamaz: "none" (boş) demek "ölçüldü, boş" demek olurdu.
  if (!grid?.voxels?.size) return null;
  if (depth === null || !(depth >= 0) || !at) return null;
  const iy = Math.floor(depth / grid.voxelM);
  const voxel = grid.voxels.get(keyOf(at.ix, iy, at.iz));
  if (!voxel) return "none";
  if (voxel.occupied > 0) return "occupied";
  if (voxel.free > 0) return "free";
  return "none";
}

/**
 * DUVAR KALINLIĞI (m): noktadan X ekseninde sağa/sola bitişik dolu vokseller.
 * Nokta dolu değilse 0 döner — "duvar yok" demek, "ölçülmedi" değil.
 *
 * @returns {{thicknessM:number, voxels:number}}
 */
export function wallThicknessAt(grid, { x, z, depthM, maxVoxels = 64 } = {}) {
  const depth = num(depthM);
  const at = indexOf(x, z, grid);
  if (!grid?.voxels?.size) return { thicknessM: 0, voxels: 0 };
  if (depth === null || !at || !(grid?.voxelM > 0)) return { thicknessM: 0, voxels: 0 };
  const iy = Math.floor(depth / grid.voxelM);
  const isOccupied = (ix) => {
    const voxel = grid.voxels.get(keyOf(ix, iy, at.iz));
    return !!(voxel && voxel.occupied > 0);
  };
  if (!isOccupied(at.ix)) return { thicknessM: 0, voxels: 0 };
  // Seyrek örneklemede iki nokta arasında BOŞ voksel kalır; o boşluk delik
  // değil, örnekleme adımıdır. Köprü payı adımdan türetilir (ikinci sabit yok).
  const gapTol = Math.max(0, Math.round((Number(grid.cellStepM) || 0) / grid.voxelM) - 1);
  const hasNear = (from, direction) => {
    for (let step = 1; step <= gapTol + 1; step += 1) {
      if (isOccupied(from + direction * step)) return { found: true, at: from + direction * step };
    }
    return { found: false, at: from };
  };
  let min = at.ix;
  let max = at.ix;
  let voxels = 1;
  for (const direction of [-1, 1]) {
    let cursor = at.ix;
    for (let guard = 0; guard < maxVoxels; guard += 1) {
      const next = hasNear(cursor, direction);
      if (!next.found) break;
      cursor = next.at;
      voxels += 1;
      if (direction < 0) min = Math.min(min, cursor);
      else max = Math.max(max, cursor);
    }
  }
  // Kalınlık = iki YÜZ arasındaki açıklık. Tek nokta kalınlık taşımaz: null.
  const thicknessM = max > min ? (max - min) * grid.voxelM : null;
  return { thicknessM: thicknessM === null ? null : Number(thicknessM.toFixed(3)), voxels };
}

/**
 * DELİK: aynı derinlik katmanında ve aynı z sırasında dolu voksel var, ama
 * sorulan noktada yok. "Hiç ölçüm yok" delik değildir (`hasLayer=false`).
 *
 * @returns {{hole:boolean, hasLayer:boolean}}
 */
export function holeAt(grid, { x, z, depthM, span = 2 } = {}) {
  const depth = num(depthM);
  const at = indexOf(x, z, grid);
  if (!grid?.voxels?.size) return { hole: false, hasLayer: false };
  if (depth === null || !at || !(grid?.voxelM > 0)) return { hole: false, hasLayer: false };
  const iy = Math.floor(depth / grid.voxelM);
  const occupiedNear = (ix) => {
    const voxel = grid.voxels.get(keyOf(ix, iy, at.iz));
    return !!(voxel && voxel.occupied > 0);
  };
  let hasLayer = occupiedNear(at.ix);
  for (let step = 1; step <= span && !hasLayer; step += 1) {
    hasLayer = occupiedNear(at.ix + step) || occupiedNear(at.ix - step);
  }
  return { hole: hasLayer && !occupiedNear(at.ix), hasLayer };
}

/** Sayaçlar (rapor/panel). */
export function occupancySummary(grid) {
  if (!grid) return { occupied: 0, free: 0, cells: 0, voxelM: DEFAULT_VOXEL_M };
  return {
    occupied: Math.max(0, Number(grid.occupied) || 0),
    free: Math.max(0, Number(grid.free) || 0),
    cells: Math.max(0, Number(grid.sourceCells) || 0),
    voxelM: Number(grid.voxelM) || DEFAULT_VOXEL_M,
  };
}
