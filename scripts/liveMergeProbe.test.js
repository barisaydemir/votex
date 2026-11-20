import { describe, expect, it } from "vitest";

import { runMergeAudit } from "./liveMergeProbe.mjs";

const enabled = process.env.VOTEX_MERGE_AUDIT === "1";

describe.skipIf(!enabled)("nokta birleştirme sondası — gerçek kayıtlar", () => {
  it("gerçek kayıtlarda birleştirme ölçümü üretir", () => {
    const result = runMergeAudit({ limit: Number(process.env.VOTEX_DEPTH_LIMIT) || 3 });
    console.log(result.text);
    expect(result.records.length).toBeGreaterThan(0);
  }, 120000);
});
