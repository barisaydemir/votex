/**
 * livePlanView.js — SAĞ PANEL 2B HARİTA ÇİZİMİ (tuval + künye).
 *
 * Karar BURADA VERİLMEZ: hücre düzeni, imleç, iz ve operatör işaretlerinin yeri
 * `live/livePlanMap` modelinden gelir; taban renkleri HİBRİT'in kendi 2B
 * haritasından (`unifiedAnalysis.createUnified2DMap`) — ikinci bir renk/
 * yerleştirme kuralı yok. Bu dosya yalnız:
 *   1. taban haritayı çizer (manyetik hücreler + künye),
 *   2. operatörün BOŞLUK İŞARETLERİNİ koyar (veriyle desteklenen MAVİ, desteksiz
 *      KESİKLİ halka — renk kararı `planMarkStyle`te, tek yer),
 *   3. ölçülen son noktanın halkasını (hareket imleci) ve kısa izi üstüne koyar,
 *   4. künye satırını yazar (metin `livePlanMap.planMapText`ten).
 *
 * İşaretler TESPİT DEĞİLDİR: renk "cihaz aynı yerde düşüş ölçtü / ölçmedi"
 * demektir, listeye satır eklemez. Mavi ton ÖLÇÜLEN düşük alanın mavisiyle AYNI
 * kaynaktan (`lowField.LOW_FIELD_RGB`) gelir — 3B yüzey, 3B işaret gövdesi ve bu
 * harita aynı mavidir.
 *
 * İmleç/iz/işaret harita KARESİNE kırpılır: veri çerçevenin dışına çıksa bile
 * çizim kartın dışına taşmaz. Ölçüm yoksa imleç çizilmez (`model.cursor === null`).
 */

import { PROBE_FACING_COLOR_CSS } from "../hybrid/directionIndicator.js";
import { SIGNED_SCALE_MODE_MEASURED, signedScale } from "../hybrid/signedScale.js";
import { renderScaleBar } from "./scaleBar.js";
import { LOW_FIELD_RGB } from "../hybrid/lowField.js";
import { MAG_UNIT_LABEL } from "../device/magUnit.js";
import { createUnified2DMap } from "../hybrid/unifiedAnalysis.js";
import {
  LIVE_PLAN_PAD,
  LIVE_PLAN_SIZE,
  planCanvasSize,
  planMapModel,
  planMapText,
} from "../live/livePlanMap.js";
import {
  PLAN_COMPASS_DEGREE_FONT,
  PLAN_COMPASS_LETTER_FONT,
  PLAN_SCALE_FONT,
  planCompassText,
} from "../live/planCompass.js";
import { POLAR_RING_COUNT, polarMapText, polarModel } from "../live/livePolar.js";

/** İz rengi: canlı seçimle aynı yeşil aile (uygulama paleti). */
const TRAIL_RGB = "62, 220, 140";
/** İmleç: beyaz halka + yeşil hale — manyetik renklerin üstünde okunur. */
const CURSOR_STROKE = "#f2f7fa";
/**
 * Veriyle DESTEKLENEN işaretin mavisi — düşük alan katmanının kendisi.
 *
 * İkinci bir mavi yazma: 3B yüzey taraması, 3B işaret gövdesi ve bu harita aynı
 * sayıyı okur. `LOW_FIELD_RGB` 0..1 üçlüsüdür, tuval CSS dizesi ister.
 */
const SUPPORTED_RGB = LOW_FIELD_RGB.map((value) => Math.round(value * 255)).join(", ");
/** Desteksiz işaret: soluk, KESİKLİ halka — "operatör notu" dili (kanıt iddiası yok). */
const MARK_NEUTRAL_RGB = "232, 240, 246";
/** En küçük görünür yarıçap (px): 0,15 m'lik fırça kare haritada kaybolmasın. */
export const LIVE_PLAN_MARK_MIN_R_PX = 2.4;

// ── CETVEL (pusula çerçevesi + ölçek çubuğu) ──
// Geometri `live/planCompass`tan gelir; burada yalnız çizim var. Tiks haritanın
// KENDİ kare sınırına dışa bakar (harita verisinin üstüne yazılmaz), "K" üstte.
const COMPASS_INK = "rgba(226, 236, 246, 0.38)";
const COMPASS_FRAME = "rgba(226, 236, 246, 0.26)";
const COMPASS_LABEL = "rgba(226, 236, 246, 0.72)";

/**
 * İşaretin haritadaki görünümü — TEK karar yeri (testli).
 *
 * Veriyle desteklenen işaret **dolu mavi** (düşük alan katmanıyla aynı ton),
 * desteklenmeyen **kesikli soluk halka**. Sözcük/sayı üretmez: renk "veride
 * düşüş var / yok" demektir, "boşluk var" DEMEZ.
 *
 * @param {{rPx?:number, supported?:boolean}} spot — `planMapModel.marks` öğesi
 * @returns {{rPx:number, fill:string|null, stroke:string, dot:string, dash:number[]}}
 */
export function planMarkStyle(spot = {}) {
  const supported = spot?.supported === true;
  const measured = Number(spot?.rPx);
  const rPx = Math.max(LIVE_PLAN_MARK_MIN_R_PX, Number.isFinite(measured) ? measured : 0);
  return {
    rPx,
    fill: supported ? `rgba(${SUPPORTED_RGB}, 0.34)` : null,
    stroke: supported ? `rgba(${SUPPORTED_RGB}, 0.95)` : `rgba(${MARK_NEUTRAL_RGB}, 0.55)`,
    dot: supported ? `rgba(${SUPPORTED_RGB}, 1)` : `rgba(${MARK_NEUTRAL_RGB}, 0.75)`,
    dash: supported ? [] : [2.5, 2],
  };
}

function cellValues(cells) {
  const list = Array.isArray(cells) ? cells : [];
  const values = [];
  for (const cell of list) {
    const value = Number(cell?.magnetic ?? cell?.nT);
    if (Number.isFinite(value)) values.push(value);
  }
  return values;
}

/**
 * Operatör işaretleri: destekli dolu mavi, desteksiz kesikli halka.
 *
 * Sıra önemli — işaretler imlecin ALTINDA kalır (imleç "şu an neredeyim"tir).
 */
function drawMarks(ctx, marks) {
  if (!Array.isArray(marks) || marks.length === 0) return;
  ctx.save();
  for (const spot of marks) {
    const style = planMarkStyle(spot);
    if (style.fill) {
      ctx.beginPath();
      ctx.arc(spot.px, spot.py, style.rPx, 0, Math.PI * 2);
      ctx.fillStyle = style.fill;
      ctx.fill();
    }
    ctx.setLineDash(style.dash);
    ctx.beginPath();
    ctx.arc(spot.px, spot.py, style.rPx, 0, Math.PI * 2);
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = style.dash.length > 0 ? 1.1 : 1.4;
    ctx.stroke();
    // Merkez noktası: işaretin TAM konumu (yarıçap kadar geniş bir alan değil).
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(spot.px, spot.py, 1.3, 0, Math.PI * 2);
    ctx.fillStyle = style.dot;
    ctx.fill();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawTrail(ctx, trail) {
  if (!Array.isArray(trail) || trail.length < 2) return;
  ctx.save();
  ctx.strokeStyle = `rgba(${TRAIL_RGB}, 0.85)`;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(trail[0].px, trail[0].py);
  for (let index = 1; index < trail.length; index += 1) {
    ctx.lineTo(trail[index].px, trail[index].py);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * ÖLÇÜLEN istikamet oku (2B): imleçten çıkar, ölçülen yöne bakar.
 *
 * Geometri modelden gelir (`livePlanMap.planFacingArrow` — haritanın KENDİ
 * izdüşümü); burada ikinci bir açı/ölçek hesabı YOK. Renk 3B iğnenin sarısı
 * (kutupluluk rengi değil); metre/derece yazısı buraya yazılmaz — künye satırı
 * yazar (`livePlanMap.planFacingText`), böylece tuval metni kırpılmaz.
 */
function drawFacingArrow(ctx, arrow) {
  if (arrow?.ok !== true || !arrow.from || !arrow.to) return;
  const dx = arrow.to.px - arrow.from.px;
  const dy = arrow.to.py - arrow.from.py;
  const length = Math.hypot(dx, dy);
  if (!(length > 1.5)) return;
  const ux = dx / length;
  const uy = dy / length;
  // Ok başı ÇİZİLEN uzunluğa bağlı: kısa okuç devleşip oku yutmasın.
  const head = Math.max(4, Math.min(9, length * 0.34));
  ctx.save();
  ctx.strokeStyle = PROBE_FACING_COLOR_CSS;
  ctx.fillStyle = PROBE_FACING_COLOR_CSS;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(arrow.from.px, arrow.from.py);
  ctx.lineTo(arrow.to.px - ux * head * 0.8, arrow.to.py - uy * head * 0.8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(arrow.to.px, arrow.to.py);
  ctx.lineTo(
    arrow.to.px - ux * head - uy * head * 0.45,
    arrow.to.py - uy * head + ux * head * 0.45,
  );
  ctx.lineTo(
    arrow.to.px - ux * head + uy * head * 0.45,
    arrow.to.py - uy * head - ux * head * 0.45,
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * CETVELİ çiz: pusula taksimatı (K/D/G/B + 45° dereceleri) ve ölçek çubuğu.
 *
 * Tikler haritanın DIŞINA bakar; ölçek çubuğu ölçülen çerçeveden gelir, çerçeve
 * yoksa HİÇ çizilmez (uydurma metre yok — sebebi künye yazar).
 */
function drawPlanCompass(ctx, compass) {
  const ring = compass?.ring;
  if (!ring) return;
  const { layout } = compass;
  ctx.save();
  // Harita karesinin ince çerçevesi: taksimatın neye göre okunduğu görünsün.
  if (layout) {
    ctx.strokeStyle = COMPASS_FRAME;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(layout.ox, layout.oy, layout.size, layout.size);
    ctx.stroke();
  }
  ctx.strokeStyle = COMPASS_INK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const tick of ring.ticks) {
    ctx.moveTo(tick.x1, tick.y1);
    ctx.lineTo(tick.x2, tick.y2);
  }
  ctx.stroke();
  ctx.fillStyle = COMPASS_LABEL;
  ctx.textBaseline = "middle";
  for (const label of ring.labels) {
    // Harf (K/D/G/B) büyük, derece küçük: kart tuvali küçültüyor.
    ctx.font = label.letter ? PLAN_COMPASS_LETTER_FONT : PLAN_COMPASS_DEGREE_FONT;
    ctx.textAlign = label.align;
    ctx.fillText(label.text, label.x, label.y);
  }
  const scale = compass.scale;
  if (scale?.ok === true) {
    ctx.strokeStyle = COMPASS_INK;
    ctx.beginPath();
    ctx.moveTo(scale.x, scale.y);
    ctx.lineTo(scale.x + scale.px, scale.y);
    ctx.moveTo(scale.x, scale.y - 3);
    ctx.lineTo(scale.x, scale.y + 3);
    ctx.moveTo(scale.x + scale.px, scale.y - 3);
    ctx.lineTo(scale.x + scale.px, scale.y + 3);
    ctx.stroke();
    ctx.fillStyle = COMPASS_LABEL;
    ctx.font = PLAN_SCALE_FONT;
    ctx.textAlign = "left";
    ctx.fillText(scale.label, scale.x + scale.px + 4, scale.y);
  }
  ctx.restore();
}

function drawCursor(ctx, cursor) {
  if (!cursor) return;
  ctx.save();
  // Hale: halka zeminden ayrışsın (manyetik aralık kırmızıya da gidebilir).
  ctx.strokeStyle = `rgba(${TRAIL_RGB}, 0.55)`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cursor.px, cursor.py, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = CURSOR_STROKE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cursor.px, cursor.py, 6, 0, Math.PI * 2);
  ctx.stroke();
  // Haç: noktanın TAM yeri (halka 6 px yarıçap; haç merkezde).
  ctx.beginPath();
  ctx.moveTo(cursor.px - 9, cursor.py);
  ctx.lineTo(cursor.px - 2.5, cursor.py);
  ctx.moveTo(cursor.px + 2.5, cursor.py);
  ctx.lineTo(cursor.px + 9, cursor.py);
  ctx.moveTo(cursor.px, cursor.py - 9);
  ctx.lineTo(cursor.px, cursor.py - 2.5);
  ctx.moveTo(cursor.px, cursor.py + 2.5);
  ctx.lineTo(cursor.px, cursor.py + 9);
  ctx.stroke();
  ctx.fillStyle = CURSOR_STROKE;
  ctx.beginPath();
  ctx.arc(cursor.px, cursor.py, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 2B haritayı çiz ve modeli döndür.
 *
 * @param {{canvas?:HTMLCanvasElement|null, note?:HTMLElement|null,
 *   cells?:Array, gridRes?:number, frame?:object|null,
 *   origin?:{x:number,y:number}|null, points?:Array,
 *   marks?:Array, supported?:Set|Array|null,
 *   size?:number}} [input]
 *   `marks`: `liveVoidDraw` işaretleri; `supported`: cihaz verisiyle desteklenen
 *   işaret KİMLİKLERİ (`liveVoidEvidence` hükmü) — karar burada verilmez.
 *   `facing`: ölçülen istikamet iğnesi (`panel.scene.facing`) — verilirse
 *   `livePlanMap` onu haritanın kendi izdüşümüyle oka çevirir.
 *   `magneticNote`: manyetik iz künyesi (son adım + baş); verilirse künye onu
 *   başa alır ve tarama ızgarasını sona atar.
 *   `pad`: cetvel payı (`LIVE_PLAN_PAD`); `ruler`: cetvel künyesinin yazıldığı
 *   ikinci satır elementi (`planCompassText` — panel cümle kurmaz).
 * @returns {object|null} çizilen model (tuval yoksa null)
 */
export function renderLivePlan({
  canvas = null,
  note = null,
  ruler = null,
  scaleEl = null,
  cells = [],
  gridRes = 0,
  frame = null,
  origin = null,
  points = [],
  marks = [],
  supported = null,
  facing = null,
  positionNote = "",
  magneticNote = "",
  size = LIVE_PLAN_SIZE,
  pad = LIVE_PLAN_PAD,
} = {}) {
  const model = planMapModel({
    cells,
    gridRes,
    frame,
    origin,
    points,
    marks,
    supported,
    facing,
    width: size,
    height: size,
    pad,
  });
  // Konum kaynağı reddedildiyse künye sebebi yazar (2B harita boş kalırken
  // "ölçüm yok" demek veriyi yok saymak olurdu).
  if (note) note.textContent = planMapText(model, { positionNote, magneticNote });
  // Konum çifti eğim/yönelim ise harita yine çizilir (operatör "harita modu") ama
  // CETVEL metre iddia ETMEZ: sebep `positionNote`ta, ölçek satırı "ölçek yok".
  if (ruler) {
    ruler.textContent = planCompassText(model.compass, {
      // Manyetik iz göreli/ölçek varsayımlıdır: künye ana metne taşınsa da
      // cetvel metre iddia etmez.
      scaleClaim: !String(positionNote || magneticNote || "").trim(),
    });
  }
  if (!canvas) return model;
  const { width, height } = model.canvas || planCanvasSize(size, pad);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return model;
  const values = cellValues(cells);
  // RENK ÖLÇEĞİ TEK KAYNAK: hücre rengi, ölçüm çubuğu ve sıfır çizgisi aynı
  // `signedScale` nesnesinden gelir (`mode: measured` — verinin kendi min..max'ı,
  // sıfır yeşil, kırpma yok). Sabit ±500 nT haritayı tek renge boyardı; iki ayrı
  // eşik de "çubuk yeşil / harita kırmızı" üretirdi.
  const valueScale = signedScale(values, { mode: SIGNED_SCALE_MODE_MEASURED });
  renderScaleBar(scaleEl, valueScale, { title: "manyetik" });
  const base = createUnified2DMap(
    Array.isArray(cells) ? cells : [],
    [],
    model.layout.size,
    model.layout.size,
    undefined,
    null,
    { gridRes: model.gridRes, scale: valueScale },
  );
  ctx.clearRect(0, 0, width, height);
  // Taban harita yerleşimin KENDİSİNE çizilir: cetvel payı kadar içeride.
  ctx.drawImage(base, model.layout.ox, model.layout.oy);
  const { layout } = model;
  ctx.save();
  ctx.beginPath();
  ctx.rect(layout.ox, layout.oy, layout.size, layout.size);
  ctx.clip();
  // İşaretler (operatör) → iz → imleç → istikamet oku: ok en üstte durur
  // (ölçülen yön hiçbir katmanın altında kalmasın).
  drawMarks(ctx, model.marks);
  drawTrail(ctx, model.trail);
  drawCursor(ctx, model.cursor);
  drawFacingArrow(ctx, model.facingArrow);
  ctx.restore();
  // Cetvel KIRPMA DIŞINDA çizilir: tiks ve ölçek çubuğu harita karesinin
  // dışındaki payda durur, harita içeriğini örtmez.
  drawPlanCompass(ctx, model.compass);
  return model;
}

// ── KUTUP (YÖN) GÖRÜNÜMÜ ──
//
// Aynı noktalar, farklı okuma: `#2/#3` metre değil YÖN. Açı = atan2(#3,#2),
// yarıçap = o yönde ÖLÇÜLEN |B|. Model `live/livePolar.js`te; burada yalnız
// çizim var (renk kuralı Kartezyen haritayla AYNI: `magneticCellColor`).
//
// AÇI KURALI TEK (0.4.533): 0° = haritanın SAĞI, 90° = haritanın AŞAĞISI —
// Kartezyen harita (`projectToMap`) ve cetvelle (`planCompassRing`) AYNI dil.
// Tuval y'si aşağı büyüdüğü için bu `cy + sin` demektir; `cy − sin` düşey
// ekseni aynalar ve aynı ölçüm ekranda ters tarafta görünür (ölçüldü: 3/4
// derecede haritadan farklı taraf — `reports/canli-sinyal/yon-tersligi.md`).
// İkinci bir açı kuralı yazma; test bunu cetvelle karşılaştırarak kilitler.

const POLAR_BG = "#0a0e14";
const POLAR_RING_STROKE = "rgba(255, 255, 255, 0.11)";
const POLAR_SPOKE_STROKE = "rgba(255, 255, 255, 0.06)";
const POLAR_LABEL = "#5f6d7b";
const POLAR_CURSOR = "#f2f7fa";
const POLAR_DOT_R_PX = 1.9;
/** Kenar payı (px): halka/etiketler tuvalin dışına taşmasın. */
const POLAR_PAD_PX = 22;

function rgbCss(rgb) {
  const list = Array.isArray(rgb) ? rgb : [0.5, 0.5, 0.5];
  return `rgb(${list.map((v) => Math.round(Math.max(0, Math.min(1, Number(v))) * 255)).join(", ")})`;
}

/**
 * Kutup (yön) haritasını çiz ve modeli döndür.
 *
 * Sayı UYDURULMAZ: halka etiketleri ölçülen `|B|` üst sınırından, açı etiketleri
 * sabit 0/90/180/270°'dir; ölçüm yoksa nokta da halka etiketi de çizilmez.
 *
 * @param {{canvas?:HTMLCanvasElement|null, note?:HTMLElement|null,
 *   points?:Array<{x:number,y:number,magnetic:number}>, size?:number}} [input]
 * @returns {ReturnType<typeof polarModel>}
 */
export function renderLivePolar({
  canvas = null,
  note = null,
  scaleEl = null,
  points = [],
  positionNote = "",
  size = LIVE_PLAN_SIZE,
} = {}) {
  const model = polarModel(points);
  // Kutup kipinde de renk/çubuk AYNI kaynaktan: yarıçap ölçülen |B|, renk
  // `signedScale.colorFor` (sıfır yeşil). Ayrı bir rampa yazılmaz.
  const valueScale = signedScale(model.spots.map((spot) => spot.value), { mode: SIGNED_SCALE_MODE_MEASURED });
  renderScaleBar(scaleEl, valueScale, { title: "manyetik" });
  if (note) note.textContent = polarMapText(model, { positionNote });
  if (!canvas) return model;
  const width = size;
  const height = size;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return model;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = POLAR_BG;
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height / 2;
  const outer = Math.max(10, Math.min(width, height) / 2 - POLAR_PAD_PX);
  const maxRadius = Number(model.maxRadius) || 0;
  const scale = outer / (maxRadius > 0 ? maxRadius : 1);

  ctx.save();
  ctx.font = "9px monospace";
  ctx.textBaseline = "middle";

  // Halkalar: yarıçap ölçülen |B| üst sınırına göre eşit bölünür.
  if (maxRadius > 0) {
    for (let ring = 1; ring <= POLAR_RING_COUNT; ring += 1) {
      const radiusPx = (outer * ring) / POLAR_RING_COUNT;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.strokeStyle = POLAR_RING_STROKE;
      ctx.lineWidth = 1;
      ctx.stroke();
      const value = (maxRadius * ring) / POLAR_RING_COUNT;
      ctx.fillStyle = POLAR_LABEL;
      ctx.textAlign = "left";
      ctx.fillText(`${Math.round(value)} ${MAG_UNIT_LABEL}`, cx + 3, cy - radiusPx);
    }
  }

  // Açı çizgileri: 30°'de bir ince, 90°'de bir etiketli.
  for (let deg = 0; deg < 360; deg += 30) {
    const rad = (deg / 180) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(rad) * outer, cy + Math.sin(rad) * outer);
    ctx.strokeStyle = POLAR_SPOKE_STROKE;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = POLAR_LABEL;
  ctx.textAlign = "center";
  for (const deg of [0, 90, 180, 270]) {
    const rad = (deg / 180) * Math.PI;
    ctx.fillText(`${deg}°`, cx + Math.cos(rad) * (outer + 9), cy + Math.sin(rad) * (outer + 9));
  }

  // Noktalar: renk Kartezyen haritayla AYNI ölçekten (`scale`).
  for (let index = 0; index < model.spots.length; index += 1) {
    const spot = model.spots[index];
    const rad = (spot.deg / 180) * Math.PI;
    const radiusPx = spot.radius * scale;
    const px = cx + Math.cos(rad) * radiusPx;
    // 90° = AŞAĞI (harita/cetvel dili): tuval y'si aşağı büyür → artı işareti.
    const py = cy + Math.sin(rad) * radiusPx;
    ctx.beginPath();
    ctx.arc(px, py, POLAR_DOT_R_PX, 0, Math.PI * 2);
    ctx.fillStyle = rgbCss(valueScale.colorFor(spot.value));
    ctx.fill();
  }

  // İmleç: SON ölçüm (aynı görsel dil — beyaz halka).
  const last = model.spots[model.spots.length - 1];
  if (last) {
    const rad = (last.deg / 180) * Math.PI;
    const radiusPx = last.radius * scale;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(rad) * radiusPx, cy + Math.sin(rad) * radiusPx, 5, 0, Math.PI * 2);
    ctx.strokeStyle = POLAR_CURSOR;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();
  return model;
}
