import { describe, it, expect } from "vitest";
import { visibleStructureLists, focusIdForStructure } from "./structureFocusIds.js";

/**
 * mesh.js sahnede `chamber-${i}` / `tunnel-${i}` / `metal-${i}` / `water-${i}`
 * kimliğini GÖRÜNÜR liste sırasından üretiyor; HİBRİT obje listesi de aynı
 * yapıya odaklanmak için bu şemayı kullanır. Kural iki yere kopyalanırsa panel
 * sahnedeki başka bir objeye uçar — bu dosya kuralı sabitler.
 */
describe("structureFocusIds — sahnedeki odak kimliği", () => {
  const structures = () => ({
    chambers: [
      { kind: "room", confidence: 0.9, widthM: 3 },
      { kind: "room", confidence: 0.2, widthM: 4 },
      { kind: "shaft", confidence: 0.7, widthM: 1.7 },
    ],
    tunnels: [
      { confidence: 0.8, widthM: 2 },
      { confidence: 0.1, widthM: 2 },
    ],
    metals: [{ confidence: 0.6 }, { confidence: 0.5 }],
    waters: [{ confidence: 0.4 }],
  });

  it("kimliği GÖRÜNÜR liste sırasına göre üretir (süzülen yapı kaydırır)", () => {
    const s = structures();
    // %50 çizim eşiği: 0.2 güvenli oda ve 0.1 güvenli tünel sahnede yok.
    const opts = { displayConfidencePercent: 50, symmetryPercent: 0 };
    expect(focusIdForStructure(s.chambers[0], "chamber", s, opts)).toBe("chamber-0");
    expect(focusIdForStructure(s.chambers[2], "chamber", s, opts)).toBe("chamber-1");
    expect(focusIdForStructure(s.chambers[1], "chamber", s, opts)).toBeNull();
    expect(focusIdForStructure(s.tunnels[1], "tunnel", s, opts)).toBeNull();
    // Metal/su sahnede süzülmez — sıra dizinin sırasıdır.
    expect(focusIdForStructure(s.metals[1], "metal", s, opts)).toBe("metal-1");
    expect(focusIdForStructure(s.waters[0], "water", s, opts)).toBe("water-0");
  });

  it("eşik değişince kimlik güncel sahneyi izler", () => {
    const s = structures();
    const strict = focusIdForStructure(s.chambers[2], "chamber", s, { displayConfidencePercent: 80 });
    expect(strict).toBeNull(); // %70 güven %80 eşiğinin altında → çizilmez
    expect(focusIdForStructure(s.chambers[1], "chamber", s, { displayConfidencePercent: 10 })).toBe("chamber-1");
  });

  it("simetri süzgeci de kimliği kaydırır", () => {
    const s = {
      chambers: [
        { confidence: 0.9, geometry: { symmetryIndex: 0.2 } },
        { confidence: 0.9, geometry: { symmetryIndex: 0.8 } },
      ],
    };
    const opts = { symmetryPercent: 50 };
    expect(focusIdForStructure(s.chambers[0], "chamber", s, opts)).toBeNull();
    expect(focusIdForStructure(s.chambers[1], "chamber", s, opts)).toBe("chamber-0");
  });

  it("bilinmeyen veya eksik yapı için kimlik uydurmaz", () => {
    const s = structures();
    expect(focusIdForStructure({ confidence: 0.9 }, "chamber", s)).toBeNull();
    expect(focusIdForStructure(null, "chamber", s)).toBeNull();
    expect(focusIdForStructure(s.chambers[0], "yok", s)).toBeNull();
    expect(focusIdForStructure(s.chambers[0], "chamber", {})).toBeNull();
    expect(focusIdForStructure(s.chambers[0], "chamber", { chambers: [null, s.chambers[0]] })).toBe("chamber-1");
  });

  it("visibleStructureLists sahnedeki süzgeçle aynı listeleri verir", () => {
    const s = structures();
    const lists = visibleStructureLists(s, { displayConfidencePercent: 50 });
    expect(lists.chambers).toHaveLength(2);
    expect(lists.tunnels).toHaveLength(1);
    expect(lists.metals).toHaveLength(2);
    expect(lists.waters).toHaveLength(1);
    // Bozuk girdide boş listeler (uydurma yok)
    expect(visibleStructureLists(null).chambers).toEqual([]);
  });
});
