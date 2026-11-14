import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  STAGE_FULLSCREEN_CLASS,
  STAGE_FULLSCREEN_ID,
  bindStageFullscreen,
  setStageFullscreen,
  stageFullscreenActive,
  stageFullscreenLabel,
  syncStageFullscreenButton,
  toggleStageFullscreen,
} from "../stageFullscreen.js";

const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");

function fakeDoc({ saha = "1" } = {}) {
  const classes = new Set();
  const listeners = new Map();
  const button = {
    hidden: true,
    textContent: "",
    title: "",
    dataset: {},
    handlers: {},
    addEventListener: (name, fn) => {
      button.handlers[name] = fn;
    },
  };
  const body = {
    dataset: saha ? { saha } : {},
    classList: {
      contains: (name) => classes.has(name),
      toggle: (name, on) => {
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
    },
    appendChild: vi.fn((node) => { node.parentNode = body; }),
  };
  const win = { Event: class { constructor(type) { this.type = type; } }, dispatchEvent: vi.fn() };
  const host = { id: "viewer", parentNode: null, nextSibling: null, __fullscreenHome: null };
  const stageParent = {
    insertBefore: vi.fn((node) => { node.parentNode = stageParent; }),
    appendChild: vi.fn((node) => { node.parentNode = stageParent; }),
  };
  host.parentNode = stageParent;
  const doc = {
    body,
    defaultView: win,
    button,
    host,
    stageParent,
    getElementById: (id) => {
      if (id === STAGE_FULLSCREEN_ID) return button;
      if (id === "viewer") return host;
      return null;
    },
    addEventListener: (name, fn) => {
      const list = listeners.get(name) || [];
      list.push(fn);
      listeners.set(name, list);
    },
    fire: (name, event = {}) => (listeners.get(name) || []).forEach((fn) => fn(event)),
  };
  return doc;
}

describe("tablet 3B tam ekran (CSS kaplama)", () => {
  it("yalnız saha kipinde görünür; masaüstünde gizli", () => {
    const desktop = fakeDoc({ saha: null });
    expect(syncStageFullscreenButton({ doc: desktop })).toEqual({ field: false, active: false });
    expect(desktop.button.hidden).toBe(true);

    const tablet = fakeDoc();
    syncStageFullscreenButton({ doc: tablet });
    expect(tablet.button.hidden).toBe(false);
    expect(tablet.button.textContent).toBe("⛶ Tam ekran");
  });

  it("açınca sınıf eklenir, yazı çevrilir, kapatınca geri döner", () => {
    const doc = fakeDoc();
    bindStageFullscreen({ doc });

    expect(toggleStageFullscreen(doc)).toBe(true);
    expect(stageFullscreenActive(doc)).toBe(true);
    expect(doc.body.classList.contains(STAGE_FULLSCREEN_CLASS)).toBe(true);
    expect(doc.button.textContent).toBe(stageFullscreenLabel(true));
    expect(doc.defaultView.dispatchEvent).toHaveBeenCalledTimes(1);

    expect(toggleStageFullscreen(doc)).toBe(false);
    expect(stageFullscreenActive(doc)).toBe(false);
    expect(doc.button.textContent).toBe("⛶ Tam ekran");
  });

  it("açarken #viewer body'ye taşınır, kapanınca eski yerine döner", () => {
    const doc = fakeDoc();
    setStageFullscreen(doc, true);
    expect(doc.body.appendChild).toHaveBeenCalledWith(doc.host);
    setStageFullscreen(doc, false);
    expect(doc.stageParent.insertBefore).toHaveBeenCalledWith(doc.host, null);
  });

  it("Escape tam ekrandan çıkarır (dokunmatikte de)", () => {
    const doc = fakeDoc();
    bindStageFullscreen({ doc });
    setStageFullscreen(doc, true);
    doc.fire("keydown", { key: "Escape" });
    expect(stageFullscreenActive(doc)).toBe(false);
  });

  it("düğme index.html'de var ve varsayılan olarak hidden", () => {
    expect(html).toContain(`id="${STAGE_FULLSCREEN_ID}"`);
    expect(html).toMatch(new RegExp(`id="${STAGE_FULLSCREEN_ID}"[^>]*hidden`));
  });

  it("CSS kaplaması #viewer'ı sabit ve tam boy yapar", () => {
    const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
    expect(css).toContain(`body.${STAGE_FULLSCREEN_CLASS} #viewer`);
    expect(css).toMatch(new RegExp(`body\\.${STAGE_FULLSCREEN_CLASS} #viewer[\\s\\S]*position: fixed`));
  });
});
