import { describe, expect, it } from "vitest";

import {
  ABSOLUTE_CUTS_M,
  depthBand,
  matchDepthPoints,
  matchTurnDetections,
  runDepthAbsoluteProbe,
} from "./depthGateAbsoluteProbe.mjs";

const enabled = process.env.VOTEX_DEPTH_ABSOLUTE_AUDIT === "1";

describe("derinlik kapısı — mutlak kesim sondası (saf parçalar)", () => {
  it("bantlar depthAnalysis sınırlarını kullanır (3 m · 10 m)", () => {
    expect(depthBand(0.5)).toBe("sığ (<3 m)");
    expect(depthBand(2.99)).toBe("sığ (<3 m)");
    expect(depthBand(3)).toBe("orta (3–10 m)");
    expect(depthBand(9.99)).toBe("orta (3–10 m)");
    expect(depthBand(10)).toBe("derin (≥10 m)");
    expect(depthBand(null)).toBe("yok");
  });

  it("aday kesimler üretim eşiği DEĞİL: yalnız ölçüm listesi ve artan", () => {
    expect(ABSOLUTE_CUTS_M.length).toBeGreaterThan(3);
    expect([...ABSOLUTE_CUTS_M].sort((a, b) => a - b)).toEqual([...ABSOLUTE_CUTS_M]);
  });

  it("aynı tespiti 1 hücre adımı içinde eşleştirir, uzak olanı eşleştirmez", () => {
    const first = [{ x: 0, z: 0, widthM: 1, lengthM: 1 }];
    const near = [{ x: 0.3, z: 0, widthM: 1.1, lengthM: 1 }];
    const far = [{ x: 5, z: 0, widthM: 1, lengthM: 1 }];
    expect(matchTurnDetections(first, near, 0.5).length).toBe(1);
    expect(matchTurnDetections(first, far, 0.5).length).toBe(0);
  });

  it("ölçü oranı 1,5'i geçen kutuyu eşleştirmez", () => {
    const first = [{ x: 0, z: 0, widthM: 1, lengthM: 1 }];
    const bigger = [{ x: 0, z: 0, widthM: 3, lengthM: 1 }];
    expect(matchTurnDetections(first, bigger, 0.5).length).toBe(0);
  });

  it("aynı yerdeki derinlik hücresini eşleştirir, 1 m dışını eşleştirmez", () => {
    const first = [{ x: 0, y: 0, depth: 14 }, { x: 10, y: 10, depth: 4 }];
    const second = [{ x: 0.4, y: 0.4, depth: 14 }, { x: 20, y: 20, depth: 9 }];
    expect(matchDepthPoints(first, second, 1)).toEqual([0]);
  });

  it("bir tespit iki kez eşleşmez", () => {
    const first = [
      { x: 0, z: 0, widthM: 1, lengthM: 1 },
      { x: 0.2, z: 0, widthM: 1, lengthM: 1 },
    ];
    const second = [{ x: 0.1, z: 0, widthM: 1, lengthM: 1 }];
    expect(matchTurnDetections(first, second, 0.5).length).toBe(1);
  });
});

describe.skipIf(!enabled)("derinlik kapısı — gerçek kayıtlar", () => {
  it("mutlak kesim gerekip gerekmediğini ölçer ve rapora yazar", () => {
    const result = runDepthAbsoluteProbe({
      limit: Number(process.env.VOTEX_DEPTH_ROWS) || 150,
      turns: Number(process.env.VOTEX_DEPTH_TURNS) || 4,
    });
    console.log(result.text);
    expect(result.records).toBeGreaterThan(0);
    expect(result.text).toContain("eşik DEĞİŞTİRİLMEDİ");
    expect(result.text).toContain("Referans kayması tünel derinlik kapısını değiştiriyor mu?");
    expect(result.refShiftStats.compared).toBeGreaterThan(0);
  }, 900000);
});
