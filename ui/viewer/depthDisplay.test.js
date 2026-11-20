import { describe, expect, it } from "vitest";
import { formatDepthUnit, depthUnitValue, depthUnitNote } from "./depthDisplay.js";

describe("metric depth display", () => {
  it.each([[0.01, 3, 300], [0.001, 3, 3000], [1, 3, 3]])("reverses CSV scale %s without mutating data", (scale, value, raw) => {
    const csv = { sphere: { scaleApplied: scale } };
    expect(depthUnitValue(value, csv)).toBe(raw);
    expect(formatDepthUnit(value, csv)).toBe(`${raw.toFixed(2)} m`);
    expect(csv.sphere.scaleApplied).toBe(scale);
    expect(depthUnitNote(csv)).toContain("ham CSV");
  });
  it("çerçeve biriminde \"m\" yazmaz (adım ızgarası metre iddiası taşımaz)", () => {
    expect(formatDepthUnit(2.4, { depthUnit: "frame" }, 1)).toBe("2.4 birim");
    expect(formatDepthUnit(2.4, { depthUnit: "m" }, 1)).toBe("2.4 m");
    // Ölçek/geometri değişmez: yalnız sözcük.
    expect(formatDepthUnit(2.4, { depthUnit: "frame" }, 1)).toContain("2.4");
  });

  it("never uses CSV scaling for an inferred scene", () => {
    expect(formatDepthUnit(3, { depthDisplaySource: "scene", sphere: { scaleApplied: 0.01 } })).toBe("3.00 m");
    expect(formatDepthUnit(3)).toBe("3.00 m");
    expect(depthUnitNote()).toContain("sahne metre");
  });
  it("preserves zero and signs; missing values are not invented", () => {
    expect(formatDepthUnit(0)).toBe("0.00 m");
    expect(formatDepthUnit(-2)).toBe("-2.00 m");
    for (const value of [null, undefined, "", NaN, Infinity]) expect(formatDepthUnit(value)).toBe("—");
    expect(formatDepthUnit(2, { depthDisplayScale: 0 })).toBe("2.00 m");
  });
  });
