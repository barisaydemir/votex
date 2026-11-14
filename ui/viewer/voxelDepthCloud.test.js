import { describe, expect, it } from "vitest";
import {
  ANOMALY_COLORS,
  ANOMALY_MIN_FOOTPRINT_M,
  DEPTH_BAND_MID_M,
  DEPTH_BAND_SHALLOW_M,
  DEPTH_CLOUD_MIN_DEPTH_M,
  buildAnomalyOutlines,
  buildAnomalyPoints,
  buildDepthCloudData,
  depthBandLegendText,
  depthCellsFromAnalysis,
  depthColor,
  measuredExtent,
} from "./voxelDepthCloud.js";

describe("voxelDepthCloud — gerçek ölçümden noktasal derinlik", () => {
  it("analizden yalnız ÖLÇÜLMÜŞ derinliği olan hücreleri seçer", () => {
    const analysis = {
      depth: {
        depthGrid: [
          { x: 1, y: 1, depth: 2.5, magnetic: 100 },
          { x: 2, y: 2, depth: 0, magnetic: 100 },
          { x: 3, y: 3, depth: null, magnetic: 100 },
          { x: 4, y: 4, depth: "bozuk", magnetic: 100 },
          { x: 5, y: 5, depth: DEPTH_CLOUD_MIN_DEPTH_M, magnetic: 100 },
        ],
      },
    };
    const cells = depthCellsFromAnalysis(analysis);
    expect(cells).toHaveLength(1);
    expect(cells[0].depth).toBe(2.5);
  });

  it("analiz yoksa boş döner (uydurma hücre yok)", () => {
    expect(depthCellsFromAnalysis(null)).toEqual([]);
    expect(depthCellsFromAnalysis({})).toEqual([]);
    expect(depthCellsFromAnalysis({ depth: { depthGrid: null } })).toEqual([]);
  });

  it("hücreleri sahne koordinatına çevirir: Y = −derinlik", () => {
    const cloud = buildDepthCloudData({
      frame: { widthM: 10, lengthM: 10 },
      depthCells: [{ x: 2, y: 3, depth: 4, magnetic: 80 }],
    });
    expect(cloud.count).toBe(1);
    expect(cloud.positions[0]).toBeCloseTo(-3); // 2 − 10/2
    expect(cloud.positions[1]).toBeCloseTo(-4); // −derinlik
    expect(cloud.positions[2]).toBeCloseTo(-2); // 3 − 10/2
  });

  it("çerçeve yoksa ÖLÇÜLEN yayılımdan kurulur (uydurma metraj yok)", () => {
    const cloud = buildDepthCloudData({
      depthCells: [
        { x: 7, y: 4, depth: 2, magnetic: 10 },
        { x: 3, y: 9, depth: 6, magnetic: 20 },
      ],
    });
    expect(cloud.widthM).toBe(7);
    expect(cloud.lengthM).toBe(9);
    expect(cloud.peakDepthM).toBe(6);
    expect(cloud.maxAbs).toBe(20);
  });

  it("parlaklık ölçülen genliğin tur içi maksimuma oranıdır", () => {
    const cloud = buildDepthCloudData({
      depthCells: [
        { x: 1, y: 1, depth: 2, magnetic: 300 },
        { x: 2, y: 2, depth: 2, magnetic: 75 },
        { x: 3, y: 3, depth: 2, magnetic: 0 },
      ],
    });
    expect(Array.from(cloud.intensities)).toEqual([1, 0.25, 0]);
  });

  it("bozuk koordinatlı hücre çizilmez (0'a yerleştirilmez)", () => {
    const cloud = buildDepthCloudData({
      depthCells: [
        { x: null, y: 1, depth: 2, magnetic: 10 },
        { x: 1, y: "", depth: 2, magnetic: 10 },
        { x: 1, y: 1, depth: 2, magnetic: 10 },
      ],
    });
    expect(cloud.count).toBe(1);
  });

  it("veri yoksa 0 nokta döner", () => {
    const cloud = buildDepthCloudData({ depthCells: [] });
    expect(cloud.count).toBe(0);
    expect(cloud.positions).toHaveLength(0);
    expect(cloud.peakDepthM).toBe(0);
  });

  it("güven düşükse renk nötre soluklaşır; güven yoksa renk değişmez", () => {
    const cloud = buildDepthCloudData({
      depthCells: [
        { x: 1, y: 1, depth: 2, magnetic: 10, confidence: 1 },
        { x: 2, y: 2, depth: 2, magnetic: 10, confidence: 0.1 },
        { x: 3, y: 3, depth: 2, magnetic: 10 },
      ],
      frame: { widthM: 4, lengthM: 4 },
    });
    const high = [cloud.colors[0], cloud.colors[1], cloud.colors[2]];
    const low = [cloud.colors[3], cloud.colors[4], cloud.colors[5]];
    const plain = [cloud.colors[6], cloud.colors[7], cloud.colors[8]];
    // Düşük güven nötr griye (0,55) daha yakın; yüksek güven taban palete yakın.
    expect(Math.abs(low[0] - 0.55)).toBeLessThan(Math.abs(high[0] - 0.55));
    // Güven alanı yoksa renk taban paletin kendisi (ikinci bir varsayım yok).
    const base = depthColor(2);
    plain.forEach((value, index) => expect(value).toBeCloseTo(base[index], 5));
  });

  it("tespit ayak izi + derinlik çubuğu ÖLÇÜLEN ölçüden kurulur", () => {
    const outlines = buildAnomalyOutlines([
      { type: "metal", x: 2, y: -4, z: 3, widthM: 2, lengthM: 1, depthKnown: true },
      { type: "void", x: -1, y: -2, z: 0, widthM: 0, lengthM: 0, depthKnown: true },
      // Derinliği bilinmeyen tespit çizilmez.
      { type: "metal", x: 0, y: -5, z: 0, depthKnown: false },
    ]);
    expect(outlines.count).toBe(2);
    expect(outlines.positions).toHaveLength(2 * 10 * 3);
    // İlk köşe: x − widthM/2, y = −derinlik, z − lengthM/2
    expect(outlines.positions[0]).toBeCloseTo(1);
    expect(outlines.positions[1]).toBeCloseTo(-4);
    expect(outlines.positions[2]).toBeCloseTo(2.5);
    // Çubuğun üst ucu yüzeyde (y=0) biter: köşe 10'uncu → 27,28,29.
    expect(outlines.positions[27]).toBeCloseTo(2);
    expect(outlines.positions[28]).toBeCloseTo(0);
    expect(outlines.positions[29]).toBeCloseTo(3);
    // Ölçüsüz tespit en küçük ayak iziyle çizilir (sıfır genişlik olmaz).
    expect(outlines.positions[30]).toBeCloseTo(-1 - ANOMALY_MIN_FOOTPRINT_M / 2);
  });

  it("legend derinlik bantları sabitlerden gelir (ikinci eşik listesi yok)", () => {
    // Metin doğrudan dışa açılan sabitlerle kurulur: biri değişirse etiket de değişir.
    expect(depthBandLegendText()).toBe(
      `sığ 0–${DEPTH_BAND_SHALLOW_M} m · orta ${DEPTH_BAND_SHALLOW_M}–${DEPTH_BAND_MID_M} m · derin ${DEPTH_BAND_MID_M} m+`,
    );
  });

  it("harita ölçüsü ÖLÇÜLEN yayılımdan büyür/küçülür", () => {
    const narrow = measuredExtent([
      { x: 4, y: 4 },
      { x: 5, y: 5 },
    ]);
    const wide = measuredExtent([
      { x: 0, y: 0 },
      { x: 12, y: 8 },
    ]);
    expect(wide.widthM).toBeGreaterThan(narrow.widthM);
    expect(wide.lengthM).toBeGreaterThan(narrow.lengthM);
    expect(wide.centerX).toBe(6);
    expect(wide.centerY).toBe(4);
    // Bozuk koordinat ölçüye girmez; ölçülemeyen veri null (uydurma çerçeve yok).
    expect(measuredExtent([{ x: null, y: 1 }])).toBeNull();
    expect(measuredExtent([])).toBeNull();
  });

  it("verilen merkez bulutu ölçülen yayılımın ortasına koyar", () => {
    const cloud = buildDepthCloudData({
      depthCells: [
        { x: 4, y: 4, depth: 2, magnetic: 10 },
        { x: 6, y: 8, depth: 3, magnetic: 10 },
      ],
      frame: { widthM: 4, lengthM: 6 },
      center: { xM: 5, yM: 6 },
    });
    expect(cloud.positions[0]).toBeCloseTo(-1); // 4 − 5
    expect(cloud.positions[2]).toBeCloseTo(-2); // 4 − 6
    expect(cloud.positions[3]).toBeCloseTo(1); // 6 − 5
    expect(cloud.positions[5]).toBeCloseTo(2); // 8 − 6
  });

  it("tespitler renkli işaret olur: boşluk camgöbeği, metal kırmızı", () => {
    const points = buildAnomalyPoints([
      { type: "void", x: 5, y: -3, z: 2, depthKnown: true },
      { type: "metal", x: 0, y: -7, z: 0, depthKnown: true },
      // Derinliği ölçülemeyen tespit çizilmez (nötr 5 m ölçüm gibi gösterilmez).
      { type: "metal", x: 1, y: -5, z: 1, depthKnown: false },
    ]);
    expect(points.count).toBe(2);
    expect(Array.from(points.kinds)).toEqual(["void", "metal"]);
    expect(points.colors[0]).toBeCloseTo(ANOMALY_COLORS.void[0]);
    expect(points.colors[2]).toBeCloseTo(ANOMALY_COLORS.void[2]);
    expect(points.colors[3]).toBeCloseTo(ANOMALY_COLORS.metal[0]);
    // Tespit koordinatı zaten sahne uzayında — aynen yerleşir.
    expect(points.positions[0]).toBeCloseTo(5);
    expect(points.positions[1]).toBeCloseTo(-3);
    expect(points.positions[2]).toBeCloseTo(2);
  });

  it("harita METRE koordinatını okur: worldX/worldY varsa x/y kullanılmaz", () => {
    const cloud = buildDepthCloudData({
      depthCells: [
        { x: 0.1, y: 0.1, worldX: -4, worldY: -2, depth: 3, magnetic: 10 },
        { x: 0.9, y: 0.9, worldX: 4, worldY: 2, depth: 5, magnetic: 20 },
      ],
      frame: { widthM: 8, lengthM: 4 },
      center: { xM: 0, yM: 0 },
    });
    expect(cloud.positions[0]).toBeCloseTo(-4);
    expect(cloud.positions[2]).toBeCloseTo(-2);
    expect(cloud.positions[3]).toBeCloseTo(4);
    expect(cloud.positions[5]).toBeCloseTo(2);
  });

  it("renk derinlik bandından gelir: sığ sıcak, derin soğuk", () => {
    const [rShallow, , bShallow] = depthColor(1);
    const [rDeep, , bDeep] = depthColor(14);
    expect(rShallow).toBeGreaterThan(rDeep);
    expect(bDeep).toBeGreaterThan(bShallow);
    expect(depthColor(-1)).toEqual([0.35, 0.45, 0.55]);
  });
});
