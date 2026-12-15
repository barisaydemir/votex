import { describe, expect, it } from "vitest";

import { main } from "./verticalBodyScreenProbe.mjs";

const RUN = process.env.VOTEX_VERTICAL_SCREEN === "1";

describe.skipIf(!RUN)("dikey gövde — gerçek uygulama ekranı", () => {
  it("gerçek kayıtta sahnede dikey gövde çizer ve sayacı yazar", async () => {
    const result = await main();
    console.log(JSON.stringify({ record: result.record, detections: result.detections, verticalBodies: result.verticalBodies, sub: result.sub, shots: result.shots }, null, 2));
    expect(result.verticalBodies).toBeGreaterThan(0);
    expect(result.ok).toBe(true);
  }, 560_000);
});
