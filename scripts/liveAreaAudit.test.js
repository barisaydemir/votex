import { describe, expect, it } from "vitest";
import { auditRecording, newestRecording } from "./liveAreaAudit.mjs";

/**
 * GERÇEK kayıt denetimi (opt-in): `VOTEX_LIVE_AREA_AUDIT=1 npx vitest run
 * scripts/liveAreaAudit.test.js`. Kayıt yoksa test atlanır — sahte veriyle
 * "ölçüldü" denmez.
 */
const enabled = process.env.VOTEX_LIVE_AREA_AUDIT === "1";
const recording = process.env.VOTEX_RECORDING || newestRecording();

describe.skipIf(!enabled || !recording)("canlı alan — gerçek kayıt", () => {
  it("kayıt künyesi, 2B, radar ve nokta bulutu AYNI alanı gösterir", () => {
    const report = auditRecording(recording);
    console.log(JSON.stringify(report, null, 2));
    expect(report.metaDeclaredFrame).toMatchObject({ widthM: 24, lengthM: 15 });
    expect(report.replay.planFrame).toMatchObject({ widthM: 24, lengthM: 15 });
    expect(report.consistency.sameWidth).toBe(true);
    expect(report.consistency.sameLength).toBe(true);
    expect(report.radar.extent).toMatchObject({ widthM: 24, lengthM: 15 });
    // İnce iz: 10,82 × 1,97 — üç görünüm aynı, kamera dejenere değil.
    expect(report.thinTrack.frame).toMatchObject({ widthM: 10.82, lengthM: 1.97 });
    expect(report.thinTrack.radarExtent).toMatchObject({ widthM: 10.82, lengthM: 1.97 });
    expect(report.thinTrack.planFrame).toMatchObject({ widthM: 10.82, lengthM: 1.97 });
  });
});
