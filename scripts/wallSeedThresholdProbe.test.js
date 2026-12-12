/**
 * wallSeedThresholdProbe.test.js — tohum eşiği süpürmesinin koşucusu.
 *
 * Varsayılan pakette KOŞMAZ (tüm kayıtlar, dakikalar). Ölçümü tazelemek için:
 *   VOTEX_WALL_SEED_AUDIT=1 npx vitest run scripts/wallSeedThresholdProbe.test.js
 * Raporu yazar: reports/canli-bina/tohum-esigi-parca.md
 */

import { describe, expect, it } from "vitest";

import { runWallSeedThresholdProbe } from "./wallSeedThresholdProbe.mjs";

describe("wall seed threshold probe", () => {
  it.skipIf(!process.env.VOTEX_WALL_SEED_AUDIT)("gerçek kayıtlarda tohum süpürmesi ve karıştırılmış kontrol", () => {
    const limit = Number(process.env.VOTEX_BUILDING_ASSEMBLY_ROWS) || null;
    const result = runWallSeedThresholdProbe({ limit });
    // Değişmezler: sonda üretim tohumunu ve ham koşu sayısını birebir yakalar;
    // üst tohumda kalan parça temel tohumdaki sayıyı aşamaz.
    expect(result.records).toBeGreaterThan(0);
    expect(result.seedMismatch).toBe(0);
    expect(result.rawMismatch).toBe(0);
    expect(result.realShareBase).toBeGreaterThan(0);
    expect(result.survived).toBeLessThanOrEqual(result.baseTwo);
    expect(result.controlSurvived).toBeLessThanOrEqual(result.controlBaseTwo);
  }, 900_000);
});
