/**
 * liveTargetPositionProbe.test.js — konum kestirim sondasının sözleşmesi.
 *
 * Sözleşme testleri her zaman koşar; gerçek kayıt süpürmesi YALNIZ
 * `VOTEX_POSITION_AUDIT=1` ve `npx vitest run scripts/liveTargetPositionProbe.test.js`
 * ile koşar (üretim modülleri JSON içe aktarır; düz `node` çalışmaz).
 */
import { describe, expect, it } from "vitest";

import {
  POSITION_INTERVAL_MS,
  positionRowText,
  summarisePositionFrames,
} from "./liveTargetPositionProbe.mjs";

describe("summarisePositionFrames — kare muhasebesi", () => {
  it("üretilen/üretilemeyen kareyi ve belirsizlik aralığını sayar", () => {
    const tracks = new Map([
      ["t1", { first: { x: 0, y: 0, observations: 3 }, last: { x: 0.4, y: 0.3, observations: 8 } }],
      ["t2", { first: { x: 2, y: 2, observations: 3 }, last: { x: 2, y: 2, observations: 3 } }],
    ]);
    const out = summarisePositionFrames([
      { count: 1, uncertainties: [0.2], reason: "", trackIds: ["t1"] },
      { count: 0, uncertainties: [], reason: "yeterli ölçüm yok", trackIds: [] },
      { count: 2, uncertainties: [0.4, 0.8], reason: "", trackIds: ["t1", "t2"] },
      { count: 0, uncertainties: [], reason: "yeterli ölçüm yok", trackIds: [] },
    ], tracks);
    expect(out.frames).toBe(4);
    expect(out.estimatedFrames).toBe(2);
    expect(out.noEstimateFrames).toBe(2);
    expect(out.estimateCoverage).toBe(50);
    expect(out.estimates).toBe(3);
    expect(out.uniqueTracks).toBe(2);
    expect(out.uncertaintyMin).toBe(0.2);
    expect(out.uncertaintyMedian).toBe(0.4);
    expect(out.uncertaintyMax).toBe(0.8);
    expect(out.noEstimateReasons["yeterli ölçüm yok"]).toBe(2);
    // yalnız gerçekten ilerleyen iz (t1) erken-son çiftine girer.
    expect(out.convergencePairs).toBe(1);
    expect(out.convergenceMedian).toBe(0.5);
  });

  it("ölçüm yoksa pay/aralık uydurmaz", () => {
    const out = summarisePositionFrames([], new Map());
    expect(out.frames).toBe(0);
    expect(out.estimateCoverage).toBeNull();
    expect(out.uncertaintyMin).toBeNull();
    expect(out.convergenceMedian).toBeNull();
  });
});

describe("sonda sözleşmesi", () => {
  it("aralık üretim varsayılanıdır; satır ÖLÇÜLEMEDİ diyebilir", () => {
    expect(POSITION_INTERVAL_MS).toBe(2500);
    expect(positionRowText({ name: "x.bin", error: "kayıt yok" })).toContain("ÖLÇÜLEMEDİ");
    expect(positionRowText({
      name: "x.bin",
      summary: {
        frames: 3,
        estimatedFrames: 2,
        noEstimateFrames: 1,
        estimateCoverage: 66.7,
        uniqueTracks: 1,
        estimates: 2,
        uncertaintyMin: 0.2,
        uncertaintyMedian: 0.3,
        uncertaintyMax: 0.4,
        convergenceMedian: 0.1,
      },
    })).toContain("konum");
  });
});

const runAudit = process.env.VOTEX_POSITION_AUDIT === "1";

describe.runIf(runAudit)("gerçek kayıt süpürmesi (opt-in)", () => {
  it("üç kayıtta konum kestirimini ölçer ve raporu yazar", async () => {
    const { runPositionProbe } = await import("./liveTargetPositionProbe.mjs");
    const out = runPositionProbe();
    if (out.error) {
      console.log(`ÖLÇÜLEMEDİ: ${out.error}`);
      expect(out.reportPath).toBeNull();
      return;
    }
    expect(out.totalFrames).toBeGreaterThan(0);
    expect(out.totalEstimated + out.totalMissing).toBe(out.totalFrames);
    expect(out.reportPath).toContain("konum-tahmini.md");
  }, 600_000);
});
