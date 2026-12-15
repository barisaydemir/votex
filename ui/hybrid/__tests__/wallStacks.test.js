import { describe, expect, it } from "vitest";

import { cellStepMOf, mergeStackedParts } from "../wallStacks.js";

/** Ham koşu (structureParts çıktısıyla aynı alanlar). */
function run(axis, at, from, to) {
  const cells = [];
  for (let k = from; k <= to; k += 1) cells.push(axis === "x" ? [k, at] : [at, k]);
  return {
    axis,
    at,
    from,
    to,
    lengthCells: to - from + 1,
    lengthM: to - from + 1,
    cells,
    depthM: null,
    depthKnown: false,
  };
}

const keysOf = (panel) => panel.cells.map(([gx, gy]) => `${gx},${gy}`).sort();

describe("mergeStackedParts", () => {
  it("aynı 2×2 bloğun dört koşusunu tek panel yapar", () => {
    const raw = [run("x", 0, 0, 1), run("x", 1, 0, 1), run("z", 0, 0, 1), run("z", 1, 0, 1)];
    const out = mergeStackedParts(raw, { stepM: 1 });
    expect(out.walls).toHaveLength(1);
    const panel = out.walls[0];
    expect(panel.kind).toBe("wall");
    expect(panel.lengthCells).toBe(2);
    expect(panel.thicknessCells).toBe(2);
    expect(panel.filledRatio).toBe(1);
    expect(keysOf(panel)).toEqual(["0,0", "0,1", "1,0", "1,1"]);
    expect(out.stacksBeforeDrop).toBe(2);
    expect(out.rawInStacks).toBe(4);
  });

  it("hücre eklemez: panel hücreleri giren hücrelerin birleşimidir", () => {
    const raw = [run("x", 0, 0, 3), run("x", 1, 0, 1)];
    const out = mergeStackedParts(raw);
    const input = new Set([...raw[0].cells, ...raw[1].cells].map(([gx, gy]) => `${gx},${gy}`));
    expect(out.walls).toHaveLength(1);
    for (const key of keysOf(out.walls[0])) expect(input.has(key)).toBe(true);
    // 6 hücre / 4×2 kutu = 0.75: eksik satır ölçülür, doldurulmaz.
    expect(out.walls[0].filledRatio).toBe(0.75);
  });

  it("yalnız örtüşen komşu koşuları birleştirir", () => {
    // Komşu değil (2 hücre aralık).
    expect(mergeStackedParts([run("x", 0, 0, 5), run("x", 3, 0, 5)]).walls).toHaveLength(2);
    // Komşu hat ama örtüşmeyen uzantı.
    expect(mergeStackedParts([run("x", 0, 0, 2), run("x", 1, 4, 6)]).walls).toHaveLength(2);
    // Farklı eksende, hücresi örtüşmeyen blok.
    const cross = mergeStackedParts([run("x", 0, 0, 4), run("z", 9, 0, 4)]);
    expect(cross.walls).toHaveLength(2);
    expect(cross.axisDropped).toBe(0);
  });

  it("uzunluğu eksenin hücre adımından yeniden hesaplar", () => {
    const raw = [run("x", 0, 0, 4), run("x", 1, 0, 4)];
    // Adım yoksa koşunun kendi metresi korunur.
    expect(mergeStackedParts(raw).walls[0].lengthM).toBe(5);
    // 5 hücrelik yığılmış yay × 0.5 m = 2.5 m.
    expect(mergeStackedParts(raw, { stepM: 0.5 }).walls[0].lengthM).toBe(2.5);
  });

  it("adımı eksenden okur (x genişlikten, z uzunluktan)", () => {
    const frame = { widthM: 12, lengthM: 6 };
    expect(cellStepMOf("x", { frame, gridRes: 24 })).toBe(0.5);
    expect(cellStepMOf("z", { frame, gridRes: 24 })).toBe(0.25);
    expect(cellStepMOf("x", { frame: null, gridRes: 24 })).toBeNull();
    expect(cellStepMOf("z", { frame, gridRes: 0 })).toBeNull();
    const steps = (axis) => cellStepMOf(axis, { frame, gridRes: 24 });
    expect(mergeStackedParts([run("x", 0, 0, 3), run("x", 1, 0, 3)], { stepM: steps }).walls[0].lengthM).toBe(2);
    expect(mergeStackedParts([run("z", 0, 0, 3), run("z", 1, 0, 3)], { stepM: steps }).walls[0].lengthM).toBe(1);
  });
});
