import { describe, expect, it } from "vitest";

import {
  bandOf,
  matchCells,
  median,
  pct,
  readTurnDepth,
  runDepthStabilityProbe,
} from "./depthStabilityProbe.mjs";

const enabled = process.env.VOTEX_DEPTH_STABILITY_AUDIT === "1";

describe("derinlik kararlılığı sondası (saf parçalar)", () => {
  it("bant sınırları depthAnalysis ile aynı (3 m · 10 m)", () => {
    expect(bandOf(2.99)).toBe("sığ");
    expect(bandOf(3)).toBe("orta");
    expect(bandOf(9.99)).toBe("orta");
    expect(bandOf(10)).toBe("derin");
    expect(bandOf(null)).toBe("yok");
  });

  it("medyan ve yüzdelik tek değerde ve boşta çalışır", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([])).toBeNull();
    expect(pct([10, 20, 30], 0.5)).toBe(20);
    expect(pct([], 0.5)).toBeNull();
  });

  it("aynı hücreleri 1 m içinde eşleştirir, dışını eşleştirmez", () => {
    const a = [{ x: 0, y: 0 }, { x: 10, y: 10 }];
    const b = [{ x: 0.4, y: 0 }, { x: 20, y: 20 }];
    expect(matchCells(a, b, 1).length).toBe(1);
  });

  it("bir hücre iki kez eşleşmez", () => {
    const a = [{ x: 0, y: 0 }, { x: 0.2, y: 0 }];
    const b = [{ x: 0.1, y: 0 }];
    expect(matchCells(a, b, 1).length).toBe(1);
  });

  it("yayılım çarpanını hücrenin ham alanından okur (düzeltilmiş sinyalden DEĞİL)", () => {
    const grid = [
      { gx: 0, gy: 0, x: 0, y: 0, magnetic: 100, spreadFactor: 2, depth: 14 },
      { gx: 1, gy: 0, x: 1, y: 0, magnetic: 100, spreadFactor: 1, depth: 7 },
    ];
    const cells = readTurnDepth(grid);
    expect(cells[0].spread).toBeCloseTo(2, 5);
    expect(cells[1].spread).toBeCloseTo(1, 5);
  });

  it("3×3 medyanı tam sayı sayım zıplamasını tek hücreye hapseder", () => {
    // Merkez 1,0 · komşuları 2,0 → medyan 2,0; tek hücre zıplaması bölgeyi çevirmez.
    const grid = [];
    for (let gy = 0; gy < 3; gy += 1) {
      for (let gx = 0; gx < 3; gx += 1) {
        const centre = gx === 1 && gy === 1;
        grid.push({
          gx, gy, x: gx, y: gy, magnetic: centre ? 100 : 400,
          spreadFactor: centre ? 1 : 2,
          depthBySignal: 7, depth: centre ? 7 : 14,
        });
      }
    }
    const cells = readTurnDepth(grid);
    const centre = cells.find((c) => c.gx === 1 && c.gy === 1);
    expect(centre.spread).toBeCloseTo(1, 5);
    expect(centre.depthB).toBeCloseTo(14, 5);
    expect(centre.depthC).toBeCloseTo(14, 5);
  });
});

describe.skipIf(!enabled)("derinlik kararlılığı — gerçek kayıtlar", () => {
  it("kaymayı ölçer, adayları karşılaştırır ve rapora yazar", () => {
    const result = runDepthStabilityProbe({
      limit: Number(process.env.VOTEX_DEPTH_ROWS) || 80,
      turns: Number(process.env.VOTEX_DEPTH_TURNS) || 4,
    });
    console.log(result.text);
    expect(result.records).toBeGreaterThan(0);
    expect(result.pairs).toBeGreaterThan(0);
    expect(result.text).toContain("SINIR");
  }, 900000);
});
