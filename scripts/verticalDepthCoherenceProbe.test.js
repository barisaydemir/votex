import { describe, expect, it } from "vitest";

import { depthGridOf, localDepthGap, measure } from "./verticalDepthCoherenceProbe.mjs";

const RUN = process.env.VOTEX_VERTICAL_DEPTH_COHERENCE === "1";

describe("localDepthGap — kural", () => {
  const frame = { widthM: 10, lengthM: 10 };
  const grid = (depthAt) => {
    const cells = [];
    for (let gy = 0; gy < 10; gy += 1) {
      for (let gx = 0; gx < 10; gx += 1) cells.push({ gx, gy, depth: depthAt(gx, gy), depthMeasured: true });
    }
    return cells;
  };

  it("çevre ile aynı derinlik → boşluk 0", () => {
    const gridCells = grid(() => 5);
    const gap = localDepthGap({ x: 0, z: 0, depth: 5 }, gridCells, frame, 10);
    expect(gap.gapM).toBeCloseTo(0, 6);
    expect(gap.ringCells).toBeGreaterThan(2);
  });

  it("çevreden 2 m ayrışan derinlik → boşluk 2", () => {
    const gridCells = grid(() => 5);
    const gap = localDepthGap({ x: 0, z: 0, depth: 7 }, gridCells, frame, 10);
    expect(gap.gapM).toBeCloseTo(2, 6);
  });

  it("halkada ölçülmüş hücre yoksa null (kanıt yok)", () => {
    const gridCells = grid(() => 5).map((cell) => ({ ...cell, depthMeasured: false }));
    expect(localDepthGap({ x: 0, z: 0, depth: 5 }, gridCells, frame, 10)).toBeNull();
  });

  it("derinlik yoksa null", () => {
    expect(localDepthGap({ x: 0, z: 0, depth: null }, grid(() => 5), frame, 10)).toBeNull();
  });

  it("üretim derinlik çağrısı ızgara üretir", () => {
    const cells = [];
    for (let gy = 0; gy < 8; gy += 1) {
      for (let gx = 0; gx < 8; gx += 1) cells.push({ gx, gy, magnetic: 100 + gx * 5 + gy * 3 });
    }
    const { depthGrid } = depthGridOf(cells, { widthM: 8, lengthM: 8 }, 8);
    expect(depthGrid.length).toBe(cells.length);
    expect(depthGrid[0].depth).toBeGreaterThanOrEqual(0);
  });
});

describe.skipIf(!RUN)("dikey metal — yerel derinlik tutarlılığı (40 kayıt)", () => {
  it("gerçek ↔ blok kontrolleri derinlik boşluğunu karşılaştırır", () => {
    const result = measure(Number(process.env.VOTEX_VERTICAL_DIAG_ROWS || 40));
    console.log(JSON.stringify(result, null, 2));
    expect(result.records).toBeGreaterThan(0);
    expect(result.table[0].measured).toBeGreaterThan(0);
  }, 900_000);
});
