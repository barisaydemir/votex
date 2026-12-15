import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

describe("iz boşluğu + harita bindirmesi kablolaması", () => {
  it("panel iz geçmişini besler ve haritaya taşır", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain('from "./trackGapSmoothing.js"');
    expect(panel).toContain("appendTrailEstimates(");
    expect(panel).toContain("trailSmoother = createTrailSmoother()");
    expect(panel).toContain("trails: panel.trailSmoother?.tracks || null");
    expect(panel).toContain("estimate: panel.trailEstimate || null");
    // Yeni tarama/temizlik izi taşımaz: sıfırlama her iki durumda da var.
    expect(panel.match(/trailSmoother = createTrailSmoother\(\)/g).length).toBeGreaterThan(2);
  });

  it("harita bindirmeyi çizer ve künyeye ekler", () => {
    const view = read("ui/ui/livePlanView.js");
    expect(view).toContain('from "../live/planOverlay.js"');
    expect(view).toContain("planTrailOverlay({");
    expect(view).toContain("planUncertaintyEllipse({");
    expect(view).toContain("drawOverlayTrail(ctx, overlayTrail)");
    expect(view).toContain("drawUncertaintyEllipse(ctx, overlayEllipse)");
    expect(view).toContain("planOverlayText({ trail: overlayTrail, ellipse: overlayEllipse })");
  });

  it("kural tek kaynakta: harita kendi köprü/ölçek hesabını yazmaz", () => {
    const view = read("ui/ui/livePlanView.js");
    expect(view).not.toContain("bridgeTrail(");
    expect(view).not.toContain("Math.hypot(ellipse");
    const overlay = read("ui/live/planOverlay.js");
    expect(overlay).toContain('from "./trackGapSmoothing.js"');
    expect(overlay).toContain("bridgeTrail(measuredPoints");
  });
});
