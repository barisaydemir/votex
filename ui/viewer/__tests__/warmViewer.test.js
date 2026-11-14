import { afterEach, describe, expect, it } from "vitest";

import { state } from "../../app/state.js";
import { scheduleIdleViewerWarm, warmViewerOnce } from "../warmViewer.js";

const original = state.renderer;

const resetWarm = () => {
  const warm = globalThis.__votexWarm;
  if (warm) warm.status = "idle";
};

afterEach(() => {
  state.renderer = original;
  resetWarm();
});

describe("warmViewer", () => {
  it("renderer ZATEN kuruluysa ısıtma sahneye dokunmaz (ikinci derleme yok)", async () => {
    resetWarm();
    const renderer = {
      info: { programs: [], memory: { textures: 0, geometries: 0 } },
      domElement: { parentElement: null, remove() {} },
      render() {},
    };
    state.renderer = renderer;
    const ran = await warmViewerOnce();
    expect(ran).toBe(false);
    // Aynı renderer duruyor: ısıtma ne yenisini kurar ne tuvali söker.
    expect(state.renderer).toBe(renderer);
    expect(renderer.domElement.parentElement).toBeNull();
    expect(globalThis.__votexWarm.status).toBe("skipped");
    expect(globalThis.__votexWarm.steps).toContain("renderer-already");
  });

  it("ısıtma bittiyse/durduysa bir daha koşmaz", async () => {
    resetWarm();
    globalThis.__votexWarm.status = "done";
    state.renderer = null;
    const ran = await warmViewerOnce();
    expect(ran).toBe(false);
    expect(globalThis.__votexWarm.steps).not.toContain("environment");
  });

  it("zamanlama ilk etkileşimi bekler: açılışta istek YOK", async () => {
    resetWarm();
    const requested = [];
    const originalRic = globalThis.requestIdleCallback;
    const originalSt = globalThis.setTimeout;
    globalThis.requestIdleCallback = (cb) => { requested.push(cb); return 1; };
    globalThis.setTimeout = (cb) => { requested.push(cb); return 1; };
    try {
      scheduleIdleViewerWarm();
      // Yalnız dinleyiciler kuruldu: ne idle ne timer istendi.
      expect(requested).toHaveLength(0);
      expect(globalThis.__votexWarm.status).toBe("idle");
    } finally {
      globalThis.setTimeout = originalSt;
      if (originalRic === undefined) delete globalThis.requestIdleCallback;
      else globalThis.requestIdleCallback = originalRic;
    }
  });
});
