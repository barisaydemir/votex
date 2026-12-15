import { describe, expect, it } from "vitest";

import { GRAMMAR_KINDS, runAssemblyProbe } from "./buildingAssemblyProbe.mjs";

/**
 * Opt-in ölçüm: gerçek kayıt klasörü yoksa atlanır (CI'da kayıt yok).
 * Varsayılan koşumda pahalı tarama YAPILMAZ (kapı env değişkeni).
 */
const AUDIT = process.env.VOTEX_BUILDING_ASSEMBLY_AUDIT === "1";
const ROWS = Number(process.env.VOTEX_BUILDING_ASSEMBLY_ROWS || 0) || null;

describe("bina montajı — gerçek kayıt ölçümü", () => {
  it("grammar sözlüğü dört tür taşır", () => {
    expect(GRAMMAR_KINDS).toEqual(["roomPrism", "corridorSweep", "wallPanel", "planRing"]);
  });

  it("sayaçlar tutarlı (opt-in koşum)", { timeout: 900_000 }, () => {
    if (!AUDIT) {
      expect(true).toBe(true);
      return;
    }
    let result;
    try {
      result = runAssemblyProbe({ limit: ROWS });
    } catch (error) {
      // Kayıt klasörü yoksa ölçüm yapılmaz (uydurma sayı yok).
      expect(String(error?.message || error)).toMatch(/recordings|ENOENT|bulunamadı/i);
      return;
    }
    if (!result.usable) {
      expect(result.records).toBe(0);
      return;
    }
    expect(result.usable + result.skipped).toBe(result.records);
    // Kapalı bileşen sayısı dağılımla toplanır.
    const { zero, one, two, three, more } = result.distribution;
    expect(zero + one + two + three + more).toBe(result.usable);
    // Kapalı bileşen = oda prizması; ikisi aynı sayıyı vermeli.
    expect(result.kinds.roomPrism).toBe(result.closedTotal);
    // Ölçülemeyen eksenler null: tarif sayısı kadar duvar kalınlığı null.
    expect(result.specs).toBeGreaterThanOrEqual(result.kinds.roomPrism + result.kinds.corridorSweep);
    // Gürültü kapısı: kontrol gerçek veriden fazla kapalı bileşen üretmemeli.
    expect(result.controlClosed).toBeLessThanOrEqual(result.closedTotal);
  });
});
