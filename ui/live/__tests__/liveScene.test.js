import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  LIVE_LAST_MARK_NAME,
  LIVE_SCENE_NAME,
  LIVE_SURFACE_NAME,
  LIVE_PLAN,
  applyLiveFraming,
  cellToScenePoint,
  clearLiveScene,
  frameLiveScene,
  liveFraming,
  liveSceneGroup,
  updateLiveScene,
} from "../liveScene.js";
import { VIEW_DIRECTION, contentBoxForWorld, contentFraming } from "../../hybrid/viewFit.js";
import { WORLD_HYBRID } from "../../app/worldLayers.js";
import {
  clearHybridStage,
  expectBoxInsideFraming,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

/** gx/gy → hücre (görüntü/dataGrid sözleşmesi: merkez (gx+0.5)/res). */
const cell = (gx, gy, res, magnetic = 120) => ({
  gx,
  gy,
  x: (gx + 0.5) / res,
  y: (gy + 0.5) / res,
  magnetic,
  nT: magnetic,
});

const frame = { widthM: 20, lengthM: 10 };

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("updateLiveScene", () => {
  it("sahne yoksa hiçbir şey kurmaz", () => {
    const out = updateLiveScene(null, { cells: [cell(0, 0, 2)] });
    expect(out.group).toBeNull();
    expect(out.surface).toBeNull();
  });

  it("grubu HİBRİT dünyasına kurar (öteki sekmelerde dünya görünürlüğü kapatır)", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, { cells: [cell(0, 0, 2), cell(1, 1, 2)], frame, gridRes: 2 });
    expect(out.group.name).toBe(LIVE_SCENE_NAME);
    expect(out.group.userData.votexLayer).toBe(WORLD_HYBRID);
    expect(scene.getObjectByName(LIVE_SCENE_NAME)).toBe(out.group);
    expect(liveSceneGroup(scene)).toBe(out.group);
  });

  it("hücreler kendi gx/gy konumuna yerleşir, delik hücre düz kalır", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, { cells: [cell(2, 1, 4)], frame, gridRes: 4 });
    const pos = out.surface.geometry.attributes.position.array;
    const res = 4;
    const index = 1 * res + 2;
    expect(pos[index * 3]).toBeCloseTo((2.5 / res - 0.5) * frame.widthM);
    expect(pos[index * 3 + 2]).toBeCloseTo((1.5 / res - 0.5) * frame.lengthM);
    // Ölçüm olmayan hücre düzdür (delik) — komşu vertex yüksekliği 0.
    expect(pos[(1 * res + 1) * 3 + 1]).toBeCloseTo(0);
    expect(out.surface.name).toBe(LIVE_SURFACE_NAME);
  });

  it("nokta eklendikçe yüzey BÜYÜR ve tek yüzey kalır (kamera kıpırdamaz)", () => {
    const { scene, camera } = makeHybridStage();
    const before = camera.position.clone();
    updateLiveScene(scene, { cells: [cell(0, 0, 4)], frame, gridRes: 4 });
    const first = scene.getObjectByName(LIVE_SURFACE_NAME);
    const second = updateLiveScene(scene, {
      cells: [cell(0, 0, 4), cell(1, 0, 4), cell(2, 0, 4)],
      frame,
      gridRes: 4,
    });
    expect(second.cells).toBe(3);
    expect(scene.getObjectByName(LIVE_SURFACE_NAME)).not.toBe(first);
    const surfaces = second.group.children.filter((c) => c.name === LIVE_SURFACE_NAME);
    expect(surfaces).toHaveLength(1);
    // Eski geometri bırakılmaz (sızıntı yok).
    expect(first.geometry.attributes.position.array.length).toBe(4 * 4 * 3);
    expect(camera.position.equals(before)).toBe(true);
  });

  it("hücre yoksa yüzey kurmaz (uydurma düzlem yok)", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, { cells: [], frame });
    expect(out.surface).toBeNull();
    expect(scene.getObjectByName(LIVE_SCENE_NAME)).not.toBeNull();
    expect(out.group.getObjectByName("liveGround")).toBeTruthy();
  });

  it("çerçeve değişince zemin plakası yeni ölçüyle kurulur", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame: { widthM: 20, lengthM: 10 } });
    const out = updateLiveScene(scene, { cells: [], frame: { widthM: 8, lengthM: 8 } });
    const planes = out.group.children.filter((c) => c.name === "liveGround");
    expect(planes).toHaveLength(1);
    const geo = planes[0].geometry;
    geo.computeBoundingBox();
    expect(geo.boundingBox.max.x - geo.boundingBox.min.x).toBeCloseTo(8);
  });

  it("güncel konum işareti ölçüm noktasına konur, ölçüm yoksa gizlenir", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, {
      cells: [cell(0, 0, 4)],
      frame,
      gridRes: 4,
      lastCell: { x: 0.25, y: 0.75 },
    });
    const mark = out.group.getObjectByName(LIVE_LAST_MARK_NAME);
    const expected = cellToScenePoint({ x: 0.25, y: 0.75 }, frame);
    expect(mark.visible).toBe(true);
    expect(mark.position.x).toBeCloseTo(expected.x);
    expect(mark.position.z).toBeCloseTo(expected.z);
    // Ölçüm yoksa işaret gizlenir — konumu korunur, uydurma nokta çizilmez.
    updateLiveScene(scene, { cells: [], frame });
    expect(mark.visible).toBe(false);
  });
});

describe("cellToScenePoint", () => {
  it("hücre merkezini çerçeveye göre sahne konumuna çevirir", () => {
    expect(cellToScenePoint({ x: 0.5, y: 0.5 }, { widthM: 20, lengthM: 10 })).toEqual({ x: 0, z: 0 });
    const p = cellToScenePoint({ x: 1, y: 0 }, { widthM: 20, lengthM: 10 });
    expect(p.x).toBeCloseTo(10);
    expect(p.z).toBeCloseTo(-5);
    expect(cellToScenePoint({ x: "yok", y: 0 }, frame)).toBeNull();
  });
});

describe("LIVE_PLAN (ilk kadraj yükselişi İÇERİKTEN türetilir)", () => {
  const pitchOf = (d) => (Math.asin(d.y / Math.hypot(d.x, d.y, d.z)) * 180) / Math.PI;
  const W = 12.39;
  const L = 14.67;

  /** Sahneyi kurup plan kadrajını hesapla; ölçüm kameranın KENDİSİNDEN yapılır. */
  const planFor = ({ width, height, w = W, l = L }) => {
    const { scene, camera, controls } = makeHybridStage({ width, height });
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2), cell(1, 1, 2)],
      frame: { widthM: w, lengthM: l },
      gridRes: 2,
    });
    const framing = liveFraming(scene, camera, null);
    expect(applyLiveFraming(scene, camera, controls, framing)).toBe(true);
    const xs = [];
    const ys = [];
    for (const x of [-w / 2, w / 2]) {
      for (const z of [-l / 2, l / 2]) {
        const v = new THREE.Vector3(x, -0.02, z).project(camera);
        xs.push(v.x);
        ys.push(v.y);
      }
    }
    const box = contentBoxForWorld(scene, WORLD_HYBRID);
    return {
      framing,
      scene,
      camera,
      pitch: pitchOf(camera.position.clone().sub(controls.target)),
      fillX: (Math.max(...xs) - Math.min(...xs)) / 2,
      fillY: (Math.max(...ys) - Math.min(...ys)) / 2,
      worst: Math.max(...[...xs, ...ys].map(Math.abs)),
      box,
    };
  };

  it("azimut adayları: uygulama varsayılanı + haritanın KENDİ eksenleri", () => {
    expect(LIVE_PLAN.azimuths[0]).toEqual({ x: VIEW_DIRECTION.x, z: VIEW_DIRECTION.z });
    expect(LIVE_PLAN.azimuths).toEqual(expect.arrayContaining([{ x: 1, z: 0 }, { x: 0, z: 1 }]));
    expect(LIVE_PLAN.targetFill).toBeGreaterThanOrEqual(0.75);
    expect(LIVE_PLAN.minElevationDeg).toBeGreaterThan(pitchOf(VIEW_DIRECTION));
  });

  it("yükseliş sabit DEĞİL: hedef dikey doluluğu tutan en yatık açı seçilir", () => {
    const real = planFor({ width: 513, height: 363 });
    // Ölçülen (kameranın gerçek projeksiyonu): hedef tutuldu ve seçilen açı
    // 3B kabartının okunacağı kadar yatık kaldı (tam üstten 90° değil).
    expect(real.fillY).toBeGreaterThanOrEqual(0.75);
    expect(real.framing.fill.height).toBeCloseTo(real.fillY, 6);
    expect(real.framing.planReached).toBe(true);
    expect(real.pitch).toBeLessThan(88); // tam üstten değil: kabartı okunur
    expect(real.pitch).toBeGreaterThan(LIVE_PLAN.minElevationDeg - 1e-6);
    // İçerik ve kadraj taşmıyor.
    expect(real.worst).toBeLessThanOrEqual(1);
    expectBoxInsideFraming(real.box, real.camera, "canlı içerik kadraj içinde");
  });

  it("tuvalin en/boy oranı DEĞİŞİNCE açı değişir (dar tuvalde dikleşir)", () => {
    const wide = planFor({ width: 800, height: 444 }); // aspect 1,80
    const square = planFor({ width: 700, height: 700 }); // aspect 1,00
    const tall = planFor({ width: 800, height: 1000 }); // aspect 0,80 (yatay bağlayıcı)
    expect(wide.fillY).toBeGreaterThanOrEqual(0.75);
    expect(square.fillY).toBeGreaterThanOrEqual(0.75);
    // Dar (dikey) tuvalde dikey doluluk ancak daha dik açıyla tutulur.
    expect(tall.framing.planReached).toBe(true);
    expect(tall.pitch).toBeGreaterThan(wide.pitch + 5);
    expect(tall.fillY).toBeCloseTo(tall.framing.fill.height, 6);
    expect(tall.fillY).toBeGreaterThanOrEqual(0.75);
  });

  it("AZİMUT da seçilir: köşegen yerine haritanın kendi eksenine hizalanır", () => {
    const square = planFor({ width: 513, height: 363, w: 16, l: 16 });
    const framing = square.framing;
    // Seçilen yön eksene hizalı (|x| veya |z| 1) — köşegen değil.
    const az = framing.azimuth;
    expect(Math.max(Math.abs(az.x), Math.abs(az.z))).toBeCloseTo(1, 6);
    // Dikey hedef korunur.
    expect(framing.fill.height).toBeGreaterThanOrEqual(0.75);
    // Aynı sahne, YALNIZ varsayılan (köşegen) azimutlu plan: yatayda daha dar
    // ve daha uzak olmalı — yani seçim yan bantları GERÇEKTEN azaltıyor.
    const diagonalOnly = contentFraming({
      camera: square.camera,
      root: square.scene,
      world: WORLD_HYBRID,
      perPart: true,
      plan: { azimuths: [LIVE_PLAN.azimuths[0]] },
    });
    expect(diagonalOnly.fitted).toBe(true);
    expect(diagonalOnly.fill.height).toBeGreaterThanOrEqual(0.75);
    expect(framing.fill.width).toBeGreaterThan(diagonalOnly.fill.width + 0.05);
    expect(framing.distance).toBeLessThan(diagonalOnly.distance);
    // Kameranın gerçek projeksiyonu da aynı yatay doluluğu görüyor.
    expect(square.fillX).toBeGreaterThan(0.65);
  });

  it("SABİTLENMİŞ yön verilirse aynen kullanılır (kayıtlar arasında dönmez)", () => {
    const { scene, camera } = makeHybridStage({ width: 513, height: 363 });
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2), cell(1, 1, 2)],
      frame: { widthM: 16, lengthM: 16 },
      gridRes: 2,
    });
    const free = liveFraming(scene, camera, null);
    const pinned = liveFraming(scene, camera, null, { pinnedAzimuth: { x: 0.6, z: 0.5 } });
    expect(pinned.planPinned).toBe(true);
    expect(pinned.azimuth).toEqual({ x: 0.6, z: 0.5 });
    expect(pinned.fill.height).toBeGreaterThanOrEqual(0.75);
    // Serbest seçim eksene hizalanıyordu — sabit yön onu EZER (dönme yok).
    expect(free.azimuth).not.toEqual(pinned.azimuth);
    expect(Math.max(Math.abs(free.azimuth.x), Math.abs(free.azimuth.z))).toBeCloseTo(1, 6);
  });

  it("haritanın ŞEKLİ açıyı değiştirir (aynı tuval, uzun harita daha dik)", () => {
    const square = planFor({ width: 513, height: 363, w: 16, l: 16 });
    const elongated = planFor({ width: 513, height: 363, w: 40, l: 8 });
    expect(square.framing.planReached && elongated.framing.planReached).toBe(true);
    expect(elongated.framing.elevationDeg).toBeGreaterThan(square.framing.elevationDeg);
    expect(elongated.fillY).toBeGreaterThanOrEqual(0.75);
  });

  it("hedefe HİÇBİR açıda ulaşılamıyorsa en dik açı + reached:false (uydurma yok)", () => {
    // Aşırı dik tuval (aspect 0,4): yatayda taşmamak dikey doluluğu sınırlar.
    const extreme = planFor({ width: 800, height: 2000 });
    expect(extreme.framing.planReached).toBe(false);
    expect(extreme.pitch).toBeCloseTo(89, 0);
    expect(extreme.framing.fill.height).toBeLessThan(0.75);
    expect(extreme.framing.fill.height).toBeGreaterThan(0.35);
    // Ölçü = gerçek projeksiyon (uydurma doluluk yok).
    expect(extreme.fillY).toBeCloseTo(extreme.framing.fill.height, 6);
  });
});

describe("frameLiveScene", () => {
  it("çizilen canlı içeriği kadraja sığdırır", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    updateLiveScene(scene, {
      cells: Array.from({ length: 16 }, (_, i) => cell(i % 4, Math.floor(i / 4), 4)),
      frame,
      gridRes: 4,
    });
    const result = frameLiveScene(scene, camera, controls);
    expect(result.fitted).toBe(true);
    const box = contentBoxForWorld(scene, WORLD_HYBRID);
    expect(box.isEmpty()).toBe(false);
    expectBoxInsideFraming(box, camera, "canlı içerik kadraj içinde");
    // Kamera haritanın üstünden bakar (içerik merkezi hedeflenir).
    expect(camera.position.y).toBeGreaterThan(0);
    expect(controls.target.y).toBeLessThan(camera.position.y);
  });

  it("çizilen içerik yoksa kamera kıpırdamaz", () => {
    const { scene, camera } = makeHybridStage();
    const before = camera.position.clone();
    const result = frameLiveScene(scene, camera, null);
    expect(result.fitted).toBe(false);
    expect(result.reason).toBeTruthy();
    expect(camera.position.equals(before)).toBe(true);
  });
});

describe("clearLiveScene", () => {
  it("grubu kaldırır, ikinci çağrı false döner", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    expect(clearLiveScene(scene)).toBe(true);
    expect(scene.getObjectByName(LIVE_SCENE_NAME)).toBeUndefined();
    expect(clearLiveScene(scene)).toBe(false);
    expect(clearLiveScene(null)).toBe(false);
  });
});
