/**
 * voxelDepthCloud.js — GERÇEK ölçümden noktasal 3B derinlik bulutu.
 *
 * Kaynak: CANLI 3D analizinin `depth.depthGrid`i (`hybrid/depthAnalysis.js`).
 * Her hücre zaten ÖLÇÜLMÜŞ bir derinlik tahmini taşır (`depth`), kendi manyetik
 * değeri (`magnetic`) ve güveni (`confidence`) vardır. Bu modül o hücreleri
 * sahne koordinatına çevirir — YENİ BİR DERİNLİK HESABI YAPMAZ ve arada
 * değer uydurmaz (hücre yoksa nokta da yok).
 *
 * Eksen eşlemesi (tek kural — `liveScene` ile aynı):
 *   hücre.x (m, çerçeve içi)  → sahne X  = x − W/2
 *   hücre.y (m, çerçeve içi)  → sahne Z  = y − L/2
 *   hücre.depth (m, aşağı)    → sahne Y  = −depth
 *
 * Renk DERİNLİK bandından gelir (sığ sıcak → derin soğuk); parlaklık ÖLÇÜLEN
 * manyetik genliğin tur içi maksimuma oranıdır. İkisi de ölçümden türetilir.
 */

/** Ölçülmüş sayılmayan derinlik: 0 ve negatif hücreler çizilmez. */
export const DEPTH_CLOUD_MIN_DEPTH_M = 0.05;

/** Derinlik bandı sınırları (m) — `depthAnalysis` bantlarıyla aynı. */
export const DEPTH_BAND_SHALLOW_M = 3;
export const DEPTH_BAND_MID_M = 10;

/**
 * Sığ → derin renk paleti (RGB 0..1). Isı haritası dili: sıcak = sığ.
 * @param {number} depthM
 * @returns {[number, number, number]}
 */
export function depthColor(depthM) {
  const d = Number(depthM);
  if (!Number.isFinite(d) || d <= 0) return [0.35, 0.45, 0.55];
  if (d < DEPTH_BAND_SHALLOW_M) {
    const t = Math.max(0, Math.min(1, d / DEPTH_BAND_SHALLOW_M));
    return [1.0, 0.72 - t * 0.32, 0.18 + t * 0.05];
  }
  if (d < DEPTH_BAND_MID_M) {
    const t = (d - DEPTH_BAND_SHALLOW_M) / (DEPTH_BAND_MID_M - DEPTH_BAND_SHALLOW_M);
    return [0.40 - t * 0.15, 0.85 - t * 0.10, 0.28 + t * 0.35];
  }
  const t = Math.max(0, Math.min(1, (d - DEPTH_BAND_MID_M) / 15));
  return [0.25 - t * 0.10, 0.75 - t * 0.30, 0.63 + t * 0.25];
}

/**
 * Analiz çıktısından ÖLÇÜLMÜŞ derinlik hücrelerini seç.
 *
 * Okunamayan derinlik (yok/boş/NaN/≤0) hücre atlanır — 0 m'ye yerleştirilmez.
 *
 * @param {{depth?: {depthGrid?: Array}}|null} analysis
 * @returns {Array} `depthGrid` hücreleri
 */
export function depthCellsFromAnalysis(analysis) {
  const grid = analysis?.depth?.depthGrid;
  if (!Array.isArray(grid)) return [];
  return grid.filter((cell) => {
    const depth = Number(cell?.depth);
    return Number.isFinite(depth) && depth > DEPTH_CLOUD_MIN_DEPTH_M;
  });
}

/** Okunmuş koordinat: yokluk/bozuk değer `null` (0 uydurulmaz). */
function coord(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Hücre listesinden bulut verisi kur (Three.js'e bağımlı değil — test edilebilir).
 *
 * @param {{depthCells?: Array, frame?: {widthM?:number, lengthM?:number}|null}} options
 * @returns {{count:number, positions:Float32Array, colors:Float32Array,
 *   intensities:Float32Array, widthM:number, lengthM:number,
 *   peakDepthM:number, maxAbs:number}}
 */
export function buildDepthCloudData({ depthCells = [], frame = null } = {}) {
  const list = (Array.isArray(depthCells) ? depthCells : []).filter((cell) => {
    const depth = Number(cell?.depth);
    const x = coord(cell?.x);
    const y = coord(cell?.y);
    return Number.isFinite(depth) && depth > DEPTH_CLOUD_MIN_DEPTH_M && x !== null && y !== null;
  });

  // Çerçeve: operatör metrajı verilmişse o; verilmemişse ÖLÇÜLEN yayılım.
  let widthM = Number(frame?.widthM);
  let lengthM = Number(frame?.lengthM);
  const measuredMaxX = list.reduce((m, c) => Math.max(m, coord(c.x)), 0);
  const measuredMaxY = list.reduce((m, c) => Math.max(m, coord(c.y)), 0);
  if (!Number.isFinite(widthM) || widthM <= 0) widthM = Math.max(measuredMaxX, 1);
  if (!Number.isFinite(lengthM) || lengthM <= 0) lengthM = Math.max(measuredMaxY, 1);

  let maxAbs = 0;
  let peakDepthM = 0;
  for (const cell of list) {
    const abs = Math.abs(Number(cell.magnetic) || 0);
    if (abs > maxAbs) maxAbs = abs;
    const depth = Number(cell.depth);
    if (depth > peakDepthM) peakDepthM = depth;
  }

  const count = list.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const intensities = new Float32Array(count);

  list.forEach((cell, i) => {
    const x = coord(cell.x);
    const y = coord(cell.y);
    const depth = Number(cell.depth);
    positions[i * 3] = x - widthM / 2;
    positions[i * 3 + 1] = -depth;
    positions[i * 3 + 2] = y - lengthM / 2;

    const [r, g, b] = depthColor(depth);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;

    // Parlaklık: ÖLÇÜLEN genliğin tur içi maksimuma oranı (0..1).
    const abs = Math.abs(Number(cell.magnetic) || 0);
    intensities[i] = maxAbs > 0 ? Math.min(1, abs / maxAbs) : 0;
  });

  return { count, positions, colors, intensities, widthM, lengthM, peakDepthM, maxAbs };
}
