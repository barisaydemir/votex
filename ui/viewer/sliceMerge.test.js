/**
 * sliceMerge.test.js — dilimler arası birleştirme sözleşmesi.
 *
 * Ölçülen sorun: her dilim kendi 2B ızgarasında bağımsız koştuğu için aynı yapı
 * her bantta yeniden sayılıyordu (tek koridor + N dilim → N tünel). Bu testler
 * birleştirmenin sayıyı dilim sayısından BAĞIMSIZ yaptığını ve yanlış
 * birleştirme yapmadığını kilitler.
 */
import { describe, it, expect } from "vitest";
import { analyzeDepthSlices, mergeSliceOccurrences } from "./csvAnalysis.js";

const tunnel = (x, extra = {}) => ({
  coordinateSpace: "meters",
  x0: x - 1,
  y0: 0,
  x1: x + 1,
  y1: 0,
  widthM: 0.5,
  floorFromSurfaceM: 1,
  strength: 0.7,
  ...extra,
});
const chamber = (cx, cy = 0) => ({
  cx,
  cy,
  widthM: 2,
  lengthM: 2,
  topFromSurfaceM: 1,
  bottomFromSurfaceM: 3,
  strength: 0.6,
});
const metal = (cx, cy = 0) => ({ cx, cy, widthM: 0.4, lengthM: 0.4, depthFromSurfaceM: 1, strength: 0.8 });

const slice = (n, { chambers = [], tunnels = [], metals = [] } = {}) => ({
  slice: n,
  yMin: -n,
  yMax: -n + 1,
  count: 10,
  chambers,
  tunnels,
  metals,
});

describe("mergeSliceOccurrences — aynı yapı komşu dilimlerde tek nesne", () => {
  it("üç komşu dilimdeki aynı tünel tek kayda iner ve tekrarı sayar", () => {
    const out = mergeSliceOccurrences([
      slice(1, { tunnels: [tunnel(0)] }),
      slice(2, { tunnels: [tunnel(0)] }),
      slice(3, { tunnels: [tunnel(0)] }),
    ]);
    expect(out.tunnels).toHaveLength(1);
    expect(out.tunnels[0].occurrences).toBe(3);
    expect(out.tunnels[0].slices).toEqual([1, 2, 3]);
    expect(out.tunnels[0].merged).toBe(true);
  });

  it("farklı konumdaki yapılar ayrı kalır", () => {
    const out = mergeSliceOccurrences([
      slice(1, { tunnels: [tunnel(0), tunnel(6)] }),
      slice(2, { tunnels: [tunnel(0), tunnel(6)] }),
    ]);
    expect(out.tunnels).toHaveLength(2);
    expect(out.tunnels.every((t) => t.occurrences === 2)).toBe(true);
  });

  it("komşu olmayan dilim birleşmez (dikeyde ayrı yapı)", () => {
    const out = mergeSliceOccurrences([
      slice(1, { tunnels: [tunnel(0)] }),
      slice(4, { tunnels: [tunnel(0)] }),
    ]);
    expect(out.tunnels).toHaveLength(2);
    expect(out.tunnels[0].occurrences).toBe(1);
  });

  it("aynı bantta aralarında boşluk olan iki yapı birleşmez", () => {
    // Tünel kutuları 2 birim boyunda: x=0 → −1..1, x=3 → 2..4 (1 birim boşluk).
    const out = mergeSliceOccurrences([slice(1, { tunnels: [tunnel(0), tunnel(3)] })]);
    expect(out.tunnels).toHaveLength(2);
    expect(out.tunnels.every((t) => t.occurrences === 1)).toBe(true);
  });

  it("türler birbirine karışmaz (oda ve metal ayrı kovalar)", () => {
    const out = mergeSliceOccurrences([
      slice(1, { chambers: [chamber(0)], metals: [metal(0)] }),
      slice(2, { chambers: [chamber(0)], metals: [metal(0)] }),
    ]);
    expect(out.chambers).toHaveLength(1);
    expect(out.metals).toHaveLength(1);
    expect(out.tunnels).toHaveLength(0);
  });

  it("ölçüsü okunamayan tespit birleştirilmez (kanıt yok)", () => {
    const broken = { strength: 0.5 };
    const out = mergeSliceOccurrences([
      slice(1, { tunnels: [broken] }),
      slice(2, { tunnels: [broken] }),
    ]);
    expect(out.tunnels).toHaveLength(2);
    expect(out.tunnels.every((t) => t.occurrences === 1)).toBe(true);
  });

  it("temsilci EN GÜÇLÜ üyedir ve ölçü ondan gelir", () => {
    const out = mergeSliceOccurrences([
      slice(1, { tunnels: [tunnel(0, { strength: 0.4, widthM: 0.5 })] }),
      slice(2, { tunnels: [tunnel(0, { strength: 0.9, widthM: 0.9 })] }),
    ]);
    expect(out.tunnels).toHaveLength(1);
    expect(out.tunnels[0].strength).toBeCloseTo(0.9, 6);
    expect(out.tunnels[0].widthM).toBeCloseTo(0.9, 6);
    expect(out.tunnels[0].slice).toBe(2);
  });

  it("üye kaynakları (dilim + çip sırası) korunur — rozet bundan okur", () => {
    const out = mergeSliceOccurrences([
      slice(1, { tunnels: [tunnel(6), tunnel(0)] }),
      slice(2, { tunnels: [tunnel(0)] }),
    ]);
    const same = out.tunnels.find((t) => t.occurrences === 2);
    expect(same).toBeTruthy();
    expect(same.members).toEqual([
      { slice: 1, idx: 1 },
      { slice: 2, idx: 0 },
    ]);
    // Tek dilimde görülen tespit rozet almaz: occurrences 1, tek üye.
    const lonely = out.tunnels.find((t) => t.occurrences === 1);
    expect(lonely.members).toHaveLength(1);
    expect(lonely.members[0]).toEqual({ slice: 1, idx: 0 });
  });
});

/** Tek koridor konmuş, tamamı yer altında küçük bir tarama. */
function scanPoints() {
  const pts = [];
  const rows = 70;
  const cols = 48;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = -10 + (c / (cols - 1)) * 10;
      const y = -5 + (r / (rows - 1)) * 6;
      const z = -2 + 1.5 * Math.sin(c / 7);
      let m = 1500 + 30 * Math.sin(x / 2);
      // ince uzun koridor (z'de dar, x'te uzun) → aspect > 2.2
      if (Math.abs(z + 1) < 0.18 && x > -7 && x < -2) m += 700;
      pts.push({ x, y, z, magnetic: m });
    }
  }
  return pts;
}

const OPTS = { poolSizeM: 30, gridRes: 64, threshold: 0.9, minStrength: 0.45 };

describe("analyzeDepthSlices — birleşik sayı dilim sayısından bağımsız", () => {
  const pts = scanPoints();
  const four = analyzeDepthSlices(pts, { ...OPTS, sliceCount: 4 });
  const eight = analyzeDepthSlices(pts, { ...OPTS, sliceCount: 8 });

  it("ham tekrar sayısı dilim sayısıyla büyür", () => {
    expect(four.sliceTotals.tunnels).toBeGreaterThan(0);
    expect(eight.sliceTotals.tunnels).toBeGreaterThan(four.sliceTotals.tunnels);
  });

  it("birleşik sayı iki dilim sayısında AYNI", () => {
    expect(eight.totals).toEqual(four.totals);
    expect(eight.totals.tunnels).toBeGreaterThan(0);
    expect(eight.totals.tunnels).toBeLessThan(eight.sliceTotals.tunnels);
  });

  it("her birleşik kayıt dilim listesi ve tekrar sayısı taşır", () => {
    for (const t of eight.merged.tunnels) {
      expect(Array.isArray(t.slices)).toBe(true);
      expect(t.occurrences).toBeGreaterThan(0);
      expect(t.slices.length).toBe(t.occurrences === 1 ? 1 : t.slices.length);
      expect(t.slices).toContain(t.slice);
    }
  });
});
