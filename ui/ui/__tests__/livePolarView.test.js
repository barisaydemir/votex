import { describe, expect, it } from "vitest";
import { POLAR_NO_MEASUREMENT } from "../../live/livePolar.js";
import { renderLivePolar } from "../livePlanView.js";

/**
 * KUTUP HARİTASI ÇİZİMİ (tuval).
 *
 * Ölçülen iddialar:
 *  - Halka sayısı sabit (4), halka etiketi ÖLÇÜLEN |B| üst sınırından.
 *  - Açı etiketleri 0/90/180/270; nokta sayısı = ölçüm sayısı.
 *  - Ölçüm yoksa nokta/halka ÇİZİLMEZ, künye "ölçüm yok" der.
 */
function makeCanvas() {
  const calls = [];
  const ctx = {
    calls,
    clearRect: (...a) => calls.push(["clearRect", ...a]),
    fillRect: (...a) => calls.push(["fillRect", ...a]),
    beginPath: () => calls.push(["beginPath"]),
    arc: (...a) => calls.push(["arc", ...a]),
    moveTo: (...a) => calls.push(["moveTo", ...a]),
    lineTo: (...a) => calls.push(["lineTo", ...a]),
    stroke: () => calls.push(["stroke"]),
    fill: () => calls.push(["fill"]),
    fillText: (...a) => calls.push(["fillText", ...a]),
    save: () => calls.push(["save"]),
    restore: () => calls.push(["restore"]),
    setLineDash: () => {},
    drawImage: () => {},
  };
  return { calls, width: 0, height: 0, getContext: () => ctx };
}

const attr = (id) => ({ id, textContent: "" });

describe("renderLivePolar", () => {
  it("halkaları, açı etiketlerini ve noktaları çizer", () => {
    const canvas = makeCanvas();
    const note = attr("live-plan-note");
    const model = renderLivePolar({
      canvas,
      note,
      points: [
        { x: 10, y: 0, magnetic: 10 },
        { x: 0, y: 10, magnetic: 20 },
        { x: -10, y: 0, magnetic: 30 },
      ],
      size: 320,
    });
    expect(model.count).toBe(3);
    expect(canvas.width).toBe(320);
    expect(canvas.height).toBe(320);
    const arcs = canvas.calls.filter((c) => c[0] === "arc");
    // 4 halka + 3 nokta + 1 imleç halkası.
    expect(arcs.length).toBe(4 + 3 + 1);
    const texts = canvas.calls.filter((c) => c[0] === "fillText").map((c) => c[1]);
    for (const deg of ["0°", "90°", "180°", "270°"]) expect(texts).toContain(deg);
    // Halka etiketleri ölçülen üst sınırdan (30 birim) — birim iddiası yok.
    expect(texts).toContain("30 birim");
    expect(texts).toContain("8 birim");
    expect(texts.some((t) => /nT/.test(t))).toBe(false);
    expect(note.textContent).toContain("kutup görünümü");
    expect(note.textContent).toContain("3 nokta");
  });

  it("ölçüm yoksa halka ve nokta çizmez, künye susmaz", () => {
    const canvas = makeCanvas();
    const note = attr("live-plan-note");
    renderLivePolar({ canvas, note, points: [], size: 320 });
    expect(canvas.calls.filter((c) => c[0] === "arc").length).toBe(0);
    expect(canvas.calls.filter((c) => c[0] === "fillText").length).toBe(4); // yalnız 4 açı etiketi
    expect(note.textContent).toBe(POLAR_NO_MEASUREMENT);
  });

  it("tuval yoksa yalnız modeli ve künyeyi üretir", () => {
    const note = attr("live-plan-note");
    const model = renderLivePolar({ note, points: [{ x: 1, y: 0, magnetic: 4 }] });
    expect(model.count).toBe(1);
    expect(note.textContent).toContain("1 nokta");
  });
});
