/**
 * liveMotionModel.test.js — sınıfa özgü IMM hareket modeli sözleşmesi.
 *
 * Kilitlenenler:
 *   - düz çizgide hareketli model kazanır, hız tur başına doğru çıkar,
 *   - gürültülü sabit noktada duran model kazanır, hız şişmez,
 *   - aynı düz çizgide metalin hareket olasılığı boşluktan YÜKSEK,
 *   - eksik/tekrarlı ölçümde model/hız ÜRETİLMEZ (0 uydurulmaz).
 */
import { describe, expect, it } from "vitest";

import {
  MOTION_MIN_OBSERVATIONS,
  MOTION_MODEL_IDS,
  motionClassOf,
  motionModelLabel,
  motionModelOf,
  motionSpeedUnit,
  liveMotionRowText,
} from "../liveMotionModel.js";

const obs = (x, z, pass, { type = "metal", sign = 1 } = {}) => ({
  x,
  z,
  pass,
  type,
  sign,
  space: "scan",
});

const line = ({ count = 16, step = 0.8, type = "metal", sign = 1 } = {}) => (
  Array.from({ length: count }, (_, index) => obs(index * step, 0, index + 1, { type, sign }))
);

function seeded(seed = 7) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const noise = (rng, scale) => (rng() * 2 - 1) * scale;

describe("liveMotionModel — sınıf ve birim", () => {
  it("metal ve boşluk sınıfı tek kuraldan okunur", () => {
    expect(motionClassOf({ type: "metal" })).toBe("metal");
    expect(motionClassOf({ sign: 1 })).toBe("metal");
    expect(motionClassOf({ type: "void" })).toBe("nonmetal");
    expect(motionClassOf({ type: "chamber", sign: -1 })).toBe("nonmetal");
    expect(motionClassOf({})).toBe("nonmetal");
    expect(MOTION_MODEL_IDS).toEqual(["stationary", "moving"]);
    expect(motionModelLabel("moving")).toBe("hareketli");
    expect(motionModelLabel("stationary")).toBe("duran");
    expect(motionSpeedUnit("scan", "m")).toBe("m/tur");
    expect(motionSpeedUnit("frame", "frame")).toBe("birim/tur");
  });
});

describe("liveMotionModel — bilinen yörünge", () => {
  it("düz çizgide hareketli model kazanır ve hızı doğru çıkarır", () => {
    const motion = motionModelOf(line({ step: 0.8 }), { cellSizeM: 0.25, unit: "m" });
    expect(motion.ok).toBe(true);
    expect(motion.model).toBe("moving");
    expect(motion.movingProbability).toBeGreaterThan(0.8);
    // 0,8 birim/tur: hız aynı birimde ve tur başına.
    expect(motion.speed).toBeGreaterThan(0.6);
    expect(motion.speed).toBeLessThan(1.1);
    expect(motion.speedUnit).toBe("m/tur");
    expect(motion.class).toBe("metal");
    expect(motion.velocity.x).toBeGreaterThan(0.5);
    expect(motion.evidence.observations).toBe(16);
    expect(liveMotionRowText(motion)).toContain("hareket hareketli");
    expect(liveMotionRowText(motion)).toContain("hız");
    expect(liveMotionRowText(motion)).toContain("m/tur");
  });

  it("gürültülü sabit noktada duran model kazanır, hız 0'a yakın kalır", () => {
    const rng = seeded(13);
    const points = Array.from({ length: 20 }, (_, index) => (
      obs(2 + noise(rng, 0.18), -1 + noise(rng, 0.18), index + 1)
    ));
    const motion = motionModelOf(points, { cellSizeM: 0.25, unit: "m" });
    expect(motion.model).toBe("stationary");
    expect(motion.movingProbability).toBeLessThan(0.5);
    expect(motion.speed).toBeLessThan(0.35);
    expect(liveMotionRowText(motion)).toContain("hareket duran");
  });

  it("kısa/gürültülü çizgide metalin hareket olasılığı boşluktan YÜKSEK", () => {
    const rng = seeded(21);
    const short = (type, sign) => Array.from({ length: 5 }, (_, index) => (
      obs(index * 0.5 + noise(rng, 0.22), noise(rng, 0.22), index + 1, { type, sign })
    ));
    const metal = motionModelOf(short("metal", 1), { cellSizeM: 0.25, unit: "m" });
    const nonmetal = motionModelOf(short("void", -1), { cellSizeM: 0.25, unit: "m" });
    expect(metal.movingProbability).toBeGreaterThan(nonmetal.movingProbability);
    expect(metal.evidence.movingPrior).toBeGreaterThan(nonmetal.evidence.movingPrior);
    expect(metal.evidence.process.moving).toBeGreaterThan(nonmetal.evidence.process.moving);
    expect(metal.evidence.class).toBe("metal");
    expect(nonmetal.evidence.class).toBe("nonmetal");
  });

  it("az/tekrarlı ölçümde model ve hız ÜRETİLMEZ", () => {
    expect(motionModelOf([]).ok).toBe(false);
    expect(motionModelOf([]).reason).toContain("yeterli ölçüm yok");
    expect(motionModelOf(line({ count: MOTION_MIN_OBSERVATIONS - 1 })).ok).toBe(false);
    const repeated = [obs(1, 1, 5), obs(2, 1, 5), obs(3, 1, 5), obs(4, 1, 5)];
    const motion = motionModelOf(repeated);
    expect(motion.ok).toBe(false);
    expect(motion.speed).toBe(null);
    expect(liveMotionRowText(motion)).toContain("hareket: yok");
  });
});
