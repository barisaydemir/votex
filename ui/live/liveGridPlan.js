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
 *  - **Koordinat uzayı değişirse kafes YENİDEN çözülür**: canlı pencere yalnız
 *    BÜYÜR; pencere bir turda küçüldüyse noktalar başka bir uzaya yerleşmiştir
 *    (ölçüldü: birim uzayı 131 birim → operatör metrajı 12 m; hücre 1 "m"
 *    kalınca res 12'de donuyor ve sıfırdan plana göre tespit 36 → 68 farkı
 *    doğuyordu). Küçülme ölçütü `SPACE_SHRINK_TOLERANCE` (yuvarlama payı).
 *  - **Destek bütçesi (`LIVE_GRID_MAX_SUPPORT`)**: ızgara, hücre başına en çok
 *    bu kadar ölçüm düşecek kadar ince olmak ZORUNDA. Dondurulmuş hücre boyu
 *    başka bir koordinat uzayından gelirse (birim uzayı → metre çerçevesi)
 *    hücre 1 "m" kalıyor ve 12 m'lik çerçeve 12×12 = 144 hücreye çöküyordu;
 *    ölçüldü (`reports/canli-sinyal/nokta-sabitleme.md`): 144 hücrede hücre
 *    başına 20–64 ölçüm ortalanıyor, yüzey düz plaka oluyor ve tespit 1–3'e
 *    düşüyor; aynı noktalar sıfırdan planlanınca destek 1 ve tespit 3–68.
 *    Eşik ölçümden: sağlıklı planda destek 1–2, kaba plakada 20–64.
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
 * Hücre başına azami ÖLÇÜM (destek bütçesi). Ölçüm (`nokta-sabitleme.md`):
 * sağlıklı canlı planda hücre başına 1–2 ölçüm, tespit kayıt başına onlarca;
 * 12×12'ye çöken plakada 20–64 ölçüm, tespit 1–3. Bu yüzden ızgara,
 * `n / res² ≤ 2` olacak kadar ince tutulur — kaba plaka üretime giremez.
 */
export const LIVE_GRID_MAX_SUPPORT = 2;

/**
 * Pencere KÜÇÜLME payı: canlı pencere yalnız büyür, bu yüzden %1'lik bir
 * küçülme bile koordinat uzayının değiştiğini söyler (2 ondalık yuvarlama payı).
 */
const SPACE_SHRINK_TOLERANCE = 0.99;

/**
 * Bir çizim turunun kafes sıfırlamasını sayaca ekle (saf).
 *
 * Sayaç hâli `{count, last}`; başlangıç `null` da olabilir. Neden: birim →
 * metre geçişi sahada gerçekten tetikleniyor mu sorusu yalnız `spaceReset`
 * bayrağıyla cevaplanamıyordu (bayrak tek turda okunup atılıyordu). Sayaç
 * `planLiveGrid`in kararını TOKLAR, kendi kararını vermez: yalnız
 * `plan.spaceReset === true` olan turlar sayılır.
 *
 * @param {{count?:number,last?:object|null}|null} previous — önceki sayaç
 * @param {object|null} previousPlan — ÖNCEKİ turun planı (geçişin "nereden"i)
 * @param {object|null} plan — bu turun planı (`spaceReset` kararı buradan)
 * @returns {{count:number,last:object|null}} yeni sayaç (girdi değişmez)
 */
export function nextGridResetDiag(previous, previousPlan, plan) {
  const diag = {
    count: Math.max(0, Math.floor(Number(previous?.count) || 0)),
    last: previous?.last ?? null,
  };
  if (!plan || plan.spaceReset !== true) return diag;
  const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);
  return {
    count: diag.count + 1,
    last: {
      fromWidthM: num(previousPlan?.frame?.widthM),
      fromLengthM: num(previousPlan?.frame?.lengthM),
      fromCellM: num(previousPlan?.cellM),
      fromRes: num(previousPlan?.gridRes),
      widthM: num(plan.frame?.widthM),
      lengthM: num(plan.frame?.lengthM),
      cellM: num(plan.cellM),
      res: num(plan.gridRes),
    },
  };
}

/**
 * Sayaç satırı — TEK biçim (panel cümle kurmaz).
 *
 * Sıfır sıfırlamada "kafes sıfırı 0" yazar: satırın var olması ölçümün
 * çalıştığını söyler (boş satır "tanı yok" sanılırdı).
 *
 * @param {{count?:number,last?:object|null}|null} diag
 */
export function gridResetText(diag) {
  const count = Math.max(0, Math.floor(Number(diag?.count) || 0));
  if (!(count > 0)) return "kafes sıfırı 0";
  const last = diag?.last || null;
  if (!last) return `kafes sıfırı ${count}`;
  // Tek biçim: Türkçe ondalık virgül; `digits` 0 → tam sayı (res).
  const fmt = (value, digits = 1) => {
    const n = Number(value);
    return Number.isFinite(n) ? String(Number(n.toFixed(digits))).replace(".", ",") : "?";
  };
  return `kafes sıfırı ${count} · son ${fmt(last.fromWidthM)}×${fmt(last.fromLengthM)} → ${fmt(last.widthM)}×${fmt(last.lengthM)} m`
    + ` · hücre ${fmt(last.fromCellM)} → ${fmt(last.cellM)} m`
    + ` · res ${fmt(last.fromRes, 0)} → ${fmt(last.res, 0)}`;
}

/**
 * Canlı ızgara planı.
 *
 * @param {{frame?:{widthM:number,lengthM:number}|null, points?:Array,
 *   previous?:object|null, originAtZero?:boolean}} input
 *   `previous`: önceki turun planı (kutu `surface.gridPlan`te durur) — hücre
 *   boyu ve taban oradan devralınır.
 * @returns {{frame:{widthM:number,lengthM:number}, gridRes:number,
 *   origin:{x:number,y:number}, cellM:number, cellWidthM:number,
 *   cellLengthM:number, spaceReset:boolean, reanchored:boolean,
 *   supportRes:number, capped:boolean}|null}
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
  // KOORDİNAT UZAYI DEĞİŞTİ Mİ? Canlı pencere monoton büyür; küçülme = yeni
  // uzay (birim → metre, yeni alan). O hâlde donmuş hücre boyu/taban GEÇERSİZ.
  const prevW = Number(previous?.frame?.widthM);
  const prevL = Number(previous?.frame?.lengthM);
  const spaceChanged = prevW > 0 && prevL > 0
    && (width < prevW * SPACE_SHRINK_TOLERANCE || length < prevL * SPACE_SHRINK_TOLERANCE);
  const cellM = prevCell > 0 && !spaceChanged
    ? prevCell
    : (explicitRes > 0
      ? Math.max(width, length) / explicitRes
      : (Number.isFinite(spacing) && spacing > 0
        ? spacing
        : Math.max(width, length) / DATA_GRID_DEFAULT_RES));
  if (!(cellM > 0)) return null;

  const prevX = Number(previous?.origin?.x);
  const prevY = Number(previous?.origin?.y);
  const fresh = spaceChanged || !(Number.isFinite(prevX) && Number.isFinite(prevY));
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
  // DESTEK TABANI: donmuş hücre boyu eski bir koordinat uzayından gelmiş
  // olabilir (birim → metre). O hâlde `wanted` çok küçük kalır ve bütün
  // ölçümler birkaç hücreye ortalanır; taban bunu engeller.
  const measured = (Array.isArray(points) ? points : []).reduce(
    (count, p) => (Number.isFinite(Number(p?.x)) && Number.isFinite(Number(p?.y)) ? count + 1 : count),
    0,
  );
  const supportRes = measured > 0
    ? Math.ceil(Math.sqrt(measured / LIVE_GRID_MAX_SUPPORT))
    : 0;
  const target = Math.max(wanted, supportRes);
  const capped = target > DATA_GRID_MAX_RES;
  const res = Math.max(
    DATA_GRID_MIN_RES,
    Math.min(DATA_GRID_MAX_RES, Math.max(1, target)),
  );
  const frameW = Number(spanX.toFixed(2));
  const frameL = Number(spanY.toFixed(2));
  return {
    frame: { widthM: frameW, lengthM: frameL, square: Math.abs(frameW - frameL) < 1e-6 },
    gridRes: res,
    // Destek bütçesinin istediği taban (tanı/test için; çizim kararı `res`).
    supportRes,
    origin: { x: Number(ox.toFixed(4)), y: Number(oy.toFixed(4)) },
    // Hedef hücre (donmuş) + çizilen ızgaranın GERÇEK hücre boyu.
    cellM,
    cellWidthM: frameW / res,
    cellLengthM: frameL / res,
    // Koordinat uzayı değiştiği için kafes sıfırdan çözüldü (tanı/test).
    spaceReset: spaceChanged,
    reanchored: !fresh && (ox !== prevX || oy !== prevY),
    capped,
  };
}
