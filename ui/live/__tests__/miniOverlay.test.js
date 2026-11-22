import { describe, expect, it } from "vitest";
import { miniDepthView, miniHeadingText } from "../miniOverlay.js";

const measured = (depthM) => ({ x: 1, z: 2, depthKnown: true, depthM });

describe("miniDepthView", () => {
  it("ölçüm yoksa 'ölçülmedi' yazar ve cetvel boş kalır", () => {
    expect(miniDepthView([])).toEqual({ text: "ölçülmedi", ticks: [] });
  });

  it("derinliği ölçülmemiş tespit uydurmaz", () => {
    expect(miniDepthView([{ x: 1, z: 2, depthKnown: false }]).text).toBe("ölçülmedi");
  });

  it("ölçülmüş en derin noktayı ve cetvel işaretlerini verir", () => {
    const view = miniDepthView([measured(0.8), measured(2.5)]);
    expect(view.text).toBe("en derin 2.5 m");
    expect(view.ticks.length).toBeGreaterThan(1);
    expect(view.ticks[0].label).toBe("0 m");
  });
});

describe("miniHeadingText", () => {
  it("yön yoksa 'yön yok' yazar", () => {
    expect(miniHeadingText(false, null)).toBe("yön yok");
    expect(miniHeadingText(true, NaN)).toBe("yön yok");
  });

  it("geçerli yönü 0–359 aralığına sarıp yuvarlar", () => {
    expect(miniHeadingText(true, 359.6)).toBe("0°");
    expect(miniHeadingText(true, -90)).toBe("270°");
    expect(miniHeadingText(true, 45.4)).toBe("45°");
  });
});
