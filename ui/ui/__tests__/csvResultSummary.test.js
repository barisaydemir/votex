import { describe, it, expect } from "vitest";
import { formatCsvResultSummary } from "../csvResultSummary.js";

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
