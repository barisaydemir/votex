import { describe, expect, it } from "vitest";

import {
  SCAN_UP_MARK_SHARE,
  SCAN_UP_MAX_COVER,
  scanUpAzimuth,
  scanUpCoverScale,
  scanUpMark,
  scanUpRotation,
} from "./scanUp.js";

/** Düz bir hat üzerinde n adım — ölçüm SIRASI satır sırasıdır. */
function walk({ from = [0, 0], to = [10, 0], n = 12 } = {}) {
  const points = [];
  for (let index = 0; index < n; index += 1) {
    const t = index / (n - 1);
    points.push({ x: from[0] + (to[0] - from[0]) * t, y: from[1] + (to[1] - from[1]) * t });
  }
  return points;
}

describe("scanUpRotation", () => {
  it("seçenek kapalıyken hiçbir şey yazmaz", () => {
    const out = scanUpRotation(walk(), { enabled: false });
    expect(out.active).toBe(false);
    expect(out.rotateDeg).toBe(0);
    expect(out.note).toBe("");
  });

  it("kanıt yoksa (kısa sıra) sessiz kalır — dönme yok, metin yok", () => {
    const out = scanUpRotation(walk({ n: 3 }), { enabled: true });
    expect(out.axis.ok).toBe(false);
    expect(out.active).toBe(false);
    expect(out.rotateDeg).toBe(0);
    expect(out.note).toBe("");
  });

  it("kanıt yoksa örtme ölçeği de yok (1)", () => {
    expect(scanUpRotation(walk({ n: 3 }), { enabled: true }).coverScale).toBe(1);
    expect(scanUpRotation(walk(), { enabled: false }).coverScale).toBe(1);
  });

  it("dağınık sırada kanıt yok — sessiz", () => {
    const points = [
      { x: 0, y: 0 }, { x: 1, y: 3 }, { x: 3, y: 0.4 }, { x: 0.2, y: 2.4 },
      { x: 4, y: 4 }, { x: 5, y: 0.1 }, { x: 1, y: 5 }, { x: 5.5, y: 2.2 },
      { x: 2, y: 1 },
    ];
    const out = scanUpRotation(points, { enabled: true });
    expect(out.axis.ok).toBe(false);
    expect(out.active).toBe(false);
    expect(out.note).toBe("");
  });

  it("yatay gidiş-dönüş (D–B ekseni) haritayı 90° çevirir", () => {
    const out = scanUpRotation(walk(), { enabled: true });
    expect(out.active).toBe(true);
    expect(out.axis.axisDeg).toBeCloseTo(0, 6);
    expect(out.rotateDeg).toBe(90);
    expect(out.note).toContain("D–B");
    expect(out.note).toContain("harita üstü = çekim ekseni");
  });

  it("dönüş ters yönde de AYNI eksene oturur (±180 belirsiz)", () => {
    const forward = scanUpRotation(walk(), { enabled: true });
    const backward = scanUpRotation(walk({ from: [10, 0], to: [0, 0] }), { enabled: true });
    expect(backward.active).toBe(true);
    expect(backward.axis.axisDeg).toBeCloseTo(forward.axis.axisDeg, 6);
    expect(backward.rotateDeg).toBe(forward.rotateDeg);
  });

  it("düşey yürüyüş (K–G ekseni) zaten üstte: dönme 0°", () => {
    const out = scanUpRotation(walk({ from: [0, 0], to: [0, 10] }), { enabled: true });
    expect(out.active).toBe(true);
    expect(out.axis.axisDeg).toBeCloseTo(90, 6);
    expect(out.rotateDeg).toBe(0);
    expect(out.note).toContain("K–G");
  });

  it("eğik eksende dönme açısı ekseni dikey yapar", () => {
    const out = scanUpRotation(walk({ from: [0, 0], to: [10, 10] }), { enabled: true });
    expect(out.axis.axisDeg).toBeCloseTo(45, 6);
    expect(out.rotateDeg).toBe(45);
    // Dönme uygulanınca eksen yukarı (270°) bakar.
    const total = out.axis.axisDeg + out.rotateDeg;
    expect(Math.abs(((total - 270) % 180))).toBeLessThan(1e-9);
  });
});

describe("scanUpCoverScale", () => {
  it("dönme yokken (0°/90°) kare zaten dolu: ölçek 1", () => {
    expect(scanUpCoverScale(0)).toBeCloseTo(1, 9);
    expect(scanUpCoverScale(90)).toBeCloseTo(1, 9);
    expect(scanUpCoverScale(180)).toBeCloseTo(1, 9);
  });

  it("45°'de köşeler boş kalmasın diye √2'ye kadar büyür", () => {
    expect(scanUpCoverScale(45)).toBeCloseTo(SCAN_UP_MAX_COVER, 9);
    expect(scanUpCoverScale(135)).toBeCloseTo(SCAN_UP_MAX_COVER, 9);
  });

  it("ara açılarda 1 ile √2 arasında ve 45°'ye simetrik", () => {
    const at30 = scanUpCoverScale(30);
    const at60 = scanUpCoverScale(60);
    expect(at30).toBeGreaterThan(1);
    expect(at30).toBeLessThan(SCAN_UP_MAX_COVER);
    expect(at60).toBeCloseTo(at30, 9);
    // Kare çevresi: ölçek en az 1 (küçültme yok).
    for (let deg = 0; deg < 180; deg += 7) {
      const value = scanUpCoverScale(deg);
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(SCAN_UP_MAX_COVER + 1e-9);
    }
  });

  it("okunamayan açıda ölçek 1 (uydurma büyütme yok)", () => {
    expect(scanUpCoverScale(Number.NaN)).toBe(1);
    expect(scanUpCoverScale(null)).toBe(1);
  });

  it("45° eğik eksende dönme 45°, örtme ölçeği √2", () => {
    const out = scanUpRotation(walk({ from: [0, 0], to: [10, 10] }), { enabled: true });
    expect(out.rotateDeg).toBe(45);
    expect(out.coverScale).toBeCloseTo(SCAN_UP_MAX_COVER, 9);
  });
});

describe("scanUpAzimuth — 3B kamera eksene kurulur", () => {
  const camera = { x: 0.6, y: 0.5, z: 0.5 };

  it("seçenek kapalı / kanıt yoksa azimut YOK (kamera kıpırdamaz)", () => {
    expect(scanUpAzimuth(scanUpRotation(walk(), { enabled: false }), { current: camera })).toEqual({
      ok: false, deg: null, direction: null,
    });
    expect(scanUpAzimuth(scanUpRotation(walk({ n: 3 }), { enabled: true }), { current: camera }).ok).toBe(false);
  });

  it("kamera yönü okunamazsa azimut yok (uydurma yükseliş yazma)", () => {
    const out = scanUpAzimuth(scanUpRotation(walk(), { enabled: true }), { current: null });
    expect(out.ok).toBe(false);
    expect(out.direction).toBeNull();
  });

  it("yatay gidiş (D–B): kamera eksenin tersinde (−x) durur, yükseliş KORUNUR", () => {
    const out = scanUpAzimuth(scanUpRotation(walk(), { enabled: true }), { current: camera });
    expect(out.ok).toBe(true);
    expect(out.direction.x).toBeLessThan(0);
    expect(Math.abs(out.direction.z)).toBeLessThan(1e-9);
    // Yükseliş: y / yatay oranı kameranınkinden AYNEN taşınır.
    const rotated = Math.hypot(out.direction.x, out.direction.z);
    expect(out.direction.y / rotated).toBeCloseTo(camera.y / Math.hypot(camera.x, camera.z), 9);
  });

  it("düşey gidiş (K–G = sahne +z): kamera −z'de durur", () => {
    const out = scanUpAzimuth(
      scanUpRotation(walk({ from: [0, 0], to: [0, 10] }), { enabled: true }),
      { current: camera },
    );
    expect(out.ok).toBe(true);
    expect(Math.abs(out.direction.x)).toBeLessThan(1e-9);
    expect(out.direction.z).toBeLessThan(0);
  });

  it("45° eğik eksende kamera köşegenin tersinde (−0,707 · −0,707)", () => {
    const out = scanUpAzimuth(
      scanUpRotation(walk({ from: [0, 0], to: [10, 10] }), { enabled: true }),
      { current: camera },
    );
    expect(out.ok).toBe(true);
    const horizontal = Math.hypot(out.direction.x, out.direction.z);
    expect(out.direction.x / horizontal).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(out.direction.z / horizontal).toBeCloseTo(-Math.SQRT1_2, 6);
  });
});

describe("scanUpMark", () => {
  it("kare yoksa işaret çizilmez", () => {
    expect(scanUpMark({ layout: null })).toBeNull();
    expect(scanUpMark({})).toBeNull();
  });

  it("karenin ortasından geçen ÇİFT uçlu dikey çizgi", () => {
    const mark = scanUpMark({ layout: { size: 200, ox: 20, oy: 30 } });
    expect(mark.x).toBe(120);
    const cy = 130;
    const half = (200 * SCAN_UP_MARK_SHARE) / 2;
    expect(mark.y1).toBeCloseTo(cy - half, 6);
    expect(mark.y2).toBeCloseTo(cy + half, 6);
    expect(mark.y1).toBeLessThan(cy);
    expect(mark.y2).toBeGreaterThan(cy);
  });
});
