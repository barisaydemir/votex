/**
 * preciousProbability.test.js — alt künyenin "Değerli" hücresi.
 *
 * Operatör kuralı: metalde yayılım DÜŞÜKSE değerli metal olasılığı YÜKSEKTİR
 * (oksitlenmiş taban metal geniş hale bırakır). Sınıf iddiası değildir; eşikler
 * `metalSignature`in kendi sabitleridir (ikinci eşik yok) ve güçlü manyetik
 * tepe olasılığı YÜKSELTMEZ (altın manyetik değildir).
 */
import { describe, it, expect } from "vitest";
import {
  MAGNETIC_CONTRADICTION_Z,
  SPREAD_OXIDIZED,
  SPREAD_SHARP,
  preciousObjectText,
  preciousProbability,
} from "../metalSignature.js";

const metal = (over = {}) => ({ type: "metal", ...over });

describe("preciousProbability — yayılımdan değerli metal olasılığı", () => {
  it("düşük yayılım YÜKSEK olasılık yazar", () => {
    const out = preciousProbability([metal({ metalSpread: 0.3 })]);
    expect(out.level).toBe("high");
    expect(out.text).toBe("yüksek");
    expect(out.spread).toBe(0.3);
    expect(out.why).toContain("değerli metal olasılığı yüksek");
    expect(out.why).toContain(`%${Math.round(SPREAD_SHARP * 100)}`);
  });

  it("eşik tam sınırında da yüksek sayılır (≤ SPREAD_SHARP)", () => {
    expect(preciousProbability([metal({ metalSpread: SPREAD_SHARP })]).level).toBe("high");
  });

  it("geniş yayılım DÜŞÜK olasılık (oksitlenmiş taban metal)", () => {
    const out = preciousProbability([metal({ metalSpread: SPREAD_OXIDIZED })]);
    expect(out.level).toBe("low");
    expect(out.text).toBe("düşük");
    expect(out.why).toContain("oksitlenmiş taban metal");
  });

  it("eşikler arası BELİRSİZ — olasılık uydurulmaz", () => {
    const out = preciousProbability([metal({ metalSpread: 1.0 })]);
    expect(out.level).toBe("uncertain");
    expect(out.text).toBe("belirsiz");
    expect(out.why).toContain("eşikler arasında");
  });

  it("birden çok metalde EN DÜŞÜK yayılım okunur ve OBJE kimliği taşınır", () => {
    const out = preciousProbability([
      metal({ metalSpread: 2.4 }),
      metal({ metalSpread: 0.4 }),
    ]);
    expect(out.level).toBe("high");
    expect(out.spread).toBe(0.4);
    // HANGİ OBJE: seçilen tespitin dizideki yeri (ikinci metal) + oran.
    expect(out.index).toBe(1);
    expect(out.objectType).toBe("metal");
    expect(out.spreadPercent).toBe(40);
  });

  it("güçlü manyetik tepe düşük yayılımı değerli diye OKUMAZ (çelişki)", () => {
    const out = preciousProbability([
      metal({ metalSpread: 0.2, peakZ: MAGNETIC_CONTRADICTION_Z }),
    ]);
    expect(out.level).toBe("uncertain");
    expect(out.text).toBe("çelişki");
    expect(out.why).toContain("manyetik değildir");
  });

  it("yayılım ölçülmediyse motorun core_halo sınıfı tek kanıttır", () => {
    const high = preciousProbability([metal({ metalClass: "precious" })]);
    expect(high.level).toBe("high");
    expect(high.why).toContain("core_halo");
    const unmeasured = preciousProbability([metal({ metalClass: "uncertain" })]);
    expect(unmeasured.level).toBe("unmeasured");
    expect(unmeasured.text).toBe("ölçülmedi");
  });

  it("metal yoksa \"—\" yazılır (0 metal iddiası yok); metal olmayan tespit sayılmaz", () => {
    expect(preciousProbability([])).toMatchObject({ level: null, text: "—" });
    expect(preciousProbability([{ type: "chamber" }]).level).toBe(null);
  });
});

describe("preciousObjectText — hangi obje + hangi oran", () => {
  const rows = [
    { index: 0, type: "tunnel" },
    { index: 1, type: "metal" },
  ];

  it("tablo numarası satırdan okunur (varsa `number`, yoksa sıra + 1)", () => {
    const out = preciousProbability([
      { type: "tunnel" },
      metal({ metalSpread: 0.3 }),
    ]);
    expect(preciousObjectText(out, { rows })).toBe("#2 metal · hale/çekirdek %30");
    expect(preciousObjectText(out, { rows: [{ index: 1, number: "7" }] })).toBe("#7 metal · hale/çekirdek %30");
  });

  it("satır verilmezse tespit indeksinin bir fazlası yazılır", () => {
    const out = preciousProbability([
      { type: "tunnel" },
      metal({ metalSpread: 0.3 }),
    ]);
    expect(preciousObjectText(out)).toBe("#2 metal · hale/çekirdek %30");
  });

  it("yayılım ölçülmediyse ORAN YAZILMAZ (motor kanıtı yolu)", () => {
    const out = preciousProbability([{ type: "metal", metalClass: "precious" }]);
    expect(out.index).toBe(0);
    expect(out.spreadPercent).toBe(null);
    expect(preciousObjectText(out)).toBe("#1 metal");
  });

  it("metal yoksa boş dize (uydurma numara/oran yok)", () => {
    expect(preciousObjectText(preciousProbability([]))).toBe("");
    expect(preciousObjectText(null)).toBe("");
  });
});
