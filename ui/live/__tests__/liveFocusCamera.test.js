import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { FLY_CAMERA_POSE, flyCameraDistance, flyCameraPose } from "../../viewer/labels.js";
import { FOCUS_LEVEL_HEIGHT_SCALE } from "../../hybrid/sceneScale.js";
import {
  FOCUS_MAX_HEIGHT_SCALE,
  focusCameraForDepths,
  frameFitDistanceM,
} from "../liveFocusCamera.js";

/** Kamera uzaklığı (yarıçap 4 m tabanı): çoklu seçimde de aynı `flyCameraTo` kuralı. */
const DIST = flyCameraDistance(0); // 4 × 2.4 = 9.6 m
const SIDEWAYS = Math.hypot(FLY_CAMERA_POSE.x, FLY_CAMERA_POSE.z);

/** Verilen derinlik aralığını dikeyde sığdırmak için gereken yükseklik çarpanı. */
function requiredHeightFor(spanM, { radiusM = 0, fovDeg = 50 } = {}) {
  const distance = flyCameraDistance(radiusM);
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  const needed = spanM / 2 / (distance * tanHalf);
  return Math.sqrt(Math.max(0, needed * needed - SIDEWAYS * SIDEWAYS));
}

describe("CANLI 3D çoklu seçim derinlik kuralı", () => {
  it("derinlik yoksa iddia etmez: taban yükseklik, orta derinlik null", () => {
    for (const depths of [[], [null, undefined, "", Number.NaN], ["x", -3]]) {
      const out = focusCameraForDepths(depths, { radiusM: 3 });
      expect(out).toEqual({
        min: null,
        max: null,
        mid: null,
        spanM: 0,
        heightScale: FOCUS_LEVEL_HEIGHT_SCALE,
        fits: true,
      });
    }
  });

  it("hedef derinlik ARALIĞIN ORTASIDIR (ortalama değil): 2, 2, 10 → 6", () => {
    const out = focusCameraForDepths([2, 2, 10], { radiusM: 2 });
    expect(out.min).toBe(2);
    expect(out.max).toBe(10);
    expect(out.mid).toBe(6);
    expect(out.spanM).toBe(8);
  });

  it("aralık dikeyde sığıyorsa kamera yükselmez (tek objede davranış aynı)", () => {
    // Tek derinlik: aralık 0 → taban yükseklik.
    expect(focusCameraForDepths([2.4], { radiusM: 1 }).heightScale).toBe(FOCUS_LEVEL_HEIGHT_SCALE);
    // Sığan aralık (1,3 m) de taban yükseklikte kalır.
    const out = focusCameraForDepths([1.7, 3.0], { radiusM: 4 });
    expect(out.heightScale).toBe(FOCUS_LEVEL_HEIGHT_SCALE);
    expect(out.fits).toBe(true);
  });

  it("aralık sığmıyorsa yükseklik ÖLÇÜLEN span'dan gelir (formül kilitli)", () => {
    // Gerçek kayıt aralığı: 0,9–20,0 m (span 19,1 m).
    const out = focusCameraForDepths([0.9, 20], { radiusM: 0 });
    const expected = requiredHeightFor(19.1, { radiusM: 0 });
    expect(expected).toBeGreaterThan(FOCUS_LEVEL_HEIGHT_SCALE);
    expect(expected).toBeLessThanOrEqual(FOCUS_MAX_HEIGHT_SCALE);
    expect(out.heightScale).toBeCloseTo(expected, 6);
    expect(out.fits).toBe(true);
    // Kamera en azından aralığın yarısı kadar yükselir: 19 m'lik seçim 0,12'de kalmaz.
    expect(out.heightScale).toBeGreaterThan(0.5);
  });

  it("kamera uzaklığı/yakın görüş açısı büyürse aynı aralık daha çok yükseltir", () => {
    const near = focusCameraForDepths([0, 12], { radiusM: 1, fovDeg: 35 });
    const wide = focusCameraForDepths([0, 12], { radiusM: 12, fovDeg: 60 });
    expect(near.heightScale).toBeGreaterThan(wide.heightScale);
    expect(wide.heightScale).toBe(FOCUS_LEVEL_HEIGHT_SCALE);
  });

  it("sınırda kalan aralıkta 'sığdı' DENMEZ (uydurma yok)", () => {
    const out = focusCameraForDepths([0, 60], { radiusM: 0, fovDeg: 50 });
    expect(out.heightScale).toBe(FOCUS_MAX_HEIGHT_SCALE);
    expect(out.fits).toBe(false);
    expect(out.mid).toBe(30);
  });

  it("okunamayan fov varsayılana düşer (NaN ile formül bozulmaz)", () => {
    const bad = focusCameraForDepths([0, 20], { radiusM: 0, fovDeg: Number.NaN });
    const good = focusCameraForDepths([0, 20], { radiusM: 0, fovDeg: 50 });
    expect(bad).toEqual(good);
  });
});

describe("ODAK KADRAJI — ana ekran hep çerçeveyi sığdırır", () => {
  const FRAME = { widthM: 12, lengthM: 14 };

  it("çerçeve ölçülmemişse sınır YOK (bugünkü odak davranışı)", () => {
    expect(frameFitDistanceM({ frame: null, point: { x: 0, y: 0, z: 0 } })).toBeNull();
    expect(frameFitDistanceM({ frame: { widthM: 0, lengthM: 14 }, point: { x: 0, y: 0, z: 0 } })).toBeNull();
    expect(frameFitDistanceM({ frame: FRAME, point: null })).toBeNull();
  });

  it("büyük çerçeve daha uzak kamera ister (ölçüden türer, sabit değil)", () => {
    const small = frameFitDistanceM({ frame: { widthM: 4, lengthM: 4 }, point: { x: 0, y: 0, z: 0 } });
    const big = frameFitDistanceM({ frame: FRAME, point: { x: 0, y: 0, z: 0 } });
    expect(small).toBeGreaterThan(0);
    expect(big).toBeGreaterThan(small);
  });

  it("sınır UYGULANINCA çerçevenin BÜTÜN köşeleri kadraj içinde kalır", () => {
    const point = { x: 4.5, y: -1.2, z: -5 }; // ölçülen tespit (çerçevenin kenarına yakın)
    const fovDeg = 50;
    const aspect = 1.6;
    const heightScale = 0.12;
    const minDistanceM = frameFitDistanceM({ frame: FRAME, point, heightScale, fovDeg, aspect });
    expect(minDistanceM).toBeGreaterThan(0);
    const pose = flyCameraPose(point, 0.6, { heightScale, minDistanceM });
    expect(pose.distanceM).toBeCloseTo(minDistanceM, 6);
    const camera = new THREE.PerspectiveCamera(fovDeg, aspect, 0.1, 5000);
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    camera.updateMatrixWorld();
    for (const x of [-FRAME.widthM / 2, FRAME.widthM / 2]) {
      for (const z of [-FRAME.lengthM / 2, FRAME.lengthM / 2]) {
        const ndc = new THREE.Vector3(x, 0, z).project(camera);
        expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
      }
    }
  });

  it("sınır yokken flyCameraPose davranışı DEĞİŞMEZ", () => {
    const base = flyCameraPose({ x: 0, y: 0, z: 0 }, 0.6);
    expect(base.distanceM).toBeCloseTo(flyCameraDistance(0.6), 6);
    const floored = flyCameraPose({ x: 0, y: 0, z: 0 }, 0.6, { minDistanceM: 40 });
    expect(floored.distanceM).toBe(40);
  });
});
