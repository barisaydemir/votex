/**
 * liveViewAngle.test.js — CANLI 3D kamera açısı ön ayarları.
 *
 * Ölçülen iddialar:
 *  - Üç ön ayar vardır ve yükselişleri artan sırada farklıdır (üstten 89°,
 *    eğik 45°, yan 22°): düğme başına ayrı kural yazılmaz.
 *  - Ayar yalnız YÜKSELİŞİ değiştirir: yatay yön (azimut) korunur — harita
 *    kendiliğinden dönmez.
 *  - Ekrandaki açı ÖLÇÜLÜR (`activeViewAngle`): ölçüm payının dışındaki açı
 *    hiçbir düğmeyi yakmaz; bilinmeyen kimlik uydurma açı üretmez.
 */
import { describe, expect, it } from "vitest";
import {
  LIVE_VIEW_ANGLES,
  activeViewAngle,
  directionForViewAngle,
  elevationOf,
  horizontalAzimuth,
  viewAngle,
} from "../liveViewAngle.js";

describe("LIVE_VIEW_ANGLES", () => {
  it("üç ön ayar: üstten 89°, eğik 45°, yan 22°", () => {
    expect(LIVE_VIEW_ANGLES.map((a) => a.id)).toEqual(["top", "oblique", "side"]);
    expect(LIVE_VIEW_ANGLES.map((a) => a.label)).toEqual(["Üstten", "Eğik 45°", "Yan"]);
    expect(LIVE_VIEW_ANGLES.map((a) => a.elevationDeg)).toEqual([89, 45, 22]);
  });

  it("bilinmeyen kimlik null döner (uydurma açı yok)", () => {
    expect(viewAngle("nope")).toBeNull();
    expect(viewAngle("")).toBeNull();
    expect(viewAngle("top")?.elevationDeg).toBe(89);
  });
});

describe("directionForViewAngle", () => {
  it("yükselişi ön ayardan alır, AZİMUTU korur", () => {
    const top = directionForViewAngle({ x: 1, z: 0 }, "top");
    expect(top).not.toBeNull();
    // Yatay bileşen hâlâ x ekseninde; üstten bakışta y ~ 1.
    expect(top.z).toBeCloseTo(0, 6);
    expect(top.y).toBeCloseTo(Math.sin((89 * Math.PI) / 180), 6);
    expect(elevationOf(top)).toBeCloseTo(89, 3);

    const side = directionForViewAngle({ x: 1, z: 0 }, "side");
    expect(elevationOf(side)).toBeCloseTo(22, 3);

    // Farklı azimut da korunur (harita dönmez).
    const diagonal = directionForViewAngle({ x: 1, z: 1 }, "oblique");
    const az = horizontalAzimuth(diagonal);
    expect(az.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(az.z).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it("yön yoksa varsayılan azimuta düşer", () => {
    const dir = directionForViewAngle(null, "oblique");
    expect(elevationOf(dir)).toBeCloseTo(45, 3);
    // Yatay yön BİRİMDİR (varsayılanın kendisi normalize edilir).
    const az = horizontalAzimuth(null);
    expect(Math.hypot(az.x, az.z)).toBeCloseTo(1, 9);
    expect(az.x).toBeCloseTo(0.6 / Math.hypot(0.6, 0.5), 9);
    expect(az.z).toBeCloseTo(0.5 / Math.hypot(0.6, 0.5), 9);
  });

  it("bilinmeyen kimlikte yön üretmez", () => {
    expect(directionForViewAngle({ x: 1, z: 0 }, "unknown")).toBeNull();
  });
});

describe("activeViewAngle", () => {
  it("ölçülen açıya karşılık gelen ön ayarı söyler", () => {
    expect(activeViewAngle(directionForViewAngle({ x: 1, z: 0 }, "top"))).toBe("top");
    expect(activeViewAngle(directionForViewAngle({ x: 0, z: 1 }, "side"))).toBe("side");
    // Azimut farkı önemsiz: açı yükseliştir.
    expect(activeViewAngle(directionForViewAngle({ x: -1, z: 0 }, "oblique"))).toBe("oblique");
  });

  it("ölçüm payı dışındaki açı hiçbir düğmeyi yakmaz", () => {
    // 30°: yan (22°) ve eğik (45°) arasında, ikisinin de 3° payının dışında.
    const dir = { x: 1, y: Math.tan((30 * Math.PI) / 180), z: 0 };
    expect(activeViewAngle(dir)).toBeNull();
    // Pay genişletilirse EN YAKIN ön ayar kazanır (aynı ölçüm kuralı).
    expect(activeViewAngle(dir, 20)).toBe("side");
  });

  it("okunamayan yönde null", () => {
    expect(activeViewAngle(null)).toBeNull();
    expect(activeViewAngle({ x: 0, y: 0, z: 0 })).toBeNull();
  });
});
