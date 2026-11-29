/**
 * liveSelectionFrame.test.js — seçim çerçevesinin EKRAN GEOMETRİSİ.
 *
 * Ölçülen iddialar:
 *  - Gövde sınırı kameradan izdüşürülür; çerçeve gövdeyi ORTALAR.
 *  - Kamera arkasındaki gövde çizilmez (yanlış kutu yok).
 *  - Tamamen ekran dışındaki gövde çizilmez.
 *  - Çok uzaktaki gövdede en küçük kenar korunur; çok yakında büyür.
 *  - Çoklu seçimde çizilemeyen gövde listeden düşer, sıra korunur.
 */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  SELECTION_FRAME_MIN_PX,
  SELECTION_FRAME_PAD_PX,
  bodyScreenRect,
  selectionScreenRects,
} from "../liveSelectionFrame.js";

const W = 800;
const H = 600;

function cameraAt(z = 10) {
  const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 1000);
  camera.position.set(0, 0, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

function boxBody(size = 2) {
  return new THREE.Mesh(new THREE.BoxGeometry(size, size, size));
}

describe("seçim çerçevesi geometrisi", () => {
  it("gövde ekranın ortasında, sınır kutusu gövdeyi kapsar", () => {
    const camera = cameraAt();
    const rect = bodyScreenRect(boxBody(), camera, W, H);
    expect(rect).not.toBeNull();
    // 2 m'lik küp 10 m'de: yarım yükseklik tan(22,5°)·10 ≈ 4,14 m → 2/4,14 ≈ %24.
    expect(rect.width).toBeGreaterThan(120);
    expect(rect.width).toBeLessThan(220);
    expect(rect.left + rect.width / 2).toBeCloseTo(W / 2, 0);
    expect(rect.top + rect.height / 2).toBeCloseTo(H / 2, 0);
    // Pay uygulanır: gövdenin kendi izdüşümünden PAD kadar geniş.
    const bare = new THREE.PerspectiveCamera(45, W / H, 0.1, 1000);
    bare.position.set(0, 0, 10);
    bare.lookAt(0, 0, 0);
    bare.updateMatrixWorld();
    const corner = new THREE.Vector3(1, 1, 1).project(bare);
        // Simetrik kutu: tam genişlik = NDC x · tuval genişliği (2·(px − merkez)).
    const bareWidth = Math.abs(corner.x) * W;
    expect(rect.width).toBeCloseTo(bareWidth + SELECTION_FRAME_PAD_PX * 2, 0);
  });

  it("kamera gövdenin arkasındaysa çerçeve çizilmez", () => {
    const camera = cameraAt(-10);
    camera.lookAt(0, 0, -20);
    camera.updateMatrixWorld();
    expect(bodyScreenRect(boxBody(), camera, W, H)).toBeNull();
  });

  it("ekran dışındaki gövde için çerçeve yok", () => {
    const camera = cameraAt();
    const body = boxBody();
    body.position.set(200, 0, 0);
    expect(bodyScreenRect(body, camera, W, H)).toBeNull();
  });

  it("uzak gövdede en küçük kenar korunur, yakında büyür", () => {
    const camera = cameraAt(400);
    const far = bodyScreenRect(boxBody(0.4), camera, W, H);
    expect(far.width).toBeGreaterThanOrEqual(SELECTION_FRAME_MIN_PX);
    expect(far.height).toBeGreaterThanOrEqual(SELECTION_FRAME_MIN_PX);
    const near = bodyScreenRect(boxBody(4), cameraAt(6), W, H);
    expect(near.width).toBeGreaterThan(far.width);
  });

  it("kamera kutunun içindeyse çerçeve çizilmez", () => {
    const camera = cameraAt(0);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld();
    expect(bodyScreenRect(boxBody(4), camera, W, H)).toBeNull();
  });

  it("çoklu seçimde çizilemeyen gövde düşer, sıra korunur", () => {
    const camera = cameraAt();
    const first = boxBody();
    first.position.set(-2, 0, 0);
    const stray = boxBody();
    stray.position.set(0, 0, 500);
    const last = boxBody();
    last.position.set(2, 0, 0);
    const rects = selectionScreenRects([first, stray, last], camera, W, H);
    expect(rects).toHaveLength(2);
    expect(rects[0].left).toBeLessThan(rects[1].left);
  });

  it("girdi yoksa boş liste (uydurma çerçeve yok)", () => {
    expect(selectionScreenRects([], cameraAt(), W, H)).toEqual([]);
    expect(selectionScreenRects(null, cameraAt(), W, H)).toEqual([]);
    expect(bodyScreenRect(boxBody(), cameraAt(), 0, H)).toBeNull();
    expect(bodyScreenRect(null, cameraAt(), W, H)).toBeNull();
  });
});
