/**
 * anchorLocalizer.js — ÇIPA + MESAFE/RSSI ile KONUM (saf, deterministik).
 *
 * `positionFinder` manyetik baş + adımdan GÖRELİ iz üretir; bu modül, gerçek
 * çıpa koordinatları ve menzil ölçümleri geldiğinde MUTLAK 2B konum üretir.
 * Tek sorumluluğu konumlandırmadır: DOM, kayıt biçimi veya panel durumu
 * okumaz. Girdi/çıktı sözleşmesi testlerle kilitlidir.
 *
 * ÇERÇEVE: Çıpa `x/y` koordinatları METRE ve RADAR SAHNESİNİN MERKEZİNE
 * göredir (`voxelRadarEngine.center` çıkarıldıktan sonraki uzay). Bu, 3B
 * RADAR'ın sabit merkeziyle aynı çerçevedir; harita pikseli değildir.
 *
 * MENZİL:
 *  - `distanceM` varsa doğrudan kullanılır (tercih edilir),
 *  - yoksa `rssiDbm`, log-distance modeliyle metreye çevrilir:
 *      d = 10 ^ ((rssiAtOneMeter - rssi) / (10 * pathLossExponent))
 *    Varsayılanlar -59 dBm / 2,0; bunlar VARSAYIMDIR ve `assumptions`ta yazar.
 *
 * SAĞLAMLIK:
 *  - 3'ten az geçerli çıpa → `ok:false`, `fallbackHint` (manyetik iz).
 *  - Aykırı menzil, artık (residual) medyan + 3·MAD eşiğini aşarsa reddedilir;
 *    en az 3 çıpa kalana kadar en kötü ölçüm atılır.
 *  - Tek doğruya düşen/çakışan çıpa geometrisi çözülemez → `ok:false`.
 *  - Belirsizlik MODELDİR: artık RMS'i + çıpa geometrisi (GDOP) birleşimi.
 *    Ölçülmüş doğruluk değildir; `confidence` de olasılık değildir.
 */

export const ANCHOR_LOCALIZATION_VERSION = 1;
export const ANCHOR_MODE = "anchor-trilateration";
export const ANCHOR_MIN_COUNT = 3;
export const ANCHOR_MAX_RESIDUAL_M = 3;
export const ANCHOR_MIN_UNCERTAINTY_M = 0.05;

/** RSSI → mesafe modeli (varsayım; kalibrasyonla değiştirilebilir). */
export const ANCHOR_PATH_LOSS = Object.freeze({
  rssiAtOneMeter: -59,
  exponent: 2,
  sigmaDb: 4,
});

/** Güven etiketleri — `positionFinder` ile aynı sözcükler. */
export const ANCHOR_CONFIDENCE = Object.freeze({
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low",
  NONE: "none",
});

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const numeric = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round3 = (value) => (finite(value) ? Number(value.toFixed(3)) : null);

function median(values) {
  const list = values.filter(finite).slice().sort((a, b) => a - b);
  if (list.length === 0) return null;
  const middle = Math.floor(list.length / 2);
  return list.length % 2 === 0
    ? (list[middle - 1] + list[middle]) / 2
    : list[middle];
}

function normaliseAnchor(anchor, index) {
  if (!anchor || typeof anchor !== "object") return null;
  const x = numeric(anchor.x ?? anchor.xM);
  const y = numeric(anchor.y ?? anchor.yM);
  if (!finite(x) || !finite(y)) return null;
  const rawId = anchor.id ?? anchor.anchorId ?? anchor.key;
  const id = String(rawId === null || rawId === undefined || rawId === "" ? index : rawId);
  return { id, x, y };
}

function normaliseMeasurement(measurement, anchorList) {
  if (!measurement || typeof measurement !== "object") {
    return { rejected: "ölçüm nesnesi değil" };
  }
  let rawId = measurement.anchorId ?? measurement.id ?? measurement.anchor ?? measurement.key;
  if ((rawId === null || rawId === undefined || rawId === "") && Number.isInteger(measurement.anchorIndex)) {
    rawId = anchorList[measurement.anchorIndex]?.id;
  }
  const id = String(rawId ?? "").trim();
  if (!id) return { rejected: "çıpa kimliği yok" };
  const direct = numeric(
    measurement.distanceM ?? measurement.rangeM ?? measurement.distance ?? measurement.range,
  );
  const rssi = numeric(measurement.rssiDbm ?? measurement.rssi ?? measurement.rssi_dbm);
  return {
    id,
    directM: direct !== null && direct > 0 ? direct : null,
    rssiDbm: rssi,
    sigmaM: numeric(measurement.sigmaM ?? measurement.sigma),
    sigmaDb: numeric(measurement.sigmaDb),
    raw: measurement,
  };
}

/** RSSI'yı log-distance modeliyle metreye çevir; okunamazsa null. */
export function rssiToDistanceMeters(rssiDbm, {
  rssiAtOneMeter = ANCHOR_PATH_LOSS.rssiAtOneMeter,
  exponent = ANCHOR_PATH_LOSS.exponent,
} = {}) {
  const rssi = numeric(rssiDbm);
  const reference = numeric(rssiAtOneMeter);
  const pathLoss = numeric(exponent);
  if (rssi === null || reference === null || pathLoss === null || pathLoss <= 0) return null;
  return 10 ** ((reference - rssi) / (10 * pathLoss));
}

function confidenceFor({ count, residualRmsM, uncertaintyM }) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n < ANCHOR_MIN_COUNT) {
    return {
      score: 0,
      label: ANCHOR_CONFIDENCE.NONE,
      reason: `en az ${ANCHOR_MIN_COUNT} çıpa gerekli`,
    };
  }
  // MODEL: çıpa sayısı tabanı; artık ve belirsizlik ceza. Olasılık DEĞİL.
  let score = 0.5 + 0.15 * (n - ANCHOR_MIN_COUNT);
  score -= Math.min(0.3, (Math.max(0, Number(residualRmsM) || 0) / 10));
  score -= Math.min(0.25, (Math.max(0, Number(uncertaintyM) || 0) / 20));
  score = Number(clamp(score, 0, 0.95).toFixed(3));
  return {
    score,
    label: score >= 0.7
      ? ANCHOR_CONFIDENCE.HIGH
      : score >= 0.45
        ? ANCHOR_CONFIDENCE.MEDIUM
        : ANCHOR_CONFIDENCE.LOW,
    reason: `${n} çıpa · artık ${round3(residualRmsM)} m · belirsizlik ±${round3(uncertaintyM)} m`,
  };
}

function failure(reason, {
  anchors = [],
  usable = [],
  rejected = [],
  frame = null,
  minAnchors = ANCHOR_MIN_COUNT,
  hasRssi = false,
} = {}) {
  const missing = Math.max(0, minAnchors - usable.length);
  return {
    ok: false,
    version: ANCHOR_LOCALIZATION_VERSION,
    mode: ANCHOR_MODE,
    position: null,
    x: null,
    y: null,
    uncertaintyM: null,
    uncertainty: null,
    confidence: {
      score: 0,
      label: ANCHOR_CONFIDENCE.NONE,
      reason,
    },
    anchorCount: usable.length,
    usedAnchors: [],
    rejectedAnchors: rejected,
    missingAnchors: missing,
    residualRmsM: null,
    frame: frame && typeof frame === "object" ? frame : null,
    signals: {
      bleRssi: hasRssi,
      bleAnchor: anchors.length > 0,
      range: !hasRssi,
    },
    missingSignals: [reason],
    assumptions: [],
    fallbackHint: "magnetic-dead-reckoning",
    reason,
  };
}

/**
 * Ağırlıklı doğrusallaştırılmış üçgenleme.
 *
 * Denklemler ilk çıpaya göre çıkarılır; ağırlık menzil sigma'sının tersidir.
 * 2×2 normal denklem çözümü döner. Geometri tekilse `ok:false`.
 */
function solveLinear(observations) {
  if (observations.length < ANCHOR_MIN_COUNT) {
    return { ok: false, reason: `en az ${ANCHOR_MIN_COUNT} çıpa gerekli` };
  }
  const reference = observations[0];
  let a11 = 0;
  let a12 = 0;
  let a22 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 1; i < observations.length; i += 1) {
    const item = observations[i];
    const ax = 2 * (reference.x - item.x);
    const ay = 2 * (reference.y - item.y);
    const b = (item.rangeM * item.rangeM)
      - (reference.rangeM * reference.rangeM)
      + (reference.x * reference.x)
      + (reference.y * reference.y)
      - (item.x * item.x)
      - (item.y * item.y);
    const sigma = Math.max(1e-4, Math.hypot(item.sigmaM, reference.sigmaM));
    const weight = 1 / (sigma * sigma);
    a11 += weight * ax * ax;
    a12 += weight * ax * ay;
    a22 += weight * ay * ay;
    b1 += weight * ax * b;
    b2 += weight * ay * b;
  }
  const det = a11 * a22 - a12 * a12;
  const scale = Math.max(1, Math.abs(a11 * a22), Math.abs(a12 * a12));
  if (!Number.isFinite(det) || Math.abs(det) < 1e-10 * scale) {
    return {
      ok: false,
      reason: "çıpa geometrisi çözülemiyor (tek doğru/çakışık çıpalar)",
    };
  }
  const x = (b1 * a22 - b2 * a12) / det;
  const y = (a11 * b2 - a12 * b1) / det;
  if (!finite(x) || !finite(y)) {
    return { ok: false, reason: "üçgenleme sonlu konum üretmedi" };
  }
  return { ok: true, x, y };
}

function residualsFor(observations, position) {
  return observations.map((item) => Math.abs(
    Math.hypot(position.x - item.x, position.y - item.y) - item.rangeM,
  ));
}

function geometryUncertainty(observations, position, sigmaM) {
  if (!(sigmaM > 0)) return 0;
  let h11 = 0;
  let h12 = 0;
  let h22 = 0;
  for (const item of observations) {
    const dx = position.x - item.x;
    const dy = position.y - item.y;
    const distance = Math.hypot(dx, dy);
    if (!(distance > 1e-9)) continue;
    const ux = dx / distance;
    const uy = dy / distance;
    h11 += ux * ux;
    h12 += ux * uy;
    h22 += uy * uy;
  }
  const det = h11 * h22 - h12 * h12;
  if (!Number.isFinite(det) || det <= 1e-9) return null;
  const trace = (h11 + h22) / det;
  return finite(trace) && trace >= 0 ? sigmaM * Math.sqrt(trace) : null;
}

function robustSolve(observations, { maxResidualM }) {
  const active = observations.slice();
  const rejected = [];
  let solution = null;
  while (active.length >= ANCHOR_MIN_COUNT) {
    solution = solveLinear(active);
    if (!solution.ok) break;
    if (active.length === ANCHOR_MIN_COUNT) break;
    const residuals = residualsFor(active, solution);
    const worstIndex = residuals.reduce(
      (best, value, index) => (value > residuals[best] ? index : best),
      0,
    );
    const med = median(residuals);
    const mad = median(residuals.map((value) => Math.abs(value - (med ?? 0))));
    const robustSigma = 1.4826 * (mad ?? 0);
    const threshold = Math.max(maxResidualM, (med ?? 0) + 3 * robustSigma);
    if (!(residuals[worstIndex] > threshold)) break;
    rejected.push({
      id: active[worstIndex].id,
      reason: "aykırı menzil",
      residualM: round3(residuals[worstIndex]),
      rangeM: round3(active[worstIndex].rangeM),
    });
    active.splice(worstIndex, 1);
  }
  if (!solution || !solution.ok) {
    return {
      ok: false,
      reason: solution?.reason || `en az ${ANCHOR_MIN_COUNT} çıpa gerekli`,
      rejected,
    };
  }
  return { ok: true, active, solution, rejected };
}

/**
 * Çıpa koordinatları + menzil/RSSI ölçümlerinden 2B konum çöz.
 *
 * @param {{
 *   anchors?: Array<{id:string|number, x:number, y:number}>,
 *   measurements?: Array<{anchorId:string|number, distanceM?:number, rssiDbm?:number,
 *     sigmaM?:number, sigmaDb?:number}>,
 *   frame?: object|null,
 *   maxResidualM?: number,
 *   minAnchors?: number,
 *   pathLoss?: {rssiAtOneMeter?:number, exponent?:number, sigmaDb?:number}
 * }} [input]
 */
export function localizeFromAnchors({
  anchors = [],
  measurements = [],
  frame = null,
  maxResidualM = ANCHOR_MAX_RESIDUAL_M,
  minAnchors = ANCHOR_MIN_COUNT,
  pathLoss = {},
} = {}) {
  const minimum = Math.max(ANCHOR_MIN_COUNT, Math.floor(Number(minAnchors) || ANCHOR_MIN_COUNT));
  const anchorInput = Array.isArray(anchors) ? anchors : [];
  const measurementInput = Array.isArray(measurements) ? measurements : [];
  const anchorList = [];
  const anchorById = new Map();
  const rejected = [];
  for (let i = 0; i < anchorInput.length; i += 1) {
    const anchor = normaliseAnchor(anchorInput[i], i);
    if (!anchor) {
      rejected.push({ id: String(i), reason: "çıpa koordinatı okunamadı" });
      continue;
    }
    if (anchorById.has(anchor.id)) {
      rejected.push({ id: anchor.id, reason: "çıpa kimliği tekrarlandı" });
      continue;
    }
    anchorById.set(anchor.id, anchor);
    anchorList.push(anchor);
  }
  if (anchorList.length === 0) {
    return failure("çıpa koordinatı yok — konum çözülemedi", {
      anchors: [],
      minAnchors: minimum,
      frame,
    });
  }

  const list = measurementInput.length > 0
    ? measurementInput
    : anchorInput.filter((anchor) => anchor && (
      numeric(anchor.distanceM ?? anchor.rangeM ?? anchor.rssiDbm ?? anchor.rssi) !== null
    ));
  const byAnchor = new Map();
  const model = {
    rssiAtOneMeter: numeric(pathLoss?.rssiAtOneMeter) ?? ANCHOR_PATH_LOSS.rssiAtOneMeter,
    exponent: numeric(pathLoss?.exponent) ?? ANCHOR_PATH_LOSS.exponent,
    sigmaDb: numeric(pathLoss?.sigmaDb) ?? ANCHOR_PATH_LOSS.sigmaDb,
  };
  let hasRssi = false;
  for (let i = 0; i < list.length; i += 1) {
    const parsed = normaliseMeasurement(list[i], anchorList);
    if (parsed.rejected) {
      rejected.push({ id: String(i), reason: parsed.rejected });
      continue;
    }
    const anchor = anchorById.get(parsed.id);
    if (!anchor) {
      rejected.push({ id: parsed.id, reason: "çıpa koordinatı bulunamadı" });
      continue;
    }
    let rangeM = parsed.directM;
    let usedRssi = false;
    if (!(rangeM > 0) && parsed.rssiDbm !== null) {
      rangeM = rssiToDistanceMeters(parsed.rssiDbm, model);
      usedRssi = true;
    }
    if (!(rangeM > 0)) {
      rejected.push({ id: parsed.id, reason: "geçerli mesafe/RSSI yok" });
      continue;
    }
    if (usedRssi) hasRssi = true;
    const derivedSigma = usedRssi
      ? rangeM * (Math.LN10 / (10 * Math.max(1e-6, model.exponent))) * Math.max(0, model.sigmaDb)
      : rangeM * 0.1;
    const sigmaM = parsed.sigmaM !== null && parsed.sigmaM > 0
      ? parsed.sigmaM
      : Math.max(ANCHOR_MIN_UNCERTAINTY_M, derivedSigma);
    const observation = {
      id: anchor.id,
      x: anchor.x,
      y: anchor.y,
      rangeM,
      sigmaM,
      source: usedRssi ? "rssi" : "distance",
      rssiDbm: parsed.rssiDbm,
    };
    const previous = byAnchor.get(anchor.id);
    if (previous) {
      rejected.push({ id: anchor.id, reason: "aynı çıpa için ikinci ölçüm — en iyisi tutuldu" });
      if (previous.sigmaM <= sigmaM) continue;
    }
    byAnchor.set(anchor.id, observation);
  }

  const usable = [...byAnchor.values()];
  if (usable.length < minimum) {
    return failure(
      `en az ${minimum} geçerli çıpa ölçümü gerekli; ${usable.length} okunabildi`,
      { anchors: anchorList, usable, rejected, frame, minAnchors: minimum, hasRssi },
    );
  }

  const solved = robustSolve(usable, {
    maxResidualM: numeric(maxResidualM) ?? ANCHOR_MAX_RESIDUAL_M,
  });
  if (!solved.ok) {
    return failure(solved.reason, {
      anchors: anchorList,
      usable: solved.active || usable,
      rejected: [...rejected, ...(solved.rejected || [])],
      frame,
      minAnchors: minimum,
      hasRssi,
    });
  }

  const { active, solution } = solved;
  const residuals = residualsFor(active, solution);
  const weights = active.map((item) => 1 / Math.max(1e-6, item.sigmaM * item.sigmaM));
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  const residualRmsM = Math.sqrt(
    residuals.reduce((sum, value, index) => sum + weights[index] * value * value, 0)
      / Math.max(1e-9, weightSum),
  );
  // Menzil gürültüsü de belirsizliğe girer: tam oturan ama gürültülü ölçüm
  // "sıfır belirsizlik" diye sunulmaz. Ağırlıklı ortalama sigma ile artık
  // RMS'inin büyüğü kullanılır.
  const measurementSigmaM = Math.sqrt(active.length / Math.max(1e-9, weightSum));
  const geometryM = geometryUncertainty(
    active,
    solution,
    Math.max(residualRmsM, measurementSigmaM),
  );
  if (geometryM === null) {
    return failure("çıpa geometrisi tek doğruda — belirsizlik hesaplanamadı", {
      anchors: anchorList,
      usable: active,
      rejected: [...rejected, ...(solved.rejected || [])],
      frame,
      minAnchors: minimum,
      hasRssi,
    });
  }
  const uncertaintyM = Math.max(
    ANCHOR_MIN_UNCERTAINTY_M,
    Math.hypot(residualRmsM, geometryM),
  );
  const usedAnchors = active.map((item, index) => ({
    id: item.id,
    x: round3(item.x),
    y: round3(item.y),
    rangeM: round3(item.rangeM),
    sigmaM: round3(item.sigmaM),
    residualM: round3(residuals[index]),
    source: item.source,
  }));
  const confidence = confidenceFor({
    count: active.length,
    residualRmsM,
    uncertaintyM,
  });
  const missingSignals = [];
  if (active.length === minimum) {
    missingSignals.push("artık çıpa yok — aykırı ölçüm reddedilemez");
  }
  if (!hasRssi) missingSignals.push("RSSI yok — mesafe doğrudan kullanıldı");
  return {
    ok: true,
    version: ANCHOR_LOCALIZATION_VERSION,
    mode: ANCHOR_MODE,
    position: { x: round3(solution.x), y: round3(solution.y) },
    x: round3(solution.x),
    y: round3(solution.y),
    uncertaintyM: round3(uncertaintyM),
    uncertainty: {
      totalM: round3(uncertaintyM),
      residualM: round3(residualRmsM),
      geometryM: round3(geometryM),
      anchorCount: active.length,
      rejectedCount: rejected.length + (solved.rejected?.length || 0),
    },
    confidence,
    anchorCount: active.length,
    usedAnchors,
    rejectedAnchors: [...rejected, ...(solved.rejected || [])],
    missingAnchors: 0,
    residualRmsM: round3(residualRmsM),
    frame: frame && typeof frame === "object" ? frame : null,
    signals: {
      bleRssi: hasRssi,
      bleAnchor: true,
      range: !hasRssi,
    },
    missingSignals,
    assumptions: [
      "çıpa koordinatları radar sahne merkezine göre metre",
      hasRssi
        ? `RSSI → mesafe: ${model.rssiAtOneMeter} dBm @1 m · n=${model.exponent}`
        : "menzil doğrudan metre olarak verildi",
      "belirsizlik modeldir (artık + çıpa geometrisi), ölçülmüş doğruluk değildir",
    ],
    fallbackHint: "magnetic-dead-reckoning",
    reason: `${active.length} çıpa ile üçgenleme`,
  };
}
