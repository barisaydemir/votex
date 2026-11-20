import { describe, it, expect, beforeEach } from "vitest";
import {
  CHANNEL_METADATA,
  RADAR_CHANNEL_MONITOR_IDS,
  createChannelMonitorState,
  updateChannelMonitor,
  tareChannelMonitor,
  resetChannelMonitorStats,
  togglePauseChannelMonitor,
  renderChannelMonitorDOM,
} from "../channelMonitor.js";

describe("channelMonitor", () => {
  let state;

  beforeEach(() => {
    state = createChannelMonitorState();
  });

  it("12 kanalın başlangıç durumu doğru oluşturulur", () => {
    expect(state.channels.length).toBe(12);
    expect(state.channels[0].name).toBe("#1");
    expect(state.channels[1].name).toBe("#2");
    expect(state.channels[1].hint).toContain("Eğim X");
    expect(state.channels[3].hint).toContain("Manyetik Bx");
    expect(state.channels[6].hint).toContain("Yön X");
    expect(state.isPaused).toBe(false);
    expect(state.frameCount).toBe(0);
  });

  it("gelen 12 sayısal satırı doğru ayrıştırır ve min/max hesaplar", () => {
    const row1 = [-14, 857, 596, -1, 7, 5, 46, -236, -56, 192, 0, 9];
    const ok = updateChannelMonitor(state, row1, 1000);
    expect(ok).toBe(true);
    expect(state.frameCount).toBe(1);
    expect(state.channels[0].value).toBe(-14);
    expect(state.channels[1].value).toBe(857);
    expect(state.channels[1].min).toBe(857);
    expect(state.channels[1].max).toBe(857);

    // İkinci satır
    const row2 = [-10, 860, 590, 50, 10, -5, 48, -235, -54, 250, 0, 10];
    updateChannelMonitor(state, row2, 1100);
    expect(state.frameCount).toBe(2);
    expect(state.channels[1].min).toBe(857);
    expect(state.channels[1].max).toBe(860);
    expect(state.channels[1].value).toBe(860);
    expect(state.channels[1].delta).toBe(3); // 860 - 857
  });

  it("vektör normlarını doğru hesaplar", () => {
    // #2=857, #3=596 -> hypot = sqrt(857^2 + 596^2) ≈ 1044
    // #4=-1, #5=7, #6=5 -> hypot ≈ 8.6 -> 9
    // #7=46, #8=-236, #9=-56 -> hypot = sqrt(46^2 + 236^2 + 56^2) ≈ 247
    const row = [-14, 857, 596, -1, 7, 5, 46, -236, -56, 192, 0, 9];
    updateChannelMonitor(state, row, 1000);

    expect(state.vectors.tilt.norm).toBe(1044);
    expect(state.vectors.tilt.isGravity).toBe(true);
    expect(state.vectors.tilt.note).toContain("Yerçekimi/Eğim");

    expect(state.vectors.magnetic.norm).toBe(9);
    expect(state.vectors.orientation.norm).toBe(247);
  });

  it("tare (sıfırlama) baseline ve delta hesaplamasını günceller", () => {
    const row1 = [10, 100, 200, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    updateChannelMonitor(state, row1, 1000);

    tareChannelMonitor(state);
    expect(state.channels[0].baseline).toBe(10);
    expect(state.channels[0].delta).toBe(0);

    const row2 = [15, 120, 190, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    updateChannelMonitor(state, row2, 1200);
    expect(state.channels[0].delta).toBe(5); // 15 - 10
    expect(state.channels[1].delta).toBe(20); // 120 - 100
    expect(state.channels[2].delta).toBe(-10); // 190 - 200
  });

  it("dondurma (pause) sırasında yeni kareleri işlemez", () => {
    const row1 = [10, 20, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    updateChannelMonitor(state, row1, 1000);
    expect(state.frameCount).toBe(1);

    togglePauseChannelMonitor(state);
    expect(state.isPaused).toBe(true);

    const row2 = [99, 99, 99, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const ok = updateChannelMonitor(state, row2, 1200);
    expect(ok).toBe(false);
    expect(state.frameCount).toBe(1);
    expect(state.channels[0].value).toBe(10);
  });

  it("resetChannelMonitorStats min/max ve baseline'ı sıfırlar", () => {
    const row1 = [10, 20, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    updateChannelMonitor(state, row1, 1000);
    const row2 = [50, 80, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    updateChannelMonitor(state, row2, 1100);

    expect(state.channels[0].min).toBe(10);
    expect(state.channels[0].max).toBe(50);

    resetChannelMonitorStats(state);
    expect(state.channels[0].min).toBe(50);
    expect(state.channels[0].max).toBe(50);
    expect(state.channels[0].baseline).toBe(null);
  });

  it("renderChannelMonitorDOM DOM stub ile hatasız güncellenir", () => {
    const elements = new Map();
    const doc = {
      getElementById: (id) => elements.get(id) || null,
      createElement: (tag) => {
        const el = {
          tagName: tag,
          className: "",
          id: "",
          textContent: "",
          style: {},
          children: [],
          classList: {
            add(c) { this._classes = this._classes || new Set(); this._classes.add(c); },
            remove(c) { this._classes?.delete(c); },
            toggle(c, force) { if (force) this.add(c); else this.remove(c); },
            contains(c) { return Boolean(this._classes?.has(c)); },
          },
          appendChild(child) { this.children.push(child); },
          replaceChildren() { this.children = []; },
        };
        return el;
      },
    };

    // Temel yuvaları kaydet
    elements.set("live-channel-monitor-count", doc.createElement("span"));
    elements.set("btn-channel-pause", doc.createElement("button"));
    elements.set("val-vec-tilt", doc.createElement("span"));
    elements.set("val-vec-mag", doc.createElement("span"));
    elements.set("val-vec-orient", doc.createElement("span"));
    const gridEl = doc.createElement("div");
    elements.set("live-channel-grid", gridEl);

    const row = [-14, 857, 596, -1, 7, 5, 46, -236, -56, 192, 0, 9];
    updateChannelMonitor(state, row, 1000);

    renderChannelMonitorDOM(doc, state);

    expect(elements.get("live-channel-monitor-count").textContent).toContain("1 paket");
    expect(elements.get("val-vec-tilt").textContent).toContain("1044 LSB");
    expect(elements.get("val-vec-mag").textContent).toContain("9 LSB");
    expect(elements.get("val-vec-orient").textContent).toContain("247 LSB");
    expect(gridEl.children.length).toBe(12);
  });

  it("Kanal #10 değeri ekranda 4 haneye tamamlanır; diğer kanallar değişmez", () => {
    const elements = new Map();
    const doc = {
      getElementById: (id) => elements.get(id) || null,
      createElement: (tag) => ({
        tagName: tag,
        className: "",
        id: "",
        textContent: "",
        style: {},
        children: [],
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        appendChild(child) { this.children.push(child); },
        replaceChildren() { this.children = []; },
      }),
    };
    const slot = (id) => elements.set(id, doc.createElement("div"));
    ["live-channel-monitor-count", "btn-channel-pause", "val-vec-tilt", "val-vec-mag", "val-vec-orient", "live-channel-grid"].forEach(slot);

    // Kanal #10 (indeks 9) = 559, Kanal #2 (indeks 1) = -245, Kanal #1 = -14
    for (let i = 1; i <= 12; i++) elements.set(`ch-val-${i}`, doc.createElement("div"));
    const row = [-14, -245, 596, -1, 7, 5, 46, -236, -56, 559, 0, 9];
    updateChannelMonitor(state, row, 1000);
    renderChannelMonitorDOM(doc, state);

    const valueOf = (index) => elements.get(`ch-val-${index}`).textContent;
    expect(valueOf(10)).toBe("0559");
    expect(valueOf(2)).toBe("-245");
    expect(valueOf(1)).toBe("-14");
    // Kayıt/durum ham kalır: yalnız ekran pad edilir.
    expect(state.channels[9].value).toBe(559);

    // Negatif Kanal #10 değeri: işaret + 4 hane.
    updateChannelMonitor(state, [-14, -245, 596, -1, 7, 5, 46, -236, -56, -245, 0, 9], 1100);
    renderChannelMonitorDOM(doc, state);
    expect(valueOf(10)).toBe("-0245");
    expect(valueOf(2)).toBe("-245");
    expect(state.channels[9].value).toBe(-245);
  });

  it("İKİ YÜZEY aynı durumu basar: radar kimlikleri canlı kimliklerle çakışmaz", () => {
    const elements = new Map();
    const doc = {
      getElementById: (id) => elements.get(id) || null,
      createElement: (tag) => ({
        tagName: tag,
        className: "",
        id: "",
        textContent: "",
        style: {},
        children: [],
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        appendChild(child) { this.children.push(child); },
        replaceChildren() { this.children = []; },
      }),
    };
    const slot = (id) => elements.set(id, doc.createElement("div"));
    ["live-channel-monitor-count", "btn-channel-pause", "val-vec-tilt", "val-vec-mag", "val-vec-orient", "live-channel-grid",
      "radar-channel-monitor-count", "radar-btn-channel-pause", "radar-val-vec-tilt", "radar-val-vec-mag", "radar-val-vec-orient", "radar-channel-grid"].forEach(slot);

    updateChannelMonitor(state, [-14, 857, 596, -1, 7, 5, 46, -236, -56, 192, 0, 9], 1000);
    renderChannelMonitorDOM(doc, state);
    renderChannelMonitorDOM(doc, state, RADAR_CHANNEL_MONITOR_IDS);

    for (const id of ["live-channel-monitor-count", "radar-channel-monitor-count"]) {
      expect(elements.get(id).textContent).toContain("1 paket");
    }
    for (const id of ["val-vec-tilt", "radar-val-vec-tilt"]) {
      expect(elements.get(id).textContent).toContain("1044 LSB");
    }
    expect(elements.get("live-channel-grid").children.length).toBe(12);
    expect(elements.get("radar-channel-grid").children.length).toBe(12);
    const radarRowIds = elements.get("radar-channel-grid").children[0].children
      .map((c) => c.id)
      .filter(Boolean);
    expect(radarRowIds.length).toBeGreaterThan(0);
    expect(radarRowIds.every((id) => id.startsWith("radar-"))).toBe(true);
    expect(radarRowIds).toContain("radar-ch-val-1");
    // CANLI kartının satırları radar ön eki TAŞIMAZ (ID çakışması yok).
    const liveRowIds = elements.get("live-channel-grid").children[0].children
      .map((c) => c.id)
      .filter(Boolean);
    expect(liveRowIds).toContain("ch-val-1");
    expect(liveRowIds.some((id) => id.startsWith("radar-"))).toBe(false);
  });
});
