import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

vi.stubGlobal("requestAnimationFrame", () => 0);

import { state } from "../app/state.js";
import {
  bindVoxelRadarControls,
  radarDataPose,
  radarDepthRange,
  radarFitPose,
  renderRadarObjectTree,
  resetRadarFieldSlice,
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
  VOXEL_ANOMALY_NAME,
  VOXEL_ANOMALY_OUTLINE_NAME,
  VOXEL_MODES,
  VOXEL_POINTS_NAME,
  VOXEL_POSITION_TRACK_NAME,
} from "../viewer/voxelRadarEngine.js";
import {
  TRACK_RETRACT_PASSES,
  createDetectionTracker,
  updateDetectionTracker,
} from "../live/liveDetectionTrack.js";
import { bindLegacyVisualizationToggles } from "./legacyVisualizationController.js";

function makeMockElement(id = "") {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const children = [];
  let html = "";

  const el = {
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
    querySelectorAll: (selector) => (
      selector === ".radar-depth-band"
        ? children.filter((child) => child.classList.contains("radar-depth-band"))
        : []
    ),
    closest: (selector) => (
      selector === ".radar-depth-band" && classes.has("radar-depth-band") ? el : null
    ),
    click: function () {
      const list = listeners.get("click") || [];
      list.forEach((fn) => fn({ target: this }));
    },
    dispatchEvent: function (event) {
      const list = listeners.get(event.type) || [];
      list.forEach((fn) => fn({ target: this, ...event }));
    },
  };

  // `syncRadarFieldControls` düğmeleri innerHTML ile basar. Test DOM'u gerçek
  // tarayıcı gibi davransın diye yalnız üretimdeki `.radar-depth-band`
  // düğmelerini ayrıştırır; böylece tıklama olayı GERÇEK düğüm hedefiyle koşar.
  Object.defineProperty(el, "innerHTML", {
    get: () => html,
    set: (value) => {
      html = String(value ?? "");
      children.length = 0;
      for (const match of html.matchAll(/<button\b([^>]*)>/g)) {
        const attrsText = match[1];
        if (!/class="[^"]*radar-depth-band[^"]*"/.test(attrsText)) continue;
        const child = makeMockElement(`radar-depth-band-${children.length}`);
        child.classList.add("radar-depth-band");
        const data = {};
        for (const dataMatch of attrsText.matchAll(/data-([a-z-]+)="([^"]*)"/g)) {
          data[dataMatch[1].replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = dataMatch[2];
        }
        child.dataset = data;
        const pressed = /aria-pressed="([^"]*)"/.exec(attrsText)?.[1];
        if (pressed !== undefined) child.setAttribute("aria-pressed", pressed);
        // Tarayıcıdaki gibi tıklama, olayı üstteki bağlayıcı kapsayıcıya taşır.
        child.click = () => el.dispatchEvent({ type: "click", target: child });
        children.push(child);
      }
    },
  });

  return el;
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

    const body = makeMockElement("body");
    vi.stubGlobal("document", {
      body,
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
      "radar-panel": makeMockElement("radar-panel"),
      "radar-field-controls": makeMockElement("radar-field-controls"),
      "radar-field-focus": makeMockElement("radar-field-focus"),
      "radar-field-slice-status": makeMockElement("radar-field-slice-status"),
      "radar-depth-scale-range": makeMockElement("radar-depth-scale-range"),
      "radar-depth-scale-bands": makeMockElement("radar-depth-scale-bands"),
      "radar-depth-all": makeMockElement("radar-depth-all"),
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
    const body = globalThis.document?.body;
    if (body?.dataset) delete body.dataset.saha;
    resetRadarFieldSlice({ get });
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

  it("saha dilim düğmesi tıklaması shader aralığını kurar, odak sınıfını yönetir", () => {
    const body = globalThis.document.body;
    body.dataset.saha = "1";
    state.voxelRadarSource = "live";
    state.voxelRadarFrame = null;
    state.voxelRadarDepthCells = [
      { x: 0.4, y: 0.4, depth: 0.7, magnetic: 10 },
      { x: 0.8, y: 0.7, depth: 1.2, magnetic: 20 },
      { x: 1.2, y: 1.0, depth: 2.0, magnetic: 30 },
      { x: 1.6, y: 1.3, depth: 3.4, magnetic: 40 },
    ];
    state.voxelRadarAnomalies = [];
    state.voxelRadarMode = VOXEL_MODES.POINTCLOUD;
    state.voxelRadarZSlice = 0;
    state.voxelRadarSliceFrom = 0;
    state.voxelRadarSliceTo = 0;

    bindVoxelRadarControls({ get });
    elements["radar-layer-toggle"].click();

    const panel = elements["radar-panel"];
    const controls = elements["radar-field-controls"];
    const bandsEl = elements["radar-depth-scale-bands"];
    expect(controls.hidden).toBe(false);
    expect(panel.classList.contains("radar-focus")).toBe(true);
    expect(body.classList.contains("radar-field-focus")).toBe(true);

    const bands = bandsEl.querySelectorAll(".radar-depth-band");
    expect(bands.length).toBeGreaterThan(1);
    const band = bands[0];
    const fromM = Number(band.dataset.from);
    const toM = Number(band.dataset.to);
    expect(fromM).toBeCloseTo(0.7, 6);
    expect(toM).toBeGreaterThan(fromM);

    // GERÇEK tıklama yolu: düğme tıklanır, olay kapsayıcıya yükselir.
    band.click();

    const points = state.scene.getObjectByName(VOXEL_POINTS_NAME);
    const uniforms = points.material.uniforms;
    expect(uniforms.uMode.value).toBe(2); // slicer
    expect(uniforms.uSliceFrom.value).toBeCloseTo(fromM, 6);
    expect(uniforms.uSliceTo.value).toBeCloseTo(toM, 6);
    expect(state.voxelRadarMode).toBe(VOXEL_MODES.SLICER);
    expect(state.voxelRadarSliceFrom).toBeCloseTo(fromM, 6);
    expect(state.voxelRadarSliceTo).toBeCloseTo(toM, 6);
    expect(band.getAttribute("aria-pressed")).toBe("true");
    expect(elements["radar-field-slice-status"].textContent).toBe(
      `dilim: ${fromM.toFixed(1)}–${toM.toFixed(1)} m`,
    );

    // Odak sınıfı düğmeyle kalkar ve geri gelir; masaüstü sınıfı yok.
    elements["radar-field-focus"].click();
    expect(panel.classList.contains("radar-focus")).toBe(false);
    expect(body.classList.contains("radar-field-focus")).toBe(false);
    expect(elements["radar-field-focus"].getAttribute("aria-pressed")).toBe("false");
    elements["radar-field-focus"].click();
    expect(panel.classList.contains("radar-focus")).toBe(true);
    expect(body.classList.contains("radar-field-focus")).toBe(true);
    expect(elements["radar-field-focus"].getAttribute("aria-pressed")).toBe("true");

    // "Tüm derinlik" aralığı ve slicer modunu birlikte sıfırlar.
    elements["radar-depth-all"].click();
    expect(uniforms.uMode.value).toBe(0);
    expect(uniforms.uSliceFrom.value).toBe(0);
    expect(uniforms.uSliceTo.value).toBe(0);
    expect(state.voxelRadarMode).toBe(VOXEL_MODES.POINTCLOUD);
    expect(elements["radar-field-slice-status"].textContent).toBe("dilim: tüm derinlik");
  });

  it("saha dilimi ayak izi ve derinlik çubuklarını da seçilen aralığa süzer", () => {
    const body = globalThis.document.body;
    body.dataset.saha = "1";
    state.voxelRadarSource = "live";
    state.voxelRadarFrame = { widthM: 6, lengthM: 4 };
    state.voxelRadarDepthCells = [
      { x: 0.4, y: 0.4, depth: 0.7, magnetic: 10 },
      { x: 0.8, y: 0.7, depth: 1.0, magnetic: 20 },
      { x: 1.2, y: 1.0, depth: 3.0, magnetic: 30 },
      { x: 1.6, y: 1.3, depth: 3.4, magnetic: 40 },
    ];
    state.voxelRadarAnomalies = [
      { type: "metal", x: 0, y: -1, z: 0, widthM: 1, lengthM: 1, depth: 1, depthKnown: true },
      { type: "metal", x: 1, y: -3, z: 0, widthM: 1, lengthM: 1, depth: 3, depthKnown: true },
    ];
    state.voxelRadarMode = VOXEL_MODES.POINTCLOUD;
    state.voxelRadarZSlice = 0;
    state.voxelRadarSliceFrom = 0;
    state.voxelRadarSliceTo = 0;

    bindVoxelRadarControls({ get });
    elements["radar-layer-toggle"].click();

    const outlinePositions = () => {
      const mesh = state.scene.getObjectByName(VOXEL_ANOMALY_OUTLINE_NAME);
      return mesh?.geometry?.attributes?.position?.count ?? 0;
    };
    // İki tespit × 10 köşe = 20.
    expect(outlinePositions()).toBe(20);

    const bands = elements["radar-depth-scale-bands"].querySelectorAll(".radar-depth-band");
    const first = bands[0];
    expect(Number(first.dataset.from)).toBeCloseTo(0.7, 6);
    expect(Number(first.dataset.to)).toBeLessThan(3);
    first.click();

    // Seçilen dilimde yalnız 1 m'lik tespit kalır: ayak izi + çubuk 10 köşe.
    expect(outlinePositions()).toBe(10);
    expect(state.scene.getObjectByName(VOXEL_ANOMALY_NAME).geometry.attributes.position.count).toBe(1);

    // "Tüm derinlik": aralık kalkar, iki ayak izi geri gelir.
    elements["radar-depth-all"].click();
    expect(outlinePositions()).toBe(20);

    state.voxelRadarAnomalies = [];
    state.voxelRadarDepthCells = [];
    state.voxelRadarFrame = null;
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

  it("manyetik anomali hücresi 48 tur korunur; tek karelik yokluk düşürmez, kalıcı kayıpta 49. turda düşer", () => {
    state.voxelRadarSource = "live";
    const analysis = (cells) => ({
      depth: { depthGrid: cells },
      detections: [],
      frame: { widthM: 4, lengthM: 4 },
    });
    const anomaly = { gx: 1, gy: 0, depth: 4.2, magnetic: 180 };
    // Ölçülen anomali + kapsama sınırını taşıyan iki komşu hücre.
    syncVoxelRadarDepth(analysis([{ gx: 0, gy: 0, depth: 1 }, anomaly, { gx: 2, gy: 0, depth: 2 }]), { reset: true });
    expect(state.voxelRadarDepthCells.some((cell) => cell.gx === 1 && cell.gy === 0 && cell.depth === 4.2)).toBe(true);

    // 48 tur: anomali hücresi ÖLÇÜLMEDİ ama kapsama içinde; derinlik korunur.
    for (let i = 0; i < 48; i += 1) {
      syncVoxelRadarDepth(analysis([{ gx: 0, gy: 0, depth: 1 }, { gx: 2, gy: 0, depth: 2 }]));
    }
    const held = state.voxelRadarDepthCells.find((cell) => cell.gx === 1 && cell.gy === 0);
    expect(held).toBeTruthy();
    expect(held.depth).toBe(4.2);
    expect(held.radarLedger.stale).toBe(true);
    expect(held.radarLedger.misses).toBe(48);
    expect(state.voxelRadarStaleCount).toBe(1);

    // 49. eksik tur: gerçek/kalıcı kayıp sayılır ve hücre düşer.
    syncVoxelRadarDepth(analysis([{ gx: 0, gy: 0, depth: 1 }, { gx: 2, gy: 0, depth: 2 }]));
    expect(state.voxelRadarDepthCells.some((cell) => cell.gx === 1 && cell.gy === 0)).toBe(false);

    // Yeniden ölçülürse TAZE hücre olarak döner (eski derinlik taşınmaz).
    syncVoxelRadarDepth(analysis([{ gx: 0, gy: 0, depth: 1 }, { gx: 1, gy: 0, depth: 6.5 }, { gx: 2, gy: 0, depth: 2 }]));
    const fresh = state.voxelRadarDepthCells.find((cell) => cell.gx === 1 && cell.gy === 0);
    expect(fresh.depth).toBe(6.5);
    expect(fresh.radarLedger.stale).toBe(false);
    syncVoxelRadarDepth(null);
  });
});
describe("syncVoxelRadarDepth — temas kalıcılığı", () => {
  beforeEach(() => {
    state.scene = new THREE.Scene();
    state.camera = new THREE.PerspectiveCamera();
    state.controls = { target: new THREE.Vector3(), update: () => false };
    state.voxelRadarVisible = false;
  });

  afterEach(() => {
    removeVoxelRadar();
    state.scene = null;
  });

  const FRAME = { widthM: 10, lengthM: 10 };
  const GRID = 40;
  const detAt = () => ({
    type: "metal",
    sign: 1,
    x: 0,
    z: 0,
    y: -2.7,
    widthM: 2,
    lengthM: 1,
    depth: 2.7,
    depthKnown: true,
    magnetic: 900,
  });
  // Temasın kutusunu kapsayan hücreler: eksik turda `misses` artar (taranmamış
  // alan eksik sayılmaz — bu yüzden kapsama açıkça verilir).
  const cellsAt = (mx, mz, count = 9) => {
    const out = [];
    for (let i = 0; i < count; i += 1) {
      out.push({
        x: 0.5 + (mx + ((i % 3) - 1) * 0.25) / FRAME.widthM,
        y: 0.5 + (mz + (Math.floor(i / 3) - 1) * 0.25) / FRAME.lengthM,
      });
    }
    return out;
  };

  it("ölçüm kesilince son derinlikle görünür kalır, solar, pencere içinde aynı işareti tazeler", () => {
    state.voxelRadarSource = "live";
    state.voxelRadarDepthCells = [];
    state.voxelRadarAnomalies = [];
    addVoxelRadar({ source: "live", depthCells: [], anomalies: [], frame: FRAME });
    const tracker = createDetectionTracker();
    const step = (detections, cells = cellsAt(0, 0)) => {
      const out = updateDetectionTracker(tracker, detections, { frame: FRAME, gridRes: GRID, cells });
      syncVoxelRadarDepth({ depth: { depthGrid: [] }, detections: out.detections, frame: FRAME });
      const mesh = state.scene.getObjectByName(VOXEL_ANOMALY_NAME);
      return { out, mesh };
    };

    // 1-2. turlar: temas ölçüldü, iz onaylandı; radar işareti son derinlikte.
    step([detAt()]);
    const confirmed = step([detAt()]);
    const id = confirmed.out.detections[0].tracking.id;
    let anomaly = state.voxelRadarAnomalies[0];
    expect(anomaly.depth).toBe(2.7);
    expect(anomaly.depthKnown).toBe(true);
    expect(anomaly.tracking.id).toBe(id);
    expect(confirmed.mesh.geometry.attributes.position.count).toBe(1);
    expect(confirmed.mesh.geometry.attributes.position.array[1]).toBeCloseTo(-2.7, 6);

    // 3. tur: temas bulundu ama derinlik hücresi gelmedi (nötr 5 m). İz son
    // ÖLÇÜLEN derinliği korur; radar işareti anında kaybolmaz, çoğalmaz.
    const noDepth = { ...detAt(), depth: 5, y: -5, depthKnown: false };
    const heldDepth = step([noDepth]);
    anomaly = state.voxelRadarAnomalies[0];
    expect(state.voxelRadarAnomalies).toHaveLength(1);
    expect(anomaly.tracking.id).toBe(id);
    expect(anomaly.depth).toBe(2.7);
    expect(anomaly.depthKnown).toBe(true);
    expect(heldDepth.mesh.geometry.attributes.position.count).toBe(1);
    expect(heldDepth.mesh.geometry.attributes.position.array[1]).toBeCloseTo(-2.7, 6);

    // 4. tur: temas hiç ölçülmedi. Son konum/derinlik korunur, işaret SOLAR.
    const missing = step([]);
    anomaly = state.voxelRadarAnomalies[0];
    expect(missing.out.detections[0].tracking.misses).toBe(1);
    expect(state.voxelRadarAnomalies).toHaveLength(1);
    expect(anomaly.tracking.id).toBe(id);
    expect(anomaly.depth).toBe(2.7);
    expect(missing.mesh.geometry.attributes.position.count).toBe(1);
    const faded = missing.mesh.geometry.attributes.aFade.array[0];
    expect(faded).toBeGreaterThan(0);
    expect(faded).toBeLessThan(1);

    // 5. tur: pencere içinde yeniden algılama AYNI işareti tazeler (yeni hayalet yok).
    const refreshedDet = { ...detAt(), depth: 2.9, y: -2.9 };
    const refreshed = step([refreshedDet]);
    anomaly = state.voxelRadarAnomalies[0];
    expect(state.voxelRadarAnomalies).toHaveLength(1);
    expect(anomaly.tracking.id).toBe(id);
    expect(anomaly.tracking.misses).toBe(0);
    // İz konumu/derinliği yumuşatır (TRACK_SMOOTHING): 2,7 → 2,9 ölçümü 2,79 olur.
    expect(anomaly.depth).toBeCloseTo(2.79, 6);
    expect(refreshed.mesh.geometry.attributes.aFade.array[0]).toBe(1);
    expect(refreshed.mesh.geometry.attributes.position.count).toBe(1);

    // 6. Tutma penceresi: 5 eksik turda görünür ve kademeli solar; 6. eksik
    // turda tek işaret kalkar (yeni bir hayalet bırakmaz).
    let fades = [];
    for (let miss = 1; miss < TRACK_RETRACT_PASSES; miss += 1) {
      const out = step([]);
      expect(state.voxelRadarAnomalies).toHaveLength(1);
      expect(state.voxelRadarAnomalies[0].tracking.id).toBe(id);
      expect(state.voxelRadarAnomalies[0].depth).toBeCloseTo(2.79, 6);
      fades.push(out.mesh.geometry.attributes.aFade.array[0]);
    }
    expect(fades[0]).toBeLessThan(1);
    fades.slice(1).forEach((value, i) => expect(value).toBeLessThan(fades[i]));
    expect(fades.at(-1)).toBeGreaterThan(0);

    const gone = step([]);
    expect(gone.out.dropped).toBe(1);
    expect(state.voxelRadarAnomalies).toHaveLength(0);
    expect(state.scene.getObjectByName(VOXEL_ANOMALY_NAME)).toBeFalsy();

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

  it("adım ızgarasında derinlik aralığı \"birim\" yazar (metre iddiası yok)", () => {
    expect(radarDepthRange([{ depth: 2 }, { depth: 6.5 }], "frame").text).toBe("derinlik 2.0–6.5 birim");
    expect(radarDepthRange([{ depth: 2 }], "m").text).toBe("derinlik 2.0–2.0 m");
  });
});

describe("3B RADAR — veri sonradan gelirse ilk kadraj", () => {
  beforeEach(() => {
    state.scene = new THREE.Scene();
    state.camera = new THREE.PerspectiveCamera(45, 513 / 363, 0.1, 5000);
    state.controls = { target: new THREE.Vector3(), update: () => false };
    state.voxelRadarSource = "live";
    state.voxelRadarVisible = false;
  });

  afterEach(() => {
    removeVoxelRadar();
    state.scene = null;
  });

  const analysis = (cells, frame) => ({ depth: { depthGrid: cells }, detections: [], frame });

  it("veri yokken kilitlenen kamera ilk ölçümde içeriğe oturur; sonraki turda EZİLMEZ", () => {
    // Sekme veri YOKKEN açıldı: `lockRadarCamera` sabit pozu kurar.
    addVoxelRadar({ source: "live" });
    const locked = new THREE.Vector3(22, 16, 24);
    const lockedTarget = new THREE.Vector3(0, -6.5, 0);
    state.camera.position.copy(locked);
    state.controls.target.copy(lockedTarget);

    syncVoxelRadarDepth(
      analysis([
        { gx: 0, gy: 0, x: 0.02, y: 0.02, depth: 2 },
        { gx: 39, gy: 39, x: 0.98, y: 0.98, depth: 3 },
      ], { widthM: 30, lengthM: 30 }),
      { reset: true },
    );
    // İlk ölçüm kadrajı kurdu: sabit pozdan uzaklaştı, hedef içeriğe indi.
    expect(state.camera.position.distanceTo(locked)).toBeGreaterThan(1);
    expect(state.controls.target.y).toBeLessThan(0);

    const afterFirst = state.camera.position.clone();
    const targetAfterFirst = state.controls.target.clone();
    syncVoxelRadarDepth(
      analysis([
        { gx: 1, gy: 1, x: 0.05, y: 0.05, depth: 2.2 },
        { gx: 38, gy: 38, x: 0.95, y: 0.95, depth: 3.1 },
      ], { widthM: 30, lengthM: 30 }),
    );
    // Sonraki tazeleme operatörün/kadrajın kamerasını DEĞİŞTİRMEZ.
    expect(state.camera.position.distanceTo(afterFirst)).toBeLessThan(1e-9);
    expect(state.controls.target.distanceTo(targetAfterFirst)).toBeLessThan(1e-9);
  });

  it("tarama büyürse otomatik kadraj tazelenir; operatörün kamerası ezilmez", () => {
    addVoxelRadar({ source: "live" });
    state.camera.position.set(22, 16, 24);
    state.controls.target.set(0, -6.5, 0);
    const cells = (n) => [
      { gx: 0, gy: 0, x: 0.02, y: 0.02, depth: 2 },
      { gx: n - 1, gy: n - 1, x: 0.98, y: 0.98, depth: 3 },
    ];
    syncVoxelRadarDepth(analysis(cells(10), { widthM: 10, lengthM: 10 }), { reset: true });
    const firstPose = state.camera.position.clone();
    // Çerçeve büyüdü, kamera hâlâ otomatik pozda → kadraj tazelenir.
    syncVoxelRadarDepth(analysis(cells(30), { widthM: 30, lengthM: 30 }));
    expect(state.camera.position.distanceTo(firstPose)).toBeGreaterThan(0.5);

    // Operatör kamerayı elle oynattı: sonraki büyüme onun görünümünü EZMEZ.
    state.camera.position.set(3, 7, 11);
    state.controls.target.set(1, -2, 1);
    syncVoxelRadarDepth(analysis(cells(40), { widthM: 40, lengthM: 40 }));
    expect(state.camera.position.distanceTo(new THREE.Vector3(3, 7, 11))).toBeLessThan(1e-9);
    expect(state.controls.target.distanceTo(new THREE.Vector3(1, -2, 1))).toBeLessThan(1e-9);
  });
});


describe("renderRadarObjectTree — birleşik obje ağacı", () => {
  const makeNode = (tag) => {
    const classes = new Set();
    const attrs = new Map();
    const handlers = new Map();
    const node = {
      tagName: tag,
      children: [],
      textContent: "",
      hidden: false,
      attrs,
      classList: {
        add: (...names) => names.forEach((name) => classes.add(name)),
        remove: (...names) => names.forEach((name) => classes.delete(name)),
        contains: (name) => classes.has(name),
      },
      setAttribute: (key, value) => attrs.set(key, String(value)),
      getAttribute: (key) => attrs.get(key) ?? null,
      addEventListener: (type, fn) => {
        handlers.set(type, [...(handlers.get(type) || []), fn]);
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      insertBefore(child) {
        this.children.unshift(child);
        return child;
      },
      get firstChild() {
        return this.children[0] ?? null;
      },
      click() {
        for (const fn of handlers.get("click") || []) fn({ target: this, stopPropagation() {} });
      },
    };
    return node;
  };

  const host = {
    children: [],
    hidden: true,
    _html: "",
    get innerHTML() { return this._html; },
    set innerHTML(value) {
      this._html = String(value);
      this.children.length = 0;
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
  };

  it("gövdesiz düz listede satırlar 1, 2… diye numaralanır (0 değil)", () => {
    const previous = globalThis.document;
    globalThis.document = { ...previous, createElement: makeNode };
    try {
      state.voxelRadarAnomalies = [
        { type: "void", x: 0, z: 0, widthM: 0.5, lengthM: 0.5, area: 0.25, depthKnown: true, depth: 1 },
        { type: "metal", x: 1, z: 0, widthM: 0.5, lengthM: 0.5, area: 0.25, depthKnown: true, depth: 1 },
      ];
      state.voxelRadarBodies = [];
      renderRadarObjectTree((id) => (id === "radar-object-tree" ? host : null));
      expect(host.children.length).toBe(2);
      expect(host.children[0].textContent).toMatch(/^1\b/);
      expect(host.children[1].textContent).toMatch(/^2\b/);
    } finally {
      state.voxelRadarAnomalies = [];
      state.voxelRadarBodies = [];
      globalThis.document = previous;
    }
  });

  it("varsayılan kapalı; gövde düğmesi üyeleri açar", async () => {
    const previous = globalThis.document;
    globalThis.document = { ...previous, createElement: makeNode };
    try {
      state.voxelRadarAnomalies = [
        { type: "void", x: 0, z: 0, widthM: 0.5, lengthM: 0.5, area: 0.25, depthKnown: true, depth: 1 },
        { type: "void", x: 0.5, z: 0, widthM: 0.5, lengthM: 0.5, area: 0.25, depthKnown: true, depth: 1 },
      ];
      state.voxelRadarBodies = [{
        type: "void", x: 0, z: 0, widthM: 1.5, lengthM: 0.5, area: 0.75,
        members: [0, 1], memberCount: 2,
      }];
      const get = (id) => (id === "radar-object-tree" ? host : null);
      renderRadarObjectTree(get);
      expect(host.hidden).toBe(false);
      expect(host.children.length).toBe(1);
      const toggle = host.children[0].children.find((child) => child.classList.contains("obj-tree-toggle"));
      expect(toggle).toBeTruthy();
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      toggle.click();
      expect(host.children.length).toBe(3);
      expect(host.children[1].textContent).toContain("1.1");
    } finally {
      state.voxelRadarAnomalies = [];
      state.voxelRadarBodies = [];
      globalThis.document = previous;
    }
  });
});
