import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { init3DViewEnhancements, refreshSelectedGuides } from "./viewEnhancements.js";
import { state } from "../app/state.js";
import { createLegacyTargetSession } from "./legacyTargetSession.js";

vi.stubGlobal("requestAnimationFrame", () => 0);

function resetState() {
  state.scene = null;
  state.selectedStructureId = null;
  state.structureTargets = {};
  state.legacyTargetSession = createLegacyTargetSession({ source: "test-reset" });
}

const NOTICE_TEXT = "Görünür nesne yok";

// Yalnızca kamera uyarısının kullandığı DOM parçaları: getElementById, createElement,
// addEventListener ve parent/appendChild. Düğmeler dispatch() ile tıklanır.
function makeFakeDom() {
  const elements = new Map();
  const makeElement = (id = "") => {
    const listeners = {};
    const el = {
      id,
      textContent: "",
      parentElement: null,
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatch(type) { (listeners[type] || []).forEach((fn) => fn({ target: el })); },
      setAttribute() {},
      appendChild(child) {
        child.parentElement = el;
        if (child.id) elements.set(child.id, child);
        return child;
      },
    };
    return el;
  };
  const host = makeElement("view-camera-host");
  for (const id of ["view-camera-top", "view-camera-front", "view-camera-side", "view-camera-3d", "view-camera-fit", "view-camera-focus"]) {
    const el = makeElement(id);
    el.parentElement = host;
    elements.set(id, el);
  }
  return {
    fit: elements.get("view-camera-fit"),
    top: elements.get("view-camera-top"),
    notice: () => elements.get("view-camera-notice") || null,
    document: {
      getElementById: (id) => elements.get(id) || null,
      createElement: () => makeElement(""),
      body: host,
    },
  };
}

describe("viewEnhancements kamera uyarısı", () => {
  let dom;
  beforeAll(() => {
    // init3DViewEnhancements modül başına bir kez bağlanır; dosyada tek bağlama yeterli.
    dom = makeFakeDom();
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", { addEventListener() {}, dispatchEvent() {} });
    init3DViewEnhancements();
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    vi.useFakeTimers();
    const note = dom.notice();
    if (note) note.textContent = "";
    state.scene = new THREE.Group();
    state.groundPlane = null;
    state.structureGroup = null;
    state.legacyDikGroup = null;
    state.csvOverlay = null;
    state.groundMagneticOverlay = null;
    state.camera = new THREE.PerspectiveCamera();
    state.controls = { target: new THREE.Vector3(), update() {} };
  });
  afterEach(() => {
    vi.useRealTimers();
    state.scene = null;
    state.camera = null;
    state.controls = null;
    state.groundPlane = null;
  });

  it("görünür nesne yokken çerçeve komutu uyarıyı gösterir", () => {
    dom.fit.dispatch("click");
    const note = dom.notice();
    expect(note).toBeTruthy();
    expect(note.textContent).toBe(NOTICE_TEXT);
  });

  it("uyarı 2,5 saniye sonra temizlenir", () => {
    dom.fit.dispatch("click");
    expect(dom.notice().textContent).toBe(NOTICE_TEXT);
    vi.advanceTimersByTime(2499);
    expect(dom.notice().textContent).toBe(NOTICE_TEXT);
    vi.advanceTimersByTime(1);
    expect(dom.notice().textContent).toBe("");
  });

  it("görünür nesne varken çerçeve komutu uyarı göstermez", () => {
    state.groundPlane = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    state.scene.add(state.groundPlane);
    dom.fit.dispatch("click");
    expect(dom.notice()?.textContent ?? "").toBe("");
  });

  it("analysisRoot kökü çerçeveye girer — KAYIT ANALİZİ presetleri çalışır", () => {
    // KAYIT ANALİZİ kendi kökünü `analysisRoot` ile işaretler; bu işaret
    // olmadan Üst/Ön/Yan/3D "Görünür nesne yok" diyordu.
    const root = new THREE.Group();
    root.userData.analysisRoot = "recording";
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 4));
    mesh.position.set(10, -3, 2);
    root.add(mesh);
    state.scene.add(root);
    const before = state.camera.position.clone();
    dom.top.dispatch("click");
    expect(state.camera.position.y).toBeGreaterThan(before.y + 1);
    expect(state.camera.position.x).toBeCloseTo(10, 5);
    expect(state.controls.target.x).toBeCloseTo(10, 5);
    expect(dom.notice()?.textContent ?? "").toBe("");
  });
});

describe("viewEnhancements seçili tespit kılavuzları", () => {
  afterEach(resetState);

  it("seçili Legacy tespitinde ikinci (T- ile başlayan) etiket eklenmez", () => {
    state.scene = new THREE.Group();
    state.selectedStructureId = "legacy-dik-shape-3";
    state.structureTargets = {
      "legacy-dik-shape-3": { position: new THREE.Vector3(1, -1.5, 2), radius: 1, title: "Bulgu #3" },
    };
    refreshSelectedGuides();

    const group = state.scene.getObjectByName("selectedDetectionGuides");
    expect(group).toBeTruthy();
    const extraLabels = [];
    group.traverse((object) => {
      if (object.userData?.selectedDetectionInfoBadge) extraLabels.push(object.name || "badge");
    });
    expect(extraLabels).toEqual([]);
    // Kılavuz korunur: 3 çizgi (yüzey bağı + iki eksen) + 1 halka.
    expect(group.children).toHaveLength(4);
  });

  it("seçim kalkınca kılavuz grubu sahneden silinir", () => {
    state.scene = new THREE.Group();
    state.selectedStructureId = "legacy-dik-shape-4";
    state.structureTargets = {
      "legacy-dik-shape-4": { position: new THREE.Vector3(0.5, -1, 1.5), radius: 1 },
    };
    refreshSelectedGuides();
    expect(state.scene.getObjectByName("selectedDetectionGuides")).toBeTruthy();

    state.selectedStructureId = null;
    state.legacyTargetSession = createLegacyTargetSession({ source: "test-reset" });
    refreshSelectedGuides();
    expect(state.scene.getObjectByName("selectedDetectionGuides")).toBeFalsy();
  });
});
