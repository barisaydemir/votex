/**
 * buildUpScene.test.js — hayalet öneri sahne sözleşmesi.
 *
 * Ölçülen sözleşmeler:
 *   - hayalet `liveBuildUp` ayrı grupta çizilir, `liveStructures` gövde sayısı DEĞİŞMEZ,
 *   - çizgi kesiklidir (LineDashedMaterial), eksik köşeye iki kenar + işaret vardır,
 *   - kadraj hesabına girmez (`fitExclude`),
 *   - yeni analiz/temizlik hayaleti kaldırır.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  LIVE_BUILDUP_NAME,
  clearLiveStructures,
  liveBuildUpGroup,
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

const detection = {
  type: "void",
  shape: "unknown",
  x: 0,
  y: -2,
  z: 0,
  widthM: 2,
  lengthM: 1,
  depthKnown: true,
};

const proposal = {
  id: "build-up-1",
  kind: "fourth-corner",
  status: "proposal",
  measured: false,
  x: 1,
  y: -2,
  z: 0.5,
  corners: [
    { x: -1, z: -0.5 },
    { x: 1, z: -0.5 },
    { x: 1, z: 0.5 },
    { x: -1, z: 0.5 },
  ],
  missingCorner: { x: 1, z: 0.5 },
};

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("buildUpScene — hayalet öneri", () => {
  it("ayrı grupta kesikli çizilir; gövde sayısı değişmez", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell], frame, gridRes: 20 });
    const out = showLiveStructures(scene, [detection], { buildUp: [proposal] });

    expect(out.bodies).toBe(1);
    expect(liveStructuresGroup(scene).children).toHaveLength(1);
    const ghost = liveBuildUpGroup(scene);
    expect(ghost).toBeTruthy();
    expect(ghost.name).toBe(LIVE_BUILDUP_NAME);
    expect(ghost.userData.ghost).toBe(true);
    expect(ghost.userData.fitExclude).toBe(true);
    expect(ghost.userData.proposalCount).toBe(1);
    expect(ghost.getObjectByName(`${LIVE_BUILDUP_NAME}-corner-1`)).toBeTruthy();
    const missing = ghost.children.filter((child) => child.userData?.missingEdge === true);
    expect(missing).toHaveLength(2);
    expect(missing[0].material.isLineDashedMaterial).toBe(true);
    expect(missing[0].material.opacity).toBeGreaterThan(0.5);
  });

  it("temizlik hayaleti de kaldırır (sahada asılı kalmaz)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell], frame, gridRes: 20 });
    showLiveStructures(scene, [detection], { buildUp: [proposal] });
    expect(liveBuildUpGroup(scene)).toBeTruthy();
    expect(clearLiveStructures(scene)).toBe(true);
    expect(liveBuildUpGroup(scene)).toBeNull();
    expect(liveSceneGroup(scene).getObjectByName(LIVE_BUILDUP_NAME)).toBeUndefined();
  });

  it("öneri yoksa hayalet grubu kurulmaz", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell], frame, gridRes: 20 });
    showLiveStructures(scene, [detection], { buildUp: [] });
    expect(liveBuildUpGroup(scene)).toBeNull();
  });
});
