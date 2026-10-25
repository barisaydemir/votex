import { describe, expect, it } from "vitest";
import { fieldSizeNote, fieldSizeStatusSuffix } from "../legacyFieldSize.js";
import { normalizeLegacyResult } from "../legacyNormalize.js";

describe("alan ölçüsü kaynağı (sonuç ekranı notu)", () => {
  it("operatör ölçüsünde uyarı üretmez (eski arşivler dahil)", () => {
    expect(fieldSizeNote("metadata")).toBe("");
    expect(fieldSizeNote("")).toBe("");
    expect(fieldSizeNote(undefined)).toBe("");
    expect(fieldSizeStatusSuffix("metadata")).toBe("");
  });

  it("ölçümden türetilen alanı ve temsilî 0,1 m'yi AÇIKÇA söyler", () => {
    expect(fieldSizeNote("data")).toBe("alan ölçüsü yok — sahne ölçülen sınırlardan kuruldu");
    expect(fieldSizeNote("MIXED")).toContain("bir ekseni girilmedi");
    expect(fieldSizeNote("assumed")).toContain("0,1 m temsilî");
    expect(fieldSizeStatusSuffix("data")).toBe(
      " · ⚠ alan ölçüsü yok — sahne ölçülen sınırlardan kuruldu",
    );
  });

  it("motorun kaynağı normalize sonuçta korunur (camelCase + snake_case)", () => {
    const camel = normalizeLegacyResult({ meta: { fieldSizeSource: "data" } });
    expect(camel.meta.fieldSizeSource).toBe("data");
    const snake = normalizeLegacyResult({ meta: { field_size_source: "assumed" } });
    expect(snake.meta.fieldSizeSource).toBe("assumed");
    const legacy = normalizeLegacyResult({ meta: { x_meters: 4, y_meters: 5 } });
    expect(legacy.meta.fieldSizeSource).toBe("");
    expect(fieldSizeStatusSuffix(legacy.meta.fieldSizeSource)).toBe("");
  });
});
