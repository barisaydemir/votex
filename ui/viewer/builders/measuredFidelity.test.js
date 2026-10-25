import { describe, expect, it } from "vitest";
import {
  resolveTunnelSegmentLength,
  tunnelDrawDims,
} from "./tunnel.js";
import { resolveTerrainNoiseAmplitude } from "../ground.js";
import {
  MAX_UNCERTAINTY_SCALE,
  energyRingScaleOf,
  signalEnvelopeOf,
  tunnelEnvelopeOf,
  uncertaintyHeightScaleOf,
  uncertaintyScaleOf,
} from "../legacy3dEngine.js";
import { ALARM_CORE_SCALE, ALARM_MARKER_MIN_R, alarmMarkerRadius, createAlarmSphere } from "../metalAlarm.js";

describe("measured tunnel dimensions", () => {
  it("uses the measured width without enlarging small tunnels", () => {
    const dims = tunnelDrawDims({ floorM: 1, crownM: 0.3, hM: 0.8, wM: 0.35, vertExag: 1, len: 6 });
    expect(dims.widthDraw).toBe(0.35);
    expect(dims.heightDraw).toBeCloseTo(0.8, 6);
    expect(dims.isShortTunnel).toBe(false);
  });

  it("does not stretch a short tunnel to a minimum length", () => {
    const seg = resolveTunnelSegmentLength({ x: 0, z: 0 }, { x: 0.2, z: 0 });
    expect(seg.len).toBeCloseTo(0.2, 6);
    expect(seg.p1.x).toBeCloseTo(0.2, 6);
  });

  it("gives only zero-length segments a minimum visible extent", () => {
    const seg = resolveTunnelSegmentLength({ x: 1, z: 1 }, { x: 1, z: 1 });
    expect(seg.len).toBeCloseTo(0.45, 6);
  });

  it("marks low aspect tunnels as short without changing their size", () => {
    const dims = tunnelDrawDims({ floorM: 1, crownM: 0.3, hM: 2, wM: 2, vertExag: 1, len: 1 });
    expect(dims.isShortTunnel).toBe(true);
    expect(dims.widthDraw).toBe(2);
    expect(dims.heightDraw).toBeCloseTo(2, 6);
  });

  it("places the tunnel at its measured depth", () => {
    const dims = tunnelDrawDims({ floorM: 3, crownM: 0.5, hM: 2.5, wM: 2, vertExag: 1, len: 8 });
    expect(dims.floorY).toBeCloseTo(-3, 6);
  });
});

describe("synthetic terrain relief default", () => {
  it("is off unless explicitly requested", () => {
    expect(resolveTerrainNoiseAmplitude({}, 1)).toBe(0);
    expect(resolveTerrainNoiseAmplitude({ terrainNoise: false }, 1)).toBe(0);
    expect(resolveTerrainNoiseAmplitude({ terrainNoiseAmplitudeM: 0 }, 1)).toBe(0);
  });

  it("can be re-enabled explicitly with a flag or a positive amplitude", () => {
    expect(resolveTerrainNoiseAmplitude({ terrainNoise: true }, 1)).toBeGreaterThan(0);
    expect(resolveTerrainNoiseAmplitude({ terrainNoiseAmplitudeM: 0.09 }, 1)).toBe(0.09);
    expect(resolveTerrainNoiseAmplitude({ terrain_noise: true }, 1)).toBeGreaterThan(0);
  });
});

describe("uncertainty shell stays inside the measured body", () => {
  it("never exceeds the 1.15 linear cap, even at zero confidence", () => {
    for (const confidence of [0, 0.1, 0.2, 0.5, 0.75, 1]) {
      expect(uncertaintyScaleOf(confidence)).toBeLessThanOrEqual(MAX_UNCERTAINTY_SCALE);
      expect(uncertaintyHeightScaleOf(confidence)).toBeLessThanOrEqual(1.04);
    }
    expect(MAX_UNCERTAINTY_SCALE).toBe(1.15);
  });

  it("still grows as confidence drops", () => {
    expect(uncertaintyScaleOf(0.2)).toBeGreaterThan(uncertaintyScaleOf(0.9));
    expect(uncertaintyHeightScaleOf(0.2)).toBeGreaterThan(uncertaintyHeightScaleOf(0.9));
  });
});

describe("legacy tunnel envelope uses measured dimensions", () => {
  it("does not stretch a short tunnel or widen a narrow one", () => {
    const env = tunnelEnvelopeOf({ width: 1.2, length: 0.7, heightM: 1.26 });
    expect(env.width).toBe(1.2);
    expect(env.length).toBe(0.7);
    expect(env.height).toBe(1.26);
  });

  it("keeps a zero-size shape drawable without inflating it", () => {
    const env = tunnelEnvelopeOf({ width: 0, length: 0, heightM: 0 });
    expect(env.width).toBe(0.05);
    expect(env.length).toBe(0.05);
    expect(env.height).toBe(0.05);
  });
});

describe("surface energy ring scale", () => {
  it("tracks the measured footprint instead of a large floor", () => {
    expect(energyRingScaleOf(2, 4)).toEqual([1, 2]);
    const [tinyX, tinyZ] = energyRingScaleOf(0.2, 0.2);
    expect(tinyX).toBeCloseTo(0.1, 6);
    expect(tinyZ).toBeCloseTo(0.1, 6);
  });

  it("never magnifies a sub-resolution target beyond 0.05 half-width", () => {
    expect(energyRingScaleOf(0.01, 0.01)).toEqual([0.05, 0.05]);
  });
});

describe("signal envelope stays close to the measured body", () => {
  it("caps the non-metal envelope at 1.15x of the measured half-extent", () => {
    const env = signalEnvelopeOf({ kind: "anomaly", strength: 20, confidence: 1 });
    const worst = env.intensity * env.confidence * env.outer;
    expect(worst).toBeLessThanOrEqual(1.25);
  });

  it("keeps metal unscaled", () => {
    expect(signalEnvelopeOf({ kind: "metal", strength: 5, confidence: 0.1 })).toEqual({
      intensity: 1,
      confidence: 1,
      outer: 1,
      inner: 1,
    });
  });
});

describe("metal alarm marker follows the measured size", () => {
  it("scales with the metal footprint", () => {
    expect(alarmMarkerRadius(0.4, 0.4)).toBeCloseTo(0.2, 6);
    expect(alarmMarkerRadius(2, 1)).toBeCloseTo(0.5, 6);
  });

  it("never shrinks below the visibility floor", () => {
    expect(alarmMarkerRadius(0.05, 0.05)).toBe(ALARM_MARKER_MIN_R);
    expect(alarmMarkerRadius(undefined, undefined)).toBe(ALARM_MARKER_MIN_R);
  });

  it("shrinks the red balloon: smaller floor and 60% core", () => {
    expect(ALARM_MARKER_MIN_R).toBeCloseTo(0.07, 6);
    expect(ALARM_CORE_SCALE).toBeCloseTo(0.6, 6);

    const r = alarmMarkerRadius(1, 1); // 0.5 ölçülen yarıçap
    const group = createAlarmSphere(r);
    const core = group.getObjectByName("alarmCore");
    expect(core.geometry.parameters.radius).toBeCloseTo(r * 0.6, 6);
    expect(core.geometry.parameters.radius).toBeLessThan(r);
  });
});
