import { describe, expect, it } from "vitest";
import {
  appendTrailEstimates,
  bridgeTrail,
  createTrailSmoother,
  trailText,
  TRAIL_MAX_GAP_PASSES,
} from "../trackGapSmoothing.js";

const estimate = (id, x, y, extra = {}) => ({
  ok: true,
  trackId: id,
  x,
  y,
  confidence: 0.8,
  observations: 4,
  ...extra,
});

const point = (pass, x, y) => ({ pass, x, y });

describe("appendTrailEstimates", () => {
  it("boş durumda tur saymaz ve iz açmaz", () => {
    const state = createTrailSmoother();
    const out = appendTrailEstimates(state, []);
    expect(out.state.pass).toBe(1);
    expect(out.tracks).toBe(0);
    expect(out.updated).toBe(0);
  });

  it("yalnız ÖLÇÜLEN kestirimi iz geçmişine yazar; geçersizi saymaz", () => {
    let state = createTrailSmoother();
    state = appendTrailEstimates(state, [
      estimate("t1", 1, 2),
      { ok: false, trackId: "t2", x: 3, y: 4 },
      { ok: true, x: 5, y: 6 },
      estimate("t3", null, 7),
    ]).state;
    expect(Object.keys(state.tracks)).toEqual(["t1"]);
    expect(state.tracks.t1.points).toEqual([{ x: 1, y: 2, pass: 1 }]);
    const out = appendTrailEstimates(state, [estimate("t1", 2, 3)]);
    expect(out.state.tracks.t1.points.map((p) => p.pass)).toEqual([1, 2]);
    expect(out.skipped).toBe(0);
  });

  it("aynı turda ikinci çağrıda noktayı İKİ KEZ yazmaz", () => {
    const state = {
      version: 1,
      pass: 5,
      tracks: { t1: { id: "t1", points: [{ x: 9, y: 9, pass: 6 }] } },
    };
    const out = appendTrailEstimates(state, [estimate("t1", 2, 2)]);
    expect(out.state.pass).toBe(6);
    expect(out.state.tracks.t1.points).toEqual([{ x: 9, y: 9, pass: 6 }]);
    expect(out.updated).toBe(0);
  });

  it("nokta sayısını sınırlar (en yeni tutulur)", () => {
    let state = createTrailSmoother();
    for (let pass = 0; pass < 8; pass += 1) {
      state = appendTrailEstimates(state, [estimate("t1", pass, 0)], { maxPoints: 4 }).state;
    }
    expect(state.tracks.t1.points.map((p) => p.pass)).toEqual([5, 6, 7, 8]);
  });
});

describe("bridgeTrail", () => {
  it("düz çizgide boşluğu TAM köprüler (hata 0)", () => {
    // Sabit hız: x = 0,5 × tur; 3. ve 4. turlar ölçülmemiş.
    const trail = bridgeTrail([point(1, 0, 0), point(2, 1, 0), point(5, 2.5, 0)]);
    expect(trail.bridges).toBe(2);
    expect(trail.breaks).toBe(0);
    const filled = trail.points.filter((p) => p.bridged);
    expect(filled).toEqual([
      { x: 1.5, y: 0, pass: 3, bridged: true, breakBefore: false },
      { x: 2, y: 0, pass: 4, bridged: true, breakBefore: false },
    ]);
  });

  it("sınırı aşan boşlukta köprü kurmaz, segmenti böler", () => {
    const trail = bridgeTrail([point(1, 0, 0), point(1 + TRAIL_MAX_GAP_PASSES + 2, 5, 0)]);
    expect(trail.bridges).toBe(0);
    expect(trail.breaks).toBe(1);
    expect(trail.points.filter((p) => p.bridged)).toEqual([]);
    expect(trail.points[1].breakBefore).toBe(true);
  });

  it("ölçülen noktaları değiştirmez ve sıralar", () => {
    const trail = bridgeTrail([point(3, 3, 3), point(1, 1, 1), point(2, 2, 2)]);
    expect(trail.points.map((p) => p.pass)).toEqual([1, 2, 3]);
    expect(trail.points.map((p) => p.x)).toEqual([1, 2, 3]);
    expect(trail.points.every((p) => p.bridged === false)).toBe(true);
    expect(trail.maxGap).toBe(1);
  });

  it("geçersiz girdide nokta uydurmaz", () => {
    const trail = bridgeTrail([null, { x: "a", y: 2, pass: 1 }, point(2, 1, 1)]);
    expect(trail.points).toHaveLength(1);
    expect(trail.points[0]).toEqual({ x: 1, y: 1, pass: 2, bridged: false, breakBefore: false });
  });
});

describe("trailText", () => {
  it("ölçüm/köprü/kesinti sayısını yazar", () => {
    const trail = bridgeTrail([point(1, 0, 0), point(2, 1, 0), point(5, 2.5, 0), point(12, 6, 0)]);
    expect(trailText(trail)).toBe("iz 6 nokta · 4 ölçüm · 2 köprü · 1 kesinti");
  });

  it("iz yoksa boş dize döner", () => {
    expect(trailText(null)).toBe("");
    expect(trailText({ points: [] })).toBe("");
  });
});
