/**
 * legacyPassPreviewPanel.js — geçiş önizlemesinin DOM yuvası (panel yalnız çağırır).
 *
 * Yuvayı bu modül basar/temizler; karar (onay/iptal) panelin bekleyen Promise'ine
 * `decide(boolean)` ile iletilir. Önizleme metni/çizimi
 * `ui/viewer/legacyPassPreview.js`ten gelir — panelde ikinci bir çizim kuralı
 * ya da metin yazılmaz.
 *
 * Düzenleme: sınır tutamakları SVG içinde sürüklenir; en yakın nokta ve izin
 * verilen indeks aralığı `ui/viewer/legacyPassEdit.js`ten okunur (tek kural).
 * Bu modül yalnız olayı çözer ve `edit.onMove/onMerge/onSplit/onReset`
 * çağırır; aralık matematiği burada YOKTUR.
 */

import { boundaryDragRange, nearestPointIndex } from "../viewer/legacyPassEdit.js";
import { passEditMarkup, passPreviewMarkup } from "../viewer/legacyPassPreview.js";

export const LEGACY_PASS_PREVIEW_IDS = Object.freeze({
  box: "legacy-pass-preview",
  svg: "legacy-pass-preview-svg",
  detail: "legacy-pass-preview-detail",
  warning: "legacy-pass-preview-warning",
  hint: "legacy-pass-preview-hint",
  controls: "legacy-pass-preview-controls",
  confirm: "btn-legacy-pass-confirm",
  cancel: "btn-legacy-pass-cancel",
});

/**
 * Önizlemeyi yuvaya bas ve görünür yap.
 * @param {Object} model — `buildPassPreview` çıktısı
 * @param {{get?:(id:string)=>any}} [host]
 * @returns {boolean} yuva bulundu mu
 */
export function renderLegacyPassPreview(model, { get } = {}) {
  const box = get?.(LEGACY_PASS_PREVIEW_IDS.box);
  if (!box) return false;
  const svg = get(LEGACY_PASS_PREVIEW_IDS.svg);
  if (svg) {
    const viewBox = `0 0 ${Number(model?.width) || 0} ${Number(model?.height) || 0}`;
    svg.setAttribute?.("viewBox", viewBox);
    svg.innerHTML = passPreviewMarkup(model);
  }
  const detail = get(LEGACY_PASS_PREVIEW_IDS.detail);
  if (detail) detail.textContent = String(model?.detail || "");
  // Neden satırları ÖLÇÜLEN sayılarla: yuva yoksa basım sessizce geçer.
  const warning = get(LEGACY_PASS_PREVIEW_IDS.warning);
  if (warning) {
    const lines = Array.isArray(model?.warning?.lines) ? model.warning.lines : [];
    warning.textContent = lines.length
      ? `⚠ ${String(model.warning.title || "")}\n${lines.join("\n")}`.trim()
      : "";
    warning.hidden = lines.length === 0;
  }
  const controls = get(LEGACY_PASS_PREVIEW_IDS.controls);
  if (controls) {
    controls.innerHTML = passEditMarkup(model);
    controls.hidden = !controls.innerHTML;
  }
  const hint = get(LEGACY_PASS_PREVIEW_IDS.hint);
  if (hint) {
    hint.textContent = model?.empty
      ? ""
      : [
        model?.extentText ? `Tarama alanı ${model.extentText}` : "",
        `${Number(model?.pointCount) || 0} nokta`,
      ].filter(Boolean).join(" · ");
  }
  box.hidden = false;
  return true;
}

/** Önizlemeyi gizle ve yuvaları boşalt. */
export function clearLegacyPassPreview({ get } = {}) {
  const box = get?.(LEGACY_PASS_PREVIEW_IDS.box);
  if (!box) return false;
  box.hidden = true;
  const svg = get(LEGACY_PASS_PREVIEW_IDS.svg);
  if (svg) svg.innerHTML = "";
  const detail = get(LEGACY_PASS_PREVIEW_IDS.detail);
  if (detail) detail.textContent = "";
  const warning = get(LEGACY_PASS_PREVIEW_IDS.warning);
  if (warning) {
    warning.textContent = "";
    warning.hidden = true;
  }
  const controls = get(LEGACY_PASS_PREVIEW_IDS.controls);
  if (controls) {
    controls.innerHTML = "";
    controls.hidden = true;
  }
  const hint = get(LEGACY_PASS_PREVIEW_IDS.hint);
  if (hint) hint.textContent = "";
  return true;
}

/** İşaretçi konumunu SVG viewBox koordinatına çevir (kutunun ölçüsü yoksa null). */
function pointerToViewBox(svg, model, event) {
  const rect = svg?.getBoundingClientRect?.();
  const width = Number(model?.width);
  const height = Number(model?.height);
  if (!rect || !(rect.width > 0) || !(rect.height > 0) || !(width > 0) || !(height > 0)) return null;
  const x = ((Number(event?.clientX) - rect.left) / rect.width) * width;
  const y = ((Number(event?.clientY) - rect.top) / rect.height) * height;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/**
 * Onay/iptal düğmelerini ve düzenleme hareketlerini bağla.
 * `decide(true)` = analiz başlasın, `decide(false)` = analiz BAŞLAMASIN.
 *
 * `edit` (opsiyonel): `{ model:()=>model, onMove(ordinal,index), onMerge(ordinal),
 * onSplit(passIndex), onReset() }`. `model()` en güncel önizleme modelini verir;
 * sürüklemede hedef indeks `nearestPointIndex` ile o modelden çözülür.
 */
export function bindLegacyPassPreview({ get, decide, edit } = {}) {
  const confirm = get?.(LEGACY_PASS_PREVIEW_IDS.confirm);
  const cancel = get?.(LEGACY_PASS_PREVIEW_IDS.cancel);
  if (!confirm || !cancel) return false;
  confirm.addEventListener("click", () => decide?.(true));
  cancel.addEventListener("click", () => decide?.(false));

  const controls = get?.(LEGACY_PASS_PREVIEW_IDS.controls);
  if (controls) {
    controls.addEventListener("click", (event) => {
      const target = event?.target?.closest?.("[data-pass-merge],[data-pass-split],[data-pass-reset]");
      if (!target || target.disabled) return;
      const merge = target.getAttribute?.("data-pass-merge");
      const split = target.getAttribute?.("data-pass-split");
      const reset = target.getAttribute?.("data-pass-reset");
      if (merge != null && merge !== "") edit?.onMerge?.(Number(merge));
      else if (split != null && split !== "") edit?.onSplit?.(Number(split));
      else if (reset != null && reset !== "") edit?.onReset?.();
    });
  }

  const svg = get?.(LEGACY_PASS_PREVIEW_IDS.svg);
  if (svg) {
    let dragging = null;
    svg.addEventListener("pointerdown", (event) => {
      const handle = event?.target?.closest?.("[data-boundary]");
      if (!handle) return;
      const ordinal = Number(handle.getAttribute?.("data-boundary"));
      if (!Number.isFinite(ordinal)) return;
      event.preventDefault?.();
      dragging = ordinal;
      svg.setPointerCapture?.(event.pointerId);
    });
    svg.addEventListener("pointermove", (event) => {
      if (dragging == null) return;
      const model = edit?.model?.();
      if (!model) return;
      const position = pointerToViewBox(svg, model, event);
      if (!position) return;
      const range = boundaryDragRange(model.boundaries, dragging, model.points?.length);
      if (!range) return;
      const index = nearestPointIndex(model.points, position.x, position.y, range);
      if (index != null) edit?.onMove?.(dragging, index);
    });
    const endDrag = () => {
      dragging = null;
    };
    svg.addEventListener("pointerup", endDrag);
    svg.addEventListener("pointercancel", endDrag);
  }
  return true;
}
