/**
 * stepGrid.js — KONUM KANALI YOKKEN CANLI HARİTAYI TARAMA SIRASINA OTURT (saf + testli).
 *
 * Neden: 14 baytlık çerçevede (`adim, zaman, K1, K2, A1, A2`) konum YOK ve 12
 * alanlı metin akışında `#2/#3` çifti konum değil (sabit büyüklüklü vektör:
 * |çift| CV %1,5–7). Konum kapısı (`device/positionSource`) reddedince canlı
 * harita noktaları yine üretiliyordu ama çiftin salınımına göre — 1 189 nokta
 * 0,3 m'lik bir lekeye çöküyor, 3B'de hiçbir şey görünmüyordu.
 *
 * Kural: konum çifti KONUM DEĞİLSE ölçümler x/y'ye değil TARAMA SIRASINA
 * yerleştirilir (serpantin ızgara). Böylece her ölçüm kendi hücresine düşer,
 * 2B harita ve 3B yüzey dolu görünür.
 *
 * Dürüstlük sınırları (bunlar metinde YAZILIR, kodda varsayılmaz):
 *  - hücreler METRE DEĞİLDİR: bir hücre = bir tarama adımı; `CELL_M` yalnız
 *    sahnenin çizim birimidir (1 hücre = 1 birim), ölçüm değildir;
 *  - adım numarası TEK kaynaktan gelir: `legacyGridTemplate.displayStepIndexForCell`
 *    (ikinci numaralandırma kuralı yazma);
 *  - satır/sütun sayısı ölçülmüş DEĞİLSE karekök kuralıyla türetilir ve notta
 *    "türetildi" denir; operatör ızgara boyutu verirse o kullanılır.
 */

import { buildLegacyGridTemplate } from "../viewer/legacyGridTemplate.js";
import { cellNumber } from "../device/deviceUnits.js";
import { DATA_GRID_MAX_RES } from "../hybrid/dataGrid.js";
import { breakLevelOffsets } from "./breakLeveling.js";
import { TRACK_GRID_METAL_RATIO, TRACK_GRID_MOTION_K, TRACK_GRID_MOTION_MIN } from "./trackGrid.js";

/** Sahne birimi: bir hücre = 1 birim (metre iddiası DEĞİL). */
export const STEP_GRID_CELL_M = 1;

/** Adım sütunu kanıtı için asgari örnek (altında karar verilmez). */
export const STEP_COLUMN_MIN_SAMPLES = 8;

/**
 * Adım sütununun "sayıyor" olması için gereken artış oranı: ardışık satırların
 * bu kadarı TAM +1 olmalı. Ölçülen gerçek akışta oran %100.
 */
export const STEP_COLUMN_MIN_RATIO = 0.9;

/** Izgara kurulamadığında (çok az ölçüm) gereken asgari adım. */
export const STEP_GRID_MIN_STEPS = 4;

/** Not: sıra ızgarası olduğunu ve metre iddiası taşımadığını söyler. */
export const STEP_GRID_NOTE =
  "adım ızgarası — hücreler tarama SIRASIDIR, konum değil (1 hücre = 1 birim, ölçüm değil)";

/** Kısa künye (dar satırlar). */
export const STEP_GRID_SHORT_NOTE = "adım ızgarası (konum değil)";

/**
 * Sıra ızgarasının hücre TAVANI — veri-yerelisi ızgara ile AYNI sınır
 * (`dataGrid.DATA_GRID_MAX_RES`²). İkinci bir sayı yazma: 54 480 örnekli bir
 * kayıtta kareköģ kuralı 233×234 = 54 530 hücre üretiyordu (her örnek kendi
 * hücresi → ızgara bilgi taşımıyordu).
 */
export const STEP_GRID_MAX_CELLS = DATA_GRID_MAX_RES * DATA_GRID_MAX_RES;

/** Not: sayaç sütunu yokken adım numarası SIRADAN gelir (uydurma sayaç yok). */
export const STEP_GRID_SEQUENCE_NOTE = "adım numarası ölçüm SIRASINDAN (kayıtta sayaç sütunu yok)";

/**
 * KAREKÖK MODUNDA İLK TURDAN DONDURULAN ŞEY.
 *
 * Ölçülen kusur (`reports/canli-sinyal/kayma-mekanizma.md`): metraj yokken
 * biçim `round(sqrt(n))`den her turda yeniden türüyor, serpentin numaralandırma
 * yüzünden TÜM hücreler kayıyordu. Dondurma TEK yerde (`resolveStepGridShape`).
 * `"colCount"` = sütun sayısı sabit; `"rowCount"` = sütun başına adım (= bir
 * tarama geçişinin uzunluğu) sabit, sütun sayısı yeni geçişlerle büyür.
 *
 * VARSAYILAN ÖLÇÜMLE SEÇİLDİ (`scripts/liveStepGridShapeProbe`, 3 kayıt ×
 * 30 tur, rapor `reports/canli-sinyal/sira-izgarasi.md`): sütun dondurma tespit
 * listesi churn'ünü 166→41 ve 84→24 düşürdü, hücreden büyük kaymayı 56→0 ve
 * 9→0 yaptı; üçüncü kayıtta eklenen 89→113 (kötüleşti) ama hücreden büyük
 * kayma 82/297→53/307 azaldı. Toplam eklenen 339→178. `rowCount` dondurma iki
 * kayıtta daha iyi (39/8) ama üçüncüde 231'e çıktığı için SEÇİLMEDİ.
 */
export const STEP_GRID_FREEZE = "colCount";

/**
 * Sıra ızgarasının biçimi (satır×sütun) — TEK kural.
 *
 * Sıra: operatör sütun sayısı > operatör metrajı > karekök (+ dondurma).
 *
 * @param {{measuredCount?:number, cols?:number|null, frameWidthM?:number,
 *   frameLengthM?:number, frozen?:{colCount?:number,rowCount?:number}|null,
 *   freeze?:string}} [input]
 *   `frozen`: ilk turun biçimi; yalnız karekök yolunda okunur (metrajlı yolda
 *   biçim metraj oranından gelir — ikinci bir dondurma kuralı yok).
 * @returns {{colCount:number, rowCount:number, frozen:boolean}}
 */
export function resolveStepGridShape({
  measuredCount = 0,
  cols = null,
  frameWidthM = 0,
  frameLengthM = 0,
  frozen = null,
  freeze = STEP_GRID_FREEZE,
  // CANLI SABİT YERLEŞİM: biçim okuma sayısından BAĞIMSIZ — baştan tam tavan
  // (çerçeve oranında). Okuma sayısıyla büyüyen biçim aynı okumayı her turda
  // başka hücreye taşıyordu (ölçüldü: Gemlik 152145-697'de okumaların %63'ü
  // her tur kayıyordu, p90 3,7 m) → tespitler "gezen küme" oluyordu.
  stable = false,
} = {}) {
  const wantedNum = cellNumber(cols);
  const wanted = wantedNum > 0 ? Math.floor(wantedNum) : 0;
  if (stable === true) {
    // Operatörün açıkça verdiği sütun sayısı önce gelir (taban kural: operatör
    // sütunu > metraj oranı); satır sayısı yine hücre tavanından hesaplanır.
    const w = Number(frameWidthM) > 0 ? Number(frameWidthM) : 1;
    const l = Number(frameLengthM) > 0 ? Number(frameLengthM) : 1;
    const colCount = Math.max(1, Math.min(
      STEP_GRID_MAX_CELLS,
      wanted || Math.round(Math.sqrt(STEP_GRID_MAX_CELLS * (w / l))),
    ));
    return { colCount, rowCount: Math.max(1, Math.floor(STEP_GRID_MAX_CELLS / colCount)), frozen: false, stable: true };
  }
  const n = Math.max(1, Math.floor(Number(measuredCount) || 0));
  if (wanted) {
    return { colCount: wanted, rowCount: Math.max(1, Math.ceil(n / wanted)), frozen: false };
  }
  const w = Number(frameWidthM) > 0 ? Number(frameWidthM) : 0;
  const l = Number(frameLengthM) > 0 ? Number(frameLengthM) : 0;
  if (w > 0 && l > 0) {
    // Hücre tavanı `dataGrid` ile AYNI: örnek başına bir hücre ızgara değildir.
    // Hedef = min(örnek, tavan); sığmayan adımlar SAYILARAK atlanır.
    const target = Math.min(n, STEP_GRID_MAX_CELLS);
    const aspect = w / l;
    const colCount = Math.max(1, Math.min(target, Math.round(Math.sqrt(target * aspect))));
    const rowCount = Math.max(
      1,
      Math.min(Math.ceil(target / colCount), Math.floor(STEP_GRID_MAX_CELLS / colCount)),
    );
    return { colCount, rowCount, frozen: false };
  }
  const keptCols = Number(frozen?.colCount) > 0 ? Math.floor(Number(frozen.colCount)) : 0;
  const keptRows = Number(frozen?.rowCount) > 0 ? Math.floor(Number(frozen.rowCount)) : 0;
  // `null`/tanınmayan değer = DONDURMA YOK (ölçüm adayı: üretim öncesi davranış).
  // Aksi hâlde `null` sessizce "rowCount" sayılır ve adaylar aynı ölçümü verirdi.
  if (freeze === "colCount" && keptCols > 0) {
    return { colCount: keptCols, rowCount: Math.max(1, Math.ceil(n / keptCols)), frozen: true };
  }
  if (freeze === "rowCount" && keptRows > 0) {
    const colCount = Math.max(1, Math.ceil(n / keptRows));
    return { colCount, rowCount: keptRows, frozen: true };
  }
  const colCount = Math.max(1, Math.round(Math.sqrt(n)));
  return { colCount, rowCount: Math.max(1, Math.ceil(n / colCount)), frozen: false };
}

const round2Text = (v) => String(Math.round(Number(v) * 100) / 100).replace(".", ",");

/**
 * Not: yerleşim OPERATÖR METRAJINDAN gelir — ölçülmüş konum iddiası DEĞİLDİR.
 * Metreler operatörün beyanıdır (`hybridFrame`), hücreler hâlâ tarama sırasıdır.
 */
export const stepGridFrameNote = (frame) =>
  `adım ızgarası — hücreler tarama SIRASIDIR; yerleşim OPERATÖR METRAJINDAN (${round2Text(
    frame.widthM,
  )} × ${round2Text(frame.lengthM)} m, ölçülmüş konum değil)`;

/**
 * Not: yerleşim KONUM İZİNDEN gelir — ölçülmüş konum değil, izin yayılımıdır.
 * İkinci bir "alan" iddiası yazılmaz; hücreler hâlâ tarama sırasıdır.
 */
export const stepGridPositionFrameNote = (frame) =>
  `adım ızgarası — hücreler tarama SIRASIDIR; yerleşim KONUM İZİNDEN (${round2Text(
    frame.widthM,
  )} × ${round2Text(frame.lengthM)} m, iz tahmini)`;

/** Not: yerleşim KAYIT/OPERATÖR BEYANINDAN gelir (ölçülmüş konum değil). */
export const stepGridDeclaredFrameNote = (frame) =>
  `adım ızgarası — hücreler tarama SIRASIDIR; yerleşim BEYAN EDİLEN ALANDAN (${round2Text(
    frame.widthM,
  )} × ${round2Text(frame.lengthM)} m)`;

/** Not: alan ölçülmedi; sabit görünüm yedeği kullanıldı. */
export const stepGridFallbackFrameNote = (frame) =>
  `adım ızgarası — hücreler tarama SIRASIDIR; alan ölçülmedi, varsayılan görünüm (${round2Text(
    frame.widthM,
  )} × ${round2Text(frame.lengthM)} m)`;

/**
 * Satırlarda SAYAN sütunu bulur (çerçeve sayacı gibi): ardışık satırlarda tam
 * +1 ilerleyen ve neredeyse hep tekil olan sütun.
 *
 * @param {Array<Array<unknown>>} rows
 * @returns {number|null} sütun indeksi (yoksa `null`)
 */
export function findStepColumn(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length < STEP_COLUMN_MIN_SAMPLES) return null;
  let width = 0;
  for (const row of list) if (Array.isArray(row)) width = Math.max(width, row.length);
  for (let c = 0; c < width; c += 1) {
    const values = [];
    for (const row of list) {
      const v = cellNumber(Array.isArray(row) ? row[c] : null);
      if (v !== null) values.push(v);
    }
    if (values.length < STEP_COLUMN_MIN_SAMPLES) continue;
    let steps = 0;
    for (let i = 1; i < values.length; i += 1) if (values[i] === values[i - 1] + 1) steps += 1;
    const ratio = steps / (values.length - 1);
    if (ratio < STEP_COLUMN_MIN_RATIO) continue;
    // Aynı değerin tekrarı sayaç değildir: tekil oranı da yüksek olmalı.
    if (new Set(values).size / values.length < STEP_COLUMN_MIN_RATIO) continue;
    return c;
  }
  return null;
}

/**
 * Sütun tek yönlü mü (saat/sayaç)? Ardışık adımların ≥%90'ı aynı yöndeyse
 * "tek yönlü" sayılır — ölçüm sinyali gidip gelir, saat gitmez.
 * @param {number[]} values
 */
function isMonotonicColumn(values) {
  let up = 0;
  let down = 0;
  for (let i = 1; i < values.length; i += 1) {
    const d = values[i] - values[i - 1];
    if (d > 0) up += 1;
    else if (d < 0) down += 1;
  }
  const span = values.length - 1;
  if (!span) return true;
  return up / span >= 0.9 || down / span >= 0.9;
}

/**
 * Sinyal sütunu: ölçülen değeri TAŞIYAN sütun (adı bilinmiyorsa).
 *
 * Kural AD TAHMİNİ DEĞİL, ölçümdür: adım sütunu dışındaki sütunlardan
 * standart sapması en büyük olan seçilir (sabit damga/sıfır sütunu böylece
 * düşer). İki eleme var:
 *  - **tek yönlü (sayar/saat) sütun atılır**: ardışık adımların ≥%90'ı aynı
 *    yöndeyse o sütun bir saat/sayaçtır, ölçüm sinyali değil (14 baytlık
 *    çerçevede `zaman` böyle — SD'si en büyük olduğu için aksi hâlde seçilirdi);
 *  - hiçbir sütun değişmiyorsa `-1` — değer uydurulmaz.
 *
 * @param {Array<Array<unknown>>} rows
 * @param {number|null} [stepIndex]
 * @returns {number} sütun indeksi ya da `-1`
 */
export function pickSignalIndex(rows, stepIndex = null) {
  const list = Array.isArray(rows) ? rows : [];
  let width = 0;
  for (const row of list) if (Array.isArray(row)) width = Math.max(width, row.length);
  let best = -1;
  let bestSd = 0;
  for (let c = 0; c < width; c += 1) {
    if (c === stepIndex) continue;
    const values = [];
    for (const row of list) {
      const v = cellNumber(Array.isArray(row) ? row[c] : null);
      if (v !== null) values.push(v);
    }
    if (values.length < STEP_GRID_MIN_STEPS) continue;
    if (isMonotonicColumn(values)) continue;
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    if (sd > bestSd) {
      bestSd = sd;
      best = c;
    }
  }
  return best;
}

/**
 * Canlı seviyelemenin eşik referansı penceresi (satır, ≈30 s @ 18 satır/s):
 * dönme ve metal eşikleri bu ilk satırlardan bir kez ölçülür, sonra sabittir.
 */
export const STEP_LEVEL_REF_ROWS = 540;

function vectorNorm(vector) {
  if (!Array.isArray(vector) || vector.length < 3) return null;
  const v = vector.slice(0, 3).map(Number);
  return v.every(Number.isFinite) ? Math.hypot(v[0], v[1], v[2]) : null;
}

function medianOf(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Sıra ızgarasının ölçümlerini kırılma seviyelemesinden geçir (yerinde).
 *
 * Eleme iz ızgarasıyla AYNI: jiroskop büyüklüğü durağan medyanın
 * `TRACK_GRID_MOTION_K` katını (en az `TRACK_GRID_MOTION_MIN`) aşan satır
 * dönmedir ve seviye ölçümüne girmez (ardışık dönme = kırılma); pusula
 * büyüklüğü kayıt medyanından `TRACK_GRID_METAL_RATIO` sapan satır metaldir.
 * Dönme satırları da çizilir — ofset onlara da uygulanır, ölçüme girmezler.
 *
 * @param {Array<{value:number|null, mag:number[]|null, heading:number|null}>} measured
 * @param {{settledOnly?:boolean}} [options]
 * @returns {ReturnType<typeof breakLevelOffsets>}
 */
function levelMeasured(measured, { settledOnly = false } = {}) {
  const motions = measured.map((m) => vectorNorm(m.mag));
  // Eşik referansları: kayıt yolunda tüm listeden; canlı (`settledOnly`) yolda
  // İLK `STEP_LEVEL_REF_ROWS` satırdan, sonra SABİT. Tüm listenin medyanı veri
  // geldikçe kayıyor, dönme/metal kararlarını geriye dönük değiştiriyordu
  // (ölçüldü: kesinleşme kipinde bile 553 nokta birden çok kez kaydı).
  if (settledOnly && measured.length < STEP_LEVEL_REF_ROWS) {
    return { offsetAt: () => 0, breaks: [], applied: 0, pending: 0 };
  }
  const refCount = settledOnly ? STEP_LEVEL_REF_ROWS : measured.length;
  const motionMedian = medianOf(motions.slice(0, refCount).filter((m) => m !== null));
  const motionLimit = motionMedian === null
    ? Infinity
    : Math.max(TRACK_GRID_MOTION_MIN, TRACK_GRID_MOTION_K * motionMedian);
  const headingRef = medianOf(
    measured.slice(0, refCount).map((m) => m.heading).filter((h) => h !== null && h > 0),
  );
  const samples = [];
  measured.forEach((m, row) => {
    if (m.value === null || !Number.isFinite(m.value)) return;
    if (motions[row] !== null && motions[row] > motionLimit) return;
    const metal = headingRef !== null && m.heading !== null
      && Math.abs(m.heading - headingRef) / headingRef > TRACK_GRID_METAL_RATIO;
    samples.push({ row, value: m.value, metal });
  });
  const leveling = breakLevelOffsets(samples, { settledOnly });
  if (leveling.applied) {
    measured.forEach((m, row) => {
      if (m.value !== null && Number.isFinite(m.value)) m.value -= leveling.offsetAt(row);
    });
  }
  return leveling;
}

/**
 * Ölçümleri tarama sırası ızgarasına yerleştirir.
 *
 * @param {{rows?:Array<Array<unknown>>, stepIndex?:number|null, valueIndex?:number,
 *   signalOf?:(row:Array<unknown>)=>number|null,
 *   vectorOf?:(row:Array<unknown>)=>number[]|null, cols?:number|null, cellM?:number,
 *   frame?:{widthM:number,lengthM:number}|null,
 *   frameSource?:"operator"|"declared"|"position"|"fallback"}} input
 *   `signalOf` verilirse hücre değeri ONDAN okunur (|B| = üç eksen → hypot tek
 *   kaynaktan, `device/btStream.legacyRowMagnitude`); `valueIndex` yedeği tek
 *   sütundur ve yalnız çağıran açıkça isterse kullanılır.
 *   `headingOf`: pusula (#7–#9) vektörü — metal bayrağı için; yoksa metal
 *   yalnız sıçramadan anlaşılır. `breakLeveling:false` kırılma seviyelemesini
 *   kapatır (A/B; varsayılan açık); `"settled"` yalnız kesinleşmiş kırılmaları
 *   uygular (canlı tur — çizilmiş nokta kırılma başına en çok bir kez kayar).
 * @returns {{ok:boolean, points:Array<{x:number,y:number,z:null,magnetic:number|null,step:number}>,
 *   rowCount:number, colCount:number, steps:number, skipped:number,
 *   note:string, shortNote:string}}
 */
export function stepGridPoints({
  rows = [],
  stepIndex = null,
  valueIndex = -1,
  signalOf = null,
  vectorOf = null,
  cols = null,
  cellM = STEP_GRID_CELL_M,
  frame = null,
  frameSource = "operator",
  frozen = null,
  freeze = STEP_GRID_FREEZE,
  headingOf = null,
  breakLeveling = true,
  // CANLI: okuma ilk düştüğü hücrede ömür boyu kalır (`resolveStepGridShape`
  // stable); ızgara dolunca kaydırma YOK — yeni okuma en eskinin hücresine
  // yazılır (halka). Kayıt yolu vermez: davranışı değişmez.
  stable = false,
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const detected = Number.isInteger(stepIndex) && stepIndex >= 0 ? stepIndex : findStepColumn(list);
  // Sayaç sütunu YOKSA sıra kullanılır: ölçüm sırası ölçülmüş bir olgudur,
  // uydurulmuş bir sayaç değil (12 alanlı akışta +1 ilerleyen sütun yok —
  // ölçüldü: 54 480 satırda hiçbir alan sayaç imzası taşımıyor).
  const sequenceMode = detected === null;
  const index = sequenceMode ? -1 : detected;
  const empty = {
    ok: false,
    points: [],
    rowCount: 0,
    colCount: 0,
    steps: 0,
    skipped: 0,
    note: "",
    shortNote: "",
    sequenceMode,
    windowed: false,
    droppedSteps: 0,
    frameUsed: false,
    cellWidthM: null,
    cellLengthM: null,
  };

  const signal = typeof signalOf === "function"
    ? -1
    : (Number.isInteger(valueIndex) && valueIndex >= 0 ? valueIndex : pickSignalIndex(list, index));
  const cell = Number.isFinite(Number(cellM)) && Number(cellM) > 0 ? Number(cellM) : STEP_GRID_CELL_M;
  // OPERATÖR METRAJI: EN/BOY verilmişse ızgara oranı ONA uyar (kare kök kuralı
  // 11 × 6,3 m'lik bir taramayı kare haritaya çeviriyordu) ve hücreler metrajın
  // içine yerleşir. Metre operatörün beyanıdır — ölçüm değildir.
  const frameW = frame && Number(frame.widthM) > 0 ? Number(frame.widthM) : 0;
  const frameL = frame && Number(frame.lengthM) > 0 ? Number(frame.lengthM) : 0;
  const useFrame = frameW > 0 && frameL > 0;
  // SABİT IZGARA (stable): biçim okuma sayısından GELMEZ (çerçeve/operatör
  // sütunu), yani tavan önceden bilinir → yalnız son `capacity` satır işlenir.
  const stableShape = stable === true
    ? resolveStepGridShape({ cols, frameWidthM: frameW, frameLengthM: frameL, stable: true })
    : null;
  const stableCapacity = stableShape ? stableShape.colCount * stableShape.rowCount : 0;

  const readRow = (row, step) => {
    // SİNYAL: `signalOf` (üretimde |B| = hypot) varsa o; yoksa tek sütun.
    const value = typeof signalOf === "function"
      ? cellNumber(signalOf(row))
      : signal >= 0 && Array.isArray(row) ? cellNumber(row[signal]) : null;
    // VEKTÖR (bx/by/bz): kenar tespiti için taşınır; yoksa `null` kalır.
    const vector = typeof vectorOf === "function" ? vectorOf(row) : null;
    const mag = Array.isArray(vector) && vector.length >= 3
      && vector.slice(0, 3).every((v) => Number.isFinite(Number(v)))
      ? vector.slice(0, 3).map(Number)
      : null;
    const heading = typeof headingOf === "function" ? vectorNorm(headingOf(row)) : null;
    return { step, value, mag, heading };
  };

  const measured = [];
  let totalCount = 0;
  if (sequenceMode) {
    totalCount = list.length;
    const start = stableCapacity > 0 ? Math.max(0, totalCount - stableCapacity) : 0;
    for (let i = start; i < totalCount; i += 1) {
      measured.push(readRow(list[i], i + 1));
    }
  } else {
    const entries = [];
    for (const row of list) {
      const step = cellNumber(Array.isArray(row) ? row[index] : null);
      if (step !== null) entries.push({ row, step });
    }
    totalCount = entries.length;
    const kept = stableCapacity > 0 && entries.length > stableCapacity
      ? entries.slice(-stableCapacity)
      : entries;
    for (const entry of kept) {
      measured.push(readRow(entry.row, entry.step));
    }
  }
  if (measured.length < STEP_GRID_MIN_STEPS) return empty;

  // KIRILMA SEVİYELEMESİ (0.4.902): metal geçişi/dönüş sonrası kalıcı taban
  // kayması canlı haritada da geri alınır — kural TEK yerde (`breakLeveling`),
  // eleme iz ızgarasıyla aynı eşiklerden (`trackGrid`). `breakLeveling:false` = A/B.
  // `"settled"` (canlı tur): yalnız kesinleşmiş kırılmalar — çizilmiş nokta
  // her kırılmada en çok bir kez kayar.
  const leveling = breakLeveling === false
    ? null
    : levelMeasured(measured, { settledOnly: breakLeveling === "settled" });

  // BİÇİM TEK KURALDAN (`resolveStepGridShape`): operatör sütunu → metraj oranı
  // → karekök; karekök yolunda `frozen` varsa biçim İLK TURDAN korunur.
  const shape = stableShape || resolveStepGridShape({
    measuredCount: measured.length,
    cols,
    frameWidthM: frameW,
    frameLengthM: frameL,
    frozen,
    freeze,
  });
  const { colCount, rowCount } = shape;
  const template = buildLegacyGridTemplate({
    rows: rowCount,
    cols: colCount,
    widthM: useFrame ? frameW : colCount * cell,
    depthM: useFrame ? frameL : rowCount * cell,
  });
  if (!template) return empty;

  const byStep = new Map();
  for (const item of template.cells) byStep.set(item.stepIndex, item);

  // PENCERE: adım sayısı ızgaranın hücre tavanını aşarsa ESKİ adımlar değil
  // SON adımlar gösterilir. Ölçülen kusur (0.4.495): tavan dolduğunda yeni
  // adımlar `byStep`te bulunamıyordu (`skipped`) — yani operatör "ızgara
  // doldu, sahne silindi ve yeni ölçüm gelmiyor" görüyordu, programı yeniden
  // başlatmadan düzelmiyordu. Pencere, hücre numarasının tek kaynağını
  // (`legacyGridTemplate`) DEĞİŞTİRMEZ: sıra korunur, yalnız pencerenin ilk
  // ölçümü 1. hücreye oturur ve nota yazılır.
  const capacity = rowCount * colCount;
  // Stable'da pencere baştan kesildi: toplam okuma `totalCount`, elde kalan son
  // `capacity` okuma. Dolduysa NOT yine yazılır (eski okumalar dışarıda kaldı).
  const windowed = totalCount > capacity;
  const ordered = stable === true || !windowed ? measured : measured.slice(-capacity);
  // HALKA (stable): okumanın SIRASI hücresini belirler, pencerenin başı değil.
  const firstOrdinal = totalCount - ordered.length;

  const points = [];
  let skipped = 0;
  for (const [index, item] of ordered.entries()) {
    const cellNo = stable === true
      ? ((firstOrdinal + index) % capacity) + 1
      : (windowed ? index + 1 : item.step);
    const cellItem = byStep.get(cellNo);
    if (!cellItem) {
      skipped += 1;
      continue;
    }
    points.push({
      x: cellItem.centerXM,
      y: cellItem.centerYM,
      z: null,
      magnetic: item.value,
      ...(item.mag ? { mag: item.mag } : {}),
      step: item.step,
    });
  }
  const droppedSteps = totalCount - ordered.length;
  if (points.length < STEP_GRID_MIN_STEPS) return { ...empty, skipped };

  const size = `${colCount}×${rowCount} hücre`;
  // Dondurma görünür: operatör hangi biçimin korunduğunu satırda okur.
  const freezeNote = shape.frozen
    ? (freeze === "colCount"
      ? ` · ${colCount} sütun ilk turdan sabit`
      : ` · ${rowCount} adım/geçiş ilk turdan sabit`)
    : "";
  const frameNote = frameSource === "position"
    ? stepGridPositionFrameNote
    : frameSource === "declared"
      ? stepGridDeclaredFrameNote
      : frameSource === "fallback"
        ? stepGridFallbackFrameNote
        : stepGridFrameNote;
  const head = useFrame
    ? frameNote({ widthM: frameW, lengthM: frameL })
    : STEP_GRID_NOTE;
  const sequence = sequenceMode ? ` · ${STEP_GRID_SEQUENCE_NOTE}` : "";
  return {
    ok: true,
    points,
    rowCount,
    colCount,
    steps: totalCount,
    skipped,
    sequenceMode,
    frameUsed: useFrame,
    cellWidthM: template.cells[0]?.widthM ?? null,
    cellLengthM: template.cells[0]?.heightM ?? null,
    note: `${head}${sequence} · ${points.length} nokta · ${size}${freezeNote}${
      windowed
      ? (stable === true
        ? ` · ızgara doldu: yeni okumalar en eskilerin yerine yazılıyor (${droppedSteps} eski okuma silindi)`
        : ` · son ${ordered.length} adım gösteriliyor (${droppedSteps} eski adım pencerede değil)`)
      : ""
    }${skipped ? ` · ${skipped} adım ızgara dışında` : ""}${
      leveling?.applied ? ` · ${leveling.applied} taban kırılması seviyelendi (metal/dönüş sonrası)` : ""
    }`,
    breaks: leveling ? leveling.breaks.length : null,
    breaksLeveled: leveling ? leveling.applied : null,
    // Kırılma ayrıntısı (ölçüm/test okur; panel basmaz). `stepRow` = ölçüm sırası.
    breakList: leveling ? leveling.breaks.map((b) => ({ ...b })) : [],
    frozen: shape.frozen,
    windowed,
    droppedSteps,
    shortNote: `${STEP_GRID_SHORT_NOTE} · ${size}`,
  };
}

/**
 * Adım ızgarası hücre merkezlerini anket kutusunun (`surveyBox`) içine doğrusal
 * yerleştirir. Izgara çerçeve-bağıldır (origin 0); kutu ölçülen konumdan gelir,
 * bu yüzden hücreler yalnız kutu içinde kalacak şekilde ölçeklenir. Kutu yoksa
 * nokta listesi olduğu gibi döner. Saf fonksiyon; girdi değişmez.
 *
 * @param {Array<{x:number,y:number}>} points — ızgara noktaları (cellItem merkezleri)
 * @param {{minX:number,minY:number,maxX:number,maxY:number}|null} box
 * @returns {Array<Object>}
 */
export function fitStepGridToBox(points, box) {
  const list = Array.isArray(points) ? points : [];
  if (!box || !list.length) return list;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of list) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const boxW = box.maxX - box.minX;
  const boxH = box.maxY - box.minY;
  return list.map((p) => ({
    ...p,
    x: spanX > 0 ? box.minX + ((p.x - minX) / spanX) * boxW : (box.minX + box.maxX) / 2,
    y: spanY > 0 ? box.minY + ((p.y - minY) / spanY) * boxH : (box.minY + box.maxY) / 2,
  }));
}
