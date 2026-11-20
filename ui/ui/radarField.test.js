import { describe, expect, it } from "vitest";

import {
  RADAR_FIELD_MAX_BANDS,
  radarFieldDepthBands,
  radarFieldFocusLabel,
  radarFieldSliceLabel,
} from "./radarField.js";

describe("radarFieldDepthBands — saha derinlik skalası", () => {
  it("birim iddiası kaynağa bağlı: adım ızgarasında \"birim\" yazar", () => {
    const model = radarFieldDepthBands([{ depth: 2.4 }, { depth: 2.4 }], { unitWord: "birim" });
    expect(model.rangeLabel).toContain("birim");
    expect(model.bands[0].label).toBe("2.4 birim");
    expect(model.bands[0].title).toContain("birim");
    expect(model.bands[0].title).not.toContain(" m ");
    expect(radarFieldSliceLabel({ fromM: 2.4, toM: 2.6 }, "birim")).toBe("dilim: 2.4–2.6 birim");
  });

  it("ölçüm yoksa bant üretmez (0–15 m uydurulmaz)", () => {
    const model = radarFieldDepthBands([]);
    expect(model.visible).toBe(false);
    expect(model.bands).toEqual([]);
    expect(model.rangeLabel).toContain("Ölçülen derinlik yok");
  });

  it("geçersiz/sıfır derinlikleri atlar", () => {
    const model = radarFieldDepthBands([
      { depth: 0 },
      { depth: null },
      { depth: "x" },
      { depth: -2 },
      { depth: 1.4 },
    ]);
    expect(model.visible).toBe(true);
    expect(model.count).toBe(1);
    expect(model.min).toBe(1.4);
    expect(model.max).toBe(1.4);
  });

  it("ölçülen aralığı en fazla dört büyük banda böler; bantlar aralığı kapsar", () => {
    const model = radarFieldDepthBands([
      { depth: 0.7 },
      { depth: 1.2 },
      { depth: 2.0 },
      { depth: 3.4 },
    ]);
    expect(model.visible).toBe(true);
    expect(model.count).toBe(4);
    expect(model.bands.length).toBeLessThanOrEqual(RADAR_FIELD_MAX_BANDS);
    expect(model.bands[0].fromM).toBeCloseTo(0.7, 6);
    expect(model.bands.at(-1).toM).toBeCloseTo(3.4, 6);
    expect(model.bands.reduce((sum, band) => sum + band.count, 0)).toBe(4);
    expect(model.rangeLabel).toContain("0.7–3.4 m");
  });

  it("tek derinlikte sıfır genişlikli düğme yerine 1,2 m'lik kesit sunar", () => {
    const model = radarFieldDepthBands([{ depth: 2.4 }, { depth: 2.4 }]);
    expect(model.visible).toBe(true);
    expect(model.bands).toHaveLength(1);
    expect(model.bands[0].label).toBe("2.4 m");
    expect(model.bands[0].count).toBe(2);
    expect(model.bands[0].toM - model.bands[0].fromM).toBeCloseTo(1.2, 6);
  });

  it("dilim ve odak metinleri durumu dürüstçe yazar", () => {
    expect(radarFieldSliceLabel(null)).toBe("dilim: tüm derinlik");
    expect(radarFieldSliceLabel({ fromM: 1.2, toM: 3.4 })).toBe("dilim: 1.2–3.4 m");
    expect(radarFieldFocusLabel(false)).toBe("◱ Odak");
    expect(radarFieldFocusLabel(true)).toBe("◱ Odak açık");
  });
});
