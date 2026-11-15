import { describe, expect, it } from "vitest";
import { AREA_SOURCE, resolveAreaFrame } from "../positionFrame.js";
import { stepGridPoints } from "../stepGrid.js";
import { planLiveGrid } from "../liveGridPlan.js";
import { planBounds } from "../livePlanMap.js";
import { radarDataPose, radarFitPose } from "../../ui/voxelRadarController.js";
import { buildDepthCloudData, frameExtent } from "../../viewer/voxelDepthCloud.js";

const THIN = { widthM: 10.82, lengthM: 1.97 };

function track(spanX = 10.72, spanY = 1.87) {
  return {
    ok: true,
    points: [
      { x: 0, y: 0 },
      { x: spanX, y: spanY },
    ],
  };
}

describe("resolveAreaFrame — tek alan kararı", () => {
  it("kayıt künyesindeki gerçek alan izden ÖNCE gelir", () => {
    const area = resolveAreaFrame({
      track: track(),
      declared: { widthM: 24, lengthM: 15 },
    });
    expect(area.source).toBe(AREA_SOURCE.DECLARED);
    expect(area.frame).toMatchObject({ widthM: 24, lengthM: 15 });
  });

  it("canlıda iz varsa alan izden gelir (beyan yokken)", () => {
    const area = resolveAreaFrame({ track: track(), declared: null, preferTrack: true });
    expect(area.source).toBe(AREA_SOURCE.POSITION);
    expect(area.frame.widthM).toBeCloseTo(10.82, 6);
    expect(area.frame.lengthM).toBeCloseTo(1.97, 6);
  });

  it("iz ve beyan yoksa sabit görünüm yedeği — örnek sayısı alanı büyütmez", () => {
    const few = resolveAreaFrame({ track: null, declared: null });
    const points = Array.from({ length: 200 }, (_, i) => ({ x: (i / 199) * 10.72, y: (i / 199) * 1.87 }));
    const many = resolveAreaFrame({ track: { ok: true, points }, declared: null });
    expect(few.source).toBe(AREA_SOURCE.FALLBACK);
    // Çok noktalı iz kendi yayılımını taşır; karekök/örnek sayısı devreye girmez.
    expect(many.frame.widthM).toBeCloseTo(10.82, 6);
    expect(many.frame.lengthM).toBeCloseTo(1.97, 6);
    expect(many.frame.widthM).not.toBeCloseTo(Math.sqrt(200), 6);
  });
});

describe("ince iz (10,82 × 1,97 m) — 3B · 2B · radar aynı sayı", () => {
  it("ızgara, harita, radar pozu ve nokta bulutu aynı alanı/merkezi kullanır", () => {
    const rows = Array.from({ length: 900 }, (_, i) => [i + 1, (i % 17) + 1]);
    const grid = stepGridPoints({ rows, frame: THIN, frameSource: AREA_SOURCE.POSITION });
    expect(grid.ok).toBe(true);

    const plan = planLiveGrid({ frame: THIN, points: grid.points, originAtZero: true });
    expect(plan).not.toBeNull();
    expect(plan.frame.widthM).toBeCloseTo(THIN.widthM, 2);
    expect(plan.frame.lengthM).toBeCloseTo(THIN.lengthM, 2);
    expect(plan.origin).toEqual({ x: 0, y: 0 });

    const bounds = planBounds({ frame: plan.frame, origin: plan.origin });
    expect(bounds.xMax - bounds.xMin).toBeCloseTo(THIN.widthM, 2);
    expect(bounds.yMax - bounds.yMin).toBeCloseTo(THIN.lengthM, 2);

    const cells = [
      { x: 0.5, y: 0.5, depth: 0.8, magnetic: 10 },
      { x: 0.25, y: 0.75, depth: 0.4, magnetic: 6 },
    ];
    const pose = radarDataPose(cells, plan.frame);
    expect(pose.extent.widthM).toBeCloseTo(THIN.widthM, 6);
    expect(pose.extent.lengthM).toBeCloseTo(THIN.lengthM, 6);
    expect(pose.extent.centerX).toBeCloseTo(THIN.widthM / 2, 6);
    expect(pose.extent.centerY).toBeCloseTo(THIN.lengthM / 2, 6);

    const cloud = buildDepthCloudData({ depthCells: cells, frame: plan.frame });
    expect(cloud.widthM).toBeCloseTo(THIN.widthM, 6);
    expect(cloud.lengthM).toBeCloseTo(THIN.lengthM, 6);
    expect(cloud.count).toBe(2);

    // Dejenere kamera yok: kısa eksen 2 m tabanıyla kadraj kurulur.
    const fit = radarFitPose({
      widthM: pose.extent.widthM,
      lengthM: pose.extent.lengthM,
      peakDepthM: pose.peakDepthM,
    });
    expect(fit.position.every(Number.isFinite)).toBe(true);
    expect(fit.target.every(Number.isFinite)).toBe(true);
    expect(Math.hypot(...fit.position)).toBeGreaterThanOrEqual(6);
  });

  it("frameExtent geçersiz çerçevede uydurma ölçü üretmez", () => {
    expect(frameExtent(null)).toBeNull();
    expect(frameExtent({ widthM: 0, lengthM: 2 })).toBeNull();
  });
});
