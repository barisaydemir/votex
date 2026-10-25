import { describe, it, expect } from "vitest";
import {
  SYMMETRY_AXIS_MIN,
  SYMMETRY_MIN_CELLS,
  SYMMETRY_MIN_COLUMNS,
  clusterSymmetry,
  symmetryPercent,
} from "../clusterSymmetry.js";

/**
 * Bitmap → ızgara. `#` düşük bölge (base + dip), `.` zemin.
 * `ramp` verilirse düşük bölgenin derinliği soldan sağa artar (eğimli tavan).
 */
function gridFrom(rows, { base = 500, dip = -220, ramp = false } = {}) {
  const cells = [];
  const height = rows.length;
  const width = Math.max(...rows.map((row) => row.length));
  for (let gy = 0; gy < height; gy += 1) {
    for (let gx = 0; gx < width; gx += 1) {
      const low = rows[gy][gx] === "#";
      let magnetic = base;
      if (low) {
        const t = ramp ? gx / Math.max(1, width - 1) : 1;
        magnetic = base + dip * (0.35 + 0.65 * t);
      }
      cells.push({ gx, gy, x: (gx + 0.5) / width, y: (gy + 0.5) / height, magnetic });
    }
  }
  return cells;
}

function clusterOf(cells, { sign = -1 } = {}) {
  const members = cells.filter((cell) => (sign < 0 ? cell.magnetic < 500 : cell.magnetic > 500));
  return { sign, cells: members, area: members.length };
}

const STATS = { mean: 500, std: 80 };

// 11 × 11 sahada 7 hücrelik bölge: güvenilir ölçü için yeterli sütun (≥5).
const SYMMETRIC = [
  "...........",
  "..#######..",
  "..#######..",
  "..#######..",
  "..#######..",
  "..#######..",
  "..#######..",
  "..#######..",
  "...........",
  "...........",
  "...........",
];

describe("clusterSymmetry — biçim simetrisi", () => {
  it("simetrik düşük tam simetrik ölçülür ve GÜVENİLİR sayılır (oda kanıtı)", () => {
    const cells = gridFrom(SYMMETRIC);
    const sym = clusterSymmetry({ cluster: clusterOf(cells), grid: cells, stats: STATS });
    expect(sym.measured).toBe(true);
    expect(sym.reliable).toBe(true);
    expect(sym.columns).toBeGreaterThanOrEqual(SYMMETRY_MIN_COLUMNS);
    expect(sym.symX).toBeCloseTo(1, 5);
    expect(sym.symY).toBeCloseTo(1, 5);
    expect(sym.symmetryMin).toBeCloseTo(1, 5);
  });

  it("tek yana kayan (eğimli) düşük TEK eksende asimetrik ölçülür", () => {
    const cells = gridFrom(SYMMETRIC, { ramp: true });
    const sym = clusterSymmetry({ cluster: clusterOf(cells), grid: cells, stats: STATS });
    expect(sym.reliable).toBe(true);
    // Eğim x boyunca: x profili asimetrik, y profili simetrik kalır.
    expect(sym.symX).toBeLessThan(SYMMETRY_AXIS_MIN);
    expect(sym.symY).toBeCloseTo(1, 5);
    expect(sym.symmetryMin).toBe(sym.symX);
    // Ortalama, simetrik eksen yüzünden yüksek kalır — karar EN KÖTÜ eksenden.
    expect(sym.symmetry).toBeGreaterThan(sym.symmetryMin);
  });

  it("L biçimli (çentikli) düşük İKİ eksende asimetrik ölçülür", () => {
    // Yatay kol 7 hücre, dikey kol 7; köşegen simetrik bir L İDDİA ETMEZ
    // (profili aynalanır) — kol ağırlıkları farklı olmalı.
    const cells = gridFrom([
      "...........",
      "..#######..",
      "..#######..",
      "..###......",
      "..###......",
      "..###......",
      "..###......",
      "..###......",
      "...........",
      "...........",
      "...........",
    ]);
    const sym = clusterSymmetry({ cluster: clusterOf(cells), grid: cells, stats: STATS });
    expect(sym.reliable).toBe(true);
    expect(sym.symX).toBeLessThan(SYMMETRY_AXIS_MIN);
    expect(sym.symY).toBeLessThan(SYMMETRY_AXIS_MIN);
    expect(sym.symmetryMin).toBeLessThan(SYMMETRY_AXIS_MIN);
  });

  it("KABA bölgede simetri ölçülür ama GÜVENİLİR sayılmaz (sınıf değişmez)", () => {
    // 3 hücrelik bölge: 4 sütunun altında — gürültü simetrik/eğimli ayrımını
    // kapatıyor (ölçüldü), bu yüzden karar için yeterli değil.
    const cells = gridFrom([
      ".....",
      ".###.",
      ".###.",
      ".###.",
      ".....",
    ], { ramp: true });
    const sym = clusterSymmetry({ cluster: clusterOf(cells), grid: cells, stats: STATS });
    expect(sym.measured).toBe(true);
    expect(sym.reliable).toBe(false);
    expect(sym.columns).toBeLessThan(SYMMETRY_MIN_COLUMNS);
    expect(sym.why).toContain("yetersiz çözünürlük");
  });

  it("tek hücrenin simetrisi tanımsızdır (sayı uydurulmaz)", () => {
    const cells = gridFrom([
      "....",
      ".#..",
      "....",
    ]);
    const sym = clusterSymmetry({ cluster: clusterOf(cells), grid: cells, stats: STATS });
    expect(SYMMETRY_MIN_CELLS).toBe(2);
    expect(sym.measured).toBe(false);
    expect(sym.symmetryMin).toBeNull();
    expect(sym.why).toContain("ölçülmedi");
  });

  it("ızgara verilmezse yalnız küme üyelerinden ölçer (bölge yok)", () => {
    const cells = gridFrom(SYMMETRIC);
    const cluster = clusterOf(cells);
    const region = clusterSymmetry({ cluster, grid: cells, stats: STATS });
    const membersOnly = clusterSymmetry({ cluster, stats: STATS });
    expect(region.region).toBe(true);
    expect(membersOnly.region).toBe(false);
    expect(membersOnly.measured).toBe(true);
    // Üyeler dolu bir dikdörtgen: ayna simetrisi tamdır.
    expect(membersOnly.symmetryMin).toBeCloseTo(1, 5);
  });

  it("delikli ızgarada olmayan hücre atlanır, ölçü çökmez", () => {
    const cells = gridFrom(SYMMETRIC).filter((cell) => !(cell.gx === 5 && cell.gy === 4));
    const cluster = { sign: -1, cells: cells.filter((c) => c.magnetic < 500), area: 34 };
    const sym = clusterSymmetry({ cluster, grid: cells, stats: STATS });
    expect(sym.measured).toBe(true);
    expect(Number.isFinite(sym.symmetryMin)).toBe(true);
  });

  it("pozitif bölgede YÜKSEK taraf ölçülür (işaret yönü karışmaz)", () => {
    const cells = [];
    for (let gy = 0; gy < 11; gy += 1) {
      for (let gx = 0; gx < 11; gx += 1) {
        const high = gy >= 2 && gy <= 8 && gx >= 2 && gx <= 8;
        cells.push({ gx, gy, magnetic: high ? 900 : 500 });
      }
    }
    const cluster = clusterOf(cells, { sign: 1 });
    const sym = clusterSymmetry({ cluster, grid: cells, stats: { mean: 500, std: 80 } });
    expect(sym.measured).toBe(true);
    expect(sym.symmetryMin).toBeCloseTo(1, 5);
  });

  it("gerekçe metni iki ekseni birlikte yazar", () => {
    const cells = gridFrom(SYMMETRIC, { ramp: true });
    const sym = clusterSymmetry({ cluster: clusterOf(cells), grid: cells, stats: STATS });
    expect(sym.why).toMatch(/simetri %\d+/);
    expect(sym.why).toMatch(/x %/);
    expect(sym.why).toMatch(/y %/);
    expect(symmetryPercent(0.923)).toBe("92%");
    // `Number(null) === 0` tuzağı: ölçülmemiş simetri "%0" yazılmaz.
    expect(symmetryPercent(null)).toBeNull();
  });
});
