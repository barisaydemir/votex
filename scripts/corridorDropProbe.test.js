/**
 * corridorDropProbe.test.js — koridor düşüşü ölçümünün koşucusu.
 *
 * Varsayılan pakette KOŞMAZ (581 kayıt, onlarca saniye):
 *   VOTEX_CORRIDOR_DROP_AUDIT=1 npx vitest run scripts/corridorDropProbe.test.js
 */

import { describe, expect, it } from "vitest";

import { runCorridorDropProbe } from "./corridorDropProbe.mjs";

describe("corridor drop probe", () => {
  it.skipIf(!process.env.VOTEX_CORRIDOR_DROP_AUDIT)("koridor sayısı düşen kayıtlar", () => {
    const limit = Number(process.env.VOTEX_BUILDING_ASSEMBLY_ROWS) || null;
    const result = runCorridorDropProbe({ limit });
    console.log(JSON.stringify({
      records: result.records,
      before: result.before,
      after: result.after,
      outPath: result.outPath,
      dropped: result.dropped.map((record) => ({
        file: record.file,
        before: record.before.counts,
        after: record.after.counts,
        beforePairs: record.before.pairs,
        afterPairs: record.after.pairs,
      })),
      gained: result.gained.map((record) => ({ file: record.file, before: record.before.counts, after: record.after.counts })),
    }, null, 1));
    expect(result.records).toBeGreaterThan(0);
  }, 900_000);
});
