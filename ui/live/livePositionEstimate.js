/**
 * livePositionEstimate.js — TESPİT KONUMU KESTİRİMİ (saf, DOM'suz).
 *
 * Neden ayrı: `konum/localizer` CİHAZIN kendi yürüyüş izini (ivme + pusula)
 * üretir; bu modül ise CANLI 3D'nin TESPİTİNİN konumunu, iz katmanının
 * (`liveDetectionTrack`) kimlik/yaş geçmişinden kestirir. Takip modülü
 * DEĞİŞTİRİLMEZ; yalnız çıktısındaki `tracking {id, age, hits, misses,
 * confidence}` ve tespitin ölçülen `x/z` alanı okunur.
 *
 * GERÇEK VERİ SINIRI (kayıtlardan ve `device/positionSource`tan):
 *   - 12 kanallı akışta BLE RSSI/çıpa, barometre veya IMU z YOK,
 *   - `#2/#3` çifti bu cihazda konum değil (sabit büyüklüklü dönen vektör);
 *     konum kapısı gerçek kayıtlarda `measured` demiyor,
 *   - yani MUTLAK konum için referans yok. Bu modül mutlak konum iddia ETMEZ.
 *
 * Bu yüzden kestirim GÖRELİDİR: aynı izin kareler boyunca konum değerlerinin
 * ortalaması + standart hatası. Tespit `scanX/scanY` taşıyorsa (çerçevenin
 * cihaz uzayındaki origin'i biliniyorsa) SAHA tarama koordinatı kullanılır;
 * yoksa canlı analiz çerçevesindeki x/z. `unit:"m"` yalnız çağıran konum
 * kanıtının metre olduğunu söylediğinde kullanılır (`probeRangeUnit`).
 *
 * KURALLAR:
 *   - En az `POSITION_MIN_OBSERVATIONS` GERÇEK ölçüm yoksa kestirim ÜRETİLMEZ
 *     (boş liste + gerekçe); tek karelik tespit "konum" diye sunulmaz.
 *   - Sönümlenen (`tracking.misses > 0`) tur YENİ ölçüm sayılmaz; aksi hâlde
 *     aynı konum tekrar tekrar sayılıp belirsizlik yapay olarak düşerdi.
 *   - Belirsizlik = standart hata ⊕ hücre/ölçüm tabanı + eksik-tur payı.
 *     Gürültü arttıkça monoton artar; sıfır gürültüde bile taban sıfırlanmaz.
 *   - Güven sayısı örnek sayısına ve belirsizliğe bağlıdır; sabit bir sütun
 *     değildir.
 *
 * @module livePositionEstimate
 */

import {
  liveMotionRowText,
  motionModelOf,
} from "./liveMotionModel.js";

export const POSITION_ESTIMATE_VERSION = 1;

/** Konum için gereken en az gerçek (sönümlenmemiş) iz ölçümü. */
export const POSITION_MIN_OBSERVATIONS = 3;

/** Bellekte tutulan en fazla ölçüm; eski örnekler düşer. */
export const POSITION_MAX_OBSERVATIONS = 24;

/** Konum tahmininde kullanılan en fazla iz (bellek sınırı). */
export const POSITION_MAX_TRACKS = 64;

/** Ölçüm tabanı: hücre bilinmese bile sıfır olmayan belirsizlik (m/birim). */
export const POSITION_BASE_UNCERTAINTY = 0.12;

/** Hücre boyunun belirsizliğe payı (kenar/örnekleme). */
export const POSITION_CELL_UNCERTAINTY_SHARE = 0.35;

/** Bir eksik turun belirsizliğe payı (hücre boyu oranı). */
export const POSITION_GAP_UNCERTAINTY_SHARE = 0.5;

/** Güven ölçeği: belirsizlik bu değere yaklaştıkça güven düşer. */
export const POSITION_CONFIDENCE_SCALE = 1;

/** İz bu kadar tur görülmezse geçmişi unutulur (takip zaten daha erken düşürür). */
export const POSITION_TRACK_RETENTION_PASSES = 24;

export const POSITION_ASSUMPTIONS = Object.freeze([
  "konum çerçeveye/saha tarama uzayına GÖRELİDİR; mutlak çıpa/BLE RSSI yok",
  "x/y, tespitin analiz çerçevesindeki/saha tarama uzayındaki yatay konumudur; mutlak ölçüm değildir",
  "ilk konum sıfır kabul edilmez; yalnız tekrarlı ölçümlerin ortalamasıdır",
  "belirsizlik bir MODELDİR (standart hata + hücre tabanı), ölçülmüş doğruluk değildir",
  "hareket hızı TUR/KARE başınadır (m/tur · birim/tur); saniye ölçülmediği için m/s değildir",
]);

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const round = (value, digits = 3) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);

const median = (list = []) => {
  const sorted = list.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const fmt = (value, digits = 2) => {
  const n = finite(value);
  return n === null ? "—" : String(Number(n.toFixed(digits))).replace(".", ",");
};

const unitWord = (unit) => (unit === "m" ? "m" : "birim");

const motionText = (motion) => (
  motion && motion.ok === true ? ` · ${liveMotionRowText(motion)}` : ""
);

const trackIdOf = (detection) => {
  const id = detection?.tracking?.id ?? detection?.ledger?.id ?? null;
  return id === null || id === undefined || id === "" ? null : String(id);
};

/** Boş, saf durum. `tracks` düz nesnedir (JSON'a yazılabilir, Map sızdırmaz). */
export function createPositionEstimator() {
  return { version: POSITION_ESTIMATE_VERSION, pass: 0, tracks: {} };
}

/** Yeni boş durum döndür (çağıran atar; gizli mutable singleton yok). */
export function resetPositionEstimator() {
  return createPositionEstimator();
}

function cloneEstimator(estimator) {
  const base = estimator && typeof estimator === "object" ? estimator : {};
  const tracks = {};
  for (const [id, entry] of Object.entries(base.tracks || {})) {
    if (!entry || typeof entry !== "object") continue;
    tracks[id] = {
      ...entry,
      observations: Array.isArray(entry.observations)
        ? entry.observations.map((obs) => ({ ...obs }))
        : [],
    };
  }
  return {
    version: POSITION_ESTIMATE_VERSION,
    pass: Math.max(0, Math.floor(Number(base.pass) || 0)),
    tracks,
  };
}

function cellSizeOf({ frame = null, gridRes = 0, cellSizeM = null } = {}) {
  const direct = finite(cellSizeM);
  if (direct !== null && direct > 0) return direct;
  const width = finite(frame?.widthM);
  const length = finite(frame?.lengthM);
  const res = Math.floor(Number(gridRes) || 0);
  if (width > 0 && length > 0 && res > 0) return ((width + length) / 2) / res;
  return null;
}

/**
 * Tek tespitten ÖLÇÜM çıkar. Sönümlenen iz ölçüm DEĞİLDİR.
 * @returns {{x:number, z:number, pass:number, depth:number|null,
 *   magnetic:number|null, space:"scan"|"frame"}|null}
 */
export function observationOf(detection, { pass = 0 } = {}) {
  if (!trackIdOf(detection)) return null;
  const misses = Math.max(0, Number(detection?.tracking?.misses) || 0);
  if (misses > 0) return null;
  const scanX = finite(detection?.scanX);
  const scanY = finite(detection?.scanY);
  const scan = scanX !== null && scanY !== null;
  const x = scan ? scanX : finite(detection?.x);
  const z = scan ? scanY : finite(detection?.z);
  if (x === null || z === null) return null;
  return {
    x,
    z,
    pass: Math.max(0, Math.floor(Number(pass) || 0)),
    // Sınıf (metal/boşluk) yalnız tespitin KENDİ türünden; model seçimi
    // bu alandan okunur (sıfır uydurulmaz).
    type: detection?.type ?? null,
    sign: finite(detection?.sign),
    depth: detection?.depthKnown === true ? finite(detection.depth) : null,
    magnetic: finite(detection?.magnetic),
    // Saha koordinatı varsa çerçeve koordinatına tercih edilir; iki uzay aynı
    // izde karıştırılmaz (aşağıdaki `space` kontrolü).
    space: scan ? "scan" : "frame",
  };
}

function estimateFromEntry(entry, { unit = "frame", cellSizeM = null, latest = null } = {}) {
  const observations = Array.isArray(entry?.observations) ? entry.observations : [];
  const n = observations.length;
  if (n < POSITION_MIN_OBSERVATIONS) {
    return {
      ok: false,
      reason: `yeterli ölçüm yok (${n}/${POSITION_MIN_OBSERVATIONS})`,
      observations: n,
    };
  }
  const meanX = observations.reduce((sum, obs) => sum + obs.x, 0) / n;
  const meanZ = observations.reduce((sum, obs) => sum + obs.z, 0) / n;
  const variance = (values, mean) => (
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, n - 1)
  );
  const varX = variance(observations.map((obs) => obs.x), meanX);
  const varZ = variance(observations.map((obs) => obs.z), meanZ);
  // Standart hata: iki eksenin belirsizliği birlikte (ayrı ayrı toplanmaz).
  const standardError = Math.sqrt(varX / n + varZ / n);
  const cell = cellSizeM === null ? null : Math.max(0, Number(cellSizeM) || 0);
  // SAHA TARAMA UZAYI METREDİR: `scanX/scanY` çerçevenin `widthM/lengthM`
  // ölçüsünden türetilir (`withScanPosition`). `positionUnit` yalnız menzil/
  // konum kanıtı için "m" der; tarama koordinatının birimini ondan bağımsız
  // yazmak "birim" gibi yanlış etiket üretiyordu. Çerçeve uzayı ise birimdir.
  const unitOfSpace = observations[0].space === "scan" ? "m" : unit;
  const floor = unitOfSpace === "m"
    ? Math.max(POSITION_BASE_UNCERTAINTY, (cell || 0) * POSITION_CELL_UNCERTAINTY_SHARE)
    : Math.max(POSITION_BASE_UNCERTAINTY, (cell || 0.5) * POSITION_CELL_UNCERTAINTY_SHARE);
  const latestMisses = Math.max(0, Number(latest?.tracking?.misses) || 0);
  const gapPenalty = latestMisses * (cell || (unitOfSpace === "m" ? POSITION_BASE_UNCERTAINTY : 0.5)) * POSITION_GAP_UNCERTAINTY_SHARE;
  const uncertainty = Math.hypot(standardError, floor) + gapPenalty;
  const spread = observations.reduce(
    (max, obs) => Math.max(max, Math.hypot(obs.x - meanX, obs.z - meanZ)),
    0,
  );
  const depthKnown = observations.filter((obs) => obs.depth !== null).length;
  const depths = observations.map((obs) => obs.depth).filter((value) => value !== null);
  const meanDepth = depths.length
    ? depths.reduce((sum, value) => sum + value, 0) / depths.length
    : null;
  const amplitudes = observations.map((obs) => obs.magnetic).filter((v) => v !== null);
  const base = n / (n + 2);
  const freshness = 1 / (1 + uncertainty / POSITION_CONFIDENCE_SCALE);
  const confidence = Math.max(0, Math.min(1, base * freshness));
  // SINIFA ÖZGÜ HAREKET MODELİ (IMM): aynı iz geçmişi; sınıf geçiş/süreç
  // kurallarını seçer. Çıktı yalnız model kararı + tur başına hız; "m/s" yok.
  const motion = motionModelOf(observations, {
    type: latest?.type ?? observations[n - 1]?.type ?? entry.type ?? null,
    sign: latest?.sign ?? observations[n - 1]?.sign ?? null,
    cellSizeM: cell,
    unit: unitOfSpace,
    space: observations[0].space,
  });
  return {
    ok: true,
    version: POSITION_ESTIMATE_VERSION,
    trackId: entry.id,
    space: observations[0].space || "frame",
    position: { x: round(meanX, 3), y: round(meanZ, 3) },
    x: round(meanX, 3),
    y: round(meanZ, 3),
    unit: unitOfSpace,
    // Tespitin türü ve ölçülen derinliği de kestirime taşınır; koordinat tek
    // başına "hangi cisim?" sorusunu cevaplamıyordu. Derinlik yalnız ölçülmüş
    // turlardan ortalanır, uydurulmaz.
    type: latest?.type ?? entry?.type ?? null,
    depth: round(meanDepth, 3),
    depthKnown: depthKnown > 0,
    uncertainty: round(uncertainty, 3),
    uncertaintyM: unitOfSpace === "m" ? round(uncertainty, 3) : null,
    confidence: round(confidence, 3),
    observations: n,
    spread: round(spread, 3),
    motion,
    evidence: {
      source: "track-history",
      space: observations[0].space || "frame",
      signals: {
        position: true,
        tracking: true,
        depth: depthKnown > 0,
        amplitude: amplitudes.length > 0,
      },
      depthKnown,
      depthSamples: depths.length,
      firstPass: observations[0].pass,
      lastPass: observations[observations.length - 1].pass,
    },
    reason: "",
  };
}

/**
 * Karedeki izleri konum kestirimine çevir (durum GİZLİCE değiştirilmez).
 *
 * @param {object} estimator — `createPositionEstimator()` çıktısı
 * @param {Array} detections — `liveAnalysis`/`liveDetectionTrack` tespitleri
 * @param {{pass?:number, frame?:object|null, gridRes?:number,
 *   cellSizeM?:number|null, unit?:string|null}} [options]
 * @returns {{state:object, estimates:Array, observed:number, tracked:number,
 *   reason:string, skipped:Object<string,number>}}
 */
export function updatePositionEstimates(estimator, detections = [], {
  pass = null,
  frame = null,
  gridRes = 0,
  cellSizeM = null,
  unit = null,
} = {}) {
  const state = cloneEstimator(estimator);
  const nextPass = Number.isFinite(Number(pass))
    ? Math.max(0, Math.floor(Number(pass)))
    : state.pass + 1;
  state.pass = Math.max(state.pass, nextPass);
  const resolvedUnit = unit === "m" ? "m" : "frame";
  const cell = cellSizeOf({ frame, gridRes, cellSizeM });
  const list = (Array.isArray(detections) ? detections : []).filter((det) => det && typeof det === "object");
  const estimates = [];
  const skipped = {};
  const seen = new Set();
  let observed = 0;

  for (const detection of list) {
    const id = trackIdOf(detection);
    if (!id) {
      skipped["iz kimliği yok"] = (skipped["iz kimliği yok"] || 0) + 1;
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    const observation = observationOf(detection, { pass: nextPass });
    const known = state.tracks[id];
    if (!known && !observation) {
      // Sönümlenen/ölçümsüz bir iz için boş geçmiş açma: konum üretilemez.
      const reason = `yeterli ölçüm yok (0/${POSITION_MIN_OBSERVATIONS})`;
      skipped[reason] = (skipped[reason] || 0) + 1;
      continue;
    }
    const entry = known || { id, lastPass: nextPass, observations: [] };
    entry.lastPass = nextPass;
    if (observation && entry.observations.length > 0
      && entry.observations[entry.observations.length - 1].pass === nextPass) {
      // Aynı turda ikinci kez sayma (panel bir karede iki kez çağırabilir).
    } else if (observation && entry.space && entry.space !== observation.space) {
      // Çerçeve/saha uzayı değişti: iki koordinatı aynı ortalamaya katma.
      skipped["konum uzayı değişti"] = (skipped["konum uzayı değişti"] || 0) + 1;
    } else if (observation) {
      entry.space = observation.space;
      entry.observations.push(observation);
      if (entry.observations.length > POSITION_MAX_OBSERVATIONS) {
        entry.observations.splice(0, entry.observations.length - POSITION_MAX_OBSERVATIONS);
      }
      observed += 1;
    }
    state.tracks[id] = entry;
    const estimate = estimateFromEntry(entry, { unit: resolvedUnit, cellSizeM: cell, latest: detection });
    if (estimate.ok) {
      estimates.push(estimate);
    } else {
      skipped[estimate.reason] = (skipped[estimate.reason] || 0) + 1;
    }
  }

  // Eski izleri unut: takip katmanı zaten daha kısa sürede düşürür; bu yalnız
  // uzun oturumda belleğin şişmemesi için ikinci bir emniyet.
  for (const [id, entry] of Object.entries(state.tracks)) {
    if (!entry || nextPass - (Number(entry.lastPass) || 0) > POSITION_TRACK_RETENTION_PASSES) {
      delete state.tracks[id];
    }
  }
  // İz sayısı sınırı: en yeni izler tutulur (anahtar sırası ekleme sırasıdır).
  const ids = Object.keys(state.tracks);
  if (ids.length > POSITION_MAX_TRACKS) {
    for (const id of ids.slice(0, ids.length - POSITION_MAX_TRACKS)) delete state.tracks[id];
  }

  let reason = "";
  if (list.length === 0) reason = "tespit yok";
  else if (estimates.length === 0) {
    reason = Object.keys(skipped)[0] || "yeterli ardışık ölçüm yok";
  }
  return {
    state,
    estimates,
    observed,
    tracked: list.length,
    reason,
    skipped,
  };
}

/** Konumun hangi uzayda olduğunu tek sözcükle söyler. */
export function positionSpaceText(space) {
  return space === "scan" ? "saha tarama konumu" : "çerçeveye göre";
}

/**
 * TEK iz için panel satırı: kimlik · tür · x/y · derinlik (varsa) · belirsizlik
 * · güven · ölçüm sayısı. Biçim TEK kaynakta; panel kendi cümlesini kurmaz.
 *
 * @param {object} estimate — `updatePositionEstimates().estimates[]`
 * @param {{unit?:string|null}} [options]
 */
export function livePositionRowText(estimate, { unit = null } = {}) {
  if (!estimate || estimate.ok !== true) {
    return `konum: yok — ${estimate?.reason || "yeterli ölçüm yok"}`;
  }
  const unitLabel = unitWord(unit || estimate.unit);
  const id = estimate.trackId ?? "iz";
  const type = estimate.type ? String(estimate.type).toUpperCase() : "CİSİM";
  const confidence = Number.isFinite(Number(estimate.confidence))
    ? `%${Math.round(Number(estimate.confidence) * 100)}`
    : "—";
  const depth = estimate.depthKnown === true && Number.isFinite(Number(estimate.depth))
    ? ` · z ${fmt(estimate.depth)} ${unitLabel}`
    : " · z ölçülmedi";
  return `${id} · ${type} · x ${fmt(estimate.x)} · y ${fmt(estimate.y)} ${unitLabel}`
    + `${depth} · ±${fmt(estimate.uncertainty)} ${unitLabel}`
    + ` · güven ${confidence} · ${estimate.observations} ölçüm`
    + ` · ${positionSpaceText(estimate.space)}`
    + motionText(estimate.motion);
}

/**
 * Kare listesinin kısa özeti: kaç izde konum var, en iyi iz ve belirsizlik.
 * Tahmin yoksa SEBEP yazılır; "0 m" gibi bir konum uydurulmaz.
 *
 * @param {Array} estimates
 * @param {{reason?:string, unit?:string|null}} [options]
 */
export function livePositionSummaryText(estimates = [], { reason = "", unit = null } = {}) {
  const list = (Array.isArray(estimates) ? estimates : []).filter((estimate) => estimate?.ok === true);
  if (list.length === 0) {
    return `konum tahmini: yok — ${reason || "en az 3 ardışık ölçüm gerekir"}`;
  }
  const sorted = [...list].sort((a, b) => (
    (Number(b.confidence) || 0) - (Number(a.confidence) || 0)
    || (Number(b.observations) || 0) - (Number(a.observations) || 0)
  ));
  const best = sorted[0];
  const uncertainty = median(list.map((estimate) => Number(estimate.uncertainty)));
  const unitLabel = unitWord(unit || best.unit);
  const conf = Number.isFinite(Number(best.confidence))
    ? `%${Math.round(Number(best.confidence) * 100)}`
    : "—";
  return `konum tahmini: ${list.length} iz · ${best.trackId} x ${fmt(best.x)} · y ${fmt(best.y)} ${unitLabel}`
    + ` · belirsizlik medyan ±${fmt(uncertainty)} ${unitLabel}`
    + ` · güven ${conf} · ${best.observations} ölçüm`
    + ` · ${positionSpaceText(best.space)}`
    + motionText(best.motion);
}
