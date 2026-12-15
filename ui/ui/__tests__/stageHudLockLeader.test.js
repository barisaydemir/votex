/**
 * stageHudLockLeader.test.js — kilit lider çizgisinin GÖRÜNÜRLÜĞÜ (gerçek HUD kodu).
 *
 * Ölçülen iddia: `<svg>` bir SVGElement'tir ve `hidden` IDL özelliği YOKTUR.
 * Görünürlük `hidden` ÖZNİTELİĞİ üzerinden yönetilmezse CSS `[hidden]` çizgiyi
 * hep gizler (gerçek tarayıcıda ölçülen hata: çizgi 0×0, `display:none`).
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { state } from "../../app/state.js";
import { setStageTargetLock, updateLockLeader } from "../stageHud.js";

function makeEl(id) {
  const attrs = new Map();
  if (id === "stage-lock-leader") attrs.set("hidden", "");
  const el = {
    id,
    dataset: {},
    style: {},
    textContent: "",
    hidden: false,
    clientWidth: 1000,
    clientHeight: 600,
    setAttribute(name, value) { attrs.set(name, String(value)); },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    hasAttribute(name) { return attrs.has(name); },
    removeAttribute(name) { attrs.delete(name); },
    getBoundingClientRect() {
      if (id === "stage-target-lock") return { left: 700, top: 54, width: 200, height: 30 };
      return { left: 0, top: 0, width: 1000, height: 600 };
    },
    appendChild(child) { return child; },
  };
  return el;
}

const IDS = [
  "viewer", "stage-hud", "stage-target-lock", "stage-target-lock-text",
  "stage-target-lock-arrow", "stage-lock-leader", "stage-lock-leader-line",
  "stage-lock-leader-dot",
];

let els = {};
let saved = null;

beforeEach(() => {
  saved = { document: globalThis.document, scene: state.scene, camera: state.camera };
  els = {};
  for (const id of IDS) els[id] = makeEl(id);
  globalThis.document = { getElementById: (id) => els[id] || null };

  const camera = new THREE.PerspectiveCamera(60, 1000 / 600, 0.1, 100);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const mesh = {
    isMesh: true,
    visible: true,
    userData: { highlighted: true, structure: { label: "HEDEF" } },
    getWorldPosition: (v) => v.set(0, 0, 0),
  };
  state.scene = { traverse: (cb) => cb(mesh) };
  state.camera = camera;
});

afterEach(() => {
  globalThis.document = saved.document;
  state.scene = saved.scene;
  state.camera = saved.camera;
});

describe("kilit lider çizgisi görünürlüğü", () => {
  it("kilitli hedefte hidden ÖZNİTELİĞİNİ kaldırır (IDL yetmez)", () => {
    const svg = els["stage-lock-leader"];
    expect(svg.hasAttribute("hidden")).toBe(true);

    setStageTargetLock({ visible: true, deg: 45, locked: true, text: "12,7 m" });
    updateLockLeader(true);

    expect(svg.hasAttribute("hidden")).toBe(false);
    const line = els["stage-lock-leader-line"];
    expect(Number(line.getAttribute("x1"))).toBeGreaterThan(0);
    expect(Number(line.getAttribute("x2"))).toBeGreaterThan(0);
    expect(svg.getAttribute("viewBox")).toBe("0 0 1000 600");
  });

  it("kilit kalkınca çizgiyi hidden özniteliğiyle saklar", () => {
    const svg = els["stage-lock-leader"];
    setStageTargetLock({ visible: true, deg: 45, locked: true, text: "12,7 m" });
    updateLockLeader(true);
    expect(svg.hasAttribute("hidden")).toBe(false);

    setStageTargetLock(null);
    updateLockLeader(true);
    expect(svg.hasAttribute("hidden")).toBe(true);
  });
});

