import { describe, expect, it } from "vitest";
import {
  bestPositionEstimate,
  PLAN_OVERLAY_MIN_PX,
  planOverlayText,
  planTrailOverlay,
  planUncertaintyEllipse,
} from "../planOverlay.js";

const bounds = (xMax = 10, yMax = 10) => ({ xMin: 0, xMax, yMin: 0, yMax });
const layout = { size: 320, ox: 0, oy: 0 };
const estimate = (extra = {}) => ({
  ok: true,
  trackId: "t1",
  x: 5,
  y: 5,
  uncertainty: 1,
  confidence: 0.8,
  observations: 8,
  ...extra,
});
const point = (pass, x, y) => ({ pass, x, y });

describe("planTrailOverlay", () => {
  it("iz yokken çizim üretmez", () => {
    expect(planTrailOverlay({ trails: null, bounds: bounds(), layout })).toBeNull();
    const empty = planTrailOverlay({ trails: {}, bounds: bounds(), layout });
    expect(empty.ok).toBe(false);
    expect(empty.reason).toBe("iz yok");
  });

  it("ölçülen izi harita pikseline çevirir", () => {
    const overlay = planTrailOverlay({
      trails: { t1: { id: "t1", points: [point(1, 0, 0), point(2, 5, 5), point(3, 10, 10)] } },
      bounds: bounds(),
      layout,
    });
    expect(overlay.ok).toBe(true);
    expect(overlay.points.map((p) => [p.px, p.py])).toEqual([[0, 0], [160, 160], [320, 320]]);
    expect(overlay.measured).toBe(3);
    expect(overlay.bridges).toBe(0);
  });

  it("kısa boşluğu köprüleyip işaretler", () => {
    const overlay = planTrailOverlay({
      trails: { t1: { id: "t1", points: [point(1, 0, 0), point(4, 3, 0)] } },
      bounds: bounds(),
      layout,
    });
    expect(overlay.bridges).toBe(2);
    expect(overlay.points.filter((p) => p.bridged).map((p) => p.px)).toEqual([32, 64]);
  });

  it("uzun boşlukta segmenti böler (uydurma çizgi yok)", () => {
    const overlay = planTrailOverlay({
      trails: { t1: { id: "t1", points: [point(1, 0, 0), point(6, 3, 0)] } },
      bounds: bounds(),
      layout,
    });
    expect(overlay.bridges).toBe(0);
    expect(overlay.segments).toHaveLength(2);
  });

  it("çerçeve yoksa çizim üretmez", () => {
    const overlay = planTrailOverlay({
      trails: { t1: { id: "t1", points: [point(1, 1, 1)] } },
      bounds: null,
      layout,
    });
    expect(overlay.ok).toBe(false);
    expect(overlay.reason).toBe("harita çerçevesi yok");
  });

  it("verilen izi seçer, yoksa en çok ölçümlü izi", () => {
    const trails = {
      a: { id: "a", points: [point(1, 1, 1)] },
      b: { id: "b", points: [point(1, 2, 2), point(2, 3, 3)] },
    };
    expect(planTrailOverlay({ trails, trackId: "a", bounds: bounds(), layout }).trackId).toBe("a");
    expect(planTrailOverlay({ trails, bounds: bounds(), layout }).trackId).toBe("b");
  });
});

describe("planUncertaintyEllipse", () => {
  it("kestirim yoksa elips çizmez ve sebep yazar", () => {
    const none = planUncertaintyEllipse({ estimate: null, bounds: bounds(), layout });
    expect(none.ok).toBe(false);
    expect(none.reason).toBe("konum kestirimi yok");
    const missing = planUncertaintyEllipse({
      estimate: estimate({ uncertainty: null }),
      bounds: bounds(),
      layout,
    });
    expect(missing.reason).toBe("belirsizlik ölçülmedi");
  });

  it("ölçülen belirsizliği piksele çevirir (kare çerçeve)", () => {
    const ellipse = planUncertaintyEllipse({
      estimate: estimate(),
      bounds: bounds(),
      layout,
    });
    expect(ellipse.ok).toBe(true);
    expect([ellipse.cx, ellipse.cy]).toEqual([160, 160]);
    expect([ellipse.rx, ellipse.ry]).toEqual([32, 32]);
    expect(ellipse.uncertaintyM).toBe(1);
    expect(ellipse.confidence).toBe(0.8);
  });

  it("kare olmayan çerçevede x/y ayrı ölçeklenir (elips gerçekten elips)", () => {
    const ellipse = planUncertaintyEllipse({
      estimate: estimate({ x: 10, y: 5 }),
      bounds: bounds(20, 10),
      layout,
    });
    expect([ellipse.rx, ellipse.ry]).toEqual([16, 32]);
    expect([ellipse.cx, ellipse.cy]).toEqual([160, 160]);
  });

  it("çok küçük belirsizliği görünürlük tabanında tutar", () => {
    const ellipse = planUncertaintyEllipse({
      estimate: estimate({ uncertainty: 0.001 }),
      bounds: bounds(1000),
      layout,
    });
    expect(ellipse.rx).toBe(PLAN_OVERLAY_MIN_PX);
    expect(ellipse.ry).toBe(PLAN_OVERLAY_MIN_PX);
  });
});

describe("bestPositionEstimate", () => {
  it("en güvenli izi seçer; boş listede null döner", () => {
    const best = bestPositionEstimate([
      estimate({ trackId: "a", confidence: 0.2 }),
      estimate({ trackId: "b", confidence: 0.9, observations: 12 }),
      { ok: false, trackId: "c" },
    ]);
    expect(best.trackId).toBe("b");
    expect(bestPositionEstimate([])).toBeNull();
  });
});

describe("planOverlayText", () => {
  it("iz + elips satırını tek kaynaktan yazar", () => {
    const trail = planTrailOverlay({
      trails: { t1: { id: "t1", points: [point(1, 0, 0), point(2, 3, 0), point(5, 3, 0)] } },
      bounds: bounds(),
      layout,
    });
    const ellipse = planUncertaintyEllipse({ estimate: estimate(), bounds: bounds(), layout });
    expect(planOverlayText({ trail, ellipse }))
      .toBe("iz 3 ölçüm · 2 köprü · belirsizlik ±1 m (32×32 px)");
  });

  it("hiçbir katman çizilmiyorsa satır susar", () => {
    expect(planOverlayText({
      trail: { ok: false, reason: "iz yok" },
      ellipse: { ok: false, reason: "belirsizlik ölçülmedi" },
    })).toBe("");
    expect(planOverlayText({ trail: null, ellipse: null })).toBe("");
  });

  it("bir katman çizilirken diğerinin yokluğunu sebebiyle yazar", () => {
    expect(planOverlayText({
      trail: { ok: true, measured: 3, bridges: 0, breaks: 0 },
      ellipse: { ok: false, reason: "belirsizlik ölçülmedi" },
    })).toBe("iz 3 ölçüm · elips yok — belirsizlik ölçülmedi");
  });
});
