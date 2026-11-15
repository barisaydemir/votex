/**
 * positionFinder.js — KONUM BULMA MODÜLÜ (saf, deterministik).
 *
 * İki üretim yolu vardır ve ikisi de bu modülün sözleşmesinden çıkar:
 *
 *  1. ÇIPA + MENZİL/RSSI → `anchorLocalizer` ile MUTLAK 2B konum.
 *     Girdi `anchors` + `measurements`tir; en az 3 çıpa gerekir, aykırı
 *     ölçüm reddedilir, belirsizlik artık + çıpa geometrisinden gelir.
 *  2. HAM 12 kanallı satırlar → manyetik baş + adım (GÖRELİ iz):
 *       #1–#3  ivme       → adım darbesi (yerçekimi tabanına göre tepe)
 *       #7–#9  manyetometre → eğim telafili baş (bearing)
 *
 * Çıpa girdisi verilip çözüm başarısız olursa (az/bozuk çıpa) manyetik ize
 * DÜŞER ve sebep `anchorFallback` + `missingSignals`ta açıkça yazar; konum
 * uydurulmaz. Manyetik yolun hesabı ikinci kez yazılmaz: adım/baş çekirdeği
 * `device/magneticPosition.js`tedir.
 *
 * KAYIT FORMATINDA OLMAYAN SİNYALLER (gerçek 12 kanallı kayıtlar):
 *  - BLE RSSI yok,
 *  - sabit BLE çıpası yok (mutlak çıpa yalnız dışarıdan verilirse),
 *  - barometre/IMU z yok → çıktı 2B.
 * Bunlar manyetik yolun `signals`ında `false`, `missingSignals`ta açıkça
 * yazılır; varsayımla doldurulmaz. Çıpa yolu bu alanları kendi girdisinden
 * doldurur.
 */

import {
  POS_HEADING_RANDOM_CALIBRATED_DEG,
  POSITION_STATUS,
  createMagneticPositionTracker,
  estimateMagneticTrack,
  magneticPositionNote,
  positionUncertainty,
} from "../device/magneticPosition.js";
import { localizeFromAnchors } from "./anchorLocalizer.js";

/** Modül sürümü — çıktı tüketicileri alanların anlamını bununla eşler. */
export const POSITION_FINDER_VERSION = 2;

/** Konum üretim yolları: çıpa üçgenlemesi ya da manyetik baş + adım. */
export const POSITION_MODE = Object.freeze({
  ANCHOR_TRILATERATION: "anchor-trilateration",
  MAGNETIC_DEAD_RECKONING: "magnetic-dead-reckoning",
});

/** Güven sözcükleri (model — ölçülmüş doğruluk değildir). */
export const POSITION_CONFIDENCE = Object.freeze({
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low",
  NONE: "none",
});

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const clamp01 = (value) => Math.min(1, Math.max(0, value));

/**
 * Güven MODELİ: kalibrasyon tabanı − belirsizlik/yol cezası.
 *
 * Bu bir olasılık ya da ölçülmüş doğruluk değildir. Kalibre izin tabanı
 * yüksektir; yolun yüzdesi büyüdükçe güven düşer. Eşikler yalnız üç etiket
 * üretir (high/medium/low), arayüz sayıyı isterse `score`u kullanır.
 */
function confidenceFor(track) {
  if (!track || track.ok !== true) {
    return {
      score: 0,
      label: POSITION_CONFIDENCE.NONE,
      reason: track?.reason || "konum üretilemedi",
    };
  }
  const pathM = Math.max(0, Number(track.pathM) || 0);
  const driftPct = Math.max(0, Number(track.driftPct) || 0);
  const base = track.calibrationStatus === POSITION_STATUS.CALIBRATED ? 0.9 : 0.6;
  const penalty = pathM > 0 ? Math.min(0.45, (driftPct / 100) * 0.45) : 0.45;
  const score = Number(clamp01(base - penalty).toFixed(3));
  return {
    score,
    label: score >= 0.7
      ? POSITION_CONFIDENCE.HIGH
      : score >= 0.45
        ? POSITION_CONFIDENCE.MEDIUM
        : POSITION_CONFIDENCE.LOW,
    reason: `${track.calibrationStatus === POSITION_STATUS.CALIBRATED ? "kalibre" : "kalibrasyonsuz"} model · belirsizlik %${Number(driftPct.toFixed(1))}`,
  };
}

/**
 * Sinyal envanteri — hangi gerçek alan okundu, hangisi formatta yok.
 *
 * `rows`, izleyicinin GEÇERLİ saydığı satır sayısıdır; bozuk satırlar burada
 * ölçüm gibi sayılmaz. `heading` baş okunabildiyse true'dur; manyetometre
 * varlığı ile başın okunabilirliği ayrı iki olgudur.
 */
function signalsFor(track) {
  const headingOk = finite(track?.headingDeg);
  return {
    rows: Math.max(0, Number(track?.rows) || 0),
    acceleration: (Number(track?.rows) || 0) > 0,
    magnetometer: track?.magneticNorm !== null && track?.magneticNorm !== undefined,
    heading: headingOk,
    stepPulse: (Number(track?.steps) || 0) > 0,
    distanceM: Math.max(0, Number(track?.pathM) || 0),
    // Bu iki sinyal kayıt biçiminde YOK; false "ölçüldü ve sıfır" değil,
    // "bu formatta taşınmıyor" demektir.
    bleRssi: false,
    bleAnchor: false,
    vertical: false,
  };
}

function missingSignalsFor(track, { calibrated = false } = {}) {
  const missing = ["BLE RSSI alanı kayıt formatında yok", "sabit BLE çıpası yok (mutlak çıpa yalnız kalibrasyonla)"];
  if (!calibrated) missing.push("mutlak konum çıpası yok — iz göreli");
  if (track?.assumedStepLength !== false) missing.push("ölçülmüş adım boyu yok — 0,65 m varsayım");
  if (!finite(track?.headingDeg)) missing.push("manyetik baş okunamadı");
  return missing;
}

function assumptionsFor(track) {
  const assumptions = [];
  if (track?.assumedStepLength !== false) assumptions.push("adım boyu 0,65 m varsayıldı");
  if (track?.calibrationStatus !== POSITION_STATUS.CALIBRATED) {
    assumptions.push("başlangıç (0,0) ve ölçek göreli");
  }
  assumptions.push("baş işareti +1 (montaj işareti veriyle kalibre edilmedi)");
  assumptions.push("baş, #7–#9 manyetometresinin yatay bileşeninden okunur");
  return assumptions;
}

/**
 * Çıpa çözümünü kamu sözleşmesine çevir.
 *
 * Adım izi alanları boş bırakılır: çıpa konumu manyetik iz gibi sunulmaz.
 * `confidence`/`uncertainty` çıpa çözücüsünden AYNEN geçer.
 */
function presentAnchorFix(fix) {
  if (!fix || fix.ok !== true) {
    return {
      ...fix,
      version: POSITION_FINDER_VERSION,
      position: null,
      x: null,
      y: null,
    };
  }
  return {
    ...fix,
    version: POSITION_FINDER_VERSION,
    mode: POSITION_MODE.ANCHOR_TRILATERATION,
    // Adım izi alanları BİLEREK boş: çıpa çözümü manyetik izle karıştırılmaz.
    points: [],
    steps: 0,
    pathM: 0,
    distanceM: 0,
    headingDeg: null,
    relative: false,
    assumedStepLength: false,
    position: fix.position,
    signals: {
      rows: 0,
      acceleration: false,
      magnetometer: false,
      heading: false,
      stepPulse: false,
      distanceM: 0,
      ...fix.signals,
    },
    // `confidence` ve `uncertainty` çıpa çözücüsünden AYNEN gelir; ikinci
    // model yazılmaz.
    confidence: fix.confidence,
    uncertainty: fix.uncertainty,
    assumptions: Array.isArray(fix.assumptions) ? fix.assumptions : [],
  };
}

/**
 * İzleyici anlık görüntüsünü kamu sözleşmesine çevir.
 *
 * Eski alanlar KORUNUR (`points`, `steps`, `pathM`, `uncertainty`, `reason` …):
 * oynatma/künye tüketicileri kırılmaz. Yeni alanlar konum arayüzü içindir.
 */
function present(track) {
  const ok = track?.ok === true;
  const uncertainty = track?.uncertainty || null;
  const x = Number(track?.x);
  const y = Number(track?.y);
  return {
    ...track,
    version: POSITION_FINDER_VERSION,
    mode: POSITION_MODE.MAGNETIC_DEAD_RECKONING,
    position: ok && finite(x) && finite(y) ? { x, y } : null,
    distanceM: Math.max(0, Number(track?.pathM) || 0),
    uncertaintyM: Number(track?.uncertaintyM) || 0,
    uncertainty,
    confidence: confidenceFor(track),
    signals: signalsFor(track),
    missingSignals: missingSignalsFor(track, { calibrated: ok && track?.calibrated === true }),
    assumptions: assumptionsFor(track),
  };
}

/**
 * Çıpa + mesafe/RSSI ölçümlerinden MUTLAK 2B konum üret.
 *
 * `positionFinder`ın dışa açtığı çıpa yolu budur; çözüm `anchorLocalizer`da.
 * Çıpa yoksa/azsa `ok:false` ve `fallbackHint` döner — konum uydurulmaz.
 *
 * @param {{anchors?:Array, measurements?:Array, frame?:object|null}} [input]
 */
export function findPositionFromAnchors({ anchors = [], measurements = [], frame = null, ...options } = {}) {
  return presentAnchorFix(localizeFromAnchors({ anchors, measurements, frame, ...options }));
}

/**
 * Satır dizisinden konum izi üret (oynatma dilimi / kayıt çözümü).
 *
 * Çıpa/menzil verilirse ÖNCE üçgenleme denenir; başarılıysa mutlak konum
 * döner. Başarısızsa (az/bozuk çıpa) manyetik izleyiciye düşer ve sebep
 * `anchorFallback` + `missingSignals`ta açıkça yazar.
 *
 * @param {{rows?:Array<number[]>, names?:string[], stepLengthM?:number,
 *   calibration?:object, stepThreshold?:number, minStepGap?:number,
 *   headingSign?:number, anchors?:Array, measurements?:Array,
 *   frame?:object|null}} [input]
 * @returns {object} `present` sözleşmesi; veri yoksa `position:null`.
 */
export function findPositionFromRows({
  rows = [],
  names = [],
  anchors = [],
  measurements = [],
  frame = null,
  ...options
} = {}) {
  const hasAnchorInput = (Array.isArray(anchors) && anchors.length > 0)
    || (Array.isArray(measurements) && measurements.length > 0);
  if (hasAnchorInput) {
    // Çıpa çözümü KAMU API'sinden geçer (`findPositionFromAnchors`): aynı
    // çözümün ikinci bir kopyası burada yazılmaz.
    const fix = findPositionFromAnchors({ anchors, measurements, frame, ...options });
    if (fix.ok) return fix;
    const fallback = present(estimateMagneticTrack({ rows, names, ...options }));
    return {
      ...fallback,
      anchorFallback: {
        reason: fix.reason,
        missingAnchors: fix.missingAnchors ?? 0,
        rejectedAnchors: fix.rejectedAnchors || [],
      },
      missingSignals: [
        ...fallback.missingSignals,
        `çıpa konumu yok: ${fix.reason} — manyetik iz`,
      ],
      assumptions: [
        ...fallback.assumptions,
        "çıpa düşümü başarısız; göreli manyetik iz kullanıldı",
      ],
    };
  }
  return present(estimateMagneticTrack({ rows, names, ...options }));
}

/**
 * CANLI akış için artımlı konum bulucu.
 *
 * `pushRow` her ham satırı tüketir; `snapshot` o ana kadarki izi döndürür.
 * Hesap çekirdeği `createMagneticPositionTracker`tır (ikinci formül yok).
 *
 * @param {object} [options] — `createPositionCalibration`/tracker seçenekleri.
 */
export function createPositionFinder(options = {}) {
  const tracker = createMagneticPositionTracker(options);
  return {
    pushRow(row) {
      tracker.pushRow(row);
    },
    snapshot() {
      return present(tracker.snapshot());
    },
    reset() {
      tracker.reset();
    },
  };
}

/** Çıpa çözümünün tek satır künyesi — panel kendi cümlesini kurmaz. */
export function anchorPositionNote(result) {
  if (!result || typeof result !== "object") return "çıpa konumu ölçülmedi";
  if (result.ok !== true) {
    return `çıpa konumu yok — ${result.reason || "çıpa/menzil yetersiz"}`;
  }
  const coord = (value) => Number(value).toFixed(2).replace(".", ",");
  const x = Number(result.position?.x ?? result.x);
  const y = Number(result.position?.y ?? result.y);
  const bits = [`çıpa konumu (2B): ${Number(result.anchorCount) || 0} çıpa`];
  if (finite(x) && finite(y)) bits.push(`merkezden (${coord(x)}, ${coord(y)}) m`);
  if (finite(result.uncertaintyM)) bits.push(`belirsizlik ±${coord(result.uncertaintyM)} m`);
  if (result.confidence?.label) bits.push(`güven ${result.confidence.label}`);
  const rejected = Array.isArray(result.rejectedAnchors) ? result.rejectedAnchors.length : 0;
  if (rejected > 0) bits.push(`${rejected} ölçüm reddedildi`);
  return bits.join(" · ");
}

/** Konum sonucunun künyesi — yol (manyetik/çıpa) burada seçilir. */
export function positionNote(result) {
  if (result?.mode === POSITION_MODE.ANCHOR_TRILATERATION) {
    return anchorPositionNote(result);
  }
  const note = magneticPositionNote(result);
  // ÇIPA DÜŞÜMÜ: manyetik iz kullanıldığında sebep KAYBOLMAZ. `anchorFallback`
  // yalnız `missingSignals`ta kalırsa oynatma künyesi "manyetik konum" der ve
  // operatör çıpaların neden kullanılmadığını göremez.
  const reason = String(result?.anchorFallback?.reason || "").trim();
  return reason ? `${note} · çıpa konumu yok — ${reason}` : note;
}

/**
 * Oynatma dilimi için iz kesme — satır damgasıyla, tahmin yok.
 *
 * `positionFinder`ın ürettiği tam izden oynatılan satıra kadarki noktaları
 * döndürür; belirsizlik o dilimde yeniden hesaplanır. Oynatma kodunun mevcut
 * `recordingMagneticAt` davranışıyla aynı sözleşme alanlarını taşır.
 *
 * Çıpa çözümü adım izi taşımaz: sabit mutlak konum olduğu gibi döner.
 *
 * @param {object|null} track — `findPositionFromRows` çıktısı
 * @param {number} playedRow — oynatılan son ham satır indeksi
 */
export function positionTrackAt(track, playedRow) {
  if (!track || track.ok !== true) return track || null;
  if (track.mode === POSITION_MODE.ANCHOR_TRILATERATION) return track;
  if (!Array.isArray(track.points)) return track;
  const upto = Math.max(0, Math.floor(Number(playedRow) || 0));
  // Başlangıç noktasının `row` damgası yoktur (0. adım); dilim onu her zaman
  // taşır, yoksa ilk adımda iz "başlangıçsız" görünürdü.
  const points = track.points.filter((point) => (
    Number(point?.step) === 0 || Number(point?.row) <= upto
  ));
  if (points.length < 2) {
    return {
      ...track,
      ok: false,
      points,
      steps: 0,
      moving: false,
      position: null,
      distanceM: 0,
      pathM: 0,
      uncertaintyM: 0,
      uncertainty: null,
      driftPct: null,
      calibrationStatus: POSITION_STATUS.INSUFFICIENT,
      confidence: {
        score: 0,
        label: POSITION_CONFIDENCE.NONE,
        reason: "adım izi bu karede yok",
      },
      reason: "adım izi bu karede yok",
    };
  }
  const last = points[points.length - 1];
  const stepLengthM = Number(track.stepLengthM) || 0;
  const steps = Number(last.step) || 0;
  const ok = steps >= 2;
  const pathM = Number((stepLengthM * (Number(last.step) || 0)).toFixed(3));
  const uncertainty = positionUncertainty({
    steps: Number(last.step) || 0,
    stepLengthM,
    pathM,
    stepLengthErrorRatio: track.calibration?.stepLengthErrorRatio,
    headingErrorDeg: track.calibration?.headingErrorDeg,
    headingRandomDeg: track.calibration?.calibrated
      ? POS_HEADING_RANDOM_CALIBRATED_DEG
      : undefined,
  });
  return {
    ...track,
    points,
    steps,
    x: Number(last.x) || 0,
    y: Number(last.y) || 0,
    position: ok ? { x: Number(last.x) || 0, y: Number(last.y) || 0 } : null,
    pathM,
    distanceM: pathM,
    uncertaintyM: uncertainty.totalM,
    uncertainty,
    driftPct: pathM > 0 ? Number(((uncertainty.totalM / pathM) * 100).toFixed(1)) : null,
    headingDeg: Number.isFinite(Number(last.headingDeg)) ? Number(last.headingDeg) : track.headingDeg,
    moving: ok,
    ok,
    reason: ok ? track.reason : "adım izi bu karede yok",
    signals: {
      ...track.signals,
      stepPulse: steps > 0,
      heading: finite(last.headingDeg),
      distanceM: pathM,
    },
    confidence: confidenceFor({
      ...track,
      ok,
      pathM,
      uncertaintyM: uncertainty.totalM,
      driftPct: pathM > 0 ? Number(((uncertainty.totalM / pathM) * 100).toFixed(1)) : 0,
    }),
  };
}