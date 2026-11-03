import { describe, expect, it } from "vitest";
import { slicesFromStructures } from "./csvAnalysis.js";

/**
 * DİLİM RAPORU = 3B TARAMASININ YAPILARI (ikinci sınıflandırıcı YOK).
 *
 * Operatör bulgusu: "3B 2D veriyor burada yok" — haritada oda/boşluk/metal
 * görünürken SCAN raporu yalnız tünel listeliyordu; çünkü rapor ayrı bir
 * bağlı-bileşen sınıflandırıcısı koşuyor ve seyrek taramada her bölge ince sırt
 * olup "tünel" çıkıyordu.
 *
 * Kilitlenenler:
 *  - Her yapı TAM BİR dilime düşer; sayı = yapı sayısı (uydurma/eleme yok).
 *  - Dilim = yapının DERİNLİĞİ (oda: top/bottom ortası, tünel: taban, metal: derinlik).
 *  - Pozitif metre derinliği, negatif bantlara (y<0) çevrilir.
 *  - Derinliği okunamayan yapı yer TAHMİNİ almaz; `unplaced` sayılır.
 *  - Sahne yapıları tek bantta görünür: tekrar rozeti (×N) üretilmez.
 */

/** 15 × 15 m, 8 dilimlik derinlik ızgarası (y negatif = aşağı). */
function gridPoints() {
  const pts = [];
  for (let i = 0; i < 30; i++) {
    for (let j = 0; j < 30; j++) {
      for (let k = 0; k < 8; k++) {
        pts.push({ x: -14 + i, y: -0.5 - k * 1.1, z: -14 + j, magnetic: 100 });
      }
    }
  }
  return pts;
}

const structures = {
  chambers: [
    { cx: -6, cy: -9, topFromSurfaceM: 5.3, bottomFromSurfaceM: 5.7, widthM: 2.4, lengthM: 2.2, kind: "chamber" },
    { cx: -11, cy: -4, topFromSurfaceM: 7.5, bottomFromSurfaceM: 7.9, widthM: 3.0, lengthM: 2.6, kind: "chamber" },
  ],
  tunnels: [
    { x0: -13, y0: -7, x1: -2, y1: -7, floorFromSurfaceM: 2.4, widthM: 0.8 },
  ],
  metals: [
    { cx: -8, cy: -6, depthFromSurfaceM: 4.4, widthM: 1.2, lengthM: 1.0 },
    { cx: -3, cy: -12, depthFromSurfaceM: 6.6, widthM: 0.9, lengthM: 0.8 },
  ],
};

describe("slicesFromStructures — 3B yapıları dilim raporuna", () => {
  it("her yapı bir dilime düşer ve toplamlar yapı sayısına eşittir", () => {
    const rep = slicesFromStructures(structures, gridPoints(), { sliceCount: 8 });
    expect(rep.source).toBe("scene");
    expect(rep.unplaced).toBe(0);
    expect(rep.slices).toHaveLength(8);
    expect(rep.totals).toEqual({ chambers: 2, tunnels: 1, metals: 2 });
    // Aynı yapı iki dilimde görünmez.
    const perSlice = rep.slices.reduce(
      (a, s) => a + s.chambers.length + s.tunnels.length + s.metals.length,
      0,
    );
    expect(perSlice).toBe(5);
  });

  it("dilim yapının DERİNLİĞİNDEN seçilir (oda ortası, tünel tabanı, metal derinliği)", () => {
    const rep = slicesFromStructures(structures, gridPoints(), { sliceCount: 8 });
    const find = (kind, key, value) => {
      const field = { chamber: "chambers", tunnel: "tunnels", metal: "metals" }[kind];
      for (const s of rep.slices) {
        for (const det of s[field]) if (Number(det[key]) === value) return s;
      }
      return null;
    };
    // Bantlar y = -0,5 … -8,2 aralığını 8'e böler (~0,96 m). 1. dilim en sığ;
    // 4,4 m derinlik → 5. bant, 6,6 m → 7. bant (sınırlar sliceDepths'ten).
    expect(find("metal", "depthFromSurfaceM", 4.4).slice).toBe(5); // -4,4
    expect(find("metal", "depthFromSurfaceM", 6.6).slice).toBe(7); // -6,6
    // Bant sınırları ÖRNEK derinliklerinden gelir (sliceDepths): -2,4 m en yakın
    // örnek -2,7 m olan 3. banda düşer — 2,4 m'lik örnek noktası yok.
    expect(find("tunnel", "floorFromSurfaceM", 2.4).slice).toBe(3); // -2,4
    // Oda: (5,3 + 5,7) / 2 = 5,5 → 6. bant
    expect(find("chamber", "topFromSurfaceM", 5.3).slice).toBe(6);
  });

  it("derinliği okunamayan yapı yer TAHMİNİ almaz, sayılır", () => {
    const rep = slicesFromStructures(
      { chambers: [{ cx: 1, cy: 1 }], tunnels: [], metals: [{ cx: 2, cy: 2 }, { cx: 3, cy: 3, depthFromSurfaceM: 3 }] },
      gridPoints(),
      { sliceCount: 4 },
    );
    expect(rep.unplaced).toBe(2);
    expect(rep.totals).toEqual({ chambers: 0, tunnels: 0, metals: 1 });
    expect(rep.reason).toContain("derinliği okunamadı");
  });

  it("küçük derinlik bant kenarına düşse de en yakın banda yazılır (uydurma dilim yok)", () => {
    // 99 m derinlik bantların dışında: en yakın banda (en derin) düşer.
    const rep = slicesFromStructures(
      { chambers: [], tunnels: [], metals: [{ cx: 0, cy: 0, depthFromSurfaceM: 99 }] },
      gridPoints(),
      { sliceCount: 8 },
    );
    expect(rep.totals.metals).toBe(1);
    expect(rep.slices.filter((s) => s.metals.length > 0)).toHaveLength(1);
    expect(rep.slices.find((s) => s.metals.length > 0).slice).toBe(8);
  });

  it("yapı yoksa boş rapor ve sebep (ikinci sınıflandırıcı devreye girer)", () => {
    const rep = slicesFromStructures({ chambers: [], tunnels: [], metals: [] }, gridPoints(), { sliceCount: 8 });
    expect(rep.source).toBe("empty");
    expect(rep.slices).toEqual([]);
    expect(rep.reason).toContain("3B taramasının yapısı yok");
    expect(slicesFromStructures(null, gridPoints()).source).toBe("empty");
    expect(slicesFromStructures(structures, []).source).toBe("empty");
  });

  it("sahne yapıları TEK dilimde görünür — tekrar rozeti üretilmez", () => {
    const rep = slicesFromStructures(structures, gridPoints(), { sliceCount: 8 });
    for (const kind of ["chambers", "tunnels", "metals"]) {
      for (const m of rep.merged[kind]) {
        expect(m.occurrences).toBe(1);
        expect(m.merged).toBe(false);
        expect(m.slices).toHaveLength(1);
      }
    }
  });
});
