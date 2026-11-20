import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  SAHA_AWAKE_ID,
  SAHA_DISPLAY_STATUS_ID,
  SAHA_FULLSCREEN_CLASS,
  SAHA_FULLSCREEN_ID,
  bindTabletDisplay,
  createScreenWakeLock,
  fullscreenButtonText,
  wakeButtonText,
  wakeStatusText,
} from "../tabletDisplay.js";

const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");

function fakeWakeLock() {
  const lock = {
    release: vi.fn(async () => {}),
    addEventListener: vi.fn(),
  };
  return lock;
}

function fakeDoc({ saha = "1", visibilityState = "visible", fullscreenRejects = false, withVideo = false } = {}) {
  const classes = new Set();
  const listeners = new Map();
  const video = withVideo
    ? {
      style: {},
      paused: true,
      muted: false,
      loop: false,
      playsInline: false,
      setAttribute: vi.fn(),
      play: vi.fn(async function play() { this.paused = false; }),
      pause: vi.fn(function pause() { this.paused = true; }),
    }
    : null;
  const button = (id) => {
    const el = {
      id,
      hidden: false,
      textContent: "",
      title: "",
      attrs: {},
      handlers: {},
      addEventListener: (name, fn) => {
        el.handlers[name] = fn;
      },
      removeEventListener: (name) => {
        delete el.handlers[name];
      },
      setAttribute: (name, value) => {
        el.attrs[name] = value;
      },
    };
    return el;
  };
  const awake = button(SAHA_AWAKE_ID);
  const fullscreen = button(SAHA_FULLSCREEN_ID);
  const status = button(SAHA_DISPLAY_STATUS_ID);
  const body = {
    dataset: saha ? { saha } : {},
    appendChild: vi.fn((node) => { node.parentNode = body; }),
    classList: {
      contains: (name) => classes.has(name),
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
    },
  };
  const doc = {
    body,
    createElement: withVideo ? vi.fn(() => video) : undefined,
    video,
    visibilityState,
    fullscreenElement: null,
    documentElement: {
      requestFullscreen: vi.fn(async () => {
        if (fullscreenRejects) throw new Error("reddedildi");
        doc.fullscreenElement = doc.documentElement;
      }),
    },
    exitFullscreen: vi.fn(async () => {
      doc.fullscreenElement = null;
    }),
    getElementById: (id) => {
      if (id === SAHA_AWAKE_ID) return awake;
      if (id === SAHA_FULLSCREEN_ID) return fullscreen;
      if (id === SAHA_DISPLAY_STATUS_ID) return status;
      return null;
    },
    addEventListener: (name, fn) => {
      const list = listeners.get(name) || [];
      list.push(fn);
      listeners.set(name, list);
    },
    removeEventListener: (name, fn) => {
      const list = listeners.get(name) || [];
      listeners.set(name, list.filter((item) => item !== fn));
    },
    fire: (name, event = {}) => (listeners.get(name) || []).forEach((fn) => fn(event)),
  };
  return { doc, awake, fullscreen, status, classes };
}

function fakeNavigator({ supported = true, fail = false } = {}) {
  const locks = [];
  const wakeLock = {
    request: vi.fn(async () => {
      if (fail) throw new Error("izin yok");
      const lock = fakeWakeLock();
      locks.push(lock);
      return lock;
    }),
  };
  return { navigatorLike: supported ? { wakeLock } : {}, wakeLock, locks };
}

describe("tablet ekranı — uyanık tutma", () => {
  it("düğme ve durum metinleri durumu dürüstçe yazar", () => {
    expect(wakeButtonText({ supported: false })).toContain("destek yok");
    expect(wakeButtonText({ supported: true, active: false })).toBe("☀ Ekranı aç");
    expect(wakeButtonText({ supported: true, active: true })).toBe("☀ Ekran açık");
    expect(wakeStatusText({ supported: true, active: true })).toContain("uykuya geçmez");
    expect(wakeStatusText({ supported: true, active: false, error: "izin yok" })).toContain("izin yok");
    expect(fullscreenButtonText(true)).toContain("çık");
    expect(fullscreenButtonText(false)).toBe("⛶ Tam ekran");
  });

  it("kilit ister, bırakır; arka planda istemez, görünür olunca tazeler", async () => {
    const { doc } = fakeDoc();
    const { navigatorLike, wakeLock } = fakeNavigator();
    const wake = createScreenWakeLock({ navigatorLike, documentLike: doc });
    expect(await wake.acquire()).toBe(true);
    expect(wakeLock.request).toHaveBeenCalledWith("screen");
    expect(wake.state.active).toBe(true);

    doc.visibilityState = "hidden";
    expect(await wake.sync()).toBe(false);
    await wake.release();
    expect(wake.state.active).toBe(false);

    doc.visibilityState = "visible";
    expect(await wake.acquire()).toBe(true);
    expect(wake.state.active).toBe(true);
  });

  it("Wake Lock yoksa çökmez, desteklenmiyor der", async () => {
    const { doc } = fakeDoc();
    const wake = createScreenWakeLock({ navigatorLike: {}, documentLike: doc });
    expect(await wake.acquire()).toBe(false);
    expect(wake.state.supported).toBe(false);
    expect(wake.state.error).toContain("Wake Lock");
  });

  it("güvenli bağlam yoksa sessiz video yedeğiyle uyanık tutar", async () => {
    const { doc } = fakeDoc({ withVideo: true });
    const wake = createScreenWakeLock({ navigatorLike: {}, documentLike: doc });
    expect(wake.state.supported).toBe(true);
    expect(await wake.acquire()).toBe(true);
    expect(wake.state.mode).toBe("video");
    expect(doc.video.muted).toBe(true);
    expect(doc.video.loop).toBe(true);
    expect(doc.video.play).toHaveBeenCalled();
    await wake.release();
    expect(doc.video.pause).toHaveBeenCalled();
    expect(wake.state.active).toBe(false);
  });

  it("saha kipinde kendiliğinden açılır; düğme kapatır", async () => {
    const { doc, awake, status } = fakeDoc();
    const { navigatorLike, locks } = fakeNavigator();
    const display = bindTabletDisplay({ doc, navigatorLike });
    await Promise.resolve();
    expect(locks).toHaveLength(1);
    expect(awake.textContent).toBe("☀ Ekran açık");
    expect(status.textContent).toContain("uykuya geçmez");

    await awake.handlers.click();
    expect(awake.textContent).toBe("☀ Ekranı aç");
    display.destroy();
  });
});

describe("tablet ekranı — tam ekran ve yatay", () => {
  it("native tam ekranı dener, yatay kilidi ister; çıkışta bırakır", async () => {
    const { doc, fullscreen, classes } = fakeDoc();
    const { navigatorLike } = fakeNavigator();
    const orientation = { lock: vi.fn(async () => {}), unlock: vi.fn() };
    const display = bindTabletDisplay({
      doc,
      navigatorLike,
      screenLike: { orientation },
    });
    await display.enter();
    expect(doc.documentElement.requestFullscreen).toHaveBeenCalled();
    expect(classes.has(SAHA_FULLSCREEN_CLASS)).toBe(true);
    expect(orientation.lock).toHaveBeenCalledWith("landscape");
    expect(fullscreen.textContent).toContain("çık");

    await display.exit();
    expect(classes.has(SAHA_FULLSCREEN_CLASS)).toBe(false);
    expect(orientation.unlock).toHaveBeenCalled();
  });

  it("native API reddedilirse CSS kaplamasıyla tam ekran olur", async () => {
    const { doc, classes } = fakeDoc({ fullscreenRejects: true });
    const { navigatorLike } = fakeNavigator();
    const display = bindTabletDisplay({ doc, navigatorLike, screenLike: {} });
    await display.enter();
    expect(doc.fullscreenElement).toBe(null);
    expect(classes.has(SAHA_FULLSCREEN_CLASS)).toBe(true);
    await display.exit();
    expect(classes.has(SAHA_FULLSCREEN_CLASS)).toBe(false);
  });

  it("markup düğmeleri ve CSS yatay/tam ekran kuralları var", () => {
    expect(html).toContain(`id="${SAHA_AWAKE_ID}"`);
    expect(html).toContain(`id="${SAHA_FULLSCREEN_ID}"`);
    expect(html).toContain(`id="${SAHA_DISPLAY_STATUS_ID}"`);
    expect(html).toContain("viewport-fit=cover");
    expect(css).toContain(`body[data-saha="1"].${SAHA_FULLSCREEN_CLASS} .top`);
    expect(css).toMatch(/@media \(orientation: landscape\)[\s\S]*body\[data-saha="1"\] #panel-stage/);
  });
});
