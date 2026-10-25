/**
 * previewZoom.js — 2D önizleme haritası yakınlaştırma + kaydırma (pan).
 *
 * Tüm görsel içerik (#preview-zoom katmanı) tek bir CSS transform ile
 * ölçeklenir; bu sayede:
 *   - img.getBoundingClientRect() tabanlı ölçüm yapan cetvel/not koordinatları
 *     (görsel dikdörtgen üzerinden) bozulmadan çalışır,
 *   - canvas bitmap'leri tekrar boyanmadan yeniden ölçeklenir (ucuz kompozit).
 *
 * Sürükle-kaydır yalnızca zoom açıkken (scale > 1) devreye girer; cetvel veya
 * not modu etkinken tamamen devre dışıdır (ölçüm/not tıklamaları çakışmaz).
 * Sürükleme sonrası gelen click olayı, not modunun yanlışlıkla pin bırakmasını
 * önlemek için ilk click dinleyicisinde bastırılır.
 */
import { $, state } from "../app/state.js";
import { isAnnotationMode } from "./annotations.js";
import { isRulerEnabled } from "./mapRuler.js";
import { focusStructure } from "../viewer/labels.js";
import { buildMarkList, hitTestMark } from "./previewMarkModel.js";

const MIN_SCALE = 1;
const MAX_SCALE = 6;
const WHEEL_STEP = 1.25;
const BUTTON_STEP = 1.4;
const DRAG_PX = 5;
const HIT_PX = 22;

let transform = { scale: 1, tx: 0, ty: 0 };
let bound = false;
let suppressClick = false;
let panning = null;

export function getPreviewZoom() {
  return { ...transform };
}

/* ── Saf matematik (test edilebilir; DOM yok) ───────────────────────────── */

export function clampScale(s, min = MIN_SCALE, max = MAX_SCALE) {
  if (!Number.isFinite(s)) return min;
  return Math.min(max, Math.max(min, s));
}

/** (px,py) noktası ekranda sabit kalacak şekilde transformu günceller. */
export function zoomAtPoint(scale, tx, ty, px, py, nextScale) {
  const k = nextScale / scale;
  return {
    scale: nextScale,
    tx: px - (px - tx) * k,
    ty: py - (py - ty) * k,
  };
}

/**
 * Görüntü her zaman görünür kalsın diye çeviriyi sınırlar.
 * box: img taban (ölçeklenmemiş) kutusu — {x,y,w,h}, katman koordinatlarında.
 * scale === 1 dönüşte kimlik (0,0) zorlanır.
 */
export function clampPan(tx, ty, scale, box, viewW, viewH, margin = 48) {
  if (scale <= 1 + 1e-9) return { tx: 0, ty: 0 };
  const m = Math.min(margin, viewW / 4, viewH / 4);
  const axis = (t, origin, size, view) => {
    const min = m - scale * (origin + size); // sağ kenar view içinde kalsın
    const max = view - m - scale * origin; // sol kenar view içinde kalsın
    if (min > max) return (min + max) / 2;
    return Math.min(max, Math.max(min, t));
  };
  return {
    tx: axis(tx, box.x, box.w, viewW),
    ty: axis(ty, box.y, box.h, viewH),
  };
}

export function resetTransform() {
  return { scale: 1, tx: 0, ty: 0 };
}

/* ── DOM bağlama ────────────────────────────────────────────────────────── */

function imageVisible() {
  return !!$("preview")?.classList.contains("visible");
}

function updateCursor() {
  const wrap = $("preview-wrap");
  if (!wrap) return;
  const pannable = transform.scale > 1.001 && !isAnnotationMode() && !isRulerEnabled() && imageVisible();
  wrap.classList.toggle("zoom-pannable", pannable && !panning);
  wrap.classList.toggle("zoom-panning", !!panning);
}

function applyTransform() {
  const layer = $("preview-zoom");
  if (layer) {
    layer.style.transform = `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`;
  }
  const level = $("pv-zoom-level");
  if (level) level.textContent = `%${Math.round(transform.scale * 100)}`;
  updateCursor();
}

function clampAndApply() {
  const layer = $("preview-zoom");
  const img = $("preview");
  if (layer && img && img.offsetWidth > 0) {
    const box = { x: img.offsetLeft, y: img.offsetTop, w: img.offsetWidth, h: img.offsetHeight };
    const c = clampPan(transform.tx, transform.ty, transform.scale, box, layer.clientWidth, layer.clientHeight);
    transform.tx = c.tx;
    transform.ty = c.ty;
  }
  applyTransform();
}

function setZoom(nextScale, px, py) {
  const next = clampScale(nextScale);
  transform = zoomAtPoint(transform.scale, transform.tx, transform.ty, px, py, next);
  clampAndApply();
}

function zoomFromCenter(factor) {
  const layer = $("preview-zoom");
  const w = layer?.clientWidth || $("preview-wrap")?.clientWidth || 0;
  const h = layer?.clientHeight || $("preview-wrap")?.clientHeight || 0;
  setZoom(transform.scale * factor, w / 2, h / 2);
}

function resetZoom() {
  transform = resetTransform();
  applyTransform();
}

/** Sürükleme sonunda gelen click'i annotations/focus'tan gizle. */
function onClickCapture(e) {
  if (suppressClick) {
    suppressClick = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }
}

function onStructureClick(e) {
  if (isAnnotationMode() || isRulerEnabled()) return;
  if (e.target?.closest?.("#preview-zoom-bar, .annotation-popup, #preview-layers")) return;
  const img = $("preview");
  if (!img || !img.classList.contains("visible") || !state.surfaceState) return;
  const rect = img.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return;
  const nx = (e.clientX - rect.left) / rect.width;
  const ny = (e.clientY - rect.top) / rect.height;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
  const marks = buildMarkList(state.surfaceState, {
    displayConfidencePercent: state.displayConfidencePercent,
    symmetryPercent: state.symmetryPercent,
  });
  const hit = hitTestMark(marks, nx, ny, HIT_PX / rect.width, rect.width / rect.height);
  if (!hit?.focusId) return;

  focusStructure(hit.focusId);
  // 3D henüz kurulmadıysa focusStructure erken döner; kart yine de vurgulanır.
  const card = document.querySelector(`.structure-card[data-focus-id="${hit.focusId}"]`);
  if (card && state.selectedStructureId !== hit.focusId) {
    document.querySelectorAll(".structure-card").forEach((el) => {
      el.classList.toggle("active", el === card);
    });
    window.dispatchEvent(new CustomEvent("votex:selection-change", { detail: { id: hit.focusId } }));
  }
  card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

export function bindPreviewZoom() {
  if (bound) return;
  const wrap = $("preview-wrap");
  if (!wrap) return;
  bound = true;

  // Sıra önemli: bu iki dinleyici bindAnnotations'tan ÖNCE kaydedilir.
  wrap.addEventListener("click", onClickCapture, true);
  wrap.addEventListener("click", onStructureClick);

  wrap.addEventListener("wheel", (e) => {
    if (!imageVisible()) return;
    e.preventDefault();
    const rect = wrap.getBoundingClientRect();
    setZoom(
      transform.scale * (e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP),
      e.clientX - rect.left,
      e.clientY - rect.top
    );
  }, { passive: false });

  wrap.addEventListener("dblclick", (e) => {
    if (isAnnotationMode()) return;
    if (e.target?.closest?.("#preview-zoom-bar")) return;
    if (transform.scale !== 1) resetZoom();
  });

  wrap.addEventListener("pointerdown", (e) => {
    // Önceki sürüklemeden bayat bir suppress kaldıysa tıklamayı yutmasın
    suppressClick = false;
    if (e.button !== 0 || transform.scale <= 1.001) return;
    if (isAnnotationMode() || isRulerEnabled()) return;
    if (e.target?.closest?.("#preview-zoom-bar, .annotation-popup, #preview-layers")) return;
    if (!imageVisible()) return;
    panning = { x: e.clientX, y: e.clientY, tx: transform.tx, ty: transform.ty, moved: 0 };
    try { wrap.setPointerCapture(e.pointerId); } catch { /* yoksay */ }
    updateCursor();
  });

  wrap.addEventListener("pointermove", (e) => {
    if (!panning) return;
    transform.tx = panning.tx + (e.clientX - panning.x);
    transform.ty = panning.ty + (e.clientY - panning.y);
    panning.moved = Math.max(
      panning.moved,
      Math.hypot(e.clientX - panning.x, e.clientY - panning.y)
    );
    clampAndApply();
  });

  const endPan = (e) => {
    if (!panning) return;
    const dragged = panning.moved > DRAG_PX;
    panning = null;
    if (dragged) suppressClick = true;
    try { wrap.releasePointerCapture(e.pointerId); } catch { /* yoksay */ }
    updateCursor();
  };
  wrap.addEventListener("pointerup", endPan);
  wrap.addEventListener("pointercancel", endPan);
  wrap.addEventListener("pointerenter", updateCursor);

  $("pv-zoom-in")?.addEventListener("click", () => zoomFromCenter(BUTTON_STEP));
  $("pv-zoom-out")?.addEventListener("click", () => zoomFromCenter(1 / BUTTON_STEP));
  $("pv-zoom-reset")?.addEventListener("click", resetZoom);

  applyTransform();
}
