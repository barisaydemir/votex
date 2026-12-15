/**
 * liveMotionModel.js — SINIFA ÖZGÜ HAREKET MODELİ (IMM, saf + testli).
 *
 * Neden ayrı: `livePositionEstimate` yalnız tekrarlı ölçümlerin ORTALAMASINI
 * verir; hareket/durgun ayrımı ve hız yoktur. Bu modül aynı izin konum
 * geçmişinden iki modeli (duran · hareketli) etkileşimli (IMM) koşturur:
 *
 *   - DURAN model: konum sabit, süreç gürültüsü sınıfa göre küçük,
 *   - HAREKETLİ model: sabit hız (konum + hız), süreç gürültüsü sınıfa göre
 *     büyük,
 *   - model geçişleri ve başlangıç olasılığı SINIFA göre: metal cisimler
 *     hareket etmeye daha yatkın, boşluk/çentik/tünel daha durağandır.
 *
 * ZAMAN EKSENİ TUR/KAREDİR, saniye DEĞİL: hız birimi `m/tur` (tarama uzayı)
 * ya da `birim/tur` (çerçeve uzayı); "m/s" iddiası YOK. Ölçüm yetersizse
 * (< MOTION_MIN_OBSERVATIONS) model/hız ÜRETİLMEZ — 0 uydurulmaz.
 *
 * SINIR: çıktı "gerçek cisim hızı" değildir; yalnız ölçülen iz konumlarının
 * tur başına değişiminin model kararıdır. Sınıf etiketi tespitin kendi türüdür
 * (`metal` / boşluk), nesne kimliği kanıtı değildir.
 *
 * @module liveMotionModel
 */

export const MOTION_MODEL_VERSION = 1;

/** Model kararı için gereken en az gerçek iz ölçümü. */
export const MOTION_MIN_OBSERVATIONS = 3;

/** Model kimlikleri (tek liste; sonda/panel ikinci liste yazmaz). */
export const MOTION_MODEL_IDS = Object.freeze(["stationary", "moving"]);

/**
 * Sınıf kuralları — TEK yer.
 *
 * `transition` satırı olasılıktır: `[duran→duran, duran→hareketli]` ve
 * `[hareketli→duran, hareketli→hareketli]`; her satır 1'e toplanır.
 * `process` tur başına konum süreç gürültüsü (birim), `movingPrior` ilk turda
 * hareketli modelin başlangıç olasılığıdır.
 */
export const MOTION_CLASS_RULES = Object.freeze({
  metal: Object.freeze({
    process: Object.freeze({ stationary: 0.18, moving: 0.3 }),
    transition: Object.freeze([[0.9, 0.1], [0.18, 0.82]]),
    movingPrior: 0.55,
  }),
  nonmetal: Object.freeze({
    process: Object.freeze({ stationary: 0.12, moving: 0.2 }),
    transition: Object.freeze([[0.97, 0.03], [0.45, 0.55]]),
    movingPrior: 0.15,
  }),
});

/** Ölçüm gürültüsü tabanı (birim); hücre varsa payı eklenir. */
export const MOTION_MEASUREMENT_NOISE = 0.2;
export const MOTION_MEASUREMENT_NOISE_SHARE = 0.45;

/** Hareketli modelin hız kazançları (konum · hız). */
export const MOTION_POSITION_GAIN = 0.55;
export const MOTION_VELOCITY_GAIN = 0.3;

/** Karar eşiği: hareketli model olasılığı bu değeri geçerse "hareketli". */
export const MOTION_MOVING_THRESHOLD = 0.5;

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const round = (value, digits = 3) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);

const fmt = (value, digits = 2) => {
  const n = finite(value);
  return n === null ? "—" : String(Number(n.toFixed(digits))).replace(".", ",");
};

/** Tespitin sınıfı: metal (pozitif kutup) ya da boşluk (negatif). */
export function motionClassOf({ type = null, sign = null } = {}) {
  const name = String(type || "").toLowerCase();
  if (name === "metal" || Number(sign) > 0) return "metal";
  return "nonmetal";
}

/** Model kimliğinin tek sözcüğü ("duran" / "hareketli"). */
export function motionModelLabel(id) {
  return id === "moving" ? "hareketli" : "duran";
}

/** Hız birimi: tarama uzayı metre/tur, çerçeve uzayı birim/tur. */
export function motionSpeedUnit(space, unit = null) {
  if (space === "scan" || unit === "m") return "m/tur";
  return "birim/tur";
}

/**
 * İki konum arasındaki tur farkı (en az 1); aynı tur ikinci ölçüm değildir.
 * @returns {Array<{x:number,z:number,pass:number,dt:number,type:string|null,sign:number|null}>}
 */
function observationsOf(list) {
  const source = (Array.isArray(list) ? list : [])
    .filter((obs) => obs && finite(obs.x) !== null && finite(obs.z) !== null && finite(obs.pass) !== null)
    .map((obs) => ({
      x: Number(obs.x),
      z: Number(obs.z),
      pass: Math.max(0, Math.floor(Number(obs.pass))),
      type: obs.type ?? null,
      sign: finite(obs.sign),
    }))
    .sort((a, b) => a.pass - b.pass);
  const out = [];
  for (const obs of source) {
    const previous = out[out.length - 1];
    if (previous && obs.pass <= previous.pass) continue;
    out.push({
      ...obs,
      dt: previous ? obs.pass - previous.pass : 0,
    });
  }
  return out;
}

const normalLogLikelihood = (residual, variance) => {
  const v = Math.max(1e-9, Number(variance) || 0);
  return -0.5 * ((residual * residual) / v + Math.log(2 * Math.PI * v));
};

/**
 * Sınıfa özgü IMM hareket modeli.
 *
 * @param {Array} observations — `livePositionEstimate` iz geçmişi (x/z/pass/type)
 * @param {{type?:string|null, sign?:number|null, cellSizeM?:number|null,
 *   unit?:string|null, space?:string|null}} [options]
 * @returns {{ok:boolean, version:number, model:string|null,
 *   movingProbability:number|null, stationaryProbability:number|null,
 *   velocity:{x:number, z:number}|null, speed:number|null,
 *   speedUnit:string, class:string, observations:number, span:number|null,
 *   evidence:object|null, reason:string}}
 */
export function motionModelOf(observations, {
  type = null,
  sign = null,
  cellSizeM = null,
  unit = null,
  space = null,
} = {}) {
  const list = observationsOf(observations);
  const n = list.length;
  const cls = motionClassOf({ type: type ?? list[list.length - 1]?.type, sign });
  const speedUnit = motionSpeedUnit(space ?? list[0]?.space, unit);
  const base = {
    ok: false,
    version: MOTION_MODEL_VERSION,
    model: null,
    movingProbability: null,
    stationaryProbability: null,
    velocity: null,
    speed: null,
    speedUnit,
    class: cls,
    observations: n,
    span: n > 1 ? list[n - 1].pass - list[0].pass : null,
    evidence: null,
    reason: "",
  };
  if (n < MOTION_MIN_OBSERVATIONS) {
    return { ...base, reason: `yeterli ölçüm yok (${n}/${MOTION_MIN_OBSERVATIONS})` };
  }

  const rule = MOTION_CLASS_RULES[cls] || MOTION_CLASS_RULES.nonmetal;
  const cell = finite(cellSizeM);
  const measurement = Math.max(
    MOTION_MEASUREMENT_NOISE,
    (cell === null ? 0.5 : Math.max(0, cell)) * MOTION_MEASUREMENT_NOISE_SHARE,
  );
  const varianceX = measurement * measurement;
  const varianceZ = measurement * measurement;
  const variance = (varianceX + varianceZ) / 2;
  const q0 = rule.process.stationary;
  const q1 = rule.process.moving;

  let p0 = 1 - rule.movingPrior;
  let p1 = rule.movingPrior;
  const first = list[0];
  let state0 = { x: first.x, z: first.z };
  const second = list[1];
  // HAREKETLİ model ilk hızı İKİ ÖLÇÜMDEN başlar (sıfır varsayımı değil).
  let state1 = {
    x: second.x,
    z: second.z,
    vx: (second.x - first.x) / Math.max(1, second.dt),
    vz: (second.z - first.z) / Math.max(1, second.dt),
  };

  for (let i = 1; i < list.length; i += 1) {
    const obs = list[i];
    const dt = Math.max(1, obs.dt);
    const prior0 = p0 * rule.transition[0][0] + p1 * rule.transition[1][0];
    const prior1 = p0 * rule.transition[0][1] + p1 * rule.transition[1][1];

    const pred0x = state0.x;
    const pred0z = state0.z;
    const var0 = q0 * q0 * dt + variance;
    const r0x = obs.x - pred0x;
    const r0z = obs.z - pred0z;
    const log0 = normalLogLikelihood(r0x, var0) + normalLogLikelihood(r0z, var0);

    const pred1x = state1.x + state1.vx * dt;
    const pred1z = state1.z + state1.vz * dt;
    const var1 = q1 * q1 * dt + variance;
    const r1x = obs.x - pred1x;
    const r1z = obs.z - pred1z;
    const log1 = normalLogLikelihood(r1x, var1) + normalLogLikelihood(r1z, var1);

    const shift = Math.max(log0, log1);
    const w0 = prior0 * Math.exp(log0 - shift);
    const w1 = prior1 * Math.exp(log1 - shift);
    const total = w0 + w1;
    p0 = total > 0 ? w0 / total : prior0 + prior1 > 0 ? prior0 / (prior0 + prior1) : 0.5;
    p1 = total > 0 ? w1 / total : 1 - p0;

    // DURAN model: konum ölçümü izler (süreç gürültüsü küçük).
    state0 = {
      x: pred0x + r0x * 0.65,
      z: pred0z + r0z * 0.65,
    };
    // HAREKETLİ model: konum + hız güncellenir (sabit hız varsayımı).
    const posGain = MOTION_POSITION_GAIN;
    const velGain = MOTION_VELOCITY_GAIN;
    state1 = {
      x: pred1x + r1x * posGain,
      z: pred1z + r1z * posGain,
      vx: state1.vx + (r1x * velGain) / dt,
      vz: state1.vz + (r1z * velGain) / dt,
    };
  }

  // Duran modelde hız yoktur; birleşik hız hareketli modelin ağırlığıyla.
  const speed = Math.hypot(state1.vx, state1.vz) * Math.max(0, Math.min(1, p1));
  const model = p1 >= MOTION_MOVING_THRESHOLD ? "moving" : "stationary";
  return {
    ...base,
    ok: true,
    model,
    movingProbability: round(p1, 3),
    stationaryProbability: round(p0, 3),
    velocity: {
      x: round(state1.vx * Math.max(0, Math.min(1, p1)), 3),
      z: round(state1.vz * Math.max(0, Math.min(1, p1)), 3),
    },
    speed: round(speed, 3),
    span: list[list.length - 1].pass - list[0].pass,
    evidence: {
      source: "track-history",
      class: cls,
      models: [...MOTION_MODEL_IDS],
      observations: n,
      measurementNoise: round(measurement, 3),
      process: { stationary: q0, moving: q1 },
      transition: {
        stationary: [...rule.transition[0]],
        moving: [...rule.transition[1]],
      },
      movingPrior: rule.movingPrior,
      firstPass: list[0].pass,
      lastPass: list[list.length - 1].pass,
    },
    reason: "",
  };
}

/**
 * Panel/sonda tek satırı: model + olasılık + hız; ölçüm yoksa SEBEP yazar.
 * "m/s" yazmaz — hız birimi tur başına.
 */
export function liveMotionRowText(motion) {
  if (!motion || motion.ok !== true) {
    return `hareket: yok — ${motion?.reason || "yeterli ölçüm yok"}`;
  }
  const probability = finite(motion.movingProbability);
  const percent = probability === null ? "—" : `%${Math.round(probability * 100)}`;
  return `hareket ${motionModelLabel(motion.model)} (${percent})`
    + ` · sınıf ${motion.class}`
    + ` · hız ${fmt(motion.speed)} ${motion.speedUnit}`;
}
