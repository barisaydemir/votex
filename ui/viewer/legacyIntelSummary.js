/**
 * legacyIntelSummary.js — VotexArtemis LEGACY3DMAG sağ panel (INTEL) raporunun
 * VERİ üreticisi: objeler · oranlar · yapılar.
 *
 * Neden ayrı modül: sağ paneldeki satır biçimi ve oranlar TEK kaynaktan gelmeli
 * (HİBRİT'teki `objectSummary.js` deseni). Panel yalnız buradan gelen satırları
 * basar; ölçü/oran mantığını panele ya da ikinci bir modüle kopyalamayın.
 *
 * UYDURMA YASAK: her sayı ölçülen alandan türer. Ölçülemeyen alan `null` döner
 * ve arayüz "belirsiz" der (ör. derinlik ölçülmediyse band'a yazılmaz); tespit
 * yoksa oran satırları 0 ve `available: false` olur.
 *
 * Saf ve testlidir; DOM'a dokunmaz. Görünüm tarafı `ui/ui/legacyIntelPanel.js`.
 */
import { statusLabel } from "./legacyDikModel.js";
import { rankLegacyTargetsForReview } from "./legacyMergedTargetModel.js";
import { dimensionsOf, formatVolumeM3 } from "./volume.js";

/**
 * Derinlik dağılımı bantları (metre, tespitin ÜST derinliğine göre).
 * Tek kaynak: panel/oran etiketleri buradan okur.
 */
export const LEGACY_INTEL_DEPTH_BANDS_M = Object.freeze([
  Object.freeze([0, 1]),
  Object.freeze([1, 3]),
  Object.freeze([3, 5]),
  Object.freeze([5, Number.POSITIVE_INFINITY]),
]);

const KIND_LABELS = Object.freeze({ metal: "Metal", anomaly: "Anomali" });
const STATUS_LABELS = Object.freeze({ strong: "Güçlü", attention: "Dikkat", normal: "Normal" });
const SHAPE_LABELS = Object.freeze({
  circle: "daire",
  ellipse: "elips",
  square: "kare",
  rectangle: "dikdörtgen",
  capsule: "kapsül",
  polygon: "çokgen",
  irregular: "düzensiz",
});
const SOURCE_LABELS = Object.freeze({
  "grid-contour": "ölçüm konturu",
  inferred: "tahmini şekil",
});

const finite = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Derinlik ÖLÇÜLDÜ mü?
 *
 * Saha modeli eksik/geçersiz derinliği 0'a indirger (`legacyDikModel.depthRange`),
 * bu yüzden ayrı bir "ölçülmedi" işareti yoktur: gerçek tespitte derinlik
 * aralığının POZİTİF kalınlığı olur (ya da üst derinlik > 0). 0–0 çifti
 * "ölçülmedi" demektir; "derinlik 0 m" diye raporlamak uydurma olurdu.
 */
export function depthMeasuredOf(detection) {
  const top = finite(detection?.depthTopM);
  const bottom = finite(detection?.depthBottomM);
  if (top == null || bottom == null) return false;
  return top > 0 || bottom > top;
}

/** Şekil türünün okunur adı (bilinmeyen tür "düzensiz"). */
export function shapeNameOf(shapeType) {
  return SHAPE_LABELS[String(shapeType ?? "").toLowerCase()] || SHAPE_LABELS.irregular;
}

/** Ölçüm mü tahmin mi — şekil kaynağının okunur adı. */
export function detectionSourceLabel(source) {
  const key = String(source ?? "").toLowerCase();
  return SOURCE_LABELS[key] || SOURCE_LABELS.inferred;
}

export function kindLabelOf(kind) {
  return KIND_LABELS[String(kind ?? "").toLowerCase()] || KIND_LABELS.anomaly;
}

/** Derinlik bandı indeksi; derinlik ölçülmediyse `null` (uydurma bant yok). */
export function depthBandIndex(depthM) {
  const value = finite(depthM);
  if (value == null) return null;
  const depth = Math.max(0, value);
  const index = LEGACY_INTEL_DEPTH_BANDS_M.findIndex(
    ([low, high]) => depth >= low && depth < high,
  );
  return index < 0 ? LEGACY_INTEL_DEPTH_BANDS_M.length - 1 : index;
}

/** Bant etiketi: "0–1 m" · "5 m+" */
export function depthBandLabel(index) {
  const band = LEGACY_INTEL_DEPTH_BANDS_M[index];
  if (!band) return null;
  const [low, high] = band;
  return Number.isFinite(high) ? `${low}–${high} m` : `${low} m+`;
}

/** Yüzde: payda yoksa 0 (uydurma yüzde üretilmez). */
export function sharePct(count, total) {
  const c = Math.max(0, Number(count) || 0);
  const t = Math.max(0, Number(total) || 0);
  if (!t) return 0;
  return Math.round((c / t) * 100);
}

/**
 * Kova listesi → oran satırları (sayı + yüzde). `buckets` sırası korunur.
 * @returns {{id:string,label:string,count:number,pct:number}[]}
 */
export function ratioRows(buckets = [], total = 0) {
  return buckets.map((bucket) => ({
    id: String(bucket.id),
    label: String(bucket.label),
    count: Math.max(0, Number(bucket.count) || 0),
    pct: sharePct(bucket.count, total),
  }));
}

function countBy(list, keyOf) {
  const counts = new Map();
  for (const item of list) {
    const key = String(keyOf(item) ?? "");
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

/**
 * Obje satırları: her tespit tek satır (tip · şekil/kaynak · adım · hat ·
 * derinlik · güven · σ · ölçü · hacim). Sıra panel listesiyle aynıdır.
 */
export function buildLegacyIntelObjects(fieldModel) {
  const detections = Array.isArray(fieldModel?.detections) ? fieldModel.detections : [];
  return detections.map((detection, index) => {
    const dimensions = detection?.dimensions || dimensionsOf(detection?.raw || {}, {});
    const depthMeasured = depthMeasuredOf(detection);
    const depthTopM = depthMeasured ? finite(detection?.depthTopM) : null;
    const depthBottomM = depthMeasured ? finite(detection?.depthBottomM) : null;
    const sigma = finite(detection?.strength);
    const confidence = finite(detection?.confidence) ?? 0;
    const sizeMeasured = Number(dimensions.width) > 0 && Number(dimensions.length) > 0;
    return {
      key: String(detection?.detectionId ?? `legacy-dik-shape-${index + 1}`),
      num: index + 1,
      kind: String(detection?.raw?.kind || detection?.kind || "anomaly").toLowerCase() === "metal" ? "metal" : "anomaly",
      kindLabel: kindLabelOf(detection?.raw?.kind || detection?.kind),
      shapeLabel: shapeNameOf(detection?.geometry),
      sourceLabel: detectionSourceLabel(detection?.evidence?.source),
      stepIndex: finite(detection?.stepIndex),
      stationM: finite(detection?.stationM),
      depthTopM,
      depthBottomM,
      depthText: depthMeasured
        ? `${depthTopM.toFixed(2)}–${depthBottomM.toFixed(2)} m`
        : "derinlik belirsiz",
      confidencePct: Math.round(confidence * 100),
      sigma,
      sigmaText: sigma != null ? `${sigma.toFixed(1)}σ` : "σ belirsiz",
      sizeMeasured,
      sizeText: sizeMeasured
        ? `${Number(dimensions.width).toFixed(2)} × ${Number(dimensions.length).toFixed(2)} m`
        : "ölçü belirsiz",
      widthM: Number.isFinite(Number(dimensions.width)) ? Number(dimensions.width) : null,
      lengthM: Number.isFinite(Number(dimensions.length)) ? Number(dimensions.length) : null,
      volumeText: formatVolumeM3(detection?.volumeM3),
      status: String(detection?.status || "normal").toLowerCase(),
      statusLabel: statusLabel(detection?.status),
    };
  });
}

/**
 * Yapı (birleşik hedef) satırları — inceleme sırası `rankLegacyTargetsForReview`
 * ile AYNI (panel/dta/report ile tek sıra kuralı).
 */
export function buildLegacyIntelStructures(fieldModel) {
  const targets = Array.isArray(fieldModel?.mergedTargets) ? fieldModel.mergedTargets : [];
  return rankLegacyTargetsForReview(targets).map((target, index) => {
    const evidenceCount = Array.isArray(target?.detectionIds) ? target.detectionIds.length : 0;
    const depthTopM = finite(target?.depthTopM);
    const depthBottomM = finite(target?.depthBottomM);
    const consistency = String(target?.consistency?.level || "").toLowerCase();
    return {
      key: String(target?.targetId ?? `legacy-target-${index + 1}`),
      label: String(target?.targetId ?? `legacy-target-${index + 1}`).replace("legacy-target-", "Hedef "),
      rank: index + 1,
      typeLabel: String(target?.type || "hedef"),
      evidenceCount,
      evidenceIds: Array.isArray(target?.detectionIds) ? [...target.detectionIds] : [],
      stepsText: Array.isArray(target?.stepIndices) && target.stepIndices.length
        ? target.stepIndices.map((step) => `Adım ${step}`).join(", ")
        : "adım belirsiz",
      consistencyLabel: consistency === "tight" ? "tutarlı" : consistency === "medium" ? "orta" : consistency === "" ? "belirsiz" : "dağınık",
      depthText: depthTopM != null && depthBottomM != null
        ? `${depthTopM.toFixed(2)}–${depthBottomM.toFixed(2)} m`
        : "derinlik belirsiz",
      confidencePct: Math.round((finite(target?.confidence) ?? 0) * 100),
      connectorCount: Array.isArray(target?.connectors) ? target.connectors.length : 0,
    };
  });
}

/**
 * Oranlar: durum · tür · şekil kaynağı · derinlik bandı · adım doluluğu ve
 * matris kapsaması. Her satır ölçülen sayıdan türer.
 */
export function buildLegacyIntelRatios(fieldModel, normalized = null) {
  const detections = Array.isArray(fieldModel?.detections) ? fieldModel.detections : [];
  const steps = Array.isArray(fieldModel?.steps) ? fieldModel.steps : [];
  const total = detections.length;
  const statusCounts = countBy(detections, (item) => String(item?.status || "normal").toLowerCase());
  const kindCounts = countBy(detections, (item) => (String(item?.raw?.kind || item?.kind || "anomaly").toLowerCase() === "metal" ? "metal" : "anomaly"));
  const sourceCounts = countBy(detections, (item) => String(item?.evidence?.source || "inferred").toLowerCase());
  const bandCounts = new Array(LEGACY_INTEL_DEPTH_BANDS_M.length).fill(0);
  let unmeasuredDepth = 0;
  for (const detection of detections) {
    const index = depthMeasuredOf(detection) ? depthBandIndex(detection?.depthTopM) : null;
    if (index == null) unmeasuredDepth += 1;
    else bandCounts[index] += 1;
  }

  const stepCount = steps.length;
  const stepsWithDetection = steps.filter((step) => Number(step?.anomalyCount) > 0).length;
  const rows = Number(normalized?.matrixRows);
  const cols = Number(normalized?.matrixCols);
  const matrixCells = Number.isFinite(rows) && Number.isFinite(cols) && rows > 0 && cols > 0
    ? Math.round(rows * cols)
    : null;
  const notes = [];
  if (!total) notes.push("Oran hesaplanamadı · tespit yok");
  if (unmeasuredDepth > 0) notes.push(`${unmeasuredDepth} tespitin derinliği ölçülmedi — derinlik dağılımına yazılmadı`);
  if (matrixCells == null) notes.push("Matris girilmedi — kapsama oranı hesaplanamadı");

  return {
    available: total > 0,
    total,
    status: ratioRows([
      { id: "strong", label: STATUS_LABELS.strong, count: statusCounts.get("strong") || 0 },
      { id: "attention", label: STATUS_LABELS.attention, count: statusCounts.get("attention") || 0 },
      { id: "normal", label: STATUS_LABELS.normal, count: statusCounts.get("normal") || 0 },
    ], total),
    kinds: ratioRows([
      { id: "anomaly", label: KIND_LABELS.anomaly, count: kindCounts.get("anomaly") || 0 },
      { id: "metal", label: KIND_LABELS.metal, count: kindCounts.get("metal") || 0 },
    ], total),
    shapeSource: ratioRows([
      { id: "grid-contour", label: SOURCE_LABELS["grid-contour"], count: sourceCounts.get("grid-contour") || 0 },
      { id: "inferred", label: SOURCE_LABELS.inferred, count: sourceCounts.get("inferred") || 0 },
    ], total),
    depthBands: LEGACY_INTEL_DEPTH_BANDS_M.map((_band, index) => ({
      id: `band-${index}`,
      label: depthBandLabel(index),
      count: bandCounts[index],
      pct: sharePct(bandCounts[index], total),
    })),
    stepFill: {
      stepCount,
      stepsWithDetection,
      pct: sharePct(stepsWithDetection, stepCount),
    },
    coverage: {
      matrixCells,
      scannedSteps: stepCount,
      pct: matrixCells ? sharePct(Math.min(stepCount, matrixCells), matrixCells) : null,
    },
    unmeasuredDepth,
    notes,
  };
}

/**
 * Sağ panel raporunun tüm verisi — panel bunu tek çağrıda alır.
 * @param {object} fieldModel buildLegacyFieldModel çıktısı
 * @param {object|null} normalized normalize edilmiş sonuç (matris oranları için)
 */
export function buildLegacyIntelSummary(fieldModel, normalized = null) {
  const objects = buildLegacyIntelObjects(fieldModel);
  const structures = buildLegacyIntelStructures(fieldModel);
  const ratios = buildLegacyIntelRatios(fieldModel, normalized);
  const strongCount = objects.filter((row) => row.status === "strong").length;
  const notes = [];
  if (!objects.length) notes.push("Bulgu yok · belirgin tespit üretilmedi");
  if (objects.length && !strongCount) notes.push("Güçlü sınıfta tespit yok — oran %0");
  return {
    ok: objects.length > 0 || structures.length > 0,
    stepCount: ratios.stepFill.stepCount,
    detectionCount: objects.length,
    strongCount,
    objects,
    structures,
    ratios,
    notes,
  };
}
