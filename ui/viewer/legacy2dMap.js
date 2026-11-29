/**
 * legacy2dMap.js — Legacy3DMAG sol paneli 2D saha haritası (tepeden bakış).
 *
 * Aynı sözleşmeyi paylaşır:
 *   - adım numaraları legacyGridTemplate'in serpantin numarasıdır (1..N, hat
 *     dönüşünde komşu adım),
 *   - tespitler buildLegacyFieldModel sırasıyla #1..N numaralanır (panel kartları),
 *   - hücreye/tespite tıklama, panel listesindeki aynı kartı tetikler → 3D odak.
 *
 * planFrame / buildLegacyPlanModel / hitTestLegacyPlan / zoomLegacyPlanView saf
 * fonksiyonlardır (DOM'a dokunmaz); çizim ve olay bağlama ayrı fonksiyonlardadır.
 */
import { $, state } from "../app/state.js";
import { normalizeLegacyResult } from "./legacyNormalize.js";
import { buildLegacyGridTemplate } from "./legacyGridTemplate.js";
import { selectedDetectionOf, selectedStepOf } from "./legacyTargetSession.js";

export const PLAN_PAD_PX = 22;
export const PLAN_MAX_ZOOM = 8;

export const PLAN_COLORS = {
  frame: "rgba(143,227,174,0.55)",
  cellFill: "rgba(143,227,174,0.06)",
  cellReturnFill: "rgba(121,183,217,0.08)",
  cellEdge: "rgba(143,227,174,0.30)",
  cellReturnEdge: "rgba(121,183,217,0.32)",
  cellHoleEdge: "rgba(160,180,200,0.22)",
  cellSelected: "rgba(255,209,102,0.22)",
  number: "#d9f5e4",
  step: "rgba(255,209,102,0.95)",
  metal: "#e23a3a",
  anomaly: "#f4c875",
  selected: "#ffffff",
  text: "#e8f2f7",
};

const SCALE_STEPS = [0.5, 1, 2, 5, 10, 20, 50];

function numberOf(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Harita dikdörtgenini tuvale oturtan projeksiyon.
 * +Y yukarı büyür (saha operatörü görümü): minYM haritanın ALTında, maxYM üstünde görünür.
 */
export function planFrame({
  widthM,
  depthM,
  originXM = 0,
  originYM = 0,
  canvasW = 0,
  canvasH = 0,
  padPx = PLAN_PAD_PX,
  zoom = 1,
  panX = 0,
  panY = 0,
} = {}) {
  const w = Math.max(0.5, numberOf(widthM, 1));
  const h = Math.max(0.5, numberOf(depthM, 1));
  const cw = Math.max(1, numberOf(canvasW, 1));
  const ch = Math.max(1, numberOf(canvasH, 1));
  const ox = numberOf(originXM, 0);
  const oy = numberOf(originYM, 0);
  const innerW = Math.max(32, cw - padPx * 2);
  const innerH = Math.max(32, ch - padPx * 2);
  const fit = Math.min(innerW / w, innerH / h);
  const scale = fit * Math.max(1, Math.min(PLAN_MAX_ZOOM, numberOf(zoom, 1)));
  const drawnW = w * scale;
  const drawnH = h * scale;
  const left = cw / 2 - drawnW / 2 + numberOf(panX, 0);
  const top = ch / 2 - drawnH / 2 + numberOf(panY, 0);
  return {
    widthM: w,
    depthM: h,
    originXM: ox,
    originYM: oy,
    canvasW: cw,
    canvasH: ch,
    padPx,
    scale,
    fit,
    drawnW,
    drawnH,
    left,
    top,
    toPx(xM, yM) {
      return [left + (numberOf(xM, 0) - ox) * scale, top + (oy + h - numberOf(yM, 0)) * scale];
    },
    toMeter(px, py) {
      return { x: ox + (numberOf(px, 0) - left) / scale, y: oy + h - (numberOf(py, 0) - top) / scale };
    },
  };
}

/**
 * Panel haritasının veri modeli: ızgara hücreleri (serpantin numaralı), ölçülen
 * adımlar ve tespitler — hepsi harita metre koordinatında.
 */
export function buildLegacyPlanModel(result, fieldModel = null, options = {}) {
  const normalized = result?.scanSteps ? result : normalizeLegacyResult(result);
  const widthM = Math.max(0.5, numberOf(
    normalized?.gridWidthM ?? normalized?.meta?.xMeters ?? normalized?.mapSizeM, 4,
  ));
  const depthM = Math.max(0.5, numberOf(
    normalized?.gridDepthM ?? normalized?.meta?.yMeters ?? normalized?.mapDepthM, 5,
  ));
  const originXM = numberOf(normalized?.gridOriginXM, 0);
  const originYM = numberOf(normalized?.gridOriginYM, 0);
  const rows = Math.max(0, Math.floor(numberOf(normalized?.matrixRows, 0)));
  const cols = Math.max(0, Math.floor(numberOf(normalized?.matrixCols, 0)));
  // Adım numaralandırması SABİTTİR (sol-alt = 1): kural tek kaynakta
  // (`legacyGridTemplate.displayStepIndexForCell`), burada seçenek yok.
  const template = rows > 0 && cols > 0
    ? buildLegacyGridTemplate({
      rows,
      cols,
      widthM,
      depthM,
      originXM,
      originYM,
      scanSteps: normalized?.scanSteps || [],
    })
    : null;

  const modelSteps = Array.isArray(fieldModel?.steps) && fieldModel.steps.length
    ? fieldModel.steps.map((entry) => ({
      index: numberOf(entry?.stepIndex, 0),
      xM: numberOf(entry?.raw?.xCenterM, Number.NaN),
      yM: numberOf(entry?.raw?.yCenterM, Number.NaN),
      status: entry?.status || "normal",
      anomalyCount: numberOf(entry?.anomalyCount, 0),
    }))
    : (normalized?.scanSteps || []).map((step, index) => ({
      index: numberOf(step?.index, index + 1),
      xM: numberOf(step?.xCenterM, Number.NaN),
      yM: numberOf(step?.yCenterM, Number.NaN),
      status: "normal",
      anomalyCount: 0,
    }));

  const detections = (Array.isArray(fieldModel?.detections) ? fieldModel.detections : [])
    .map((detection, index) => ({
      id: detection?.detectionId || `legacy-dik-shape-${index + 1}`,
      num: index + 1,
      stepIndex: numberOf(detection?.stepIndex, 0) || null,
      xM: numberOf(detection?.raw?.cx ?? detection?.cx, Number.NaN),
      yM: numberOf(detection?.raw?.cy ?? detection?.cy, Number.NaN),
      kind: String(detection?.raw?.kind || detection?.kind || "").toLowerCase() === "metal" ? "metal" : "anomaly",
      status: detection?.status || "normal",
      confidence: numberOf(detection?.confidence, 0),
      depthTopM: numberOf(detection?.depthTopM, 0),
    }))
    .filter((detection) => Number.isFinite(detection.xM) && Number.isFinite(detection.yM));

  return {
    widthM,
    depthM,
    originXM,
    originYM,
    rows,
    cols,
    cells: Array.isArray(template?.cells) ? template.cells : [],
    steps: modelSteps.filter((step) => Number.isFinite(step.xM) && Number.isFinite(step.yM)),
    detections,
  };
}

/** Tıklama → en yakın tespit (öncelikli) veya adım. Saf; metre koordinatı bekler. */
export function hitTestLegacyPlan(model, xM, yM, options = {}) {
  const tolM = Math.max(0.05, numberOf(options.tolM, 0.4));
  const x = numberOf(xM, Number.NaN);
  const y = numberOf(yM, Number.NaN);
  if (!model || !Number.isFinite(x) || !Number.isFinite(y)) return null;

  let best = null;
  let bestD = Infinity;
  for (const detection of model.detections || []) {
    const d = Math.hypot(x - detection.xM, y - detection.yM);
    if (d < bestD) {
      bestD = d;
      best = { type: "detection", id: detection.id, stepIndex: detection.stepIndex, kind: detection.kind, distanceM: d };
    }
  }
  if (best && bestD <= tolM) return best;

  for (const step of model.steps || []) {
    const d = Math.hypot(x - step.xM, y - step.yM);
    if (d < bestD) {
      bestD = d;
      best = { type: "step", id: null, stepIndex: step.index, kind: "step", distanceM: d };
    }
  }
  if (best && bestD <= tolM) return best;

  for (const cell of model.cells || []) {
    if (cell.hole) continue;
    if (x >= cell.minXM && x <= cell.maxXM && y >= cell.minYM && y <= cell.maxYM) {
      return { type: "step", id: null, stepIndex: cell.stepIndex, kind: "step", distanceM: 0 };
    }
  }
  return null;
}

/** Görünüm durumunu (zoom + pan) sınırlar: harita ekrandan kaçmaz. */
export function clampLegacyPlanView(view = {}, options = {}) {
  const scale = Math.max(1, Math.min(PLAN_MAX_ZOOM, numberOf(view.scale, 1)));
  const widthM = Math.max(0.5, numberOf(options.widthM, 1));
  const depthM = Math.max(0.5, numberOf(options.depthM, 1));
  const canvasW = Math.max(1, numberOf(options.canvasW, 1));
  const canvasH = Math.max(1, numberOf(options.canvasH, 1));
  const padPx = numberOf(options.padPx, PLAN_PAD_PX);
  const fit = Math.min(
    Math.max(32, canvasW - padPx * 2) / widthM,
    Math.max(32, canvasH - padPx * 2) / depthM,
  );
  const maxPanX = (widthM * fit * scale) / 2;
  const maxPanY = (depthM * fit * scale) / 2;
  return {
    scale,
    x: Math.max(-maxPanX, Math.min(maxPanX, numberOf(view.x, 0))),
    y: Math.max(-maxPanY, Math.min(maxPanY, numberOf(view.y, 0))),
  };
}

/** İmleç merkezli zoom: imlecin altındaki metre noktası yerinde kalır. */
export function zoomLegacyPlanView(view = {}, options = {}) {
  const factor = numberOf(options.factor, 1) || 1;
  const canvasW = Math.max(1, numberOf(options.canvasW, 1));
  const canvasH = Math.max(1, numberOf(options.canvasH, 1));
  const padPx = numberOf(options.padPx, PLAN_PAD_PX);
  const model = options.model || {};
  const geometry = {
    widthM: model.widthM,
    depthM: model.depthM,
    originXM: model.originXM,
    originYM: model.originYM,
    canvasW,
    canvasH,
    padPx,
  };
  const current = clampLegacyPlanView(view, { ...geometry, widthM: geometry.widthM, depthM: geometry.depthM });
  const nextScale = Math.max(1, Math.min(PLAN_MAX_ZOOM, current.scale * factor));
  if (nextScale === current.scale) return current;

  const before = planFrame({ ...geometry, zoom: current.scale, panX: current.x, panY: current.y });
  const anchor = before.toMeter(numberOf(options.px, canvasW / 2), numberOf(options.py, canvasH / 2));
  const after = planFrame({ ...geometry, zoom: nextScale });
  const wantLeft = numberOf(options.px, canvasW / 2) - (anchor.x - after.originXM) * after.scale;
  const wantTop = numberOf(options.py, canvasH / 2) - (after.originYM + after.depthM - anchor.y) * after.scale;
  const x = wantLeft - (canvasW / 2 - after.drawnW / 2);
  const y = wantTop - (canvasH / 2 - after.drawnH / 2);
  return clampLegacyPlanView({ scale: nextScale, x, y }, geometry);
}

function detectionLabel(detection) {
  const kind = detection.kind === "metal" ? "Metal" : "Anomali";
  const step = detection.stepIndex ? ` · Adım ${detection.stepIndex}` : "";
  const depth = detection.depthTopM > 0 ? ` · ${detection.depthTopM.toFixed(1)} m` : "";
  return `${kind} ${detection.num}${step}${depth}`;
}

/** Canvas'a plan çizimi. */
export function paintLegacyPlan(canvas, model, options = {}) {
  if (!canvas || !model) return null;
  const layers = { grid: true, numbers: true, steps: true, detections: true, ...(options.layers || {}) };
  const cssW = Math.max(80, numberOf(options.cssW, canvas.clientWidth || 280));
  const cssH = Math.max(80, numberOf(options.cssH, canvas.clientHeight || Math.round(cssW * model.depthM / model.widthM)));
  const dpr = Math.max(1, Math.min(2, numberOf(options.dpr, 1)));
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const view = options.view || {};
  const frame = planFrame({
    widthM: model.widthM,
    depthM: model.depthM,
    originXM: model.originXM,
    originYM: model.originYM,
    canvasW: cssW,
    canvasH: cssH,
    zoom: view.scale,
    panX: view.x,
    panY: view.y,
  });
  const selectedStep = numberOf(options.selectedStep, 0) || null;
  const selectedDetectionId = options.selectedDetectionId || null;

  ctx.fillStyle = "rgba(6,10,14,0.55)";
  ctx.fillRect(frame.left, frame.top, frame.drawnW, frame.drawnH);

  if (layers.grid && model.cells.length) {
    model.cells.forEach((cell) => {
      const isReturn = cell.direction === "return";
      const hole = Boolean(cell.hole);
      const [x0, y0] = frame.toPx(cell.minXM, cell.minYM);
      const [x1, y1] = frame.toPx(cell.maxXM, cell.maxYM);
      const w = x1 - x0;
      const h = y1 - y0;
      const active = !hole && cell.stepIndex === selectedStep;
      // Boş hücre (ölçüm yok) doldurulmaz ve NUMARALANMAZ: numara yazmak
      // ölçülmemiş bir adımı varmış gibi gösterirdi.
      ctx.fillStyle = hole
        ? "transparent"
        : active ? PLAN_COLORS.cellSelected : isReturn ? PLAN_COLORS.cellReturnFill : PLAN_COLORS.cellFill;
      if (!hole) ctx.fillRect(x0, y0, w, h);
      ctx.save();
      if (hole) ctx.setLineDash([3, 3]);
      ctx.strokeStyle = hole ? PLAN_COLORS.cellHoleEdge : isReturn ? PLAN_COLORS.cellReturnEdge : PLAN_COLORS.cellEdge;
      ctx.lineWidth = active ? 2 : 1;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
      ctx.restore();

      if (hole || !layers.numbers) return;
      const fontSize = Math.max(8, Math.min(13, Math.min(w, h) * 0.42));
      const full = w >= 58;
      ctx.save();
      ctx.font = `${active ? "bold " : ""}${fontSize}px 'Segoe UI', sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = active ? "#ffe6a1" : PLAN_COLORS.number;
      ctx.fillText(full ? `Adım ${cell.stepIndex}` : String(cell.stepIndex), x0 + w / 2, y0 + h / 2);
      ctx.restore();
    });
  }

  if (layers.steps) {
    model.steps.forEach((step) => {
      const [px, py] = frame.toPx(step.xM, step.yM);
      if (px < frame.left - 2 || px > frame.left + frame.drawnW + 2 || py < frame.top - 2 || py > frame.top + frame.drawnH + 2) return;
      const active = step.index === selectedStep && !model.cells.length;
      ctx.beginPath();
      ctx.arc(px, py, active ? 6 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = active ? PLAN_COLORS.selected : PLAN_COLORS.step;
      ctx.fill();
      if (!model.cells.length) {
        ctx.save();
        ctx.font = "bold 9px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillStyle = PLAN_COLORS.step;
        ctx.fillText(`Adım ${step.index}`, px, py - 5);
        ctx.restore();
      }
    });
  }

  if (layers.detections) {
    model.detections.forEach((detection) => {
      const [px, py] = frame.toPx(detection.xM, detection.yM);
      const active = detection.id === selectedDetectionId;
      const color = detection.kind === "metal" ? PLAN_COLORS.metal : PLAN_COLORS.anomaly;
      const r = (detection.kind === "metal" ? 8 : 7) + Math.max(0, Math.min(4, detection.confidence * 4));
      if (active) {
        ctx.beginPath();
        ctx.arc(px, py, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = PLAN_COLORS.selected;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = active ? 3 : 2.2;
      ctx.stroke();
      ctx.save();
      ctx.font = "bold 9px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      ctx.fillText(String(detection.num), px, py + 0.5);
      if (active) {
        const text = detectionLabel(detection);
        ctx.font = "bold 10px 'Segoe UI', sans-serif";
        const tw = ctx.measureText(text).width;
        const bx = Math.min(Math.max(px + r + 6, frame.left + 2), frame.left + frame.drawnW - tw - 8);
        const by = Math.min(Math.max(py - 8, frame.top + 2), frame.top + frame.drawnH - 16);
        ctx.fillStyle = "rgba(6,10,14,0.88)";
        ctx.fillRect(bx - 3, by - 2, tw + 8, 15);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - 3, by - 2, tw + 8, 15);
        ctx.fillStyle = PLAN_COLORS.text;
        ctx.textAlign = "left";
        ctx.fillText(text, bx + 1, by + 6);
      }
      ctx.restore();
    });
  }

  ctx.strokeStyle = PLAN_COLORS.frame;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(frame.left - 0.5, frame.top - 0.5, frame.drawnW + 1, frame.drawnH + 1);

  // Ölçek cetveli — harita genişliğinin %40'ını geçmeyen en büyük yuvarlak metre.
  const barM = SCALE_STEPS.filter((m) => m * frame.scale <= frame.drawnW * 0.4).pop() || SCALE_STEPS[0];
  const barPx = barM * frame.scale;
  const barY = frame.top + frame.drawnH + 12;
  ctx.save();
  ctx.strokeStyle = PLAN_COLORS.text;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(frame.left, barY);
  ctx.lineTo(frame.left + barPx, barY);
  ctx.moveTo(frame.left, barY - 4);
  ctx.lineTo(frame.left, barY + 4);
  ctx.moveTo(frame.left + barPx, barY - 4);
  ctx.lineTo(frame.left + barPx, barY + 4);
  ctx.stroke();
  ctx.font = "9px 'Segoe UI', sans-serif";
  ctx.fillStyle = PLAN_COLORS.text;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`${barM} m`, frame.left + barPx + 5, barY);
  ctx.restore();

  return frame;
}

function planKeyOf(model, result) {
  const fingerprint = result?.fingerprint || state.legacyDikFileName || "";
  return `${fingerprint}|${model.widthM}x${model.depthM}|${model.rows}x${model.cols}|${model.steps.length}|${model.detections.length}`;
}

/** Panel kartını günceller; veri yoksa kartı gizler. */
export function renderLegacy2dMapCard() {
  const card = $("legacy-2d-map-card");
  const canvas = $("legacy-2d-map");
  if (!card || !canvas) return null;
  const result = state.legacyDikResult;
  const model = result
    ? buildLegacyPlanModel(result, state.legacyFieldModel)
    : null;
  const hasData = !!model && (model.steps.length > 0 || model.cells.length > 0 || model.detections.length > 0);
  card.hidden = !hasData;
  if (!hasData) {
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.width = 0;
    canvas.height = 0;
    state.legacy2dMapModel = null;
    return null;
  }

  const key = planKeyOf(model, result);
  if (state.legacy2dMapKey !== key) {
    state.legacy2dMapKey = key;
    state.legacy2dMapView = { scale: 1, x: 0, y: 0 };
  }
  state.legacy2dMapModel = model;

  canvas.style.aspectRatio = `${model.widthM} / ${model.depthM}`;
  const cssW = Math.max(80, canvas.clientWidth || 280);
  const cssH = Math.max(80, canvas.clientHeight || Math.round(cssW * model.depthM / model.widthM));
  state.legacy2dMapView = clampLegacyPlanView(state.legacy2dMapView, {
    widthM: model.widthM, depthM: model.depthM, canvasW: cssW, canvasH: cssH,
  });
  paintLegacyPlan(canvas, model, {
    layers: state.legacy2dMapLayers,
    view: state.legacy2dMapView,
    selectedStep: selectedStepOf(state.legacyTargetSession),
    selectedDetectionId: selectedDetectionOf(state.legacyTargetSession),
    cssW,
    cssH,
    dpr: typeof window === "undefined" ? 1 : window.devicePixelRatio || 1,
  });

  const meta = $("legacy-2d-map-meta");
  if (meta) {
    meta.textContent = `${model.widthM.toFixed(1)}×${model.depthM.toFixed(1)} m · ${model.steps.length} adım · ${model.detections.length} tespit`;
  }
  return model;
}

/**
 * Kart olaylarını bağlar: katman çipleri, zoom/pan, tıklama → adım/tespit seçimi.
 * @param {{ onSelectStep?: (n:number)=>void, onSelectDetection?: (id:string)=>void }} handlers
 */
export function bindLegacy2dMap({ onSelectStep, onSelectDetection } = {}) {
  const card = $("legacy-2d-map-card");
  const canvas = $("legacy-2d-map");
  if (!card || !canvas) return;
  if (!state.legacy2dMapLayers) {
    state.legacy2dMapLayers = { grid: true, numbers: true, steps: true, detections: true };
  }
  if (!state.legacy2dMapView) state.legacy2dMapView = { scale: 1, x: 0, y: 0 };

  /** Tuvalin CSS ölçüsü + model geometrisi (zoom/pan çözümleri için). */
  const planGeometry = () => {
    const model = state.legacy2dMapModel;
    const canvasW = Math.max(80, canvas.clientWidth || 280);
    const canvasH = Math.max(80, canvas.clientHeight || 200);
    return {
      model,
      canvasW,
      canvasH,
      widthM: model?.widthM ?? 1,
      depthM: model?.depthM ?? 1,
    };
  };

  card.querySelectorAll(".legacy-map-chip").forEach((chip) => {
    const key = chip.dataset.mapLayer;
    if (!key) return;
    if (!state.legacy2dMapLayers[key]) state.legacy2dMapLayers[key] = true;
    chip.setAttribute("aria-pressed", String(state.legacy2dMapLayers[key] !== false));
    chip.addEventListener("click", () => {
      state.legacy2dMapLayers[key] = state.legacy2dMapLayers[key] === false;
      chip.setAttribute("aria-pressed", String(state.legacy2dMapLayers[key] !== false));
      renderLegacy2dMapCard();
    });
  });

  $("legacy-2d-map-fit")?.addEventListener("click", () => {
    state.legacy2dMapView = { scale: 1, x: 0, y: 0 };
    renderLegacy2dMapCard();
  });

  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startPan = { x: 0, y: 0 };

  canvas.addEventListener("wheel", (event) => {
    if (!state.legacy2dMapModel) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    state.legacy2dMapView = zoomLegacyPlanView(state.legacy2dMapView, {
      ...planGeometry(),
      factor: event.deltaY < 0 ? 1.18 : 1 / 1.18,
      px: event.clientX - rect.left,
      py: event.clientY - rect.top,
    });
    renderLegacy2dMapCard();
  }, { passive: false });

  canvas.addEventListener("pointerdown", (event) => {
    dragging = true;
    moved = false;
    startX = event.clientX;
    startY = event.clientY;
    startPan = { ...state.legacy2dMapView };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
    state.legacy2dMapView = clampLegacyPlanView(
      { scale: startPan.scale, x: startPan.x + dx, y: startPan.y + dy },
      planGeometry(),
    );
    renderLegacy2dMapCard();
  });

  const endDrag = (event) => {
    if (!dragging) return;
    dragging = false;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  canvas.addEventListener("dblclick", () => {
    state.legacy2dMapView = { scale: 1, x: 0, y: 0 };
    renderLegacy2dMapCard();
  });

  canvas.addEventListener("click", (event) => {
    if (moved) {
      // Sürükleme sonrası tıklama bastırılır (yanlış seçim olmasın).
      moved = false;
      return;
    }
    const model = state.legacy2dMapModel;
    if (!model) return;
    const { canvasW, canvasH } = planGeometry();
    const rect = canvas.getBoundingClientRect();
    const frame = planFrame({
      widthM: model.widthM, depthM: model.depthM,
      originXM: model.originXM, originYM: model.originYM,
      canvasW, canvasH,
      zoom: state.legacy2dMapView?.scale, panX: state.legacy2dMapView?.x, panY: state.legacy2dMapView?.y,
    });
    const meter = frame.toMeter(event.clientX - rect.left, event.clientY - rect.top);
    // Tolerans ekranda ~12 px: yakınlaştıkça metre cinsinden küçülür.
    const tolM = Math.max(0.15, Math.min(3, 12 / frame.scale));
    const hit = hitTestLegacyPlan(model, meter.x, meter.y, { tolM });
    if (!hit) return;
    if (hit.type === "detection" && hit.id) {
      onSelectDetection?.(hit.id);
    } else if (hit.stepIndex) {
      onSelectStep?.(hit.stepIndex);
    }
    renderLegacy2dMapCard();
  });

  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => renderLegacy2dMapCard());
    observer.observe(card);
    state.legacy2dMapObserver = observer;
  }

  window.addEventListener("votex:selection-change", () => renderLegacy2dMapCard());
}
