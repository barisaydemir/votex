/**
 * stageFootOverflow.test.js — ALT KÜNYE TAŞMA TESTİ (gerçek tarayıcı yerleşimi).
 *
 * Neden tarayıcı: bu depodaki testler sahte DOM kullanır (`globalThis.document`
 * elle kurulur) ve orada `getBoundingClientRect()` sıfır döner — dar tuvalde
 * "hücre taşmıyor" iddiası sahte DOM'da KURULAMAZ. Sonda `scripts/stageFootOverflow.mjs`
 * gerçek `ui/styles.css`i ve ÜRETİM markup'ını (`ui/ui/stageHud.js` → `.stage-foot`)
 * Chromium'a yükler, EN KÖTÜ DURUM metinlerini basar ve ölçer.
 *
 * Ölçülen iddialar (320 · 360 · 480 px tuval):
 *  - değer metni kendi kutusunda KIRPILMIYOR (`scrollWidth ≤ clientWidth+1`),
 *  - hücreler tuvalin dışına ÇIKMIYOR (`left ≥ 0` · `right ≤ tuval`),
 *  - şerit kendi kutusundan TAŞMIYOR (`scrollWidth ≤ clientWidth+1`).
 *
 * Tarayıcı yoksa test ATLANIR ve gerekçe yazılır — "geçti" denmez.
 */
import { describe, expect, it } from "vitest";
import {
  WORST_TEXT,
  findBrowser,
  measureStageFoot,
} from "../../../scripts/stageFootOverflow.mjs";

const browser = findBrowser();
const WIDTHS = [320, 360, 480];

if (!browser) {
  // Sessiz atlama yok: gerekçe koşum çıktısında görünür.
  console.warn("[stage-foot] taşma ölçümü ATLANDI: Chromium/Chrome bulunamadı");
}

describe.skipIf(!browser)("alt künye taşma ölçümü (gerçek yerleşim)", () => {
  it("en kötü durum metni dar tuvalde kırpılmaz ve tuvalden taşmaz", async () => {
    const out = await measureStageFoot({ widths: WIDTHS, browser });
    expect(out, "tarayıcı ölçüm vermedi").not.toBeNull();
    expect(out.results.map((r) => r.width)).toEqual(WIDTHS);
    for (const r of out.results) {
      // Beş hücre: Derinlik · Mesafe · Görünüm · Hedef · Değerli.
      expect(r.cells).toHaveLength(5);
      expect(r.cells.map((c) => c.id)).toEqual([
        "stage-depth-readout",
        "stage-foot-distance",
        "stage-foot-view",
        "stage-foot-targets",
        "stage-foot-precious",
      ]);
      // Hücre kutusu tuvalin içinde ve metin kırpılmıyor.
      expect({ width: r.width, clipped: r.clipped }).toEqual({ width: r.width, clipped: false });
      expect({ width: r.width, spills: r.spillsViewer }).toEqual({ width: r.width, spills: false });
      // Şerit kendi max-width kutusundan taşmıyor.
      expect({ width: r.width, overflow: r.footOverflow }).toEqual({
        width: r.width,
        overflow: false,
      });
    }
  }, 120_000);

  it("ölçülen metin gerçekten en kötü durumdur (uydurma kısa metin değil)", () => {
    expect(WORST_TEXT["stage-foot-targets"]).toBe(
      "999 tünel · 999 metal · 999 oda · 999 mezar",
    );
    expect(WORST_TEXT["stage-foot-precious"]).toBe("ölçülmedi");
    expect(WORST_TEXT["stage-foot-distance"]).toMatch(/^\d{3},\d m$/);
  });
});
