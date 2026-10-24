import { describe, expect, it, vi } from "vitest";

/* `scripts/e2e_live_note.mjs` başlatıcıyı AYNEN kullanır (Vite + Chromium +
 * CDP). Burada tarayıcı açmadan yalnız SÖZLEŞMESİ kilitlenir: hangi viewportlar,
 * hangi sayfa betiği ve ölçüm tablosunun biçimi. Satır sayısının kendisi
 * gerçek tarayıcıda ölçülür (`npm run test:e2e:live-note`). */

const run = vi.fn(async () => ({
  report: { checks: [], info: { viewports: {} }, errors: [] },
  started: {},
}));

vi.mock("./e2e_panel_framing.mjs", () => ({
  runE2ePanelFraming: (opts, deps) => run(opts, deps),
  parseArgs: () => ({ url: "http://localhost:1442/", port: 9333, launch: true, server: true }),
  formatReport: () => "",
  stopStarted: () => {},
  summarize: () => ({ ok: true }),
}));

const { formatWidths, runLiveNoteE2e } = await import("./e2e_live_note.mjs");

describe("e2e kadraj satırı koşumu", () => {
  it("dar koşulları KENDİSİ kurar: 360 · 320 · 300 px viewportları", async () => {
    run.mockClear();
    await runLiveNoteE2e({ url: "http://localhost:1442/" });
    const [opts, deps] = run.mock.calls[0];
    expect(opts.viewports).toEqual([360, 320, 300]);
    // Sayfa betiği gerçek paneli ölçen betiktir (başka bir betik değil).
    expect(deps.pageScript).toContain("#live-frame-note");
    expect(deps.pageScript).toContain("getClientRects");
  });

  it("verilen viewportlar EZİLMEZ", async () => {
    run.mockClear();
    await runLiveNoteE2e({ url: "http://localhost:1442/", viewports: [300] });
    expect(run.mock.calls[0][0].viewports).toEqual([300]);
  });

  it("ölçüm tablosu panel/satır genişliklerini yazar", () => {
    const text = formatWidths({
      info: {
        viewports: {
          "300px": { panelWidth: 264, noteWidth: 219, maxLines: 2, rows: { "kayit/iki": 2 } },
        },
      },
    });
    expect(text).toContain("viewport 300px → panel 264 px · not 219 px · en uzun 2 satır");
    // Ölçüm yoksa tablo YAZILMAZ (uydurma satır yok).
    expect(formatWidths({})).toBe("");
  });
});
