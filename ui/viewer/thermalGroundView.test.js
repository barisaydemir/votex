import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { LIDAR_OFFSET, LIDAR_SLOPE } from "../device/sensorHeight.js";
import { FLAT_MIN_SAMPLES } from "../device/thermalFlatField.js";
import {
  _thermalGroundState,
  bindThermalGroundView,
  feedThermalGround,
  flushThermalFlat,
  prepareThermalFrame,
  resetThermalFlat,
  settingResetsMap,
  thermalGroundStatus,
} from "./thermalGroundView.js";

const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");

/** Düz zemine 45° eğik bakan cihaz, 1 m yükseklik (eksen sözleşmesi thermalGround.js). */
function head45(lidarOverride = undefined) {
  const s = Math.SQRT1_2;
  const a = [0, 1000 * s, 1000 * s];
  const m = [0, 0, -200];
  const lidar = lidarOverride === undefined ? LIDAR_SLOPE * (100 / s) + LIDAR_OFFSET : lidarOverride;
  return [...a, 0, 0, 0, ...m.map((v, i) => v + (i === 1 ? -100 : 0)), 0, 0, lidar];
}

function makeFakeStorage() {
  const store = new Map();
  const calls = { set: 0, remove: 0 };
  return {
    store,
    calls,
    storage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { calls.set += 1; store.set(k, v); },
      removeItem: (k) => { calls.remove += 1; store.delete(k); },
    },
  };
}

function withFakeGlobals({ document: doc, localStorage: ls, addEventListener: onGlobal }, fn) {
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const prevAdd = globalThis.addEventListener;
  if (doc !== undefined) globalThis.document = doc;
  if (ls !== undefined) globalThis.localStorage = ls;
  if (onGlobal !== undefined) globalThis.addEventListener = onGlobal;
  try {
    return fn();
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevLs === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLs;
    if (prevAdd === undefined) delete globalThis.addEventListener;
    else globalThis.addEventListener = prevAdd;
  }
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

describe("settingResetsMap", () => {
  it("lidar varken yedek yükseklik haritayı sıfırlamaz; diğer ayarlar sıfırlar", () => {
    const lidar = { heightSource: "lidar" };
    const fallback = { heightSource: "yedek" };
    expect(settingResetsMap("fallbackHeightCm", lidar)).toBe(false);
    expect(settingResetsMap("fallbackHeightCm", fallback)).toBe(true);
    expect(settingResetsMap("fallbackHeightCm", null)).toBe(true);
    expect(settingResetsMap("fovDeg", lidar)).toBe(true);
    expect(settingResetsMap("rotation", lidar)).toBe(true);
  });
});

describe("piksel ayarı saklama", () => {
  it("aralıklı ve flush ile gerçek sapmaları yazar; değişiklik/depo yoksa yazmaz", () => {
    resetThermalFlat();
    const { store, calls, storage } = makeFakeStorage();
    withFakeGlobals({ localStorage: storage }, () => {
      const payload = (i = 0) => ({
        pixels: new Array(64).fill(250).map((v, k) => v + (k === 10 ? 40 : (k + i) % 3)),
        age: new Array(64).fill(0),
      });
      for (let i = 0; i < FLAT_MIN_SAMPLES; i += 1) prepareThermalFrame(payload(i));
      expect(calls.set).toBeGreaterThanOrEqual(1);
      const saved = JSON.parse(store.get("votex.thermalFlat.v1"));
      expect(saved.offsets).toHaveLength(64);
      expect(saved.offsets[10]).toBeGreaterThan(30);
      // Taze örnek olmayan kare kirli bayrağı açmaz.
      expect(flushThermalFlat()).toBe(false);
      prepareThermalFrame({ pixels: payload().pixels, age: new Array(64).fill(5) });
      expect(flushThermalFlat()).toBe(false);
      // 20'den az güncellemede diske yazmaz ama flush yazar (kapanış yolu).
      const beforeFlush = calls.set;
      expect(prepareThermalFrame(payload(99))).toBeTruthy();
      expect(calls.set).toBe(beforeFlush);
      expect(flushThermalFlat()).toBe(true);
      expect(calls.set).toBe(beforeFlush + 1);
      expect(flushThermalFlat()).toBe(false);
      resetThermalFlat();
      expect(calls.remove).toBe(1);
      expect(store.has("votex.thermalFlat.v1")).toBe(false);
      expect(flushThermalFlat()).toBe(false);
    });
    // localStorage yokken flush true dönüp dirty bayrağını silmez.
    withFakeGlobals({ localStorage: null }, () => {
      prepareThermalFrame({ pixels: new Array(64).fill(250), age: new Array(64).fill(0) });
      expect(flushThermalFlat()).toBe(false);
    });
    resetThermalFlat();
  });

  it("bindThermalGroundView: ayar sıfırlama davranışı ve kapanış kayıt bağları gerçek çalışır", () => {
    resetThermalFlat();
    const { store, storage } = makeFakeStorage();
    const elements = new Map();
    const el = (id) => {
      if (!elements.has(id)) {
        const listeners = new Map();
        elements.set(id, {
          dataset: {},
          value: "",
          checked: false,
          listeners,
          addEventListener: (ev, fn) => listeners.set(ev, fn),
        });
      }
      return elements.get(id);
    };
    const globalListeners = new Map();
    const fakeDoc = { getElementById: (id) => el(id) };
    withFakeGlobals({
      document: fakeDoc,
      localStorage: storage,
      addEventListener: (ev, fn) => globalListeners.set(ev, fn),
    }, () => {
      bindThermalGroundView();
      expect(typeof globalListeners.get("pagehide")).toBe("function");
      expect(typeof globalListeners.get("beforeunload")).toBe("function");

      // Lidar varken yedek yükseklik değişimi haritayı sıfırlamaz.
      const pixels = new Array(64).fill(250);
      feedThermalGround({ head: head45(), pixels, age: new Array(64).fill(0) });
      const beforeCells = _thermalGroundState().cells;
      expect(beforeCells).toBeGreaterThan(20);
      const heightEl = el("thermal3d-height");
      heightEl.listeners.get("change")({ target: Object.assign(heightEl, { value: "160" }) });
      expect(_thermalGroundState().cells).toBe(beforeCells);
      expect(JSON.parse(store.get("votex.thermalGround.v1")).fallbackHeightCm).toBe(160);

      // Başka ayar haritayı sıfırlar.
      const fovEl = el("thermal3d-fov");
      fovEl.listeners.get("change")({ target: Object.assign(fovEl, { value: "90" }) });
      expect(_thermalGroundState().cells).toBe(0);

      // Lidar yokken yedek yükseklik değişimi haritayı sıfırlar.
      feedThermalGround({ head: head45(0), pixels, age: new Array(64).fill(0) });
      expect(_thermalGroundState().cells).toBeGreaterThan(20);
      heightEl.listeners.get("change")({ target: Object.assign(heightEl, { value: "140" }) });
      expect(_thermalGroundState().cells).toBe(0);

      // Kapanış olayları öğrenilen piksel ayarını diske yazar; sıfırlama düğmesi siler.
      prepareThermalFrame({ pixels, age: new Array(64).fill(0) });
      expect(store.has("votex.thermalFlat.v1")).toBe(false);
      expect(globalListeners.get("pagehide")()).toBe(true);
      expect(store.has("votex.thermalFlat.v1")).toBe(true);

      prepareThermalFrame({ pixels, age: new Array(64).fill(0) });
      expect(globalListeners.get("beforeunload")()).toBe(true);

      el("thermal3d-flat-reset").listeners.get("click")();
      expect(store.has("votex.thermalFlat.v1")).toBe(false);
    });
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
