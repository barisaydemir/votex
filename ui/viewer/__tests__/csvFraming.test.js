/**
 * csvFraming.test.js — CSV 3B içeriği kameranın görüş hacminde mi?
 *
 * CSV yüklendiğinde VARSAYILAN kamera pozunda (26,18,30) 30 m'lik havuzun
 * köşeleri NDC |x|,|y| > 1'de kalıyordu; HİBRİT kendi kadrajını kurarken CSV
 * kurmuyordu. `frameCsvIfNeeded` kapsamayı `Vector3.project` ile ÖLÇER ve
 * yalnız kapsamıyorsa HİBRİT'in kadraj kuralını (`frameHybridContent`) uygular.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { frameCsvIfNeeded } from "../csvOverlay.js";
import { state } from "../../app/state.js";

const W = 513;
const H = 363;
const SIZE = 30;

function corners(size) {
  const out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    out.push(new THREE.Vector3((sx * size) / 2, (sy * size) / 2, (sz * size) / 2));
  }
  return out;
}

function ndcOf(camera, points) {
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return points.map((p) => p.clone().project(camera));
}

function inside(ndc) {
  return ndc.filter(
    (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)
      && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= 0 && v.z <= 1,
  ).length;
}

let prev;
let scene;
let camera;
let controls;
let overlay;

beforeEach(() => {
  globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || (() => 0);
  globalThis.cancelAnimationFrame = globalThis.cancelAnimationFrame || (() => {});
  prev = { scene: state.scene, camera: state.camera, controls: state.controls, csvOverlay: state.csvOverlay };
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 500);
  camera.position.set(26, 18, 30); // ui/viewer/scene.js varsayılanı
  controls = {
    target: new THREE.Vector3(),
    update() {
      camera.lookAt(this.target);
      camera.updateMatrixWorld(true);
    },
  };
  overlay = new THREE.Group();
  overlay.userData.votexLayer = "csv";
  overlay.add(new THREE.Mesh(new THREE.BoxGeometry(SIZE, SIZE, SIZE), new THREE.MeshBasicMaterial()));
  scene.add(overlay);
  scene.updateMatrixWorld(true);
  state.scene = scene;
  state.camera = camera;
  state.controls = controls;
  state.csvOverlay = overlay;
  controls.update();
});

afterEach(() => {
  state.scene = prev.scene;
  state.camera = prev.camera;
  state.controls = prev.controls;
  state.csvOverlay = prev.csvOverlay;
});

describe("CSV kadraj kapsaması", () => {
  it("varsayılan kamera havuzu KAPSAMIYOR — ölçüm bunu gösterir", () => {
    const ndc = ndcOf(camera, corners(SIZE));
    const inView = inside(ndc);
    expect(inView).toBeLessThan(8);
    // Ölçülen taşma: en az bir köşe NDC 1'in dışında.
    expect(Math.max(...ndc.map((v) => Math.max(Math.abs(v.x), Math.abs(v.y))))).toBeGreaterThan(1);
  });

  it("kapsamıyorsa kadrajı kurar: 8/8 köşe görüş hacminde", () => {
    expect(frameCsvIfNeeded(overlay)).toBe(true);
    const ndc = ndcOf(camera, corners(SIZE));
    expect(inside(ndc)).toBe(8);
    expect(Math.max(...ndc.map((v) => Math.max(Math.abs(v.x), Math.abs(v.y))))).toBeLessThanOrEqual(1);
  });

  it("kapsıyorsa operatörün görünümünü EZMEZ", () => {
    expect(frameCsvIfNeeded(overlay)).toBe(true);
    const pose = camera.position.clone();
    expect(frameCsvIfNeeded(overlay)).toBe(false);
    expect(camera.position.distanceTo(pose)).toBe(0);
  });

  it("gizli CSV katmanı için kadraj kurmaz (görünmeyen içerik kamerayı oynatmaz)", () => {
    const pose = camera.position.clone();
    overlay.visible = false;
    expect(frameCsvIfNeeded(overlay)).toBe(false);
    expect(camera.position.distanceTo(pose)).toBe(0);
  });
});
