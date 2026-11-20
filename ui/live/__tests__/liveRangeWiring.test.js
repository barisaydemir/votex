/**
 * liveRangeWiring.test.js — menzil/yön BAĞLANTISI (kaynak kilidi).
 *
 * Ölçülen iddialar:
 *  - Yuva `#live-range-note` vardır ve panel onu `analysis.rangeNote`tan basar.
 *  - Panel referansı probun SON ölçüm noktasından geçirir; ikinci bir "prob
 *    konumu" kaynağı yazmaz.
 *  - Birim kararı TEK yerde (`probeRangeUnit`): konum kapısı reddettiyse metre
 *    iddiası yok.
 *  - Satır ve 3B etiket AYNI `rangeText`i okur; `liveAnalysis` kendi `atan2`/
 *    `hypot`unu yazmaz (kural `hybrid/targetRange`te).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const html = read("../../../index.html");
const panel = read("../livePanel.js");
const analysis = read("../liveAnalysis.js");
const scene = read("../liveScene.js");

describe("menzil/yön bağlantısı", () => {
  it("panel yuvası vardır ve analiz notundan ayrı basılır", () => {
    expect(html).toContain('id="live-range-note"');
    expect(panel).toContain('$("live-range-note")');
    expect(panel).toContain("analysis.rangeNote");
  });

  it("referans probun SON ölçüm noktasıdır (ikinci konum kaynağı yok)", () => {
    expect(panel).toContain("from: lastMeasurementPoint(panel.scene.points)");
    // Birim tek kez okunur; konum kestirimi ve menzil aynı değeri kullanır.
    expect(panel).toContain("const positionUnit = probeRangeUnit()");
    expect(panel).toContain("unit: positionUnit");
    expect(panel).not.toContain("unit: probeRangeUnit()");
  });

  it("birim kararı tek yerde: konum kapısı reddettiyse metre iddiası yok", () => {
    const start = panel.indexOf("function probeRangeUnit()");
    expect(start).toBeGreaterThan(-1);
    const body = panel.slice(start, start + 700);
    expect(body).toContain("positionNote");
    expect(body).toContain("return note.trim() ? null : \"m\";");
  });

  it("liste satırı tespitin rangeText'ini yazar", () => {
    expect(panel).toContain("det?.rangeText");
    expect(panel).toContain("+ rangeText");
  });

  it("3B etiket aynı rangeText'i okur", () => {
    expect(scene).toContain("det.rangeText");
    expect(scene).toContain("makeTextSprite(text,");
  });

  it("mesafe/açı kuralı hybrid/targetRange'ten gelir; live kendi hesabını yazmaz", () => {
    expect(analysis).toContain('from "../hybrid/targetRange.js"');
    expect(analysis).not.toContain("Math.atan2(");
    expect(analysis).not.toContain("Math.hypot(");
  });
});
