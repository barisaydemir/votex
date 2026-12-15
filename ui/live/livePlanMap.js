/**
 * livePlanMap.js — SAĞ PANEL 2B HARİTA MODELİ (saf, DOM'suz, testli).
 *
 * Neden: CANLI 3D'de cihazın nerede olduğunu okumak için sahneyi döndürmek
 * gerekiyordu; sağdaki INTEL kutusu ise yalnız açıklama taşıyordu. Model,
 * ÇİZİLEN canlı yüzeyin hücrelerini (`panel.scene.cells`) ve son ölçüm
 * noktalarını (`panel.live.points`) AYNI çerçeveye yerleştirir.
 *
 * Yerleştirme İKİNCİ KEZ YAZILMAZ: hücre düzeni `gridRender.unifiedMapLayout`,
 * nokta izdüşümü `gridRender.projectToMap` — HİBRİT'in 2B haritasıyla aynı
 * kurallar (aynı gx/gy sözleşmesi, aynı merkezleme, aynı kare çerçeve).
 * Çerçeve de EKRANDAKİ yüzeyden gelir (`panel.scene.frame` + `stats.origin`):
 * harita 3B sahnenin gösterdiği alanı anlatır, başka bir alanı değil.
 *
 * Sözleşmeler:
 *  - İmleç = SON ÖLÇÜM noktası. Ölçüm yoksa imleç ÇİZİLMEZ (`cursor:null`) —
 *    haritada sahte nokta/merkez olmaz.
 *  - Operatörün BOŞLUK İŞARETLERİ de haritada görünür (`marks`): 3B'de konan
 *    işaret burada aynı hücre oranından yerleşir. İşaretler TESPİT DEĞİLDİR;
 *    hangisinin MAVİ çizileceği kararı burada VERİLMEZ, `supported` kimlik
 *    kümesi `liveVoidEvidence` hükmünden gelir (panel `voidEvidence` ile okur).
 *  - İz = son `LIVE_PLAN_TRAIL_M` metre: yol boyunca toplanır (kuş uçuşu
 *    yarıçap değil), yani hızlı taramada iz kısalmaz.
 *  - Çerçeve/origin okunamazsa noktalar KONUMLANMAZ (hücreler yine çizilir,
 *    imleç yok) — ölçülmemiş bir çerçeveye nokta oturtma.
 */

import { facingPlaneVector } from "../hybrid/directionIndicator.js";
import { projectToMap, unifiedMapLayout } from "../hybrid/gridRender.js";
import { formatObjectScanPosition } from "../hybrid/objectSummary.js";
import { detectionBodyColor } from "../hybrid/structureMeshes.js";
import { planCompassModel } from "./planCompass.js";
// DİKDÖRTGEN PLAN (CAD): ölçülen ayak izlerinden duvar/köşe/kılavuz çıkarımı.
// Geometri orada türetilir; burada yalnız haritanın kendi izdüşümüne çevrilir.
import {
  buildingOutlineText,
  planBuildingOutline,
  structureFootprintRects,
} from "./buildingCorners.js";

/** Harita KARESİ (px; CSS `width:100%` ile kare kalır — HİBRİT haritasıyla aynı). */
export const LIVE_PLAN_SIZE = 320;

/**
 * CETVEL PAYI (px): haritanın çevresinde pusula taksimatı ve ölçek çubuğu için
 * ayrılan boşluk. Tikler DIŞA bakar, yani pay harita verisinin üstüne binmez.
 *
 * ÖLÇÜLDÜ: kart ~199 CSS px genişliğinde, yani tuval 0,53 × küçülüyor; 8 px'lik
 * bir yazı ekranda ~4 px kalıyordu (okunmaz). Etiketler bu yüzden BÜYÜK: harf
 * 15 px (ekranda ~8 px), derece 11 px (~6 px). Pay da etiket dışa büyüyecek
 * kadar geniş (üst/alt 40, yan 28).
 */
export const LIVE_PLAN_PAD = { top: 40, right: 28, bottom: 40, left: 28 };

/** Tuval boyutu = kare + cetvel payı (CSS oranı buradan türer). */
export function planCanvasSize(size = LIVE_PLAN_SIZE, pad = LIVE_PLAN_PAD) {
  const safe = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : LIVE_PLAN_SIZE;
  const side = (key) => Math.max(0, Number(pad?.[key]) || 0);
  return {
    width: safe + side("left") + side("right"),
    height: safe + side("top") + side("bottom"),
  };
}

/** Ölçüm yokken künye — panel/kart bu cümleyi KURMAZ (tek kaynak). */
export const LIVE_PLAN_NO_MEASUREMENT = "canlı ölçüm yok — imleç yok";

/**
 * İz uzunluğu (m). Ölçüldü (gerçek kayıt, 3 280 nokta): 1 m ≈ 12–16 nokta,
 * yani 3 m iz ~40 px'lik kısa bir kuyruk bırakır — "nereden geldi" okunur,
 * harita çizgi yığınına dönmez. 2 m'de kuyruk iki noktada bitiyordu (hareket
 * yönü okunmuyor), 5 m'de harita çapraz çizgilerle doluyor.
 */
export const LIVE_PLAN_TRAIL_M = 3;

/**
 * İstikamet okunun ucu harita kenarına YAPIŞMASIN (kenar payı).
 *
 * Ok KIRPILMAZ, KISALTILIR: kırpılan okuç görünmezdi; aynı yön boyunca
 * kısaltmak açıyı bozmaz (izdüşüm eksen başına afin).
 */
export const PLAN_FACING_EDGE_SHARE = 0.94;

/** Buluntu işaretinin yarı kenarı (px) — tuval 0,5× küçüldüğü için okunur sınır. */
export const PLAN_DETECTION_HALF_PX = 5;

/**
 * Çerçevenin CİHAZ uzayındaki sınırları (m) — `buildDataGrid`in `stats.origin`i
 * ile aynı yerleştirme. Sınırlar okunamazsa `null` (uydurma çerçeve yok).
 *
 * @param {{frame?:{widthM:number,lengthM:number}|null,
 *   origin?:{x:number,y:number}|null}} [input]
 * @returns {{xMin:number,xMax:number,yMin:number,yMax:number}|null}
 */
export function planBounds({ frame = null, origin = null } = {}) {
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  const originX = Number(origin?.x);
  const originY = Number(origin?.y);
  if (!(widthM > 0) || !(lengthM > 0)) return null;
  if (!Number.isFinite(originX) || !Number.isFinite(originY)) return null;
  return {
    xMin: originX,
    xMax: originX + widthM,
    yMin: originY,
    yMax: originY + lengthM,
  };
}

/**
 * Son `trailM` metrelik nokta dizisi (eskiden yeniye).
 *
 * Yol boyunca toplanır: cihaz hızlı giderse iz kısalmış gibi görünmez, çünkü
 * ölçüt ardışık noktalar arası GERÇEK mesafedir. Okunamayan nokta izi bölmez,
 * atlanır.
 *
 * @param {Array<{x:number,y:number}>} points
 * @param {{trailM?:number}} [options]
 * @returns {Array<{x:number,y:number}>}
 */
export function planTrail(points = [], { trailM = LIVE_PLAN_TRAIL_M } = {}) {
  const list = Array.isArray(points) ? points : [];
  const budget = Number.isFinite(Number(trailM)) && Number(trailM) > 0
    ? Number(trailM)
    : LIVE_PLAN_TRAIL_M;
  const trail = [];
  let total = 0;
  let previous = null;
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const x = Number(list[index]?.x);
    const y = Number(list[index]?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (previous) {
      total += Math.hypot(x - previous.x, y - previous.y);
      // Bütçeyi aşan nokta izin PARÇASI değildir: kırpılmış bir çizgi
      // "cihaz oraya kadar gitmiş" derdi.
      if (total > budget) break;
    }
    trail.push({ x, y });
    previous = { x, y };
  }
  return trail.reverse();
}

/**
 * Sayı oku — `null`/boş "0" DEĞİLDİR.
 *
 * `Number(null) === 0` tuzağı: okunamayan konum çerçevenin KENARINA (0) düşer
 * ve işaret oraya konmuş gibi görünürdü. Projedeki diğer modüllerle aynı kural
 * (`liveVoidEvidence.num`, `liveMiniView.clampTurnSeconds`).
 */
function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * İşaretin haritadaki yeri (saf).
 *
 * İşaret HÜCRE uzayındadır (0..1 çerçeve oranı — `liveVoidDraw.markFromPlan`),
 * harita ise CİHAZ uzayını çizer; oran `planBounds`in kendi sınırlarıyla metreye
 * çevrilir ve yerleştirme yine `projectToMap`ten geçer (ikinci bir yerleştirme
 * kuralı yok). `voidEvidence`in okuduğu saha konumuyla AYNI çevrim
 * (`liveVoidEvidence.scanPosition`): kartta "x 7.0 · y 7.7 m" yazan işaret
 * haritada da o noktadadır.
 *
 * Yarıçap: tuval KAREDİR, çerçeve kare değilse x/y ölçekleri ayrışır — yarıçap
 * ikisinin geometrik ortalamasıdır (kare çerçevede tam ölçü). Ölçü okunamazsa
 * yarıçap 0'dır; çizim en küçük görünür yarıçapı uygular.
 *
 * `supported` kararı BURADA VERİLMEZ: kimlik kümesi (`Set`/dizi) yalnız taşınır,
 * verilmezse hiçbir işaret mavi sayılmaz (uydurma kanıt yok).
 *
 * @param {Array} marks — `liveVoidDraw` işaretleri (`cellX` · `cellY` · `radiusM` · `id`)
 * @param {{bounds?:object|null, layout?:object|null, supported?:Set|Array|null}} [input]
 * @returns {Array<{id:string, px:number, py:number, radiusM:number,
 *   rPx:number, inside:boolean, supported:boolean}>} çerçeve/düzen yoksa BOŞ
 */
export function planMarkSpots(marks = [], { bounds = null, layout = null, supported = null } = {}) {
  const list = Array.isArray(marks) ? marks : [];
  if (list.length === 0 || !bounds || !layout) return [];
  const backed = supported instanceof Set
    ? supported
    : new Set(Array.isArray(supported) ? supported : []);
  const spanX = Number(bounds.xMax) - Number(bounds.xMin);
  const spanY = Number(bounds.yMax) - Number(bounds.yMin);
  if (!(spanX > 0) || !(spanY > 0)) return [];
  const scale = Math.sqrt((layout.size / spanX) * (layout.size / spanY));
  const spots = [];
  for (const mark of list) {
    const cellX = num(mark?.cellX);
    const cellY = num(mark?.cellY);
    if (cellX === null || cellY === null) continue;
    const spot = projectToMap(
      Number(bounds.xMin) + cellX * spanX,
      Number(bounds.yMin) + cellY * spanY,
      bounds,
      layout,
    );
    const radiusM = num(mark?.radiusM);
    const measured = radiusM !== null && radiusM > 0;
    const id = String(mark?.id ?? "");
    spots.push({
      id,
      px: spot.px,
      py: spot.py,
      radiusM: measured ? radiusM : 0,
      rPx: measured ? radiusM * scale : 0,
      inside: spot.u >= 0 && spot.u <= 1 && spot.v >= 0 && spot.v <= 1,
      supported: backed.has(id),
    });
  }
  return spots;
}

/**
 * İSTİKAMET OKU (2B): ölçülen iğne haritanın KENDİ izdüşümünden geçirilir.
 *
 * Açı YENİDEN HESAPLANMAZ: yön `hybrid/directionIndicator.facingPlaneVector`ten
 * (aynı iğne, aynı derece) gelir; burada yalnız uç noktası haritanın kendi
 * `projectToMap` dönüşümüyle yere oturtulur. Böylece oku harita ile AYNI dili
 * konuşur: kare olmayan çerçevede harita gerilirken ok da aynı oranda gerilir
 * (3B'deki eksen ölçeği kuralının aynısı).
 *
 * Ok, İMLECİN ÜZERİNDEN çıkar (3B iğne de son ölçüm noktasına takılır) ve
 * uzunluğu `facing.lengthM`dir — GÖSTERİM uzunluğu, ölçülen mesafe değil.
 *
 * Çizilemeyen durumlar SEBEBİYLE döner (ok uydurulmaz): kanıt yok · ölçüm yok ·
 * çerçeve yok · gösterim uzunluğu yok · nokta haritanın dışında · ok sığmıyor.
 *
 * @param {{facing?:object|null, last?:{x:number,y:number}|null,
 *   bounds?:object|null, layout?:object|null}} [input]
 * @returns {{ok:boolean, reason:string|null, from:{px,py}|null,
 *   to:{px,py}|null, deg:number|null, label:string|null, lengthM:number,
 *   shortened:boolean}|null} `facing` hiç verilmediyse `null` (satır da yok)
 */
export function planFacingArrow({ facing = null, last = null, bounds = null, layout = null } = {}) {
  if (facing === null || facing === undefined) return null;
  const empty = (reason) => ({
    ok: false,
    reason,
    from: null,
    to: null,
    deg: null,
    label: null,
    lengthM: 0,
    shortened: false,
  });
  const plane = facingPlaneVector(facing);
  if (!plane.ok) return empty(plane.reason);
  if (!last) return empty("ölçüm noktası yok");
  if (!bounds || !layout) return empty("harita çerçevesi yok");
  const lengthM = num(facing?.lengthM);
  if (lengthM === null || lengthM <= 0) return empty("gösterim uzunluğu ölçülemedi");
  const anchor = projectToMap(last.x, last.y, bounds, layout);
  if (!(anchor.u >= 0 && anchor.u <= 1 && anchor.v >= 0 && anchor.v <= 1)) {
    return empty("ölçüm noktası haritanın dışında");
  }
  const dx = plane.ux * lengthM;
  const dy = plane.uy * lengthM;
  // Ucu haritanın İÇİNDE tutan en büyük ölçek (yön değişmez, uzunluk kısalır).
  const axisFit = (delta, max, min, value) => {
    if (delta > 0) return (max - value) / delta;
    if (delta < 0) return (min - value) / delta;
    return Infinity;
  };
  const fit = Math.min(
    axisFit(dx, Number(bounds.xMax), Number(bounds.xMin), Number(last.x)),
    axisFit(dy, Number(bounds.yMax), Number(bounds.yMin), Number(last.y)),
  );
  const scale = Math.max(0, Math.min(1, Number.isFinite(fit) ? fit * PLAN_FACING_EDGE_SHARE : 1));
  if (!(scale > 0)) return empty("ok haritaya sığmıyor");
  const tip = projectToMap(last.x + dx * scale, last.y + dy * scale, bounds, layout);
  return {
    ok: true,
    reason: null,
    from: { px: anchor.px, py: anchor.py },
    to: { px: tip.px, py: tip.py },
    deg: plane.deg,
    label: plane.label,
    // ÇİZİLEN uzunluk (kısaltılmış olabilir) — gösterim uzunluğu.
    lengthM: Number((lengthM * scale).toFixed(3)),
    shortened: scale < 1,
  };
}

/**
 * BULUNTU İŞARETLERİ (2B): tespitlerin SAHADAKİ konumlarını haritaya koyar.
 *
 * "Cihaz nerede, buluntu nerede" sorusunun iki yarısı: imleç cihazı, bu
 * işaretler buluntuları gösterir. Konum dönüşümü YENİDEN YAZILMAZ: tespit
 * `liveAnalysis.withScanPosition`ten `scanX/scanY` taşır (üretim dönüşümü) ve
 * burada yalnız haritanın kendi izdüşümünden geçer. `scanX` yoksa işaret
 * ÇİZİLMEZ (çerçeve göreli sayıyı "sahadaki buluntu" diye sunma).
 *
 * Renk 3B gövdeyle AYNI kuraldan (`structureMeshes.detectionBodyColor`):
 * kutupluluk ölçüldüyse mavi/kırmızı, yoksa tür rengi. Numaralar listedeki
 * sırayla aynıdır (`1..N`) — kartta "27. BOŞLUK" diyen satır haritada 27'dir.
 *
 * @param {Array} detections — `panel.analysis.detections` (scanX/scanY taşır;
 *   panel `rowIndex` + `number` ekler)
 * @param {{bounds?:object|null, layout?:object|null,
 *   selected?:Set|Array|null}} [input] — `selected`: SEÇİLİ tespit indeksleri
 *   (`panel.selectedIndices` — 3B gövde vurgusuyla AYNI kaynak). Karar
 *   burada VERİLMEZ, yalnız taşınır; verilmezse hiçbir kare seçili sayılmaz.
 * @returns {Array<{index:number, px:number, py:number, inside:boolean,
 *   color:string, sign:number|null, type:string, selected:boolean}>}
 */
export function planDetectionSpots(detections = [], {
  bounds = null, layout = null, selected = null,
} = {}) {
  const list = Array.isArray(detections) ? detections : [];
  if (list.length === 0 || !bounds || !layout) return [];
  const picked = selected instanceof Set
    ? selected
    : new Set(Array.isArray(selected) ? selected : []);
  const spots = [];
  list.forEach((det, position) => {
    const x = num(det?.scanX);
    const y = num(det?.scanY);
    if (x === null || y === null) return;
    const spot = projectToMap(x, y, bounds, layout);
    const sign = num(det?.sign);
    const number = num(det?.number);
    spots.push({
      // Numara LİSTENİN numarasıdır (`row.number`); yoksa tespit sırası.
      index: number !== null ? number : position + 1,
      px: spot.px,
      py: spot.py,
      inside: spot.u >= 0 && spot.u <= 1 && spot.v >= 0 && spot.v <= 1,
      color: cssHex(detectionBodyColor(det)),
      sign,
      type: String(det?.type || ""),
      selected: picked.has(num(det?.rowIndex)),
    });
  });
  return spots;
}

/** three.js hex rengi (0xRRGGBB) → CSS dizesi. */
function cssHex(value) {
  const hex = Math.max(0, Math.min(0xffffff, Math.round(Number(value) || 0)));
  return `#${hex.toString(16).padStart(6, "0")}`;
}

/**
 * Dikdörtgen planı (m) haritanın KENDİ izdüşümüne çevir — ikinci ölçek yok.
 *
 * Duvarlar halkanın ardışık köşeleridir; kılavuzlar `buildingCorners`in
 * yatay/dikey uzatma çizgileridir; ölçü etiketi yalnız 1,5 m ve üstü kenara
 * yazılır (kısa kenarlarda yazı haritayı yutar).
 *
 * @param {object|null} outline — `planBuildingOutline` çıktısı
 * @param {{bounds:object|null, layout:object|null}} [input]
 * @returns {{walls:Array, corners:Array, guides:Array, labels:Array}|null}
 */
export function planOutlineSpots(outline = null, { bounds = null, layout = null } = {}) {
  if (!outline || outline.ok !== true || !bounds || !layout) return null;
  if (!Array.isArray(outline.loop) || outline.loop.length < 4) return null;
  const toPx = (x, y) => projectToMap(x, y, bounds, layout);
  const loop = outline.loop.map((point) => {
    const spot = toPx(point.x, point.y);
    return { px: spot.px, py: spot.py };
  });
  const walls = [];
  const labels = [];
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    walls.push({ x1: a.px, y1: a.py, x2: b.px, y2: b.py });
    const side = outline.segments[i];
    const lengthM = Number(side?.lengthM);
    if (Number.isFinite(lengthM) && lengthM >= 1.5) {
      labels.push({
        px: (a.px + b.px) / 2,
        py: (a.py + b.py) / 2,
        orientation: side.orientation,
        text: `${lengthM.toFixed(1).replace(".", ",")} m`,
      });
    }
  }
  const corners = outline.corners.map((corner) => {
    const spot = toPx(corner.x, corner.y);
    return {
      px: spot.px,
      py: spot.py,
      x: corner.x,
      y: corner.y,
      horizontalM: corner.horizontalM,
      verticalM: corner.verticalM,
    };
  });
  const guides = (outline.guides || []).map((guide) => {
    const a = toPx(guide.x1, guide.y1);
    const b = toPx(guide.x2, guide.y2);
    return {
      orientation: guide.orientation,
      at: guide.at,
      x1: a.px,
      y1: a.py,
      x2: b.px,
      y2: b.py,
    };
  });
  return { walls, corners, guides, labels };
}

/**
 * Haritanın TEK modeli: hücre düzeni + imleç + iz + operatör işaretleri.
 *
 * @param {{cells?:Array, gridRes?:number, frame?:object|null,
 *   origin?:{x:number,y:number}|null, points?:Array, marks?:Array,
 *   supported?:Set|Array|null, facing?:object|null, detections?:Array,
 *   width?:number, height?:number, trailM?:number, pad?:object|null}} [input]
 *   `detections`: `panel.analysis.detections` — `scanX/scanY` taşıyan BULUNTULAR;
 *   harita yalnız onların yerini gösterir, tespit hükmü vermez.
 *   `selected`: seçili tespit indeksleri — listedeki numara ile haritadaki kare
 *   AYNI ANDA vurgulanır (3B gövde vurgusuyla tek kaynak: `selectedIndices`).
 *   `facing`: son ölçümün iğnesi (`liveSurface.drawSurface` → surface modeli);
 *   verilmezse istikamet satırı da yazılmaz (uydurma ok yok).
 *   `pad`: cetvel payı — verilirse kare bu kadar İÇERİ kayar ve tuval büyür;
 *   verilmezse eski davranış (kare tuval, pay yok) korunur.
 * @returns {{layout:object, bounds:object|null, canvas:{width:number,height:number},
 *   compass:object,
 *   cursor:{px:number,py:number,u:number,v:number,inside:boolean}|null,
 *   trail:Array<{px:number,py:number,inside:boolean}>,
 *   facingArrow:object|null,
 *   marks:Array<object>, cells:number, gridRes:number}}
 */
export function planMapModel({
  cells = [],
  gridRes = 0,
  frame = null,
  origin = null,
  points = [],
  marks = [],
  supported = null,
  facing = null,
  detections = [],
  // YAPI AYAK İZLERİ: montaj bileşenleri (oda/koridor) ve birleşik gövdeler.
  // Plan geometrisi 3B gövdeyle AYNI kaynaktan gelir; verilmezse ham tespit
  // kutuları kullanılır (eski davranış).
  bodies = [],
  assembly = null,
  selected = null,
  width = LIVE_PLAN_SIZE,
  height = LIVE_PLAN_SIZE,
  trailM = LIVE_PLAN_TRAIL_M,
  pad = null,
} = {}) {
  const list = Array.isArray(cells) ? cells : [];
  // Pay YERLEŞİMİN içindedir: imleç, iz, işaret ve ok aynı `layout`tan geçer,
  // yani cetvel eklenince hiçbiri kareye göre yeniden hesaplanmaz.
  const shiftX = Math.max(0, Number(pad?.left) || 0);
  const shiftY = Math.max(0, Number(pad?.top) || 0);
  const layout = unifiedMapLayout(list, width, height, gridRes);
  layout.ox += shiftX;
  layout.oy += shiftY;
  const canvas = {
    width: layout.size + shiftX + Math.max(0, Number(pad?.right) || 0),
    height: layout.size + shiftY + Math.max(0, Number(pad?.bottom) || 0),
  };
  const bounds = planBounds({ frame, origin });
  // Hücre adımı (m) — birleştirmenin kullandığı AYNI formül; okunamazsa null
  // ve çizim modülü kutuların en küçük kenarından türetir (kaynak yazılır).
  const frameW = num(frame?.widthM);
  const frameL = num(frame?.lengthM);
  const frameRes = num(gridRes);
  const cellM = frameW !== null && frameL !== null && frameRes !== null && frameW > 0 && frameL > 0 && frameRes > 0
    ? (frameW + frameL) / 2 / frameRes
    : null;
  // GEOMETRİ KAYNAĞI TEK: montaj → birleşik gövde → ham tespit. 3B sahne de
  // aynı fonksiyonu okur (`structureFootprintRects`), ikinci kural yok.
  const structure = structureFootprintRects({ bodies, assembly, frame, origin });
  const outline = planBuildingOutline(detections, {
    cellM,
    rects: structure.rects,
    source: structure.source,
  });
  const source = Array.isArray(points) ? points : [];
  let last = null;
  for (let index = source.length - 1; index >= 0; index -= 1) {
    const x = Number(source[index]?.x);
    const y = Number(source[index]?.y);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      last = { x, y };
      break;
    }
  }
  const inside = (u, v) => u >= 0 && u <= 1 && v >= 0 && v <= 1;
  let cursor = null;
  let trail = [];
  if (bounds) {
    if (last) {
      const spot = projectToMap(last.x, last.y, bounds, layout);
      cursor = { px: spot.px, py: spot.py, u: spot.u, v: spot.v, inside: inside(spot.u, spot.v) };
    }
    trail = planTrail(source, { trailM }).map((point) => {
      const spot = projectToMap(point.x, point.y, bounds, layout);
      return { px: spot.px, py: spot.py, inside: inside(spot.u, spot.v) };
    });
  }
  return {
    layout,
    bounds,
    canvas,
    // CETVEL: pusula çerçevesi + ÖLÇÜLEN ölçek çubuğu. Harita eksenini anlatır;
    // "kuzey" iddiası yok (künye yazar).
    compass: planCompassModel({ layout, bounds }),
    cursor,
    trail,
    // İstikamet oku imleçten çıkar: ölçüm yoksa okun da takılacak yeri yoktur.
    facingArrow: planFacingArrow({ facing, last, bounds, layout }),
    // İşaretler de AYNI çerçeveden yerleşir; çerçeve yoksa konumlanmaz.
    marks: planMarkSpots(marks, { bounds, layout, supported }),
    // BULUNTULAR: 3B'de çizilen tespitlerin 2B karşılığı (aynı sahada konum).
    detectionSpots: planDetectionSpots(detections, { bounds, layout, selected }),
    // DİKDÖRTGEN PLAN (CAD): duvarlar + 90° köşeler + kılavuzlar + kenar ölçüleri.
    // Model yoksa (ölçü yok) `null` — haritada çizim de künyede cümle de olmaz.
    outline: planOutlineSpots(outline, { bounds, layout }),
    outlineText: buildingOutlineText(outline),
    last,
    cells: layout.filledCount,
    gridRes: layout.res,
  };
}

/**
 * Künyenin İŞARET parçası.
 *
 * Yalnız SAYILANI yazar: kaç işaret konmuş (operatör girdisi) ve kaçı mavi
 * çizildi. Mavi = cihaz verisinde düşüş hükmü (`liveVoidEvidence`); eşik
 * ölçülmediyse hiçbir işaret destekli olmaz ve cümle yalnız sayıyı söyler —
 * "0'ı veride düşüş" gibi ÖLÇÜLMEMİŞ bir hüküm yazılmaz.
 *
 * @param {Array} marks — modelin işaret noktaları (`supported` taşır)
 * @returns {string} işaret yoksa boş dize
 */
export function planMarkText(marks = []) {
  const list = (Array.isArray(marks) ? marks : []).filter(Boolean);
  if (list.length === 0) return "";
  const backed = list.filter((mark) => mark.supported === true).length;
  return backed > 0
    ? `${list.length} işaret · ${backed}'i mavi (veride düşüş)`
    : `${list.length} işaret`;
}

/**
 * İstikamet satırının metni (okun kendisi metni taşımaz: künye yazar).
 *
 * Çizildiyse ÖLÇÜLEN derece ve çerçeve uyarısı yazılır (etiket iğneden gelir);
 * çizilemediyse SEBEP yazılır — "yön var" gibi okunacak sessiz bir boşluk yok.
 *
 * @param {object|null} arrow — `planFacingArrow` çıktısı
 * @returns {string} `facing` hiç verilmediyse boş dize
 */
export function planFacingText(arrow = null) {
  if (!arrow) return "";
  if (arrow.ok !== true) return `yön oku yok — ${arrow.reason}`;
  return arrow.label ? `yön oku ${arrow.label}` : "yön oku";
}

/**
 * Haritanın tek satır künyesi — panel cümle KURMAZ.
 *
 * Konum biçimi `objectSummary.formatObjectScanPosition`tir: listedeki "konum
 * x 7.0 · y 7.7 m" ile birebir aynı (ikinci bir biçimleyici yazma). İşaret
 * sayısı varsa cümlenin SONUNA eklenir (ölçüm yokken de işaretler görünür).
 *
 * Manyetik iz çizilirken (`magneticNote`) künye ızgara son noktasını DEĞİL,
 * izin son adımını + başını anlatır; tarama ızgarası satır SONUNA düşer.
 * `magneticNote` `magneticPositionNote`un kendi metnidir (ikinci biçim yok).
 *
 * @param {object|null} model
 * @param {{positionNote?:string, magneticNote?:string}} [options]
 * @returns {string} ölçüm yoksa sebebi yazar (sayı uydurulmaz)
 */
export function planMapText(model = null, { positionNote = "", magneticNote = "" } = {}) {
  if (!model) return "";
  const markText = planMarkText(model.marks);
  const facingText = planFacingText(model.facingArrow);
  // BULUNTU sayısı: haritadaki karelerin kaçı çizildi (listeyle aynı sayı).
  const found = Array.isArray(model.detectionSpots) ? model.detectionSpots.length : 0;
  const foundText = found > 0 ? `${found} buluntu` : "";
  // CAD planı varsa künyeye girer; yoksa "0 köşe" gibi boş bir hüküm yazılmaz.
  const outlineText = String(model.outlineText || "").trim();
  const withMarks = (base) => [base, foundText, outlineText, markText, facingText].filter(Boolean).join(" · ");
  const cells = Math.max(0, Math.floor(Number(model.cells) || 0));
  const gridText = cells > 0 ? `tarama: ${cells} hücre` : "";
  const magnetic = String(magneticNote || "").trim();
  if (magnetic) {
    // Manyetik iz ÖNCE: son adım + baş. Izgara yalnız ikincil ayrıntıdır.
    const primary = withMarks(magnetic);
    return gridText ? `${primary} · ${gridText}` : primary;
  }
  if (!model.last) {
    // Konum kaynağı reddedildiyse "ölçüm yok" yanlış okunur (veri AKIYOR, ama
    // konum değil): künye ÖLÇÜLEN sebebi yazar (`positionSource` tek kaynak).
    const blocked = String(positionNote || "").trim();
    return withMarks(blocked || LIVE_PLAN_NO_MEASUREMENT);
  }
  const where = formatObjectScanPosition({ scanX: model.last.x, scanY: model.last.y });
  const base = cells > 0
    ? `son nokta: ${where} · ${cells} hücre`
    : `son nokta: ${where}`;
  // Konum çifti eğim/yönelim ise harita YİNE çizilir (harita modu) ama künye
  // "son nokta … m" diye susmaz: ölçülen sebep AYNI satırda durur
  // (`positionSource` tek kaynak), yoksa harita konum iddia ediyor gibi okunur.
  const blocked = String(positionNote || "").trim();
  return withMarks(blocked ? `${base} · ${blocked}` : base);
}
