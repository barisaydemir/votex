import { describe, expect, it, vi } from "vitest";
import {
  bindStagePaneControls,
  normalizeStagePaneState,
  pruneStagePaneStore,
  STAGE_PANE_STORAGE_KEY,
  syncStagePaneTab,
  toggleStagePane,
} from "../stageLayout.js";

class FakeClassList {
  values = new Set();
  toggle(name, force) {
    if (force) this.values.add(name);
    else this.values.delete(name);
  }
  contains(name) { return this.values.has(name); }
}

class FakeElement {
  constructor() {
    this.dataset = {};
    this.classList = new FakeClassList();
    this.attributes = {};
    this.listeners = {};
    this.textContent = "";
    this.title = "";
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  click() { this.listeners.click?.(); }
}

function setup({ saved = null, hasResizeObserver = true } = {}) {
  const layout = new FakeElement();
  const viewer = new FakeElement();
  const buttons = Object.fromEntries(["ops", "intel", "dta"].map((key) => [key, new FakeElement()]));
  const storage = new Map(saved ? [[STAGE_PANE_STORAGE_KEY, JSON.stringify(saved)]] : []);
  const original = {
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    ResizeObserver: globalThis.ResizeObserver,
  };
  const observe = vi.fn();
  const disconnect = vi.fn();
  globalThis.document = {
    querySelector: (selector) => selector === ".layout" ? layout : null,
    getElementById: (id) => id === "viewer" ? viewer : buttons[
      id === "stage-toggle-ops" ? "ops" : id === "stage-toggle-intel" ? "intel" : "dta"
    ],
  };
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  globalThis.requestAnimationFrame = (callback) => callback();
  if (hasResizeObserver) {
    globalThis.ResizeObserver = class {
      constructor(callback) { this.callback = callback; }
      observe = observe;
      disconnect = disconnect;
    };
  } else {
    delete globalThis.ResizeObserver;
  }
  return {
    layout, viewer, buttons, storage, observe, disconnect,
    restore() {
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete globalThis[key];
        else globalThis[key] = value;
      }
    },
  };
}

describe("stage pane layout", () => {
  it("defaults every pane to visible and ignores invalid stored values", () => {
    expect(normalizeStagePaneState()).toEqual({ ops: true, intel: true, dta: true });
    expect(normalizeStagePaneState({ ops: false, intel: 0, dta: null })).toEqual({
      ops: false,
      intel: true,
      dta: true,
    });
  });

  it.each(["ops", "intel", "dta"])("toggles only the %s pane", (pane) => {
    const initial = { ops: true, intel: true, dta: true };
    expect(toggleStagePane(initial, pane)).toEqual({ ...initial, [pane]: false });
    expect(toggleStagePane({ ...initial, [pane]: false }, pane)).toEqual(initial);
  });

  it("keeps normalized state unchanged for an unknown pane", () => {
    const initial = { ops: false, intel: true, dta: true };
    expect(toggleStagePane(initial, "unknown")).toEqual(initial);
  });

  it("binds accessible controls, persists visibility, and observes actual viewer resizing", () => {
    const env = setup({ saved: { default: { ops: false } } });
    const onLayoutChange = vi.fn();
    try {
      const dispose = bindStagePaneControls({ onLayoutChange });
      expect(env.layout.classList.contains("stage-ops-collapsed")).toBe(true);
      expect(env.layout.classList.contains("stage-intel-collapsed")).toBe(false);
      expect(env.buttons.ops.getAttribute("aria-expanded")).toBe("false");
      expect(env.buttons.ops.getAttribute("aria-pressed")).toBeNull();
      expect(env.buttons.ops.getAttribute("aria-label")).toBe("Sol panel aç");
      expect(env.buttons.ops.textContent).toBe("SOL +");
      expect(env.observe).toHaveBeenCalledWith(env.viewer);
      expect(onLayoutChange).toHaveBeenCalledTimes(1);

      env.buttons.intel.click();
      expect(env.layout.classList.contains("stage-intel-collapsed")).toBe(true);
      expect(env.buttons.intel.getAttribute("aria-expanded")).toBe("false");
      expect(JSON.parse(env.storage.get(STAGE_PANE_STORAGE_KEY)).default).toEqual({ ops: false, intel: false, dta: true });
      expect(onLayoutChange).toHaveBeenCalledTimes(2);

      env.buttons.ops.click();
      expect(env.layout.classList.contains("stage-ops-collapsed")).toBe(false);
      expect(env.buttons.ops.getAttribute("aria-expanded")).toBe("true");
      expect(JSON.parse(env.storage.get(STAGE_PANE_STORAGE_KEY)).default.ops).toBe(true);
      dispose();
      expect(env.disconnect).toHaveBeenCalledTimes(1);
    } finally {
      env.restore();
    }
  });

  it("remembers pane layout per tab and restores it on tab switch", () => {
    const env = setup();
    let tab = "image";
    try {
      const dispose = bindStagePaneControls({ getTab: () => tab });
      env.buttons.ops.click();
      expect(env.layout.classList.contains("stage-ops-collapsed")).toBe(true);

      tab = "live";
      syncStagePaneTab();
      expect(env.layout.classList.contains("stage-ops-collapsed")).toBe(false);
      env.buttons.dta.click();
      expect(env.layout.classList.contains("stage-dta-collapsed")).toBe(true);

      tab = "image";
      syncStagePaneTab();
      expect(env.layout.classList.contains("stage-ops-collapsed")).toBe(true);
      expect(env.layout.classList.contains("stage-dta-collapsed")).toBe(false);
      dispose();
    } finally {
      env.restore();
    }
  });

  it("prunes stored tabs that are no longer registered, keeping the fallback key", () => {
    const pruned = pruneStagePaneStore(
      { image: { ops: false }, live: { dta: false }, removedTab: { ops: false } },
      "default",
    );
    expect(Object.keys(pruned).sort()).toEqual(["image", "live"]);
    expect(Object.keys(pruneStagePaneStore({ default: { ops: true }, gone: {} }, "default"))).toEqual(["default"]);
  });

  it("drops a stale tab entry from storage when a pane is toggled", () => {
    const env = setup({ saved: { removedTab: { ops: false } } });
    let tab = "image";
    try {
      bindStagePaneControls({ getTab: () => tab });
      env.buttons.dta.click();
      const saved = JSON.parse(env.storage.get(STAGE_PANE_STORAGE_KEY));
      expect(saved.removedTab).toBeUndefined();
      expect(saved.image).toEqual({ ops: true, intel: true, dta: false });
    } finally {
      env.restore();
    }
  });

  it("guards the test DOM globals when a previous test leaves a marked layout", () => {
    const env = setup();
    env.layout.dataset.stagePanesBound = "1";
    try {
      expect(bindStagePaneControls()).toBeUndefined();
      expect(env.buttons.ops.listeners.click).toBeUndefined();
    } finally {
      env.restore();
    }
  });

  it("keeps stage controls independent from the DTA chat collapse control", () => {
    const env = setup();
    try {
      bindStagePaneControls();
      // The stage DTA button toggles its outer pane only; it is not the inner chat button.
      env.buttons.dta.click();
      expect(env.layout.classList.contains("stage-dta-collapsed")).toBe(true);
      expect(env.layout.classList.contains("stage-ops-collapsed")).toBe(false);
    } finally {
      env.restore();
    }
  });

  it("falls back to the immediate layout callback without ResizeObserver", () => {
    const env = setup({ hasResizeObserver: false });
    const onLayoutChange = vi.fn();
    try {
      bindStagePaneControls({ onLayoutChange });
      env.buttons.dta.click();
      expect(env.layout.classList.contains("stage-dta-collapsed")).toBe(true);
      expect(onLayoutChange).toHaveBeenCalledTimes(2);
    } finally {
      env.restore();
    }
  });
});
