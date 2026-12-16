import { describe, expect, it } from "vitest";

import {
  THERMAL_MIN_SPAN_C,
  THERMAL_STALE_ROWS,
  drawThermal,
  thermalColor,
  thermalScale,
  thermalSummary,
  thermalText,
} from "./thermalView.js";

function frame(fill = 237) {
  return { pixels: new Array(64).fill(fill), age: new Array(64).fill(0) };
}

describe("thermalSummary", () => {
  it("en sıcak pikselin yerini ve °C değerini bulur", () => {
    const up = frame();
    up.pixels[2 * 8 + 5] = 340;
    const s = thermalSummary(up);
    expect(s.known).toBe(64);
    expect(s.maxC).toBeCloseTo(34.0, 5);
    expect(s.minC).toBeCloseTo(23.7, 5);
    expect(s.hot).toEqual({ index: 21, row: 2, col: 5 });
  });

  it("okunmamış pikseli saymaz, bayatı ayrı sayar", () => {
    const up = frame();
    up.pixels[0] = null;
    up.age[10] = THERMAL_STALE_ROWS + 1;
    up.age[11] = THERMAL_STALE_ROWS;
    const s = thermalSummary(up);
    expect(s.known).toBe(63);
    expect(s.stale).toBe(1);
  });

  it("boş karede değer uydurmaz", () => {
    expect(thermalSummary({ pixels: new Array(64).fill(null) })).toMatchObject({ known: 0, hot: null });
    expect(thermalText(thermalSummary({}))).toContain("henüz okunmadı");
  });
});

describe("thermalScale", () => {
  it("durgun sahnede aralığı en az THERMAL_MIN_SPAN_C açar", () => {
    const sc = thermalScale(thermalSummary(frame()));
    expect(sc.hi - sc.lo).toBeCloseTo(THERMAL_MIN_SPAN_C, 5);
    expect((sc.hi + sc.lo) / 2).toBeCloseTo(23.7, 5);
  });

  it("geniş aralığı olduğu gibi kullanır", () => {
    const up = frame();
    up.pixels[5] = 397;
    expect(thermalScale(thermalSummary(up))).toEqual({ lo: expect.closeTo(23.7, 5), hi: expect.closeTo(39.7, 5) });
  });
});

describe("thermalColor", () => {
  it("uçları ve sınır dışını kırpar", () => {
    expect(thermalColor(0)).toEqual([12, 6, 40]);
    expect(thermalColor(1)).toEqual([255, 250, 210]);
    expect(thermalColor(-3)).toEqual(thermalColor(0));
    expect(thermalColor(NaN)).toEqual(thermalColor(0));
  });

  it("sıcaklıkla parlaklık artar", () => {
    const lum = (t) => thermalColor(t).reduce((a, b) => a + b, 0);
    for (let i = 0; i < 10; i += 1) expect(lum((i + 1) / 10)).toBeGreaterThan(lum(i / 10));
  });
});

describe("thermalText", () => {
  it("en sıcak/soğuk ve eksik/bayat sayısını yazar", () => {
    const up = frame();
    up.pixels[63] = 290;
    up.pixels[1] = null;
    up.age[30] = 99;
    const text = thermalText(thermalSummary(up));
    expect(text).toContain("en sıcak 29,0 °C (sıra 8, sütun 8)");
    expect(text).toContain("en soğuk 23,7 °C");
    expect(text).toContain("1 piksel okunmadı");
    expect(text).toContain("1 piksel bayat");
  });
});

describe("drawThermal", () => {
  it("tuval yoksa yalnız özet döner", () => {
    expect(drawThermal(null, frame()).known).toBe(64);
  });

  it("64 hücre + en sıcak çerçevesi çizer, bayatı soluk boyar", () => {
    const fills = [];
    const ctx = {
      clearRect() {},
      fillRect() { fills.push(this.fillStyle); },
      strokeRect() { this.stroked = true; },
    };
    const canvas = { width: 128, height: 128, getContext: () => ctx };
    const up = frame();
    up.age[0] = 99;
    up.pixels[1] = null;
    drawThermal(canvas, up);
    expect(fills).toHaveLength(64);
    expect(fills[0]).toMatch(/,0\.35\)$/);
    expect(fills[1]).toBe("rgba(128,128,128,0.25)");
    expect(fills[2]).toMatch(/,1\)$/);
    expect(ctx.stroked).toBe(true);
  });
});
