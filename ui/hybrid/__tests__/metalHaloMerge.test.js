/**
 * metalHaloMerge.test.js — bitişik metal haloları tek metal + çelişen sınıf kapısı.
 *
 * Kilitlenen kurallar:
 *   • Motor bitişik iki haloyu tek kayda birleştirir ve iki morfoloji kanıtını
 *     BİRLİKTE taşır (`reasons`); hiçbiri silinmez.
 *   • Aynı hedefte `core_halo` (motor: "Değerli metal") ile `diffuse` (motor:
 *     "Demir ve Oksitlenme") çakışırsa sınıf SEÇİLMEZ — satır/kart "belirsiz"
 *     der ve gerekçeyi yazar. Böylece aynı cisim için iki karşıt sınıf yan yana
 *     yazılmaz.
 *   • Çakışma yoksa (tek morfoloji ya da aynı sınıfın iki etiketi) sınıf korunur.
 *   • `compact` (motor: "Demir veya Bakır") ile `diffuse` aynı sınıftır (taban
 *     metal) — 0.4.364'te eşleme motor etiketine göre düzeltildi.
 */
import { describe, expect, it } from "vitest";

import { METAL_CLASS, metalSignatureFromMorphology } from "../metalSignature.js";
import {
  formatObjectRow,
  objectCardFields,
  objectRows,
  rowsFromElicStructures,
} from "../objectSummary.js";

/** Panelin gördüğü satır: ham ELIC kaydı → `objectRow` (etiket/şekil/kademe). */
const rowsFor = (metals) => objectRows(rowsFromElicStructures({ metals })).rows;

const mergedReasons = Object.freeze([
  "red_metal",
  "morphology:core_halo",
  "morphology:diffuse",
  "merge:metal_halo",
]);

const mergedMetal = (overrides = {}) => ({
  widthM: 1.2,
  lengthM: 0.9,
  depthFromSurfaceM: 2.0,
  confidence: 0.72,
  evidence: { reasons: [...mergedReasons] },
  ...overrides,
});

describe("metalSignature — birleşik halo çelişkisi", () => {
  it("core_halo + diffuse aynı hedefte → sınıf verilmez, iki etiket de yazılır", () => {
    const out = metalSignatureFromMorphology({
      morphologies: ["morphology:core_halo", "morphology:diffuse"],
    });
    expect(out.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(out.label).toBe("belirsiz");
    expect(out.why).toContain("çelişen morfoloji");
    expect(out.why).toContain("core_halo");
    expect(out.why).toContain("diffuse");
    // Çelişki tek bir sınıfa dönüşmemeli.
    expect(out.why).not.toContain("değerli metal olasılığı");
    expect(out.why).not.toContain("oksitlenmiş taban metal");
  });

  it("aynı sınıfa düşen iki etiket (diffuse + compact) çelişki sayılmaz", () => {
    const out = metalSignatureFromMorphology({
      morphologies: ["morphology:diffuse", "morphology:compact"],
    });
    expect(out.klass).toBe(METAL_CLASS.OXIDIZED);
    expect(out.why).toContain("oksitlenmiş");
  });

  it("core_halo + diffuse çelişir: motor iki ayrı sınıf söylüyor (değerli · taban)", () => {
    const out = metalSignatureFromMorphology({
      morphologies: ["morphology:diffuse", "morphology:core_halo"],
    });
    expect(out.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(out.why).toContain("çelişen morfoloji");
  });

  it("tek morfoloji motor etiketiyle sınıflanır (compact → taban metal)", () => {
    expect(metalSignatureFromMorphology({ morphology: "morphology:compact" }).klass).toBe(
      METAL_CLASS.OXIDIZED,
    );
    expect(metalSignatureFromMorphology({ morphology: "morphology:diffuse" }).klass).toBe(
      METAL_CLASS.OXIDIZED,
    );
    expect(metalSignatureFromMorphology({ morphology: "morphology:core_halo" }).klass).toBe(
      METAL_CLASS.PRECIOUS,
    );
  });
});

describe("obje satırı — birleşik metal", () => {
  it("bir kayıt tek satır olur ve sınıf 'belirsiz' kalır", () => {
    const rows = rowsFor([mergedMetal()]);
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.metalClass).toBe(METAL_CLASS.UNCERTAIN);
    expect(row.metalLabel).toBe("belirsiz");
    expect(row.metalWhy).toContain("çelişen morfoloji");
  });

  it("satır metni çelişen sınıflardan HİÇBİRİNİ yazmaz", () => {
    const rows = rowsFor([mergedMetal()]);
    const text = formatObjectRow(rows[0], 1);
    expect(text).not.toContain("değerli metal");
    expect(text).not.toContain("oksitlenmiş taban");
    expect(text).toContain("METAL");
  });

  it("kart 'Metal: belirsiz' + gerekçe basar", () => {
    const rows = rowsFor([mergedMetal()]);
    const card = objectCardFields(rows[0]);
    const metal = card.find((f) => f.label === "Metal");
    expect(metal).toBeTruthy();
    expect(metal.value).toContain("belirsiz");
    expect(metal.value).toContain("çelişen morfoloji");
  });

  it("ayrı hedeflerdeki metaller kendi sınıflarını korur (çakışma yok)", () => {
    const rows = rowsFor([
      mergedMetal({
        evidence: { reasons: ["red_metal", "morphology:core_halo"] },
      }),
      mergedMetal({
        evidence: { reasons: ["red_metal", "morphology:diffuse"] },
      }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].metalClass).toBe(METAL_CLASS.PRECIOUS);
    expect(rows[1].metalClass).toBe(METAL_CLASS.OXIDIZED);
  });
});
