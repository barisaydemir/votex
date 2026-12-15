/**
 * livePositionEstimate.test.js — konum kestirim sözleşmesi.
 *
 * Kilitlenenler:
 *   - bilinen geometri + gürültülü tekrarlı ölçüm doğru konuma yakınsar,
 *   - son ölçüm kopyalanmaz (ham kopya testi),
 *   - gürültü artınca belirsizlik artar, güven düşer,
 *   - veri yetersizken / iz kimliği yokken konum ÜRETİLMEZ, uydurulmaz,
 *   - sönümlenen tur yeni ölçüm sayılmaz; belirsizliği yapay düşürmez.
 */
import { describe, expect, it } from "vitest";

import {
  POSITION_ASSUMPTIONS,
  POSITION_MIN_OBSERVATIONS,
  createPositionEstimator,
  livePositionRowText,
  livePositionSummaryText,
  observationOf,
  updatePositionEstimates,
} from "../livePositionEstimate.js";

const det = (x, z, {
  id = "t1",
  pass = 1,
  misses = 0,
  hits = 3,
  confidence = 1,
  depth = 2,
} = {}) => ({
  type: "metal",
  sign: 1,
  x,
  z,
  widthM: 1,
  lengthM: 1,
  depth,
  depthKnown: depth !== null,
  magnetic: 900,
  tracking: { id, age: pass, hits, misses, confidence, confirmed: hits >= 2 },
});

/** Deterministik LCG — testte Math.random yok. */
function seeded(seed = 7) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const noise = (rng, scale) => (rng() * 2 - 1) * scale;

function sequence(scale = 0, count = 20, { truth = [4, -1.5], seed = 7 } = {}) {
  const rng = seeded(seed);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(det(truth[0] + noise(rng, scale), truth[1] + noise(rng, scale), { pass: i + 1 }));
  }
  return out;
}

function run(detections, options = {}) {
  let estimator = createPositionEstimator();
  let last = null;
  for (const detection of detections) {
    last = updatePositionEstimates(estimator, [detection], {
      pass: detection.tracking.age,
      ...options,
    });
    estimator = last.state;
  }
  return last;
}

describe("livePositionEstimate — sentetik geometri", () => {
  it("gürültülü tekrarlı ölçümlerde doğru konuma yakınsar", () => {
    const out = run(sequence(0.4, 40), { unit: "m", cellSizeM: 0.25 });
    expect(out.estimates).toHaveLength(1);
    const estimate = out.estimates[0];
    // Bellek sınırı en yeni örnekleri tutar; 40 ölçümün 24'ü değerlendirilir.
    expect(estimate.observations).toBe(24);
    expect(Math.hypot(estimate.x - 4, estimate.y + 1.5)).toBeLessThan(0.35);
    expect(estimate.uncertainty).toBeLessThan(0.7);
    expect(estimate.confidence).toBeGreaterThan(0.5);
    expect(estimate.evidence.signals.position).toBe(true);
    expect(estimate.evidence.signals.depth).toBe(true);
    expect(estimate.unit).toBe("m");
    expect(estimate.type).toBe("metal");
    expect(estimate.depth).toBeCloseTo(2, 3);
    expect(estimate.evidence.depthSamples).toBe(24);
  });

  it("scanX/scanY varsa çerçeve x/z yerine saha tarama konumunu kullanır", () => {
    const sample = det(1, 1);
    sample.scanX = 10;
    sample.scanY = 20;
    expect(observationOf(sample)).toMatchObject({ x: 10, z: 20, space: "scan" });
    const out = run([sample, { ...sample, tracking: { ...sample.tracking, age: 2 } }, { ...sample, tracking: { ...sample.tracking, age: 3 } }], { unit: "m" });
    expect(out.estimates[0]).toMatchObject({ x: 10, y: 20, space: "scan", unit: "m" });
    expect(livePositionRowText(out.estimates[0])).toContain("y 20 m");
    expect(livePositionSummaryText(out.estimates, { unit: "m" })).toContain("saha tarama konumu");
  });

  it("kestirim sınıfa özgü IMM hareket modeli taşır", () => {
    const moving = Array.from({ length: 10 }, (_, index) => det(index * 0.8, 0, { pass: index + 1 }));
    const out = run(moving, { unit: "m", cellSizeM: 0.25 });
    const estimate = out.estimates[0];
    expect(estimate.motion.ok).toBe(true);
    expect(estimate.motion.model).toBe("moving");
    expect(estimate.motion.speedUnit).toBe("m/tur");
    expect(estimate.motion.class).toBe("metal");
    expect(livePositionRowText(estimate)).toContain("hareket hareketli");
  });

  it("çağıranın durumunu mutasyona uğratmaz (saf güncelleme)", () => {
    const estimator = createPositionEstimator();
    const before = JSON.stringify(estimator);
    updatePositionEstimates(estimator, [det(1, 1, { pass: 1 })], { pass: 1, unit: "m" });
    expect(JSON.stringify(estimator)).toBe(before);
  });

  it("son ölçümü KOPYALAMAZ; ortalama ile ham kopya ayrılır", () => {
    const detections = sequence(0.5, 20);
    // Son ölçüm kasten uzak: ham kopya bu değeri döndürürdü.
    detections[detections.length - 1] = det(9, 9, { pass: 20 });
    const out = run(detections, { unit: "m", cellSizeM: 0.25 });
    const estimate = out.estimates[0];
    expect(estimate.x).not.toBe(9);
    expect(estimate.y).not.toBe(9);
    expect(Math.hypot(estimate.x - 9, estimate.y - 9)).toBeGreaterThan(1);
  });
});

describe("livePositionEstimate — belirsizlik ve güven", () => {
  it("gürültü arttıkça belirsizlik artar, güven düşer", () => {
    const low = run(sequence(0.08, 16, { seed: 11 }), { unit: "m", cellSizeM: 0.25 }).estimates[0];
    const high = run(sequence(1.2, 16, { seed: 11 }), { unit: "m", cellSizeM: 0.25 }).estimates[0];
    expect(high.uncertainty).toBeGreaterThan(low.uncertainty);
    expect(high.confidence).toBeLessThan(low.confidence);
    expect(low.uncertainty).toBeGreaterThan(0);
  });

  it("güven sabit değildir: örnek sayısı artınca değişir", () => {
    const few = run(sequence(0.3, POSITION_MIN_OBSERVATIONS, { seed: 3 }), { unit: "m" }).estimates[0];
    const many = run(sequence(0.3, 18, { seed: 3 }), { unit: "m" }).estimates[0];
    expect(few.confidence).not.toBe(many.confidence);
    expect(many.confidence).toBeGreaterThan(few.confidence);
  });
});

describe("livePositionEstimate — veri yetersizliği", () => {
  it("üç ölçümden azında konum üretmez", () => {
    const out = run(sequence(0, POSITION_MIN_OBSERVATIONS - 1), { unit: "m" });
    expect(out.estimates).toEqual([]);
    expect(out.reason).toContain("yeterli ölçüm yok");
  });

  it("iz kimliği veya x/z yoksa ölçüm üretmez", () => {
    const estimator = createPositionEstimator();
    const noId = det(1, 1);
    delete noId.tracking.id;
    expect(observationOf(noId)).toBeNull();
    expect(observationOf(det(null, 1))).toBeNull();
    const out = updatePositionEstimates(estimator, [noId], { pass: 1, unit: "m" });
    expect(out.estimates).toEqual([]);
    expect(out.skipped["iz kimliği yok"]).toBe(1);
  });

  it("sönümlenen tur YENİ ölçüm sayılmaz; belirsizlik düşmez", () => {
    const estimator = createPositionEstimator();
    let state = estimator;
    for (let i = 0; i < 3; i += 1) {
      state = updatePositionEstimates(state, [det(2, 2, { pass: i + 1 })], { pass: i + 1, unit: "m" }).state;
    }
    const measured = updatePositionEstimates(state, [det(2, 2, { pass: 4 })], { pass: 4, unit: "m" });
    const coasting = updatePositionEstimates(
      state,
      [det(2, 2, { pass: 4, misses: 2 })],
      { pass: 4, unit: "m" },
    );
    const before = measured.estimates[0];
    const after = coasting.estimates[0];
    expect(coasting.observed).toBe(0);
    // Sönümlenen tur ölçüm eklemez: 3'te kalır, gerçek 4. ölçümden AZDIR.
    expect(after.observations).toBe(3);
    expect(after.observations).toBeLessThan(before.observations);
    expect(after.uncertainty).toBeGreaterThan(before.uncertainty);
  });

  it("aynı tur iki kez sayılmaz", () => {
    let state = createPositionEstimator();
    for (let i = 0; i < 3; i += 1) {
      state = updatePositionEstimates(state, [det(1, 0, { pass: i + 1 })], { pass: i + 1, unit: "m" }).state;
    }
    const first = updatePositionEstimates(state, [det(1, 0, { pass: 9 })], { pass: 9, unit: "m" });
    const second = updatePositionEstimates(first.state, [det(1, 0, { pass: 9 })], { pass: 9, unit: "m" });
    expect(first.observed).toBe(1);
    expect(second.observed).toBe(0);
    expect(second.estimates[0].observations).toBe(4);
  });
});

describe("livePositionEstimate — metin ve sınırlar", () => {
  it("panel özeti konumu ve belirsizliği birlikte yazar; yoksa sebep yazar", () => {
    const out = run(sequence(0.2, 10), { unit: "frame", cellSizeM: 0.5 });
    const text = livePositionSummaryText(out.estimates, { reason: out.reason, unit: "frame" });
    expect(text).toContain("konum tahmini");
    expect(text).toContain("belirsizlik");
    expect(text).toContain("çerçeveye göre");
    expect(livePositionSummaryText([], { reason: "tespit yok" })).toContain("konum tahmini: yok — tespit yok");
  });

  it("her iz için ayrı satır: kimlik, tür, x/y, derinlik, belirsizlik, güven", () => {
    const out = run(sequence(0.1, 8, { truth: [2.5, -3.5] }), { unit: "m", cellSizeM: 0.25 });
    const row = livePositionRowText(out.estimates[0], { unit: "m" });
    expect(row).toContain("t1");
    expect(row).toContain("METAL");
    expect(row).toContain("x 2,");
    expect(row).toContain("y -3,");
    expect(row).toContain("z 2 m");
    expect(row).toContain("±");
    expect(row).toContain("güven %");
    expect(row).toContain("8 ölçüm");
    expect(row).toContain("çerçeveye göre");
    expect(livePositionRowText({ ok: false, reason: "ölçüm yok" })).toContain("konum: yok — ölçüm yok");
  });

  it("mutlak konum iddiası varsayımlarda açıkça reddedilir", () => {
    expect(POSITION_ASSUMPTIONS.join(" ")).toContain("GÖRELİ");
    expect(POSITION_ASSUMPTIONS.join(" ")).toContain("mutlak çıpa/BLE RSSI yok");
  });
});
