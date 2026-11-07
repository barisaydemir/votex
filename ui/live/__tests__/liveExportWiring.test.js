import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * HİBRİT KÖPRÜSÜ + OYNATMA HEDEFİ — panelin GERÇEK kaynağı üzerinden.
 *
 * Ölçülen iddialar:
 *  - Kartın `.dat + 2B görüntü` düğmesi ve not yuvası vardır.
 *  - Dışa aktarım TEK dönüşümden geçer (`live/acquisitionExport`) ve iki dosyayı
 *    native kaydetme diyaloguyla yazar (`.dat` metin, `.png` data URL).
 *  - "Son kaydı yükle" artık BOŞ kayıt seçmez: hedef kuralı `sessionRecord`te
 *    (`recordReplayTarget`), panel kendi kuralını yazmaz.
 *  - Liste boş kaydı gizlemez, "· boş" diye işaretler ve varsayılan seçim en
 *    yeni DOLU kayıttır.
 */
const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panelSrc = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");

describe("HİBRİT dışa aktarımı — markup", () => {
  it("düğme ve not yuvası vardır", () => {
    expect(html).toContain('id="btn-live-export-hybrid"');
    expect(html).toContain('id="live-export-note"');
    expect(html).toContain("💾 .dat + 2B görüntü");
  });
});

describe("HİBRİT dışa aktarımı — panel bağlantısı", () => {
  it("tek dönüşüm yolu: acquisitionExport + iki kaydetme diyalogu", () => {
    expect(panelSrc).toContain('import { hybridExportPlan } from "./acquisitionExport.js";');
    expect(panelSrc).toContain("hybridExportPlan({ points })");
    // Nokta listesi haritanın çizdiği liste (ikinci okuma yolu yok).
    expect(panelSrc).toContain("panel.scene?.points");
    expect(panelSrc).toContain("planPoints()");
    // .dat METİN, .png data URL olarak aynı komutla yazılır.
    expect(panelSrc).toContain("plan.datName");
    expect(panelSrc).toContain('canvas.toDataURL("image/png")');
    expect(panelSrc).toContain("plan.imageName");
    expect(panelSrc).toContain("HİBRİT sekmesinde veri (.dat) + görüntü (.png) olarak yükleyin");
  });

  it("dışa aktarım kapısı panelde TEKRARLANMAZ (3 nokta/kapsam kuralı modülde)", () => {
    expect(panelSrc).not.toContain("HYBRID_EXPORT_MIN_POINTS");
    expect(panelSrc).not.toContain("aynı konumda");
  });

  it("yüklü kayıt varsa TAMAMI yazılır (oynatma dilimi değil)", () => {
    // `planPoints()` oynatma modunda dilim döndürür: `.dat` veri setidir.
    expect(panelSrc).toContain("recording && Array.isArray(recording.points) ? recording.points");
    expect(panelSrc).toContain("loadedPoints && loadedPoints.length ? loadedPoints : planPoints()");
  });

  it("konum taşımayan kayıtta SEBEP yazılır (\"nokta yok\" ile susulmaz)", () => {
    expect(panelSrc).toContain("panel.recording?.roles?.positionNote");
  });
});

describe("oynatma hedefi — boş kayıt atlanır", () => {
  it("panel hedefi `recordReplayTarget`ten okur", () => {
    expect(panelSrc).toContain("recordReplayTarget,");
    expect(panelSrc).toContain("function replayTarget()");
    expect(panelSrc).toContain("recordReplayTarget({");
    expect(panelSrc).toContain("currentPath: deviceSession.record()?.path || \"\"");
  });

  it("boş kayıt atlanınca SESSİZ geçilmez (not yazılır)", () => {
    expect(panelSrc).toContain('if (target.reason) {');
    expect(panelSrc).toContain('$("live-replay-note")');
  });

  it("liste boş kaydı işaretler ve en yeni DOLU kaydı seçer", () => {
    expect(panelSrc).toContain("Number(row.bytes) > 0 ? row.label : `${row.label} · boş`");
    expect(panelSrc).toContain("rows.find((row) => Number(row.bytes) > 0)");
  });
});
