/**
 * scaleBar.js — ÖLÇÜM ÇUBUĞU (dikey renk skalası + sayılar) — DOM yazıcısı.
 *
 * Cihazın ekranındaki sol kenar çubuğunun karşılığı. Model `signedScale`ten
 * gelir; bu dosya **karar vermez**, yalnız basar: renk geçişi `scale.gradient()`,
 * sayılar `scale.ticks`, sıfır çizgisi `scale.zeroFrac`. Böylece çubuk ile
 * haritanın pikselleri aynı fonksiyonu okur.
 *
 * Ölçüm yoksa çubuk ÇİZİLMEZ; sebep yazılır (`scale.reason`). Tek değer varsa
 * `signedScale` ölçeği çevresine açar ve sebebi künyeye koyar.
 */

/**
 * Çubuğun saf modeli (DOM'suz) — test edilebilir.
 *
 * @param {ReturnType<import("../hybrid/signedScale.js").signedScale>|null} scale
 * @param {{title?:string}} [options]
 * @returns {{ok:boolean, reason:string|null, title:string,
 *   gradient:string, zeroPercent:number|null,
 *   ticks:Array<{text:string, percent:number, zero:boolean}>}}
 */
export function scaleBarModel(scale, { title = "ölçüm" } = {}) {
  if (!scale || scale.ok !== true) {
    return {
      ok: false,
      reason: String(scale?.reason || "ölçüm yok — ölçek çizilmedi"),
      title: String(title || "ölçüm"),
      gradient: "transparent",
      zeroPercent: null,
      ticks: [],
    };
  }
  const ticks = (Array.isArray(scale.ticks) ? scale.ticks : []).map((tick) => ({
    text: String(tick.text ?? ""),
    percent: Number(tick.percent),
    zero: Math.abs(Number(tick.value)) < 1e-9,
  }));
  return {
    ok: true,
    reason: null,
    title: String(title || "ölçüm"),
    gradient: scale.gradient(),
    // Sıfır çizgisi YALNIZ aralık sıfırı içeriyorsa çizilir (hepsi pozitifse
    // barın altında/üstünde bir "0" uydurulmaz).
    zeroPercent: scale.min <= 0 && scale.max >= 0 ? scale.zeroFrac * 100 : null,
    ticks,
  };
}

/**
 * Çubuğu elementin içine yaz.
 *
 * @param {HTMLElement|null} el — çubuk yuvası (`#live-plan-scale`)
 * @param {ReturnType<import("../hybrid/signedScale.js").signedScale>|null} scale
 * @param {{title?:string, ariaEmpty?:string}} [options]
 * @returns {ReturnType<typeof scaleBarModel>|null} — yuva yoksa null
 */
export function renderScaleBar(el, scale, options = {}) {
  if (!el) return null;
  const model = scaleBarModel(scale, options);
  el.textContent = "";
  el.dataset.state = model.ok ? "ok" : "empty";
  el.setAttribute?.("aria-label", model.ok ? `${model.title} ölçeği` : model.reason);
  if (!model.ok) {
    const empty = document.createElement("div");
    empty.className = "scale-empty";
    empty.textContent = model.reason;
    el.appendChild(empty);
    return model;
  }
  const strip = document.createElement("div");
  strip.className = "scale-strip";
  strip.style.background = model.gradient;
  strip.setAttribute?.("title", model.title);
  el.appendChild(strip);

  const ticks = document.createElement("div");
  ticks.className = "scale-ticks";
  for (const tick of model.ticks) {
    const row = document.createElement("span");
    row.className = tick.zero ? "scale-tick scale-tick-zero" : "scale-tick";
    row.style.bottom = `${tick.percent}%`;
    row.textContent = tick.text;
    ticks.appendChild(row);
  }
  el.appendChild(ticks);

  if (model.zeroPercent !== null) {
    const zero = document.createElement("div");
    zero.className = "scale-zero";
    zero.style.bottom = `${model.zeroPercent}%`;
    zero.setAttribute?.("title", "0");
    el.appendChild(zero);
  }
  return model;
}
