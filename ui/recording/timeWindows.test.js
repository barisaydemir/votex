import { describe, it, expect } from "vitest";
import {
  TIME_WINDOW_COUNT,
  sameMeasurement,
  sliceIntoWindows,
  temporalRepeats,
  timeWindowVerdict,
} from "./timeWindows.js";

const det = (over = {}) => ({
  type: "void",
  x: 0,
  z: 0,
  widthM: 2,
  lengthM: 2.2,
  tier: "confirmed",
  ...over,
});

describe("timeWindows — dilimleme", () => {
  it("eşit ardışık pencerelere böler, son pencere kalanı alır", () => {
    const points = Array.from({ length: 10 }, (_, i) => ({ i }));
    const windows = sliceIntoWindows(points, 4);
    expect(windows).toHaveLength(4);
    expect(windows.map((w) => w.length)).toEqual([2, 2, 2, 4]);
    expect(windows[3].map((p) => p.i)).toEqual([6, 7, 8, 9]);
  });

  it("boş kayıt pencere üretmez; nokta sayısı pencereden azsa pencere sayısı düşer", () => {
    expect(sliceIntoWindows([], 8)).toEqual([]);
    expect(sliceIntoWindows([{ i: 0 }, { i: 1 }], 8)).toHaveLength(2);
  });

  it("örtüşmeli bölme her pencereyi tam boyda tutar ve sona oturur", () => {
    const points = Array.from({ length: 100 }, (_, i) => ({ i }));
    const windows = sliceIntoWindows(points, 4, { overlap: 0.5 });
    expect(windows).toHaveLength(4);
    expect(windows.every((w) => w.length === windows[0].length)).toBe(true);
    expect(windows[0][0].i).toBe(0);
    expect(windows[3][windows[3].length - 1].i).toBe(99);
    // Örtüşme: ardışık pencereler aynı noktaları paylaşır.
    expect(windows[0].at(-1).i).toBeGreaterThanOrEqual(windows[1][0].i);
  });

  it("varsayılan pencere sayısı sabittir", () => {
    const points = Array.from({ length: 80 }, (_, i) => ({ i }));
    expect(sliceIntoWindows(points)).toHaveLength(TIME_WINDOW_COUNT);
  });
});

describe("timeWindows — eşleştirme ve tekrar", () => {
  it("aynı ölçü + yakın merkez aynı ölçüm sayılır", () => {
    expect(sameMeasurement(det(), det({ x: 0.4 }), { maxCenterM: 1 })).toBe(true);
    expect(sameMeasurement(det(), det({ x: 3 }), { maxCenterM: 1 })).toBe(false);
    // Ölçü bandı farklıysa yakınlık yetmez.
    expect(sameMeasurement(det(), det({ x: 0.2, widthM: 9, lengthM: 9 }), { maxCenterM: 1 })).toBe(false);
  });

  it("tekrar yalnız AYRI pencerelerde sayılır", () => {
    const target = det();
    const perWindow = [
      [det()],
      [],
      [det({ x: 0.3 })],
      [det({ x: 6 })],
    ];
    const [row] = temporalRepeats([target], perWindow, { maxCenterM: 1 });
    expect(row.windows).toEqual([0, 2]);
    expect(row.repeat).toBe(2);
  });

  it("hüküm: tekrar + onay → draw, biri → candidate, hiçbiri → drop", () => {
    const detections = [
      det(),                       // 2 pencerede + onaylı → draw
      det({ x: 5, tier: "noise" }), // 1 pencerede + onaysız → drop
      det({ x: 9 }),               // tekrar yok, onaylı → candidate
    ];
    const repeats = [
      { index: 0, repeat: 2 },
      { index: 1, repeat: 1 },
      { index: 2, repeat: 0 },
    ];
    const out = timeWindowVerdict({ detections, repeats });
    expect(out.rows.map((r) => r.verdict)).toEqual(["draw", "drop", "candidate"]);
    expect(out.counts).toEqual({ total: 3, draw: 1, candidate: 1, drop: 1 });
  });

  it("tek pencere tekrar sayılmaz (minWindows = 2)", () => {
    const out = timeWindowVerdict({ detections: [det()], repeats: [{ index: 0, repeat: 1 }] });
    expect(out.rows[0].verdict).toBe("candidate");
  });
});
