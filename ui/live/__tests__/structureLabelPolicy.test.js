import { describe, it, expect } from "vitest";
import {
  LABEL_POLICY_NOTE,
  LABEL_REASON,
  SMALL_BODY_LABEL_M,
  bodyLongestSideM,
  structureLabelPolicy,
} from "../structureLabelPolicy.js";

/**
 * Kural: etiket YALNIZ seçili satıra, YALNIZ 0,6 m ve üstü gövdeye.
 *
 * Gerekçe ölçüldü (0.4.420 kurulu paket, gerçek kayıt `…105444-442`, 34 metal):
 * her gövdeye plaka basılınca 34 × 1,00 m² = 34 m² yazı çıkıyor, gövdelerin
 * toplam ayak izi 0,96 m² kalıyordu; ekranda 235 mürekkep bileşeni birbirine
 * giriyor ve 34 etiketten ~3'ü okunuyordu.
 */
describe("structureLabelPolicy", () => {
  const room = { type: "chamber", widthM: 2.4, lengthM: 2.0 };
  const tomb = { type: "chamber", widthM: 1.5, lengthM: 0.7 };
  const tinyMetal = { type: "metal", widthM: 0.1, lengthM: 0.2 };

  it("seçili + büyük gövde etiket alır", () => {
    const out = structureLabelPolicy(room, { selected: true });
    expect(out.ok).toBe(true);
    expect(out.reason).toBe(LABEL_REASON.SELECTED);
    expect(out.longestSideM).toBe(2.4);
  });

  it("seçili olmayan gövde etiket ALMAZ (sahne yazıyla kaplanmaz)", () => {
    const out = structureLabelPolicy(room, { selected: false });
    expect(out.ok).toBe(false);
    expect(out.reason).toBe(LABEL_REASON.NOT_SELECTED);
  });

  it("küçük gövde SEÇİLSE DE etiket almaz (plaka gövdeden büyük olur)", () => {
    const out = structureLabelPolicy(tinyMetal, { selected: true });
    expect(out.ok).toBe(false);
    expect(out.reason).toBe(LABEL_REASON.SMALL_BODY);
    // Eşik sayısı tek kaynaktan.
    expect(out.policy).toBe(SMALL_BODY_LABEL_M);
    expect(SMALL_BODY_LABEL_M).toBe(0.6);
  });

  it("eşik tam sınırında karar ölçüye göre verilir (0,6 m etiket alır, 0,59 almaz)", () => {
    expect(structureLabelPolicy({ widthM: 0.6, lengthM: 0.4 }, { selected: true }).ok).toBe(true);
    expect(structureLabelPolicy({ widthM: 0.59, lengthM: 0.4 }, { selected: true }).ok).toBe(false);
    // Mezar bandı (1,5 × 0,7 m) büyük tarafta: en uzun kenar ölçüt.
    expect(structureLabelPolicy(tomb, { selected: true }).ok).toBe(true);
  });

  it("ölçüsü okunamayan gövdeye etiket basılmaz (Number(null)=0 tuzağı kapalı)", () => {
    const noSize = { type: "metal", widthM: null, lengthM: undefined };
    const out = structureLabelPolicy(noSize, { selected: true });
    expect(out.ok).toBe(false);
    expect(out.reason).toBe(LABEL_REASON.NO_MEASURE);
    expect(out.longestSideM).toBeNull();
    // Boş dize/sayı olmayan metin de ölçü sayılmaz.
    expect(bodyLongestSideM({ widthM: "", lengthM: "abc" })).toBeNull();
  });

  it("en uzun kenar okunur (genişlik/kısaltma karışık)", () => {
    expect(bodyLongestSideM({ widthM: 0.4, lengthM: 6.2 })).toBe(6.2);
    expect(bodyLongestSideM({ widthM: "1.1", lengthM: 0.8 })).toBe(1.1);
    expect(bodyLongestSideM(null)).toBeNull();
  });

  it("politika cümlesi iki kuralı da söyler (sahne notu tek kaynak)", () => {
    expect(LABEL_POLICY_NOTE).toContain("yalnız seçili");
    expect(LABEL_POLICY_NOTE).toContain("0,6 m");
  });
});
