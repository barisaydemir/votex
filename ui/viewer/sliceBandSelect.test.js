import { describe, expect, it } from "vitest";
import { pointsInBand, reportBand, selectSlicePoints } from "./sliceBandSelect.js";

/**
 * DİLİM SEÇİMİ TEK KAYNAK.
 *
 * Operatör bulgusu: raporda bir dilim seçince 3B/ısı haritası BAŞKA bir dilime
 * geçiyordu. Neden: rapor bantları tüm noktalardan (`undergroundOnly:false`)
 * kurulurken seçim varsayılan yeraltı kapısıyla kuruluyordu; filtre noktaların
 * bir kısmını eleyince aynı NUMARA başka derinliğe düşüyordu. Bu dosya, seçimin
 * raporun ÖLÇÜLEN bandını kullandığını kilitler.
 */

/** Yeraltı filtresinin (x<0&&y<0&&z<0) bir kısmını ELEYECEĞİ noktalar. */
function mixedPoints() {
  const pts = [];
  for (let i = 0; i < 40; i++) {
    // y: 0 → -8 eşit dağılım (yüzey 0, derinlik -8)
    pts.push({ x: -10, y: -(i / 5), z: -10, magnetic: 100 });
    // x POZİTİF: yeraltı kapısı bunları eler → varsayılan bant sınırı kayar
    pts.push({ x: 10, y: -(i / 5), z: 10, magnetic: 100 });
  }
  return pts;
}

/** 4 dilimlik rapor: bant 1 = yüzey (y ∈ [-2, 0]), bant 4 = en derin. */
function fourBandReport() {
  return {
    slices: [
      { slice: 1, count: 20, yMin: -2, yMax: 0 },
      { slice: 2, count: 20, yMin: -4, yMax: -2 },
      { slice: 3, count: 20, yMin: -6, yMax: -4 },
      { slice: 4, count: 20, yMin: -8, yMax: -6 },
    ],
    sliceCount: 4,
  };
}

describe("reportBand — bant sınırı RAPORDAN", () => {
  it("numarayı raporun ölçülen bandına çevirir (1 = yüzey)", () => {
    const rep = fourBandReport();
    expect(reportBand(rep, 1)).toEqual({ slice: 1, yMin: -2, yMax: 0 });
    expect(reportBand(rep, 4)).toEqual({ slice: 4, yMin: -8, yMax: -6 });
  });

  it("0. dilim, aralık dışı ve boş rapor null döner", () => {
    const rep = fourBandReport();
    expect(reportBand(rep, 0)).toBeNull();
    expect(reportBand(rep, 5)).toBeNull();
    expect(reportBand(null, 2)).toBeNull();
    expect(reportBand({}, 2)).toBeNull();
  });

  it("boş band SEÇİM DEĞİLDİR (sliceDepths boş dilimde global sınır verir)", () => {
    const rep = { slices: [{ slice: 1, count: 0, yMin: -99, yMax: 0 }] };
    expect(reportBand(rep, 1)).toBeNull();
  });

  it("bozuk/okunamayan sınır uydurulmaz", () => {
    expect(reportBand({ slices: [{ count: 3, yMin: "", yMax: -2 }] }, 1)).toBeNull();
    expect(reportBand({ slices: [{ count: 3, yMin: null, yMax: null }] }, 1)).toBeNull();
  });
});

describe("pointsInBand — bant üyeliği", () => {
  it("sınırlar dahil, y okunamayan nokta hiçbir banda girmez", () => {
    const pts = [
      { y: 0 }, { y: -2 }, { y: -2.5 }, { y: null }, { y: "abc" }, {},
    ];
    const band = pointsInBand(pts, -2, 0);
    expect(band.count).toBe(2);
    expect(band.yMin).toBe(-2);
    expect(band.yMax).toBe(0);
  });
});

describe("selectSlicePoints — seçim rapor bandını kullanır", () => {
  it("rapor varsa bandı RAPOR verir, varsayılan filtre kaydırmaz", () => {
    const pts = mixedPoints();
    const rep = fourBandReport();
    const picked = selectSlicePoints(pts, 2, 4, { report: rep });
    expect(picked.source).toBe("report");
    expect(picked.yMin).toBe(-4);
    expect(picked.yMax).toBe(-2);
    // Bandın TÜM noktaları (pozitif x'li olanlar dahil) — rapor sayısıyla aynı:
    // y = -2.0 … -4.0 arası 11 basamak × 2 kolon = 22 nokta.
    expect(picked.count).toBe(22);
    for (const p of picked.points) {
      expect(p.y).toBeGreaterThanOrEqual(-4);
      expect(p.y).toBeLessThanOrEqual(-2);
    }
  });

  it("aynı numara varsayılan (filtreli) yolda BAŞKA banda düşerdi", () => {
    const pts = mixedPoints();
    const fallback = selectSlicePoints(pts, 2, 4);
    expect(fallback.source).toBe("slices");
    const fromReport = selectSlicePoints(pts, 2, 4, { report: fourBandReport() });
    // Ölçülen fark: filtreli yolun bandı raporun bandıyla aynı DEĞİL — üst
    // sınır kayar ve pozitif x'li noktalar elenir.
    expect(fallback.yMax).not.toBe(fromReport.yMax);
    expect(fallback.count).toBeLessThan(fromReport.count);
  });

  it("rapor yoksa / bozuksa eski dilim yolu aynen koşar", () => {
    const pts = mixedPoints();
    const noRep = selectSlicePoints(pts, 3, 4);
    expect(noRep.source).toBe("slices");
    expect(noRep.points.length).toBeGreaterThan(0);
    const broken = selectSlicePoints(pts, 3, 4, { report: { slices: [] } });
    expect(broken.source).toBe("slices");
  });

  it("0 = tüm dilimler: rapor bandı okunmaz, filtre yolu kullanılır", () => {
    const pts = mixedPoints();
    const all = selectSlicePoints(pts, 0, 4, { report: fourBandReport() });
    expect(all.source).toBe("slices");
    expect(all.slice).toBe(0);
    expect(all.sliceCount).toBe(4);
  });
});
