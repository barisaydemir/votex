/**
 * liveSeriesView.js — |B| TEK HAT çizimi (konum reddedilen kayıtlar).
 *
 * Konum yoksa harita çizilmez (uydurma yok), ama ölçülen |B| gösterilir:
 * yatay eksen ÖLÇÜM SIRASI, dikey eksen ölçülen |B|. Renk ve sayılar
 * `hybrid/signedScale`ten — ölçüm çubuğu (sol kenar) ile hat AYNI ölçeği okur.
 */

import { SIGNED_SCALE_MODE_MEASURED, signedScale } from "../hybrid/signedScale.js";
import { magSeriesText } from "../live/liveSeries.js";
import { renderScaleBar } from "./scaleBar.js";

const SERIES_BG = "#0a0e14";
const SERIES_GRID = "rgba(255, 255, 255, 0.09)";
const SERIES_LABEL = "#5f6d7b";
const SERIES_FRAME = "rgba(255, 255, 255, 0.16)";
const PAD_LEFT = 30;
const PAD_RIGHT = 8;
const PAD_TOP = 14;
const PAD_BOTTOM = 20;

function rgbCss(rgb) {
  const list = Array.isArray(rgb) ? rgb : [0.5, 0.5, 0.5];
  const to = (v) => Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 255);
  return `rgb(${to(list[0])}, ${to(list[1])}, ${to(list[2])})`;
}

/**
 * Seriyi tuvale çiz.
 *
 * @param {{canvas?:HTMLCanvasElement|null, note?:HTMLElement|null,
 *   scaleEl?:HTMLElement|null, series?:object|null, positionNote?:string,
 *   size?:number}} [input]
 * @returns {ReturnType<import("../live/liveSeries.js").magSeries>|null}
 */
export function renderLiveSeries({
  canvas = null,
  note = null,
  scaleEl = null,
  series = null,
  positionNote = "",
  size = 320,
} = {}) {
  const model = series || null;
  // Ölçek TEK kaynak: hat rengi, çubuk şeridi ve sayılar aynı nesneden.
  const values = model?.ok ? model.samples.map((s) => s.value) : [];
  const scale = signedScale(values, { mode: SIGNED_SCALE_MODE_MEASURED });
  renderScaleBar(scaleEl, scale, { title: "|B|" });
  if (note) note.textContent = magSeriesText(model, { positionNote });
  if (!canvas) return model;

  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return model;
  ctx.clearRect?.(0, 0, size, size);
  ctx.fillStyle = SERIES_BG;
  ctx.fillRect?.(0, 0, size, size);
  // Boş dilim çizilmez (oynatmanın ilk karesi öncesi gibi): eksen/sayı uydurulmaz.
  if (!model?.ok || model.samples.length === 0) return model;

  const plotW = Math.max(1, size - PAD_LEFT - PAD_RIGHT);
  const plotH = Math.max(1, size - PAD_TOP - PAD_BOTTOM);
  const { min, max } = model;
  // Aralık sıfırsa çizgi tam ortada durur (sıfıra bölme yok); ölçek çubuğu
  // dejenere aralığı kendi künyesinde söyler.
  const span = max - min;
  const yOf = (value) => (span > 0
    ? PAD_TOP + plotH * (1 - (value - min) / span)
    : PAD_TOP + plotH / 2);
  const xOf = (index) => (model.count > 1
    ? PAD_LEFT + (plotW * index) / (model.count - 1)
    : PAD_LEFT);

  // Çerçeve + yatay kılavuzlar (üst = max, alt = min: sayı UYDURULMAZ).
  ctx.strokeStyle = SERIES_FRAME;
  ctx.lineWidth = 1;
  ctx.strokeRect?.(PAD_LEFT, PAD_TOP, plotW, plotH);
  ctx.beginPath?.();
  for (const value of [max, (max + min) / 2, min]) {
    const y = Math.round(yOf(value)) + 0.5;
    ctx.beginPath?.();
    ctx.moveTo?.(PAD_LEFT, y);
    ctx.lineTo?.(PAD_LEFT + plotW, y);
    ctx.strokeStyle = SERIES_GRID;
    ctx.stroke?.();
  }
  // Eksen yazıları: ölçülen uç değerler ve "ölçüm sırası".
  ctx.fillStyle = SERIES_LABEL;
  ctx.font = "9px monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText?.(`${Math.round(max)}`, PAD_LEFT - 4, yOf(max));
  ctx.fillText?.(`${Math.round(min)}`, PAD_LEFT - 4, yOf(min));
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText?.(`ölçüm sırası 1…${model.count}`, PAD_LEFT + plotW / 2, PAD_TOP + plotH + 6);

  // HAT: her parça kendi değerinin renginde (çubukla aynı `colorFor`).
  for (let i = 1; i < model.samples.length; i += 1) {
    const prev = model.samples[i - 1];
    const cur = model.samples[i];
    ctx.beginPath?.();
    ctx.moveTo?.(xOf(prev.index), yOf(prev.value));
    ctx.lineTo?.(xOf(cur.index), yOf(cur.value));
    ctx.strokeStyle = rgbCss(scale.colorFor(cur.value));
    ctx.lineWidth = 1.6;
    ctx.stroke?.();
  }
  // Son ölçüm: nerede bittiği görünsün (kamera/konum iddiası değil).
  const lastSample = model.samples[model.samples.length - 1];
  ctx.beginPath?.();
  ctx.arc?.(xOf(lastSample.index), yOf(lastSample.value), 2.4, 0, Math.PI * 2);
  ctx.fillStyle = "#f2f7fa";
  ctx.fill?.();
  return model;
}
