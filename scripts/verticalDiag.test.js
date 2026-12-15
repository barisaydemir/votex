import { describe, expect, it } from "vitest";

import { diagnose } from "./verticalDiag.mjs";

const RUN = process.env.VOTEX_VERTICAL_DIAG === "1";

describe.skipIf(!RUN)("dikey gövde teşhisi (gerçek kayıtlar)", () => {
  it("kompakt metal ve kuyu halkası kanıtını sayar", () => {
    const result = diagnose(Number(process.env.VOTEX_VERTICAL_DIAG_ROWS || 40));
    console.log(JSON.stringify(result, null, 2));
    expect(result.records).toBeGreaterThan(0);
    expect(result.errors.length).toBe(0);
  }, 600_000);
});
