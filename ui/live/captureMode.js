/**
 * captureMode.js — ÇEKİM KİPİ: sabit · hareketli · hedef (saf, DOM'suz).
 *
 * Neden ayrı: analiz alanı üç ayrı niyetle kurulur ve kural TEK yerde durmalı.
 *  1. SABİT çekim (VARSAYILAN): cihaz aynı yerdedir, sensör el ile taranır;
 *     cihazın konumu ölçülmedi olarak yazılır. Analiz yalnız OPERATÖRÜN
 *     girdiği tarama alanında koşar. Alan veriden büyümez — girilen en/boy
 *     geçerlidir.
 *  2. HAREKETLİ çekim: sensörün adım izi ulaştığı en uzak noktaya kadar
 *     alanı büyür (`positionFrame.positionTrackFrame`).
 *  3. HEDEF çekimi: hedef kilidi açıkken kullanılır; alan sensör izini ve
 *     KİLİTLİ HEDEFİ birlikte kapsar — yani hedefe kadar büyür.
 *
 * Dürüstlük kapıları:
 *  - Sayı uydurulmaz: alan ölçülmemişse/girilmemişse `normaliseFrame(null)`
 *    görünüm yedeği döner ve metin bunu söyler ("varsayılan alan").
 *  - Kilit yoksa hedef çekimi sessizce "hedef" iddia etmez: alan izden kurulur
 *    ve metin "hedef kilidi yok" der.
 *  - İkinci bir alan/çerçeve kuralı YAZILMAZ: beyan, iz ve yedek kararı
 *    `positionFrame` + `frameScale`ten okunur.
 */

import { dataPointBounds } from "../hybrid/dataGrid.js";
import { liveFrameFromBounds, normaliseFrame } from "../hybrid/frameScale.js";
import { AREA_SOURCE, declaredAreaFrame, positionTrackFrame } from "./positionFrame.js";

/** Çekim kipleri — kimlikler tek yerde. */
export const SHOT_MODES = Object.freeze({
  FIXED: "fixed",
  MOVING: "moving",
  TARGET: "target",
});

/** Kayıt yok/bozuksa kullanılan kip: SABİT (cihaz sabit, sensör taranıyor). */
export const SHOT_MODE_DEFAULT = SHOT_MODES.FIXED;

/**
 * SABİT kipte cihazın yeri ölçülmedi — TEK metin kaynağı (panel kendi cümlesini
 * yazmaz). Sensör hareketi cihazın konumu diye okunmaz.
 */
export const FIXED_DEVICE_NOTE = "cihaz: sabit — konumu ölçülmedi";

/** SABİT kipte harita noktaları tarama sırası ızgarasındandır (metre iddiası yok). */
export const FIXED_SCAN_GRID_NOTE = "konum ölçülmedi, sıra ızgarası";

/** Kip SABİT mi? (`shotMode` normalize eder; tanınmayan değer varsayılana düşer.) */
export function isFixedCapture(value) {
  return shotMode(value) === SHOT_MODES.FIXED;
}

/** Düğme sırası/etiketleri — panel kendi sözlüğünü yazmaz. */
export const SHOT_MODE_LIST = Object.freeze([
  { id: SHOT_MODES.FIXED, label: "Sabit çekim" },
  { id: SHOT_MODES.MOVING, label: "Hareketli çekim" },
  { id: SHOT_MODES.TARGET, label: "Hedef çekimi" },
]);

/** Bilinen kip → kendisi; tanınmayan/boş → varsayılan (uydurma kip yok). */
export function shotMode(value) {
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  return SHOT_MODE_LIST.some((mode) => mode.id === key) ? key : SHOT_MODE_DEFAULT;
}

/** Kipin okunur adı (tanınmayan değer varsayılanın adını taşır). */
export function shotModeLabel(value) {
  const key = shotMode(value);
  return SHOT_MODE_LIST.find((mode) => mode.id === key).label;
}

/** Operatörün girdiği tarama alanı: iki pozitif sonlu sayı, yoksa `null`. */
export function shotAreaFrame(value) {
  return declaredAreaFrame(value);
}

/** Hedefin alan düzlemi (x · y metre) — yok/bozuk konum `null`. */
function targetPoint(target) {
  const x = Number(target?.x);
  const y = Number(target?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/** İz noktaları (x/y sonlu) — bounds için. */
function trackPoints(track) {
  const points = Array.isArray(track?.points) ? track.points : [];
  return points.filter((point) => Number.isFinite(Number(point?.x)) && Number.isFinite(Number(point?.y)));
}

/**
 * Çekim kipine göre YETKİLİ alan — tek karar.
 *
 * @param {{mode?:string, declared?:object|null, track?:object|null,
 *   target?:{x:number,y:number}|null}} [input]
 * @returns {{mode:string, frame:{widthM:number,lengthM:number,square?:boolean},
 *   source:"declared"|"position"|"fallback",
 *   basis:"declared"|"missing-area"|"track"|"missing-track"|"target"|"target-missing",
 *   targetUsed:boolean}}
 */
export function resolveShotArea({
  mode = SHOT_MODE_DEFAULT,
  declared = null,
  track = null,
  target = null,
} = {}) {
  const wanted = shotMode(mode);
  const declaredFrame = declaredAreaFrame(declared);
  const trackFrame = positionTrackFrame(track);

  if (wanted === SHOT_MODES.FIXED) {
    if (declaredFrame) {
      return {
        mode: wanted,
        frame: declaredFrame,
        source: AREA_SOURCE.DECLARED,
        basis: "declared",
        targetUsed: false,
      };
    }
    return {
      mode: wanted,
      frame: normaliseFrame(null),
      source: AREA_SOURCE.FALLBACK,
      basis: "missing-area",
      targetUsed: false,
    };
  }

  if (wanted === SHOT_MODES.TARGET) {
    const point = targetPoint(target);
    if (point) {
      const fit = liveFrameFromBounds(dataPointBounds([...trackPoints(track), point])).frame;
      if (fit) {
        return {
          mode: wanted,
          frame: fit,
          source: AREA_SOURCE.POSITION,
          basis: "target",
          targetUsed: true,
        };
      }
    }
    // KİLİT YOK: "hedef" iddiası kurulmaz — alan izden kurulur ve metin
    // durumu söyler (sessizce başka kip gibi davranmaz, ama sayı uydurmaz).
    if (trackFrame) {
      return {
        mode: wanted,
        frame: trackFrame,
        source: AREA_SOURCE.POSITION,
        basis: "target-missing",
        targetUsed: false,
      };
    }
    return {
      mode: wanted,
      frame: normaliseFrame(null),
      source: AREA_SOURCE.FALLBACK,
      basis: "target-missing",
      targetUsed: false,
    };
  }

  if (trackFrame) {
    return {
      mode: wanted,
      frame: trackFrame,
      source: AREA_SOURCE.POSITION,
      basis: "track",
      targetUsed: false,
    };
  }
  return {
    mode: wanted,
    frame: normaliseFrame(null),
    source: AREA_SOURCE.FALLBACK,
    basis: "missing-track",
    targetUsed: false,
  };
}

/** Okunur ölçü: bir ondalık, virgüllü (uygulamanın yazı dili). */
function fmtM(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "?";
  return String(Math.round(n * 10) / 10).replace(".", ",");
}

/**
 * Kip + alanın DURUM CÜMLESİ (saf). Kaynak her zaman yazılır: girilen alan ·
 * ölçülen iz · varsayılan — operatör hangi sayıya baktığını bilir.
 *
 * @param {{mode:string, frame:object|null, source:string, basis:string}} area
 *   `resolveShotArea` çıktısı (aynı nesne verilebilir)
 * @returns {string}
 */
export function shotModeNoteText(area) {
  const mode = shotMode(area?.mode);
  const frame = area?.frame || null;
  const size = frame ? `${fmtM(frame.widthM)} × ${fmtM(frame.lengthM)} m` : "ölçü yok";
  const basis = area?.basis || "";
  if (mode === SHOT_MODES.FIXED) {
    return basis === "declared"
      ? `Sabit çekim · ${FIXED_DEVICE_NOTE} · tarama alanı ${size} (girilen alan) — analiz bu alanda`
      : `Sabit çekim · ${FIXED_DEVICE_NOTE} · tarama alanı girilmedi — ${size} varsayılan alan çiziliyor`;
  }
  if (mode === SHOT_MODES.TARGET) {
    if (basis === "target") {
      return `Hedef çekimi · alan kilitli hedefe kadar ${size} (sensör izi + hedef)`;
    }
    if (area?.source === AREA_SOURCE.POSITION) {
      return `Hedef çekimi · hedef kilidi yok — alan hareketli gibi ${size} (sensör izi)`;
    }
    return `Hedef çekimi · hedef kilidi yok, sensör izi de yok — ${size} varsayılan alan çiziliyor`;
  }
  if (area?.source === AREA_SOURCE.POSITION) {
    return `Hareketli çekim · alan ulaşılan en uzak noktaya kadar ${size} (sensör izi)`;
  }
  return `Hareketli çekim · sensör izi yok — ${size} varsayılan alan çiziliyor`;
}
