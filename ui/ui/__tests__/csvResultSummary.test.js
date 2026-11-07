import { describe, it, expect } from "vitest";
import { formatCsvResultSummary, formatSurrogateBadge } from "../csvResultSummary.js";

describe("formatCsvResultSummary — CSV sonucunun sade özeti", () => {
  it("veri yokken kullanıcıyı yönlendirir, sayı uydurmaz", () => {
    const s = formatCsvResultSummary();
    expect(s.headline).toBe("Henüz veri yok");
    expect(s.detail).toContain("CSV dosyasını seçin");
    expect(s.hasStructures).toBe(false);
  });

  it("nokta sayısını ve yer altı bandını raporlar", () => {
    const s = formatCsvResultSummary({ pointCount: 12480, keptCount: 9312, structures: {} });
    expect(s.headline).toContain("nokta yüklendi");
    expect(s.detail).toContain("9.312 nokta yer altı bandında");
    expect(s.detail).toContain("belirgin yapı bulunamadı");
    expect(s.hasStructures).toBe(false);
  });

  it("bulunan yapıları tür bazında sayar", () => {
    const s = formatCsvResultSummary({
      pointCount: 100,
      keptCount: 80,
      structures: { chambers: [{}, {}], tunnels: [{}], metals: [{}, {}, {}] },
    });
    expect(s.detail).toContain("2 oda");
    expect(s.detail).toContain("1 tünel");
    expect(s.detail).toContain("3 metal");
    expect(s.hasStructures).toBe(true);
  });

  it("boş koleksiyonları ve eksik alanları güvenle atlar", () => {
    const s = formatCsvResultSummary({
      pointCount: 100,
      structures: { chambers: [], tunnels: null, metals: undefined },
    });
    expect(s.detail).toBe("belirgin yapı bulunamadı");
    expect(s.detail).not.toContain("yer altı");
  });

  it("nokta sayısı 0 ise yapı iddiası kurmaz", () => {
    const s = formatCsvResultSummary({ pointCount: 0, structures: { chambers: [{}] } });
    expect(s.headline).toBe("Henüz veri yok");
    expect(s.detail).not.toContain("oda");
  });
});

describe("formatSurrogateBadge — vekil z-skoru rozeti", () => {
  // Panel kendi eşiğini uydurmaz: rozet metninde hüküm sözcüğü geçmez.
  // "yetersiz/yeterli" koşu SAYISI gerekçesinde geçer (csvDensityNorm'un
  // ölçülmedi sebebi) — yasaklı olan, sinyale dair hüküm sözcüğüdür.
  const VERDICTS = ["güvenilir", "güvenilmez", "anlamlı", "anlamsız", "iyi sinyal", "kötü", "başarılı", "başarısız", "kesin"]

  it("norm yoksa rozet gizlenir (boş metin)", () => {
    expect(formatSurrogateBadge(null)).toEqual({ text: "", title: "" });
    expect(formatSurrogateBadge(undefined)).toEqual({ text: "", title: "" });
  });

  it("koşu sürerken bekleme satırı basar, hüküm kurmaz", () => {
    const b = formatSurrogateBadge({ pending: true });
    expect(b.text).toContain("ölçülüyor");
    for (const w of VERDICTS) expect(b.text).not.toContain(w);
  });

  it("ölçülemeyince sebebi yazar, sayı uydurmaz", () => {
    const b = formatSurrogateBadge({ measured: false, reason: "vekil koşum yetersiz (0 < 3) — aşım ölçülmedi" });
    expect(b.text).toContain("z ölçülmedi");
    expect(b.text).toContain("vekil koşum yetersiz");
    for (const w of VERDICTS) expect(b.text).not.toContain(w);
  });

  it("ölçülmüş z + fazla + K basar, tür kırılımını açıklamaya koyar", () => {
    const b = formatSurrogateBadge({
      measured: true,
      samples: 3,
      total: { real: 12, mean: 2.4, excess: 9.6, z: 6.44 },
      z: { chambers: 5.1, tunnels: 1.2, metals: -0.4 },
      mean: { chambers: 1, tunnels: 1, metals: 0.4 },
      excess: { chambers: 4, tunnels: 2, metals: -0.4 },
    });
    expect(b.text).toContain("z 6,4");
    expect(b.text).toContain("fazla 9,6 yapı");
    expect(b.text).toContain("vekil ort. 2,4");
    expect(b.text).toContain("K=3");
    expect(b.text).toContain("dilim taraması");
    expect(b.title).toContain("oda z 5,1");
    expect(b.title).toContain("Eşik içermez");
    for (const w of VERDICTS) {
      expect(b.text).not.toContain(w);
      expect(b.title).not.toContain(w);
    }
  });

  it("z ölçülmediyse (sd 0) sonsuz z yazmaz", () => {
    const b = formatSurrogateBadge({
      measured: true,
      samples: 3,
      total: { real: 5, mean: 1, excess: 4, z: null },
      z: { chambers: null, tunnels: null, metals: null },
    });
    expect(b.text).toContain("z ölçülmedi");
    expect(b.text).not.toContain("Infinity");
  });
});
