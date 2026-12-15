import { describe, expect, it } from "vitest";

import {
  HEADING_CARDINALS,
  MANUAL_HEADING_EVIDENCE_NOTE,
  headingCardinalFor,
  headingReferenceDelta,
  headingReferenceMark,
  headingReferenceNoteText,
  manualHeadingVerification,
  parseHeadingReference,
  summariseHeadingReferences,
} from "../headingReference.js";

describe("manualHeadingVerification — son doğrulama satırı (elle yön)", () => {
  it("ölçüm yokken doğrulamayı TAMAMLAR ve kanıt olmadığını söyler", () => {
    const out = manualHeadingVerification({ manualDeg: 270 });
    expect(out.complete).toBe(true);
    expect(out.deltaDeg).toBeNull();
    expect(out.text).toContain("elle 270,0° → sahne oku 270,0°");
    expect(out.text).toContain("ölçüm yok — yön doğrulaması elle tamamlandı");
    expect(out.text).toContain("kanıt değil");
  });

  it("ölçülen baş varsa FARKI yazar; bayat ölçüm işaretlenir", () => {
    const fresh = manualHeadingVerification({ manualDeg: 270, measuredDeg: 264.2 });
    expect(fresh.complete).toBe(true);
    expect(fresh.deltaDeg).toBe(5.8);
    expect(fresh.text).toContain("fark 5,8°");
    expect(fresh.text).not.toContain("(bayat)");
    expect(fresh.text).toContain(MANUAL_HEADING_EVIDENCE_NOTE);
    const stale = manualHeadingVerification({ manualDeg: 270, measuredDeg: 264.2, stale: true });
    expect(stale.text).toContain("(bayat)");
    expect(stale.deltaDeg).toBe(5.8);
  });

  it("elle yön yoksa satır boş (uydurma açı yok)", () => {
    expect(manualHeadingVerification({})).toEqual({ complete: false, deltaDeg: null, text: "" });
    expect(manualHeadingVerification({ manualDeg: "" }).complete).toBe(false);
    expect(manualHeadingVerification({ manualDeg: null }).text).toBe("");
  });
});

describe("parseHeadingReference — operatörün girdiği bilinen yön", () => {
  it("0..360 kabul edilir; 360° 0° olarak saklanır", () => {
    expect(parseHeadingReference("0")).toEqual({ ok: true, deg: 0, reason: "" });
    expect(parseHeadingReference("90")).toEqual({ ok: true, deg: 90, reason: "" });
    expect(parseHeadingReference(" 217,5 ")).toEqual({ ok: true, deg: 217.5, reason: "" });
    expect(parseHeadingReference("360").deg).toBe(0);
  });

  it("aralık dışı/boş/sayı olmayan girdi REDDEDİLİR (en yakına yuvarlama yok)", () => {
    for (const input of ["", "   ", "371", "-5", "abc", null, undefined, Number.NaN]) {
      const out = parseHeadingReference(input);
      expect(out.ok, `girdi: ${String(input)}`).toBe(false);
      expect(out.deg).toBeNull();
      expect(out.reason.length).toBeGreaterThan(0);
    }
  });
});

describe("ana yönler — kuzey/güney/doğu/batı seçici", () => {
  it("dört ana yön ve dereceleri tek listede", () => {
    expect(HEADING_CARDINALS.map((c) => [c.key, c.label, c.deg])).toEqual([
      ["kuzey", "Kuzey", 0],
      ["dogu", "Doğu", 90],
      ["guney", "Güney", 180],
      ["bati", "Batı", 270],
    ]);
  });

  it("derece → ana yön: tam eşleşme, 360 kuzey, ara açı/yokluk null", () => {
    expect(headingCardinalFor(0)).toMatchObject({ key: "kuzey", label: "Kuzey" });
    expect(headingCardinalFor(90)).toMatchObject({ key: "dogu", deg: 90 });
    expect(headingCardinalFor(270)).toMatchObject({ key: "bati", label: "Batı" });
    // Seçici "derece yaz → ana yön" eşlemesi bu tek kuralı okur.
    expect(headingCardinalFor(360)).toMatchObject({ key: "kuzey" });
    for (const value of [45, 89.9, 270.1, "", null, undefined, Number.NaN]) {
      expect(headingCardinalFor(value), `girdi: ${String(value)}`).toBeNull();
    }
  });
});

describe("headingReferenceMark — künyeye yazılan işaret", () => {
  it("damga zamanı ve yönü taşır; not boşsa null", () => {
    expect(headingReferenceMark(90, 1_700_000_000_000)).toEqual({
      atMs: 1_700_000_000_000,
      headingDeg: 90,
      note: null,
    });
    expect(headingReferenceMark(45, 5, "  doğu çizgisi ").note).toBe("doğu çizgisi");
  });

  it("geçersiz yön/zaman işaret ÜRETMEZ (uydurma damga yok)", () => {
    expect(() => headingReferenceMark(360, 1)).toThrow();
    expect(() => headingReferenceMark(-1, 1)).toThrow();
    expect(() => headingReferenceMark(Number.NaN, 1)).toThrow();
    expect(() => headingReferenceMark(10, Number.NaN)).toThrow();
  });
});

describe("karşılaştırma — ekranda çizilen açı ↔ bilinen yön", () => {
  it("en kısa fark 0..180; sarma doğru", () => {
    expect(headingReferenceDelta(10, 350)).toBeCloseTo(20, 6);
    expect(headingReferenceDelta(350, 10)).toBeCloseTo(20, 6);
    expect(headingReferenceDelta(0, 180)).toBeCloseTo(180, 6);
    expect(headingReferenceDelta(null, 10)).toBeNull();
  });

  it("işaretler eşleşmeyeni saymaz; en büyük/ortalama fark ölçülür", () => {
    const out = summariseHeadingReferences([
      { atMs: 1, headingDeg: 0, measuredDeg: 1.5 },
      { atMs: 2, headingDeg: 90, measuredDeg: 97 },
      { atMs: 3, headingDeg: 180, measuredDeg: null },
    ]);
    expect(out.count).toBe(3);
    expect(out.matched).toBe(2);
    expect(out.maxAbs).toBeCloseTo(7, 6);
    expect(out.meanAbs).toBeCloseTo(4.25, 6);
    expect(out.rows[2].deltaDeg).toBeNull();
  });

  it("bayat damga sapmaya GİRMEZ, ayrı sayılır (donmuş kare kanıt değil)", () => {
    const out = summariseHeadingReferences([
      { atMs: 1, headingDeg: 0, measuredDeg: 4, stale: false },
      // Akış sessizken alınmış damga: 90°'lik yanıltıcı fark ortalamayı bozmamalı.
      { atMs: 2, headingDeg: 0, measuredDeg: 90, stale: true },
      { atMs: 3, headingDeg: 180, measuredDeg: null },
    ]);
    expect(out).toMatchObject({ count: 3, matched: 1, freshCount: 2, staleCount: 1, maxAbs: 4 });
    expect(out.rows[1]).toMatchObject({ deltaDeg: null, stale: true, measuredDeg: 90 });
    // Sapma yalnız taze, ölçülü damgadan gelir.
    expect(out.rows[0].deltaDeg).toBe(4);
    expect(out.rows[2].deltaDeg).toBeNull();
  });

  it("işaret yoksa sıfır uydurmaz", () => {
    const out = summariseHeadingReferences([]);
    expect(out).toMatchObject({ count: 0, matched: 0, maxAbs: null, meanAbs: null });
    expect(headingReferenceNoteText(0)).toContain("bilinen yön işareti yok");
    expect(headingReferenceNoteText(3)).toContain("3 bilinen yön");
  });
});
