import { describe, expect, it } from "vitest";
import {
  DEPTH_CLOUD_MIN_DEPTH_M,
  buildDepthCloudData,
  depthCellsFromAnalysis,
  depthColor,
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

  it("renk derinlik bandından gelir: sığ sıcak, derin soğuk", () => {
    const [rShallow, , bShallow] = depthColor(1);
    const [rDeep, , bDeep] = depthColor(14);
    expect(rShallow).toBeGreaterThan(rDeep);
    expect(bDeep).toBeGreaterThan(bShallow);
    expect(depthColor(-1)).toEqual([0.35, 0.45, 0.55]);
  });
});
