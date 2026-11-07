import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installDomStubs, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";
import { magSeries } from "../../live/liveSeries.js";
import { renderLiveSeries } from "../liveSeriesView.js";

/**
 * |B| TEK HAT ÇİZİMİ.
 *
 * Kilitlenen iddialar:
 *  1. Hat parça sayısı = ölçüm sayısı − 1; her parça kendi değerinin renginde.
 *  2. Eksen yazıları ÖLÇÜLEN uç değerler + "ölçüm sırası" (konum iddiası yok).
 *  3. Seri yoksa hat çizilmez, künye susmaz.
 *  4. Ölçüm çubuğu AYNI `signedScale`ten dolar (çubuk ile hat ayrışamaz).
 */
function makeCanvas() {
  const calls = [];
  const ctx = {
    calls,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "",
    textBaseline: "",
    clearRect: (...a) => calls.push(["clearRect", ...a]),
    fillRect: (...a) => calls.push(["fillRect", ...a]),
    strokeRect: (...a) => calls.push(["strokeRect", ...a]),
    beginPath: () => calls.push(["beginPath"]),
    moveTo: (...a) => calls.push(["moveTo", ...a]),
    lineTo: (...a) => calls.push(["lineTo", ...a]),
    arc: (...a) => calls.push(["arc", ...a]),
    stroke: () => calls.push(["stroke"]),
    fill: () => calls.push(["fill"]),
    fillText: (...a) => calls.push(["fillText", ...a]),
  };
  return { calls, width: 0, height: 0, getContext: () => ctx };
}

const attr = (id) => ({ id, textContent: "" });

let savedCreate;
beforeEach(() => {
  installDomStubs();
  savedCreate = globalThis.document.createElement;
  globalThis.document.createElement = (tag) => ({
    tag,
    className: "",
    textContent: "",
    dataset: {},
    style: {},
    children: [],
    setAttribute() {},
    appendChild(child) {
      this.children.push(child);
      return child;
    },
  });
});

afterEach(() => {
  globalThis.document.createElement = savedCreate;
  restoreDomStubs();
});

describe("renderLiveSeries", () => {
  it("ölçülen |B| hattını çizer: parça = ölçüm − 1", () => {
    const canvas = makeCanvas();
    const note = attr("live-plan-note");
    const series = magSeries([120, 140, 130, 160]);
    const model = renderLiveSeries({ canvas, note, series, size: 320 });

    expect(model.ok).toBe(true);
    expect(canvas.width).toBe(320);
    expect(canvas.height).toBe(320);
    // 3 yatay kılavuz çizgisi (max · orta · min) + 3 hat parçası (ölçüm − 1).
    expect(canvas.calls.filter((c) => c[0] === "lineTo")).toHaveLength(3 + 3);
    expect(canvas.calls.filter((c) => c[0] === "moveTo")).toHaveLength(3 + 3);
    // Son ölçüm imleci (konum iddiası değil, "ölçüm burada bitti").
    expect(canvas.calls.filter((c) => c[0] === "arc")).toHaveLength(1);
    expect(note.textContent).toBe(series.note);
  });

  it("eksen yazıları ölçülen uç değerler + ölçüm sırası", () => {
    const canvas = makeCanvas();
    const series = magSeries([12340, 12380, 12360]);
    renderLiveSeries({ canvas, series });
    const texts = canvas.calls.filter((c) => c[0] === "fillText").map((c) => c[1]);
    expect(texts).toContain("12340");
    expect(texts).toContain("12380");
    expect(texts).toContain("ölçüm sırası 1…3");
    // Konum birimi (metre) eksende GEÇMEZ — bu bir harita değil, ölçüm serisi.
    for (const text of texts) expect(text).not.toMatch(/^-?\d+([.,]\d+)? m$/);
  });

  it("seri yoksa hat çizilmez, künye sebebi yazar", () => {
    const canvas = makeCanvas();
    const note = attr("live-plan-note");
    const series = magSeries([]);
    renderLiveSeries({ canvas, note, series, positionNote: "konum yok — çift eğim/yönelim" });
    expect(canvas.calls.filter((c) => c[0] === "lineTo")).toHaveLength(0);
    expect(note.textContent).toContain("konum yok — çift eğim/yönelim");
    expect(note.textContent).toContain("|B| serisi çizilmedi");
  });

  it("boş dilim çizilmez (eksen/sayı uydurulmaz)", () => {
    const canvas = makeCanvas();
    const note = attr("live-plan-note");
    const series = magSeries([120, 140, 130]);
    const view = { ...series, samples: [] };
    const model = renderLiveSeries({ canvas, note, series: view });
    expect(model.samples).toEqual([]);
    expect(canvas.calls.filter((c) => c[0] === "lineTo")).toHaveLength(0);
    expect(note.textContent).toContain("|B| tek hat");
  });

  it("ölçüm çubuğu aynı ölçekten dolar (hat ile çubuk ayrışamaz)", () => {
    const canvas = makeCanvas();
    const scaleEl = { dataset: {}, textContent: "", children: [], setAttribute() {}, appendChild(c) { this.children.push(c); return c; } };
    const series = magSeries([-40, 10, 90]);
    renderLiveSeries({ canvas, scaleEl, series });
    expect(scaleEl.dataset.state).toBe("ok");
    const ticks = scaleEl.children.find((c) => c.className === "scale-ticks");
    expect(ticks.children).toHaveLength(21);
    // Sıfır çizgisi ölçeğin kendi `zeroFrac`ından (hepsi pozitifse yok).
    const zero = scaleEl.children.find((c) => c.className === "scale-zero");
    expect(zero).toBeTruthy();
  });

  it("tuval yoksa yalnız model + künye", () => {
    const note = attr("live-plan-note");
    const series = magSeries([5, 6, 7]);
    const model = renderLiveSeries({ note, series });
    expect(model.count).toBe(3);
    expect(note.textContent).toContain("3 ölçüm");
  });
});
