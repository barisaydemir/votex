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
 *   menzil/yön → `hybrid/targetRange` (probun SON ölçüm noktasına göre; ikinci
 *                geometri/mesafe kuralı yazılmaz — kerteriz veri çerçevesindedir)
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
import { buildStructureDetections, claimsAreaCells } from "../hybrid/structureTiers.js";
import { LOW_FIELD_K } from "../hybrid/lowField.js";
import { calculateSensitivityParameters, tieredStructureSets } from "../hybrid/sensitivity.js";
import { depthSpanM, formatObjectCounts, objectRows, objectSceneLabel } from "../hybrid/objectSummary.js";
import { nearestTarget, targetRange } from "../hybrid/targetRange.js";
import { mergeNoteText, mergeVoids, mergedBodyText, symmetricProtrusions } from "./structureMerge.js";

/**
 * Varsayılan hassasiyet (%) — HİBRİT panelinin varsayılanıyla AYNI.
 * CANLI sekmesinde hassasiyet çubuğu YOK: yeni bir kontrol eklemek yerine
 * uygulamanın varsayılanı kullanılır ve eşik satırda (σ) yazılır.
 */
export const LIVE_ANALYSIS_SENSITIVITY = 50;

/**
 * MENZİLİN REFERANSI: probun SON ölçüm noktası (= operatörün durduğu yer).
 *
 * Canlıda cihazın o anki konumu budur; kayıtta oynatılan karenin son noktası.
 * Metin bu adı yazar, "bana" diye sınırsız bir iddia kurmaz.
 */
export const LIVE_RANGE_REFERENCE_LABEL = "son ölçüm noktası";

/** Referans noktası yoksa menzil yazılmaz — sebebi tek cümledir. */
export const LIVE_RANGE_NO_REFERENCE =
  "hedef menzili yazılmadı — prob konumu ölçülmedi (konum kanalı yok)";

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
  claimedArea = 0,
  mergeNote = "",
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
  // KANIT KÜTLESİ künyede görünür: kaba ızgarada tespit SAYISI yanlı ölçüdür
  // (gerçek birleşir, karıştırılmış değer serpişir) — künye kaplanan hücreyi
  // söyler, ikinci bir toplam panelde hesaplanmaz (`claimsAreaCells`).
  const mass = Math.max(0, Math.floor(Number(claimedArea) || 0));
  const massText = mass >= 1 ? ` · kanıt ${mass} hücre` : "";
  if (!counts) return `${head} — eşiği geçen yapı yok (ölçülen alan)`;
  const span = depthSpanM(list);
  const range = span
    ? ` · derinlik ${metres(span.min)}–${metres(span.max)} m (birim modeli)`
    : "";
  // Birleşik gövde varsa künye onu da söyler (`structureMerge.mergeNoteText`).
  const merged = typeof mergeNote === "string" && mergeNote.includes("birleşik:") ? ` · ${mergeNote}` : "";
  return `${head} · ${counts}${massText}${range}${merged}`;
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
 * Tespitin TARAMA KONUMU (m) — sahada bulunabilir tek koordinat.
 *
 * Tespit koordinatları (`x`/`z`) ÇERÇEVEYE görelidir (çerçeve merkezi = 0);
 * operatörün sahada yürüyeceği sayı ise cihazın kendi koordinatıdır: sıfır
 * noktası taramanın başlangıcı (`#2/#3`, metre). Çerçevenin cihaz uzayındaki
 * origin'i TEK yerden gelir (`buildDataGrid.stats.origin`); origin yoksa konum
 * YAZILMAZ — çerçeve göreli sayıyı "sahadaki konum" diye sunma.
 *
 * @param {Array} detections
 * @param {{frame?:object, origin?:{x:number,y:number}|null}} input
 * @returns {Array} aynı tespitler, `scanX`/`scanY` (m) eklenmiş
 */
export function withScanPosition(detections = [], { frame = null, origin = null } = {}) {
  const list = Array.isArray(detections) ? detections : [];
  const ox = Number(origin?.x);
  const oy = Number(origin?.y);
  const f = normaliseFrame(frame, { fallbackM: 30 });
  if (!Number.isFinite(ox) || !Number.isFinite(oy)) return list;
  return list.map((det) => ({
    ...det,
    scanX: Number((ox + f.widthM / 2 + Number(det?.x || 0)).toFixed(2)),
    scanY: Number((oy + f.lengthM / 2 + Number(det?.z || 0)).toFixed(2)),
  }));
}

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** `{x,y}` noktası (eksik/bozuk bileşen → `null`). */
function point(value) {
  if (!value || typeof value !== "object") return null;
  const x = finite(value.x);
  const y = finite(value.y);
  return x === null || y === null ? null : { x, y };
}

/** Kısa sayı (Türkçe ondalık, gereksiz sıfır yok). */
function fmtNumber(value, digits = 2) {
  const n = finite(value);
  if (n === null) return "—";
  return String(Number(n.toFixed(digits))).replace(".", ",");
}

/**
 * HEDEF MENZİLİ: her tespite probun SON ölçüm noktasından menzil + kerteriz.
 *
 * Kural TEK yerde (`hybrid/targetRange`): menzil ancak birim kanıtlıysa metredir.
 * Canlıda konum kapısı açıkken noktalar metredir (`unit:"m"`); kapı reddedip
 * adım ızgarası çizildiğinde `unit:null` geçilir ve metin "birim" der — adım
 * hücresini metre diye sunmak uydurma olurdu. Kerteriz veri çerçevesindedir
 * (0° = haritanın sağı); kuzey iddiası yazılmaz (`targetRange` metni söyler).
 *
 * Referans okunamıyorsa tespitlere DOKUNULMAZ: "bana 0 m" yazmak yerine hiç
 * yazılmaz. Satır ve 3B etiket aynı `rangeText`i okur (ikinci hesap yok).
 *
 * @param {Array} detections — `withScanPosition` çıktısı (`scanX/scanY`)
 * @param {{from?:{x:number,y:number}|null, unit?:string|null,
 *   scale?:{x:number,y:number}|null}} [options]
 * @returns {Array} tespitler; menzil varsa `range` + `rangeText`
 */
export function withTargetRange(detections = [], { from = null, unit = null, scale = null } = {}) {
  const list = Array.isArray(detections) ? detections : [];
  const ref = point(from);
  if (!ref) return list;
  return list.map((det) => {
    const x = finite(det?.scanX);
    const y = finite(det?.scanY);
    const range = targetRange({
      from: ref,
      to: x === null || y === null ? null : { x, y },
      unit,
      scale,
    });
    return {
      ...det,
      range,
      rangeText: range.ok && range.rangeUnits !== null ? `bana ${range.text}` : "",
    };
  });
}

/**
 * Menzil satırı: referans noktası, en yakın hedef ve konumu okunamayanlar.
 *
 * Sıralama yalnız ÖLÇÜLEN menzile göre (`nearestTarget`); "yakın/uzak" gibi
 * sınıf uydurulmaz. Konumu okunamayan hedef sessizce düşmez — sayısı yazılır.
 *
 * @param {{from?:{x:number,y:number}|null, detections?:Array,
 *   unit?:string|null, scale?:{x:number,y:number}|null}} [input]
 * @returns {string}
 */
export function liveRangeNoteText({ from = null, detections = [], unit = null, scale = null } = {}) {
  const ref = point(from);
  if (!ref) return LIVE_RANGE_NO_REFERENCE;
  const unitWord = unit === "m" ? "m" : "birim";
  const where = `x ${fmtNumber(ref.x)} · y ${fmtNumber(ref.y)} ${unitWord}`;
  const targets = (Array.isArray(detections) ? detections : []).map((det) => ({
    name: (typeof det?.label === "string" && det.label) || objectSceneLabel(det).label || null,
    x: det?.scanX,
    y: det?.scanY,
  }));
  if (targets.length === 0) {
    return `hedef menzili: ${LIVE_RANGE_REFERENCE_LABEL} (${where}) — tespit yok`;
  }
  const near = nearestTarget({ from: ref, targets, unit, scale });
  if (!near.ok) {
    return `hedef menzili: ${LIVE_RANGE_REFERENCE_LABEL} (${where}) · ${near.reason}`;
  }
  const skipped = near.skipped ? ` · ${near.skipped} hedefte konum yok` : "";
  return `hedef menzili: ${LIVE_RANGE_REFERENCE_LABEL}na göre (${where}) · en yakın ${near.best.text}${skipped}`;
}

/**
 * Ekrandaki hücreleri analiz et (HİBRİT motoru, ikinci kural yok).
 *
 * @param {{cells?:Array, frame?:object|null, gridRes?:number,
 *   sensitivity?:number, origin?:{x:number,y:number}|null}} [input]
 *   `cells`: `liveSurface.drawSurface`ın yazdığı dizi (`gx/gy/x/y/magnetic`).
 *   `frame`: çizilen metraj çerçevesi (tespitler ONDAN metreye çevrilir).
 *   `gridRes`: çizilen ızgara çözünürlüğü (küme komşuluğu bunu okur).
 *   `origin`: çerçevenin cihaz uzayındaki origin'i (`stats.origin`) — tespit
 *   satırlarına TARAMA KONUMU yazılır (`withScanPosition`); verilmezse yazılmaz.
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
  origin = null,
  from = null,
  unit = null,
  scale = null,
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
    // Kanıt kütlesi (kaplanan hücre): tespit SAYISI kaba ızgarada yanlı
    // (`claimsAreaCells` gerekçesi) — künye karşılaştırmayı buradan okur.
    claimedArea: 0,
    depth: null,
    text: liveAnalysisText({ cells: list.length, parameters, sensitivity: percent }),
    rangeNote: liveRangeNoteText({ from, detections: [], unit, scale }),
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
    // Düşük tohumu çubuktan bağımsız: boşluk kararı ölçülen düşük alanın
    // biçimine dayanır (`lowField.LOW_FIELD_K` — tek kaynak).
    sensitivityParams: { seedZ: parameters.seedZ, lowSeedZ: LOW_FIELD_K },
  });
  // TEK kesim noktası: hassasiyet yüzdesi adayları süzer (ONAYLI muaf).
  const { kept } = tieredStructureSets(detections, percent);
  // Sahadaki konum: çerçeve göreli tespit + çerçevenin origin'i (tek dönüşüm).
  const placed = withScanPosition(kept, { frame: resolvedFrame, origin });
  // MENZİL/YÖN: referans probun son ölçüm noktası, hedef tespitin TARAMA konumu
  // (`scanX/scanY`). Kural `hybrid/targetRange`te; burada ikinci hesap yok.
  const ranged = withTargetRange(placed, { from, unit, scale });
  // BİRLEŞİK GÖVDE: tekrar eden EN/BOY + derinlikten (kural `structureMerge`te,
  // burada ikinci bir birleştirme kuralı YOK). Ölçü tekrar etmiyorsa `bodies`
  // boş kalır ve çizim/liste bugünkü gibi kalır.
  const merge = mergeVoids(ranged, { frame: resolvedFrame, gridRes: res });
  const bodies = merge.bodies.map((body) => {
    // Çıkıntı/giriş: aynı hücreler, aynı tohum eşiği (yeni sayı yazılmadı).
    const protrusion = symmetricProtrusions(body, {
      cells: list,
      frame: resolvedFrame,
      gridRes: res,
      seedZ: parameters.seedZ,
    });
    // Giriş noktası da gövde gibi TARAMA konumuna çevrilir (aynı dönüşüm).
    const [placedBody] = withScanPosition([{ ...body }], { frame: resolvedFrame, origin });
    const entrancePlaced = protrusion.entrance
      ? withScanPosition([{ x: protrusion.entrance.x, z: protrusion.entrance.z }], { frame: resolvedFrame, origin })[0]
      : null;
    return {
      ...(placedBody || body),
      protrusion,
      protrusionWhy: protrusion.why,
      entrance: protrusion.entrance,
      entranceScanX: entrancePlaced?.scanX ?? null,
      entranceScanY: entrancePlaced?.scanY ?? null,
      mergeText: mergedBodyText(body),
    };
  });
  const mergeNote = mergeNoteText({ bodies, note: merge.note });
  // Liste iç içe kurulur: birleşik gövde satırı üstte, üyeleri altında (numara
  // `objectRows`ta üretilir — panel ikinci bir numaralama yazmaz).
  const { rows, total } = objectRows(ranged, { bodies });
  const claimedArea = claimsAreaCells(ranged);
  return {
    cells: list.length,
    gridRes: res,
    frame: resolvedFrame,
    ntRange,
    parameters,
    sensitivity: percent,
    // Liste ve 3B gövdeler AYNI diziden okur (ikinci kez tespit üretilmez).
    detections: ranged,
    // Birleşik gövdeler: sahne ve liste AYNI diziden okur (ikinci hesap yok).
    bodies,
    mergeNote,
    rows,
    total,
    claimedArea,
    depth,
    text: liveAnalysisText({
      cells: list.length,
      rows,
      parameters,
      sensitivity: percent,
      claimedArea,
      mergeNote,
    }),
    // Hedef menzili satırı (referans + en yakın hedef) — panel kendi cümlesini kurmaz.
    rangeNote: liveRangeNoteText({ from, detections: ranged, unit, scale }),
  };
}
