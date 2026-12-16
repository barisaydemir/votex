import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { LIDAR_OFFSET, LIDAR_SLOPE } from "../device/sensorHeight.js";
import { _thermalGroundState, feedThermalGround, thermalGroundStatus } from "./thermalGroundView.js";

const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");

/** Düz zemine 45° eğik bakan cihaz, 1 m yükseklik (eksen sözleşmesi thermalGround.js). */
function head45() {
  const s = Math.SQRT1_2;
  const a = [0, 1000 * s, 1000 * s];
  const m = [0, 0, -200];
  return [...a, 0, 0, 0, ...m.map((v, i) => v + (i === 1 ? -100 : 0)), 0, 0, LIDAR_SLOPE * (100 / s) + LIDAR_OFFSET];
}

describe("feedThermalGround", () => {
  it("kareleri zemine biriktirir, referans yönü ilk kareden alır", () => {
    const pixels = new Array(64).fill(250);
    feedThermalGround({ head: head45(), pixels, age: new Array(64).fill(0) });
    const st = _thermalGroundState();
    expect(st.frames).toBe(1);
    expect(st.cells).toBeGreaterThan(20);
    expect(st.refAzimuthDeg).not.toBeNull();
    expect(st.open).toBe(false);
  });

  it("satır başı olmayan yük yok sayılır", () => {
    const before = _thermalGroundState().frames;
    feedThermalGround({ pixels: new Array(64).fill(1) });
    expect(_thermalGroundState().frames).toBe(before);
  });
});

describe("thermalGroundStatus", () => {
  it("veri yokken ne yapılacağını söyler", () => {
    expect(thermalGroundStatus({ frames: 0 })).toContain("THERMAL");
  });

  it("yükseklik kaynağını, pusula durumunu ve aralığı yazar", () => {
    const text = thermalGroundStatus({
      frames: 3,
      last: { ok: true, heightCm: 98.4, heightSource: "yedek", tiltDeg: 41.6 },
      magCal: null,
      stats: { count: 120, minC: 23.14, maxC: 29.4 },
    });
    expect(text).toContain("yükseklik 98 cm (yedek değer");
    expect(text).toContain("eğim 42°");
    expect(text).toContain("pusula AYARSIZ");
    expect(text).toContain("120 hücre · 23,1–29,4 °C");
    expect(thermalGroundStatus({ frames: 1, magCal: { ok: true } })).toContain("pusula ayarlı");
    expect(thermalGroundStatus({ frames: 1, flat: "piksel ayarı tamam" })).toContain("piksel ayarı tamam");
  });
});

describe("TERMAL 3D kablolaması", () => {
  const html = read("index.html");
  const device = read("ui", "ui", "deviceLink.js");

  it("sekme düğmesi ve örtü (başta gizli) markup'ta", () => {
    expect(html).toContain('id="view-thermal3d"');
    expect(html).toMatch(/id="thermal3d"[^>]*hidden/);
    for (const id of ["thermal3d-canvas", "thermal3d-status", "thermal3d-fov", "thermal3d-rotation", "thermal3d-mirror", "thermal3d-heading-flip", "thermal3d-height", "thermal3d-clear", "thermal3d-recal", "thermal3d-flat-reset", "thermal3d-close"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("bt-thermal karesi zemine de verilir, düğmeler bağlanır", () => {
    expect(device).toContain("const fixed = prepareThermalFrame(payload);");
    expect(device).toContain("feedThermalGround(fixed);");
    expect(device).toContain("bindThermalGroundView();");
  });
});
