/**
 * liveTrackProbe.test.js — iz sürekliliği sondasının sözleşmesi (opt-in koşum).
 *
 * Sözleşme testleri her zaman koşar; gerçek kayıt süpürmesi YALNIZ
 * `VOTEX_TRACK_AUDIT=1` ve `npx vitest run scripts/liveTrackProbe.test.js` ile
 * koşar (üretim modülleri JSON içe aktarır; düz `node` çalışmaz).
 */
import { describe, expect, it } from "vitest";

import {
  TRACK_MODES,
  probeRuns,
  summariseContinuity,
  trackingRowText,
} from "./liveTrackProbe.mjs";

const det = (x, z = 0) => ({
  type: "metal",
  sign: 1,
  x,
  z,
  widthM: 1,
  lengthM: 1,
  depth: 2,
  depthKnown: true,
  magnetic: 900,
});
const frame = (...detections) => ({ detections, stepM: 0.5 });

describe("probeRuns — kimlik alanı kullanmadan süreklilik", () => {
  it("aynı yerdeki hedefi tek iz sayar", () => {
    const runs = probeRuns([frame(det(0)), frame(det(0.1)), frame(det(0.2))]);
    expect(runs).toHaveLength(1);
    expect(runs[0].appearances).toBe(3);
    expect(runs[0].gaps).toEqual([]);
  });

  it("tek kare boşluğu gap olarak sayar, hedefi iki iz yapmaz", () => {
    const runs = probeRuns([frame(det(0)), frame(), frame(det(0.1))]);
    expect(runs).toHaveLength(1);
    expect(runs[0].appearances).toBe(2);
    expect(runs[0].gaps).toEqual([1]);
    expect(summariseContinuity(runs, { frames: 3, counts: [1, 0, 1] }).oneFrameGaps).toBe(1);
  });

  it("uzak/zıt kutup yeni izdir; bir karelik yeni hedef tek görünüşlüdür", () => {
    const runs = probeRuns([frame(det(0)), frame(det(0.1), det(5)), frame()]);
    expect(runs).toHaveLength(2);
    const out = summariseContinuity(runs, { frames: 3, counts: [1, 2, 0] });
    expect(out.ids).toBe(2);
    expect(out.oneShotShare).toBe(50);
    expect(out.oneFrameGaps).toBe(0);
  });
});

describe("summariseContinuity — ölçüler", () => {
  it("ömür ve sayı oynaklığını hesaplar", () => {
    const runs = [
      { appearances: 2, first: 0, last: 1, gaps: [] },
      { appearances: 2, first: 1, last: 3, gaps: [1] },
    ];
    const out = summariseContinuity(runs, { frames: 4, counts: [1, 3, 2, 1] });
    expect(out.ids).toBe(2);
    expect(out.lifeMedian).toBe(2.5);
    expect(out.oneFrameGaps).toBe(1);
    expect(out.oneFrameGapsPer100).toBe(25);
    expect(out.countVolatility).toBeGreaterThan(0);
    expect(out.detectionsRange).toEqual([1, 3]);
  });

  it("ölçüm yoksa pay uydurmaz", () => {
    const out = summariseContinuity([], { frames: 0, counts: [] });
    expect(out.ids).toBe(0);
    expect(out.oneShotShare).toBeNull();
    expect(out.lifeMedian).toBeNull();
    expect(out.countVolatility).toBeNull();
  });
});

describe("sonda sözleşmesi", () => {
  it("üç mod sabittir ve satır metni ÖLÇÜLEMEDİ diyebilir", () => {
    expect(TRACK_MODES).toEqual(["snapshot", "ledger", "track"]);
    expect(trackingRowText({ name: "x.bin", mode: "track", summary: { frames: 0 } })).toContain("ÖLÇÜLEMEDİ");
  });
});

const runAudit = process.env.VOTEX_TRACK_AUDIT === "1";

describe.runIf(runAudit)("gerçek kayıt süpürmesi (opt-in)", () => {
  it("üç modda ölçer ve önce/sonra raporunu yazar", async () => {
    const { runTrackProbe } = await import("./liveTrackProbe.mjs");
    const out = runTrackProbe();
    if (out.error) {
      console.log(`ÖLÇÜLEMEDİ: ${out.error}`);
      expect(out.reportPath).toBeNull();
      return;
    }
    expect(out.pooled.map((row) => row.mode)).toEqual([...TRACK_MODES]);
    for (const row of out.pooled) {
      expect(row.frames).toBeGreaterThan(0);
      expect(row.ids).toBeGreaterThanOrEqual(0);
    }
    expect(out.reportPath).toContain("tespit-takip.md");
  }, 600_000);
});
