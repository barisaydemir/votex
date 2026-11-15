/**
 * liveGridPlan.js — CANLI IZGARA KAFESİ: hücre boyu metre cinsinden SABİT,
 * taban (origin) kafese çakılı.
 *
 * Neden ayrı bir karar: canlı akışta pencere her turda büyür
 * (`liveFrameFromBounds`, ölçülen sınıra tam oturur) ve ızgara her turda
 * yeniden kurulunca **aynı yer başka hücreye** düşüyordu. Ölçüldü
 * (`reports/canli-sinyal/kayma-mekanizma.md`): çözünürlük 30 turda 17–29 kez
 * değişiyor, hayatta kalan tespitler turdan tura p90 **1,85–2,11 m** kayıyor,
 * 30 turda 17–178 tespit eklenip 17–139 geri çekiliyordu.
 *
 * Kural (tek yerde, ikinci hesap yok):
 *  - Hücre boyu İLK ölçülen sıklıktan (`estimateSpacingM`) alınır ve DONDURULUR
 *    (`cellM`); sonraki turlar onu yeniden ölçmez. Sıklık tahmini 0,1↔0,3
 *    arasında oynayınca `res` 3 kata kadar sıçrıyordu — bu kaynağı kapatır.
 *  - Taban (origin) İLK turda verinin alt sınırına çakılır; veri altına inerse
 *    TAM hücre kaydırılır, böylece kafes fazı korunur: mevcut hücre sınırları
 *    kaymaz, sona hücre eklenir.
 *  - Çizilen pencere AYNEN canlı penceredir (sıkı, `liveFrameFromBounds`);
 *    yalnız kapsam için büyütülür. Kare çerçeve kurulmaz — haritanın boş
 *    alan maliyeti olmasın.
 *  - Hücre tavanı (`DATA_GRID_MAX_RES`) aşılırsa hücre KABALAŞIR (ölçülen
 *    sınır) ve `capped` bayrağı bunu söyler; uydurma hücre üretilmez.
 *
 * YALNIZ CANLI ÖLÇÜLEN YOL: oynatma kaydın kendi planını, veri yokken operatör
 * çerçevesi eski (ortalanan) davranışı kullanır. HİBRİT/CSV/görüntü yolları
 * `buildDataGrid`i bu modülsüz çağırır ve değişmez.
 */

import {
  DATA_GRID_DEFAULT_RES,
  DATA_GRID_MAX_RES,
  DATA_GRID_MIN_RES,
  dataPointBounds,
  estimateSpacingM,
} from "../hybrid/dataGrid.js";

/** Faz korunumu payı (m): kayan nokta gürültüsü hücre kaydırmasın. */
const LATTICE_EPS_M = 1e-9;

/**
 * Canlı ızgara planı.
 *
 * @param {{frame?:{widthM:number,lengthM:number}|null, points?:Array,
 *   previous?:object|null, originAtZero?:boolean}} input
 *   `previous`: önceki turun planı (kutu `surface.gridPlan`te durur) — hücre
 *   boyu ve taban oradan devralınır.
 * @returns {{frame:{widthM:number,lengthM:number}, gridRes:number,
 *   origin:{x:number,y:number}, cellM:number, cellWidthM:number,
 *   cellLengthM:number, resChanged:boolean, reanchored:boolean,
 *   capped:boolean}|null}
 */
export function planLiveGrid({ frame = null, points = [], previous = null, gridRes = 0, originAtZero = false } = {}) {
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  if (!(width > 0) || !(length > 0)) return null;
  const bounds = dataPointBounds(points);
  const spacing = Number(estimateSpacingM(points));
  const prevCell = Number(previous?.cellM);
  // Çağıran AÇIK bir çözünürlük verdiyse (canlı panelin ilk turu) o korunur:
  // hücre boyu ondan türetilir, sonraki turlar donmuş değeri devralır.
  const explicitRes = Number(gridRes) > 0 ? Math.round(Number(gridRes)) : 0;
  const cellM = prevCell > 0
    ? prevCell
    : (explicitRes > 0
      ? Math.max(width, length) / explicitRes
      : (Number.isFinite(spacing) && spacing > 0
        ? spacing
        : Math.max(width, length) / DATA_GRID_DEFAULT_RES));
  if (!(cellM > 0)) return null;

  const prevX = Number(previous?.origin?.x);
  const prevY = Number(previous?.origin?.y);
  const fresh = !(Number.isFinite(prevX) && Number.isFinite(prevY));
  // `originAtZero`: noktalar ZATEN 0…çerçeve yerel uzayında üretildiyse (adım
  // ızgarası) taban 0'dır. Aksi hâlde ilk hücre merkezi (0,5 hücre) haritayı
  // kaydırır ve 2B merkez radarın çerçeve merkezinden farklı çıkar.
  let ox = fresh ? (originAtZero ? 0 : (bounds?.xMin ?? 0)) : prevX;
  let oy = fresh ? (originAtZero ? 0 : (bounds?.yMin ?? 0)) : prevY;
  // TABAN KAFESE ÇAKILI: veri alt sınıra inerse TAM hücre kaydır (faz korunur).
  if (bounds) {
    if (bounds.xMin < ox - LATTICE_EPS_M) {
      ox -= Math.ceil((ox - bounds.xMin) / cellM) * cellM;
    }
    if (bounds.yMin < oy - LATTICE_EPS_M) {
      oy -= Math.ceil((oy - bounds.yMin) / cellM) * cellM;
    }
  }

  // Kapsama: pencere korunur, veri taşarsa pencere o kadar büyür.
  const spanX = Math.max(width, bounds ? bounds.xMax - ox : 0);
  const spanY = Math.max(length, bounds ? bounds.yMax - oy : 0);
  const span = Math.max(spanX, spanY);
  const wanted = Math.ceil(span / cellM - LATTICE_EPS_M);
  const capped = wanted > DATA_GRID_MAX_RES;
  const res = Math.max(
    DATA_GRID_MIN_RES,
    Math.min(DATA_GRID_MAX_RES, Math.max(1, wanted)),
  );
  const frameW = Number(spanX.toFixed(2));
  const frameL = Number(spanY.toFixed(2));
  return {
    frame: { widthM: frameW, lengthM: frameL, square: Math.abs(frameW - frameL) < 1e-6 },
    gridRes: res,
    origin: { x: Number(ox.toFixed(4)), y: Number(oy.toFixed(4)) },
    // Hedef hücre (donmuş) + çizilen ızgaranın GERÇEK hücre boyu.
    cellM,
    cellWidthM: frameW / res,
    cellLengthM: frameL / res,
    resChanged: Number(previous?.gridRes) !== res,
    reanchored: !fresh && (ox !== prevX || oy !== prevY),
    capped,
  };
}
