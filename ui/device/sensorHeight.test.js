import { describe, expect, it } from "vitest";

import {
  createSensorHeightTracker,
  lidarRangeCm,
  sensorHeightOfRow,
  sensorHeightText,
  tiltDeg,
} from "./sensorHeight.js";

/** 12 kanallı satır: eğim (derece) ve lidar ham değeri. */
function row(tilt, lidar) {
  const v = new Array(12).fill(0);
  const rad = (tilt * Math.PI) / 180;
  v[1] = 1000 * Math.cos(rad);
  v[2] = 1000 * Math.sin(rad);
  v[11] = lidar;
  return v;
}

describe("sensör yüksekliği — lidar + eğim", () => {
  it("lidar kalibrasyonu: 29,7 cm ≈ 39,5 ham", () => {
    expect(lidarRangeCm(39.5)).toBeCloseTo(29.7, 0);
  });

  it("eğim atan2(#3,#2): operatörün 31° okuması", () => {
    expect(tiltDeg([-30, 899, 541])).toBeCloseTo(31, 0);
  });

  it("dik aşağı bakan lidar doğrudan yüksekliği verir", () => {
    const out = sensorHeightOfRow(row(90, 9 + 1.027 * 80));
    expect(out.ok).toBe(true);
    expect(out.heightCm).toBeCloseTo(80, 0);
  });

  it("31° eğimde ışın boyu yüksekliğin ≈ 2 katı", () => {
    const out = sensorHeightOfRow(row(31, 9 + 1.027 * 155));
    expect(out.heightCm).toBeCloseTo(80, 0);
  });

  it("sehpa durumu: 31°, ışın 30 cm → 15 cm, 'yakın yüzey'", () => {
    const out = sensorHeightOfRow(row(31, 39));
    expect(out.ok).toBe(false);
    expect(out.reason).toBe("near");
  });

  it("yatay cihazda yükseklik hesaplanmaz", () => {
    expect(sensorHeightOfRow(row(4, 100)).reason).toBe("flat");
  });

  it("izleyici medyan verir; çoğunluk geçersizse sebep yazar", () => {
    const t = createSensorHeightTracker({ windowRows: 5 });
    for (const h of [70, 72, 90, 71, 73]) t.push(row(90, 9 + 1.027 * h));
    expect(t.state()).toMatchObject({ ok: true, heightCm: 72 });
    expect(sensorHeightText(t.state())).toBe("yükseklik 72 cm (lidar)");
    for (let i = 0; i < 5; i += 1) t.push(row(31, 39));
    expect(sensorHeightText(t.state())).toBe("yükseklik bilinmiyor — lidar 20 cm'den yakın bir yüzey görüyor");
    expect(sensorHeightText(createSensorHeightTracker().state())).toBe("");
  });
});
