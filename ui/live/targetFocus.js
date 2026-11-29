/**
 * targetFocus.js — HEDEF ODAKLI İNCELEME PENCERESİ (saf + testli).
 *
 * Neden: tespit edilen hedefin ayrıntısı isteniyor, ama cihaz konum/yön
 * ölçmediği için "yeniden tarama" ancak operatörün hedef üstünde yürümesiyle
 * olur. Yazılımın yapabileceği iki şey var: (1) hedefin çevresinde bir PENCERE
 * tanımlayıp analizi yalnız o pencerede koşmak, (2) pencereyi operatöre rehber
 * olarak göstermek. Bu modül ikisinin de TEK kuralını taşır.
 *
 * Sınırlar (metinde yazılır):
 *  - Pencere METRE DEĞİL, ızgara hücresi cinsinden tanımlanır: canlı haritada
 *    hücre tarama sırasıdır, metre iddiası yoktur.
 *  - Pencere ölçülmüş ayak izinden türer (`detection.widthM`/`lengthM` > 0);
 *    ölçüsüz tespitte pencere ÜRETİLMEZ (uydurma kutu yok).
 *  - "Aynı cisim" iddiası burada kurulmaz: özet yalnız hücre/tespit SAYISI ve
 *    örtüşme oranını yazar.
 *
 * Karar/hesap BURADA; panel yalnız bağlar (ikinci bir pencere kuralı yazma).
 */

/** Hedefin çevresine eklenen hücre payı (ayak izi + bu). */
export const FOCUS_MARGIN_CELLS = 2;

/** Pencere en az bu kadar hücre genişliğinde olur (tek hücre "pencere" değildir). */
export const FOCUS_MIN_CELLS = 3;

/** Pencere metninde kaynak cümlesi. */
export const FOCUS_SOURCE_NOTE = "pencere: ölçülen ayak izi + hücre payı";

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Hücre aralığını ızgara sınırına kırp. */
function clampCell(value, res) {
  return Math.max(0, Math.min(res - 1, Math.floor(value)));
}

/**
 * Hedefin çevresindeki pencere (hücre indeksleri).
 *
 * `marginCells`/`minCells` ölçüm için dışarıdan verilebilir (varsayılan üretim
 * sabitleridir); verilmezse davranış DEĞİŞMEZ.
 *
 * @param {{detection?:object|null, frame?:{widthM:number,lengthM:number}|null,
 *   gridRes?:number, marginCells?:number, minCells?:number}} [input]
 * @returns {{gxMin:number, gxMax:number, gyMin:number, gyMax:number,
 *   colCount:number, rowCount:number, cellCount:number,
 *   note:string}|null} ölçüsüz hedefte `null`
 */
export function focusWindowFor({
  detection = null,
  frame = null,
  gridRes = 0,
  marginCells = FOCUS_MARGIN_CELLS,
  minCells = FOCUS_MIN_CELLS,
} = {}) {
  const res = Math.floor(Number(gridRes) || 0);
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  if (!(res > 0) || !(width > 0) || !(length > 0)) return null;
  const x = num(detection?.x);
  const z = num(detection?.z);
  const wM = Number(detection?.widthM);
  const lM = Number(detection?.lengthM);
  if (x === null || z === null) return null;
  if (!Number.isFinite(wM) || !Number.isFinite(lM) || wM <= 0 || lM <= 0) return null;

  const margin = Number.isFinite(Number(marginCells)) && Number(marginCells) >= 0
    ? Math.floor(Number(marginCells))
    : FOCUS_MARGIN_CELLS;
  const minCellsWanted = Number.isFinite(Number(minCells)) && Number(minCells) >= 1
    ? Math.floor(Number(minCells))
    : FOCUS_MIN_CELLS;
  const cellW = width / res;
  const cellH = length / res;
  const halfX = (wM / 2) / cellW + margin;
  const halfY = (lM / 2) / cellH + margin;
  const gxMin = clampCell(x / cellW - halfX, res);
  const gxMax = clampCell(x / cellW + halfX, res);
  const gyMin = clampCell(z / cellH - halfY, res);
  const gyMax = clampCell(z / cellH + halfY, res);

  // Asgari pencere: hedef tek hücreye düşse bile komşuluğu görülsün.
  const grow = (min, max) => {
    let a = min;
    let b = max;
    while (b - a + 1 < minCellsWanted) {
      if (a > 0) a -= 1;
      if (b - a + 1 < minCellsWanted && b < res - 1) b += 1;
      if (a === 0 && b === res - 1) break;
    }
    return { a, b };
  };
  const gx = grow(gxMin, gxMax);
  const gy = grow(gyMin, gyMax);

  const colCount = gx.b - gx.a + 1;
  const rowCount = gy.b - gy.a + 1;
  return {
    gxMin: gx.a,
    gxMax: gx.b,
    gyMin: gy.a,
    gyMax: gy.b,
    colCount,
    rowCount,
    cellCount: colCount * rowCount,
    note: `odak penceresi ${colCount}×${rowCount} hücre (${FOCUS_SOURCE_NOTE}) · hücreler tarama SIRASIDIR`,
  };
}

/**
 * Tespit pencerenin içinde mi? (Liste süzgeci; tespit nesnesi değişmez.)
 *
 * Tespitin `x`/`z` metresi ızgara hücresine çevrilir (`frame`/`gridRes`) —
 * pencereyle AYNI dönüşüm, ikinci bir kutu kuralı yok. Ölçülemeyen tespit
 * pencerede SAYILMAZ (uydurma konum yok).
 */
export function detectionInWindow(detection, window, frame = null, gridRes = 0) {
  if (!window) return true;
  const res = Math.floor(Number(gridRes) || 0);
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  if (!(res > 0) || !(width > 0) || !(length > 0)) return false;
  const x = num(detection?.x);
  const z = num(detection?.z);
  if (x === null || z === null) return false;
  const gx = Math.floor((x / width) * res);
  const gy = Math.floor((z / length) * res);
  return gx >= window.gxMin && gx <= window.gxMax && gy >= window.gyMin && gy <= window.gyMax;
}

/** Izgara hücrelerini pencereye süz (pencere yoksa tümü). */
export function focusCells(cells, window) {
  const list = Array.isArray(cells) ? cells : [];
  if (!window) return list;
  return list.filter((cell) => {
    const gx = Number(cell?.gx);
    const gy = Number(cell?.gy);
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) return false;
    return gx >= window.gxMin && gx <= window.gxMax && gy >= window.gyMin && gy <= window.gyMax;
  });
}

/**
 * Odak özeti: tüm sahne ↔ pencere (SAYI; "aynı cisim" iddiası yok).
 *
 * @param {{allCells?:number, focusCells?:number, allDetections?:number,
 *   focusDetections?:number, window?:object|null, target?:object|null}} input
 *   `target`: işaretli otonom hedef (`autoSurveyPlan`) — varsa satır HANGİ bulguyu
 *   anlattığını adlandırır; pencere kapalıyken "seçilmedi" denmez.
 */
export function focusSummary({
  allCells = 0,
  focusCells: focusCellCount = 0,
  allDetections = 0,
  focusDetections = 0,
  window = null,
  target = null,
} = {}) {
  const total = Math.max(0, Math.floor(Number(allCells) || 0));
  const label = typeof target?.label === "string" && target.label ? target.label : null;
  if (!window) {
    // İşaret VARSA pencere yalnız KAPALI: "hedef seçilmedi" yazmak işaretli
    // hedefle çelişirdi.
    return label
      ? `odak penceresi kapalı — hedef ${label} · toplam ${total} hücre`
      : `odak penceresi yok — hedef (ölçülmüş ayak izi) seçilmedi · toplam ${total} hücre`;
  }
  const share = Number(allCells) > 0
    ? `%${Math.round((Number(focusCellCount) / Number(allCells)) * 100)}`
    : "—";
  return `odak: ${Math.floor(Number(focusCellCount) || 0)}/${Math.floor(Number(allCells) || 0)} hücre (${share})`
    + ` · tespit ${Math.floor(Number(focusDetections) || 0)} (tüm sahne ${Math.floor(Number(allDetections) || 0)})`
    + ` · ${FOCUS_SOURCE_NOTE}`
    + (label ? ` · hedef ${label}` : "");
}
