import { describe, expect, it } from "vitest";
import {
  DETECTION_CLASS_KEYS,
  DETECTION_CLASS_WORDS,
  UNKNOWN_TITLE,
  detectionCardModel,
  detectionClaim,
  detectionClassKey,
  detectionClassLine,
  detectionConfidence,
  formatDetectionClassCounts,
  symmetryEvidence,
} from "../detectionClass.js";

/**
 * Motorun gerçek çıktı biçimi (`structureTiers`): simetri = en asimetrik
 * eksen, eksenler `symmetryAxes`, güvenilirlik/kolon sayısı ayrı alanlar.
 */
const det = (over = {}) => ({
  type: "chamber",
  sign: -1,
  x: 1,
  y: -4,
  z: 2,
  depth: 4,
  depthKnown: true,
  widthM: 3,
  lengthM: 2,
  confidence: 0.86,
  symmetry: 0.94,
  symmetryReliable: true,
  symmetryColumns: 8,
  symmetryAxes: { x: 0.94, y: 0.97 },
  symmetryWhy: "simetri %94 · x %94 · y %97",
  ...over,
});

describe("detectionClass — sınıf, üç durumlu yapı iddiası, sınıf güveni", () => {
  it("simetrik düşük bölge YAPI'dır ve sınıf güveni yüksektir", () => {
    const claim = detectionClaim(det());
    expect(claim.state).toBe("structure");
    expect(claim.word).toBe("YAPI");
    expect(claim.isStructure).toBe(true);
    expect(claim.classWord).toBe("ODA");
    const conf = detectionConfidence(det());
    expect(conf.classPct).toBe(86); // min(sinyal %86, biçim %94)
    expect(conf.classWord).toBe("yüksek");
    expect(detectionClassLine(det())).toContain("YAPI · ODA · simetri %94 · sınıf güveni yüksek (%86)");
  });

  it("eşik altı simetri (tek yana kayan) YAPI ADAYI + güven düşük", () => {
    const tunnel = det({ type: "tunnel", symmetry: 0.72, symmetryAxes: { x: 0.72, y: 0.96 }, symmetryWhy: "simetri %72" });
    const claim = detectionClaim(tunnel);
    expect(claim.state).toBe("candidate");
    expect(claim.word).toBe("YAPI ADAYI");
    expect(claim.isStructure).toBe(false);
    const conf = detectionConfidence(tunnel);
    expect(conf.classPct).toBe(72);
    expect(conf.classWord).toBe("düşük");
    expect(detectionClassLine(tunnel)).toContain("sınıf güveni düşük (%72)");
  });

  it("çentikli/L bölge BOŞLUK kalır; simetri→güven iddiası kurulmaz", () => {
    const notched = det({ type: "void", symmetry: 0.55, symmetryAxes: { x: 0.55, y: 0.71 } });
    const claim = detectionClaim(notched);
    expect(claim.state).toBe("void");
    expect(claim.word).toBe("BOŞLUK");
    expect(claim.isStructure).toBe(false);
    const conf = detectionConfidence(notched);
    expect(conf.classPct).toBeNull();
    expect(conf.classWord).toBeNull();
    const line = detectionClassLine(notched);
    expect(line).toContain("güven üretilmez");
    expect(line).not.toContain("YAPI");
  });

  it("3 sütunlu kaba bölge SINIF BELİRSİZ — 'yapı' ve 'boşluk' sözcüğü GEÇMEZ", () => {
    const coarse = det({
      type: "void",
      symmetry: 0.73,
      symmetryReliable: false,
      symmetryColumns: 3,
      symmetryWhy: "simetri %73 · sınıf için yetersiz çözünürlük (3 sütun < 5)",
    });
    const claim = detectionClaim(coarse);
    expect(claim.state).toBe("unknown");
    expect(claim.word).toBe("SINIF BELİRSİZ — simetri ölçülemedi");
    expect(claim.word).toBe(UNKNOWN_TITLE);
    expect(claim.isStructure).toBe(false);
    const line = detectionClassLine(coarse);
    // BAŞLIK TAM: sütun ayrıntısı başlığı değiştirmez, sonrasında durur.
    expect(line.startsWith("SINIF BELİRSİZ — simetri ölçülemedi")).toBe(true);
    expect(line).toContain("3 sütun < 5");
    expect(line).not.toMatch(/yapı/i);
    expect(line).not.toMatch(/boşluk/i);
    // Ölçülmemiş simetri "%0" yazılmaz.
    expect(line).not.toMatch(/%0\b/);
    expect(detectionConfidence(coarse).classPct).toBeNull();
  });

  it("simetri alanı yoksa SINIF BELİRSİZ; uydurma yüzde yok", () => {
    const noSym = det({ type: "chamber", symmetry: null, symmetryReliable: false, symmetryColumns: 0, symmetryAxes: null });
    expect(symmetryEvidence(noSym).pct).toBeNull();
    const line = detectionClassLine(noSym);
    expect(line).toContain("simetri ölçülemedi");
    expect(line).not.toMatch(/yapı/i);
    expect(line).not.toMatch(/boşluk/i);
    expect(line).not.toContain("%");
  });

  it("metal simetri taşımaz: sınıf güveni yerine sinyal güveni yazılır", () => {
    const metal = det({ type: "metal", symmetry: null, symmetryReliable: false, symmetryColumns: 0, symmetryAxes: null, confidence: 0.81 });
    const claim = detectionClaim(metal);
    expect(claim.state).toBe("metal");
    expect(claim.reason).toContain("simetri ölçülmez");
    const conf = detectionConfidence(metal);
    expect(conf.classPct).toBeNull();
    expect(conf.signalPct).toBe(81);
    const line = detectionClassLine(metal);
    expect(line).toContain("simetri ölçülmez");
    expect(line).toContain("sinyal güveni %81");
    expect(line).not.toContain("YAPI");
  });

  it("çok büyük alan (region) da 'ölçülemedi' sözleşmesine girer; 'yapı' etiketi almaz", () => {
    const area = det({ region: true, symmetry: 0.92, widthM: 22, lengthM: 18 });
    const claim = detectionClaim(area);
    expect(claim.state).toBe("unknown");
    expect(claim.word).toBe(UNKNOWN_TITLE);
    expect(claim.isStructure).toBe(false);
    const line = detectionClassLine(area);
    expect(line.startsWith(UNKNOWN_TITLE)).toBe(true);
    expect(line).toContain("obje değil, anomali alanı");
    expect(line).not.toContain("YAPI");
    expect(detectionConfidence(area).classPct).toBeNull();
  });

  it("sınıf güveni = min(sinyal, biçim); zayıf sinyal yüksek simetriyi yükseltmez", () => {
    const weak = det({ confidence: 0.6, symmetry: 0.95 });
    const conf = detectionConfidence(weak);
    expect(conf.classPct).toBe(60);
    expect(conf.classWord).toBe("orta");
    const strong = detectionConfidence(det({ confidence: 0.4 }));
    expect(strong.classPct).toBe(40);
    expect(strong.classWord).toBe("düşük");
  });

  it("dört sınıf sayacı her zaman yazılır ve toplam tespit sayısına eşittir", () => {
    const list = [det(), det({ type: "tunnel" }), det({ type: "metal" }), det({ type: "void" })];
    const text = formatDetectionClassCounts(list);
    expect(text).toBe("1 oda · 1 tünel · 1 metal · 1 boşluk");
    const unknownList = [...list, det({ type: "bilinmeyen" })];
    expect(formatDetectionClassCounts(unknownList)).toBe("1 oda · 1 tünel · 1 metal · 1 boşluk · 1 diğer");
    expect(formatDetectionClassCounts([])).toBe("");
  });

  it("üç durum üç farklı metin üretir", () => {
    const structure = detectionClassLine(det());
    const candidate = detectionClassLine(det({ type: "tunnel", symmetry: 0.72 }));
    const unknown = detectionClassLine(det({ type: "void", symmetry: 0.7, symmetryReliable: false, symmetryColumns: 3 }));
    expect(new Set([structure, candidate, unknown]).size).toBe(3);
    expect(structure.startsWith("YAPI ·")).toBe(true);
    expect(candidate.startsWith("YAPI ADAYI ·")).toBe(true);
    expect(unknown.startsWith("SINIF BELİRSİZ — simetri ölçülemedi")).toBe(true);
  });

  it("sınıf anahtarları sabit sırada ve oda/tünel metal sayılmaz", () => {
    expect(DETECTION_CLASS_KEYS).toEqual(["chamber", "tunnel", "metal", "void"]);
    expect(detectionClassKey({ type: "chamber" })).toBe("chamber");
    expect(detectionClassKey({ type: "tunnel" })).toBe("tunnel");
    expect(detectionClassKey({ type: "yok" })).toBe("unknown");
    expect(DETECTION_CLASS_WORDS.chamber).toBe("ODA");
  });

  it("kart modeli ölçülmemiş simetride '—' yazar ve sınıf adı iddia etmez", () => {
    const coarse = det({ type: "void", symmetry: 0.7, symmetryReliable: false, symmetryColumns: 3 });
    const model = detectionCardModel(coarse);
    expect(model.title).toBe("SINIF BELİRSİZ — simetri ölçülemedi");
    expect(model.fields.find((f) => f.label === "Sınıf")?.value).toBe("—");
    expect(model.fields.find((f) => f.label === "Sınıf güveni")?.value).toBe("—");
    // Ölçülemeyen simetri alanı YÜZDE DEĞİL "ölçülemedi" yazar.
    expect(model.fields.find((f) => f.label === "Simetri")?.value).toBe("ölçülemedi");
    expect(model.fields.find((f) => f.label === "Güvenilirlik")?.value).toContain("3 sütun < 5");
    expect(model.fields.find((f) => f.label === "Ayrıntı")?.value).toContain("3 sütun < 5");
    // Kartın istediği alanların HEPSİ var (gerekçe, ayak izi, derinlik, ayrı sinyal).
    for (const label of ["Tür", "Sınıf", "Simetri", "Güvenilirlik", "Sınıf güveni", "Sinyal güveni", "Gerekçe", "Ayak izi", "Derinlik"]) {
      expect(model.fields.some((f) => f.label === label)).toBe(true);
    }
    const joined = model.fields.map((f) => f.value).join(" ");
    expect(joined).not.toMatch(/YAPI/);
    expect(joined).not.toMatch(/boşluk/i);
    // Metalde simetri satırı 'ölçülmez' der, sınıf güveni boş kalır.
    const metal = detectionCardModel(det({ type: "metal", symmetry: null, symmetryReliable: false, symmetryColumns: 0 }));
    expect(metal.fields.find((f) => f.label === "Simetri")?.value).toContain("ölçülmez");
    expect(metal.fields.find((f) => f.label === "Sınıf güveni")?.value).toBe("—");
  });
});
