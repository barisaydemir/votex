/**
 * recordingAnalysis.js — KAYIT ANALİZİ: bir kaydı TEK kez analiz eder.
 *
 * Zincir canlı/radar yolunun TA KENDİSİDİR (kopya yok):
 *   kayıt → `pointsFromRecordingBase64` (konum kapısı) → `recordingDeviceMapping`
 *         → `createRecording` → `buildDataGrid` → `analyzeLiveCells`
 * Bu kompozisyon `ui/radar/radarReplay.js` içindedir; burada ikinci bir
 * çözücü/ızgara/tespit kuralı YOKTUR.
 *
 * TEK KAYIT · İLERLEMELİ TARAMA: kayıtlar arası eşleştirme ve metraj zorlaması
 * yoktur. Analiz veriyi KAYITTAN TESPİT EDİLEN tur sayısında (canlı benzetiminin
 * SON listesini karşılayan en küçük tur, 2–8; `radarReplay.recordingPassCount`)
 * büyüterek koşar ve tespit defterini
 * (`updateDetectionLedger` — canlı 3D'nin kendi defteri) paylaşır; böylece canlı
 * oturumda görülen yapı, tam veride tohumlar birleştiği için yeniden oluşmasa
 * da listede KALIR. Ölçüldü (`scripts/recordingLiveGapProbe.test.js`, 10 kayıt):
 * tek geçişte 70 tespit / ara anlarda 88 — kayıp 18 (%20). Eşik DEĞİŞMEDİ:
 * `scripts/recordingSensitivityProbe.test.js` eşik düşürmenin tespit EKLEMEDİĞİNİ
 * ölçtü (285 → 242). Konum kapısı kaydı reddederse analiz tarama sırası
 * ızgarasıyla koşar (`positionKnown: false`) — metre iddia edilmez.
 */

import { radarDepthFromRecording } from "../radar/radarReplay.js";
import { recordingVerdict } from "./recordingVerdict.js";
import { withApprovalId } from "./recordingApproval.js";
import { normaliseRecordingName } from "./recordingName.js";
import {
  captureOriginAt,
  captureOriginOf,
  captureScale,
  withCaptureRange,
  withMetricGeometry,
} from "./recordingRange.js";

/**
 * @param {{readRecording?:Function|null, path?:string, file?:object|null,
 *   savedRoles?:object, savedProfiles?:object, sensitivity?:number,
 *   frame?:{widthM:number, lengthM:number}|null,
 *   reference?:{fx:number, fy:number}|null}} input
 *   `frame`: OPERATÖR metrajı (en/boy, metre). Verilirse çerçeve odur ve
 *   uzaklık/yön metredir; verilmezse mevcut davranış (tarama sırası birimi).
 *   `reference`: operatörün seçtiği NORMALİZE referans (0..1). Verilmezse
 *   varsayılan DEĞİŞMEZ: kaydın ilk ölçümü.
 * @returns {Promise<object>} `radarDepthFromRecording` çıktısı + `verdict` +
 *   `positionKnown`
 */
export async function analyzeRecording({
  readRecording = null,
  path = "",
  file = null,
  savedRoles = {},
  savedProfiles = {},
  sensitivity,
  frame = null,
  reference = null,
} = {}) {
  const decoded = await radarDepthFromRecording({
    readRecording,
    path,
    savedRoles,
    savedProfiles,
    file,
    // Canlı oturumun veri büyürken yaptığı koşunun birleşiği (defter paylaşılır).
    progressive: true,
    ...(Number.isFinite(Number(sensitivity)) ? { sensitivity: Number(sensitivity) } : {}),
  });
  if (!decoded?.ok) {
    return {
      ...decoded,
      ok: false,
      positionKnown: false,
      verdict: recordingVerdict({ detections: [] }),
    };
  }
  const detections = Array.isArray(decoded.analysis?.detections) ? decoded.analysis.detections : [];
  // ÇEKİM NOKTASI: kaydın ilk ölçümü. Uzaklık/yön `hybrid/targetRange`ten gelir;
  // metre yalnız OPERATÖR METRAJI varsa: ölçek = veri sınırı / metraj (ızgara
  // birimi → metre). Metraj yoksa mevcut davranış: "birim".
  // REFERANS: operatör seçtiyse o; seçmediyse VARSAYILAN ilk ölçüm (davranış aynı).
  const selectedOrigin = reference ? captureOriginAt(reference, decoded.built) : null;
  const captureOrigin = selectedOrigin || captureOriginOf(decoded.recording, decoded.built);
  const rangeScale = frame
    ? captureScale({ frame, bounds: decoded.built?.stats?.bounds })
    : null;
  const ranged = withCaptureRange(detections, { origin: captureOrigin, unit: null, scale: rangeScale });
  // ONAY KİMLİĞİ ÖLÇEKTEN ÖNCE: imza VERİ çerçevesinde (tarama birimi) kurulur.
  // `withMetricGeometry` alanı `...det` ile taşıdığı için onay metraj girip
  // çıkınca kaybolmaz; sonradan geometriden kurulsaydı her metraj değişiminde
  // imza değişir, onay tablodan düşerdi.
  const identified = withApprovalId(ranged);
  // ÖLÇÜ/DERİNLİK/ÇİZİM DE AYNI ÖLÇEKTEN: yalnız uzaklık metreye çevrilirse
  // tabloda iki birim yan yana görünür ve 3B kutu yanlış oranda çizilir.
  // Ölçek yoksa liste DEĞİŞMEZ (metraj girilmediğinde davranış aynı).
  const measured = rangeScale ? withMetricGeometry(identified, { scale: rangeScale }) : identified;
  return {
    ...decoded,
    positionKnown: Number(decoded.points) > 0,
    captureOrigin,
    // Seçim uygulanabildi mi: çerçeve yoksa ilk ölçüme dönülür ve panel bunu
    // "ilk ölçüm" diye yazar (seçili ama uygulanamayan referans gösterilmez).
    referenceApplied: !!selectedOrigin,
    operatorFrame: frame || null,
    rangeScale,
    rangeUnit: rangeScale ? "m" : null,
    // Tespitler/çizim metreyse derinlik birimi de metredir (tek karar burada).
    analysis: decoded.analysis
      ? {
        ...decoded.analysis,
        detections: measured,
        depthUnit: rangeScale ? "m" : decoded.analysis.depthUnit,
      }
      : decoded.analysis,
    verdict: recordingVerdict({ detections: measured }),
  };
}

/**
 * KAYDA YAZILACAK analiz notu — metraj + analiz özeti (kaydın yanına JSON).
 *
 * Neden ayrı: "aynı saha sonraki oturumda aynı ölçekle açılsın" için metrajın
 * analizle BİRLİKTE, o kayda bağlı saklanması gerekir. Not küresel tercih
 * değildir; yalnız bu kayıt açıldığında okunur (`load_recording_analysis`).
 *
 * Özet SATIRLARI tam tespit listesini taşımaz: hüküm tablosunun okunur alanları
 * (tür, hüküm, tekrar, kademe, ölçü, derinlik, uzaklık) yazılır. Yeniden analiz
 * yine üretim zincirinden koşar — burada ikinci bir analiz yolu yok.
 *
 * @param {object} result `analyzeRecording` çıktısı
 * @param {{frame?:object|null, reference?:object|null, name?:string}} [input]
 *   `name`: operatörün kayda verdiği ad — ÖLÇÜM DEĞİL, yalnız tanıtım;
 *   analiz notuyla birlikte yazılır ki her yazma onu silmesin.
 * @returns {object|null} analiz başarısızsa `null` (uydurma not yazılmaz)
 */
/**
 * Var olan analiz notuna AD ekle — okuma-birleştirme-yazma TEK yerde.
 *
 * Ad yazarken metraj/özet KORUNUR (`...existing`); not yoksa en küçük geçerli
 * not üretilir (`version` + `file` + `name` — Rust çerçevesiz notu kabul eder).
 * Boş ad `null` olur: "adsız" kayıt adı uydurulmaz, mevcut ad SİLİNİR.
 *
 * @param {object|null} existing — `loadRecordingAnalysis` çıktısı
 * @param {unknown} name
 * @param {unknown} fileName
 * @returns {object}
 */
export function noteWithRecordingName(existing, name, fileName) {
  const base = existing && typeof existing === "object" ? existing : {};
  const file = typeof base.file === "string" && base.file ? base.file : (fileName || null);
  return {
    ...base,
    version: Number(base.version) || 1,
    file,
    name: normaliseRecordingName(name) || null,
  };
}

/**
 * TUR SATIRI — kayıt analizi özetinin tek satırı.
 *
 * Operatör: "liste neden kısaldı diye sormasın" — seçilen tur ve KAYNAĞI
 * (canlı benzetimi hedefi mi, süre okunamadığı için yedek mi) yazılır. Metin
 * TEK kaynakta; panel kendi cümlesini kurmaz (`recording-summary` yalnız
 * birleştirir). Tur sayısı yoksa satır YAZILMAZ (uydurulmaz).
 *
 * @param {object|null} analysis `analyzeRecording` sonucunun `analysis` alanı
 * @returns {string} boş dize = satır yok
 */
export function recordingPassNote(analysis = null) {
  const passes = Number(analysis?.passes);
  if (!Number.isFinite(passes) || passes < 2) return "";
  if (analysis.passesMeasured === true) {
    const target = Number(analysis.passTarget);
    return Number.isFinite(target)
      ? `tur ${passes} · kaynak: canlı benzetimi (hedef ${target} yapı)`
      : `tur ${passes} · kaynak: canlı benzetimi`;
  }
  return `tur ${passes} · kaynak: yedek (süre okunmadı)`;
}

export function recordingAnalysisNote(result, { frame = null, reference = null, name = "" } = {}) {
  if (!result?.ok) return null;
  const rows = Array.isArray(result.verdict?.rows) ? result.verdict.rows : [];
  const w = Number(frame?.widthM);
  const l = Number(frame?.lengthM);
  return {
    version: 1,
    file: result.fileName || null,
    name: normaliseRecordingName(name) || null,
    frame: w > 0 && l > 0 ? { widthM: w, lengthM: l } : null,
    rangeUnit: result.rangeUnit || null,
    rangeScale: result.rangeScale
      ? { x: Number(result.rangeScale.x), y: Number(result.rangeScale.y) }
      : null,
    reference: reference
      ? {
        fx: Number(reference.fx),
        fy: Number(reference.fy),
        label: reference.label || null,
      }
      : null,
    counts: result.verdict?.counts ? { ...result.verdict.counts } : null,
    rows: rows.map((row) => ({
      type: row.type ?? null,
      verdict: row.verdict ?? null,
      repeatCount: Number(row.repeatCount) || 0,
      tier: row.tier || null,
      band: row.band ? { longM: Number(row.band.longM), shortM: Number(row.band.shortM) } : null,
      depthM: row.depthKnown ? Number(row.depth) : null,
      rangeText: row.rangeText || null,
      originOutside: !!row.originOutside,
    })),
  };
}
