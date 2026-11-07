import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * ADAY HAVUZ BAĞLANTISI (veri → panel → sahne).
 *
 * Ölçülen iddialar:
 *  - Çözüm ham #10/#12 dizilerini taşır (`deviceAxes`).
 *  - Kayıt eksenleri oynatma dilimiyle taşır (`recordingAxesSlice`).
 *  - Panel seri dalında havuzu kurar, harita dalında kaldırır.
 *  - Künye tek kaynaktan gelir (`poolNoteText`) — panel cümle kurmaz.
 */
const panel = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const stream = readFileSync(new URL("../liveStream.js", import.meta.url), "utf8");
const recording = readFileSync(new URL("../liveRecording.js", import.meta.url), "utf8");
const scene = readFileSync(new URL("../liveScene.js", import.meta.url), "utf8");

describe("aday havuz bağlantısı", () => {
  it("çözüm cihaz eksenlerini taşır", () => {
    expect(stream).toContain("legacyRowsToDeviceAxes");
    expect(stream).toContain("deviceAxes");
  });

  it("kayıt eksenleri dilimle taşır", () => {
    expect(recording).toContain("recordingAxesSlice");
    expect(panel).toContain("recordingAxesSlice(panel.recording, played)");
  });

  it("panel seri dalında havuzu kurar, harita dalında kaldırır", () => {
    expect(panel).toContain("poolFrameFromDeviceAxes({ lidar: axes?.lidar, scan: axes?.scan })");
    expect(panel).toContain("showLivePool(");
    expect(panel).toContain("subPoolFrames({ lidar: axes.lidar, scan: axes.scan })");
    expect(panel).toContain("clearLivePool(state.scene);");
  });

  it("harita dalında gizli havuzun sebebi nota yazılır (sessiz kaybolma yok)", () => {
    expect(panel).toContain("poolHeldNoteText()");
    // Yalnız konumsuz kayıt (seri ok, nokta yok) gizli sayılır — konumlu
    // kaydın replay'i harita çizer, havuz değil.
    expect(panel).toContain("panel.recording?.series?.ok === true");
    // Künye modülden gelir, panel cümle kurmaz.
    expect(panel).not.toContain("sahnede harita var");
  });

  it("künye tek kaynaktan gelir, sahne kendi cümlesini kurmaz", () => {
    expect(panel).toContain("poolNoteText(poolFrame)");
    expect(scene).not.toContain("aday havuz");
  });

  it("sahne havuz grubunu dışa açar", () => {
    expect(scene).toContain("export function showLivePool");
    expect(scene).toContain("export function clearLivePool");
    expect(scene).toContain("LIVE_POOL_NAME");
  });
});
