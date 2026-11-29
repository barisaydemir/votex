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
import {
  STALE_DETECTION_NOTE,
  depthSpanM,
  depthUnitFromPosition,
  depthUnitWord,
  formatObjectCounts,
  objectRows,
  objectSceneLabel,
} from "../hybrid/objectSummary.js";
import { nearestTarget, targetRange } from "../hybrid/targetRange.js";
import { mergeNoteText, mergeVoids, mergedBodyText, symmetricProtrusions } from "./structureMerge.js";
import { updateDetectionLedger } from "./liveDetectionLedger.js";
import { updateDetectionTracker } from "./liveDetectionTrack.js";
// KONUM KESTİRİMİ: iz kimliği/yaşı + ölçülen x/z geçmişi. Takip katmanını
// DEĞİŞTİRMEZ; yalnız onun çıktısını tüketir (ayrı, saf modül).
import { updatePositionEstimates } from "./livePositionEstimate.js";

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
 * karede çağırmak sahneyi kilitler. 2 500 ms ~ 0,4 tazeleme/sn: eski 700 ms
 * aralığı cihaz ritminde (250 ms) neredeyse her turda analizi yeniden
 * koşturuyordu ve liste sürekli değişiyordu — ölçüldü
 * (`scripts/liveAutoAnalyzeCadenceProbe`, `reports/canli-sinyal/analiz-ritmi.md`).
 * Operatör 🔎 ile anında tazeleyebilir; aralık yalnız EŞ ZAMANLI tazelemeyi sınırlar.
 */
export const AUTO_ANALYZE_MIN_INTERVAL_MS = 2500;

/**
 * Operatörün seçebildiği eş zamanlı analiz aralıkları (ms) — TEK liste.
 *
 * Panel seçicisi (`#live-auto-interval`) ve `index.html` bu listeyle birebir
 * olmak zorunda (test kilitler; ikinci bir seçenek listesi yazma). 1 s = sahada
 * canlı his, 2,5 s = varsayılan, 5 s = en sakin liste (ölçüm:
 * `reports/canli-sinyal/analiz-ritmi.md`). Elle 🔎 analizi bu aralık SINIRLAMAZ.
 */
export const AUTO_ANALYZE_INTERVAL_CHOICES = Object.freeze([1000, 2500, 5000]);

/**
 * Aralık değerini normalize et (ms). Tanınmayan/boş değer varsayılana düşer.
 *
 * Liste DIŞI bir değer kabul EDİLMEZ: kayıttan gelen eski/yanlış bir sayı
 * sessizce başka bir tazeleme hızı uygulamasın (seçenekler tek listede).
 *
 * @param {unknown} value
 * @param {number} [fallback]
 * @returns {number} ms
 */
export function normaliseAutoAnalyzeInterval(value, fallback = AUTO_ANALYZE_MIN_INTERVAL_MS) {
  const chosen = Number(value);
  if (AUTO_ANALYZE_INTERVAL_CHOICES.includes(chosen)) return chosen;
  const base = Number(fallback);
  return AUTO_ANALYZE_INTERVAL_CHOICES.includes(base) ? base : AUTO_ANALYZE_MIN_INTERVAL_MS;
}

/**
 * Aralığın okunur yazımı: "1 s" · "2,5 s" · "5 s" (tek biçim; panel kendi
 * metnini kurmaz).
 * @param {unknown} value
 */
export function autoAnalyzeIntervalText(value) {
  const ms = normaliseAutoAnalyzeInterval(value);
  return `${String(ms / 1000).replace(".", ",")} s`;
}

/**
 * Eş zamanlı analiz koşmalı mı? Karar TEK yerde (panel ikinci kural yazmaz).
 *
 * Koşullar sırayla: çizilmiş hücre yoksa koşmaz · operatör bir satır seçtiyse
 * ERTELENİR (otomatik tazeleme seçimi ve kamerayı altüst etmez) · hücre sayısı
 * VE hücre içeriği değişmediyse boşuna koşmaz · son koşumdan beri
 * `minIntervalMs` geçmediyse bekler.
 *
 * `signature`: hücre içeriğinin ucuz imzası (sayı aynı kalıp |B| değişince
 * tazeleme gerekir). Verilmezse eski davranış (yalnız sayı) geçerlidir.
 *
 * @param {{cells?:number, analyzedCells?:number|null, lastMs?:number|null,
 *   nowMs?:number, minIntervalMs?:number, selectionActive?:boolean,
 *   signature?:string|null, analyzedSignature?:string|null}} [input]
 * @returns {{run:boolean, reason:"run"|"no-cells"|"selection"|"same-cells"|"throttled"}}
 */
export function shouldAutoAnalyze({
  cells = 0,
  analyzedCells = null,
  lastMs = null,
  nowMs = 0,
  minIntervalMs = AUTO_ANALYZE_MIN_INTERVAL_MS,
  selectionActive = false,
  signature = null,
  analyzedSignature = null,
} = {}) {
  const count = Math.max(0, Math.floor(Number(cells) || 0));
  if (count === 0) return { run: false, reason: "no-cells" };
  if (selectionActive) return { run: false, reason: "selection" };
  // `Number(null) === 0` tuzağı: "hiç koşmadı" (null) sıfır zaman damgası
  // sayılırsa ilk tazeleme bir aralık boyunca gereksiz bekletilirdi.
  const metric = (value) => (value === null || value === undefined ? null : Number(value));
  const before = metric(analyzedCells);
  const contentSame = signature === null || analyzedSignature === null
    ? true
    : String(signature) === String(analyzedSignature);
  if (Number.isFinite(before) && before === count && contentSame) {
    return { run: false, reason: "same-cells" };
  }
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
  ledgerNote = "",
  depthUnit = "m",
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
  const unitWord = depthUnitWord(depthUnit);
  // BİRİM İDDİASI: adım ızgarasında hücre tarama sırasıdır; "m" yazmak ölçü
  // uydurur. Sayı aynı kalır, yalnız birimi söylenir.
  const unitNote = depthUnit === "frame" ? "çerçeve birimi — metre değil; " : "";
  const range = span
    ? ` · derinlik ${metres(span.min)}–${metres(span.max)} ${unitWord} (${unitNote}kalibrasyonsuz görünür derinlik — genlik + hücre geometrisi)`
    : "";
  // Birleşik gövde varsa künye onu da söyler (`structureMerge.mergeNoteText`).
  const merged = typeof mergeNote === "string" && mergeNote.includes("birleşik:") ? ` · ${mergeNote}` : "";
  // Defter satırı: kaç tespit önceki turdan korundu / geri çekildi (sebep yazılır).
  const deck = typeof ledgerNote === "string" && ledgerNote.trim() ? ` · ${ledgerNote.trim()}` : "";
  return `${head} · ${counts}${massText}${range}${merged}${deck}`;
}

/**
 * Korunan (önceki turdan) tespit SAYISININ kısa özeti — CANLI 3D durum satırı.
 *
 * Sayı TEK kaynaktan gelir: defter turu (`liveDetectionLedger` → `kept`,
 * `analyzeLiveCells.keptCount`). Panel kendi sayımını YAPMAZ — aksi hâlde aynı
 * tespit iki yerde sayılır ve liste ile satır çelişebilir. Sözcük de tek
 * kaynak (`objectSummary.STALE_DETECTION_NOTE`).
 *
 * @param {{kept?:number}} [input]
 * @returns {string} korunan yoksa boş dize (satıra sıfır yazılmaz)
 */
export function liveLedgerSummaryText({ kept = 0 } = {}) {
  const count = Math.max(0, Math.floor(Number(kept) || 0));
  return count > 0 ? `${count} tespit ${STALE_DETECTION_NOTE}` : "";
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
  // TESPİT DEFTERİ (isteğe bağlı): verilirse yakalanan tespit sonraki
  // tazelemede yeniden bulunamasa da listede/sahnede KALIR (kural
  // `liveDetectionLedger`te; burada ikinci bir eşleştirme yazılmaz).
  ledger = null,
  // Geri çekme penceresi (kare sayısı). Oynatma daha uzun verir; canlı
  // varsayılanı DEĞİŞTİRMEZ.
  ledgerRetractPasses = null,
  // KİMLİK ÇAPASI: eşleştirme defter satırının İLK ölçüsüne göre (kayıt
  // analizinin ilerlemeli koşusu açar; canlı varsayılanı DEĞİŞMEZ).
  matchAnchor = false,
  // İZ KATMANI (isteğe bağlı): verilirse defterin yerine kare-kare takip
  // kullanılır (`liveDetectionTrack`): iz kimliği/yaş/güven + konum-kanıt
  // yakınlığı + onay penceresi. Defterle birlikte verilirse iz kazanır.
  tracker = null,
  trackConfirmHits = null,
  trackMinVisiblePasses = null,
  trackRetractPasses = null,
  // KONUM KESTİRİMİ (isteğe bağlı): durum nesnesi verilirse iz geçmişinden
  // çerçeveye göreli konum + belirsizlik üretilir. Durum MUTASYONA UĞRATILMAZ;
  // çağıran `positionState`i bir sonraki tura taşır.
  positionEstimator = null,
  // "m" yalnız konum kanıtı metre ise; aksi hâlde çerçeve birimi.
  positionUnit = null,
  from = null,
  unit = null,
  scale = null,
  // ÇİZİM/LİSTE SIRASI (operatör seçimi): açıkken satırlar ÖLÇÜLEN ayak izi
  // alanına göre büyük → orta → küçük sıralanır (`objectSizeOrder`, TEK kural).
  // Kapalıyken bugünkü güç kademesi sırası aynen korunur.
  sizeOrder = false,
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
    // Defter/iz turunda KORUNAN tespit sayısı (durum satırı özeti bunu okur).
    keptCount: 0,
    // İz katmanı çalıştıysa kısa notu ("N iz onay bekliyor" gibi).
    trackNote: "",
    // Konum kestirimleri: yalnız yeterli iz geçmişi varsa dolar; yoksa sebep.
    positionEstimates: [],
    positionState: null,
    positionReason: "tespit yok",
    positionUnit: depthUnitFromPosition(positionUnit),
    depthUnit: depthUnitFromPosition(positionUnit),
    // Kanıt kütlesi (kaplanan hücre): tespit SAYISI kaba ızgarada yanlı
    // (`claimsAreaCells` gerekçesi) — künye karşılaştırmayı buradan okur.
    claimedArea: 0,
    depth: null,
    text: liveAnalysisText({ cells: list.length, parameters, sensitivity: percent }),
    rangeNote: liveRangeNoteText({ from, detections: [], unit, scale }),
  };
  if (list.length === 0) {
    // BOŞ TUR = "KANIT YOK", "NESNE YOK" DEĞİL. Eskiden burada erken dönülüyordu
    // ve canlı akış bir turda hücre üretmezse iz defteri hiç çağrılmadan tüm
    // tespitler anında siliniyordu (3B radar: "bulundu → kayboldu"). Boş turda
    // iz/defter yalnız YAŞLANDIRILMADAN korunur; kapsama bilinmediği için eksik
    // tur sayılmaz ve tespit sönmeye başlamaz.
    const trackingUpdate = tracker
      ? updateDetectionTracker(tracker, [], {
        frame: resolvedFrame,
        gridRes: res,
        cells: [],
        ...(Number.isFinite(Number(trackConfirmHits)) ? { confirmHits: Number(trackConfirmHits) } : {}),
        ...(Number.isFinite(Number(trackMinVisiblePasses)) ? { minVisiblePasses: Number(trackMinVisiblePasses) } : {}),
        ...(Number.isFinite(Number(trackRetractPasses)) ? { retractPasses: Number(trackRetractPasses) } : {}),
      })
      : null;
    const ledgerUpdate = !trackingUpdate && ledger
      ? updateDetectionLedger(ledger, [], {
        frame: resolvedFrame,
        gridRes: res,
        cells: [],
        ...(Number.isFinite(Number(ledgerRetractPasses)) ? { retractPasses: Number(ledgerRetractPasses) } : {}),
        ...(matchAnchor === true ? { matchAnchor: true } : {}),
      })
      : null;
    const held = trackingUpdate?.detections || ledgerUpdate?.detections || [];
    if (held.length === 0) return empty;
    const heldRows = objectRows(held, { bodies: [], sizeOrder: sizeOrder === true });
    return {
      ...empty,
      detections: held,
      rows: heldRows.rows,
      total: heldRows.total,
      keptCount: trackingUpdate?.kept ?? ledgerUpdate?.kept ?? 0,
      ledgerNote: trackingUpdate?.note || ledgerUpdate?.note || "",
      trackNote: trackingUpdate?.note ?? "",
      // Hücre yok ama elde iz var: satır "çizilmiş hücre yok" derken listeyi
      // boş göstermesin; korunan tespit sayısı açıkça yazılır.
      text: `${empty.text} · ${held.length} tespit ${STALE_DETECTION_NOTE}`,
    };
  }

  // Yüzeyin kullandığı gösterim aralığı (aynı veri, aynı ölçek).
  const ntRange = robustDisplayRange(list.map((cell) => Number(cell.magnetic ?? cell.nT)));
  // KANAL GEOMETRİSİ: bir hücrenin metre karşılığı (çerçeve / ızgara).
  // Derinlik modeli ölçeğini bundan alır; yoksa "birim" varsayılanı kullanılır.
  const widthM = Number(resolvedFrame?.widthM);
  const lengthM = Number(resolvedFrame?.lengthM);
  const cellSizeM = res > 0 && widthM > 0 && lengthM > 0
    ? ((widthM + lengthM) / 2) / res
    : 0;
  // CANLI/OYNATMA: yalnız anomali hücreleri derinlik alır. Arka plan (medyan
  // civarı) 30 m'lik yapay bir "derin gövde" olarak çizilmez.
  const depth = analyzeDepth({ fusionGrid: list, gridRes: res, ntRange, cellSizeM, anomalyOnly: true });
  const detections = buildStructureDetections({
    fusionGrid: list,
    depthResult: depth,
    frameWidthM: resolvedFrame.widthM,
    frameLengthM: resolvedFrame.lengthM,
    gridRes: res,
    // Düşük tohumu çubuktan bağımsız: boşluk kararı ölçülen düşük alanın
    // biçimine dayanır (`lowField.LOW_FIELD_K` — tek kaynak).
    // Kademe eşiklerini UYGULAMA verir: DTA sabit z bandı yazmasın, bu sayılarla
    // kurulan `tier` kararını okusun (tek kaynak `calculateSensitivityParameters`).
    sensitivityParams: {
      seedZ: parameters.seedZ,
      confirmedZ: parameters.confirmedZ,
      confirmedConf: parameters.confirmedConf,
      minConfidence: parameters.minConfidence,
      minArea: parameters.minArea,
      lowSeedZ: LOW_FIELD_K,
    },
  });
  // TEK kesim noktası: hassasiyet yüzdesi adayları süzer (ONAYLI muaf).
  const { kept } = tieredStructureSets(detections, percent);
  // DERİNLİK BİRİMİ (tek karar): metre yalnız konum kanıtı metreyse. Adım
  // ızgarasında hücre tarama sırasıdır; derinlik modeli hücre geometrisinden
  // türer → birimi çerçeve birimidir. Sayı DEĞİŞMEZ, yalnız birimi taşınır.
  const depthUnit = depthUnitFromPosition(positionUnit);
  const dimensioned = kept.map((det) => ({ ...det, depthUnit }));
  // Sahadaki konum: çerçeve göreli tespit + çerçevenin origin'i (tek dönüşüm).
  const placed = withScanPosition(dimensioned, { frame: resolvedFrame, origin });
  // MENZİL/YÖN: referans probun son ölçüm noktası, hedef tespitin TARAMA konumu
  // (`scanX/scanY`). Kural `hybrid/targetRange`te; burada ikinci hesap yok.
  const ranged = withTargetRange(placed, { from, unit, scale });
  // TESPİT DEFTERİ: bu turun ölçümü deftere işlenir (aynı cisim yenilenir,
  // kaybolan korunur, taranıp bulunamayan geri çekilir). Defter yoksa davranış
  // eskisi gibi ANLIK GÖRÜNTÜdür.
  const ledgerUpdate = ledger
    ? updateDetectionLedger(ledger, ranged, {
      frame: resolvedFrame,
      gridRes: res,
      cells: list,
      ...(Number.isFinite(Number(ledgerRetractPasses)) ? { retractPasses: Number(ledgerRetractPasses) } : {}),
      ...(matchAnchor === true ? { matchAnchor: true } : {}),
    })
    : null;
  // İZ KATMANI: defterden BAĞIMSIZ, bu turun HAM tespitleri üzerinde koşar.
  // Defter yine güncellenir (desen karşılaştırması `ledger.pass`i okur), ama
  // liste/sahne iz çıktısını kullanır.
  const trackingUpdate = tracker
    ? updateDetectionTracker(tracker, ranged, {
      frame: resolvedFrame,
      gridRes: res,
      cells: list,
      ...(Number.isFinite(Number(trackConfirmHits)) ? { confirmHits: Number(trackConfirmHits) } : {}),
      ...(Number.isFinite(Number(trackMinVisiblePasses)) ? { minVisiblePasses: Number(trackMinVisiblePasses) } : {}),
      ...(Number.isFinite(Number(trackRetractPasses)) ? { retractPasses: Number(trackRetractPasses) } : {}),
    })
    : null;
  const tracked = trackingUpdate
    ? trackingUpdate.detections
    : (ledgerUpdate ? ledgerUpdate.detections : ranged);
  // KONUM KESTİRİMİ: aynı iz listesi; takip kimliği/yaşı olmayan ham tespitler
  // konum üretmez (modül açıkça `null`/sebep döndürür).
  const positionUpdate = positionEstimator
    ? updatePositionEstimates(positionEstimator, tracked, {
      pass: tracker?.pass ?? null,
      frame: resolvedFrame,
      gridRes: res,
      unit: positionUnit,
    })
    : null;
  // BİRLEŞİK GÖVDE: tekrar eden EN/BOY + derinlikten (kural `structureMerge`te,
  // burada ikinci bir birleştirme kuralı YOK). Defterli yolda birleştirme
  // DEFTER üzerinden koşar: iki parça farklı turlarda yakalandıysa da birleşir.
  const merge = mergeVoids(tracked, { frame: resolvedFrame, gridRes: res });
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
      // Üyelerle aynı birim: gövde satırı da "m" iddia etmez.
      depthUnit,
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
  const { rows, total } = objectRows(tracked, { bodies, sizeOrder: sizeOrder === true });
  // KANIT KÜTLESİ yalnız BU TURUN ölçümünden: defterde korunan/kaybolmuş tespit
  // güncel kanıt diye sayılmaz.
  const claimedArea = claimsAreaCells(ranged);
  return {
    cells: list.length,
    gridRes: res,
    frame: resolvedFrame,
    ntRange,
    parameters,
    sensitivity: percent,
    // Liste ve 3B gövdeler AYNI diziden okur (ikinci kez tespit üretilmez).
    // Defterli yolda bu liste defterin BİRLEŞİK hâlidir (`ledger.stale` işareti).
    detections: tracked,
    ledgerNote: trackingUpdate?.note || ledgerUpdate?.note || "",
    // Durum satırı özeti: korunan tespit SAYISI (ikinci sayım yok).
    keptCount: trackingUpdate?.kept ?? ledgerUpdate?.kept ?? 0,
    // Konum kestirimleri bu turun izlerinden; güven/belirsizlik modülden.
    positionEstimates: positionUpdate?.estimates || [],
    positionState: positionUpdate?.state || null,
    positionReason: positionUpdate?.reason || "",
    positionUnit: depthUnitFromPosition(positionUnit),
    // Derinlik metinlerinin birimi (liste · sahne etiketi · künye aynı sözcük).
    depthUnit,
    // Birleşik gövdeler: sahne ve liste AYNI diziden okur (ikinci hesap yok).
    bodies,
    mergeNote,
    trackNote: trackingUpdate?.note ?? "",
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
      ledgerNote: trackingUpdate?.note || ledgerUpdate?.note || "",
      depthUnit,
    }),
    // Hedef menzili satırı (referans + en yakın hedef) — panel kendi cümlesini kurmaz.
    rangeNote: liveRangeNoteText({ from, detections: ranged, unit, scale }),
  };
}
