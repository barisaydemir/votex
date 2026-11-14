import { describe, expect, it } from "vitest";
import { POLAR_NO_MEASUREMENT } from "../../live/livePolar.js";
import { planCompassRing } from "../../live/planCompass.js";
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

  it("AÇI DİLİ TEK: aynı derece kutupta ve cetvelde AYNI tarafta", () => {
    // Tek kural (0.4.533): 0° = sağ, 90° = AŞAĞI. Kutup görünümü düşey ekseni
    // aynalarsa aynı ölçüm ekranda ters tarafta görünür (ölçüldü: 3/4 derece).
    // Karşılaştırma ÜRETİM fonksiyonlarıyla: cetvelin kendi taksimatı.
    const size = 320;
    const ring = planCompassRing({ layout: { ox: 0, oy: 0, size } });
    const cy = size / 2;
    const cx = size / 2;
    for (const deg of [0, 90, 180, 270]) {
      const rad = (deg / 180) * Math.PI;
      const canvas = makeCanvas();
      renderLivePolar({
        canvas,
        points: [{ x: Math.cos(rad) * 100, y: Math.sin(rad) * 100, magnetic: 100 }],
        size,
      });
      // Nokta: r ≤ 2 olan tek `arc` (halkalar ≥ 10 px, imleç 5 px).
      const dot = canvas.calls.filter((c) => c[0] === "arc" && c[3] <= 2)[0];
      expect(dot, `${deg}° noktası çizilmedi`).toBeTruthy();
      const polarSide = Math.atan2(dot[2] - cy, dot[1] - cx);
      const tick = ring.ticks.find((t) => t.deg === deg);
      const ringSide = Math.atan2(tick.y1 - cy, tick.x1 - cx);
      // Aynı yön: fark 0 (ekran açısı, y aşağı) — tolerans tuval yuvarlaması.
      expect(Math.abs(Math.atan2(Math.sin(polarSide - ringSide), Math.cos(polarSide - ringSide))))
        .toBeLessThan(0.02);
    }
  });

  it("tuval yoksa yalnız modeli ve künyeyi üretir", () => {
    const note = attr("live-plan-note");
    const model = renderLivePolar({ note, points: [{ x: 1, y: 0, magnetic: 4 }] });
    expect(model.count).toBe(1);
    expect(note.textContent).toContain("1 nokta");
  });
});
