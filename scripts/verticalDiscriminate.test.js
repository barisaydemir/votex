import { describe, expect, it } from "vitest";

import { measure } from "./verticalDiscriminate.mjs";

const RUN = process.env.VOTEX_VERTICAL_DISCRIMINATE === "1";

describe.skipIf(!RUN)("dikey gövde — ayrıştırıcı sinyal arayışı", () => {
  it("gerçek ↔ karıştırılmış kontrol ölçülen alanları karşılaştırır", () => {
    const result = measure(Number(process.env.VOTEX_VERTICAL_DIAG_ROWS || 40));
    console.log(JSON.stringify(result, null, 2));
    expect(result.records).toBeGreaterThan(0);
    expect(result.real).toBeGreaterThan(0);
    expect(result.control).toBeGreaterThan(0);
  }, 600_000);
});
