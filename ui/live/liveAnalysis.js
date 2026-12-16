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
// METAL ↔ BOŞLUK: metal öbekleri + "… içi metal" etiketi (tek kural modülde).
import {
  LOW_CONTAINER_TYPES,
  annotateMetalBodies,
  annotateMetalsInVoids,
  bodyClassOf,
  countMetalsInFootprint,
  mergeMetalDetections,
  metalGroupText,
  metalMergeNoteText,
  metalVoidStatusText,
  nearestMetalVoidGapM,
  normaliseMergeClasses,
} from "./metalInVoid.js";
import { assembleStructures } from "./liveAssembly.js";
// DİPOL: metale bağlanan negatif kanat sayısı (kural `hybrid/dipolePairing`).
import { dipoleNoteText } from "../hybrid/dipolePairing.js";
import { updateDetectionLedger } from "./liveDetectionLedger.js";
import { linkFreshness, linkFreshnessText } from "./linkFreshness.js";
import { stampVisibility, visibilityCounts, visibilitySummaryText } from "./trackVisibility.js";
import { stampFixUncertainty } from "./fixUncertainty.js";
import { updateDetectionTracker } from "./liveDetectionTrack.js";
// KONUM KESTİRİMİ: iz kimliği/yaşı + ölçülen x/z geçmişi. Takip katmanını
// DEĞİŞTİRMEZ; yalnız onun çıktısını tüketir (ayrı, saf modül).
import { updatePositionEstimates } from "./livePositionEstimate.js";
// CİHAZ → OBJE: ölçülmüş sensör izi ile tespit konumunu aynı uzayda birleştiren
// satır (tek kaynak; menzil/kerteriz yine `targetRange`ten gelir).
import { deviceTargetNote } from "./deviceTargetLink.js";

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
 * CANLI listede GÖRÜNEN satır üst sınırı.
 *
 * Sınır yalnız GÖSTERİMİ kırpar: analiz, 3B gövdeler ve tür sayımı tüm
 * tespitleri taşır. Sıra `objectRows({priority:true})`te (onaylı → ayak izi →
 * tazelik); gizlenen satır sayısı satırda YAZILIR (sessiz kırpma yok).
 */
export const LIVE_VISIBLE_ROW_LIMIT = 40;

/**
 * Gizlenen satır satırı: "N satır gizli · öncelik: onaylı → ayak izi → tazelik".
 * Gizlenen yoksa boş dize (satıra "0 satır gizli" yazılmaz).
 *
 * @param {{hidden?:number, total?:number}} [input]
 */
export function liveRowLimitText({ hidden = 0, total = 0 } = {}) {
  const count = Math.max(0, Math.floor(Number(hidden) || 0));
  if (!count) return "";
  const all = Math.max(count, Math.floor(Number(total) || 0));
  return `${count} satır gizli · öncelik: onaylı → ayak izi → tazelik (${all} satırın ${count}'i)`;
}

/**
 * Listede gösterilecek satır sınırı. "Tümünü göster" açıkken sınır YOKTUR
 * (`null`): gizlenen tespitler de listeye girer ve seçilebilir.
 *
 * Sınır yalnız GÖSTERİMİ kırpar; analiz/3B gövdeler/tür sayımı değişmez.
 *
 * @param {boolean} [showAll]
 * @returns {number|null}
 */
export function liveRowLimitFor(showAll = false) {
  return showAll === true ? null : LIVE_VISIBLE_ROW_LIMIT;
}

/**
 * Sınır çubuğu düğme metni (tek kaynak; panel kendi metnini kurmaz).
 *
 * `showAll` açıkken düğme sınırlı listeye döndürür; kapalıyken gizlenen sayıyı
 * söyler. Gizlenen yoksa sayı yazılmaz.
 *
 * @param {{showAll?:boolean, hidden?:number, total?:number}} [input]
 */
export function liveRowLimitToggleText({ showAll = false, hidden = 0 } = {}) {
  if (showAll === true) return `İlk ${LIVE_VISIBLE_ROW_LIMIT} satırı göster`;
  const count = Math.max(0, Math.floor(Number(hidden) || 0));
  return count ? `Tümünü göster (${count} gizli)` : "Tümünü göster";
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
  assemblyNote = "",
  depthUnit = "m",
  // SABİT ÇEKİM: tespitler sıra ızgarasındadır (`FIXED_SCAN_GRID_NOTE`).
  // Verilmezse metin DEĞİŞMEZ.
  gridNote = "",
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
  const grid = typeof gridNote === "string" && gridNote.trim() ? ` · ${gridNote.trim()}` : "";
  if (!counts) return `${head} — eşiği geçen yapı yok (ölçülen alan)${grid}`;
  const span = depthSpanM(list);
  const unitWord = depthUnitWord(depthUnit);
  // BİRİM İDDİASI: adım ızgarasında hücre tarama sırasıdır; "m" yazmak ölçü
  // uydurur. Sayı aynı kalır, yalnız birimi söylenir.
  const unitNote = depthUnit === "frame" ? "çerçeve birimi — metre değil; " : "";
  // DERİNLİK ETİKETİ: bu sayı ölçüm değil, `analyzeDepth` formülünün çıktısıdır
  // (genlik + hücre geometrisi). "Formül" sözcüğü satırda durur ki operatör
  // ölçülmüş derinlik sanmasın; ölçüm ancak etiketli saha koşumuyla gelir.
  const range = span
    ? ` · derinlik ${metres(span.min)}–${metres(span.max)} ${unitWord} (${unitNote}formül — kalibrasyonsuz görünür derinlik: genlik + hücre geometrisi; ölçüm değil)`
    : "";
  // Künye TÜM birleştirme/etiket notunu taşır: "birleşik:" süzgeci metal
  // etiketini ve dürüst durum satırını GİZLİYORDU (operatör nedeni okuyamıyordu).
  const merged = typeof mergeNote === "string" && mergeNote.trim() ? ` · ${mergeNote.trim()}` : "";
  // Defter satırı: kaç tespit önceki turdan korundu / geri çekildi (sebep yazılır).
  const deck = typeof ledgerNote === "string" && ledgerNote.trim() ? ` · ${ledgerNote.trim()}` : "";
  // MONTAJ satırı: kaç kapalı bileşen çizildi (kaynak `structureAssembly`).
  const build = typeof assemblyNote === "string" && assemblyNote.trim() ? ` · ${assemblyNote.trim()}` : "";
  return `${head} · ${counts}${massText}${range}${merged}${deck}${build}${grid}`;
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
  // TAŞIMA-DUYARLI TAZELİK (0.4.776, isteğe bağlı): link sağlığı verilirse
  // bayatlık gerekçesi satıra eklenir (`linkFreshness`); verilmezse davranış
  // DEĞİŞMEZ. Bu bir analiz turu değil, link olayında da basılan satırdır.
  link = null,
} = {}) {
  if (!analysis) {
    return auto
      ? "analiz: eş zamanlı — veri geldikçe kendiliğinden tazelenir (🔎 elle de koşar)"
      : "analiz: henüz koşmadı — 🔎 Analiz, çizilmiş hücreleri aynı motora verir (HİBRİT'in eşiğiyle)";
  }
  const base = String(analysis.text || liveAnalysisText(analysis));
  const freshness = linkFreshnessText(linkFreshness({ link }));
  const withFreshness = (text) => (freshness ? `${text} · ${freshness}` : text);
  const before = Math.max(0, Math.floor(Number(analysis.cells) || 0));
  const now = Math.max(0, Math.floor(Number(cellsNow) || 0));
  if (before === 0) return withFreshness(base);
  if (now !== before) {
    const change = `veri değişti (${count(before)} → ${count(now)} hücre)`;
    // Eş zamanlı analiz açıkken "yeniden analiz edin" çağrısı YANLIŞ olurdu:
    // tazelemeyi panel yapar; seçim varsa ertelendiğini söyler.
    if (auto && selectionActive) return withFreshness(`${base} · ${change} — seçim açık, tazeleme seçim bitince`);
    if (auto) return withFreshness(`${base} · ${change} — eş zamanlı tazeleniyor`);
    return withFreshness(`${base} · ${change} — yeniden analiz edin`);
  }
  return withFreshness(base);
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
export function liveRangeNoteText({ from = null, detections = [], unit = null, scale = null, deviceTrack = null } = {}) {
  // ÖLÇÜLMÜŞ CİHAZ İZİ verilirse satır "cihaz → obje" olur (tek kaynak
  // `deviceTargetLink`); iki ölçülmüş nokta yoksa sayı yazılmaz.
  if (deviceTrack && typeof deviceTrack === "object") {
    return deviceTargetNote({ track: deviceTrack, detections, unit: unit === "m" ? "m" : null });
  }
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
  // Kimlik sürekliliği yarıçapı (hücre). Verilmezse defter kendi üretim
  // varsayılanını (`LEDGER_MATCH_RADIUS_CELLS`) kullanır; `0` sürekliliği
  // kapatır (yalnız A/B ölçümü).
  ledgerMatchRadiusCells = null,
  // Hareket öngörülü eşleştirme (üretim varsayılanı AÇIK; `false` = A/B).
  ledgerMotionMatch = null,
  ledgerMotionGate = null,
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
  // ZAMAN-FARKINDA EŞLEŞTİRME (0.4.765, isteğe bağlı): `dtMs` verilirse
  // defter eşleştirmesi kutuyu geçen zamana göre genişletir
  // (`timeAwareMatch.timePadMeters`); verilmezse davranış DEĞİŞMEZ.
  dtMs = null,
  // BELİRSİZLİK (0.4.765, davranış değişmez): verilirse her düzeltmeye
  // `timeUncertaintyMs`/`positionSigmaM` yazılır; verilmezse alan yok.
  uncertainty = null,
  // "m" yalnız konum kanıtı metre ise; aksi hâlde çerçeve birimi.
  positionUnit = null,
  from = null,
  unit = null,
  scale = null,
  // YAKALAMA ETİKETİ (0.4.805, isteğe bağlı): `{atMs, devicePoint, unit}`
  // verilirse YENİ tespit/iz satırına "ne zaman, nerede, cihaz nerede" yazılır
  // (`live/detectionCapture`); verilmezse tespitler AYNEN eskisi gibidir.
  capture = null,
  // ÖLÇÜLMÜŞ CİHAZ İZİ (`device/positionTrack`): verilirse menzil satırı
  // "cihaz → obje" olur; iz `measured` değilse sayı yerine sebep yazılır.
  deviceTrack = null,
  // ÇİZİM/LİSTE SIRASI (operatör seçimi): açıkken satırlar ÖLÇÜLEN ayak izi
  // alanına göre büyük → orta → küçük sıralanır (`objectSizeOrder`, TEK kural).
  // Kapalıyken bugünkü güç kademesi sırası aynen korunur.
  sizeOrder = false,
  // BİRLEŞTİRME SINIFLARI (operatör düğmeleri): {void, tunnel, room, metal};
  // verilmezse hepsi AÇIK (bugünkü davranış). Yalnız `false` kapatır.
  mergeClasses = null,
  // TAŞIMA-DUYARLI TAZELİK (0.4.776, isteğe bağlı): link sağlığı verilirse
  // sonuç tazelik damgası taşır (`linkFreshness`); verilmezse davranış
  // DEĞİŞMEZ (tazelik `null`).
  link = null,
  // GECİKME BÜTÇESİ (0.4.777, isteğe bağlı): `timing` verilirse defter ·
  // tespit · analiz notu aşamaları damgalanır; verilmezse davranış DEĞİŞMEZ.
  timing = null,
  // SABİT ÇEKİM künyesi (`FIXED_SCAN_GRID_NOTE`): verilirse analiz metnine
  // eklenir; verilmezse metin DEĞİŞMEZ.
  gridNote = "",
} = {}) {
  const resolvedFrame = normaliseFrame(frame, { fallbackM: 30 });
  // Aşama damgaları: toplam süreden defter ve not çıkarılarak tespit bulunur.
  const nowMs = () => (
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now()
  );
  const measuredStarted = timing ? nowMs() : 0;
  let ledgerMs = 0;
  let noteMs = 0;
  const finish = (result) => {
    if (timing) {
      timing.sample("detection", Math.max(0, nowMs() - measuredStarted - ledgerMs - noteMs));
    }
    return result;
  };
  const percent = Number.isFinite(Number(sensitivity))
    ? Math.max(0, Math.min(100, Number(sensitivity)))
    : LIVE_ANALYSIS_SENSITIVITY;
  const parameters = calculateSensitivityParameters(percent);
  // GÖRÜNÜRLÜK eşiği: izleyici/defterin kendi geri çekme penceresi; yoksa
  // `trackVisibility` modül varsayılanı (`LEDGER_RETRACT_PASSES`) okunur.
  const visibilityLostAfter = Number.isFinite(Number(trackRetractPasses)) && Number(trackRetractPasses) > 0
    ? Math.floor(Number(trackRetractPasses))
    : (Number.isFinite(Number(ledgerRetractPasses)) && Number(ledgerRetractPasses) > 0
      ? Math.floor(Number(ledgerRetractPasses))
      : null);
  const list = (Array.isArray(cells) ? cells : [])
    .filter((cell) => Number.isFinite(Number(cell?.magnetic ?? cell?.nT)));
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  // ANALİZ NOTU: boş turdaki durum metni de ayrı damgalanır (`liveAnalysisText`).
  const emptyNoteStarted = timing ? nowMs() : 0;
  const emptyText = liveAnalysisText({ cells: list.length, parameters, sensitivity: percent, gridNote });
  if (timing) {
    const spent = nowMs() - emptyNoteStarted;
    noteMs += spent;
    timing.sample("note", spent);
  }
  const empty = {
    cells: list.length,
    gridRes: res,
    frame: resolvedFrame,
    ntRange: 0,
    parameters,
    sensitivity: percent,
    // Bu turda iz/defter eşleştirmesinin kullandığı kimlik çapası (teşhis:
    // canlı/oynatma yolunun hangi kuralı koştuğu sayfadan okunabilsin).
    matchAnchor: matchAnchor === true,
    detections: [],
    rows: [],
    total: 0,
    // Defter/iz turunda KORUNAN tespit sayısı (durum satırı özeti bunu okur).
    keptCount: 0,
    // GÖRÜNÜRLÜK (Fikir 2): durum sayıları + tek satır özet (boş turda 0).
    visibility: { seen: 0, occluded: 0, outOfFrame: 0, lost: 0, total: 0 },
    visibilityText: "",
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
    // METAL KATMANI (boş tur): alanlar boş — uydurma etiket yok.
    metalBodies: [],
    metalNote: "",
    // DİPOL (boş tur): metale bağlanan kanat yok.
    dipolePairs: 0,
    dipoleNote: "",
    metalVoidStatus: "",
    metalsInVoids: 0,
    metalsInVoidsByShape: {},
    depth: null,
    text: emptyText,
    rangeNote: liveRangeNoteText({ from, detections: [], unit, scale, deviceTrack }),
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
        ...(capture ? { capture } : {}),
      })
      : null;
    // DEFTER aşaması: eşleştirme süresi (tek damga; boş turda da).
    const emptyLedgerStarted = timing ? nowMs() : 0;
    const ledgerUpdate = !trackingUpdate && ledger
      ? updateDetectionLedger(ledger, [], {
        frame: resolvedFrame,
        gridRes: res,
        cells: [],
        ...(Number.isFinite(Number(dtMs)) ? { dtMs: Number(dtMs) } : {}),
        ...(Number.isFinite(Number(ledgerRetractPasses)) ? { retractPasses: Number(ledgerRetractPasses) } : {}),
        ...(matchAnchor === true ? { matchAnchor: true } : {}),
        ...(capture ? { capture } : {}),
      })
      : null;
    if (timing) {
      const spent = nowMs() - emptyLedgerStarted;
      ledgerMs += spent;
      timing.sample("ledger", spent);
    }
    const held = trackingUpdate?.detections || ledgerUpdate?.detections || [];
    if (held.length === 0) return finish(empty);
    // Korunan izler de DURUM taşır: kadraj dışına çıkmış satır "örtük" diye
    // etiketlenmez (tek kural `trackVisibility`).
    const heldVisible = stampVisibility(held, {
      frame: resolvedFrame,
      ...(visibilityLostAfter ? { lostAfterPasses: visibilityLostAfter } : {}),
    });
    const heldRows = objectRows(heldVisible, { bodies: [], sizeOrder: sizeOrder === true });
    const heldCounts = visibilityCounts(heldVisible);
    return finish({
      ...empty,
      detections: heldVisible,
      rows: heldRows.rows,
      total: heldRows.total,
      visibility: heldCounts,
      visibilityText: visibilitySummaryText(heldCounts),
      keptCount: trackingUpdate?.kept ?? ledgerUpdate?.kept ?? 0,
      ledgerNote: trackingUpdate?.note || ledgerUpdate?.note || "",
      trackNote: trackingUpdate?.note ?? "",
      // Hücre yok ama elde iz var: satır "çizilmiş hücre yok" derken listeyi
      // boş göstermesin; korunan tespit sayısı açıkça yazılır.
      text: `${empty.text} · ${held.length} tespit ${STALE_DETECTION_NOTE}`,
    });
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
  // MONTAJ (0.4.863): ölçülen duvar koşuları → köşe geçmesi → kapalı bileşen.
  // Tohum analizden gelir; geçme eşikleri `structureAssembly`te (fikstürle
  // ölçüldü). Sonuç hem künyeye hem 3B gövdeye AYNI yerden gider.
  const assembly = assembleStructures({
    cells: list,
    gridRes: res,
    frame: resolvedFrame,
    depthGrid: depth?.depthGrid || null,
    detections,
    seedZ: parameters.seedZ,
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
  // DEFTER aşaması: kayıt eşleştirmesinin kendi süresi (tek damga).
  const ledgerStarted = timing ? nowMs() : 0;
  const ledgerUpdate = ledger
    ? updateDetectionLedger(ledger, ranged, {
      frame: resolvedFrame,
      gridRes: res,
      cells: list,
      ...(Number.isFinite(Number(dtMs)) ? { dtMs: Number(dtMs) } : {}),
      ...(Number.isFinite(Number(ledgerRetractPasses)) ? { retractPasses: Number(ledgerRetractPasses) } : {}),
      ...(Number.isFinite(Number(ledgerMatchRadiusCells)) ? { matchRadiusCells: Number(ledgerMatchRadiusCells) } : {}),
      ...(typeof ledgerMotionMatch === "boolean" ? { motionMatch: ledgerMotionMatch } : {}),
      ...(ledgerMotionGate !== null && ledgerMotionGate !== undefined && Number.isFinite(Number(ledgerMotionGate)) ? { motionGateScale: Number(ledgerMotionGate) } : {}),
      ...(matchAnchor === true ? { matchAnchor: true } : {}),
      ...(capture ? { capture } : {}),
    })
    : null;
  if (timing) {
    const spent = nowMs() - ledgerStarted;
    ledgerMs += spent;
    timing.sample("ledger", spent);
  }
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
      // Kimlik çapası iz katmanına da geçer: canlı liste iz katmanını okur.
      ...(matchAnchor === true ? { matchAnchor: true } : {}),
      ...(capture ? { capture } : {}),
    })
    : null;
  const tracked = trackingUpdate
    ? trackingUpdate.detections
    : (ledgerUpdate ? ledgerUpdate.detections : ranged);
  // GÖRÜNÜRLÜK (Fikir 2): her iz için "görüldü / örtük / kadraj dışı / kayıp"
  // durumu TEK kaynaktan yazılır (`trackVisibility`); defterin `misses` alanı
  // "tarandı, bulunamadı"dır, kadraj sınırı ayrıca ölçülür.
  const visible = stampVisibility(tracked, {
    frame: resolvedFrame,
    ...(visibilityLostAfter ? { lostAfterPasses: visibilityLostAfter } : {}),
  });
  const visibleCounts = visibilityCounts(visible);
  // KONUM KESTİRİMİ: aynı iz listesi; takip kimliği/yaşı olmayan ham tespitler
  // konum üretmez (modül açıkça `null`/sebep döndürür).
  const positionUpdate = positionEstimator
    ? updatePositionEstimates(positionEstimator, visible, {
      pass: tracker?.pass ?? null,
      frame: resolvedFrame,
      gridRes: res,
      unit: positionUnit,
    })
    : null;
  // BİRLEŞİK GÖVDE: tekrar eden EN/BOY + derinlikten (kural `structureMerge`te,
  // burada ikinci bir birleştirme kuralı YOK). Defterli yolda birleştirme
  // DEFTER üzerinden koşar: iki parça farklı turlarda yakalandıysa da birleşir.
  const gates = normaliseMergeClasses(mergeClasses);
  const merge = gates.void === false && gates.tunnel === false && gates.room === false && gates.building === false
    ? { bodies: [], bands: [], gapLimitM: null, note: "boşluk birleştirme kapalı" }
    // BİNA AYAK İZİ MODU: açıkken komşuluk aranmaz, tüm düşük yapılar tek
    // bina gövdesi olur; kural `mergeVoids`te (burada ikinci birleştirme yok).
    : mergeVoids(visible, { frame: resolvedFrame, gridRes: res, building: gates.building === true });
  // SINIF SÜZGECİ: gövde ÖLÇÜLEN biçimine göre birleştirme sınıfına girer
  // (`bodyClassOf`); kapatılan sınıfın gövdesi listede birleşik görünmez,
  // üyeleri tek tek kalır (uydurma gövde yok).
  const keptBodies = merge.bodies.filter((body) => gates[bodyClassOf(body.shape)] !== false);
  const bodies = keptBodies.map((body) => {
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
  // METAL BİRLEŞTİRME (düğme) + BOŞLUK İÇİ METAL: metal öbekleri kutu
  // komşuluğundan kurulur, sonra ÖLÇÜLEN birleşik boşlukların ayak iziyle
  // karşılaştırılır. Kural tek yerde (`metalInVoid`).
  const metalMerge = gates.metal === false
    ? { bodies: [], note: "metal birleştirme kapalı", grouped: new Set() }
    : mergeMetalDetections(visible, { frame: resolvedFrame, gridRes: res });
  // YUVA ADAYLARI: gösterilen birleşik gövdeler + bir göveye GİRMEYEN tek
  // boşluklar (birleşme yoksa da "boşluk içi metal" ölçülebilsin). Gövdeye
  // giren üye tekrar yuva sayılmaz (aynı ayak izi iki kez eşleşmesin).
  const bodyMembers = new Set(bodies.flatMap((body) => (Array.isArray(body.members) ? body.members : [])));
  const allGatesOff = gates.void === false && gates.tunnel === false && gates.room === false && gates.building === false;
  const loneVoids = allGatesOff
    ? []
    : visible.filter((det, index) => LOW_CONTAINER_TYPES.has(String(det?.type))
      && !bodyMembers.has(index)
      && gates[bodyClassOf(det.shape || det.type)] !== false);
  const containers = [...bodies, ...loneVoids];
  // "… içi metal" ETİKETİ metal öbeği anahtarına BAĞLI DEĞİL: yuva ölçüldüyse
  // etiket yazılır (operatörün istediği görünürlük). Anahtar yalnız öbeklemeyi
  // açar/kapatır.
  const containment = annotateMetalsInVoids(visible, containers);
  const metalBodies = annotateMetalBodies(metalMerge.bodies, containers).map((body) => {
    // Gövde satırı da TARAMA konumunu taşır (boşluk gövdeleriyle aynı dönüşüm),
    // yoksa listede "konum" sütunu kaybolurdu.
    const [placed] = withScanPosition([{ ...body }], { frame: resolvedFrame, origin });
    return {
      ...(placed || body),
      depthUnit,
      mergeText: metalGroupText(body),
    };
  });
  const mergeNote = mergeNoteText({ bodies, note: merge.note });
  // DÜRÜST DURUM: metal var ama boşluk ayak izi yoksa (ya da hiçbiri metali
  // içermiyorsa) satır SEBEBİ söyler — operatör "neden etiket yok" sorusunu
  // panelden okur. Boşluk sınıfları kapalıysa suç veride değildir, yazılmaz.
  const metalsNow = visible.filter((det) => String(det?.type) === "metal");
  // DERİNLİK KAPISI ÖLÇÜLÜR: kutu içinde olup yalnız derinlik yüzünden
  // etiketlenmeyen metal sayısı — "neden etiket yok" sorusunun sayısı.
  const insideIgnoringDepth = countMetalsInFootprint(metalsNow, containers, { ignoreDepth: true });
  const depthConflicts = Math.max(0, insideIgnoringDepth - containment.inside);
  const metalVoidStatus = containment.inside > 0 || metalsNow.length === 0 || allGatesOff
    ? ""
    : metalVoidStatusText({
      metals: metalsNow.length,
      containers: containers.length,
      inside: containment.inside,
      depthConflicts,
      nearestGapM: nearestMetalVoidGapM(metalsNow, containers),
    });
  // DİPOL: bu turun ölçümünde metale bağlanan negatif kanatlar (eşleştirme
  // `buildStructureDetections`te yapıldı; burada yalnız sayılır).
  const dipolePairs = detections.filter((det) => det?.dipole).length;
  const dipoleNote = dipoleNoteText(Array.from({ length: dipolePairs }));
  const metalNote = [
    gates.metal === false ? "" : metalMergeNoteText(metalMerge),
    dipoleNote,
    containment.note,
    metalVoidStatus,
  ].filter(Boolean).join(" · ");
  // Liste iç içe kurulur: birleşik gövde satırı üstte, üyeleri altında (numara
  // `objectRows`ta üretilir — panel ikinci bir numaralama yazmaz). Metal
  // satırları "… içi metal" etiketini tespitin kendisinden okur.
  const { rows, total } = objectRows(containment.detections, {
    bodies: [...bodies, ...metalBodies],
    sizeOrder: sizeOrder === true,
  });
  // KANIT KÜTLESİ yalnız BU TURUN ölçümünden: defterde korunan/kaybolmuş tespit
  // güncel kanıt diye sayılmaz.
  const claimedArea = claimsAreaCells(ranged);
  // TAŞIMA-DUYARLI TAZELİK: link koptuysa/sessizleştiyse sonuç BAYAT damgalanır
  // (gerekçe `linkFreshness`ten; eşik link sağlığının kendi kapısıdır).
  const freshness = linkFreshness({ link });
  // ANALİZ NOTU: durum metninin kendi süresi (defter/tespitten ayrı aşama).
  const noteStarted = timing ? nowMs() : 0;
  const analysisText = liveAnalysisText({
    cells: list.length,
    rows,
    parameters,
    sensitivity: percent,
    claimedArea,
    mergeNote: [mergeNote, metalNote].filter(Boolean).join(" · "),
    ledgerNote: trackingUpdate?.note || ledgerUpdate?.note || "",
    assemblyNote: assembly?.note || "",
    depthUnit,
    gridNote,
  });
  if (timing) {
    const spent = nowMs() - noteStarted;
    noteMs += spent;
    timing.sample("note", spent);
  }
  return finish({
    cells: list.length,
    gridRes: res,
    frame: resolvedFrame,
    ntRange,
    parameters,
    sensitivity: percent,
    // Liste ve 3B gövdeler AYNI diziden okur (ikinci kez tespit üretilmez).
    // Defterli yolda bu liste defterin BİRLEŞİK hâlidir (`ledger.stale` işareti).
    // BELİRSİZLİK (0.4.765): davranış değişmez; yalnız çağıran ölçüm verdiyse
    // her düzeltmeye zaman/konum belirsizliği yazılır (`fixUncertainty`).
    detections: stampFixUncertainty(visible, uncertainty),
    // MONTAJ: 3B gövde bu tariflerden çıkar (`liveScene.showLiveStructures`).
    assembly,
    // KİMLİK ÇAPASI (teşhis): eşleştirme izin ilk ölçüsüne mi (canlı), son
    // ölçüye mi (oynatma) göre yapıldı — panel kendi bayrağını yazmaz.
    matchAnchor: matchAnchor === true,
    ledgerNote: trackingUpdate?.note || ledgerUpdate?.note || "",
    // TAŞIMA-DUYARLI TAZELİK: bayatlık gerekçesi link sağlığından türer.
    linkFreshness: freshness,
    linkFreshnessText: linkFreshnessText(freshness),
    // GÖRÜNÜRLÜK: sayılar damgalanmış listenin kendisinden (ikinci sayım yok).
    visibility: visibleCounts,
    visibilityText: visibilitySummaryText(visibleCounts),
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
    // METAL KATMANI: birleşik metal öbekleri + boşluk içinde ölçülen metal
    // sayısı (sahne/liste aynı diziden okur; ikinci hesap yok).
    metalBodies,
    metalNote,
    dipolePairs,
    dipoleNote,
    // Operatöre DÜRÜST durum: "boşluk ayak izi ölçülmedi — metal için yuva yok".
    metalVoidStatus,
    metalsInVoids: containment.inside,
    metalsInVoidsByShape: containment.byShape,
    trackNote: trackingUpdate?.note ?? "",
    rows,
    total,
    claimedArea,
    depth,
    text: analysisText,
    // Hedef menzili satırı (referans + en yakın hedef) — panel kendi cümlesini kurmaz.
    rangeNote: liveRangeNoteText({ from, detections: ranged, unit, scale, deviceTrack }),
  });
}
