import { describe, expect, it } from "vitest";

import {
  THERMAL_GROUND_MAX_CELLS,
  createThermalGroundMap,
  deviceBasis,
  forwardAzimuthDeg,
  orientPixel,
  projectThermalFrame,
} from "./thermalGround.js";
import { LIDAR_OFFSET, LIDAR_SLOPE } from "./sensorHeight.js";

const rad = (d) => (d * Math.PI) / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Dünyadaki duruştan 12 kanallı satır: cihaz `az` yönüne bakıp `tilt` kadar
 * aşağı eğik, `heightCm` yükseklikte (lidar zemini görür). Eksenler modülün
 * sözleşmesi: ileri = −z, sağ = +x, üst = +y; ivme yukarıyı gösterir.
 */
function pose({ tilt = 45, az = 0, heightCm = 100, lidar = undefined, incl = 56 } = {}) {
  const fh = [Math.sin(rad(az)), Math.cos(rad(az)), 0];
  const F = [Math.cos(rad(tilt)) * fh[0], Math.cos(rad(tilt)) * fh[1], -Math.sin(rad(tilt))];
  const R = [Math.cos(rad(az)), -Math.sin(rad(az)), 0];
  const D = cross(R, F);
  const Z = F.map((v) => -v);
  const toDev = (w) => [dot(w, R), dot(w, D), dot(w, Z)];
  const a = toDev([0, 0, 1000]);
  const m = toDev([0, 200 * Math.cos(rad(incl)), -200 * Math.sin(rad(incl))]);
  const range = heightCm / Math.sin(rad(tilt));
  const l = lidar ?? LIDAR_SLOPE * range + LIDAR_OFFSET;
  return [...a, 0, 0, 0, ...m, 0, 0, l];
}

const frame = (head, value = 250) => ({ head, pixels: new Array(64).fill(value), age: new Array(64).fill(0) });
const at = (res, k) => res.points.find((p) => p.k === k);

describe("deviceBasis / azimut", () => {
  it("ölçülen yönü geri verir, pusula işareti aynalar", () => {
    const b = deviceBasis(pose({ az: 30 }));
    expect(b.ok).toBe(true);
    expect(forwardAzimuthDeg(b)).toBeCloseTo(30, 6);
    expect(forwardAzimuthDeg(b, -1)).toBeCloseTo(330, 6);
  });

  it("eksik veri ve düşey alan reddedilir", () => {
    expect(deviceBasis([1, 2]).ok).toBe(false);
    expect(deviceBasis(pose({ incl: 89.5 })).reason).toContain("düşey");
  });
});

describe("orientPixel", () => {
  it("dört çeyrek dönüş başa döner, ayna sütunu çevirir", () => {
    expect(orientPixel(0, 0, { rotation: 90 })).toEqual([0, 7]);
    expect(orientPixel(2, 5, { rotation: 360 })).toEqual([2, 5]);
    expect(orientPixel(2, 5, { mirror: true })).toEqual([2, 2]);
  });
});

describe("projectThermalFrame", () => {
  it("45° eğik, 1 m yükseklik: nişan 1 m ileride, yükseklik lidardan", () => {
    const res = projectThermalFrame(frame(pose({ tilt: 45, az: 30 })));
    expect(res.ok).toBe(true);
    expect(res.heightSource).toBe("lidar");
    expect(res.heightCm).toBeCloseTo(100, 6);
    expect(res.tiltDeg).toBeCloseTo(45, 6);
    expect(res.azimuthDeg).toBeCloseTo(30, 6);
    expect(res.aim.x).toBeCloseTo(0, 6);
    expect(res.aim.y).toBeCloseTo(1, 6);
    expect(res.points).toHaveLength(64);
    expect(res.points[0].c).toBeCloseTo(25, 6);
  });

  it("sağ sütun sağa, üst sıra uzağa düşer; ayna sağı sola çevirir", () => {
    const head = pose({ tilt: 50 });
    const res = projectThermalFrame(frame(head));
    expect(at(res, 3 * 8 + 7).x).toBeGreaterThan(0.2);
    expect(at(res, 3 * 8 + 0).x).toBeLessThan(-0.2);
    expect(at(res, 0 * 8 + 3).y).toBeGreaterThan(at(res, 7 * 8 + 3).y);
    const mirrored = projectThermalFrame(frame(head), { mirror: true });
    expect(at(mirrored, 3 * 8 + 7).x).toBeLessThan(-0.2);
  });

  it("görüş açısı büyüdükçe iz genişler", () => {
    const head = pose({ tilt: 60 });
    const width = (fovDeg) => {
      const r = projectThermalFrame(frame(head), { fovDeg });
      return at(r, 3 * 8 + 7).x - at(r, 3 * 8 + 0).x;
    };
    expect(width(90)).toBeGreaterThan(width(60));
  });

  it("referans yön haritayı döndürür (doğuya bakan cihaz, kuzey referansı)", () => {
    const res = projectThermalFrame(frame(pose({ tilt: 45, az: 90 })), { refAzimuthDeg: 0 });
    expect(res.aim.x).toBeCloseTo(1, 6);
    expect(res.aim.y).toBeCloseTo(0, 6);
  });

  it("lidar kapısı geçmezse yedek yükseklik kullanılır", () => {
    const res = projectThermalFrame(frame(pose({ tilt: 45, lidar: 0 })), { fallbackHeightCm: 150 });
    expect(res.heightSource).toBe("yedek");
    expect(res.heightCm).toBe(150);
    expect(res.aim.y).toBeCloseTo(1.5, 6);
  });

  it("ufka bakan cihazda yalnız alt sıralar zemine düşer", () => {
    const res = projectThermalFrame(frame(pose({ tilt: 0, lidar: 0 })));
    expect(res.points.length).toBeGreaterThan(0);
    expect(res.points.every((p) => p.k >= 32)).toBe(true);
  });

  it("yukarı bakan cihazda nokta üretmez, sebebini söyler", () => {
    const res = projectThermalFrame(frame(pose({ tilt: -40, lidar: 0 })));
    expect(res.ok).toBe(false);
    expect(res.points).toHaveLength(0);
    expect(res.reason).toContain("aşağı bakmalı");
  });

  it("yalnız taze (yaşı 0) pikseller düşürülür", () => {
    const up = frame(pose());
    up.age = up.age.map((_, k) => (k < 16 ? 0 : 5));
    up.pixels[3] = null;
    expect(projectThermalFrame(up).points).toHaveLength(15);
  });

  it("satır başı yoksa çalışmaz", () => {
    expect(projectThermalFrame({ pixels: [] }).reason).toBe("satır başı yok");
  });
});

describe("piksel izi", () => {
  it("uzak ve yatık ışının izi daha geniş, üst sınırlı", () => {
    const res = projectThermalFrame(frame(pose({ tilt: 50 })));
    const near = at(res, 7 * 8 + 3);
    const far = at(res, 0 * 8 + 3);
    expect(far.r).toBeGreaterThan(near.r);
    expect(near.r).toBeGreaterThan(0.03);
    expect(Math.max(...res.points.map((p) => p.r))).toBeLessThanOrEqual(0.6);
  });
});

describe("createThermalGroundMap", () => {
  it("okuma iz yarıçapına yayılır", () => {
    const map = createThermalGroundMap({ cellM: 0.1 });
    map.add([{ x: 0, y: 0, c: 25, r: 0.25 }]);
    const n = map.stats().count;
    expect(n).toBeGreaterThan(15);
    expect(n).toBeLessThan(30);
  });

  it("geniş izli okuma yakından ölçülmüş hücreyi değiştirmez", () => {
    const map = createThermalGroundMap({ cellM: 0.1 });
    map.add([{ x: 0, y: 0, c: 30, r: 0.05 }]);
    map.add([{ x: 0, y: 0, c: 20, r: 0.4 }]);
    const center = map.cells().find((c) => c.x === 0 && c.y === 0);
    expect(center.c).toBe(30);
    expect(map.stats().count).toBeGreaterThan(30);
  });

  it("aynı hücredeki okumaları ortalar, istatistik ve sıfırlama", () => {
    const map = createThermalGroundMap({ cellM: 0.1 });
    map.add([{ x: 0.01, y: 0.02, c: 20 }, { x: 0.03, y: -0.01, c: 30 }, { x: 1, y: 1, c: 22 }], 5);
    expect(map.stats()).toEqual({ count: 2, minC: 22, maxC: 25 });
    expect(map.cells().find((c) => c.x === 0 && c.y === 0)).toMatchObject({ c: 25, n: 2, t: 5 });
    const v = map.version();
    map.reset();
    expect(map.stats().count).toBe(0);
    expect(map.version()).toBeGreaterThan(v);
  });

  it("hücre tavanı: en eski dokunulmamış hücre atılır, stats() ve cells() aynı kümeyi okur", () => {
    expect(THERMAL_GROUND_MAX_CELLS).toBe(40000);
    const map = createThermalGroundMap({ cellM: 0.1, maxCells: 8 });
    expect(map.maxCells).toBe(8);
    map.add([{ x: 0, y: 0, c: 10, r: 0.05 }]); // ilk eklenen
    for (let i = 1; i <= 7; i += 1) {
      map.add([{ x: i, y: 0, c: 30, r: 0.05 }]);
    }
    // (0,0) güncellenince en taze konuma geçer; (1,0) en eski dokunulmamış olur.
    map.add([{ x: 0, y: 0, c: 30, r: 0.05 }]);
    for (let i = 8; i <= 20; i += 1) {
      map.add([{ x: i, y: 0, c: 30, r: 0.05 }]);
    }
    // Son 7 yeni hücre (14..20) + tazelenmiş (0,0) = 8; (1,0) atılmış olmalı.
    map.add([{ x: 0, y: 0, c: 30, r: 0.05 }]); // yine tazele, sonra 1 yeni daha ekle
    map.add([{ x: 21, y: 0, c: 30, r: 0.05 }]);
    const stats = map.stats();
    const cells = map.cells();
    expect(cells).toHaveLength(8);
    expect(stats.count).toBe(8);
    expect(stats.count).toBe(cells.length);
    // (1,0) ve düşük sıcaklık (0,0)'ın eski hali düştü; aralık yalnız kalan hücrelerden gelir.
    expect(stats.minC).toBe(30);
    expect(stats.maxC).toBe(30);
    expect(cells.some((c) => c.x === 0 && c.y === 0)).toBe(true);
    expect(cells.some((c) => Math.abs(c.x - 1) < 1e-9)).toBe(false);
    expect(cells.some((c) => Math.abs(c.x - 21) < 1e-9)).toBe(true);
  });
});
