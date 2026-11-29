import { describe, it, expect } from "vitest";
import {
  captureOriginAt,
  captureOriginOf,
  capturePointNormalised,
  captureRangeCellParts,
  captureScale,
  recordingFrameFromValues,
  recordingTrackOf,
  withCaptureRange,
  withMetricGeometry,
} from "./recordingRange.js";

const det = (over = {}) => ({ type: "void", x: 3, z: 4, widthM: 2, lengthM: 2.2, tier: "confirmed", ...over });

describe("recordingRange — çekim noktası", () => {
  it("çekim noktası kaydın İLK ölçümüdür (konum yoksa tarama ızgarası)", () => {
    expect(captureOriginOf({ points: [], radarPoints: [{ x: 1, y: 0, z: 2 }] })).toEqual({ x: 1, z: 2, inside: null });
    expect(captureOriginOf({ points: [{ x: 0.5, y: 0, z: -0.5 }], radarPoints: [{ x: 9, z: 9 }] })).toEqual({ x: 0.5, z: -0.5, inside: null });
    // Tarama ızgarası 2B'dir: `z` yoksa `y` düzlem koordinatıdır.
    expect(captureOriginOf({ points: [], radarPoints: [{ x: 1, y: 2 }] })).toEqual({ x: 1, z: 2, inside: null });
    expect(captureOriginOf({ points: [], radarPoints: [] })).toBeNull();
    expect(captureOriginOf(null)).toBeNull();
  });

  it("çekim noktası buildDataGrid yerleştirmesiyle TESPİT uzayına çevrilir", () => {
    const built = { frame: { widthM: 30, lengthM: 30 }, stats: { origin: { x: 0, y: 0 } } };
    // Veri (15, 15) → normalize (0,5, 0,5) → çerçeve merkezi (0, 0).
    expect(captureOriginOf({ radarPoints: [{ x: 15, y: 15 }] }, built)).toEqual({ x: 0, z: 0, inside: true });
    // Veri (0, 0) → çerçevenin sol-alt köşesi.
    expect(captureOriginOf({ radarPoints: [{ x: 0, y: 0 }] }, built)).toEqual({ x: -15, z: -15, inside: true });
  });

  it("çekim noktası taranan alanın DIŞINDA işaretlenir", () => {
    const built = { frame: { widthM: 30, lengthM: 30 }, stats: { origin: { x: 0, y: 0 } } };
    const origin = captureOriginOf({ radarPoints: [{ x: -5, y: 40 }] }, built);
    expect(origin.inside).toBe(false);
    expect(origin.x).toBe(-20);
  });

  it("alan dışı bayrağı tespitlere taşınır", () => {
    const [out] = withCaptureRange([det()], { origin: { x: 0, z: 0, inside: false }, unit: "m" });
    expect(out.captureOriginOutside).toBe(true);
    const [inside] = withCaptureRange([det()], { origin: { x: 0, z: 0, inside: true }, unit: "m" });
    expect(inside.captureOriginOutside).toBe(false);
    // Çerçeve yoksa (bilinmiyor) "dışında" DENMEZ.
    const [unknown] = withCaptureRange([det()], { origin: { x: 0, z: 0, inside: null }, unit: "m" });
    expect(unknown.captureOriginOutside).toBe(false);
  });

  it("uzaklık ve yön eklenir; birim metraj yoksa 'birim' der", () => {
    const [out] = withCaptureRange([det()], { origin: { x: 0, z: 0 }, unit: null });
    expect(out.captureRange.ok).toBe(true);
    expect(out.captureRange.rangeUnits).toBe(5);
    expect(out.captureRange.rangeM).toBeNull();
    expect(out.captureRangeText).toContain("birim");
    expect(out.captureRangeText).toContain("°");
  });

  it("operatör metrajı varsa metre yazar", () => {
    const [out] = withCaptureRange([det()], { origin: { x: 0, z: 0 }, unit: "m" });
    expect(out.captureRange.rangeM).toBe(5);
    expect(out.captureRangeText).toContain("5 m");
  });

  it("tablo hücresi mesafe/yön olarak ayrılır; çerçeve notu tekrar etmez", () => {
    const [out] = withCaptureRange([det()], { origin: { x: 0, z: 0 }, unit: null });
    const cell = captureRangeCellParts(out.captureRangeText);
    expect(cell.distance).toBe("5 birim");
    expect(cell.bearing).toContain("°");
    // Tam metinde kuyruk durur (title için), hücrede GÖRÜNMEZ.
    expect(out.captureRangeText).toContain("veri çerçevesi");
    expect(cell.distance).not.toContain("veri çerçevesi");
    expect(cell.bearing).not.toContain("veri çerçevesi");
    // Boş metin parça uydurmaz.
    expect(captureRangeCellParts("")).toEqual({ distance: "", bearing: "" });
    expect(captureRangeCellParts(null)).toEqual({ distance: "", bearing: "" });
  });

  it("çekim noktası yoksa tespitlere dokunulmaz", () => {
    const list = [det()];
    expect(withCaptureRange(list, { origin: null })).toBe(list);
  });

  it("operatör metrajı yalnız iki alan da doluysa çerçeve olur", () => {
    expect(recordingFrameFromValues("11", "6.3")).toEqual({ widthM: 11, lengthM: 6.3 });
    expect(recordingFrameFromValues("11", "")).toBeNull();
    expect(recordingFrameFromValues(null, null)).toBeNull();
    expect(recordingFrameFromValues(0, 6)).toBeNull();
    expect(recordingFrameFromValues(-2, 6)).toBeNull();
  });

  it("metraj ölçeği = veri sınırı / metraj (birim başına)", () => {
    const scale = captureScale({
      frame: { widthM: 11, lengthM: 6.3 },
      bounds: { xMin: 0, xMax: 22, yMin: 0, yMax: 12.6 },
    });
    expect(scale).toEqual({ x: 2, y: 2 });
    // Ölçek yoksa metre iddiası da yok.
    expect(captureScale({ frame: null, bounds: { xMin: 0, xMax: 22, yMin: 0, yMax: 12.6 } })).toBeNull();
    expect(captureScale({ frame: { widthM: 11, lengthM: 6.3 }, bounds: null })).toBeNull();
    expect(captureScale({ frame: { widthM: 0, lengthM: 6.3 }, bounds: { xMin: 0, xMax: 22, yMin: 0, yMax: 12 } })).toBeNull();
  });

  it("ölçek verilince uzaklık METRE yazılır", () => {
    const [out] = withCaptureRange([det()], {
      origin: { x: 0, z: 0 },
      unit: null,
      scale: { x: 2, y: 2 },
    });
    // (3, 4) birim, 2 birim/metre → 2,5 m.
    expect(out.captureRange.rangeM).toBe(2.5);
    expect(out.captureRangeText).toContain("2,5 m");
    expect(out.captureRangeText).not.toContain("birim");
  });

  it("konumu okunamayan tespit metin üretmez", () => {
    const [out] = withCaptureRange([det({ x: null })], { origin: { x: 0, z: 0 }, unit: "m" });
    expect(out.captureRange).toBeNull();
    expect(out.captureRangeText).toBe("");
  });
});

describe("recordingRange — operatör referans noktası", () => {
  const built = { frame: { widthM: 30, lengthM: 20 } };

  it("normalize nokta tespit uzayına çevrilir (0..1 → merkez 0)", () => {
    expect(captureOriginAt({ fx: 0.5, fy: 0.5 }, built)).toEqual({ x: 0, z: 0, inside: true });
    expect(captureOriginAt({ fx: 0, fy: 0 }, built)).toEqual({ x: -15, z: -10, inside: true });
    expect(captureOriginAt({ fx: 1, fy: 1 }, built)).toEqual({ x: 15, z: 10, inside: true });
    // Alan dışı referans işaretlenir (uzaklık yine noktadan noktaya).
    expect(captureOriginAt({ fx: -0.2, fy: 1.4 }, built)?.inside).toBe(false);
    // Çerçeve yoksa referans uygulanamaz.
    expect(captureOriginAt({ fx: 0.5, fy: 0.5 }, {})).toBeNull();
    expect(captureOriginAt(null, built)).toBeNull();
  });

  it("tespit noktası normalize edilir ve geri okunur (aynı fiziksel nokta)", () => {
    const point = { x: 7.5, z: -4 };
    const normalised = capturePointNormalised(point, built.frame);
    expect(normalised).toEqual({ fx: 0.75, fy: 0.3 });
    expect(captureOriginAt(normalised, built)).toEqual({ x: 7.5, z: -4, inside: true });
    expect(capturePointNormalised({ x: 1, z: 2 }, null)).toBeNull();
  });
});

describe("recordingRange — cihaz izi", () => {
  it("iz buildDataGrid yerleştirmesiyle sahne uzayına taşınır", () => {
    const built = { frame: { widthM: 10, lengthM: 5 }, stats: { origin: { x: 0, y: 0 } } };
    // `row`/`rows` HAM satır indeksidir: saat konum izi yokken bu sıradan akar.
    expect(recordingTrackOf({
      radarPoints: [{ x: 0, y: 0 }, { x: 5, y: 2.5 }, { x: 10, y: 5 }],
    }, built)).toEqual([
      { x: -5, z: -2.5, row: 0, rows: 3 },
      { x: 0, z: 0, row: 1, rows: 3 },
      { x: 5, z: 2.5, row: 2, rows: 3 },
    ]);

    // Metrajlı yolda iz de metre uzayına iner (tespitlerle AYNI ölçek).
    expect(recordingTrackOf({ points: [{ x: 10, y: 5 }] }, built, { scale: { x: 2, y: 1 } }))
      .toEqual([{ x: 2.5, z: 2.5, row: 0, rows: 1 }]);

    // Yerleştirme (origin/çerçeve) yoksa iz uydurulmaz.
    expect(recordingTrackOf({ points: [{ x: 1, y: 1 }] }, null)).toEqual([]);
    expect(recordingTrackOf({ points: [{ x: 1, y: 1 }] }, { frame: { widthM: 10, lengthM: 5 } })).toEqual([]);
  });

  it("ardışık aynı nokta tekrarlanmaz", () => {
    const built = { frame: { widthM: 10, lengthM: 5 }, stats: { origin: { x: 0, y: 0 } } };
    const points = [{ x: 5, y: 2.5 }, { x: 5, y: 2.5 }, { x: 6, y: 2.5 }];
    // Tekrar atılır AMA satır numarası korunur: duruş satırı oranı kaybolmaz.
    expect(recordingTrackOf({ points }, built)).toEqual([
      { x: 0, z: 0, row: 0, rows: 3 },
      { x: 1, z: 0, row: 2, rows: 3 },
    ]);
  });
});

describe("recordingRange — ölçü/derinlik/çizim geometrisi metreye", () => {
  it("ölçek yoksa liste DEĞİŞMEZ (metraj girilmediğinde davranış aynı)", () => {
    const list = [det()];
    expect(withMetricGeometry(list, { scale: null })).toBe(list);
    expect(withMetricGeometry(list, {})).toBe(list);
    expect(withMetricGeometry(list, { scale: { x: 0, y: 2 } })).toBe(list);
    expect(withMetricGeometry(list, { scale: { x: 2, y: -1 } })).toBe(list);
  });

  it("en → x, boy → z ölçeği; derinlik eksen ortalamasından", () => {
    const [out] = withMetricGeometry([det({
      x: 6,
      z: 8,
      y: -3,
      widthM: 2,
      lengthM: 4,
      depth: 3,
      size: 4,
    })], { scale: { x: 2, y: 4 } });
    // Eksen başına: x/2 · z/4 · en/2 · boy/4.
    expect(out.x).toBe(3);
    expect(out.z).toBe(2);
    expect(out.widthM).toBe(1);
    expect(out.lengthM).toBe(1);
    // Derinlik düşey eksen: (2 + 4) / 2 = 3 birim/metre → 1 m.
    expect(out.depth).toBe(1);
    expect(out.y).toBe(-1);
    expect(out.size).toBe(1);
    expect(out.depthUnit).toBe("m");
    // Uzaklık metni bu yardımcıdan gelmez; alanlar korunur.
    expect(out.type).toBe("void");
  });

  it("tünel uç noktaları da eksen ölçeğinden geçer", () => {
    const [out] = withMetricGeometry([det({
      x0: 2, x1: 6, z0: 4, z1: 12, widthM: 4, lengthM: 8,
    })], { scale: { x: 2, y: 4 } });
    expect(out.x0).toBe(1);
    expect(out.x1).toBe(3);
    expect(out.z0).toBe(1);
    expect(out.z1).toBe(3);
  });

  it("ölçüsü okunamayan tespit sayı uydurmaz", () => {
    const [out] = withMetricGeometry([det({ widthM: null, lengthM: null, depth: null, y: null })], {
      scale: { x: 2, y: 2 },
    });
    expect(out.widthM).toBeNull();
    expect(out.lengthM).toBeNull();
    expect(out.depth).toBeNull();
    expect(out.y).toBeNull();
    expect(out.depthUnit).toBe("m");
  });
});
