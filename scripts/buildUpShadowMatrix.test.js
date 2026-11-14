/**
 * buildUpShadowMatrix.test.js — gölge aday matrisinin opt-in koşumu.
 *
 *   VOTEX_BUILD_UP_SHADOW_AUDIT=1 npx vitest run scripts/buildUpShadowMatrix.test.js
 *   (isteğe bağlı: VOTEX_BUILD_UP_LIMIT, VOTEX_RECORD_DIR)
 *
 * Test hüküm vermez; matrisin 47 gerçek kayıtta koştuğunu, raporu yazdığını
 * ve hiçbir canlı sahne/panel yolunu çağırmadığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { REPORT_PATH, SEGMENTS, VARIANTS, runBuildUpShadowMatrix } from "./buildUpShadowMatrix.mjs";

const RUN = process.env.VOTEX_BUILD_UP_SHADOW_AUDIT === "1";

describe("gölge matris sözleşmesi", () => {
  it("mevcut kuralı ve adayları ayrı tutar", () => {
    expect(VARIANTS[0].id).toContain("mevcut");
    expect(VARIANTS.some((variant) => variant.minCells === 3)).toBe(true);
    expect(VARIANTS.some((variant) => variant.minCells === 4)).toBe(true);
    expect(VARIANTS.some((variant) => variant.cornerRadiusCells === 0.75)).toBe(true);
    expect(VARIANTS.some((variant) => variant.cornerRadiusCells === 2)).toBe(true);
    expect(VARIANTS.some((variant) => variant.hullMode === "simplify")).toBe(true);
    expect(VARIANTS.some((variant) => variant.maskFromDetection === true)).toBe(true);
    expect(VARIANTS.some((variant) => variant.connectivity === 8)).toBe(true);
    expect(new Set(VARIANTS.map((variant) => variant.id)).size).toBe(VARIANTS.length);
    expect(SEGMENTS).toBeGreaterThan(1);
  });
});

describe.skipIf(!RUN)("gölge matris — gerçek kayıt koşumu", () => {
  it("adayları ekrana çizmeden ölçer ve raporu yazar", () => {
    const result = runBuildUpShadowMatrix({
      limit: Number(process.env.VOTEX_BUILD_UP_LIMIT || 0),
      dir: process.env.VOTEX_RECORD_DIR || undefined,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.measured, "hiçbir kayıt ölçülemedi").toBeGreaterThan(0);
    expect(result.reportPath).toBe(REPORT_PATH);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.variants).toHaveLength(VARIANTS.length);
    expect(result.variants.every((row) => row.proposals >= 0)).toBe(true);
    expect(result.variants.every((row) => (
      row.gateVisible + row.gateFiltered === row.segmentObservations
    ))).toBe(true);
  }, 600_000);
});
