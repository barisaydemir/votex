import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCREEN_ACTIONS, paintScreenActions } from "../screenActions.js";

const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");

function fakeButton() {
  return {
    textContent: "",
    title: "",
    disabled: false,
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
  };
}

function fakeHost(tab, buttons) {
  return {
    id: `${tab}-actions`,
    dataset: { screenActions: tab },
    querySelector(selector) {
      const match = /data-action="([^"]+)"/.exec(String(selector));
      return match ? buttons[match[1]] || null : null;
    },
  };
}

function fakeDoc(hosts) {
  return {
    querySelectorAll: (selector) => (selector === "[data-screen-actions]" ? hosts : []),
    getElementById: (id) => hosts.find((host) => host.id === id) || null,
  };
}

/** Üç ekranın çubuklarını sahte DOM'da kurar (her yuva ayrı düğüm). */
function makeScreens() {
  return ["live", "radar", "recording"].map((tab) => {
    const buttons = {};
    for (const action of SCREEN_ACTIONS) buttons[action.key] = fakeButton();
    return { tab, buttons, host: fakeHost(tab, buttons) };
  });
}

function actionBlock(tab) {
  const start = html.indexOf(`id="${tab}-actions"`);
  expect(start).toBeGreaterThan(0);
  // Çubuk yalnız düğmelerden oluşur: ilk `</div>` kabın kapanışıdır (komşu
  // çubuğa taşma yok).
  const end = html.indexOf("</div>", start);
  expect(end).toBeGreaterThan(start);
  return html.slice(start, end);
}

/**
 * ORTAK EYLEM STANDARDI — üç ölçüm ekranı (CANLI 3D · 3D RADAR · KAYIT
 * ANALİZİ) aynı dört eylemi aynı sırada, aynı etiketle ve aynı yerde görür.
 * Kilitlenen iddialar: sıra/etiket tek kaynak, index.html'de düğme metni YOK,
 * her ekranın kendi kimlikleri var ve kimlikler tekildir. Hangi düğmenin
 * hangi işlevi çağırdığı `screenActionWiring.test.js`te kilitlidir.
 */
describe("ortak eylemler — tek standart", () => {
  it("dört eylem kanonik sırada: sığdır · temizle · analiz · CSV", () => {
    expect(SCREEN_ACTIONS.map((action) => action.key)).toEqual(["fit", "clear", "analyze", "csv"]);
    expect(SCREEN_ACTIONS.map((action) => action.label)).toEqual(["Sığdır", "Temizle", "Analiz et", "CSV"]);
    expect(SCREEN_ACTIONS.map((action) => `${action.icon} ${action.label}`)).toEqual([
      "⛶ Sığdır",
      "🧹 Temizle",
      "▶ Analiz et",
      "🧾 CSV",
    ]);
    for (const action of SCREEN_ACTIONS) expect(action.title.length).toBeGreaterThan(10);
  });

  it("üç ekranın düğmesine aynı metni/ipucunu basar", () => {
    const screens = makeScreens();
    paintScreenActions(fakeDoc(screens.map((screen) => screen.host)));
    for (const { buttons } of screens) {
      for (const action of SCREEN_ACTIONS) {
        const btn = buttons[action.key];
        expect(btn.textContent).toBe(`${action.icon} ${action.label}`);
        expect(btn.title).toBe(action.title);
        expect(btn.attrs["aria-label"]).toContain(action.label);
      }
    }
  });

  it("durum alanlarına dokunmaz — açık/kapalıyı panelin kendi ölçütü yazar", () => {
    const screens = makeScreens();
    screens[0].buttons.analyze.disabled = true;
    paintScreenActions(fakeDoc(screens.map((screen) => screen.host)));
    expect(screens[0].buttons.analyze.disabled).toBe(true);
    expect(screens[1].buttons.analyze.disabled).toBe(false);
  });

  it("DOM'suz ortamda sessizce döner", () => {
    expect(() => paintScreenActions(null)).not.toThrow();
  });
});

describe("index.html sözleşmesi", () => {
  it("üç eylem çubuğu ve her birinde dört yuva AYNI sırada", () => {
    const hosts = [...html.matchAll(/data-screen-actions="([^"]+)"/g)].map((m) => m[1]);
    expect([...hosts].sort()).toEqual(["live", "radar", "recording"]);
    for (const tab of hosts) {
      const actions = [...actionBlock(tab).matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);
      expect(actions).toEqual(["fit", "clear", "analyze", "csv"]);
    }
  });

  it("düğme metni markup'ta YOK — etiket tek kaynaktan boyanır", () => {
    for (const action of SCREEN_ACTIONS) {
      const empty = new RegExp(`<button[^>]*data-action="${action.key}"[^>]*>\\s*</button>`, "g");
      expect((html.match(empty) || []).length).toBe(3);
    }
  });

  it("eylem düğmesi kimlikleri tekil (aynı düğme iki ekranda yok)", () => {
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    const seen = new Set();
    const duplicates = ids.filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
    expect(duplicates).toEqual([]);
  });
});
