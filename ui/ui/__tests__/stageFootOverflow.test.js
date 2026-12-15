/**
 * stageFootOverflow.test.js — ALT KÜNYE TAŞMA TESTİ (gerçek tarayıcı yerleşimi).
 *
 * Sahte DOM'da `getBoundingClientRect()` sıfır döner, yani dar tuvalde
 * "hücre taşmıyor" iddiası orada KURULAMAZ. Sonda `scripts/stageFootOverflow.mjs`
 * gerçek `ui/styles.css`i ve ÜRETİM markup'ını Chromium'a yükler, en kötü durum
 * metinlerini basar ve ölçer.
 *
 * Ölçülen iddialar (320 · 360 · 480 px tuval): değer kırpılmaz · hücre tuval
 * dışına çıkmaz · şerit kendi kutusundan taşmaz.
 *
 * Tarayıcı yoksa test ATLANIR ve gerekçe yazılır — "geçti" denmez.
 */
import { describe, expect, it } from "vitest";
import { findBrowser, measureStageFoot } from "../../../scripts/stageFootOverflow.mjs";

const browser = findBrowser();
const WIDTHS = [320, 360, 480];
// Beş hücre: Derinlik · Mesafe · Görünüm · Hedef · Değerli.
const CELLS = [
  "stage-depth-readout",
  "stage-foot-distance",
  "stage-foot-view",
  "stage-foot-targets",
  "stage-foot-precious",
];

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
      const at = `${r.width}px`;
      expect(r.cells.map((c) => c.id), `${at} · hücre kümesi`).toEqual(CELLS);
      expect(r.clipped, `${at} · metin kırpık`).toBe(false);
      expect(r.spillsViewer, `${at} · hücre tuval dışında`).toBe(false);
      expect(r.footOverflow, `${at} · şerit taştı`).toBe(false);
    }
    // Pay ÖLÇÜLDÜ (iddia değişmedi): gerçek Chromium yerleşimi yüksüz 2,6 s;
    // 20 yakıcılı yapay yükte 122–135 s (120 s pay tam sınırdaydı, iki koşuda
    // aştı). 300 s = ölçülen en kötünün ~2,2 katı.
  }, 300_000);
});
