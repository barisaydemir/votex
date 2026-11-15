import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

vi.stubGlobal("requestAnimationFrame", () => 0);

import { state } from "../app/state.js";
import {
  bindVoxelRadarControls,
  radarDataPose,
  radarDepthRange,
  radarFitPose,
  syncVoxelRadarDepth,
  syncVoxelRadarPosition,
  syncVoxelRadarUi,
  updateVoxelRadarHudTelemetry,
  voxelRadarSourceStatus,
} from "./voxelRadarController.js";
import {
  addVoxelRadar,
  isVoxelRadarActive,
  removeVoxelRadar,
  VOXEL_MODES,
  VOXEL_POSITION_TRACK_NAME,
} from "../viewer/voxelRadarEngine.js";
import { bindLegacyVisualizationToggles } from "./legacyVisualizationController.js";

function makeMockElement(id = "") {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();

  return {
    id,
    dataset: {},
    style: {},
    hidden: false,
    value: "",
    checked: false,
    textContent: "",
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (force) {
          classes.add(name);
        } else {
          classes.delete(name);
        }
      },
      contains: (name) => classes.has(name),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    appendChild: function (child) {
      if (child) child.parentElement = this;
    },
    click: function () {
      const list = listeners.get("click") || [];
      list.forEach((fn) => fn({ target: this }));
    },
    dispatchEvent: function (event) {
      const list = listeners.get(event.type) || [];
      list.forEach((fn) => fn({ target: this, ...event }));
    },
  };
}

describe("voxelRadarController", () => {
  let elements = {};
  const get = (id) => elements[id] || null;

  beforeEach(() => {
    state.scene = new THREE.Scene();
    const canvasEl = makeMockElement("canvas");
    elements["viewer"] = makeMockElement("viewer");
    canvasEl.parentElement = elements["viewer"];

    state.renderer = {
      domElement: canvasEl,
      setSize: () => {},
      render: () => {},
    };
    state.camera = new THREE.PerspectiveCamera();
    state.controls = {
      target: new THREE.Vector3(),
      update: () => false,
    };
    state.voxelRadarVisible = false;

    vi.stubGlobal("document", {
      getElementById: (id) => elements[id] || null,
    });

    elements = {
      "stage-voxel-radar-hud": makeMockElement("stage-voxel-radar-hud"),
      "voxel-hud-points": makeMockElement("voxel-hud-points"),
      "voxel-hud-voxels": makeMockElement("voxel-hud-voxels"),
      "voxel-hud-peak": makeMockElement("voxel-hud-peak"),
      "voxel-hud-fps": makeMockElement("voxel-hud-fps"),
      "btn-voxel-mode-pointcloud": makeMockElement("btn-voxel-mode-pointcloud"),
      "btn-voxel-mode-volumetric": makeMockElement("btn-voxel-mode-volumetric"),
      "btn-voxel-mode-slicer": makeMockElement("btn-voxel-mode-slicer"),
      "slider-voxel-threshold": makeMockElement("slider-voxel-threshold"),
      "val-voxel-threshold": makeMockElement("val-voxel-threshold"),
      "slider-voxel-zslice": makeMockElement("slider-voxel-zslice"),
      "val-voxel-zslice": makeMockElement("val-voxel-zslice"),
      "slider-voxel-size": makeMockElement("slider-voxel-size"),
      "val-voxel-size": makeMockElement("val-voxel-size"),
      "slider-voxel-opacity": makeMockElement("slider-voxel-opacity"),
      "val-voxel-opacity": makeMockElement("val-voxel-opacity"),
      "select-voxel-grid": makeMockElement("select-voxel-grid"),
      "val-voxel-grid": makeMockElement("val-voxel-grid"),
      "toggle-voxel-sim": makeMockElement("toggle-voxel-sim"),
      "toggle-voxel-strata": makeMockElement("toggle-voxel-strata"),
      "toggle-voxel-interp": makeMockElement("toggle-voxel-interp"),
      "toggle-voxel-noise": makeMockElement("toggle-voxel-noise"),
      "cam-voxel-iso": makeMockElement("cam-voxel-iso"),
      "cam-voxel-top": makeMockElement("cam-voxel-top"),
      "cam-voxel-side": makeMockElement("cam-voxel-side"),
      "radar-layer-toggle": makeMockElement("radar-layer-toggle"),
      "radar-status": makeMockElement("radar-status"),
      "placeholder": makeMockElement("placeholder"),
      "viewer": makeMockElement("viewer"),
    };

    elements["slider-voxel-threshold"].value = "0.22";
    elements["slider-voxel-zslice"].value = "0.0";
    elements["slider-voxel-size"].value = "3.2";
    elements["slider-voxel-opacity"].value = "0.85";
    elements["select-voxel-grid"].value = "128";
    elements["toggle-voxel-sim"].checked = true;
  });

  afterEach(() => {
    removeVoxelRadar();
    state.scene = null;
  });

  it("durum satırı dört sınıfı sayar; oda/tünel metal sayılmaz", () => {
    state.voxelRadarDepthCells = [{ x: 1, y: 1, depth: 2 }];
    state.voxelRadarAnomalies = [
      { type: "chamber", x: 0, y: -3, z: 0, depthKnown: true },
      { type: "tunnel", x: 1, y: -3, z: 0, depthKnown: true },
      { type: "metal", x: 2, y: -3, z: 0, depthKnown: true },
      { type: "void", x: 3, y: -3, z: 0, depthKnown: true },
    ];
    const status = voxelRadarSourceStatus();
    expect(status).toContain("1 oda · 1 tünel · 1 metal · 1 boşluk");
    expect(status).not.toContain("3 metal");
    state.voxelRadarAnomalies = [];
    state.voxelRadarDepthCells = [];
  });

  it("durum satırı kaybolan tespiti ayrıca yazar (bulundu/kayboldu ayrımı)", () => {
    state.voxelRadarDepthCells = [{ x: 1, y: 1, depth: 2 }];
    state.voxelRadarAnomalies = [
      { type: "metal", x: 0, y: -3, z: 0, depthKnown: true, ledger: { misses: 0, stale: false } },
      { type: "metal", x: 2, y: -3, z: 0, depthKnown: true, ledger: { misses: 4, stale: true } },
      { type: "void", x: 3, y: -3, z: 0, depthKnown: true, ledger: { misses: 0, stale: false } },
    ];
    const status = voxelRadarSourceStatus();
    expect(status).toContain("2 metal · 1 boşluk");
    expect(status).toContain("1 kayıp izleniyor");
    state.voxelRadarAnomalies = [];
    state.voxelRadarDepthCells = [];
  });

  it("ince izde durum satırı 3B/2B çerçevesini yazar (hücre payı eklemez)", () => {
    state.voxelRadarFrame = { widthM: 10.82, lengthM: 1.97 };
    // Hücreler çerçevenin içinde seyrek: ölçülen yayılım + 0,5 m pay YAZILMAZ.
    state.voxelRadarDepthCells = [
      { x: 0.1, y: 0.2, depth: 1 },
      { x: 0.9, y: 0.8, depth: 1.4 },
    ];
    const status = voxelRadarSourceStatus();
    expect(status).toContain("10.8×2.0 m");
    expect(status).not.toContain("11.8");
    expect(status).not.toContain("3.0 m");
    state.voxelRadarFrame = null;
    state.voxelRadarDepthCells = [];
  });

  it("sol menüdeki katman düğmesi voksel katmanını ve HUD'ı açar/kapatır", () => {
    bindVoxelRadarControls({ get });

    elements["radar-layer-toggle"].click();
    expect(isVoxelRadarActive()).toBe(true);
    expect(elements["stage-voxel-radar-hud"].hidden).toBe(false);
    expect(elements["radar-layer-toggle"].textContent).toBe("Katmanı kapat");

    elements["radar-layer-toggle"].click();
    expect(isVoxelRadarActive()).toBe(false);
    expect(elements["stage-voxel-radar-hud"].hidden).toBe(true);
    expect(elements["radar-layer-toggle"].textContent).toBe("Katmanı aç");
  });

  it("legacy görselleştirme kurulumu katman düğmesini ikinci kez bağlamaz", () => {
    bindVoxelRadarControls({ get });
    bindLegacyVisualizationToggles({
      get,
      state,
      sync: {
        tomography: vi.fn(),
        subsurface: vi.fn(),
        underground: vi.fn(),
        geothermal: vi.fn(),
        depth: vi.fn(),
        invert: vi.fn(),
      },
      setStatus: vi.fn(),
    });

    elements["radar-layer-toggle"].click();
    expect(isVoxelRadarActive()).toBe(true);

    elements["radar-layer-toggle"].click();
    expect(isVoxelRadarActive()).toBe(false);
  });

  it("slider input olayları shader uniform'larını ve etiketleri günceller", () => {
    bindVoxelRadarControls({ get });
    elements["radar-layer-toggle"].click();

    elements["slider-voxel-threshold"].value = "0.40";
    elements["slider-voxel-threshold"].dispatchEvent({ type: "input" });
    expect(elements["val-voxel-threshold"].textContent).toBe("0.40");
    expect(state.voxelRadarThreshold).toBe(0.40);

    elements["slider-voxel-zslice"].value = "4.2";
    elements["slider-voxel-zslice"].dispatchEvent({ type: "input" });
    expect(elements["val-voxel-zslice"].textContent).toBe("4.2 m - 15.0 m");
    expect(state.voxelRadarZSlice).toBe(4.2);
  });

  it("mod butonları render modunu günceller", () => {
    bindVoxelRadarControls({ get });
    elements["radar-layer-toggle"].click();

    elements["btn-voxel-mode-volumetric"].click();
    expect(state.voxelRadarMode).toBe(VOXEL_MODES.VOLUMETRIC);
    expect(elements["btn-voxel-mode-volumetric"].classList.contains("accent")).toBe(true);

    elements["btn-voxel-mode-slicer"].click();
    expect(state.voxelRadarMode).toBe(VOXEL_MODES.SLICER);
    expect(elements["btn-voxel-mode-slicer"].classList.contains("accent")).toBe(true);
  });

  it("kaldırılan sahne düğmeleri artık bağlanmaz (ölü bağ yok)", () => {
    bindVoxelRadarControls({ get });
    // Kaldırılan id'ler mock'ta YOK; bağlayıcı çökmemeli ve tıklama katman açmamalı.
    expect(get("stage-btn-voxel-radar")).toBe(null);
    expect(get("btn-voxel-radar")).toBe(null);
    expect(get("btn-voxel-hud-close")).toBe(null);
    expect(get("toggle-voxel-panel-btn")).toBe(null);
    expect(isVoxelRadarActive()).toBe(false);
  });

  it("veriye sığdır pozu ölçülen metraj/derinlikten büyür ve hedefe bakar", () => {
    const narrow = radarFitPose({ widthM: 6, lengthM: 6, peakDepthM: 4 });
    const wide = radarFitPose({ widthM: 15, lengthM: 11, peakDepthM: 12 });
    expect(wide.position[0]).toBeGreaterThan(narrow.position[0]);
    expect(wide.position[1]).toBeGreaterThan(narrow.position[1]);
    expect(wide.target[1]).toBeLessThan(narrow.target[1]); // daha derin → hedef aşağıda
    // Veri yoksa bile pozu sonlu ve minimum ölçekli üretir (uydurma alan değil).
    const empty = radarFitPose({});
    expect(empty.position.every(Number.isFinite)).toBe(true);
  });

  it("HUD telemetrisi ölçülen değerleri birimsiz yazar (dB yok)", () => {
    bindVoxelRadarControls({ get });
    elements["radar-layer-toggle"].click();
    syncVoxelRadarUi(get);
    updateVoxelRadarHudTelemetry(get);
    expect(elements["voxel-hud-peak"].textContent).not.toMatch(/db/i);
  });
});
describe("syncVoxelRadarDepth — derinlik hücreleri kaybolmaz", () => {
  it("analiz turunda ölçülmeyen hücre korunur, açık temizlik sıfırlar", () => {
    state.voxelRadarSource = "live";
    const analysis = (cells) => ({
      depth: { depthGrid: cells },
      detections: [],
      frame: { widthM: 4, lengthM: 4 },
    });
    syncVoxelRadarDepth(analysis([{ gx: 0, gy: 0, depth: 2 }, { gx: 1, gy: 1, depth: 3 }]), { reset: true });
    expect(state.voxelRadarDepthCells).toHaveLength(2);
    syncVoxelRadarDepth(analysis([{ gx: 0, gy: 0, depth: 2 }, { gx: 3, gy: 3, depth: 4 }]));
    expect(state.voxelRadarDepthCells).toHaveLength(3);
    expect(state.voxelRadarStaleCount).toBe(1);
    expect(voxelRadarSourceStatus()).toContain("önceki turdan");
    syncVoxelRadarDepth(null);
    expect(state.voxelRadarDepthCells).toEqual([]);
    expect(state.voxelRadarStaleCount).toBe(0);
  });

  it("çerçeve büyürse merkez frame/2'ye taşınır; hücre eklemek merkezi kaydırmaz", () => {
    state.voxelRadarSource = "live";
    const analysis = (cells, frame) => ({ depth: { depthGrid: cells }, detections: [], frame });
    syncVoxelRadarDepth(
      analysis([{ gx: 0, gy: 0, depth: 1 }], { widthM: 2, lengthM: 2 }),
      { reset: true },
    );
    expect(state.voxelRadarCenter).toEqual({ xM: 1, yM: 1 });
    // Aynı çerçevede yeni hücre: merkez DEĞİŞMEZ.
    syncVoxelRadarDepth(analysis(
      [{ gx: 0, gy: 0, depth: 1 }, { gx: 1, gy: 1, depth: 2 }],
      { widthM: 2, lengthM: 2 },
    ));
    expect(state.voxelRadarCenter).toEqual({ xM: 1, yM: 1 });
    // Çerçeve büyüdü: merkez yeni çerçevenin ortası (3B/2B ile aynı).
    syncVoxelRadarDepth(analysis([{ gx: 0, gy: 0, depth: 1 }], { widthM: 10.82, lengthM: 1.97 }));
    expect(state.voxelRadarCenter).toEqual({ xM: 5.41, yM: 0.985 });
    syncVoxelRadarDepth(null);
  });
});
describe("syncVoxelRadarPosition — konum izi 3B sahnede kalır", () => {
  it("iz state'e yazılır, katman aktifken yalnız konum grubu kurulur; null temizler", () => {
    state.scene = new THREE.Scene();
    state.voxelRadarSource = "live";
    state.voxelRadarDepthCells = [];
    addVoxelRadar({ source: "live", depthCells: [], frame: { widthM: 6, lengthM: 6 } });
    expect(isVoxelRadarActive()).toBe(true);

    const track = {
      ok: true,
      mode: "magnetic-steps",
      position: { x: 3, y: -2 },
      points: [{ x: 0, y: 0 }, { x: 3, y: -2 }],
    };
    expect(syncVoxelRadarPosition(track)).toBe(track);
    expect(state.voxelRadarPositionTrack).toBe(track);

    const layer = state.scene.getObjectByName("voxelRadarLayer");
    const group = layer.getObjectByName(VOXEL_POSITION_TRACK_NAME);
    expect(group).toBeTruthy();
    expect(group.children[0].geometry.attributes.position.count).toBe(2);

    syncVoxelRadarPosition(null);
    expect(state.voxelRadarPositionTrack).toBeNull();
    expect(layer.getObjectByName(VOXEL_POSITION_TRACK_NAME)).toBeFalsy();
  });
});

describe("syncVoxelRadarDepth — harita merkezi kareler arasında kaymaz", () => {
  it("merkez ilk çerçevede sabitlenir; yeni hücreler tüm hedefleri kaydırmaz", () => {
    state.voxelRadarSource = "live";
    const analysis = (cells) => ({
      depth: { depthGrid: cells },
      detections: [],
      frame: { widthM: 100, lengthM: 100 },
    });
    syncVoxelRadarDepth(
      analysis([{ gx: 1, gy: 1, x: 0.1, y: 0.1, depth: 2 }]),
      { reset: true },
    );
    const center = state.voxelRadarCenter;
    expect(center).toEqual({ xM: 50, yM: 50 });

    // Yeni tarama alanı sağa/aşağıya doğru büyür: merkez DEĞİŞMEZ.
    syncVoxelRadarDepth(
      analysis([
        { gx: 1, gy: 1, x: 0.1, y: 0.1, depth: 2 },
        { gx: 90, gy: 90, x: 0.9, y: 0.9, depth: 6 },
      ]),
    );
    expect(state.voxelRadarCenter).toEqual(center);

    syncVoxelRadarDepth(null);
    expect(state.voxelRadarCenter).toBeNull();
  });
});

describe("radarDataPose — derinlik algısı ölçülen veriye oturur", () => {
  it("veri yoksa poz üretmez (sabit açı korunur)", () => {
    expect(radarDataPose([], null)).toBeNull();
  });

  it("ölçülen yayılım ve derinlikten poz kurar; derinlik aralığını taşır", () => {
    const cells = [
      { gx: 0, gy: 0, x: 0, y: 0, depth: 0.7 },
      { gx: 9, gy: 9, x: 9, y: 9, depth: 3.4 },
      { gx: 4, gy: 4, x: 4, y: 4, depth: 1.2 },
    ];
    // `frame` yokken x/y metre kabul edilir; çerçeve verilirse normalize sayılır.
    const fit = radarDataPose(cells, null);
    expect(fit).toBeTruthy();
    expect(fit.extent.widthM).toBeGreaterThanOrEqual(10);
    expect(fit.peakDepthM).toBeCloseTo(3.4, 5);
    expect(fit.range).toEqual({ min: 0.7, max: 3.4, text: "derinlik 0.7–3.4 m" });
    expect(fit.pose.position.every(Number.isFinite)).toBe(true);
    // Sığ veride kamera, sabit uzak açıdan daha yakın olmalı.
    const wide = radarFitPose({ widthM: 40, lengthM: 40, peakDepthM: 20 });
    expect(Math.hypot(...fit.pose.position)).toBeLessThan(Math.hypot(...wide.position));
  });

  it("çerçeve verilmişse kadraj da çerçeve ölçüsünü kullanır", () => {
    const fit = radarDataPose([{ x: 0.5, y: 0.5, depth: 1 }], {
      widthM: 10.82,
      lengthM: 1.97,
    });
    expect(fit.extent.widthM).toBeCloseTo(10.82, 6);
    expect(fit.extent.lengthM).toBeCloseTo(1.97, 6);
    expect(fit.extent.centerX).toBeCloseTo(5.41, 6);
    expect(fit.extent.centerY).toBeCloseTo(0.985, 6);
  });

  it("derinlik aralığı ölçülemeyen hücreleri yazmaz", () => {
    expect(radarDepthRange([{ depth: 0 }, { depth: null }, { depth: "x" }])).toBeNull();
    expect(radarDepthRange([{ depth: 2 }]).text).toBe("derinlik 2.0–2.0 m");
  });
});
