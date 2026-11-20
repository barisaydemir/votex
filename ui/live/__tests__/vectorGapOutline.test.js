/**
 * vectorGapOutline.test.js — vektör boşluk grubu sahne sözleşmesi.
 *
 * Ölçülen sözleşmeler:
 *   - `vectorGaps` verilince mavi grup (LIVE_VECTOR_GAPS_NAME) çizilir,
 *   - kutunun İÇİNDEKİ birleşik gövdenin footprint çerçevesi (`-edge`) çizilmez,
 *   - vektör yoksa (boş dizi) footprint yolu aynen kalır.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  LIVE_VECTOR_GAPS_NAME,
  clearLiveStructures,
  liveSceneGroup,
  liveStructuresGroup,
  showLiveStructures,
  updateLiveScene,
} from "../liveScene.js";
import {
  clearHybridStage,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

const frame = { widthM: 20, lengthM: 10 };
const cell = { gx: 10, gy: 10, x: 0.525, y: 0.525, magnetic: 100 };

// İki üye, merkezi (0,0) civarında; gövde kutunun içinde kalır.
const detections = [
  { type: "void", shape: "unknown", x: -0.5, y: 0, z: 0, widthM: 1, lengthM: 1, depthKnown: true },
  { type: "void", shape: "unknown", x: 0.5, y: 0, z: 0, widthM: 1, lengthM: 1, depthKnown: true },
];

// vectorEdgeGaps `x`/`z` çerçeve köşesinden (0..W, 0..L) ölçülür; sahne merkezi
// (0,0) için kutu merkezi çerçeve ortası (W/2, L/2) olmalı. 4 m × 2 m kutu.
const gap = { x: frame.widthM / 2, z: frame.lengthM / 2, widthM: 4, lengthM: 2 };

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("vectorGapOutline — vektör boşluk grubu", () => {
  it("vectorGaps verilince mavi grup çizilir ve kutu içindeki gövde çerçevesi bastırılır", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell], frame, gridRes: 20, vectorGaps: [gap] });
    showLiveStructures(scene, detections, {
      bodies: [{ merged: true, x: 0, z: 0, y: 0, widthM: 2, lengthM: 1, members: [0, 1] }],
    });

    const group = liveStructuresGroup(scene);
    const body = group.children.find((child) => child.name?.includes("-merged-"));
    expect(body).toBeTruthy();
    expect(body.children.some((child) => child.userData?.mergedEdge === true)).toBe(false);
    // Üst yüzeydeki mavi boşluk kutuları (yer altı boşluklarının 3D karşılığı) çizilir.
    expect(liveSceneGroup(scene).getObjectByName(LIVE_VECTOR_GAPS_NAME)).toBeTruthy();
  });

  it("vectorGaps boşsa footprint çerçevesi aynen çizilir", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell], frame, gridRes: 20, vectorGaps: [] });
    showLiveStructures(scene, detections, {
      bodies: [{ merged: true, x: 0, z: 0, y: 0, widthM: 2, lengthM: 1, members: [0, 1] }],
    });

    const body = liveStructuresGroup(scene).children.find((child) => child.name?.includes("-merged-"));
    expect(body.children.some((child) => child.userData?.mergedEdge === true)).toBe(true);
    expect(clearLiveStructures(scene)).toBe(true);
  });
});
