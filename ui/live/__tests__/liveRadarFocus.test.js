import { describe, expect, it } from "vitest";

import { FLY_CAMERA_POSE, flyCameraDistance, flyCameraPose } from "../../viewer/labels.js";
import { FOCUS_DEFAULT_FOV_DEG } from "../liveFocusCamera.js";
import {
  RADAR_DISK_MIN_RADIUS_M,
  RADAR_FOCUS_MIN_RADIUS_M,
  framingShare,
  radarDiskRadiusM,
  radarFocusTarget,
  radarLockApplies,
} from "../liveRadarFocus.js";

const det = (over = {}) => ({
  type: "metal",
  x: 1,
  y: -1.5,
  z: 2,
  widthM: 0.8,
  lengthM: 0.6,
  magnetic: 120,
  ...over,
});

describe("liveRadarFocus — radar diski yarıçapı (tek kural)", () => {
  it("çerçevenin kısa kenarının yarısı; tabanın altına inmez", () => {
    expect(radarDiskRadiusM({ widthM: 11, lengthM: 6.3 })).toBeCloseTo(3.15, 6);
    // Kısa kenar 4 m → 2 m, taban 3 m: taban kazanır.
    expect(radarDiskRadiusM({ widthM: 20, lengthM: 4 })).toBe(RADAR_DISK_MIN_RADIUS_M);
  });

  it("çerçeve okunamazsa taban yarıçap (0 döndürüp diski yok etmez)", () => {
    for (const frame of [null, undefined, {}, { widthM: 0, lengthM: 6 }, { widthM: "abc", lengthM: 6 }]) {
      expect(radarDiskRadiusM(frame)).toBe(RADAR_DISK_MIN_RADIUS_M);
    }
  });
});

describe("liveRadarFocus — hedef seçimi", () => {
  it("en güçlü ÖLÇÜLMÜŞ genlik kazanır; kutu/konum yoksa aday değil", () => {
    const weak = det({ magnetic: 40, x: -2 });
    const strong = det({ magnetic: -300, x: 3 });
    const target = radarFocusTarget([weak, strong]);
    expect(target.detection).toBe(strong);
    expect(target.amplitude).toBe(300);

    // Ölçülmemiş kutu (0 / null) ve okunmamış konum elenir.
    expect(radarFocusTarget([det({ widthM: 0 }), det({ lengthM: null })])).toBeNull();
    expect(radarFocusTarget([det({ x: null }), det({ z: Number.NaN })])).toBeNull();
    expect(radarFocusTarget([])).toBeNull();
    expect(radarFocusTarget(null)).toBeNull();
  });

  it("genlik ölçülmemişse aday yine değerlendirilir, ölçülü adayın gerisinde", () => {
    const noAmplitude = det({ magnetic: null, x: -4 });
    const measured = det({ magnetic: 1, x: 4 });
    expect(radarFocusTarget([noAmplitude, measured]).detection).toBe(measured);
    // Tek aday ölçümsüzse kilitlenir (uydurma genlik yazılmaz).
    const solo = radarFocusTarget([noAmplitude]);
    expect(solo.detection).toBe(noAmplitude);
    expect(solo.amplitude).toBeNull();
  });

  it("yarıçap ölçülen ayak izinden; tabanın altına inmez", () => {
    expect(radarFocusTarget([det({ widthM: 2.4, lengthM: 1.6 })]).radiusM).toBeCloseTo(1.2, 6);
    expect(radarFocusTarget([det({ widthM: 0.2, lengthM: 0.1 })]).radiusM)
      .toBe(RADAR_FOCUS_MIN_RADIUS_M);
  });

  it("anahtar aynı hedefte sabit, taşınınca değişir (her turda yeniden uçmaz)", () => {
    const a = radarFocusTarget([det({ ledger: { id: "L1" } })]);
    const again = radarFocusTarget([det({ ledger: { id: "L1" } })]);
    expect(a.key).toBe(again.key);
    const moved = radarFocusTarget([det({ ledger: { id: "L1" }, x: 3.5 })]);
    expect(moved.key).not.toBe(a.key);
    // Kimlik yoksa ölçülen kutu + konumdan türer (aynı ölçüm aynı anahtar).
    const plain = radarFocusTarget([det()]);
    expect(plain.key).toBe(radarFocusTarget([det()]).key);
  });
});

describe("liveRadarFocus — kadraj payı ve kilit pozu", () => {
  it("pay: 2·asin(r/d) / fov; hedef kameraya sığmıyorsa null", () => {
    const r = 1;
    const d = 10;
    const expected = (2 * Math.asin(r / d)) / ((FOCUS_DEFAULT_FOV_DEG * Math.PI) / 180);
    expect(framingShare({ radiusM: r, distanceM: d })).toBeCloseTo(expected, 12);
    // Uzaklaşınca pay düşer (tekdüze).
    expect(framingShare({ radiusM: r, distanceM: d * 2 }))
      .toBeLessThan(framingShare({ radiusM: r, distanceM: d }));
    // Okunamayan girdiler ölçüm üretmez.
    expect(framingShare({ radiusM: 0, distanceM: d })).toBeNull();
    expect(framingShare({ radiusM: r, distanceM: r })).toBeNull();
    expect(framingShare({ radiusM: r, distanceM: Number.NaN })).toBeNull();
    expect(framingShare()).toBeNull();
  });

  it("kilit yalnız kamera YAKLAŞIYORSA uygulanır (uzaklaştıran kilit atlanır)", () => {
    expect(radarLockApplies({ lockDistanceM: 9.6, currentDistanceM: 20 })).toBe(true);
    // Tabana takılan hedef: kilit 9,6 m, kamera 7,2 m — kilit kamerayı geriye iter.
    expect(radarLockApplies({ lockDistanceM: 9.6, currentDistanceM: 7.2 })).toBe(false);
    expect(radarLockApplies({ lockDistanceM: 9.6, currentDistanceM: 9.6 })).toBe(false);
    // Kamera mesafesi okunamıyorsa kilit kurulur; kilit mesafesi yoksa kurulmaz.
    expect(radarLockApplies({ lockDistanceM: 9.6, currentDistanceM: null })).toBe(true);
    expect(radarLockApplies({ lockDistanceM: null, currentDistanceM: 20 })).toBe(false);
    expect(radarLockApplies()).toBe(false);
  });

  it("kilit pozu `flyCameraTo` kuralıyla aynı mesafeyi ve yönü kullanır", () => {
    const pose = flyCameraPose({ x: 1, y: -2, z: 3 }, 0.6);
    const distance = flyCameraDistance(0.6);
    // `flyCameraDistance` tabanı: 4 m altı 4 m sayılır (tek kaynak).
    expect(distance).toBeCloseTo(4 * 2.4, 9);
    expect(pose.distanceM).toBeCloseTo(distance, 9);
    expect(pose.target).toEqual({ x: 1, y: -2, z: 3 });
    expect(pose.position.x).toBeCloseTo(1 + distance * FLY_CAMERA_POSE.x, 9);
    expect(pose.position.z).toBeCloseTo(3 + distance * FLY_CAMERA_POSE.z, 9);
    // Yükseklik çarpanı varsayılanı `flyCameraTo` ile aynı (0.55).
    expect(pose.position.y).toBeCloseTo(-2 + distance * 0.55, 9);
    // Konum okunamazsa poz yok.
    expect(flyCameraPose({ x: null, z: 1 }, 1)).toBeNull();
  });
});
