/**
 * voidSliceView.js — "Boşluk dilimi" kartı: yatay (x–z) dilim ısı haritası,
 * fırçayla boşluk işaretleme, geri al/ileri al ve oturum kaydı.
 *
 * KURAL (tek kaynak): geometri, alan ve özet metni `voidSlices.js`te; burada
 * yalnız çizim, işaretçi ve DOM bağlama var. İkinci bir binning/alan kuralı yazma.
 *
 * Geri Al: ayrı bir yığın YOK. Her fırça darbesi (parmak kalkınca BİR kez) global
 * yığına `void-stroke` etiketiyle `{prev, next}` yazar; `main.js` →
 * `applyUndoEntry` bu dalda `setVoidStrokes(...)` çağırır. Vuruş sürerken hiçbir
 * kayıt atılmaz (50 kayıt sınırı tek darbede dolmaz).
 *
 * İşaretler TESPİT DEĞİLDİR: analiz listesine, sayaçlara ve dilim raporuna
 * girmez; ayrı bir "operatör boşluk notu" katmanıdır.
 */
import { $, state } from "../app/state.js";
import { CSV_UNIT_SCALES, appliedCsvUnit } from "../hybrid/csvUnits.js";
import { pushState } from "../ui/undoRedo.js";
import { valueToPaletteColor } from "./csvHeatmap.js";
import {
  VOID_AXIS_NOTE,
  VOID_BRUSH_DEFAULT,
  VOID_BRUSH_MAX,
  VOID_BRUSH_MIN,
  VOID_GRID_SIZE,
  VOID_HOLE_NOTE,
  VOID_MARK_NOTE,
  VOID_UNDO_LABEL,
  brushCells,
  buildVoidSlice,
  cellIndexAtFraction,
  createVoidStroke,
  lineCells,
  sanitizeVoidStrokes,
  strokesForSlice,
  voidMarksAreaText,
  voidSliceSummary,
} from "./voidSlices.js";

/** Kartın DOM kimlikleri (tek kaynak — testler de buradan okur). */
export const VOID_SLICE_IDS = Object.freeze({
  card: "void-slice-card",
  wrap: "void-slice-wrap",
  canvas: "void-slice-canvas",
  title: "void-slice-title",
  note: "void-slice-note",
  stat: "void-slice-stat",
  brush: "void-brush-radius",
  brushLabel: "void-brush-radius-label",
  clear: "void-clear",
  sliceSlider: "csv-depth-slice",
  sliceCount: "csv-slice-count",
});

/** Tuval iç çözünürlüğü (kare — plan bozulmaz). */
export const VOID_SLICE_SIZE = 320;

export const VOID_SLICE_COLORS = Object.freeze({
  hole: "#070b11",
  border: "#2a3444",
  mark: "rgba(255,138,64,0.42)",
  markEdge: "#ff9a4d",
});

/** Yeni veri geldiğinde kartın söylediği cümle. */
export const VOID_RESET_NOTE = "Yeni veri seçildi — önceki boşluk işaretleri kaldırıldı.";

let _host = null;
let _strokes = [];
let _model = null;
let _brushRadius = VOID_BRUSH_DEFAULT;
let _drag = null;
let _previewSeq = 0;

function nodes() {
  return _host || { get: (id) => $(id) };
}

function clampBrush(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return VOID_BRUSH_DEFAULT;
  return Math.max(VOID_BRUSH_MIN, Math.min(VOID_BRUSH_MAX, n));
}

// ── İşaret deposu (oturum kaydı ve geri al bu API'yi okur) ──

/** Derin kopya: dışarıya verilen liste depoyu değiştiremez. */
export function getVoidStrokes() {
  return _strokes.map((s) => ({ ...s, cells: [...s.cells] }));
}

/**
 * İşaret listesini değiştirir (geri al/ileri al, oturum yükleme, temizleme).
 * Liste burada doğrulanır; çizim varsa hemen tazelenir.
 */
export function setVoidStrokes(list) {
  _strokes = sanitizeVoidStrokes(list);
  renderVoidSlice();
  return getVoidStrokes();
}

/** Dilim planındaki model (test/ölçüm için). */
export function getVoidSliceModel() {
  return _model;
}

/** Birim kanıtı: ham birim → metre çarpanı (yoksa null — m² iddiası yok). */
export function voidSliceUnitScale(csvData = state.csvData) {
  const unit = appliedCsvUnit(csvData);
  const scale = unit ? CSV_UNIT_SCALES[unit] : null;
  return Number.isFinite(scale) && scale > 0 ? scale : null;
}

function sliceInputs() {
  const host = nodes();
  const slice = Number(host.get(VOID_SLICE_IDS.sliceSlider)?.value) || 0;
  const rawCount = Number(host.get(VOID_SLICE_IDS.sliceCount)?.value) || 8;
  const sliceCount = Math.max(4, Math.min(16, Math.floor(rawCount)));
  return { slice: Math.max(0, Math.floor(slice)), sliceCount };
}

/** Durumdaki CSV verisinden (ve kaydırıcılardan) dilim modelini kurar. */
export function buildVoidSliceFromState(csvData = state.csvData) {
  if (!csvData?.points?.length) return null;
  const { slice, sliceCount } = sliceInputs();
  return buildVoidSlice(csvData.points, {
    slice,
    sliceCount,
    gridSize: VOID_GRID_SIZE,
    unitScaleM: voidSliceUnitScale(csvData),
  });
}

/**
 * Kartı yeniden kurar: kaydırıcı → model → tuval + metinler.
 * Panel her 2B haritayı tazelediğinde çağırır (tek tazeleme yolu).
 */
export function refreshVoidSlice() {
  const host = nodes();
  _model = buildVoidSliceFromState();
  const wrap = host.get(VOID_SLICE_IDS.wrap);
  if (wrap?.style) wrap.style.display = _model ? "" : "none";
  const canvas = host.get(VOID_SLICE_IDS.canvas);
  if (canvas && _model) {
    canvas.width = VOID_SLICE_SIZE;
    canvas.height = VOID_SLICE_SIZE;
  }
  renderVoidSlice();
  return _model;
}

/** Yeni veri: işaretler ve plan birlikte kalkar (ikinci bir temizlik yolu yok). */
export function resetVoidSlice() {
  _strokes = [];
  _model = null;
  _drag = null;
  const host = nodes();
  const wrap = host.get(VOID_SLICE_IDS.wrap);
  if (wrap?.style) wrap.style.display = "none";
  const canvas = host.get(VOID_SLICE_IDS.canvas);
  const ctx = canvas?.getContext ? canvas.getContext("2d") : null;
  if (ctx) ctx.clearRect(0, 0, VOID_SLICE_SIZE, VOID_SLICE_SIZE);
  const title = host.get(VOID_SLICE_IDS.title);
  if (title) title.textContent = "—";
  const stat = host.get(VOID_SLICE_IDS.stat);
  if (stat) stat.textContent = "";
  const note = host.get(VOID_SLICE_IDS.note);
  if (note) note.textContent = VOID_RESET_NOTE;
}

// ── Çizim ──

/**
 * Plan ısı haritasını + işaretleri çizer.
 * Delik hücre (değer yok) BOYANMAZ; ara değer uydurulmaz.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object|null} model — buildVoidSlice çıktısı
 * @param {Array} strokes — işaret listesi
 * @param {{size?:number, palette?:string, preview?:object|null}} [opts]
 * @returns {{drawnCells:number, marks:number, markCells:number}}
 */
export function drawVoidSlice(ctx, model, strokes, opts = {}) {
  if (!ctx) return { drawnCells: 0, marks: 0, markCells: 0 };
  const size = Math.max(1, Math.floor(Number(opts.size) || VOID_SLICE_SIZE));
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = VOID_SLICE_COLORS.hole;
  ctx.fillRect(0, 0, size, size);
  if (!model) return { drawnCells: 0, marks: 0, markCells: 0 };

  const cell = size / model.gridSize;
  let mMin = Infinity;
  let mMax = -Infinity;
  for (let i = 0; i < model.values.length; i += 1) {
    const v = model.values[i];
    if (!Number.isFinite(v)) continue;
    if (v < mMin) mMin = v;
    if (v > mMax) mMax = v;
  }
  if (mMin === Infinity) { mMin = -1; mMax = 1; }

  let drawnCells = 0;
  for (let gy = 0; gy < model.gridSize; gy += 1) {
    for (let gx = 0; gx < model.gridSize; gx += 1) {
      const idx = gy * model.gridSize + gx;
      const v = model.values[idx];
      if (!Number.isFinite(v)) continue; // delik: ölçüm yok
      const [r, g, b] = valueToPaletteColor(v, mMin, mMax, opts.palette || "votex");
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(gx * cell, gy * cell, Math.ceil(cell), Math.ceil(cell));
      drawnCells += 1;
    }
  }

  const marks = strokesForSlice(strokes, model.slice);
  const preview = opts.preview || null;
  const all = preview ? [...marks, preview] : marks;
  let markCells = 0;
  ctx.fillStyle = VOID_SLICE_COLORS.mark;
  for (const stroke of all) {
    const g = Math.max(1, Math.floor(Number(stroke.gridSize) || model.gridSize));
    const cw = size / g;
    for (const idx of stroke.cells || []) {
      const gx = idx % g;
      const gy = Math.floor(idx / g);
      ctx.fillRect(gx * cw, gy * cw, Math.ceil(cw), Math.ceil(cw));
      markCells += 1;
    }
  }
  // Her işaretin ölçülen sınırı (kutu) — birleşik tek çizgi çizmek iki ayrı
  // işareti tek sanmaya yol açardı.
  ctx.strokeStyle = VOID_SLICE_COLORS.markEdge;
  ctx.lineWidth = 1.5;
  for (const stroke of all) {
    const g = Math.max(1, Math.floor(Number(stroke.gridSize) || model.gridSize));
    const cw = size / g;
    let x0 = g;
    let y0 = g;
    let x1 = -1;
    let y1 = -1;
    for (const idx of stroke.cells || []) {
      const gx = idx % g;
      const gy = Math.floor(idx / g);
      if (gx < x0) x0 = gx;
      if (gx > x1) x1 = gx;
      if (gy < y0) y0 = gy;
      if (gy > y1) y1 = gy;
    }
    if (x1 < 0) continue;
    ctx.strokeRect(x0 * cw + 0.75, y0 * cw + 0.75, (x1 - x0 + 1) * cw - 1.5, (y1 - y0 + 1) * cw - 1.5);
  }

  ctx.strokeStyle = VOID_SLICE_COLORS.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  return { drawnCells, marks: marks.length, markCells };
}

/** Metin yuvaları — özet modelden gelir (uydurma sayı yok). */
function updateVoidSliceText() {
  const host = nodes();
  const title = host.get(VOID_SLICE_IDS.title);
  const note = host.get(VOID_SLICE_IDS.note);
  const stat = host.get(VOID_SLICE_IDS.stat);
  if (!_model) {
    const { slice, sliceCount } = sliceInputs();
    if (title) title.textContent = state.csvData?.points?.length ? `Dilim ${slice}/${sliceCount} · ölçüm yok` : "—";
    if (stat) stat.textContent = "";
    if (note) {
      note.textContent = state.csvData?.points?.length
        ? "Bu dilimde nokta yok — plan çizilmez, boşluk iddiası üretilmez."
        : `CSV verisi yüklenince plan çizilir · ${VOID_AXIS_NOTE}`;
    }
    return;
  }
  if (title) title.textContent = voidSliceSummary(_model, _strokes, { title: true });
  if (note) note.textContent = `${VOID_AXIS_NOTE} · ${VOID_HOLE_NOTE} · ${VOID_MARK_NOTE}`;
  if (stat) {
    const area = voidMarksAreaText(_strokes, _model.slice);
    const base = voidSliceSummary(_model, _strokes);
    stat.textContent = area ? `${base} · ${area}` : base;
  }
}

/** Yalnız çizim (metinler de tazelenir; sürüklemede önizleme çizilir). */
export function renderVoidSlice(preview = null) {
  const canvas = nodes().get(VOID_SLICE_IDS.canvas);
  const ctx = canvas?.getContext ? canvas.getContext("2d") : null;
  let stats = { drawnCells: 0, marks: 0, markCells: 0 };
  if (ctx) stats = drawVoidSlice(ctx, _model, _strokes, { size: VOID_SLICE_SIZE, preview });
  if (!preview) updateVoidSliceText();
  return stats;
}

// ── İşaretçi ──

function cellForEvent(ev) {
  if (!_model) return null;
  const canvas = nodes().get(VOID_SLICE_IDS.canvas);
  if (!canvas) return null;
  const rect = typeof canvas.getBoundingClientRect === "function" ? canvas.getBoundingClientRect() : null;
  const width = Number(rect?.width) || Number(canvas.width) || VOID_SLICE_SIZE;
  const height = Number(rect?.height) || Number(canvas.height) || VOID_SLICE_SIZE;
  const left = Number(rect?.left) || 0;
  const top = Number(rect?.top) || 0;
  const fx = (Number(ev?.clientX) - left) / (width || 1);
  const fy = (Number(ev?.clientY) - top) / (height || 1);
  return cellIndexAtFraction(_model, fx, fy);
}

function previewStroke() {
  if (!_drag || !_model) return null;
  _previewSeq += 1;
  return createVoidStroke(_model, [..._drag.cells], { id: `void-preview-${_previewSeq}` });
}

function beginPaint(ev) {
  if (!_model) return false;
  const cell = cellForEvent(ev);
  if (cell == null) return false;
  _drag = {
    cells: new Set(brushCells(_model, cell, _brushRadius)),
    last: cell,
    before: getVoidStrokes(),
    model: _model,
  };
  // Yakalama SÜSLEMEDİR: başarısız olsa da (iptal edilmiş/sentetik işaretçi)
  // vuruş devam eder — çizimi kilitlememeli.
  try {
    nodes().get(VOID_SLICE_IDS.canvas)?.setPointerCapture?.(ev?.pointerId);
  } catch { /* pointer artık etkin değil */ }
  renderVoidSlice(previewStroke());
  return true;
}

function extendPaint(ev) {
  if (!_drag || !_model || _drag.model !== _model) return false;
  const cell = cellForEvent(ev);
  if (cell == null) return false;
  for (const idx of lineCells(_model, _drag.last, cell, _brushRadius)) _drag.cells.add(idx);
  _drag.last = cell;
  renderVoidSlice(previewStroke());
  return true;
}

function endPaint() {
  const drag = _drag;
  _drag = null;
  if (!drag || !_model) {
    renderVoidSlice();
    return null;
  }
  const stroke = createVoidStroke(_model, [...drag.cells]);
  if (!stroke) {
    renderVoidSlice();
    return null;
  }
  const next = [...drag.before, stroke];
  // Tek darbe = tek geri al adımı (vuruş sürerken kayıt atılmadı).
  pushState(VOID_UNDO_LABEL, { prev: drag.before, next: sanitizeVoidStrokes(next) });
  setVoidStrokes(next);
  return stroke;
}

/** Yalnız bu dilimin işaretlerini siler (geri alınabilir). */
function clearCurrentSlice() {
  const host = nodes();
  const before = getVoidStrokes();
  if (before.length === 0) return false;
  const slice = _model ? _model.slice : sliceInputs().slice;
  const next = before.filter((s) => s.slice !== slice);
  if (next.length === before.length) return false;
  pushState(VOID_UNDO_LABEL, { prev: before, next });
  setVoidStrokes(next);
  return true;
}

/**
 * Kartı bağlar. `host` yalnız testlerde verilir (`{ get(id) }`).
 */
export function bindVoidSliceCard(host = null) {
  _host = host || { get: (id) => $(id) };
  const hostRef = _host;
  const brush = hostRef.get(VOID_SLICE_IDS.brush);
  const brushLabel = hostRef.get(VOID_SLICE_IDS.brushLabel);
  _brushRadius = clampBrush(brush?.value);
  if (brushLabel) brushLabel.textContent = String(_brushRadius);
  brush?.addEventListener?.("input", () => {
    _brushRadius = clampBrush(brush.value);
    if (brushLabel) brushLabel.textContent = String(_brushRadius);
  });

  hostRef.get(VOID_SLICE_IDS.clear)?.addEventListener?.("click", () => {
    clearCurrentSlice();
  });

  const canvas = hostRef.get(VOID_SLICE_IDS.canvas);
  if (canvas?.addEventListener) {
    canvas.addEventListener("pointerdown", (ev) => {
      ev?.preventDefault?.();
      beginPaint(ev);
    });
    canvas.addEventListener("pointermove", (ev) => {
      if (!_drag) return;
      ev?.preventDefault?.();
      extendPaint(ev);
    });
    canvas.addEventListener("pointerup", () => { endPaint(); });
    canvas.addEventListener("pointercancel", () => { endPaint(); });
    canvas.addEventListener("pointerleave", () => { if (_drag) endPaint(); });
  }

  refreshVoidSlice();
  return _host;
}

/** Test/ölçüm: fırça yarıçapını dışarıdan ayarla (kaydırıcı olmadan). */
export function setVoidBrushRadius(radius) {
  _brushRadius = clampBrush(radius);
  const label = nodes().get(VOID_SLICE_IDS.brushLabel);
  if (label) label.textContent = String(_brushRadius);
  return _brushRadius;
}

export function getVoidBrushRadius() {
  return _brushRadius;
}
