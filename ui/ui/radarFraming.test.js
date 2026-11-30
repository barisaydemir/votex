/**
 * radarFraming.test.js — 3B RADAR kadrajı CİHAZI ve OBJELERİ birlikte alır.
 *
 * Ölçülen hata (0.4.730, gerçek kayıt): eski `radarFitPose` yalnız metrajdan
 * mesafe tahmin ediyordu; 29,8 m'lik sahnede konum işareti NDC |x| 1.098 ile
 * ekranın DIŞINDA kalıyordu. Bu testler üretim kadraj kuralını kilitler:
 * içerik kutusunun tüm köşeleri + konum izi/tespitler görüş hacminde olmalı.
 */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { radarDataPose, radarFitPose } from "./voxelRadarController.js";

const ASPECT = 513 / 363;
const FOV = 45;

function cameraFor(pose, { aspect = ASPECT, fov = FOV } = {}) {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 5000);
  camera.position.set(...pose.position);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

const inView = (camera, p) => {
  const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
  return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= 0 && v.z <= 1;
};

function boxCorners(box) {
  const out = [];
  for (const x of [box.minX, box.maxX]) {
    for (const y of [box.minY, box.maxY]) {
      for (const z of [box.minZ, box.maxZ]) out.push({ x, y, z });
    }
  }
  return out;
}

describe("radarFitPose — içeriğin kutusu görüş hacmine oturur", () => {
  it("verilen kutunun 8 köşesi de kadrajda (yatay tuval)", () => {
    const bounds = { minX: -14.9, maxX: 14.9, minY: -3.71, maxY: 0, minZ: -14.9, maxZ: 14.9 };
    const pose = radarFitPose({ bounds, fovDeg: FOV, aspect: ASPECT });
    const camera = cameraFor(pose);
    expect(boxCorners(bounds).every((corner) => inView(camera, corner))).toBe(true);
  });

  it("dikey (dar) tuvalde de köşeler kadrajda: dar eksen seçilir", () => {
    const bounds = { minX: -14.9, maxX: 14.9, minY: -3.71, maxY: 0, minZ: -14.9, maxZ: 14.9 };
    const portrait = 0.55;
    const pose = radarFitPose({ bounds, fovDeg: FOV, aspect: portrait });
    const camera = cameraFor(pose, { aspect: portrait });
    expect(boxCorners(bounds).every((corner) => inView(camera, corner))).toBe(true);
    // Dar tuval daha uzak kamera ister (aynı kutu, küçük yatay açı).
    expect(pose.distanceM).toBeGreaterThan(
      radarFitPose({ bounds, fovDeg: FOV, aspect: ASPECT }).distanceM,
    );
  });

  it("kutu yoksa metraj/derinlikten kutu kurar (eski çağrı yolu korunur)", () => {
    const pose = radarFitPose({ widthM: 12, lengthM: 8, peakDepthM: 4 });
    expect(pose.bounds).toEqual({ minX: -6, maxX: 6, minY: -4, maxY: 0, minZ: -4, maxZ: 4 });
    expect(pose.position.every(Number.isFinite)).toBe(true);
    expect(pose.distanceM).toBeGreaterThanOrEqual(6);
  });
});

describe("radarDataPose — cihaz izi ve tespitler kadraj kutusuna girer", () => {
  const frame = { widthM: 10, lengthM: 10 };
  const cells = [{ gx: 5, gy: 5, x: 0.5, y: 0.5, depth: 2 }];

  it("çerçevenin DIŞINDAKİ konum izi kutuya girer ve kadrajda kalır", () => {
    const track = {
      ok: true,
      mode: "test",
      points: [{ x: 40, y: 12 }, { x: -3, y: 2 }],
      position: { x: 40, y: 12 },
    };
    const fit = radarDataPose(cells, frame, "m", { track, fovDeg: FOV, aspect: ASPECT });
    expect(fit.boundaries.maxX).toBeGreaterThanOrEqual(40);
    expect(fit.boundaries.minZ).toBeLessThanOrEqual(2);
    const camera = cameraFor(fit.pose);
    const points = [
      { x: 0, y: -2, z: 0 }, // derinlik hücresi (merkez)
      { x: 40, y: 0.035, z: 12 }, // konum izi sonu
      { x: -3, y: 0.035, z: 2 },
    ];
    expect(points.every((p) => inView(camera, p))).toBe(true);
  });

  it("tespit ayak izi kutunun içinde kalır (köşeler dahil)", () => {
    const anomalies = [
      { x: 4.5, z: -4.5, depth: 3, depthKnown: true, widthM: 3, lengthM: 2 },
      { x: -4, z: 4, depth: 1, depthKnown: true, widthM: 1, lengthM: 1 },
    ];
    const fit = radarDataPose(cells, frame, "m", { anomalies, fovDeg: FOV, aspect: ASPECT });
    const camera = cameraFor(fit.pose);
    const corners = [];
    for (const det of anomalies) {
      for (const dx of [-det.widthM / 2, det.widthM / 2]) {
        for (const dz of [-det.lengthM / 2, det.lengthM / 2]) {
          corners.push({ x: det.x + dx, y: -det.depth, z: det.z + dz });
        }
      }
    }
    expect(corners.every((p) => inView(camera, p))).toBe(true);
  });

  it("iz/tespit yokken kutu yalnız çizilen derinlik bulutundan gelir", () => {
    const fit = radarDataPose(cells, frame, "m", { fovDeg: FOV, aspect: ASPECT });
    expect(fit.boundaries).not.toBeNull();
    expect(fit.boundaries.maxX).toBeLessThanOrEqual(5);
    expect(fit.extent.widthM).toBeCloseTo(10, 6);
  });
});
