import { describe, expect, it } from "vitest";

import { COUPLING_MIN_ROWS, COUPLING_R2_MIN, couplingCheck } from "./residualNoiseProbe.mjs";

const rowsFrom = (xs, ys) => xs.map((x, i) => {
  const r = new Array(12).fill(0);
  r[8] = x;
  r[9] = ys[i];
  return r;
});

describe("couplingCheck reasons", () => {
  it("sign flip: slope changes sign across slices", () => {
    const xs = Array.from({ length: 400 }, (_, i) => i);
    const ys = xs.map((x, i) => (i < 200 ? x : 400 - x));
    expect(couplingCheck(rowsFrom(xs, ys)).reasons).toContain("eğim dilimler arasında işaret değiştiriyor");
  });

  it("low R²: slopes agree per slice but the whole-file fit explains almost nothing", () => {
    // Her dilimde pozitif eğim, ama y periyodik dişli dalga: tüm kayıt R² ≈ 0
    const xs = Array.from({ length: 400 }, (_, i) => i);
    const ys = xs.map((x) => (x % 20) * 10);
    const check = couplingCheck(rowsFrom(xs, ys));
    expect(check.overallR2).toBeLessThan(COUPLING_R2_MIN);
    expect(check.reasons).toEqual([`R² < ${COUPLING_R2_MIN}`]);
  });

  it("stable file: consistent positive slope with high R² gives no reasons", () => {
    const xs = Array.from({ length: 400 }, (_, i) => i);
    const ys = xs.map((x) => 5 + 0.5 * x);
    expect(couplingCheck(rowsFrom(xs, ys)).reasons).toEqual([]);
  });
});

describe("couplingCheck sample count", () => {
  it("reports the row count and per-slice counts", () => {
    const xs = Array.from({ length: 400 }, (_, i) => i);
    const check = couplingCheck(rowsFrom(xs, xs.map((x) => 5 + 0.5 * x)));
    expect(check.sampleCount).toBe(400);
    expect(check.sliceRows).toEqual([100, 100, 100, 100]);
    expect(check.unreliable).toBe(false);
  });

  it("flags files under COUPLING_MIN_ROWS as unreliable, even when the sign-flip reason fires", () => {
    const n = COUPLING_MIN_ROWS - 1;
    const xs = Array.from({ length: n }, (_, i) => i);
    const ys = xs.map((x, i) => (i < n / 2 ? x : n - x));
    const check = couplingCheck(rowsFrom(xs, ys));
    expect(check.sampleCount).toBe(n);
    expect(check.unreliable).toBe(true);
    expect(check.reasons).toContain("eğim dilimler arasında işaret değiştiriyor");
  });

  it("does not flag a file exactly at COUPLING_MIN_ROWS", () => {
    const xs = Array.from({ length: COUPLING_MIN_ROWS }, (_, i) => i);
    const check = couplingCheck(rowsFrom(xs, xs.map((x) => 5 + 0.5 * x)));
    expect(check.unreliable).toBe(false);
  });
});
