import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

vi.stubGlobal("requestAnimationFrame", () => 0);

import { state } from "../app/state.js";
import {
  VOXEL_RADAR_LAYER_NAME,
  VOXEL_POINTS_NAME,
  VOXEL_POSITION_TRACK_NAME,
  VOXEL_POSITION_MARKER_NAME,
  VOXEL_STRATA_NAME,
  VOXEL_MODES,
  addVoxelRadar,
  removeVoxelRadar,
  updateVoxelRadarPosition,
  toggleVoxelRadar,
  isVoxelRadarActive,
  getVoxelRadarLayer,
  updateVoxelRadarUniforms,
  getVoxelRadarStats,
  getGeophysicalColor,
  evaluateSubsurfaceField,
  buildVoxelGeometry,
  buildLiveDepthGeometry,
  VERTEX_SHADER,
  FRAGMENT_SHADER,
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

  it("ölçüm genliği ile yaş solması ayrı shader kanallarıdır; derinlik boyu ölçekler", () => {
    // Eşik ölçüm genliğini eler; yaş solması ayrı `aFade` kanalından opaklık/boy
    // olarak uygulanır. Aynı sayıya çarpılırsa eskiyen nokta eşik altına düşüp
    // bir karede kayboluyordu.
    expect(VERTEX_SHADER).toContain("attribute float aFade");
    expect(VERTEX_SHADER).toContain("aIntensity < uThreshold");
    expect(VERTEX_SHADER).toContain("uDepthScale");
    // Uzaklaşan nokta 1 px altına düşüp ekrandan silinmesin: taban 2 px.
    expect(VERTEX_SHADER).toContain("max(2.0");
    expect(FRAGMENT_SHADER).toContain("ageAlpha");
    expect(FRAGMENT_SHADER).toContain("vDepthCue");

    const geo = buildLiveDepthGeometry({
      count: 2,
      positions: new Float32Array([0, -1, 0, 0, -4, 0]),
      colors: new Float32Array(6).fill(0.5),
      intensities: new Float32Array([1, 1]),
      fades: new Float32Array([1, 0.25]),
      widthM: 2,
      lengthM: 2,
      peakDepthM: 4,
    });
    expect(Array.from(geo.attributes.aFade.array)).toEqual([1, 0.25]);
    expect(Array.from(geo.attributes.aIntensity.array)).toEqual([1, 1]);
    expect(geo.userData.peakDepthM).toBe(4);
  });

  it("buildVoxelGeometry seçilen çözünürlüğe göre BufferGeometry üretir", () => {
    const geo = buildVoxelGeometry({ gridResolution: 14 });
    expect(geo).toBeInstanceOf(THREE.BufferGeometry);
    expect(geo.attributes.position).toBeDefined();
    // Simülasyon geometrisi de aFade taşır: eksik attribute tüm noktaları
    // varsayılan 0 ile görünmez yapardı.
    expect(geo.attributes.aFade).toBeDefined();
    expect(Array.from(geo.attributes.aFade.array).every((v) => v === 1)).toBe(true);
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
    // HARİTA ÖLÇÜSÜ YETKİLİ ÇERÇEVEDEN: 10×10 m, merkez (5,5). 3B/2B ile aynı
    // sayı; hücre yayılımı ölçüyü küçültmez.
    // İlk nokta: x−merkez, −derinlik, y−merkez.
    expect(geo.userData.dimensions).toBe("10×10m");
    expect(geo.attributes.position.getX(0)).toBeCloseTo(-3);
    expect(geo.attributes.position.getY(0)).toBeCloseTo(-4);
    expect(geo.attributes.position.getZ(0)).toBeCloseTo(-2);
    expect(getVoxelRadarStats().source).toBe("live");
  });

  it("canlı konum izi sabit merkeze göre X/Z yüzeyinde çizilir; nokta bulutu korunur", () => {
    state.voxelRadarSource = "live";
    const layer = addVoxelRadar({
      source: "live",
      depthCells: [{ x: 2, y: 3, depth: 4 }],
      frame: { widthM: 10, lengthM: 10 },
      positionTrack: {
        ok: true,
        mode: "magnetic-steps",
        position: { x: 2, y: 3 },
        points: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 3 }],
      },
    });
    const pointMesh = layer.getObjectByName(VOXEL_POINTS_NAME);
    const group = layer.getObjectByName(VOXEL_POSITION_TRACK_NAME);
    expect(group).toBeTruthy();
    // İz: 2B x/y → sahne X/Z, yüzey Y. Derinlik noktası aynen durur.
    expect(group.children[0].geometry.attributes.position.count).toBe(3);
    expect(group.children[0].geometry.attributes.position.getX(2)).toBeCloseTo(2);
    expect(group.children[0].geometry.attributes.position.getY(2)).toBeCloseTo(0.035);
    expect(group.children[0].geometry.attributes.position.getZ(2)).toBeCloseTo(3);
    const marker = group.getObjectByName(VOXEL_POSITION_MARKER_NAME);
    expect(marker.position.x).toBeCloseTo(2);
    expect(marker.position.z).toBeCloseTo(3);
    // İşaret ölçeklenir: 100 m'lik sahnede 0,4 m halka kaybolmasın.
    expect(marker.scale.x).toBeGreaterThanOrEqual(1.2);
    expect(pointMesh.geometry.userData.totalPoints).toBe(1);

    // Yalnız konum grubu güncellenir; derinlik mesh kimliği değişmez.
    updateVoxelRadarPosition({
      ok: true,
      mode: "magnetic-steps",
      position: { x: -1, y: 4 },
      points: [{ x: 0, y: 0 }, { x: -1, y: 4 }],
    });
    const updated = layer.getObjectByName(VOXEL_POSITION_TRACK_NAME);
    expect(updated).toBeTruthy();
    expect(layer.getObjectByName(VOXEL_POSITION_TRACK_NAME)).toBe(updated);
    expect(updated.children[0].geometry.attributes.position.count).toBe(2);
    expect(updated.getObjectByName(VOXEL_POSITION_MARKER_NAME).position.x).toBeCloseTo(-1);
    expect(layer.getObjectByName(VOXEL_POINTS_NAME)).toBe(pointMesh);
  });

  it("konum izi yeniden kurulumda state'ten geri gelir; sim kaynağında çizilmez", () => {
    state.voxelRadarSource = "live";
    state.voxelRadarPositionTrack = {
      ok: true,
      mode: "anchor-trilateration",
      position: { x: 1, y: 2 },
      points: [],
    };
    const live = addVoxelRadar({ source: "live", depthCells: [], frame: { widthM: 8, lengthM: 8 } });
    expect(live.getObjectByName(VOXEL_POSITION_TRACK_NAME)).toBeTruthy();

    const sim = addVoxelRadar({ source: "sim", gridResolution: 14 });
    expect(sim.getObjectByName(VOXEL_POSITION_TRACK_NAME)).toBeFalsy();
    state.voxelRadarPositionTrack = null;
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
      sliceFrom: 3.5,
      sliceTo: 6.2,
      pointSize: 5.0,
      opacity: 0.6,
      renderMode: VOXEL_MODES.VOLUMETRIC,
    });

    const layer = getVoxelRadarLayer();
    const points = layer.getObjectByName(VOXEL_POINTS_NAME);
    const u = points.material.uniforms;

    expect(u.uThreshold.value).toBe(0.45);
    expect(u.uZSlice.value).toBe(3.5);
    expect(u.uSliceFrom.value).toBe(3.5);
    expect(u.uSliceTo.value).toBe(6.2);
    expect(u.uPointSize.value).toBe(5.0);
    expect(u.uOpacity.value).toBe(0.6);
    expect(u.uMode.value).toBe(1.0); // volumetric

    expect(state.voxelRadarThreshold).toBe(0.45);
    expect(state.voxelRadarZSlice).toBe(3.5);
    expect(state.voxelRadarSliceFrom).toBe(3.5);
    expect(state.voxelRadarSliceTo).toBe(6.2);
    expect(state.voxelRadarMode).toBe(VOXEL_MODES.VOLUMETRIC);
  });
});
