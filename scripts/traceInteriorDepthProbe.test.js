/**
 * traceInteriorDepthProbe.test.js — iz iç derinliği ölçümünün koşucusu.
 *
 * Varsayılan pakette KOŞMAZ (tüm kayıtlar). Ölçümü tazelemek için:
 *   VOTEX_TRACE_DEPTH_AUDIT=1 npx vitest run scripts/traceInteriorDepthProbe.test.js
 * Raporu yazar: reports/canli-sinyal/iz-ic-derinligi.md
 */

import { describe, expect, it } from "vitest";

import { runTraceInteriorDepthProbe } from "./traceInteriorDepthProbe.mjs";

describe("trace interior depth probe", () => {
  it.skipIf(!process.env.VOTEX_TRACE_DEPTH_AUDIT)("gerçek kayıtlarda iz iç derinlik bandı", () => {
    const limit = Number(process.env.VOTEX_BUILDING_ASSEMBLY_ROWS) || null;
    const result = runTraceInteriorDepthProbe({ limit });
    // Değişmezler: bant sayısı iz sayısını aşmaz, pay 0..1, rapor yazılır.
    expect(result.records).toBeGreaterThan(0);
    expect(result.traces).toBeGreaterThan(0);
    expect(result.withBand).toBeLessThanOrEqual(result.traces);
    expect(result.degenerate).toBeLessThanOrEqual(result.traces);
    expect(result.bandShare).toBeGreaterThanOrEqual(0);
    expect(result.bandShare).toBeLessThanOrEqual(1);
    expect(result.report).toContain("İz iç derinliği");
  }, 900_000);
});
