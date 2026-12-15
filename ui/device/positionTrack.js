/**
 * positionTrack.js — KALİBRASYONLU CİHAZ KONUMU (saf + enjekte edilebilir okuma).
 *
 * Neden ayrı: `positionLocator` ÖLÇÜLMÜŞ kalibrasyondan konum üretir, ama
 * çalışma zamanı o kalibrasyonu hiç okumuyordu (`shared/positionCalibration.json`
 * bir ölçüm kaydı olarak duruyordu). Bu modül üç işi TEK yerde toplar:
 *
 *   1. kalibrasyonu OKU (dosya/metin → sözleşme),
 *   2. satırları kapılı konum izine ÇEVİR (`positionLocator.locatePositions`),
 *   3. sonucu SEBEBİYLE söyle (kalibrasyon yok · kapı reddetti · satır yok · ölçüldü).
 *
 * Kurallar:
 *  - Kalibrasyon yok/bozuksa ya da kapı `measured` demiyorsa **0 nokta** döner;
 *    koordinat uydurulmaz, "0,0 noktası" üretilmez.
 *  - Okuma hatası (dosya yok, ağ yok, bozuk JSON) ÇÖKME değildir: sebep yazılır.
 *  - Noktalar metredir (kalibrasyon `unitsPerMetre` ile böler) ama çıpa yoksa
 *    GÖRELİdir; `relative` alanı bunu taşır ve metin söyler.
 *  - Kapı kararı burada YENİDEN yazılmaz: tek kaynak `positionLocator` →
 *    `positionSource.positionPairEvidence`.
 *
 * @module positionTrack
 */

import { locatePositions, readPositionCalibration } from "./positionLocator.js";

/** Ayrıntıyı "kalibrasyon yok — …" biçimine sokar (başlık tekrarlanmaz). */
function noCalibrationText(reason) {
  const detail = String(reason || "")
    .replace(/^konum\s+kalibrasyonu\s+yok\s*[—-]?\s*/i, "")
    .replace(/^konum\s+kalibrasyonunda\s+/i, "konum ")
    .trim();
  return detail
    ? `kalibrasyon yok — ${detail}`
    : `kalibrasyon yok — ${POSITION_CALIBRATION_FILE} yok`;
}

/** Kalibrasyonun okunduğu yol (tek kaynak; metinler bu yolu yazar). */
export const POSITION_CALIBRATION_FILE = "shared/positionCalibration.json";

/** İz sonucunun sözlüğü (panel/rapor bu kimlikleri okur). */
export const POSITION_TRACK_CODE = Object.freeze({
  MEASURED: "measured",
  NO_CALIBRATION: "no-calibration",
  REJECTED: "rejected",
  NO_ROWS: "no-rows",
});

/**
 * Kimlik koşumunun ÖLÇÜMÜNÜ kalibrasyon sözleşmesine çevirir.
 *
 * `positionCalibration.calibratePosition` çıktısı `{ok, x:{column,
 * unitsPerMetre, sign}, y:{…}}` biçimindedir; dosya sözleşmesi ise
 * `{version, roles:{x_pos,y_pos}, unitsPerMetre:{x,y}, sign:{x,y}}`tir
 * (`scripts/positionCalibration.mjs → applyCalibration`). İki biçim arasındaki
 * dönüşüm TEK yerde durur; ikinci bir eşleme yazma.
 *
 * @param {object|null} measured
 * @returns {object|null} sözleşme biçimi ya da `null` (ölçüm geçmedi)
 */
export function calibrationFromMeasurement(measured) {
  if (!measured?.ok) return null;
  const xColumn = String(measured.x?.column ?? "").trim();
  const yColumn = String(measured.y?.column ?? "").trim();
  const ux = Number(measured.x?.unitsPerMetre);
  const uy = Number(measured.y?.unitsPerMetre);
  const sx = Number(measured.x?.sign);
  const sy = Number(measured.y?.sign);
  if (!xColumn || !yColumn || xColumn === yColumn) return null;
  if (!(ux > 0) || !(uy > 0)) return null;
  if (!sx || !sy) return null;
  return {
    version: 1,
    distanceM: Number(measured.distanceM) > 0 ? Number(measured.distanceM) : null,
    roles: { x_pos: xColumn, y_pos: yColumn },
    unitsPerMetre: { x: ux, y: uy },
    sign: { x: Math.sign(sx), y: Math.sign(sy) },
  };
}

/**
 * Kalibrasyonu OKU — dosya, verilen okuyucu ya da bellek.
 *
 * `readText` verilirse o kullanılır (test/ikinci akış); yoksa `fetch` ile yol
 * okunur. Hiçbiri yoksa ya da okuma başarısızsa sonuç "kalibrasyon yok"tur —
 * istisna fırlatılmaz.
 *
 * @param {{readText?:Function|null, url?:string, fetchImpl?:Function|null}} [options]
 * @returns {Promise<{ok:boolean, code:string, reason:string,
 *   calibration:object|null, source:string}>}
 */
export async function loadPositionCalibration({
  readText = null,
  url = POSITION_CALIBRATION_FILE,
  fetchImpl = null,
} = {}) {
  const path = String(url || POSITION_CALIBRATION_FILE);
  let raw = null;
  let source = "none";
  try {
    if (typeof readText === "function") {
      raw = await readText();
      source = "reader";
    } else {
      const fetcher = fetchImpl || (typeof fetch === "function" ? fetch : null);
      if (fetcher) {
        const response = await fetcher(path);
        // 404/belge yok: "kalibrasyon yok" — hata değil.
        if (response?.ok && typeof response.json === "function") {
          raw = await response.json();
          source = "file";
        }
      }
    }
  } catch (_) {
    raw = null;
  }
  // Metin okuyucusu (dosya içeriği) da kabul edilir: JSON çözümlemesi burada,
  // bozuk metin "kalibrasyon yok" olur (istisna dışarı sızmaz).
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch (_) {
      raw = null;
    }
  }
  if (raw === null || raw === undefined || raw === "") {
    return {
      ok: false,
      code: POSITION_TRACK_CODE.NO_CALIBRATION,
      reason: `kalibrasyon yok — ${path} okunamadı`,
      calibration: null,
      source: "none",
    };
  }
  const config = readPositionCalibration(raw);
  if (!config.ok) {
    return {
      ok: false,
      code: POSITION_TRACK_CODE.NO_CALIBRATION,
      reason: config.reason || "kalibrasyon yok — dosya geçersiz",
      calibration: null,
      source,
    };
  }
  return {
    ok: true,
    code: POSITION_TRACK_CODE.MEASURED,
    reason: config.reason,
    calibration: raw,
    source,
  };
}

/**
 * Satırlardan KAPILI konum izi.
 *
 * @param {{rows?:Array<Array>, names?:string[], calibration?:object|null,
 *   origin?:{x:number,y:number}|null}} [input]
 * @returns {{ok:boolean, code:string, points:Array<{x:number,y:number}>,
 *   reason:string, relative:boolean, evidence:object|null}}
 */
export function devicePositionTrack({
  rows = [],
  names = [],
  calibration = null,
  origin = null,
} = {}) {
  const list = Array.isArray(rows) ? rows.filter((row) => Array.isArray(row)) : [];
  const config = readPositionCalibration(calibration);
  if (!config.ok) {
    return {
      ok: false,
      code: POSITION_TRACK_CODE.NO_CALIBRATION,
      points: [],
      // Sebep "kalibrasyon yok" ile başlar: panel/rapor aynı sözcüğü okur.
      // `readPositionCalibration`ın "konum kalibrasyonu yok — …" başlığı
      // tekrarlanmasın diye yalnız AYRINTI taşınır.
      reason: noCalibrationText(config.reason),
      relative: true,
      evidence: null,
    };
  }
  if (list.length === 0) {
    return {
      ok: false,
      code: POSITION_TRACK_CODE.NO_ROWS,
      points: [],
      reason: "kayıt satırı yok — konum üretilmedi",
      relative: true,
      evidence: null,
    };
  }
  const placed = locatePositions({ rows: list, names, calibration, origin });
  if (!placed.ok) {
    return {
      ok: false,
      // Kapı bir KARAR verdiyse (evidence dolu) "reddetti"; hiç bakamadıysa
      // (sütun yok/satır az) bu da ölçüm yokluğudur.
      code: placed.evidence ? POSITION_TRACK_CODE.REJECTED : POSITION_TRACK_CODE.NO_ROWS,
      points: [],
      reason: placed.reason || "konum üretilmedi",
      relative: true,
      evidence: placed.evidence || null,
    };
  }
  return {
    ok: true,
    code: POSITION_TRACK_CODE.MEASURED,
    points: placed.points,
    reason: placed.reason,
    relative: placed.relative !== false,
    evidence: placed.evidence,
  };
}

/** İzin son noktası (yoksa `null`) — "cihaz nerede" referansı. */
export function lastTrackPoint(track) {
  const points = Array.isArray(track?.points) ? track.points : [];
  const last = points[points.length - 1] || null;
  if (!last) return null;
  const x = Number(last.x);
  const y = Number(last.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/**
 * Ölçüm yokluğunun SEBEBİ — tek cümle (panel/rapor aynı sözcüğü okur).
 *
 * @param {object|null} track
 * @returns {string}
 */
export function devicePositionReason(track) {
  if (!track || typeof track !== "object") {
    return `kalibrasyon yok (${POSITION_CALIBRATION_FILE} okunmadı)`;
  }
  if (track.ok === true) return "";
  if (track.code === POSITION_TRACK_CODE.REJECTED) {
    return `kapı reddetti: ${track.reason || "konum çifti ölçüm sayılmadı"}`;
  }
  if (track.code === POSITION_TRACK_CODE.NO_ROWS) {
    return track.reason || "satır yok";
  }
  return track.reason || `kalibrasyon yok (${POSITION_CALIBRATION_FILE} okunmadı)`;
}

/**
 * Tek satır konum durumu: "cihaz konumu: ölçüldü — 31 nokta (göreli)" ya da
 * "cihaz konumu: ölçüm yok — kalibrasyon yok (…)".
 *
 * @param {object|null} track
 * @returns {string}
 */
export function devicePositionNote(track) {
  if (track?.ok === true) {
    const count = Array.isArray(track.points) ? track.points.length : 0;
    return `cihaz konumu: ölçüldü — ${count} nokta${track.relative ? " (çıpa yok, göreli)" : ""}`;
  }
  return `cihaz konumu: ölçüm yok — ${devicePositionReason(track)}`;
}
