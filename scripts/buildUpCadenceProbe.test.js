import { describe, expect, it } from "vitest";

import {
  CADENCE_INTERVALS,
  CADENCE_POLICIES,
  REPORT_PATH,
  runBuildUpCadenceProbe,
} from "./buildUpCadenceProbe.mjs";

describe("kadans-farkında buildUp replay sözleşmesi", () => {
  it("aralıklar üretim seçenekleriyle birebir", () => {
    expect(CADENCE_INTERVALS).toEqual([1000, 2500, 5000]);
  });

  it("üretim kapısı ve iki aday politika var", () => {
    expect(CADENCE_POLICIES.map((item) => item.id)).toEqual([
      "2/2 · üretim",
      "2/3 · bir boşluk",
      "3/4 · iki boşluk",
    ]);
    expect(CADENCE_POLICIES[0].policy).toBeNull();
  });

  it("rapor yolu canlı-inşa altındadır", () => {
    expect(REPORT_PATH.replace(/\\/g, "/")).toContain("/reports/canli-insa/kadans-replay.md");
  });
});

// Gerçek kayıt okuma pahalıdır; yalnız açık çağrıda koşar.
describe.skipIf(process.env.VOTEX_BUILD_UP_CADENCE_AUDIT !== "1")("gerçek kayıtlarla kadans ölçümü", () => {
  it("mevcut kayıtları ölçer ve rapor yazar", async () => {
    const result = await runBuildUpCadenceProbe({
      limit: Number(process.env.VOTEX_BUILD_UP_CADENCE_LIMIT || 0),
      seconds: Number(process.env.VOTEX_BUILD_UP_CADENCE_SECONDS || 30),
    });
    expect(result.reportPath).toBe(REPORT_PATH);
    expect(result.files).toBeGreaterThan(0);
    expect(result.measured).toBeGreaterThan(0);
    expect(result.summary).toHaveLength(3);
  }, 600_000);
});
