import { describe, expect, it } from "vitest";

import { runDepthBandAudit } from "./liveDepthBandProbe.mjs";

const enabled = process.env.VOTEX_DEPTH_BAND_AUDIT === "1";

describe.skipIf(!enabled)("derinlik bandı sondası — gerçek kayıtlar", () => {
  it("gerçek kayıtlarda derinlik bandı kökeni ölçümü üretir", () => {
    const result = runDepthBandAudit({ limit: Number(process.env.VOTEX_DEPTH_LIMIT) || 3 });
    console.log(result.text);
    expect(result.records.length).toBeGreaterThan(0);
  }, 300000);
});
