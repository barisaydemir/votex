import { describe, expect, it } from "vitest";

import { runBuildingGateProbe } from "./buildingTunnelGateProbe.mjs";

const enabled = process.env.VOTEX_BUILDING_GATE_AUDIT === "1";

describe.skipIf(!enabled)("bina / tünel kapısı sondası — gerçek kayıtlar", () => {
  it("duvar çifti + derinlik ölçümünü üretir", () => {
    const result = runBuildingGateProbe({
      limit: Number(process.env.VOTEX_BUILD_ROWS) || 12,
      sensitivity: Number(process.env.VOTEX_BUILD_SENSITIVITY) || 50,
    });
    console.log(result.text);
    expect(result.summary.records).toBeGreaterThan(0);
  }, 300000);
});
