import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

vi.stubGlobal("requestAnimationFrame", () => 0);

import { state } from "../app/state.js";
import {
  VOXEL_RADAR_LAYER_NAME,
  VOXEL_POINTS_NAME,
  VOXEL_STRATA_NAME,
  VOXEL_MODES,
  addVoxelRadar,
  removeVoxelRadar,
  toggleVoxelRadar,
  isVoxelRadarActive,
  getVoxelRadarLayer,
  updateVoxelRadarUniforms,
  getVoxelRadarStats,
  getGeophysicalColor,
  evaluateSubsurfaceField,
  buildVoxelGeometry,
} from "./voxelRadarEngine.js";

describe("voxelRadarEngine", () => {
  beforeEach(() => {
    state.scene = new THREE.Scene();
    state.voxelRadarVisible = false;
  });

  afterEach(() => {
    removeVoxelRadar();
    state.scene = null;
    state.voxelRadarVisible = false;
  });

  it("jeofizik renk haritası beklenen RGB değerlerini döner", () => {
    const blue = getGeophysicalColor(0.1);
    expect(blue.b).toBeGreaterThan(0.5);

    const green = getGeophysicalColor(0.4);
    expect(green.g).toBeGreaterThan(green.r);

    const red = getGeophysicalColor(0.9);
    expect(red.r).toBe(1.0);
  });

  it("evaluateSubsurfaceField katman ve anomalileri geçerli aralıkta [0, 1] üretir", () => {
    const valSurface = evaluateSubsurfaceField(2, 2, 1);
    expect(valSurface).toBeGreaterThanOrEqual(0.0);
    expect(valSurface).toBeLessThanOrEqual(1.0);

    // Oda hedefi civarı (X=14.2, Y=7.8, Z=7.8) yüksek sinyal üretmeli
    const valChamber = evaluateSubsurfaceField(14.2, 7.8, 7.8);
    expect(valChamber).toBeGreaterThan(0.5);
  });

  it("buildVoxelGeometry seçilen çözünürlüğe göre BufferGeometry üretir", () => {
    const geo = buildVoxelGeometry({ gridResolution: 14 });
    expect(geo).toBeInstanceOf(THREE.BufferGeometry);
    expect(geo.attributes.position).toBeDefined();
    expect(geo.attributes.aColor).toBeDefined();
    expect(geo.attributes.aIntensity).toBeDefined();
    expect(geo.userData.totalPoints).toBe(16 * 12 * 14); // 2688 nokta
  });

  it("addVoxelRadar sahneye GPU shader katmanını ekler ve state'i günceller", () => {
    const layer = addVoxelRadar({ gridResolution: 14, threshold: 0.25, source: "sim" });
    expect(layer).toBeTruthy();
    expect(layer.name).toBe(VOXEL_RADAR_LAYER_NAME);
    expect(isVoxelRadarActive()).toBe(true);
    expect(state.voxelRadarVisible).toBe(true);

    const points = layer.getObjectByName(VOXEL_POINTS_NAME);
    expect(points).toBeTruthy();
    expect(points.material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(points.material.uniforms.uThreshold.value).toBe(0.25);

    const stats = getVoxelRadarStats();
    expect(stats).toBeTruthy();
    expect(stats.totalPoints).toBe(2688);
  });

  it("toggleVoxelRadar katmanı açıp kapatır", () => {
    expect(isVoxelRadarActive()).toBe(false);

    const on = toggleVoxelRadar({ gridResolution: 14, source: "sim" });
    expect(on).toBe(true);
    expect(isVoxelRadarActive()).toBe(true);

    const off = toggleVoxelRadar();
    expect(off).toBe(false);
    expect(isVoxelRadarActive()).toBe(false);
    expect(getVoxelRadarLayer()).toBeNull();
  });

  it("canlı kaynak: hücre yoksa 0 nokta ve çerçeve çizilmez", () => {
    const layer = addVoxelRadar({ source: "live", depthCells: [], frame: { widthM: 10, lengthM: 8 } });
    const points = layer.getObjectByName(VOXEL_POINTS_NAME);
    expect(points.geometry.userData.totalPoints).toBe(0);
    expect(points.geometry.attributes.position.count).toBe(0);
    // Ölçüm yokken hacim kutusu/katman çizgileri de yok (ölçüm izlenimi vermez).
    expect(layer.getObjectByName(VOXEL_STRATA_NAME)).toBeFalsy();
    expect(getVoxelRadarStats().activeCount).toBe(0);
  });

  it("canlı kaynak: ölçülen hücreler derinliklerinde nokta olur", () => {
    const layer = addVoxelRadar({
      source: "live",
      frame: { widthM: 10, lengthM: 10 },
      depthCells: [
        { x: 2, y: 3, depth: 4, magnetic: 120 },
        { x: 6, y: 7, depth: 9, magnetic: 60 },
      ],
    });
    const geo = layer.getObjectByName(VOXEL_POINTS_NAME).geometry;
    expect(geo.userData.totalPoints).toBe(2);
    expect(geo.attributes.position.count).toBe(2);
    // HARİTA ÖLÇÜSÜ ÖLÇÜLENDEN: x 2..6, y 3..7 → 5×5 m çerçeve, merkez (4,5).
    // İlk nokta: x−merkez, −derinlik, y−merkez.
    expect(geo.userData.dimensions).toBe("5×5m");
    expect(geo.attributes.position.getX(0)).toBeCloseTo(-2);
    expect(geo.attributes.position.getY(0)).toBeCloseTo(-4);
    expect(geo.attributes.position.getZ(0)).toBeCloseTo(-2);
    expect(getVoxelRadarStats().source).toBe("live");
  });

  it("gerçek mod istendi ve veri yoksa uydurma alan çizilmez", () => {
    const geo = buildVoxelGeometry({ simulation: false, gridResolution: 14 });
    expect(geo.userData.peakVal).toBe(0);
    expect(geo.userData.activeCount).toBe(0);
  });

  it("updateVoxelRadarUniforms shader uniform değerlerini ve state'i anında günceller", () => {
    addVoxelRadar({ gridResolution: 14, threshold: 0.2, source: "sim" });

    updateVoxelRadarUniforms({
      threshold: 0.45,
      zSlice: 3.5,
      pointSize: 5.0,
      opacity: 0.6,
      renderMode: VOXEL_MODES.VOLUMETRIC,
    });

    const layer = getVoxelRadarLayer();
    const points = layer.getObjectByName(VOXEL_POINTS_NAME);
    const u = points.material.uniforms;

    expect(u.uThreshold.value).toBe(0.45);
    expect(u.uZSlice.value).toBe(3.5);
    expect(u.uPointSize.value).toBe(5.0);
    expect(u.uOpacity.value).toBe(0.6);
    expect(u.uMode.value).toBe(1.0); // volumetric

    expect(state.voxelRadarThreshold).toBe(0.45);
    expect(state.voxelRadarZSlice).toBe(3.5);
    expect(state.voxelRadarMode).toBe(VOXEL_MODES.VOLUMETRIC);
  });
});
