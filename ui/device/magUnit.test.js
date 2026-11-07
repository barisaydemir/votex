import { describe, expect, it } from "vitest";
import { MAG_UNIT_LABEL, MAG_UNIT_NOTE, magUnitText } from "./magUnit.js";

/**
 * BİRİM ETİKETİ — ölçülmemiş birimi iddia etmeme kuralı.
 *
 * Ölçüldü (reports/cihaz-kimlik/cerceve-ve-birimler.md): kayıtlarda nT'ye
 * götüren kalibrasyon yok. Bu yüzden panelin/haritanın yazacağı birim
 * `birim`dir; `nT` yazmak geri gelmemeli.
 */
describe("magUnit", () => {
  it("etiket 'birim'; nT iddiası YOK", () => {
    expect(MAG_UNIT_LABEL).toBe("birim");
    expect(MAG_UNIT_LABEL).not.toMatch(/nT/);
  });

  it("not, birimin neden 'birim' olduğunu söyler", () => {
    expect(MAG_UNIT_NOTE).toContain("birim");
    expect(MAG_UNIT_NOTE).toContain("nT");
    expect(MAG_UNIT_NOTE).toContain("kanıtlanmadı");
  });

  it("sayı + birim yazar; eksik değerde sayı uydurmaz", () => {
    expect(magUnitText(12.34)).toBe("12.3 birim");
    expect(magUnitText(-0.02)).toBe("-0.0 birim");
    expect(magUnitText(1200, 0)).toBe("1200 birim");
    expect(magUnitText(null)).toBe("—");
    expect(magUnitText(undefined)).toBe("—");
    expect(magUnitText("")).toBe("—");
    expect(magUnitText("abc")).toBe("—");
  });
});
