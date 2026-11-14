/**
 * buildUpReplayProbe.test.js — replay sondasının sözleşmesi ve opt-in gerçek
 * kayıt koşumu.
 *
 *   VOTEX_BUILD_UP_REPLAY_AUDIT=1 npx vitest run scripts/buildUpReplayProbe.test.js
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  REPORT_PATH,
  auditSteps,
  prefixSizes,
  runBuildUpReplayProbe,
  scanSlices,
} from "./buildUpReplayProbe.mjs";
import { createBuildUpStabilityGate } from "../ui/live/buildUpStability.js";

const RUN = process.env.VOTEX_BUILD_UP_REPLAY_AUDIT === "1";
const proposal = (overrides = {}) => ({ x: 2, z: 3, widthM: 2, lengthM: 2, ...overrides });

describe("replay sözleşmesi", () => {
  it("önekler son tam boyla biter ve tekrar etmez", () => {
    expect(prefixSizes(100, 6)).toEqual([17, 34, 51, 68, 85, 100]);
    expect(prefixSizes(0, 6)).toEqual([]);
    expect(prefixSizes(4, 6)).toEqual([1, 2, 3, 4]);
  });

  it("tarama dilimleri 4 noktadan küçük parçayı atar", () => {
    const slices = scanSlices(Array.from({ length: 24 }, (_, i) => ({ x: i })), 6);
    expect(slices).toHaveLength(6);
    expect(slices.every((slice) => slice.points.length >= 4)).toBe(true);
    expect(scanSlices([{ x: 0 }, { x: 1 }], 2)).toEqual([]);
  });

  it("auditSteps ham/gösterilen ve sonraki adım vekillerini ayırır", () => {
    const gate = createBuildUpStabilityGate();
    const audit = auditSteps([
      { proposals: [proposal()], stepM: 0.5 },
      { proposals: [proposal()], stepM: 0.5 },
      { proposals: [], stepM: 0.5 },
    ], gate);
    expect(audit.raw).toBe(2);
    expect(audit.visible).toBe(1);
    expect(audit.pending).toBe(1);
    expect(audit.filtered).toBe(1);
    expect(audit.stableReference).toBe(1);
    expect(audit.hiddenStable).toBe(1);
    expect(audit.shownTransient).toBe(1);
  });
});

describe.skipIf(!RUN)("replay — gerçek kayıt koşumu", () => {
  it("kayıtları iki replay setinde ölçer ve raporu yazar", () => {
    const result = runBuildUpReplayProbe({
      limit: Number(process.env.VOTEX_BUILD_UP_LIMIT || 0),
      dir: process.env.VOTEX_RECORD_DIR || undefined,
      turns: Number(process.env.VOTEX_REPLAY_TURNS || 6),
      segments: Number(process.env.VOTEX_REPLAY_SEGMENTS || 6),
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.measured, "hiçbir kayıt ölçülemedi").toBeGreaterThan(0);
    expect(result.reportPath).toBe(REPORT_PATH);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.analysis.raw).toBeGreaterThanOrEqual(0);
    expect(result.slices.raw).toBeGreaterThanOrEqual(0);
  }, 600_000);
});
