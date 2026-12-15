import { describe, expect, it } from "vitest";
import { runTrailProbe } from "./trackGapSmoothingProbe.mjs";

const enabled = process.env.VOTEX_TRAIL_AUDIT === "1";

describe.skipIf(!enabled)("iz boşluğu ölçümü", () => {
  it("sentetik doğrulamayı koşar ve raporu yazar", async () => {
    const result = runTrailProbe();
    // Sentetik bilinen yörüngede köprü hatası 0 (düz çizgi, sabit hız).
    expect(result.synthetic.straight.maxError).toBe(0);
    expect(result.synthetic.straight.bridges).toBe(2);
    expect(result.synthetic.wide.bridges).toBe(0);
    expect(result.synthetic.wide.breaks).toBe(1);
    expect(result.synthetic.ellipses.square.rx).toBe(32);
    expect(result.synthetic.ellipses.wide.ry).toBe(32);
    expect(result.synthetic.ellipses.wide.rx).toBe(16);
    expect(result.synthetic.ellipses.missing.ok).toBe(false);
    expect(result.reportPath.endsWith("bindirme-izi.md")).toBe(true);
    expect(result.records.length).toBe(result.files);
  }, 180000);
});
