/**
 * liveBodyPick.test.js — gövde seçicisinin ÜYELİK kuralı.
 *
 * Neden: KAYIT ANALİZİ gövdeleri hüküm kovalarına yuvalanır
 * (`recordingStructures > recordingStructures:draw > gövde > mesh`), CANLI 3D
 * gövdeleri ise grup kökünün doğrudan çocuğudur. Seçici tek olsun diye üyelik
 * "doğrudan çocuk" değil "alt ağaç" olarak ölçülür; kimlik yine
 * `userData.structure`tır.
 *
 * Ölçülen iddialar:
 *  - Kök gruptan seçim: hem doğrudan çocuk hem ARA GRUPTAKİ gövde seçilir.
 *  - Başka grubun gövdesi seçilmez (katman sızması yok).
 *  - `group` verilmezse üyelik kapısı yoktur (yalnız kimlik aranır).
 *  - Kimlik taşımayan nesne (yüzey/işaret) seçim sayılmaz.
 */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  HOVER_CHIP_EDGE_PX,
  HOVER_CHIP_GAP_PX,
  bindLiveBodyPick,
  hoverChipPosition,
  pickedBody,
  unbindLiveBodyPick,
} from "./liveBodyPick.js";

/** gövde: kendi kimliğini taşıyan grup + içinde mesh. */
function bodyOf(structure) {
  const body = new THREE.Group();
  body.userData.structure = structure;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  body.add(mesh);
  return { body, mesh };
}

describe("gövde seçici: üyelik alt ağaçtır", () => {
  it("CANLI 3D düzeni: kök grubun DOĞRUDAN çocuğu seçilir", () => {
    const root = new THREE.Group();
    const { body, mesh } = bodyOf({ x: 1 });
    root.add(body);
    expect(pickedBody([{ object: mesh }], root)).toBe(body);
  });

  it("KAYIT ANALİZİ düzeni: ARA GRUPTAKİ gövde de seçilir", () => {
    const root = new THREE.Group();
    const bucket = new THREE.Group();
    bucket.name = "recordingStructures:draw";
    root.add(bucket);
    const { body, mesh } = bodyOf({ x: 2 });
    bucket.add(body);
    expect(pickedBody([{ object: mesh }], root)).toBe(body);
  });

  it("başka grubun gövdesi SEÇİLMEZ (grup sızması yok)", () => {
    const root = new THREE.Group();
    const foreign = new THREE.Group();
    const { body, mesh } = bodyOf({ x: 3 });
    foreign.add(body);
    expect(pickedBody([{ object: mesh }], root)).toBeNull();
    // Doğru grup verilince aynı gövde bulunur: sebep üyelik, kimlik değil.
    expect(pickedBody([{ object: mesh }], foreign)).toBe(body);
  });

  it("kimlik taşımayan nesne (yüzey/işaret) seçim sayılmaz", () => {
    const root = new THREE.Group();
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(4, 4));
    root.add(surface);
    expect(pickedBody([{ object: surface }], root)).toBeNull();
  });

  it("grup verilmezse yalnız kimlik aranır", () => {
    const { body, mesh } = bodyOf({ x: 4 });
    expect(pickedBody([{ object: mesh }], null)).toBe(body);
  });

  it("ilk isabet kimliksizse SONRAKİ isabet değerlendirilir", () => {
    const root = new THREE.Group();
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(4, 4));
    root.add(surface);
    const { body, mesh } = bodyOf({ x: 5 });
    root.add(body);
    expect(pickedBody([{ object: surface }, { object: mesh }], root)).toBe(body);
  });
});

/** Sahte tuval: dinleyicileri kaydeder, ölçüsü sabittir (400×400). */
function fakeViewer() {
  const listeners = new Map();
  return {
    style: {},
    clientWidth: 400,
    clientHeight: 400,
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    fire: (type, event) => listeners.get(type)?.({ button: 0, pointerId: 1, ...event }),
    types: () => [...listeners.keys()].sort(),
  };
}

/** Kameranın tam baktığı gövde: merkez tıklaması isabet eder. */
function aimedStage() {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return { camera };
}

describe("hover çipi: imlecin yanında, kenarda kırpılmadan", () => {
  it("normal durumda sağ-altta (pay kadar)", () => {
    expect(hoverChipPosition({
      x: 200, y: 300, width: 40, height: 18, viewportWidth: 1200, viewportHeight: 800,
    })).toEqual({ left: 200 + HOVER_CHIP_GAP_PX, top: 300 + HOVER_CHIP_GAP_PX });
  });

  it("sağ kenara sığmıyorsa imlecin SOLUNA geçer", () => {
    const spot = hoverChipPosition({
      x: 1180, y: 100, width: 40, height: 18, viewportWidth: 1200, viewportHeight: 800,
    });
    expect(spot.left).toBe(1180 - HOVER_CHIP_GAP_PX - 40);
    expect(spot.top).toBe(100 + HOVER_CHIP_GAP_PX);
  });

  it("alt kenara sığmıyorsa imlecin ÜSTÜNE geçer (ölçüldü: tuval viewport altına yakın)", () => {
    const spot = hoverChipPosition({
      x: 500, y: 795, width: 40, height: 18, viewportWidth: 1382, viewportHeight: 804,
    });
    expect(spot.top).toBe(795 - HOVER_CHIP_GAP_PX - 18);
    expect(spot.top + 18).toBeLessThanOrEqual(804);
  });

  it("iki kenar birden taşarsa köşe ekran içinde kalır", () => {
    const spot = hoverChipPosition({
      x: 1190, y: 800, width: 40, height: 18, viewportWidth: 1200, viewportHeight: 810,
    });
    expect(spot.left).toBeGreaterThanOrEqual(HOVER_CHIP_EDGE_PX);
    expect(spot.top).toBeGreaterThanOrEqual(HOVER_CHIP_EDGE_PX);
    expect(spot.left + 40).toBeLessThanOrEqual(1200);
    expect(spot.top + 18).toBeLessThanOrEqual(810);
  });

  it("boyut bilinmiyorsa (başsız DOM) eski konum korunur", () => {
    expect(hoverChipPosition({ x: 1000, y: 700, viewportWidth: 1200, viewportHeight: 800 }))
      .toEqual({ left: 1000 + HOVER_CHIP_GAP_PX, top: 700 + HOVER_CHIP_GAP_PX });
  });
});

describe("gövde seçici: aynı tuvalde iki panel (owner)", () => {
  it("dinleyiciler tuvalde BİR kez kurulur, iki bağ da yaşar", () => {
    const viewer = fakeViewer();
    bindLiveBodyPick({ owner: "a", viewer, isEnabled: () => true });
    const first = viewer.types();
    bindLiveBodyPick({ owner: "b", viewer, isEnabled: () => true });
    expect(viewer.types()).toEqual(first);
    // Bir bağı bırakmak diğerini (ve dinleyicileri) düşürmez.
    unbindLiveBodyPick("a");
    expect(viewer.types()).toEqual(first);
    unbindLiveBodyPick("b");
    expect(viewer.types()).toEqual([]);
  });

  it("tıklama KAPISI AÇIK bağa gider — kapalı sekme seçim üretmez", () => {
    const viewer = fakeViewer();
    const stage = aimedStage();
    const root = new THREE.Group();
    const { body, mesh } = bodyOf({ x: 6 });
    root.add(body);
    const picked = [];
    bindLiveBodyPick({
      owner: "kapali",
      viewer,
      stage: () => stage,
      group: () => root,
      isEnabled: () => false,
      onPick: ({ body: hit }) => picked.push(["kapali", hit]),
    });
    bindLiveBodyPick({
      owner: "acik",
      viewer,
      stage: () => stage,
      group: () => root,
      isEnabled: () => true,
      onPick: ({ body: hit }) => picked.push(["acik", hit]),
    });
    viewer.fire("pointerdown", { clientX: 200, clientY: 200 });
    viewer.fire("pointerup", { clientX: 200, clientY: 200 });
    expect(picked).toEqual([["acik", body]]);
    // Gövde kimliği ışınla bulundu (mesh alt ağaçta, seçim gövdeye çıkar).
    expect(mesh.parent).toBe(body);
    unbindLiveBodyPick();
  });
});
