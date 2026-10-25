/**
 * liveAnalysis.js — CANLI 3D'nin "analiz" adımı: EKRANDAKİ hücreleri HİBRİT'in
 * ANALİZ MOTORUNA verir (DOM'suz, testli).
 *
 * Neden ayrı: CANLI 3D bugüne kadar yalnız yüzey çiziyordu; operatör "bu alanda
 * yapı var mı" sorusunu ancak HİBRİT sekmesine geçip cihaz akışını yeniden
 * okutarak cevaplayabiliyordu. Bu modül o soruyu canlı yüzeyin KENDİ
 * hücrelerinden cevaplar — ama ikinci bir tespit kuralı YAZMAZ:
 *
 *   ızgara     → `liveSurface.drawSurface` (zaten çizilmiş `surface.cells`)
 *   derinlik   → `depthAnalysis.analyzeDepth`
 *   tespit     → `structureTiers.buildStructureDetections` (z-skor → küme → tür)
 *   eşik       → `sensitivity.calculateSensitivityParameters` (σ tohumu) +
 *                `filterDetectionsBySensitivity` (TEK kesim noktası)
 *   satır/metin→ `objectSummary` (`objectRows` · `formatObjectRow` · `objectCounts`)
 *
 * Gösterim aralığı da yüzeyle AYNI yerden gelir (`gridRender.robustDisplayRange`):
 * analiz "ekranda görünen" veriyi ölçer, ikinci bir ölçek seçmez.
 *
 * Analiz bir ANLIK GÖRÜNTÜdür: kaç hücrede koştuğunu taşır, çizilen hücre sayısı
 * değişince satır bunu söyler (`liveAnalysisNoteText`) — eski sonuç sessizce
 * yeni veriye yapışmaz.
 */

import { normaliseFrame } from "../hybrid/frameScale.js";
import { robustDisplayRange } from "../hybrid/gridRender.js";
import { analyzeDepth } from "../hybrid/depthAnalysis.js";
import { buildStructureDetections } from "../hybrid/structureTiers.js";
import { calculateSensitivityParameters, tieredStructureSets } from "../hybrid/sensitivity.js";
import { depthSpanM, formatObjectCounts, objectRows } from "../hybrid/objectSummary.js";

/**
 * Varsayılan hassasiyet (%) — HİBRİT panelinin varsayılanıyla AYNI.
 * CANLI sekmesinde hassasiyet çubuğu YOK: yeni bir kontrol eklemek yerine
 * uygulamanın varsayılanı kullanılır ve eşik satırda (σ) yazılır.
 */
export const LIVE_ANALYSIS_SENSITIVITY = 50;

/**
 * Eş zamanlı (otomatik) analizin en kısa tazeleme aralığı (ms).
 *
 * Ölçüm turu 250 ms'de bir, oynatma karesi 120 ms'de bir koşar; motoru her
 * karede çağırmak sahneyi kilitler. 700 ms ~ 1,4 tazeleme/sn: operatör "canlı"
 * hisseder, motor bütçesi (derinlik + kümeleme) korunur.
 */
export const AUTO_ANALYZE_MIN_INTERVAL_MS = 700;

/**
 * Eş zamanlı analiz koşmalı mı? Karar TEK yerde (panel ikinci kural yazmaz).
 *
 * Koşullar sırayla: çizilmiş hücre yoksa koşmaz · operatör bir satır seçtiyse
 * ERTELENİR (otomatik tazeleme seçimi ve kamerayı altüst etmez) · hücre sayısı
 * değişmediyse boşuna koşmaz · son koşumdan beri `minIntervalMs` geçmediyse
 * bekler.
 *
 * @param {{cells?:number, analyzedCells?:number|null, lastMs?:number|null,
 *   nowMs?:number, minIntervalMs?:number, selectionActive?:boolean}} [input]
 * @returns {{run:boolean, reason:"run"|"no-cells"|"selection"|"same-cells"|"throttled"}}
 */
export function shouldAutoAnalyze({
  cells = 0,
  analyzedCells = null,
  lastMs = null,
  nowMs = 0,
  minIntervalMs = AUTO_ANALYZE_MIN_INTERVAL_MS,
  selectionActive = false,
} = {}) {
  const count = Math.max(0, Math.floor(Number(cells) || 0));
  if (count === 0) return { run: false, reason: "no-cells" };
  if (selectionActive) return { run: false, reason: "selection" };
  // `Number(null) === 0` tuzağı: "hiç koşmadı" (null) sıfır zaman damgası
  // sayılırsa ilk tazeleme 700 ms boyunca gereksiz bekletilirdi.
  const metric = (value) => (value === null || value === undefined ? null : Number(value));
  const before = metric(analyzedCells);
  if (Number.isFinite(before) && before === count) return { run: false, reason: "same-cells" };
  const intervalRaw = Number(minIntervalMs);
  const interval = Number.isFinite(intervalRaw) && intervalRaw >= 0
    ? intervalRaw
    : AUTO_ANALYZE_MIN_INTERVAL_MS;
  const last = metric(lastMs);
  const now = Number(nowMs);
  if (Number.isFinite(last) && Number.isFinite(now) && now - last < interval) {
    return { run: false, reason: "throttled" };
  }
  return { run: true, reason: "run" };
}

/** Sayıyı satırda okunur yaz (binlik ayırıcı yok — ölçüm sayısı kısa). */
function count(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? String(n) : "0";
}

function metres(value, digits = 1) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(digits) : null;
}

/**
 * Analiz satırı: kaç hücrede koştu, hangi eşik, ne bulundu, hangi derinlikte.
 *
 * Uydurma yok: tespit yoksa "eşiği geçen yapı yok" denir; derinlik aralığı
 * yalnız ÖLÇÜLEN satırlardan (`objectSummary.depthSpanM`) yazılır.
 *
 * @param {{cells?:number, rows?:Array, parameters?:object, sensitivity?:number}} [input]
 * @returns {string}
 */
export function liveAnalysisText({
  cells = 0,
  rows = [],
  parameters = null,
  sensitivity = LIVE_ANALYSIS_SENSITIVITY,
} = {}) {
  const total = Math.max(0, Math.floor(Number(cells) || 0));
  if (total === 0) {
    return "analiz: çizilmiş hücre yok — önce canlı veri ya da kayıt gelmeli";
  }
  const seedZ = Number(parameters?.seedZ);
  const threshold = Number.isFinite(seedZ) ? `${seedZ.toFixed(2)}σ` : "eşik bilinmiyor";
  const percent = Number.isFinite(Number(sensitivity)) ? `%${Math.round(Number(sensitivity))}` : "";
  const head = `analiz: ${count(total)} hücre · ${[percent, threshold].filter(Boolean).join(" · ")}`;
  const list = Array.isArray(rows) ? rows : [];
  const counts = formatObjectCounts(list);
  if (!counts) return `${head} — eşiği geçen yapı yok (ölçülen alan)`;
  const span = depthSpanM(list);
  const range = span
    ? ` · derinlik ${metres(span.min)}–${metres(span.max)} m (nT modeli)`
    : "";
  return `${head} · ${counts}${range}`;
}

/**
 * Analiz bir anlık görüntüdür: çizilen hücre sayısı değiştiyse satır söyler.
 *
 * Eş zamanlı analiz AÇIKKEN (panel `auto:true` geçer) tazelemeyi panel yapar;
 * satır "eş zamanlı tazeleniyor" der. Operatör bir satır seçtiyse tazeleme
 * ERTELENİR ve satır bunu söyler (seçim sessizce değişmez).
 *
 * @param {{analysis?:object|null, cellsNow?:number, auto?:boolean,
 *   selectionActive?:boolean}} [input]
 */
export function liveAnalysisNoteText({
  analysis = null,
  cellsNow = 0,
  auto = false,
  selectionActive = false,
} = {}) {
  if (!analysis) {
    return auto
      ? "analiz: eş zamanlı — veri geldikçe kendiliğinden tazelenir (🔎 elle de koşar)"
      : "analiz: henüz koşmadı — 🔎 Analiz, çizilmiş hücreleri aynı motora verir (HİBRİT'in eşiğiyle)";
  }
  const base = String(analysis.text || liveAnalysisText(analysis));
  const before = Math.max(0, Math.floor(Number(analysis.cells) || 0));
  const now = Math.max(0, Math.floor(Number(cellsNow) || 0));
  if (before === 0) return base;
  if (now !== before) {
    const change = `veri değişti (${count(before)} → ${count(now)} hücre)`;
    // Eş zamanlı analiz açıkken "yeniden analiz edin" çağrısı YANLIŞ olurdu:
    // tazelemeyi panel yapar; seçim varsa ertelendiğini söyler.
    if (auto && selectionActive) return `${base} · ${change} — seçim açık, tazeleme seçim bitince`;
    if (auto) return `${base} · ${change} — eş zamanlı tazeleniyor`;
    return `${base} · ${change} — yeniden analiz edin`;
  }
  return base;
}

/**
 * Ekrandaki hücreleri analiz et (HİBRİT motoru, ikinci kural yok).
 *
 * @param {{cells?:Array, frame?:object|null, gridRes?:number,
 *   sensitivity?:number}} [input]
 *   `cells`: `liveSurface.drawSurface`ın yazdığı dizi (`gx/gy/x/y/magnetic`).
 *   `frame`: çizilen metraj çerçevesi (tespitler ONDAN metreye çevrilir).
 *   `gridRes`: çizilen ızgara çözünürlüğü (küme komşuluğu bunu okur).
 * @returns {{cells:number, gridRes:number, frame:object, ntRange:number,
 *   parameters:object, sensitivity:number, detections:Array, rows:Array,
 *   total:number, depth:object|null, text:string}} — boş hücrede de aynı BİÇİM
 *   (tespitler boş, metin sebebi yazar).
 */
export function analyzeLiveCells({
  cells = [],
  frame = null,
  gridRes = 0,
  sensitivity = LIVE_ANALYSIS_SENSITIVITY,
} = {}) {
  const resolvedFrame = normaliseFrame(frame, { fallbackM: 30 });
  const percent = Number.isFinite(Number(sensitivity))
    ? Math.max(0, Math.min(100, Number(sensitivity)))
    : LIVE_ANALYSIS_SENSITIVITY;
  const parameters = calculateSensitivityParameters(percent);
  const list = (Array.isArray(cells) ? cells : [])
    .filter((cell) => Number.isFinite(Number(cell?.magnetic ?? cell?.nT)));
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  const empty = {
    cells: list.length,
    gridRes: res,
    frame: resolvedFrame,
    ntRange: 0,
    parameters,
    sensitivity: percent,
    detections: [],
    rows: [],
    total: 0,
    depth: null,
    text: liveAnalysisText({ cells: list.length, parameters, sensitivity: percent }),
  };
  if (list.length === 0) return empty;

  // Yüzeyin kullandığı gösterim aralığı (aynı veri, aynı ölçek).
  const ntRange = robustDisplayRange(list.map((cell) => Number(cell.magnetic ?? cell.nT)));
  const depth = analyzeDepth({ fusionGrid: list, gridRes: res, ntRange });
  const detections = buildStructureDetections({
    fusionGrid: list,
    depthResult: depth,
    frameWidthM: resolvedFrame.widthM,
    frameLengthM: resolvedFrame.lengthM,
    gridRes: res,
    sensitivityParams: { seedZ: parameters.seedZ },
  });
  // TEK kesim noktası: hassasiyet yüzdesi adayları süzer (ONAYLI muaf).
  const { kept } = tieredStructureSets(detections, percent);
  const { rows, total } = objectRows(kept);
  return {
    cells: list.length,
    gridRes: res,
    frame: resolvedFrame,
    ntRange,
    parameters,
    sensitivity: percent,
    // Liste ve 3B gövdeler AYNI diziden okur (ikinci kez tespit üretilmez).
    detections: kept,
    rows,
    total,
    depth,
    text: liveAnalysisText({ cells: list.length, rows, parameters, sensitivity: percent }),
  };
}
