import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LAYOUT_METRICS,
  RECORDING_COLUMN_WIDTHS,
  SCREEN_WIDTHS,
  recordingColumnsValid,
  screenLayoutMetrics,
} from "../screenLayout.js";

/**
 * ÜÇ ÖLÇÜM EKRANININ YERLEŞİM BÜTÇESİ — 1280 / 1440 px.
 *
 * Kilitlenen iddialar:
 *  - gösterge şeridi 5 eşit kolon + 3 px boşlukla panel içeriğine TAM oturur,
 *  - kayıt tablosu `table-layout: fixed` + %100 genişlikle panel içeriğini
 *    aşmaz; 8 sütun yüzdeleri toplamı 100'dür,
 *  - CSS'teki gerçek değerler buradaki ölçüm modeliyle aynıdır (kayma olursa
 *    test kırmızı olur),
 *  - üç gösterge kabuğu ve KAYIT ANALİZİ sağ grubu `index.html`te vardır.
 */
const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panelSource = readFileSync(new URL("../../recording/recordingPanel.js", import.meta.url), "utf8");

const cssBlock = (selector) => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return "";
  const end = css.indexOf("}", start);
  return end < 0 ? "" : css.slice(start, end + 1);
};

describe("yerleşim bütçesi — 1280 ve 1440 px", () => {
  for (const width of SCREEN_WIDTHS) {
    it(`${width} px: sol/sağ panel içeriği ve sahne pozitif, taşma 0`, () => {
      const metrics = screenLayoutMetrics(width);
      expect(metrics).not.toBeNull();
      expect(metrics.viewport).toBe(width);
      expect(metrics.leftPanelWidthPx).toBe(LAYOUT_METRICS.leftColumnPx);
      expect(metrics.rightPanelWidthPx).toBe(LAYOUT_METRICS.rightColumnPx);
      expect(metrics.stageWidthPx).toBeGreaterThan(0);
      // Sahne 1280'de bile daralmaz (3 kolon + boşluklar sığar).
      expect(metrics.stageWidthPx).toBeGreaterThanOrEqual(400);
      expect(metrics.leftPanelContentPx).toBeGreaterThan(300);
      expect(metrics.rightPanelContentPx).toBeGreaterThan(290);
      expect(metrics.overflowPx).toBe(0);
    });
  }

  it("gösterge şeridi: 5 kolon + 4 boşluk = panel içeriği (taşma yok)", () => {
    for (const width of SCREEN_WIDTHS) {
      const metrics = screenLayoutMetrics(width);
      const used = metrics.indicatorColumnPx * 5 + 4 * LAYOUT_METRICS.indicatorGapPx;
      expect(used).toBeCloseTo(metrics.leftPanelContentPx, 6);
      // "OYNATMA" + ikon + kutu payı sığar; değer metni ellipsis'e düşer.
      expect(metrics.indicatorColumnPx).toBeGreaterThanOrEqual(LAYOUT_METRICS.indicatorLabelMinPx);
    }
  });

  it("kayıt tablosu: sütunlar panel içeriğini tam böler, toplam taşma 0", () => {
    expect(recordingColumnsValid()).toBe(true);
    for (const width of SCREEN_WIDTHS) {
      const metrics = screenLayoutMetrics(width);
      const used = metrics.tableColumnPx.reduce((sum, px) => sum + px, 0);
      expect(used).toBeCloseTo(metrics.tableWidthPx, 6);
      expect(metrics.tableWidthPx).toBe(metrics.rightPanelContentPx);
      // En dar sütun bile hücre içi kırılmayla okunur (çöp sütun yok).
      expect(Math.min(...metrics.tableColumnPx)).toBeGreaterThan(20);
    }
  });

  it("geçersiz genişlik ve bozuk sütun listesi ölçüm üretmez", () => {
    expect(screenLayoutMetrics(0)).toBeNull();
    expect(screenLayoutMetrics(Number.NaN)).toBeNull();
    expect(recordingColumnsValid([50, 50])).toBe(false);
    expect(recordingColumnsValid([...RECORDING_COLUMN_WIDTHS.slice(0, 7), 20])).toBe(false);
    expect(recordingColumnsValid([...RECORDING_COLUMN_WIDTHS.slice(0, 7), 0])).toBe(false);
  });
});

describe("CSS sözleşmesi — ölçüm modeliyle birebir", () => {
  it("3 kolonlu masaüstü ızgara ve panel payı ölçümle aynı", () => {
    expect(css).toMatch(/grid-template-columns:\s*minmax\(350px, 400px\) minmax\(0, 1fr\) minmax\(300px, 340px\)/);
    const layout = cssBlock(".layout");
    expect(layout).toMatch(/gap:\s*0\.75rem/);
    expect(layout).toMatch(/padding:\s*0\.75rem/);
    const panel = cssBlock(".panel");
    expect(panel).toMatch(/padding:\s*0\.85rem/);
  });

  it("gösterge şeridi 5 eşit kolon; taşan değer ellipsis (kırpma değil)", () => {
    const strip = cssBlock(".screen-indicators");
    expect(strip).toMatch(/grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/);
    expect(strip).toMatch(/gap:\s*3px/);
    const chip = cssBlock(".screen-indicator");
    expect(chip).toMatch(/min-width:\s*0/);
    const value = cssBlock(".screen-indicator .ind-value");
    expect(value).toMatch(/text-overflow:\s*ellipsis/);
    expect(value).toMatch(/white-space:\s*nowrap/);
  });

  it("kayıt tablosu sabit yerleşim + %100; hücre kırılır, yatay kaydırma yok", () => {
    expect(cssBlock(".recording-table")).toMatch(/table-layout:\s*fixed/);
    expect(cssBlock(".recording-table")).toMatch(/width:\s*100%/);
    expect(cssBlock("#recording-rows")).toMatch(/overflow-x:\s*hidden/);
    const cells = cssBlock(".recording-table th, .recording-table td");
    expect(cells).toMatch(/overflow-wrap:\s*anywhere/);
    // Eski `nowrap` kuralları geri gelmesin: dar sütunda taşmanın kaynağıydı.
    expect(cssBlock(".recording-table .recording-size")).not.toMatch(/white-space:\s*nowrap/);
    // Çok satırlı seçicide `cssBlock` eşleşmez; kuralın tamamını regex ile ara.
    expect(css).not.toMatch(/\.recording-table \.recording-capture[^{]*\{[^}]*white-space:\s*nowrap/);
  });

  it("panel colgroup sütunları TEK kaynaktan üretilir", () => {
    expect(panelSource).toContain("RECORDING_COLUMN_WIDTHS");
    expect(panelSource).toContain("<colgroup>");
    expect(panelSource).toContain("width:${pct}%");
  });

  it("üç gösterge kabuğu ve KAYIT ANALİZİ sağ grubu yerinde", () => {
    for (const [id, screen] of [
      ["live-indicators", "live"],
      ["radar-indicators", "radar"],
      ["recording-indicators", "recording"],
    ]) {
      expect(html).toContain(`id="${id}" data-indicators="${screen}"`);
    }
    expect(html).toContain('id="intel-recording" data-intel-mod="recording"');
    // Tek ad alanı: eski KAYIT ANALİZİ kopyası geri gelmesin.
    expect((html.match(/id="recording-name"/g) || []).length).toBe(1);
  });
});
