import { describe, expect, it } from "vitest";

import { blockShuffle, measure } from "./verticalBlockControlProbe.mjs";

const RUN = process.env.VOTEX_VERTICAL_BLOCK_CONTROL === "1";

describe("blok içi karıştırma — kural", () => {
  it("her blok yalnız kendi değerlerini taşır (değer kümesi korunur)", () => {
    const cells = [];
    for (let gy = 0; gy < 6; gy += 1) {
      for (let gx = 0; gx < 6; gx += 1) cells.push({ gx, gy, magnetic: gx * 10 + gy });
    }
    const shuffled = blockShuffle(cells, 3);
    const same = (list) => list.map((cell) => cell.magnetic).sort((a, b) => a - b).join(",");
    expect(same(shuffled)).toBe(same(cells));
    const blockOf = (cell) => `${Math.floor(cell.gx / 3)},${Math.floor(cell.gy / 3)}`;
    const valueBlock = new Map(cells.map((cell) => [cell.magnetic, blockOf(cell)]));
    for (const cell of shuffled) expect(blockOf(cell)).toBe(valueBlock.get(cell.magnetic));
  });

  it("aynı girdi aynı çıktıyı verir (deterministik)", () => {
    const cells = Array.from({ length: 16 }, (_, i) => ({ gx: i % 4, gy: Math.floor(i / 4), magnetic: i * 3 }));
    expect(blockShuffle(cells, 2)).toEqual(blockShuffle(cells, 2));
  });
});

describe.skipIf(!RUN)("dikey metal — blok içi karıştırma kontrolü", () => {
  it("gerçek ↔ blok kontrolü dikey gövde sayılarını karşılaştırır", () => {
    const result = measure(Number(process.env.VOTEX_VERTICAL_DIAG_ROWS || 40));
    console.log(JSON.stringify(result, null, 2));
    expect(result.records).toBeGreaterThan(0);
    expect(result.table.find((row) => row.variant === "gerçek").columns).toBeGreaterThan(0);
  }, 900_000);
});
