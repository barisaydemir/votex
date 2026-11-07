import { describe, expect, it } from "vitest";
import {
  HYBRID_EXPORT_MIN_POINTS,
  hybridDatText,
  hybridExportBase,
  hybridExportPlan,
} from "../acquisitionExport.js";

const P = (x, y, magnetic) => ({ x, y, magnetic });

describe("hybridDatText — x,y,değer", () => {
  it("üç haneli, nokta ondalıkla yazar ve başlık satırı koymaz", () => {
    const out = hybridDatText([P(0, 0, 100.5), P(1.5, 2.25, -80)]);
    expect(out.rows).toBe(2);
    expect(out.dropped).toBe(0);
    expect(out.text).toBe("0.000,0.000,100.500\n1.500,2.250,-80.000\n");
    expect(out.text.split("\n")[0]).not.toMatch(/[a-zA-Z]/);
  });

  it("okunamayan satırı ATAR ve sayısını bildirir", () => {
    const out = hybridDatText([P(0, 0, 1), { x: null, y: 2, magnetic: 3 }, { x: 1, y: 1 }]);
    expect(out.rows).toBe(1);
    expect(out.dropped).toBe(2);
  });

  it("nokta yoksa boş metin (sessiz uydurma yok)", () => {
    expect(hybridDatText([])).toEqual({ text: "", rows: 0, dropped: 0, zRows: 0 });
    expect(hybridDatText(null).text).toBe("");
  });

  it("`value` alanı da okunur (kayıt noktaları magnetic taşımayabilir)", () => {
    expect(hybridDatText([{ x: 1, y: 2, value: 7 }]).text).toBe("1.000,2.000,7.000\n");
  });

  it("Z eşlenmişse satır 4 sütun yazılır, yoksa eski 3 sütunda kalır", () => {
    const withZ = hybridDatText([{ x: 1, y: 2, z: -0.5, magnetic: 7 }]);
    expect(withZ.text).toBe("1.000,2.000,-0.500,7.000\n");
    expect(withZ.zRows).toBe(1);
    const withoutZ = hybridDatText([{ x: 1, y: 2, magnetic: 7 }]);
    expect(withoutZ.text).toBe("1.000,2.000,7.000\n");
    expect(withoutZ.zRows).toBe(0);
    // Z'siz noktaya 0 UYDURULMAZ: satır 3 sütun kalır.
    expect(withoutZ.text.split(",")).toHaveLength(3);
  });
});

describe("hybridExportPlan — kapı ve dosya adları", () => {
  const now = new Date(2026, 9, 29, 15, 7, 0);

  it("yeterli ve dağınık noktada dosya adlarını üretir", () => {
    const plan = hybridExportPlan({
      points: [P(0, 0, 10), P(1, 0, 20), P(0, 2, 30)],
      now,
    });
    expect(plan.ok).toBe(true);
    expect(plan.base).toBe("votex-olcum-20261029-1507");
    expect(plan.datName).toBe("votex-olcum-20261029-1507.dat");
    expect(plan.imageName).toBe("votex-olcum-20261029-1507-2b.png");
    expect(plan.rows).toBe(3);
    expect(plan.span).toEqual({ x: 1, y: 2 });
    expect(plan.text.split("\n").filter(Boolean)).toHaveLength(3);
  });

  it("3 satırdan azsa yazmaz (sebep sayıyı söyler)", () => {
    const plan = hybridExportPlan({ points: [P(0, 0, 1), P(1, 1, 2)], now });
    expect(plan.ok).toBe(false);
    expect(plan.reason).toContain(`en az ${HYBRID_EXPORT_MIN_POINTS} nokta`);
    expect(plan.reason).toContain("2 var");
  });

  it("tüm noktalar aynı yerdeyse yazmaz (harita kurulamaz)", () => {
    const plan = hybridExportPlan({ points: [P(1, 1, 1), P(1, 1, 2), P(1, 1, 3)], now });
    expect(plan.ok).toBe(false);
    expect(plan.reason).toContain("aynı konumda");
  });

  it("nokta hiç yoksa ne yapılacağını yazar", () => {
    const plan = hybridExportPlan({ points: [], now });
    expect(plan.ok).toBe(false);
    expect(plan.reason).toContain("ölçüm noktası yok");
  });
});

describe("hybridExportBase — ad tabanı", () => {
  it("tarih-saat damgasını iki haneye tamamlar", () => {
    expect(hybridExportBase(new Date(2026, 0, 5, 9, 3))).toBe("votex-olcum-20260105-0903");
  });

  it("geçersiz tarihte çökmez (epoch'a düşer — saat yereldir)", () => {
    expect(hybridExportBase("bozuk")).toMatch(/^votex-olcum-19700101-\d{4}$/);
  });
});
