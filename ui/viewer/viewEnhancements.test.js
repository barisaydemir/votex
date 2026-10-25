import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { refreshSelectedGuides } from "./viewEnhancements.js";
import { state } from "../app/state.js";
import { createLegacyTargetSession } from "./legacyTargetSession.js";

vi.stubGlobal("requestAnimationFrame", () => 0);

function resetState() {
  state.scene = null;
  state.selectedStructureId = null;
  state.structureTargets = {};
  state.legacyTargetSession = createLegacyTargetSession({ source: "test-reset" });
}

describe("viewEnhancements seçili tespit kılavuzları", () => {
  afterEach(resetState);

  it("seçili Legacy tespitinde ikinci (T- ile başlayan) etiket eklenmez", () => {
    state.scene = new THREE.Group();
    state.selectedStructureId = "legacy-dik-shape-3";
    state.structureTargets = {
      "legacy-dik-shape-3": { position: new THREE.Vector3(1, -1.5, 2), radius: 1, title: "Bulgu #3" },
    };
    refreshSelectedGuides();

    const group = state.scene.getObjectByName("selectedDetectionGuides");
    expect(group).toBeTruthy();
    const extraLabels = [];
    group.traverse((object) => {
      if (object.userData?.selectedDetectionInfoBadge) extraLabels.push(object.name || "badge");
    });
    expect(extraLabels).toEqual([]);
    // Kılavuz korunur: 3 çizgi (yüzey bağı + iki eksen) + 1 halka.
    expect(group.children).toHaveLength(4);
  });

  it("seçim kalkınca kılavuz grubu sahneden silinir", () => {
    state.scene = new THREE.Group();
    state.selectedStructureId = "legacy-dik-shape-4";
    state.structureTargets = {
      "legacy-dik-shape-4": { position: new THREE.Vector3(0.5, -1, 1.5), radius: 1 },
    };
    refreshSelectedGuides();
    expect(state.scene.getObjectByName("selectedDetectionGuides")).toBeTruthy();

    state.selectedStructureId = null;
    state.legacyTargetSession = createLegacyTargetSession({ source: "test-reset" });
    refreshSelectedGuides();
    expect(state.scene.getObjectByName("selectedDetectionGuides")).toBeFalsy();
  });
});
