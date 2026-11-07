/**
 * measuredPairProbe.test.js — "measured ≠ konum" ölçümünün sözleşmesi.
 *
 * Ölçülen iddialar (kayıt klasörü gerekmez):
 *  - Bilinen düz yürüyüşün yapısı DAR adım dağılımı + yüksek düz koşu verir;
 *    bilinen gürültü GENİŞ dağılım + düşük düz koşu verir (kontroller ayırt ediyor).
 *  - Karar dört ayırt ediciden biri düşünce "öneri yok" der ve SEBEBİ yazar.
 *  - Karıştırma deterministiktir (aynı tohum → aynı sıra).
 */
import { describe, expect, it } from "vitest";
import {
  MIN_SESSIONS,
  MAX_STEP_CV,
  MIN_STRAIGHTNESS,
  decideMappingCandidate,
  mulberry32,
  noiseControl,
  pairStructure,
  shuffled,
  walkControl,
} from "./measuredPairProbe.mjs";
import { positionPairEvidence } from "../ui/device/positionSource.js";

const goodStructure = {
  samples: 600,
  stepCV: 0.2,
  straightness: 0.8,
  reversalsPer100: 1,
};
const goodInput = {
  realKind: "measured",
  sessions: MIN_SESSIONS,
  shuffledKind: "no-walk",
  noisePartnerKind: "rotating",
  structure: goodStructure,
};

describe("kontroller — yapı gerçekten ayırt ediyor", () => {
  it("bilinen yürüyüş: dar adım dağılımı, yüksek düz koşu, kapı measured", () => {
    const walk = walkControl();
    const s = pairStructure(walk);
    expect(s).not.toBeNull();
    expect(s.stepCV).toBeLessThan(MAX_STEP_CV);
    expect(s.straightness).toBeGreaterThan(MIN_STRAIGHTNESS);
    expect(positionPairEvidence(walk).kind).toBe("measured");
  });

  it("bilinen gürültü: yürüyüşten ÇOK daha geniş adım dağılımı, düz koşu YOK", () => {
    const walk = pairStructure(walkControl());
    const noise = pairStructure(noiseControl());
    // ÖLÇÜLEN: düzgün gürültünün adım CV'si (≈0,47) kaba eşiğin ALTINDA kalır;
    // ayırt edici CV değil DÜZ KOŞU PAYIDIR (yürüyüş 1 · gürültü 0).
    expect(noise.stepCV).toBeGreaterThan(walk.stepCV * 5);
    expect(noise.straightness).toBeLessThan(MIN_STRAIGHTNESS);
    expect(noise.straightness).toBeLessThan(walk.straightness);
  });
});

describe("decideMappingCandidate — dört ayırt edici birden gerekir", () => {
  it("hepsi geçerse aday", () => {
    expect(decideMappingCandidate(goodInput)).toEqual({ candidate: true, reasons: [] });
  });

  it("tek oturumda geçiş aday değil (sebep yazılır)", () => {
    const out = decideMappingCandidate({ ...goodInput, sessions: 1 });
    expect(out.candidate).toBe(false);
    expect(out.reasons.join(" ")).toContain("oturumda measured");
  });

  it("gürültü eşle de measured ise aday değil", () => {
    const out = decideMappingCandidate({ ...goodInput, noisePartnerKind: "measured" });
    expect(out.candidate).toBe(false);
    expect(out.reasons.join(" ")).toContain("tek kanaldan");
  });

  it("sıra karıştırılınca da measured ise aday değil", () => {
    const out = decideMappingCandidate({ ...goodInput, shuffledKind: "measured" });
    expect(out.candidate).toBe(false);
    expect(out.reasons.join(" ")).toContain("yürüyüş sırasına bağlı değil");
  });

  it("geniş adım dağılımı / düşük düz koşu adayı düşürür", () => {
    const wide = decideMappingCandidate({
      ...goodInput,
      structure: { ...goodStructure, stepCV: MAX_STEP_CV + 0.1 },
    });
    expect(wide.candidate).toBe(false);
    expect(wide.reasons.join(" ")).toContain("adım boyu");
    const crooked = decideMappingCandidate({
      ...goodInput,
      structure: { ...goodStructure, straightness: MIN_STRAIGHTNESS - 0.1 },
    });
    expect(crooked.candidate).toBe(false);
    expect(crooked.reasons.join(" ")).toContain("düz koşu");
  });

  it("yapı yoksa hüküm verilmez", () => {
    const out = decideMappingCandidate({ ...goodInput, structure: null });
    expect(out.candidate).toBe(false);
    expect(out.reasons.join(" ")).toContain("yapı ölçülemedi");
  });
});

describe("karıştırma deterministik", () => {
  it("aynı tohum aynı sırayı verir, farklı tohum değiştirir", () => {
    const values = Array.from({ length: 40 }, (_, i) => i);
    const a = shuffled(values, mulberry32(5));
    const b = shuffled(values, mulberry32(5));
    const c = shuffled(values, mulberry32(6));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect([...a].sort((x, y) => x - y)).toEqual(values);
  });
});
