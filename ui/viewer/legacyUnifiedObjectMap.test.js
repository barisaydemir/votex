import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { state } from "../app/state.js";
import {
  addLegacyUnifiedObjectMap,
  connectedFootprintsForTarget,
  getLegacyUnifiedObjectMapLayer,
  isLegacyUnifiedObjectMapAvailable,
  removeLegacyUnifiedObjectMap,
  verificationStatusOf,
} from "./legacyUnifiedObjectMap.js";

// `invalidate()` tarayıcı ister; başsız koşumda kare istemcisi taklit edilir.
vi.stubGlobal("requestAnimationFrame", () => 0);

const group = {
  userData: {
    gridWidthM: 10,
    gridDepthM: 10,
    gridOriginXM: 0,
    gridOriginZM: 0,
  },
};

const evidence = (id, x, z, rx = 0.25, rz = 0.25) => ({
  detectionId: id,
  stationM: x,
  offsetM: z,
  raw: { cx: x, cy: z, rx, ry: rz },
});

describe("legacyUnifiedObjectMap", () => {
  it("birleşik hedef durumunu kanıt kararlarından türetir", () => {
    const target = { detectionIds: ["a", "b"] };
    expect(verificationStatusOf(target, {
      legacyFieldSessionController: { session: { targetChecks: { a: { status: "confirmed" }, b: { status: "confirmed" } } } },
    })).toBe("confirmed");
    expect(verificationStatusOf(target, {
      legacyFieldSessionController: { session: { targetChecks: { a: { status: "confirmed" }, b: { status: "rejected" } } } },
    })).toBe("rejected");
    expect(verificationStatusOf(target, {
      legacyFieldSessionController: { session: { targetChecks: { a: { status: "confirmed" } } } },
    })).toBe("reviewed");
    expect(verificationStatusOf(target, { legacyFieldSessionController: { session: { targetChecks: {} } } })).toBe("unverified");
  });

  it("koridoru yalnız küçük yatay boşluk için üretir", () => {
    const result = connectedFootprintsForTarget({
      evidence: [evidence("a", 2, 2), evidence("b", 2.7, 2)],
      connectors: [{ fromDetectionId: "a", toDetectionId: "b", gapM: 0.2, widthM: 0.12 }],
    }, group, { horizontalGapToleranceM: 0.35 });

    expect(result.footprints).toHaveLength(2);
    expect(result.connectors).toHaveLength(1);
    expect(result.connectors[0].gapM).toBeCloseTo(0.2);
    expect(result.connectors[0].widthM).toBeCloseTo(0.12);
  });

  it("belirgin yatay boşluğu dolu hacme çevirmez", () => {
    const result = connectedFootprintsForTarget({
      evidence: [evidence("a", 2, 2), evidence("b", 4, 2)],
    }, group, { horizontalGapToleranceM: 0.35 });

    expect(result.footprints).toHaveLength(2);
    expect(result.connectors).toHaveLength(0);
  });

  it("yeraltı hedefleri için gövde üretir ve sahneye doğru derinlikle ekler", () => {
    const previousModel = state.legacyFieldModel;
    const previousGroup = state.legacyDikGroup;
    const previousVisible = state.legacyUnifiedObjectMapVisible;
    try {
      const sceneGroup = new THREE.Group();
      // Sahne modeli BAYAT: bu taramanın hedeflerini taşımıyor.
      sceneGroup.userData = {
        gridWidthM: 10,
        gridDepthM: 10,
        gridOriginXM: 0,
        gridOriginZM: 0,
        depthMapM: 12,
        fieldModel: { mergedTargets: [] },
      };
      state.legacyDikGroup = sceneGroup;
      state.legacyFieldModel = {
        mergedTargets: [{
          targetId: "t-yeralti",
          type: "boşluk",
          depthTopM: 2.4,
          depthBottomM: 3.0,
          detectionIds: ["a", "b"],
          stepIndices: [1, 2],
          evidence: [
            { detectionId: "a", stationM: 3, offsetM: 4, raw: { cx: 3, cy: 4, rx: 0.4, ry: 0.3 } },
            { detectionId: "b", stationM: 4, offsetM: 4, raw: { cx: 4, cy: 4, rx: 0.4, ry: 0.3 } },
          ],
          connectors: [{ fromDetectionId: "a", toDetectionId: "b", gapM: 0.2, widthM: 0.12 }],
        }],
      };

      const layer = addLegacyUnifiedObjectMap();
      expect(layer).toBeTruthy();
      expect(getLegacyUnifiedObjectMapLayer()).toBe(layer);
      expect(sceneGroup.children).toContain(layer);

      const bodies = layer.children
        .flatMap((target) => target.children)
        .filter((child) => child.isMesh && child.userData.legacyEvidenceFootprint);
      expect(bodies).toHaveLength(2);

      layer.updateMatrixWorld(true);
      const world = new THREE.Vector3();
      bodies.forEach((body) => {
        body.getWorldPosition(world);
        // Yeraltı: üst yüz 2,4 m aşağıda; gövde 0,6 m kalınlığında.
        expect(world.y).toBeCloseTo(-2.4, 6);
        expect(body.geometry.parameters.options.depth).toBeCloseTo(0.6, 6);
      });
    } finally {
      removeLegacyUnifiedObjectMap();
      state.legacyFieldModel = previousModel;
      state.legacyDikGroup = previousGroup;
      state.legacyUnifiedObjectMapVisible = previousVisible;
    }
  });

  it("kullanılabilirliği state modelinden okur (sahne grubu bayat olsa da)", () => {
    const previousModel = state.legacyFieldModel;
    const previousGroup = state.legacyDikGroup;
    try {
      // Sahne hâlâ ÖNCEKİ taramanın modelini taşıyor: buton yine de açık olmalı.
      state.legacyDikGroup = { userData: { fieldModel: { mergedTargets: [] } } };
      state.legacyFieldModel = { mergedTargets: [{ targetId: "t1" }] };
      expect(isLegacyUnifiedObjectMapAvailable()).toBe(true);

      state.legacyFieldModel = null;
      expect(isLegacyUnifiedObjectMapAvailable()).toBe(false);
    } finally {
      state.legacyFieldModel = previousModel;
      state.legacyDikGroup = previousGroup;
    }
  });

  it("her kanıtın ölçülen ayak izini ayrı korur", () => {
    const result = connectedFootprintsForTarget({
      evidence: [evidence("a", 2, 2, 0.4, 0.2), evidence("b", 2.9, 2, 0.1, 0.15)],
    }, group, { horizontalGapToleranceM: 0.35 });

    const widths = result.footprints.map((polygon) => polygon[1].x - polygon[0].x);
    expect(widths[0]).toBeCloseTo(0.8, 8);
    expect(widths[1]).toBeCloseTo(0.2, 8);
  });
});
