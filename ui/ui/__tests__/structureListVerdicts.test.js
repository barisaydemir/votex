/**
 * structureListVerdicts.test.js — ✓/✗ düğmeleri GERÇEK `renderStructureList`
 * yolundan sınanır (sahte etiket üretilmez, üretim HTML'i ayrıştırılır).
 *
 * Doğrulanan davranış:
 *   • her yapı kartı iki karar düğmesi taşır (chamber/tunnel/metal/water),
 *   • düğme ölçülen çapayı (`nx`/`ny`) veri olarak taşır — panel ikinci bir
 *     konum kuralı hesaplamaz,
 *   • tıklama `bindStructureVerdictApply` geri çağrısına (focusId, status) verir,
 *   • paketten gelen karar işaretli düğme + rozet + özet satırı olarak görünür.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { state } from "../../app/state.js";
import {
  bindStructureVerdictApply,
  renderStructureList,
} from "../structureList.js";

function attr(tag, name) {
  const match = new RegExp(`${name}="([^"]*)"`).exec(tag || "");
  return match ? match[1] : null;
}

function makeElement({ dataset = {}, className = "", html = "" } = {}) {
  const listeners = new Map();
  return {
    dataset,
    innerHTML: html,
    textContent: "",
    hidden: false,
    className,
    classList: {
      contains: (name) => String(className).split(/\s+/).includes(name),
      toggle() {},
      add() {},
      remove() {},
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    fire(type, event = { stopPropagation() {}, preventDefault() {} }) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
  };
}

/** Üretim HTML'ini kart/düğme düğümlerine çevirir (gerçek çıktı üzerinden). */
function parseCards(html) {
  const cards = [];
  const buttons = [];
  const chunks = String(html || "").split("<article").slice(1);
  for (const chunk of chunks) {
    const openTag = "<article" + chunk.slice(0, chunk.indexOf(">") + 1);
    const body = chunk.slice(chunk.indexOf(">") + 1);
    const focusId = attr(openTag, "data-focus-id");
    const className = attr(openTag, "class") || "";
    const card = makeElement({ dataset: { focusId }, className, html: body });
    cards.push(card);
    for (const tag of body.match(/<button[^>]*>/g) || []) {
      if (!tag.includes("data-verdict")) continue;
      const button = makeElement({
        dataset: {
          focusId: attr(tag, "data-focus-id"),
          kind: attr(tag, "data-kind"),
          verdict: attr(tag, "data-verdict"),
          nx: attr(tag, "data-nx"),
          ny: attr(tag, "data-ny"),
        },
        className: attr(tag, "class") || "",
      });
      buttons.push(button);
      card.buttons = [...(card.buttons || []), button];
    }
  }
  return { cards, buttons };
}

function installFakeDom() {
  const host = makeElement();
  const summary = makeElement();
  // HTML bir kez ayrıştırılır: panelin bağladığı düğümler ile testin
  // tıkladığı düğümler AYNI nesneler olmalı (aksi hâlde dinleyici kaybolur).
  let parsed = { cards: [], buttons: [] };
  let html = "";
  Object.defineProperty(host, "innerHTML", {
    configurable: true,
    get: () => html,
    set: (value) => {
      html = String(value ?? "");
      parsed = parseCards(html);
    },
  });
  host.querySelectorAll = (selector) => {
    if (selector === ".structure-card[data-focus-id]") return parsed.cards;
    if (selector === ".sc-verdict-btn[data-verdict]") return parsed.buttons;
    return [];
  };
  const previous = globalThis.document;
  globalThis.document = {
    getElementById: (id) => (id === "structure-list" ? host : id === "structure-label-summary" ? summary : null),
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  return {
    host,
    summary,
    restore: () => {
      globalThis.document = previous;
    },
  };
}

function surfaceOf(structures = {}) {
  return {
    mapWidthM: 24,
    mapDepthM: 24,
    metricScaleCalibrated: true,
    depthScaleCalibrated: true,
    structures: {
      chambers: [],
      tunnels: [],
      metals: [],
      waters: [],
      ...structures,
    },
  };
}

const room = {
  kind: "room",
  cx: 0.35,
  cy: 0.82,
  rx: 0.02,
  ry: 0.03,
  widthM: 1.2,
  lengthM: 1.6,
  heightM: 1.4,
  topFromSurfaceM: 1.2,
  bottomFromSurfaceM: 2.6,
  confidence: 0.8,
  evidence: { snr: 12, classMargin: 0.6, wallSupport: 0.5, pathSupport: 0.4, reasons: [] },
  geometry: { symmetryIndex: 0.7, label: "Plan simetrisi yüksek" },
};

const tunnel = {
  x0: 0.2,
  y0: 0.1,
  x1: 0.6,
  y1: 0.3,
  direction: "GB",
  heading: "GB",
  bearingDeg: 220,
  widthM: 1.4,
  heightM: 1.8,
  crownFromSurfaceM: 1,
  floorFromSurfaceM: 2.8,
  confidence: 0.7,
  evidence: { snr: 9, classMargin: 0.4, wallSupport: 0.3, pathSupport: 0.8, reasons: [] },
  geometry: {},
};

describe("structureList — saha doğrulama düğmeleri", () => {
  let dom;
  let calls;

  beforeEach(() => {
    dom = installFakeDom();
    calls = [];
    bindStructureVerdictApply((focusId, status) => calls.push([focusId, status]));
    state.displayConfidencePercent = 0;
    state.symmetryPercent = 0;
  });

  afterEach(() => {
    bindStructureVerdictApply(null);
    dom.restore();
    state.surfaceState = null;
  });

  it("her yapı kartı iki karar düğmesi ve ölçülmüş çapa taşır", () => {
    renderStructureList(surfaceOf({ chambers: [room], tunnels: [tunnel] }));
    const { buttons } = parseCards(dom.host.innerHTML);
    expect(buttons).toHaveLength(4);
    const chamberConfirmed = buttons.find((b) => b.dataset.focusId === "chamber-0" && b.dataset.verdict === "confirmed");
    expect(chamberConfirmed.dataset).toMatchObject({ kind: "chamber", nx: "0.35", ny: "0.82" });
    const tunnelRejected = buttons.find((b) => b.dataset.focusId === "tunnel-0" && b.dataset.verdict === "rejected");
    // Tünel çapası iki ucun ortası (0.2+0.6)/2 = 0.4 · (0.1+0.3)/2 = 0.2
    expect(tunnelRejected.dataset).toMatchObject({ kind: "tunnel", nx: "0.4", ny: "0.2" });
    // Konum ölçülemiyorsa boş bırakılır (0 yazılmaz).
    renderStructureList(surfaceOf({ chambers: [{ ...room, cx: undefined, cy: undefined }] }));
    const noAnchor = parseCards(dom.host.innerHTML).buttons[0];
    expect(noAnchor.dataset).toMatchObject({ nx: "", ny: "" });
  });

  it("tıklama (focusId, status) verir — kararı çağıran yazar", () => {
    renderStructureList(surfaceOf({ chambers: [room] }));
    // Panelin GERÇEKTEN bağladığı düğümler üzerinden tıklanır.
    const buttons = dom.host.querySelectorAll(".sc-verdict-btn[data-verdict]");
    for (const button of buttons) button.fire("click");
    expect(calls).toEqual([
      ["chamber-0", "confirmed"],
      ["chamber-0", "rejected"],
    ]);
  });

  it("paketten gelen karar işaretli düğme + rozet + özet olarak görünür", () => {
    const surface = surfaceOf({
      chambers: [room],
      labels: [
        { focusId: "chamber-0", kind: "chamber", status: "confirmed", nx: 0.35, ny: 0.82, at: "2026-01-01T00:00:00" },
      ],
    });
    renderStructureList(surface);
    const { buttons, cards } = parseCards(dom.host.innerHTML);
    const active = buttons.filter((b) => b.className.includes("active"));
    expect(active).toHaveLength(1);
    expect(active[0].dataset.verdict).toBe("confirmed");
    expect(cards[0].innerHTML).toContain("sc-verdict-badge confirmed");
    expect(dom.summary.textContent).toBe("Saha doğrulaması: 1 doğrulandı");
    expect(dom.summary.hidden).toBe(false);
  });

  it("karar yokken rozet ve özet basılmaz", () => {
    renderStructureList(surfaceOf({ chambers: [room] }));
    const { buttons, cards } = parseCards(dom.host.innerHTML);
    expect(buttons.every((b) => !b.className.includes("active"))).toBe(true);
    expect(cards[0].innerHTML).not.toContain("sc-verdict-badge");
    expect(dom.summary.textContent).toBe("");
    expect(dom.summary.hidden).toBe(true);
  });

  it("bozuk/geçersiz etiket listesi render'ı bozmaz", () => {
    renderStructureList(surfaceOf({
      chambers: [room],
      labels: [{ focusId: "chamber-0", kind: "chamber", status: "reviewed" }, null, { focusId: "chamber-9", status: "confirmed" }],
    }));
    const { buttons, cards } = parseCards(dom.host.innerHTML);
    expect(buttons).toHaveLength(2);
    expect(cards[0].innerHTML).not.toContain("sc-verdict-badge");
    expect(dom.summary.hidden).toBe(true);
  });
});
