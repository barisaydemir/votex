/**
 * wallFragmentProbe.test.js — duvar parçası boyu/yığılma ölçümünün koşucusu.
 *
 * Varsayılan pakette KOŞMAZ (581 kayıt, onlarca saniye). Ölçümü tazelemek için:
 *   VOTEX_WALL_FRAGMENT_AUDIT=1 npx vitest run scripts/wallFragmentProbe.test.js
 * Raporu yazar: reports/canli-bina/duvar-parca-yigilma.md
 */

import { describe, expect, it } from "vitest";

import { runWallFragmentProbe } from "./wallFragmentProbe.mjs";

describe("wall fragment probe", () => {
  it.skipIf(!process.env.VOTEX_WALL_FRAGMENT_AUDIT)("gerçek kayıtlarda parça/yığılma ölçümü", () => {
    const limit = Number(process.env.VOTEX_BUILDING_ASSEMBLY_ROWS) || null;
    const result = runWallFragmentProbe({ limit });
    // Değişmezler: yığılma panel SAYISINI artırmaz (yalnız azaltır), hücre
    // kümesini değiştirmez (uydurma duvar yok) ve üretim aynı kuralı koşar.
    expect(result.records).toBeGreaterThan(0);
    expect(result.productionWalls).toBeLessThanOrEqual(result.rawWalls);
    expect(result.coverageBroken).toBe(0);
    expect(result.productionMismatch).toBe(0);
  }, 900_000);
});
