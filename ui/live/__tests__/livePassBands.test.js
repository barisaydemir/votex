/**
 * livePassBands.test.js — şerit katmanı: sahne grubu, gövde sayısı, temizlik.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { LIVE_SCENE_NAME, updateLiveScene } from "../liveScene.js";
import { clearPassBands, drawPassBands, LIVE_PASS_BANDS_GROUP_NAME } from "../livePassBands.js";

const FRAME = { widthM: 10, lengthM: 10 };

const band = (index, extra = {}) => ({
  ok: true,
  index,
  cellXMin: 0.2,
  cellXMax: 0.4,
  cellYMin: 0.3,
  cellYMax: 0.5,
  color: { hex: 0x35a7ff, name: "mavi" },
  measured: 20,
  depthLevel: 1,
  direction: "+x",
  ...extra,
});

function sceneWithHost() {
  const scene = new THREE.Scene();
  updateLiveScene(scene, { cells: [], frame: FRAME });
  return scene;
}

describe("geçiş şeritleri — sahne", () => {
  it("şerit yoksa grup oluşmaz", () => {
    const scene = sceneWithHost();
    expect(drawPassBands(scene, [], FRAME)).toBeNull();
    expect(scene.getObjectByName(LIVE_SCENE_NAME).getObjectByName(LIVE_PASS_BANDS_GROUP_NAME)).toBeUndefined();
  });

  it("sahne yoksa çizmez (uydurma gövde yok)", () => {
    expect(drawPassBands(null, [band(1)], FRAME)).toBeNull();
    expect(drawPassBands(new THREE.Scene(), [band(1)], FRAME)).toBeNull();
  });

  it("her şerit için gövde + kenar çizgisi kurar, geçiş kimliğini taşır", () => {
    const scene = sceneWithHost();
    const group = drawPassBands(scene, [band(1), band(2, { color: { hex: 0xffa63d, name: "turuncu" } })], FRAME);
    expect(group.name).toBe(LIVE_PASS_BANDS_GROUP_NAME);
    expect(group.userData.operatorDeclared).toBe(true);
    expect(group.children).toHaveLength(4);
    const bodies = group.children.filter((child) => child.userData?.passBand === true);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].userData.passIndex).toBe(1);
    expect(bodies[0].rotation.x).toBeCloseTo(-Math.PI / 2, 6);
    // Şerit haritanın ÜSTÜNDE durur (zemin plakası -0.02).
    expect(bodies[0].position.y).toBeGreaterThan(0);
    expect(bodies[0].position.x).toBeCloseTo(-2, 6);
    expect(bodies[0].position.z).toBeCloseTo(-1, 6);
    expect(group.children.filter((child) => child.userData?.passBandBorder === true)).toHaveLength(2);
  });

  it("ölçülemeyen aday çizilmez; ikinci çizim eski grubu DEĞİŞTİRİR (birikmez)", () => {
    const scene = sceneWithHost();
    drawPassBands(scene, [band(1), { ok: false, index: 2, reason: "geçişte ölçüm yok" }], FRAME);
    const first = scene.getObjectByName(LIVE_SCENE_NAME).getObjectByName(LIVE_PASS_BANDS_GROUP_NAME);
    expect(first.children).toHaveLength(2);
    const second = drawPassBands(scene, [band(1), band(2)], FRAME);
    const host = scene.getObjectByName(LIVE_SCENE_NAME);
    expect(host.children.filter((child) => child.name === LIVE_PASS_BANDS_GROUP_NAME)).toHaveLength(1);
    expect(second.children).toHaveLength(4);
  });

  it("çerçeve yoksa çizmez, temizlik grubu kaldırır", () => {
    const scene = sceneWithHost();
    expect(drawPassBands(scene, [band(1)], null)).toBeNull();
    drawPassBands(scene, [band(1)], FRAME);
    clearPassBands(scene);
    expect(scene.getObjectByName(LIVE_SCENE_NAME).getObjectByName(LIVE_PASS_BANDS_GROUP_NAME)).toBeUndefined();
  });
});
