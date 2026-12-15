import { describe, expect, it } from "vitest";

import {
  bearingConcentration,
  bearingSectors,
  lowCount,
  reportLines,
  runDipolePairingProbe,
  summarise,
} from "./dipolePairingProbe.mjs";

const enabled = process.env.VOTEX_DIPOLE_AUDIT === "1";

describe("dipol eşleştirme sondası (saf parçalar)", () => {
  it("yön toplanması: tek yön R=1, karşıt yönler R=0", () => {
    expect(bearingConcentration([10, 10, 10]).R).toBeCloseTo(1, 6);
    expect(bearingConcentration([0, 180]).R).toBeCloseTo(0, 6);
    expect(bearingConcentration([]).R).toBeNull();
  });

  it("sekiz dilim sayımı 0° çevresini tek dilimde toplar", () => {
    expect(bearingSectors([350, 10, 90, 180])).toEqual([2, 0, 1, 0, 1, 0, 0, 0]);
  });

  it("negatif sayımı yalnız işarete bakar", () => {
    expect(lowCount([{ sign: -1 }, { sign: 1 }, { sign: -1 }])).toBe(2);
  });

  it("özet ve rapor satırları kayıt yokken de kurulur", () => {
    const summary = summarise([]);
    const text = reportLines(summary).join("\n");
    expect(text).toContain("Dipol eşleştirme");
    expect(text).toContain("Sınırlar");
  });
});

describe.skipIf(!enabled)("dipol eşleştirme — gerçek kayıt ölçümü", () => {
  it("kayıtları iki kez koşar ve raporu yazar", () => {
    const rows = Number(process.env.VOTEX_DIPOLE_ROWS) || null;
    const { summary } = runDipolePairingProbe({ limit: rows });
    expect(summary.usable).toBeGreaterThan(0);
    // Eşleştirme negatif tespiti ARTIRAMAZ.
    expect(summary.real.lowOn).toBeLessThanOrEqual(summary.real.lowOff);
  }, 900_000);
});
