/**
 * metalsInVoidProbe.test.js — özet hesabı + opt-in gerçek koşum.
 *
 * Düz koşumda yalnız SAF özet ölçülür (dosya/ağ gerekmez). Gerçek kayıt koşumu
 * `VOTEX_METALS_VOID_AUDIT=1` ile açılır (üretim modülleri JSON içe aktarır —
 * Vite gerekir).
 */
import { describe, expect, it } from "vitest";
import {
  METALS_IN_VOID_SENSITIVITIES,
  runMetalsInVoidProbe,
  summariseMetalsInVoid,
} from "./metalsInVoidProbe.mjs";

describe("summariseMetalsInVoid", () => {
  it("içindeki metal sayısını biçime göre toplar, hatalı koşumu dışlar", () => {
    const summary = summariseMetalsInVoid([
      { name: "a.bin", sensitivity: 50, metals: 4, inside: 2, bodies: 1, metalGroups: 1, byShape: { tunnel: 2 } },
      { name: "a.bin", sensitivity: 65, metals: 5, inside: 1, bodies: 1, metalGroups: 0, byShape: { grave: 1 } },
      { name: "b.bin", sensitivity: 50, error: "satır yok" },
    ]);
    expect(summary.runs).toBe(2);
    expect(summary.records).toBe(1);
    expect(summary.metals).toBe(9);
    expect(summary.inside).toBe(3);
    expect(summary.recordsWithInside).toBe(1);
    expect(summary.byShape).toEqual({ tunnel: 2, grave: 1 });
    expect(summary.insideShare).toBe(0.333);
  });

  it("metal yoksa oran null kalır (0'a bölme yok)", () => {
    const summary = summariseMetalsInVoid([{ name: "a.bin", metals: 0, inside: 0 }]);
    expect(summary.insideShare).toBe(null);
    expect(summary.recordsWithInside).toBe(0);
  });

  it("duyarlılık kademeleri beş noktadır", () => {
    expect([...METALS_IN_VOID_SENSITIVITIES]).toEqual([20, 35, 50, 65, 80]);
  });
});

const enabled = process.env.VOTEX_METALS_VOID_AUDIT === "1";
describe.skipIf(!enabled)("gerçek kayıt koşumu (opt-in)", () => {
  it("kayıtları ölçer ve rapor yazar", () => {
    const result = runMetalsInVoidProbe();
    if (result.error) {
      console.log(`⏭️ ${result.error}`);
      return;
    }
    expect(result.summary.runs).toBeGreaterThan(0);
    // Rapor yolu yapılandırılabilir (`VOTEX_METALS_VOID_REPORT`); uzantı ve
    // ad sözleşmesi ölçülür, sabit dosya adı değil.
    expect(result.reportPath).toMatch(/metal-bosluk[^\\/]*\.md$/);
  }, 120_000);
});
