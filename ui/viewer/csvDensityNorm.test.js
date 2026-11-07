import { describe, expect, it } from "vitest";

import {
  MIN_SURROGATES,
  seededShuffle,
  surrogateExcess,
  zText,
} from "./csvDensityNorm.js";

const totals = (chambers, tunnels, metals) => ({ chambers, tunnels, metals });

describe("surrogateExcess — vekil dağılımına göre aşım", () => {
  it("ortalama/sapma/aşım/z sayılardan hesaplanır", () => {
    const out = surrogateExcess(totals(10, 2, 4), [
      totals(2, 0, 1),
      totals(4, 1, 0),
      totals(3, 1, 2),
    ]);
    expect(out.measured).toBe(true);
    expect(out.samples).toBe(3);
    // chambers: [2,4,3] → mean 3, sd √(2/3) ≈ 0,816
    expect(out.mean.chambers).toBeCloseTo(3, 6);
    expect(out.sd.chambers).toBeCloseTo(Math.sqrt(2 / 3), 6);
    expect(out.excess.chambers).toBeCloseTo(7, 6);
    expect(out.z.chambers).toBeCloseTo(7 / Math.sqrt(2 / 3), 6);
    // Tünel: [0,1,1] → mean 2/3
    expect(out.mean.tunnels).toBeCloseTo(2 / 3, 6);
    expect(out.excess.tunnels).toBeCloseTo(2 - 2 / 3, 6);
  });

  it("toplam aşım ve toplam z tutarlı", () => {
    const out = surrogateExcess(totals(10, 2, 4), [
      totals(2, 0, 1),
      totals(4, 1, 0),
      totals(3, 1, 2),
    ]);
    expect(out.total.real).toBe(16);
    expect(out.total.mean).toBeCloseTo(14 / 3, 6);
    expect(out.total.excess).toBeCloseTo(16 - 14 / 3, 6);
    expect(out.total.z).toBeGreaterThan(1);
  });

  it("vekil sabitse sd 0 → z null (sonsuz z yazılmaz), aşım yine yazılır", () => {
    const out = surrogateExcess(totals(5, 0, 0), [
      totals(1, 0, 0),
      totals(1, 0, 0),
      totals(1, 0, 0),
    ]);
    expect(out.sd.chambers).toBe(0);
    expect(out.z.chambers).toBeNull();
    expect(out.total.z).toBeNull();
    expect(out.excess.chambers).toBe(4);
  });

  it("yetersiz vekilde hüküm verilmez (ölçülmedi + sebep)", () => {
    const out = surrogateExcess(totals(5, 0, 0), [totals(1, 0, 0), totals(1, 0, 0)]);
    expect(out.measured).toBe(false);
    expect(out.reason).toContain(`${MIN_SURROGATES}`);
    expect(out.total.z).toBeNull();
  });

  it("boş/bozuk değerler sıfır sayılır (NaN yayılmaz)", () => {
    const out = surrogateExcess({ chambers: null, tunnels: "3", metals: undefined }, [
      { chambers: 1, tunnels: null, metals: 2 },
      { chambers: 2, tunnels: 1, metals: 1 },
      { chambers: 3, tunnels: 2, metals: 0 },
    ]);
    expect(out.real.chambers).toBe(0);
    expect(out.real.tunnels).toBe(3);
    expect(Number.isFinite(out.mean.metals)).toBe(true);
  });

  it("gerçek vekilden büyükse z pozitif, küçükse negatif", () => {
    const surr = [totals(3, 0, 0), totals(4, 0, 0), totals(5, 0, 0)];
    expect(surrogateExcess(totals(9, 0, 0), surr).total.z).toBeGreaterThan(0);
    expect(surrogateExcess(totals(0, 0, 0), surr).total.z).toBeLessThan(0);
  });
});

describe("zText ve tohumlu karıştırma", () => {
  it("z metni tek ondalık, Türkçe virgül; ölçülmeyen açıkça yazılır", () => {
    expect(zText(4.24)).toBe("z 4,2");
    expect(zText(-0.04)).toBe("z 0");
    expect(zText(12.6)).toBe("z 13");
    expect(zText(null)).toBe("z ölçülmedi");
    expect(zText(undefined)).toBe("z ölçülmedi");
  });

  it("karıştırma deterministik ve aynı çokluğu korur", () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = seededShuffle(values, 42);
    const b = seededShuffle(values, 42);
    expect(a).toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual(values);
    expect(seededShuffle(values, 43)).not.toEqual(a);
    expect(values).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); // girdi değişmez
  });
});
