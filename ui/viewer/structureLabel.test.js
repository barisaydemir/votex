import { describe, it, expect } from "vitest";
import { structurePrefix, structureBadgeText } from "./structureLabel.js";

describe("structureLabel — tek kaynak rozet metni", () => {
  it("tür öneki: oda O, tünel T, metal M", () => {
    expect(structurePrefix("chamber")).toBe("O");
    expect(structurePrefix("tunnel")).toBe("T");
    expect(structurePrefix("metal")).toBe("M");
  });

  it("bilinmeyen türde önek uydurulmaz", () => {
    expect(structurePrefix("dot")).toBe("");
    expect(structurePrefix(undefined)).toBe("");
  });

  it("rozet metni numarayı önekle taşır (2B harita ve 3B aynı metni okur)", () => {
    expect(structureBadgeText("chamber", 1)).toBe("O1");
    expect(structureBadgeText("tunnel", 2)).toBe("T2");
    expect(structureBadgeText("metal", 14)).toBe("M14");
  });

  it("yeni bulunan tespitte ★ öneki metnin başında", () => {
    expect(structureBadgeText("metal", 3, true)).toBe("★M3");
    expect(structureBadgeText("metal", 3, false)).toBe("M3");
  });
});
