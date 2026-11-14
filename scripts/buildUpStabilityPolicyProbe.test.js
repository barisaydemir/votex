/**
 * buildUpStabilityPolicyProbe.test.js — politika matrisi sözleşmesi + opt-in
 * gerçek kayıt koşumu.
 *
 *   VOTEX_BUILD_UP_POLICY_AUDIT=1 npx vitest run scripts/buildUpStabilityPolicyProbe.test.js
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  REPORT_PATH,
  runBuildUpStabilityPolicyProbe,
  runPolicyMatrix,
} from "./buildUpStabilityPolicyProbe.mjs";
import { STABILITY_POLICIES } from "../ui/live/buildUpStabilityPolicy.js";

const RUN = process.env.VOTEX_BUILD_UP_POLICY_AUDIT === "1";
const proposal = (overrides = {}) => ({ x: 2, z: 3, widthM: 2, lengthM: 2, ...overrides });

describe("politika matrisi sözleşmesi", () => {
  it("üretim politikası ilk sıradadır ve kimlikler benzersizdir", () => {
    expect(STABILITY_POLICIES[0].id).toContain("2/2");
    expect(new Set(STABILITY_POLICIES.map((policy) => policy.id)).size)
      .toBe(STABILITY_POLICIES.length);
  });

  it("aynı dizide toleranslı politika daha çok gösterir", () => {
    const rows = runPolicyMatrix([{
      file: "sentetik.bin",
      analysis: [
        { index: 1, proposals: [proposal()], stepM: 0.5 },
        { index: 2, proposals: [], stepM: 0.5 },
        { index: 3, proposals: [proposal()], stepM: 0.5 },
      ],
      slices: [{ index: 1, proposals: [proposal()], stepM: 0.5 }],
    }]);
    const production = rows.find((row) => row.policy.id === STABILITY_POLICIES[0].id);
    const tolerant = rows.find((row) => row.policy.id === STABILITY_POLICIES[1].id);
    expect(production.analysis.visible).toBe(0);
    expect(tolerant.analysis.visible).toBe(1);
  });
});

describe.skipIf(!RUN)("politika matrisi — gerçek kayıt koşumu", () => {
  it("tüm politikaları aynı replay dizilerinde ölçer ve raporu yazar", () => {
    const result = runBuildUpStabilityPolicyProbe({
      limit: Number(process.env.VOTEX_BUILD_UP_LIMIT || 0),
      dir: process.env.VOTEX_RECORD_DIR || undefined,
      turns: Number(process.env.VOTEX_REPLAY_TURNS || 6),
      segments: Number(process.env.VOTEX_REPLAY_SEGMENTS || 6),
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.measured, "hiçbir kayıt ölçülemedi").toBeGreaterThan(0);
    expect(result.reportPath).toBe(REPORT_PATH);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.rows).toHaveLength(STABILITY_POLICIES.length);
    expect(result.rows[0].analysis.filtered + result.rows[0].analysis.visible)
      .toBe(result.rows[0].analysis.raw);
  }, 600_000);
});
