/**
 * localizer.js — BAĞIMSIZ YERELLEŞTİRME BİRİMİ (saf, arayüzsüz).
 *
 * Girdi: ham 12 kanallı satırlar (ivme #1–#3, manyetometre #7–#9), isteğe bağlı
 * çıpa/menzil ölçümleri ve alan çerçevesi. Çıktı: 2B konum izi, belirsizlik,
 * kaynak etiketi ve `unknown` muhasebesi.
 *
 * Hesap ÇEKİRDEĞİ `positionFinder`tır; bu modül ikinci bir konum formülü
 * yazmaz. Yaptığı tek şey sözleşmeyi tamamlamak:
 *   - kaç örnek işlendi / kaç kestirim üretildi,
 *   - ilk/son kestirim ve kapsanan yol,
 *   - alan çerçevesine yerleştirme (merkez + içinde mi),
 *   - konum üretilemeyen örnekler ve gerekçeli `unknown`.
 *
 * Çıpa yolu başarısız olursa `positionFinder` manyetik ize düşer; bu modül
 * düşümü gizlemez, `source` ve `unknownReason` ile taşır.
 */

import {
  POS_HEADING_RANDOM_CALIBRATED_DEG,
  positionUncertainty,
} from "../device/magneticPosition.js";
import { createPositionFinder, findPositionFromRows } from "./positionFinder.js";

export const LOCALIZER_VERSION = 1;

export const LOCALIZER_SOURCE = Object.freeze({
  ANCHOR: "anchor-trilateration",
  MAGNETIC: "magnetic-dead-reckoning",
  UNKNOWN: "unknown",
});

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const pointX = (point) => Number(point?.x);
const pointY = (point) => Number(point?.y);

function clonePoint(point, step) {
  const x = pointX(point);
  const y = pointY(point);
  if (!finite(x) || !finite(y)) return null;
  return { x, y, step: Number(point?.step ?? step) || 0, row: point?.row ?? null };
}

/** İz noktalarının gerçek Öklid yolu (adım sayısı × varsayım değil). */
export function pathLengthM(points = []) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = Number(points[i].x) - Number(points[i - 1].x);
    const dy = Number(points[i].y) - Number(points[i - 1].y);
    if (Number.isFinite(dx) && Number.isFinite(dy)) total += Math.hypot(dx, dy);
  }
  return Number(total.toFixed(3));
}

/**
 * İzi alan çerçevesine yerleştir: yalnız ÖTELEME, ölçek YOK.
 *
 * İz kendi başlangıcına göredir; haritada çerçeve merkezine oturur. İzin
 * sınır kutusu çerçeveden büyükse öteleme tek başına yetmez ve `insideFrame`
 * false kalır — nokta kırpılmaz, ölçü değiştirilmez.
 */
export function placeTrackInFrame(points = [], frame = null) {
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  const validFrame = widthM > 0 && lengthM > 0;
  const list = (Array.isArray(points) ? points : [])
    .map((point, i) => clonePoint(point, i))
    .filter(Boolean);
  if (!validFrame || list.length === 0) {
    return {
      frame: validFrame ? { widthM, lengthM, center: { x: widthM / 2, y: lengthM / 2 } } : null,
      points: list,
      offsetM: { x: 0, y: 0 },
      insideFrame: null,
      reason: validFrame ? "iz noktası yok" : "alan çerçevesi yok",
    };
  }
  const xs = list.map(pointX);
  const ys = list.map(pointY);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  // İzin sınır kutusu merkezi çerçeve merkezine gelir; ölçek uygulanmaz.
  const offsetX = widthM / 2 - (minX + maxX) / 2;
  const offsetY = lengthM / 2 - (minY + maxY) / 2;
  const placed = list.map((point) => ({
    ...point,
    x: Number((point.x + offsetX).toFixed(6)),
    y: Number((point.y + offsetY).toFixed(6)),
  }));
  const eps = 1e-6;
  const insideFrame = placed.every((point) => (
    point.x >= -eps && point.x <= widthM + eps
    && point.y >= -eps && point.y <= lengthM + eps
  ));
  return {
    frame: { widthM, lengthM, center: { x: widthM / 2, y: lengthM / 2 } },
    points: placed,
    offsetM: { x: Number(offsetX.toFixed(6)), y: Number(offsetY.toFixed(6)) },
    insideFrame,
    reason: insideFrame ? "" : "iz çerçeveden büyük — öteleme yetmedi",
  };
}

/**
 * Ham satırlardan yerelleştirme raporu üret.
 *
 * @param {{rows?:Array<number[]>, names?:string[], frame?:{widthM:number,lengthM:number}|null,
 *   anchors?:Array, measurements?:Array, **options}} [input]
 * @returns {object} `positionFinder` alanları + `localization` raporu
 */
export function localizeRows(input = {}) {
  const rows = Array.isArray(input.rows) ? input.rows : [];
  return attachLocalization(findPositionFromRows(input), {
    samples: rows.length,
    frame: input.frame ?? null,
  });
}

/**
 * Tek rapor üretimi: toplu (`localizeRows`) ve artımlı (`createLocalizer`)
 * yollar AYNI bu fonksiyondan geçer. İkinci bir rapor kuralı yazma.
 */
function attachLocalization(track, { samples = 0, frame = null } = {}) {
  const isAnchor = track?.ok === true
    && track.mode === LOCALIZER_SOURCE.ANCHOR
    && finite(Number(track.position?.x))
    && finite(Number(track.position?.y));
  // Çıpa çözümü adım izi taşımaz: tek mutlak konumdur. Bunu "unknown" saymak
  // yanlış olur; kestirim sayısı 1'dir, kaynağı çıpadır.
  const anchorPoint = isAnchor
    ? { x: Number(track.position.x), y: Number(track.position.y), step: 1, row: null }
    : null;
  const rawPoints = isAnchor
    ? [anchorPoint]
    : (track?.ok === true && Array.isArray(track.points) ? track.points : []);
  const estimates = isAnchor
    ? [anchorPoint]
    : rawPoints.filter((point) => Number(point?.step) > 0);
  const first = estimates[0] || null;
  const last = estimates.length > 0 ? estimates[estimates.length - 1] : null;
  const valid = track?.ok === true && last !== null;
  const source = valid
    ? (isAnchor ? LOCALIZER_SOURCE.ANCHOR : LOCALIZER_SOURCE.MAGNETIC)
    : LOCALIZER_SOURCE.UNKNOWN;
  const placed = placeTrackInFrame(rawPoints, frame);
  const unknownSamples = valid ? Math.max(0, samples - estimates.length) : samples;
  const unknownReason = valid
    ? (isAnchor
      ? (samples > 0 ? "çıpa çözümü tek konum — satır başına iz yok" : "")
      : (unknownSamples > 0 ? "adım algılanmadı — satır konum güncellemedi" : ""))
    : (track?.reason || "konum üretilemedi");
  const coveredDistanceM = isAnchor ? 0 : pathLengthM(rawPoints);
  const uncertaintyM = valid ? Number(track.uncertaintyM) || 0 : 0;
  // ORTALAMA belirsizlik: her kestirimdeki birikimli modelin ortalaması.
  const stepLengthM = Number(track?.stepLengthM) || 0;
  const meanUncertaintyM = valid && !isAnchor && estimates.length > 0
    ? Number((estimates.reduce((sum, point) => {
      const pathM = stepLengthM * Math.max(0, Number(point.step) || 0);
      const model = positionUncertainty({
        steps: Number(point.step) || 0,
        stepLengthM,
        pathM,
        stepLengthErrorRatio: track?.calibration?.stepLengthErrorRatio,
        headingErrorDeg: track?.calibration?.headingErrorDeg,
        headingRandomDeg: track?.calibration?.calibrated
          ? POS_HEADING_RANDOM_CALIBRATED_DEG
          : undefined,
      });
      return sum + Number(model.totalM);
    }, 0) / estimates.length).toFixed(3))
    : uncertaintyM;

  return {
    ...track,
    localization: {
      version: LOCALIZER_VERSION,
      source,
      samples,
      estimates: estimates.length,
      steps: Number(track?.steps) || 0,
      unknownSamples,
      unknownReason,
      first: first ? clonePoint(first, 0) : null,
      last: last ? clonePoint(last, 0) : null,
      coveredDistanceM,
      uncertaintyM,
      meanUncertaintyM,
      confidence: track?.confidence || null,
      // Alan çerçevesiyle aynı merkez; `points` ÖLÇEK DEĞİŞTİRİLMEDEN ötelenir.
      frame: placed.frame,
      frameOffsetM: placed.offsetM,
      insideFrame: placed.insideFrame,
      framePoints: placed.points,
      frameReason: placed.reason,
      reason: valid ? "" : unknownReason,
    },
  };
}

/**
 * CANLI artımlı yerelleştirici.
 *
 * Her satır mevcut çekirdeğe (`positionFinder` → `magneticPosition`) gider;
 * `snapshot` raporu `attachLocalization`tan alır. Böylece kayıt yolu ile canlı
 * yol aynı sözleşmeyi/aynı sayıları üretir; paralel çözücü yoktur.
 *
 * @param {object} [options] — `createPositionFinder` seçenekleri
 */
export function createLocalizer(options = {}) {
  const finder = createPositionFinder(options);
  let samples = 0;
  return {
    pushRow(row) {
      samples += 1;
      finder.pushRow(row);
    },
    snapshot(frame = null) {
      return attachLocalization(finder.snapshot(), { samples, frame });
    },
    reset() {
      samples = 0;
      finder.reset();
    },
  };
}
