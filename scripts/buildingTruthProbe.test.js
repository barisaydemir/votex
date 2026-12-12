import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  TRUTH,
  edgeDistanceM,
  lowClaims,
  runBuildingTruthProbe,
  structureClaims,
  traces,
  typeCounts,
} from "./buildingTruthProbe.mjs";

const enabled = process.env.VOTEX_BUILDING_TRUTH_AUDIT === "1";
const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const RECORD_DIR = process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings");
const recordCount = (() => {
  try {
    return fs.readdirSync(RECORD_DIR).filter((name) => name.toLowerCase().endsWith(".bin")).length;
  } catch {
    return 0;
  }
})();

describe("bina çizimi — yer gerçeği sondası (saf parçalar)", () => {
  it("sınıf sayımı türleri ayırır, bilinmeyeni `other` sayar", () => {
    const counts = typeCounts([
      { type: "metal" },
      { type: "void" },
      { type: "void" },
      { type: "tunnel" },
      { type: "chamber" },
      { type: "trace" },
      { type: "spread" },
    ]);
    expect(counts).toEqual({ total: 7, metal: 1, tunnel: 1, void: 2, chamber: 1, trace: 1, other: 1 });
  });

  it("boş girdi sıfır sayım verir (uydurma yok)", () => {
    expect(typeCounts([])).toEqual({ total: 0, metal: 0, tunnel: 0, void: 0, chamber: 0, trace: 0, other: 0 });
    expect(typeCounts(null).total).toBe(0);
  });

  it("yer gerçeğinde yalnız metal VAR; boşluk/oda/tünel YANLIŞ iddia", () => {
    expect(TRUTH.expected).toEqual(["metal"]);
    expect(TRUTH.falseClaims).toEqual(["tunnel", "void", "chamber"]);
    expect(TRUTH.trace).toBe("trace");
  });

  it("doğrulanmış yapı iddiaları metal, iz ve diğer sınıfları dışlar", () => {
    const claims = structureClaims([
      { type: "metal" },
      { type: "void" },
      { type: "tunnel" },
      { type: "chamber" },
      { type: "trace" },
      { type: "spread" },
    ]);
    expect(claims.map((det) => det.type)).toEqual(["void", "tunnel", "chamber"]);
    // Geriye dönük ad aynı kümeyi döndürür.
    expect(lowClaims(claims)).toEqual(claims);
  });

  it("manyetik iz YAPI DEĞİL: ayrı listede, yapısal iddiaya girmez", () => {
    const list = [{ type: "trace" }, { type: "trace" }, { type: "tunnel" }];
    expect(traces(list)).toHaveLength(2);
    expect(structureClaims(list)).toHaveLength(1);
  });

  it("kenara uzaklık iki eksenin en küçüğüdür (çerçeve merkezi 0)", () => {
    const frame = { widthM: 10, lengthM: 6 };
    expect(edgeDistanceM({ x: 0, z: 0 }, frame)).toBe(3);
    expect(edgeDistanceM({ x: 4, z: 0 }, frame)).toBe(1);
    expect(edgeDistanceM({ x: 0, z: 2.5 }, frame)).toBe(0.5);
  });

  it("ölçülemeyen kenar uzaklığı null döner", () => {
    expect(edgeDistanceM({ x: null, z: 0 }, { widthM: 10, lengthM: 6 })).toBe(null);
    expect(edgeDistanceM({ x: 0, z: 0 }, { widthM: 0, lengthM: 0 })).toBe(null);
  });
});

/**
 * KİLİT: gerçek kayıtlar varsa üretim zinciri 573 kaydın bitmiş çizimleri
 * üzerinden yeniden ölçülür. Olmayan oda/boşluk/tünel yapı geri gelirse test
 * kırılır. Kayıt klasörü yoksa (başka makine) test atlanır — sahte kayıt yok.
 *
 * Ölçüm: `VOTEX_BUILDING_TRUTH_AUDIT=1` ayrıca raporu yazar.
 */
describe.skipIf(recordCount === 0 || (enabled && process.env.VOTEX_BUILDING_TRUTH_ROWS))(
  "bina çizimi — gerçek kayıt regresyonu",
  () => {
    it("573 kaydın bitmiş çiziminde yapısal iddia yok, iz ve metal var", () => {
      const result = runBuildingTruthProbe();
      console.log(result.text);
      expect(result.usable).toBeGreaterThan(0);
      // Yer gerçeğinde olmayan sınıflar YAPISAL olarak gösterilmez.
      expect(result.types.structural).toBe(0);
      expect(result.types.tunnel).toBe(0);
      expect(result.types.void).toBe(0);
      expect(result.types.chamber).toBe(0);
      expect(result.withStructural).toBe(0);
      // Düşük alan ayak izi kaybolmaz: YAPI değil, "manyetik iz" olarak görünür.
      expect(result.types.trace).toBeGreaterThan(0);
      expect(result.withTrace).toBeGreaterThan(0);
      // Donatı iddiası korunur.
      expect(result.types.metal).toBeGreaterThan(0);
      // Gürültü kuralı: karıştırılmış veri daha fazla yapısal iddia üretmez.
      expect(result.structuralOk).toBe(true);
      expect(result.control.structural).toBeLessThanOrEqual(result.types.structural);
      // Rapor aynı ölçümü yazar (bayat sayı yok).
      expect(result.text).toContain(`| **doğrulanmış yapı iddiası** (tünel+boşluk+oda) | **${result.types.structural}**`);
    }, 900000);
  },
);

describe.skipIf(!enabled)("bina çizimi — rapor koşumu", () => {
  it("isteğe bağlı kayıt sayısıyla ölçer ve Türkçe rapora yazar", () => {
    const result = runBuildingTruthProbe({
      limit: Number(process.env.VOTEX_BUILDING_TRUTH_ROWS) || null,
    });
    console.log(result.text);
    expect(result.usable).toBeGreaterThan(0);
    expect(result.text).toContain("## Hüküm (ölçümden)");
    expect(result.text).toContain("Yapısal iddia");
    expect(result.types.metal + result.types.trace).toBeGreaterThan(0);
  }, 900000);
});
