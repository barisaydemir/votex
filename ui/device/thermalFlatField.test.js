import { describe, expect, it } from "vitest";

import { FLAT_MAX_OFFSET, FLAT_MIN_SAMPLES, createThermalFlatField, thermalFlatText } from "./thermalFlatField.js";

/** Sahne: 250 taban + gezen sıcak cisim; 10. piksel +46 sabit sapmalı. */
function frame(i, { bias = { 10: 46, 48: -39 } } = {}) {
  const pixels = new Array(64).fill(0).map((_, k) => 250 + ((k * 7 + i) % 5) - 2);
  pixels[(i * 13) % 64] += 60; // gezen cisim
  for (const [k, b] of Object.entries(bias)) pixels[k] += b;
  return { pixels, age: new Array(64).fill(0) };
}

describe("createThermalFlatField", () => {
  it("sabit sapmayı öğrenir, gezen cismi sapma sanmaz", () => {
    const ff = createThermalFlatField();
    for (let i = 0; i < 200; i += 1) ff.learn(frame(i));
    const off = ff.snapshot().offsets;
    expect(off[10]).toBeGreaterThan(40);
    expect(off[48]).toBeLessThan(-34);
    const others = off.filter((_, k) => k !== 10 && k !== 48);
    expect(Math.max(...others.map(Math.abs))).toBeLessThan(5);
  });

  it("düzeltme sonrası sapmalı piksel tabana iner, cisim kalır", () => {
    const ff = createThermalFlatField();
    for (let i = 0; i < 200; i += 1) ff.learn(frame(i));
    const f = frame(3);
    const out = ff.apply(f);
    expect(Math.abs(out.pixels[10] - 250)).toBeLessThan(6);
    expect(out.pixels[(3 * 13) % 64] - 250).toBeGreaterThan(50);
    expect(f.pixels[10]).toBeGreaterThan(290); // girdi değişmez
  });

  it("az örnekle uygulanmaz; okunmayan piksel boş kalır", () => {
    const ff = createThermalFlatField();
    for (let i = 0; i < FLAT_MIN_SAMPLES - 1; i += 1) ff.learn(frame(i));
    expect(ff.apply(frame(0)).pixels[10]).toBe(frame(0).pixels[10]);
    const up = frame(1);
    up.pixels[5] = null;
    expect(ff.apply(up).pixels[5]).toBeNull();
  });

  it("yalnız taze pikseller öğrenilir; sapma sınırlıdır", () => {
    const ff = createThermalFlatField();
    for (let i = 0; i < 100; i += 1) {
      const f = frame(i, { bias: { 20: 300 } });
      f.age[30] = 5;
      f.pixels[30] = 999;
      ff.learn(f);
    }
    const off = ff.snapshot().offsets;
    expect(off[20]).toBe(FLAT_MAX_OFFSET);
    expect(Math.abs(off[30])).toBeLessThan(5);
  });

  it("saklı sapma yeni oturumda hemen uygulanır", () => {
    const saved = { offsets: new Array(64).fill(0).map((_, k) => (k === 10 ? 46 : 0)) };
    const ff = createThermalFlatField(saved);
    expect(ff.apply(frame(0)).pixels[10]).toBeLessThan(260);
    expect(thermalFlatText(ff.status())).toContain("önceki oturumdan");
  });

  it("durum metni", () => {
    expect(thermalFlatText({ learned: 3, known: 3 })).toContain("öğreniliyor (3/64)");
    expect(thermalFlatText({ learned: 60, known: 64 })).toBe("piksel ayarı tamam");
  });
});
