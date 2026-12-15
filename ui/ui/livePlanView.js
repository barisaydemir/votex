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
  PLAN_DETECTION_HALF_PX,
  planCanvasSize,
  planMapModel,
  planMapText,
} from "../live/livePlanMap.js";
// 2B HARİTA BİNDİRMESİ: iz (köprülenmiş) + belirsizlik elipsi. Karar tek
// kaynakta (`live/planOverlay`); bu dosya yalnız çizer (ikinci ölçek/yön yok).
import {
  planOverlayText,
  planTrailOverlay,
  planUncertaintyEllipse,
} from "../live/planOverlay.js";
import {
  PLAN_COMPASS_DEGREE_FONT,
  PLAN_COMPASS_LETTER_FONT,
  PLAN_SCALE_FONT,
  planCompassText,
} from "../live/planCompass.js";
import { POLAR_RING_COUNT, polarMapText, polarModel } from "../live/livePolar.js";
// HARİTA ÜSTÜ = ÇEKİM EKSENİ: dönme açısı + çift uçlu işaret kararı tek yerde.
// Eksen KANITI dışarıdan gelir (`scanUpRotation` çıktısı): 3B azimut da AYNI
// nesneyi okur — burada ikinci kez hesaplanmaz (farklı liste → farklı eksen).
import { scanUpMark } from "../live/scanUp.js";

/** Çekim ekseni kanıtı yokken kullanılan sessiz durum (dönme/ölçek/metin yok). */
const NO_SCAN_UP = Object.freeze({
  active: false, rotateDeg: 0, rotateRad: 0, coverScale: 1, note: "",
});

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

/** Dikdörtgen plan (CAD) renkleri — haritanın koyu zemininde okunur tonlar. */
const OUTLINE_WALL = "rgba(148, 226, 255, 0.95)";
const OUTLINE_HALO = "rgba(4, 10, 16, 0.8)";
const OUTLINE_GUIDE = "rgba(148, 226, 255, 0.30)";
const OUTLINE_CORNER = "#f2f7fa";
const OUTLINE_LABEL = "rgba(198, 238, 255, 0.92)";

/**
 * DİKDÖRTGEN PLANI çiz (CAD dili): kılavuz çizgileri → duvarlar → köşeler →
 * kenar ölçüleri.
 *
 * Geometri `livePlanMap.planOutlineSpots`ten gelir (metre → harita izdüşümü
 * orada yapıldı); burada hesap YOK. Kılavuzlar köşelerin yatay/dikey uzatma
 * çizgileridir — "ipucu" işlevi görür, yapı iddiası taşımaz.
 */
function drawBuildingOutline(ctx, outline) {
  if (!outline) return;
  ctx.save();
  // 1) Kılavuzlar: kesikli, soluk — duvarın altında kalır.
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = OUTLINE_GUIDE;
  ctx.beginPath();
  for (const guide of outline.guides || []) {
    ctx.moveTo(guide.x1, guide.y1);
    ctx.lineTo(guide.x2, guide.y2);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  // 2) Duvarlar: koyu hale + açık çizgi (zemin rengi ne olursa okunur).
  ctx.lineJoin = "miter";
  ctx.lineCap = "butt";
  ctx.beginPath();
  for (const wall of outline.walls || []) {
    ctx.moveTo(wall.x1, wall.y1);
    ctx.lineTo(wall.x2, wall.y2);
  }
  ctx.strokeStyle = OUTLINE_HALO;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = OUTLINE_WALL;
  ctx.lineWidth = 2;
  ctx.stroke();
  // 3) Köşeler: dolu nokta + ince halka — 90° birleşim gözle seçilir.
  for (const corner of outline.corners || []) {
    ctx.beginPath();
    ctx.arc(corner.px, corner.py, 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = OUTLINE_WALL;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(corner.px, corner.py, 1.7, 0, Math.PI * 2);
    ctx.fillStyle = OUTLINE_CORNER;
    ctx.fill();
  }
  // 4) Kenar ölçüleri (≥1,5 m): orta noktada, duvarın üstünde.
  ctx.font = "9px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = OUTLINE_LABEL;
  for (const label of outline.labels || []) {
    // Dikey kenarda yazı duvarın yanına kayar (üstüne binmesin).
    const dx = label.orientation === "vertical" ? 15 : 0;
    const dy = label.orientation === "vertical" ? 0 : -9;
    ctx.fillText(label.text, label.px + dx, label.py + dy);
  }
  ctx.restore();
}

/**
 * BULUNTU kareleri (2B): 3B gövdelerin üstten görünümü.
 *
 * Renk modelden gelir (`detectionBodyColor` — 3B ile aynı kural); numara
 * listedeki sıra numarasıdır, yani kartta "27. BOŞLUK" diyen satır haritada
 * 27'dir. İşarette hüküm yoktur: kare "burada bir tespit var" der.
 */
function drawDetections(ctx, spots) {
  if (!Array.isArray(spots) || spots.length === 0) return;
  const half = PLAN_DETECTION_HALF_PX;
  ctx.save();
  ctx.font = "bold 10px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const spot of spots) {
    const size = spot.selected ? half + 2 : half;
    // SEÇİLİ kare: dolu renk + beyaz dış halka + büyük kutu — listedeki 27 ile
    // haritadaki 27 aynı anda okunur (3B gövde vurgusuyla aynı seçim).
    if (spot.selected) {
      ctx.beginPath();
      ctx.rect(spot.px - size - 3, spot.py - size - 3, (size + 3) * 2, (size + 3) * 2);
      ctx.strokeStyle = "rgba(242, 247, 250, 0.9)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.rect(spot.px - size, spot.py - size, size * 2, size * 2);
    ctx.fillStyle = spot.selected ? spot.color : "rgba(8, 12, 16, 0.72)";
    ctx.fill();
    ctx.lineWidth = spot.selected ? 2.6 : 2.2;
    ctx.strokeStyle = spot.selected ? "#f2f7fa" : spot.color;
    ctx.stroke();
    // Numara karenin ÜSTÜNDE: kendi hücresini örtmesin.
    ctx.font = spot.selected ? "bold 12px monospace" : "bold 10px monospace";
    ctx.fillStyle = spot.selected ? "#f2f7fa" : spot.color;
    if (spot.selected) {
      // Seçili numara okunsun diye ince koyu arkalık (genişlik hane sayısından).
      const width = String(spot.index).length * 7 + 6;
      ctx.beginPath();
      ctx.rect(spot.px - width / 2, spot.py - size - 14, width, 13);
      ctx.fillStyle = "rgba(8, 12, 16, 0.85)";
      ctx.fill();
      ctx.fillStyle = "#f2f7fa";
    }
    ctx.fillText(String(spot.index), spot.px, spot.py - size - 7);
  }
  ctx.restore();
}

/**
 * KÖPRÜLENMİŞ İZ bindirmesi: `breakBefore` segmenti böler (uydurma çizgi
 * yok); köprü noktaları KESİKLİ çizilir (ölçülen = düz, köprü = kesikli).
 */
function drawOverlayTrail(ctx, overlay) {
  if (!overlay || overlay.ok !== true) return;
  const segments = Array.isArray(overlay.segments) ? overlay.segments : [];
  ctx.save();
  ctx.strokeStyle = `rgba(${TRAIL_RGB}, 0.95)`;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  for (const segment of segments) {
    if (segment.length < 2) continue;
    // Köprü parçaları kesikli: ölçülen konumla karışmasın.
    let index = 1;
    while (index < segment.length) {
      const a = segment[index - 1];
      const b = segment[index];
      ctx.setLineDash(b.bridged ? [3.2, 2.4] : []);
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);
      ctx.stroke();
      index += 1;
    }
  }
  ctx.restore();
}

/**
 * BELİRSİZLİK ELİPSİ: `livePositionEstimate`in ÖLÇÜLEN belirsizliği (m) ×
 * haritanın kendi ölçeği. Yarıçaplar modelden gelir; burada ikinci hesap YOK.
 * Yön (dönme) yoktur: eksen-hizalı çizilir — hareket yönü iddiası değildir.
 */
function drawUncertaintyEllipse(ctx, ellipse) {
  if (!ellipse || ellipse.ok !== true) return;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(ellipse.cx, ellipse.cy, ellipse.rx, ellipse.ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${TRAIL_RGB}, 0.16)`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${TRAIL_RGB}, 0.9)`;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([2.4, 2]);
  ctx.stroke();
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
  // CİHAZ yazısı halkanın SOLUNDA (sağında harita kenarına taşabilir).
  const labelDx = -10;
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
  ctx.font = "bold 10px monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText("CİHAZ", cursor.px + labelDx, cursor.py - 8);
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
  detections = [],
  // YAPI AYAK İZLERİ: plan geometrisi 3B gövdeyle aynı kaynaktan doğsun diye
  // montaj ve birleşik gövdeler modele geçirilir (`livePlanMap`).
  bodies = [],
  assembly = null,
  selected = null,
  facing = null,
  positionNote = "",
  magneticNote = "",
  // BİNDİRME girişleri: iz geçmişi (`trackGapSmoothing.tracks`) + en güvenli
  // konum kestirimi. Verilmezse iki katman da çizilmez (uydurma yok).
  trails = null,
  estimate = null,
  size = LIVE_PLAN_SIZE,
  pad = LIVE_PLAN_PAD,
  // HARİTANIN ÜSTÜ = ÇEKİM EKSENİ (operatör seçeneği): `scanUpRotation` kanıtı
  // DIŞARIDAN gelir (panel haritanın çizdiği listeden bir kez hesaplar; 3B
  // azimut aynı nesneyi okur). Kanıt yoksa dönme/işaret/metin YOK.
  scanUp = null,
} = {}) {
  const model = planMapModel({
    cells,
    gridRes,
    frame,
    origin,
    points,
    marks,
    supported,
    detections,
    bodies,
    assembly,
    selected,
    facing,
    width: size,
    height: size,
    pad,
  });
  // Konum kaynağı reddedildiyse künye sebebi yazar (2B harita boş kalırken
  // "ölçüm yok" demek veriyi yok saymak olurdu).
  const overlayTrail = planTrailOverlay({
    trails,
    bounds: model.bounds,
    layout: model.layout,
  });
  const overlayEllipse = planUncertaintyEllipse({
    estimate,
    bounds: model.bounds,
    layout: model.layout,
  });
  if (note) {
    const overlayText = planOverlayText({ trail: overlayTrail, ellipse: overlayEllipse });
    note.textContent = [
      planMapText(model, { positionNote, magneticNote }),
      overlayText,
    ].filter(Boolean).join(" · ");
  }
  // ÇEKİM EKSENİ: dönme + işaret kararı TEK yerde (`live/scanUp`). Kanıt yoksa
  // `active:false` ve `note:""` — hiçbir şey yazılmaz, harita dönmez.
  const orientation = scanUp?.active === true ? scanUp : NO_SCAN_UP;
  // OPERATÖR KARARI (2026-11-17): cetvel metre gösterir; künye notu (positionNote)
  // metre gösterimini kapatmaz. Harita döndürüldüyse cetvel "K üstte" DEMEZ
  // (yalan olurdu); yerine çekim ekseni künyesi yazılır.
  if (ruler) {
    ruler.textContent = orientation.active
      ? orientation.note
      : planCompassText(model.compass);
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
  const { layout } = model;
  // DÖNME: harita karesinin MERKEZİ etrafında. Hücre görüntüsü de aynı
  // dönüşümle çizilir; böylece ızgara/imleç/işaret/buluntu aynı yöne bakar.
  const cx = layout.ox + layout.size / 2;
  const cy = layout.oy + layout.size / 2;
  ctx.save();
  // KIRPMA EKRAN KARESİNDE: dönüşümden ÖNCE kurulur, yoksa kırpma bölgesi de
  // içerikle birlikte döner ve kare "haritanın karesi" olmaktan çıkar.
  ctx.beginPath();
  ctx.rect(layout.ox, layout.oy, layout.size, layout.size);
  ctx.clip();
  if (orientation.active) {
    // Dönme + ÖRTME ÖLÇEĞİ karenin MERKEZİ etrafında: 45°'de köşeler boş
    // kalmasın (ölçek `live/scanUp.scanUpCoverScale`, en çok √2). Ölçek aynı
    // dönüşümde olduğu için hücre/imleç/iz/işaret/buluntu ok aynı oranda büyür —
    // konumlar birbirine göre kaymaz.
    ctx.translate(cx, cy);
    ctx.rotate(orientation.rotateRad);
    ctx.scale(orientation.coverScale, orientation.coverScale);
    ctx.translate(-cx, -cy);
  }
  // Taban harita yerleşimin KENDİSİNE çizilir: cetvel payı kadar içeride.
  ctx.drawImage(base, layout.ox, layout.oy);
  // DİKDÖRTGEN PLAN: duvar/köşe/kılavuz katmanı tabanın hemen üstünde, ölçüm
  // katmanlarının ALTINDA (plan "yapı"yı anlatır, canlı ölçüm onun üstünde).
  drawBuildingOutline(ctx, model.outline);
  // İşaretler (operatör) → iz → imleç → istikamet oku: ok en üstte durur
  // (ölçülen yön hiçbir katmanın altında kalmasın).
  drawMarks(ctx, model.marks);
  drawTrail(ctx, model.trail);
  // Bindirme katmanları: elips izin ALTINDA, köprülenmiş iz sonra.
  drawUncertaintyEllipse(ctx, overlayEllipse);
  drawOverlayTrail(ctx, overlayTrail);
  // Buluntular izin ÜSTÜNDE, imlecin altında: cihaz her zaman en üstte.
  drawDetections(ctx, model.detectionSpots);
  drawCursor(ctx, model.cursor);
  drawFacingArrow(ctx, model.facingArrow);
  ctx.restore();
  if (orientation.active) {
    // Döndürülmüş haritada cetvel gülü "K üstte" diyemez: gül çizilmez.
    // İşaret EKRAN uzayında çizilir (ölçeklenmez): karenin ortasında, sabit
    // uzunlukta ve dikey durur — eksen zaten dikey hizaya getirilmiştir.
    drawScanUpMark(ctx, scanUpMark({ layout }));
    return model;
  }
  // Cetvel KIRPMA DIŞINDA çizilir: tiks ve ölçek çubuğu harita karesinin
  // dışındaki payda durur, harita içeriğini örtmez.
  drawPlanCompass(ctx, model.compass);
  return model;
}

/**
 * ÇİFT UÇLU eksen işareti — iki ucunda ok başı.
 *
 * Tek ok, ±180 belirsiz olan ekseni "şu yöne gidildi" diye okuturdu; bu işaret
 * yalnız EKSENİ gösterir (gidiş ve dönüş aynı hattır).
 */
function drawScanUpMark(ctx, mark) {
  if (!mark) return;
  const head = 5;
  ctx.save();
  ctx.strokeStyle = "rgba(242, 247, 250, 0.55)";
  ctx.fillStyle = "rgba(242, 247, 250, 0.55)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(mark.x, mark.y1);
  ctx.lineTo(mark.x, mark.y2);
  ctx.stroke();
  for (const [y, dir] of [[mark.y1, 1], [mark.y2, -1]]) {
    ctx.beginPath();
    ctx.moveTo(mark.x, y);
    ctx.lineTo(mark.x - head, y + dir * head);
    ctx.lineTo(mark.x + head, y + dir * head);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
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
