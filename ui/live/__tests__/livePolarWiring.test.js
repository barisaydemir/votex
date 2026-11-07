import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 2B HARİTA KİPİ BAĞLANTISI (markup + panel).
 *
 * Ölçülen iddialar:
 *  - Markup iki kipi de sunar (Metre / Kutup) ve alt başlık tek yuvadır.
 *  - Panel düğmeleri TEK karar yoluna (`setPlanMode`) bağlar; ikinci bir
 *    kip değiştirme yolu yok.
 *  - Kutup kipi `renderLivePolar`ı, metre kipi `renderLivePlan`ı çağırır.
 *  - Kip değişimi `planKey`i sıfırlar (aynı nokta sayısıyla eski kip kalmasın).
 */
const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panel = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const polar = readFileSync(new URL("../livePolar.js", import.meta.url), "utf8");

describe("2B harita kipi", () => {
  it("markup iki düğmeyi ve alt başlık yuvasını taşır", () => {
    expect(html).toContain('id="btn-live-plan-metric"');
    expect(html).toContain('id="btn-live-plan-polar"');
    expect(html).toContain("aria-pressed");
    expect(html).toContain('id="live-plan-sub"');
  });

  it("panel düğmeleri setPlanMode'a bağlar (ikinci kip yolu yok)", () => {
    expect(panel).toContain(
      '$("btn-live-plan-metric")?.addEventListener("click", () => setPlanMode(PLAN_MODES.METRIC));',
    );
    expect(panel).toContain(
      '$("btn-live-plan-polar")?.addEventListener("click", () => setPlanMode(PLAN_MODES.POLAR));',
    );
    // Kip yazan tek yer: `setPlanMode` (başka bir `planMode =` ataması yok).
    const writes = panel.match(/panel\.planMode\s*=(?!=)/g) || [];
    expect(writes.length).toBe(1);
  });

  it("kutup kipi renderLivePolar'ı çağırır, metre kipi renderLivePlan'ı", () => {
    expect(panel).toContain('import { renderLivePlan, renderLivePolar } from "../ui/livePlanView.js";');
    // Konum kaynağı reddi künyeye geçer: kutup kipi de AYNI notu okur (ikinci
    // bir sebep cümlesi yazılmaz).
    // Ölçüm çubuğu yuvası da AYNI çağrıya geçer: iki kip de tek `signedScale`
    // ölçeğini okur (kutup kipinde ayrı rampa yok).
    expect(panel).toContain("renderLivePolar({ canvas, note, scaleEl, points, positionNote: devicePositionShortNote() });");
    expect(panel).toContain("renderLivePlan({");
  });

  it("kutup kipinde 3B kartın sebebi TEK kaynaktan gelir (cümle kopyalanmaz)", () => {
    expect(polar).toContain("export const POLAR_SCENE_OFF_NOTE");
    expect(panel).toContain('import { POLAR_SCENE_OFF_NOTE } from "./livePolar.js";');
    // Panel cümleyi KOPYALAMAZ: metin yalnız sabitten okunur.
    expect(panel).not.toContain("3B yüzey kapalı —");
    // Kapatma kararı da panelde tek yerde: `applyMiniAvailability(polar)`.
    const body = panel.slice(panel.indexOf("function applyMiniAvailability"), panel.indexOf("function renderMini"));
    expect(body).toContain("canvas.hidden = polar");
    expect(body).toContain("panel.miniView?.stop?.()");
    expect(body).toContain("panel.miniView?.start?.()");
  });

  it("kip değişimi planKey'i sıfırlar (tuval eski kipte kalmaz)", () => {
    const body = panel.slice(panel.indexOf("function setPlanMode"), panel.indexOf("function renderPlanMap"));
    expect(body).toContain('panel.planKey = "";');
    expect(body).toContain("renderPlanMap();");
  });
});
