import { describe, it, expect } from "vitest";
import {
  suggestCsvUnit,
  appliedCsvUnit,
  unitFromScale,
  csvUnitSuffix,
  csvUnitLabel,
  csvUnitSelection,
  csvRawSpan,
  medianNeighbourStep,
  CSV_UNIT_SCALES,
} from "../csvUnits.js";

/** Düzgün aralıklı hat taraması (ham birim). */
function lineScan({ count = 30, step = 20, length = null } = {}) {
  const points = [];
  const span = length ?? step * (count - 1);
  for (let i = 0; i < count; i++) points.push({ x: (i / (count - 1)) * span, y: 0, magnetic: i });
  return points;
}

function grid({ cols = 20, rows = 20, step = 1 } = {}) {
  const points = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) points.push({ x: c * step, y: r * step, magnetic: r * cols + c });
  }
  return points;
}

describe("csvUnits — birim sözleşmesi", () => {
  it("ölçülmüş kanıt (ELIC küre) uygulanmış birimi 'measured' olarak taşır", () => {
    const csv = {
      unit: "cm",
      unitScale: 0.01,
      sphere: { unit: "cm", radiusUnits: 300, radiusM: 3, scaleApplied: 0.01 },
      points: grid(),
      xMin: -3, xMax: 3, yMin: -3, yMax: 3,
    };
    const s = suggestCsvUnit(csv);
    expect(s.unit).toBe("cm");
    expect(s.source).toBe("measured");
    expect(s.confident).toBe(true);
    expect(s.note).toContain("300");
    expect(s.note).toContain("3.00 m");
  });

  it("operatörün uyguladığı birim (küre yok) 'applied' ve güvenli", () => {
    const csv = {
      unit: "cm",
      unitScale: 0.01,
      points: grid(),
      xMin: 0, xMax: 6, yMin: 0, yMax: 6,
    };
    const s = suggestCsvUnit(csv);
    expect(s).toMatchObject({ unit: "cm", source: "applied", confident: true });
    expect(s.note).toContain("uygulandı");
  });

  it("ham ızgara taraması cm önerir — öneri 'doğrulanmadı' der", () => {
    const csv = {
      unit: "",
      unitScale: 1,
      points: lineScan({ count: 31, step: 20 }),
      xMin: 0, xMax: 600, yMin: 0, yMax: 0,
    };
    const s = suggestCsvUnit(csv);
    expect(s.unit).toBe("cm");
    expect(s.source).toBe("spacing");
    expect(s.confident).toBe(false);
    expect(s.note).toContain("doğrulanmadı");
    expect(s.note).toContain("6 m");
  });

  it("ham metre verisi m önerir (yayılım 40 birim)", () => {
    const csv = {
      unit: "",
      points: grid({ cols: 40, rows: 40, step: 0.5 }),
      xMin: 0, xMax: 19.5, yMin: 0, yMax: 19.5,
    };
    const s = suggestCsvUnit(csv);
    expect(s.unit).toBe("m");
    expect(s.confident).toBe(false);
  });

  it("mm verisi (yayılım 300 000 birim) mm önerir", () => {
    const csv = {
      unit: "",
      points: lineScan({ count: 31, step: 10000 }),
      xMin: 0, xMax: 300000, yMin: 0, yMax: 0,
    };
    const s = suggestCsvUnit(csv);
    expect(s.unit).toBe("mm");
  });

  it("hiçbir birim makul değilse öneri ÜRETİLMEZ ve metre iddiası yok", () => {
    const csv = {
      unit: "",
      points: grid({ cols: 4, rows: 4, step: 100000 }),
      xMin: 0, xMax: 300000, yMin: 0, yMax: 300000,
    };
    const s = suggestCsvUnit(csv);
    expect(s.unit).toBeNull();
    expect(s.source).toBe("none");
    expect(s.note).toContain("kanıtı yok");
  });

  it("nokta yoksa kanıt yok", () => {
    const s = suggestCsvUnit({ unit: "", points: [] });
    expect(s.unit).toBeNull();
    expect(s.source).toBe("none");
  });

  it("ölçü eki birim yokken 'birim' der (uydurma metre yok)", () => {
    expect(csvUnitSuffix({ unit: "cm" })).toBe(" m");
    expect(csvUnitSuffix({ unit: "" })).toBe(" birim");
    expect(csvUnitSuffix(null)).toBe(" birim");
    expect(csvUnitLabel({ unit: "mm" })).toBe("milimetre");
    expect(csvUnitLabel({ unit: "" })).toBe("birim");
  });

  it("ölçek ↔ etiket tek kaynaktan", () => {
    expect(unitFromScale(0.01)).toBe("cm");
    expect(unitFromScale(1)).toBe("m");
    expect(unitFromScale(0.001)).toBe("mm");
    expect(unitFromScale(0.5)).toBeNull();
    expect(CSV_UNIT_SCALES.cm).toBe(0.01);
  });

  it("uygulanan birim yoksa seçici öneriyi gösterir", () => {
    expect(csvUnitSelection({ unit: "m" })).toBe("m");
    const raw = { unit: "", points: lineScan({ count: 31, step: 20 }), xMin: 0, xMax: 600, yMin: 0, yMax: 0 };
    expect(csvUnitSelection(raw)).toBe("cm");
  });

  it("ham yayılım geriye dönük uyumlu (bounds yoksa noktalardan)", () => {
    const span = csvRawSpan({ points: grid({ cols: 5, rows: 3, step: 2 }) });
    expect(span.width).toBe(8);
    expect(span.length).toBe(4);
    // `unitScale: 1` ham veride de olur — tek başına metre sayılmaz.
    expect(appliedCsvUnit({ unitScale: 1 })).toBeNull();
    expect(appliedCsvUnit({ sphere: { unit: "cm", scaleApplied: 0.01 } })).toBe("cm");
  });

  it("ortanca komşu adımı düzgün ızgarada adımı verir", () => {
    expect(medianNeighbourStep({ points: grid({ cols: 10, rows: 10, step: 2 }) })).toBeCloseTo(2, 6);
    expect(medianNeighbourStep({ points: [{ x: 0, y: 0 }] })).toBeNull();
  });
});
