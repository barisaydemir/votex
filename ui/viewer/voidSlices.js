/**
 * voidSlices.js — Boşluk dilimi (YATAY x–z plan) saf modeli.
 *
 * Neden: CSV VERİ sekmesindeki mevcut 2B harita **x–derinlik kesitidir**; "dilim"
 * ise 3B'de yatay bir plakadır (`csvOverlay.sliceBandPlate`). İki yüzey farklı
 * projeksiyonda olduğu için operatör yatay kesiti okuyamıyordu. Bu modül seçili
 * derinlik diliminin noktalarını **x–z planına** biner:
 *
 *   yatay eksen = x (küçükten büyüğe, soldan sağa)
 *   dikey eksen = z (BÜYÜK üstte — harita gibi, kuzey yukarı)
 *   değer       = hücredeki noktaların ortalama anomalisi
 *
 * DÜRÜSTLÜK KURALLARI (ölçüldü: gerçek arşiv CSV'sinde tek dilim plan hücrelerinin
 * yalnız %4,9–11,9'u dolu — 32²/64²):
 *   - Nokta olmayan hücre **deliktir** (`NaN`), 0 ile doldurulmaz; ara değer
 *     (interpolasyon) uydurulmaz.
 *   - Alan yalnız birim kanıtı varsa m² yazılır (`cellAreaM2` null → hücre).
 *   - İşaret **tespit değildir**; analiz listesine/sayaca girmez.
 *
 * Saf: DOM, state ve zaman bağımlılığı yok (test edilebilir).
 */
import { sliceDepths } from "./csvFilter.js";

/** Plan ızgarası (hücre). 48² = 2 304 hücre; dilim seyrekliğinde delik görünür kalır. */
export const VOID_GRID_SIZE = 48;
export const VOID_GRID_MIN = 8;
export const VOID_GRID_MAX = 96;

/** Fırça yarıçapı (hücre) sınırları. */
export const VOID_BRUSH_MIN = 1;
export const VOID_BRUSH_MAX = 6;
export const VOID_BRUSH_DEFAULT = 2;

/** Geri Al/İleri Al yığınındaki işlem etiketi (tek kaynak). */
export const VOID_UNDO_LABEL = "void-stroke";

/** İşaretin ne olduğunu söyleyen metin — arayüz bunu aynen basar. */
export const VOID_MARK_NOTE = "İşaretler tespit değildir — operatör boşluk notudur.";
/** Delik kuralı (boş hücre boyanmaz). */
export const VOID_HOLE_NOTE = "Boş hücre = ölçüm yok (boyanmaz)";
/** Eksen yönü — eksen karışıklığını metinle kapatır. */
export const VOID_AXIS_NOTE = "x →  ·  z ↑";

let _strokeSeq = 0;

function toInt(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

function clampInt(value, min, max, fallback) {
  const n = toInt(value, fallback);
  return Math.max(min, Math.min(max, n));
}

/** Kısa derinlik biçimi (ham birim — metre iddiası yok). */
function fmtDepth(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const rounded = Math.round(n * 10) / 10;
  return String(rounded).replace(".", ",");
}

/**
 * Seçili dilimin yatay (x–z) plan ızgarası.
 *
 * @param {Array} points — ham CSV noktaları (yeraltı filtresi içte uygulanır)
 * @param {{slice?:number, sliceCount?:number, gridSize?:number, unitScaleM?:number|null}} [opts]
 *   slice: 0 = tüm hacim, 1..sliceCount = o dilim (1 en yüzeye yakın)
 *   unitScaleM: 1 ham birim kaç metre (null/verilmez → birim kanıtı yok)
 * @returns {object|null} veri yoksa null
 */
export function buildVoidSlice(points, opts = {}) {
  const slice = Math.max(0, toInt(opts.slice, 0));
  const sliceCount = Math.max(1, toInt(opts.sliceCount, 8));
  const gridSize = clampInt(opts.gridSize, VOID_GRID_MIN, VOID_GRID_MAX, VOID_GRID_SIZE);
  const scale = Number(opts.unitScaleM);
  const unitScaleM = Number.isFinite(scale) && scale > 0 ? scale : null;

  const sd = sliceDepths(points || [], slice, sliceCount);
  if (!sd || sd.count === 0) return null;

  let xMin = Infinity;
  let xMax = -Infinity;
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const p of sd.points) {
    if (p.x < xMin) xMin = p.x;
    if (p.x > xMax) xMax = p.x;
    if (p.z < zMin) zMin = p.z;
    if (p.z > zMax) zMax = p.z;
  }
  if (!Number.isFinite(xMin) || !Number.isFinite(zMin)) return null;

  const spanX = xMax - xMin || 1;
  const spanZ = zMax - zMin || 1;

  const cellCount = gridSize * gridSize;
  const values = new Float64Array(cellCount).fill(NaN);
  const counts = new Uint32Array(cellCount);
  const sums = new Float64Array(cellCount);
  const valued = new Uint32Array(cellCount);

  for (const p of sd.points) {
    const gx = Math.max(0, Math.min(gridSize - 1, Math.floor(((p.x - xMin) / spanX) * gridSize)));
    // Dikey eksende BÜYÜK z üsttedir (harita yönü): gy=0 → zMax.
    const gy = Math.max(0, Math.min(gridSize - 1, Math.floor(((zMax - p.z) / spanZ) * gridSize)));
    const idx = gy * gridSize + gx;
    counts[idx] += 1;
    const v = Number(p.anomaly ?? p.magnetic);
    if (Number.isFinite(v)) {
      sums[idx] += v;
      valued[idx] += 1;
    }
  }

  let filledCells = 0;
  for (let i = 0; i < cellCount; i++) {
    // Nokta var ama anomalisi yok → delik (0 yazmak "nötr alan" uydururdu).
    if (valued[i] === 0) continue;
    values[i] = sums[i] / valued[i];
    filledCells += 1;
  }

  const cellW = spanX / gridSize;
  const cellH = spanZ / gridSize;
  const cellAreaM2 = unitScaleM ? cellW * cellH * unitScaleM * unitScaleM : null;

  return {
    slice,
    sliceCount,
    gridSize,
    xMin,
    xMax,
    zMin,
    zMax,
    yMin: sd.yMin,
    yMax: sd.yMax,
    values,
    counts,
    cellCount,
    filledCells,
    coverage: filledCells / cellCount,
    pointCount: sd.count,
    cellW,
    cellH,
    cellAreaM2,
    unitScaleM,
  };
}

/**
 * Tuval oranından (0..1) hücre indeksi; tuval dışı → null.
 */
export function cellIndexAtFraction(model, fx, fy) {
  if (!model) return null;
  const x = Number(fx);
  const y = Number(fy);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  const gx = Math.min(model.gridSize - 1, Math.floor(x * model.gridSize));
  const gy = Math.min(model.gridSize - 1, Math.floor(y * model.gridSize));
  return gy * model.gridSize + gx;
}

/**
 * Fırça: verilen hücre çevresinde DAİRE biçiminde hücreler.
 */
export function brushCells(model, cellIndex, radius = VOID_BRUSH_DEFAULT) {
  if (!model) return [];
  const cell = toInt(cellIndex, -1);
  if (cell < 0 || cell >= model.gridSize * model.gridSize) return [];
  const r = clampInt(radius, VOID_BRUSH_MIN, VOID_BRUSH_MAX, VOID_BRUSH_DEFAULT);
  const gx = cell % model.gridSize;
  const gy = Math.floor(cell / model.gridSize);
  const out = [];
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dy * dy > r * r + 0.001) continue;
      const nx = gx + dx;
      const ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= model.gridSize || ny >= model.gridSize) continue;
      out.push(ny * model.gridSize + nx);
    }
  }
  return out;
}

/**
 * Hızlı sürüklemede boşluk kalmasın diye iki hücre arasını fırçayla doldurur.
 */
export function lineCells(model, fromCell, toCell, radius = VOID_BRUSH_DEFAULT) {
  if (!model) return [];
  const start = toInt(fromCell, -1);
  const end = toInt(toCell, -1);
  if (start < 0 || end < 0) return [];
  const g = model.gridSize;
  let x0 = start % g;
  let y0 = Math.floor(start / g);
  const x1 = end % g;
  const y1 = Math.floor(end / g);
  const out = new Set();
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < g * g; guard += 1) {
    for (const idx of brushCells(model, y0 * g + x0, radius)) out.add(idx);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
  return [...out];
}

/**
 * Hücre listesinden tek bir işaret (vuruş) üretir.
 * Vuruş = geri alınabilir tek adım; alan ÖLÇÜLÜR, uydurulmaz.
 */
export function createVoidStroke(model, cells, opts = {}) {
  if (!model) return null;
  const g = model.gridSize;
  const total = g * g;
  const set = new Set();
  for (const raw of cells || []) {
    const n = Math.floor(Number(raw));
    if (!Number.isFinite(n) || n < 0 || n >= total) continue;
    set.add(n);
  }
  if (set.size === 0) return null;
  const list = [...set].sort((a, b) => a - b);

  let gxMin = g;
  let gxMax = -1;
  let gyMin = g;
  let gyMax = -1;
  for (const idx of list) {
    const gx = idx % g;
    const gy = Math.floor(idx / g);
    if (gx < gxMin) gxMin = gx;
    if (gx > gxMax) gxMax = gx;
    if (gy < gyMin) gyMin = gy;
    if (gy > gyMax) gyMax = gy;
  }

  const widthCells = gxMax - gxMin + 1;
  const heightCells = gyMax - gyMin + 1;
  const areaM2 = model.cellAreaM2 != null ? widthCells * heightCells * model.cellAreaM2 : null;

  _strokeSeq += 1;
  return {
    id: String(opts.id || `void-${model.slice}-${_strokeSeq}`),
    slice: model.slice,
    sliceCount: model.sliceCount,
    gridSize: g,
    cells: list,
    cellCount: list.length,
    widthCells,
    heightCells,
    // Ölçülen plan aralığı (ham birim) — rapor/oturum bunu okur.
    xMin: model.xMin + gxMin * model.cellW,
    xMax: model.xMin + (gxMax + 1) * model.cellW,
    zMin: model.zMax - (gyMax + 1) * model.cellH,
    zMax: model.zMax - gyMin * model.cellH,
    yMin: model.yMin,
    yMax: model.yMax,
    cellAreaM2: model.cellAreaM2,
    areaM2,
    unitScaleM: model.unitScaleM,
    mark: VOID_MARK_NOTE,
    createdAt: opts.createdAt ?? null,
  };
}

/** Verilen dilime ait işaretler (plan çizimi yalnız bunları basar). */
export function strokesForSlice(strokes, slice) {
  const s = Math.max(0, toInt(slice, 0));
  return (Array.isArray(strokes) ? strokes : []).filter((st) => st && st.slice === s);
}

/** İşaret hücreleri (çizimde hızlı arama). */
export function strokeCellSet(stroke) {
  return new Set(Array.isArray(stroke?.cells) ? stroke.cells : []);
}

/** Tek işaretin alan metni: birim kanıtı yoksa m² YAZILMAZ. */
export function strokeAreaText(stroke) {
  if (!stroke) return "";
  const area = Number(stroke.areaM2);
  if (stroke.areaM2 != null && Number.isFinite(area)) return `${area.toFixed(2)} m²`;
  return `${stroke.cellCount} hücre · birim yok`;
}

/** Dilimdeki işaretlerin toplam alanı (m² yalnız kanıt varsa). */
export function voidMarksAreaText(strokes, slice) {
  const here = strokesForSlice(strokes, slice);
  if (here.length === 0) return "";
  let area = 0;
  let cells = 0;
  let allMeasured = true;
  for (const s of here) {
    cells += s.cellCount;
    if (s.areaM2 == null || !Number.isFinite(Number(s.areaM2))) allMeasured = false;
    else area += Number(s.areaM2);
  }
  if (allMeasured) return `${area.toFixed(2)} m² işaretli`;
  return `${cells} hücre işaretli · birim yok`;
}

/**
 * Kartın tek satır özeti: dilim, ölçülen derinlik bandı, nokta/doluluk, işaret.
 * Hiçbir sayı uydurulmaz — hepsi modelden gelir.
 */
export function voidSliceSummary(model, strokes, { title = false } = {}) {
  if (!model) return "Bu dilimde ölçüm yok";
  const head = model.slice > 0
    ? `Dilim ${model.slice}/${model.sliceCount}`
    : `Tüm hacim (${model.sliceCount} dilim)`;
  const depth = `Y ${fmtDepth(model.yMin)}…${fmtDepth(model.yMax)}`;
  if (title) return `${head} · ${depth}`;
  const here = strokesForSlice(strokes, model.slice);
  const parts = [
    head,
    depth,
    `${model.pointCount} nokta`,
    `${model.filledCells} dolu hücre (%${Math.round(model.coverage * 100)})`,
    here.length ? `${here.length} işaret` : "işaret yok",
  ];
  const other = (Array.isArray(strokes) ? strokes.length : 0) - here.length;
  if (other > 0) parts.push(`başka dilimde ${other} işaret`);
  return parts.join(" · ");
}

/**
 * Oturum/vaka JSON'undan gelen işaretleri güvenli hale getirir.
 * Bozuk/eksik kayıt SESSİZCE yutulmaz kuralı burada geçerli değil: kayıt
 * yüklenirken tek tek doğrulanır, geçersiz alan listeden DÜŞER.
 */
export function sanitizeVoidStrokes(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const s of list) {
    if (!s || typeof s !== "object") continue;
    const gridSize = toInt(s.gridSize, 0);
    if (gridSize < VOID_GRID_MIN || gridSize > VOID_GRID_MAX) continue;
    const total = gridSize * gridSize;
    const set = new Set();
    for (const raw of Array.isArray(s.cells) ? s.cells : []) {
      const n = Math.floor(Number(raw));
      if (!Number.isFinite(n) || n < 0 || n >= total) continue;
      set.add(n);
    }
    if (set.size === 0) continue;
    const cells = [...set].sort((a, b) => a - b);
    // `Number(null) === 0` tuzağı: alan yokluğu 0 m² diye yazılmaz.
    const areaRaw = s.areaM2;
    const area = areaRaw == null ? null : Number(areaRaw);
    out.push({
      id: String(s.id ?? `void-${toInt(s.slice, 0)}-${cells[0]}`),
      slice: Math.max(0, toInt(s.slice, 0)),
      sliceCount: Math.max(1, toInt(s.sliceCount, 8)),
      gridSize,
      cells,
      cellCount: cells.length,
      widthCells: Math.max(1, toInt(s.widthCells, 1)),
      heightCells: Math.max(1, toInt(s.heightCells, 1)),
      xMin: Number(s.xMin),
      xMax: Number(s.xMax),
      zMin: Number(s.zMin),
      zMax: Number(s.zMax),
      yMin: Number(s.yMin),
      yMax: Number(s.yMax),
      cellAreaM2: s.cellAreaM2 == null ? null : Number(s.cellAreaM2),
      areaM2: Number.isFinite(area) ? area : null,
      unitScaleM: s.unitScaleM == null ? null : Number(s.unitScaleM),
      mark: typeof s.mark === "string" ? s.mark : VOID_MARK_NOTE,
      createdAt: s.createdAt ?? null,
    });
  }
  return out;
}
