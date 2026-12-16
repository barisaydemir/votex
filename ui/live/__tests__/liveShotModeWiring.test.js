/**
 * liveShotModeWiring.test.js — ÇEKİM KİPİ düğmeleri (CANLI 3D, panelin üstü).
 *
 * Sözleşme:
 *  - Üç düğme + sabit çekimin tarama alanı kutuları + durum satırı markup'ta.
 *  - Panel düğmeleri bağlar; alan kararı TEK kaynaktan (`captureMode`) gelir —
 *    panel ikinci bir alan/çerçeve kuralı yazmaz.
 *  - Seçili alan çizime geçer: varsayılan dışındaki kaynak (girilen/iz/hedef)
 *    `runLiveTurn`e çerçeve olarak verilir.
 *  - Tercih oturumlar arası taşınır (arayüz belleği).
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { liveFrameNoteText } from "../liveStream.js";

const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panelSrc = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const memorySrc = readFileSync(new URL("../../app/uiMemory.js", import.meta.url), "utf8");

describe("ÇEKİM KİPİ markup — üstte üç düğme", () => {
  it("sabit · hareketli · hedef düğmeleri ve alan kutuları vardır", () => {
    for (const id of ["btn-live-shot-fixed", "btn-live-shot-moving", "btn-live-shot-target"]) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain('id="live-shot-width"');
    expect(html).toContain('id="live-shot-length"');
    expect(html).toContain('id="live-shot-mode-note"');
    // Sabit çekim VARSAYILAN: alan kutuları görünür başlar, sabit düğmesi basılı.
    const start = html.indexOf('id="live-shot-area"');
    expect(start).toBeGreaterThan(-1);
    expect(html.slice(start, start + 200)).not.toContain("hidden");
    const fixedButton = html.slice(html.indexOf('id="btn-live-shot-fixed"'), html.indexOf('id="btn-live-shot-fixed"') + 120);
    expect(fixedButton).toContain('aria-pressed="true"');
    const movingButton = html.slice(html.indexOf('id="btn-live-shot-moving"'), html.indexOf('id="btn-live-shot-moving"') + 120);
    expect(movingButton).toContain('aria-pressed="false"');
  });

  it("çubuk CANLI 3D moduna bağlı ve kayıt destesinin ÜSTÜNDE", () => {
    const bar = html.indexOf('id="live-shot-bar"');
    const deck = html.indexOf('class="screen-deck-head"');
    expect(bar).toBeGreaterThan(-1);
    expect(deck).toBeGreaterThan(bar);
    expect(html.slice(bar - 120, bar + 200)).toContain('data-mod-show="live"');
  });
});

describe("panel bağlantısı — tek alan kuralı", () => {
  it("düğmeler kipi uygular, alan `captureMode`tan çözülür", () => {
    expect(panelSrc).toContain("btn-live-shot-${mode.id}");
    expect(panelSrc).toContain("resolveShotArea({");
    // Panel kendi çerçeve kuralını yazmaz: eski `preferTrack` yolu kalktı.
    expect(panelSrc).not.toContain("preferTrack: true");
  });

  it("sabit kipte nokta yolu izi atlar (fixedDevice), tercih uiMemory'de saklanır", () => {
    expect(panelSrc).toContain("fixedDevice: fixedScanNow()");
    expect(memorySrc).toContain("export function rememberLiveShotMode(");
    expect(panelSrc).toContain("rememberLiveShotMode(panel.shotMode)");
  });

  it("varsayılan dışındaki alan tur çerçevesi olarak geçer", () => {
    expect(panelSrc).toContain('frame: liveArea.source === "fallback" ? null : liveArea.frame');
  });

  it("sabit çekim alanı 'cihazdan' demez — girilen alan yazar", () => {
    // Kaynak `captureMode`tan tura geçer ve çerçeve satırı dürüst kalır.
    expect(panelSrc).toContain('frameSource: liveArea.source === "declared" ? "declared" : "measured"');
    const text = liveFrameNoteText({ widthM: 10, lengthM: 8, source: "declared" });
    expect(text).toContain("girilen tarama alanı");
    expect(text).not.toContain("cihazdan");
    expect(text).not.toContain("ölçülen");
  });

  it("kip ve alan arayüz belleğine yazılır", () => {
    expect(memorySrc).toContain("liveShotMode: shotMode(source.liveShotMode)");
    expect(memorySrc).toContain("liveShotArea: normaliseHybridFrame(source.liveShotArea)");
    expect(panelSrc).toContain("rememberLiveShotMode(panel.shotMode)");
    expect(panelSrc).toContain("rememberLiveShotArea(panel.shotArea)");
  });
});

describe("sözlük — eski ifadeler üretim kaynağında tamamen yok", () => {
  it("ui/**/*.js (test hariç) ve index.html yasaklı ifadeleri içermez", () => {
    const root = fileURLToPath(new URL("../../..", import.meta.url));
    const uiDir = `${root}/ui`;
    const files = readdirSync(uiDir, { recursive: true })
      .map((rel) => String(rel).replace(/\\/g, "/"))
      .filter((rel) => rel.endsWith(".js") && !rel.endsWith(".test.js") && !rel.includes("/__tests__/"))
      .map((rel) => `${uiDir}/${rel}`);
    files.push(`${root}/index.html`);
    const banned = ["konum: ölçüldü", "cihaz izi", "manyetik konum"];
    const hits = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      for (const word of banned) {
        if (src.includes(word)) hits.push(`${file}: ${word}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
