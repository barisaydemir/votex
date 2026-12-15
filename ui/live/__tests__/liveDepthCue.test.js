/**
 * liveDepthCue.test.js — 3B derinlik ipucunun okunabilirlik sözleşmesi.
 *
 * Kilitlenenler:
 *   - ölçülmüş derinlik arttıkça opaklık ve bağ saydamlığı MONOTON azalır,
 *   - renk rampası yakın camgöbeğinden uzak mora kayar (iki uç farklı),
 *   - derinliği ölçülmemiş tespit nötr kalır (uydurma derinlik/renk yok),
 *   - sahne bu ipucunu gövde opaklığına ve bağ rengine uygular; ayak izi
 *     (widthM/lengthM) DEĞİŞMEZ.
 */
import { afterEach, describe, expect, it } from "vitest";

import {
  DEPTH_CUE_FAR_COLOR,
  DEPTH_CUE_NEAR_COLOR,
  depthCueFor,
  depthRangeOf,
  mixColor,
} from "../liveDepthCue.js";
import { LIVE_LEADERS_NAME, buildStructureLeaders } from "../structureLeader.js";
import { liveSceneGroup, liveStructuresGroup, showLiveStructures, updateLiveScene } from "../liveScene.js";
import {
  clearHybridStage,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

const FRAME = { widthM: 20, lengthM: 20 };
const det = (depth, extra = {}) => ({
  type: "metal",
  sign: 1,
  x: 0,
  z: 0,
  y: -depth,
  widthM: 1,
  lengthM: 0.8,
  depth,
  depthKnown: true,
  magnetic: 900,
  ...extra,
});

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("depthCueFor — monoton derinlik ipucu", () => {
  it("derinlik arttıkça opaklık ve bağ saydamlığı azalır; renk iki uç arasında", () => {
    const near = det(1);
    const mid = det(3);
    const far = det(5);
    const range = depthRangeOf([near, mid, far]);
    expect(range).toMatchObject({ min: 1, max: 5, spanM: 4 });

    const cues = [near, mid, far].map((item) => depthCueFor(item, range));
    expect(cues.every((cue) => cue.known)).toBe(true);
    expect(cues[0].opacity).toBeGreaterThan(cues[1].opacity);
    expect(cues[1].opacity).toBeGreaterThan(cues[2].opacity);
    expect(cues[0].stemOpacity).toBeGreaterThan(cues[1].stemOpacity);
    expect(cues[1].stemOpacity).toBeGreaterThan(cues[2].stemOpacity);
    expect(cues[0].color).not.toBe(cues[2].color);
    expect(cues[0].t).toBe(0);
    expect(cues[2].t).toBe(1);
    // Yakın uç ve uzak uç sabitleriyle aynı ailede.
    expect(cues[0].color).toBe(mixColor(DEPTH_CUE_NEAR_COLOR, DEPTH_CUE_FAR_COLOR, 0));
    expect(cues[2].color).toBe(mixColor(DEPTH_CUE_NEAR_COLOR, DEPTH_CUE_FAR_COLOR, 1));
  });

  it("ölçülmemiş derinlik nötr kalır (renk/ölçek uydurulmaz)", () => {
    const unknown = { ...det(2), depthKnown: false, depth: undefined, y: -2 };
    const cue = depthCueFor(unknown, { min: 1, max: 5, spanM: 4 });
    expect(cue.known).toBe(false);
    expect(cue.opacity).toBe(1);
    expect(cue.stemOpacity).toBe(0);
    expect(cue.color).toBeNull();
    expect(depthRangeOf([unknown])).toMatchObject({ min: null, max: null, spanM: 0 });
  });
});

describe("sahne — derinlik ipucu uygulaması", () => {
  it("uzak gövde daha soluk; bağ rengi derinlik rampasından; ayak izi değişmez", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame: FRAME, gridRes: 2 });
    const near = det(1);
    const far = det(5, { x: 2 });
    const out = showLiveStructures(scene, [near, far]);
    expect(out.bodies).toBe(2);
    const group = liveStructuresGroup(scene);
    const [nearBody, farBody] = group.children;
    const materialOf = (body) => {
      let found = null;
      body.traverse((part) => {
        if (!found && part.material) found = part.material;
      });
      return found;
    };
    const nearMat = materialOf(nearBody);
    const farMat = materialOf(farBody);
    expect(nearMat.opacity).toBeGreaterThan(farMat.opacity);
    expect(nearBody.userData.depthCue.known).toBe(true);
    expect(farBody.userData.depthCue.known).toBe(true);
    // 2026-12-12: gövdenin ÜSTÜ ölçülen derinlikte durur → kota −derinlik −
    // boy/2 (yüzeye taşmaz).
    const offsetOf = (body) => (Number(body.userData?.heightM) || 0) / 2;
    expect(nearBody.position.y + offsetOf(nearBody)).toBeCloseTo(-1, 6);
    expect(farBody.position.y + offsetOf(farBody)).toBeCloseTo(-5, 6);
    // Ölçülen ayak izi korunur.
    expect(nearBody.userData.structure.widthM).toBe(1);
    expect(farBody.userData.structure.widthM).toBe(1);
    expect(farBody.scale.x).toBe(1);
    expect(farBody.scale.z).toBe(1);

    const leaders = liveSceneGroup(scene).getObjectByName(LIVE_LEADERS_NAME);
    const lineNear = leaders.getObjectByName(`${LIVE_LEADERS_NAME}-line-1`);
    const lineFar = leaders.getObjectByName(`${LIVE_LEADERS_NAME}-line-2`);
    expect(lineNear.material.color.getHex()).not.toBe(lineFar.material.color.getHex());
    expect(lineNear.material.opacity).toBeGreaterThan(lineFar.material.opacity);
  });

  it("bağ çizgisi derinlik ipucu yoksa eski varsayılan saydamlıkta kalır", () => {
    const group = buildStructureLeaders([
      { type: "metal", x: 0, z: 0, y: -2, depth: 2, depthKnown: true },
    ]);
    const line = group.getObjectByName(`${LIVE_LEADERS_NAME}-line-1`);
    expect(line.material.opacity).toBeGreaterThan(0.4);
  });
});
