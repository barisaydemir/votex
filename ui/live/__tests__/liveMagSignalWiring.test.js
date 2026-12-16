import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * CANLI SİNYAL (Rust hattı) — BAĞLANTI (kaynak düzeyinde).
 *
 * Kural: ölçüm ve cümle TEK yerde (`ui/device/magSignal.js`). Panel kendi
 * eşiğini, açısını ya da sayısını kurmaz; akış yolu (`deviceLink`) çerçeveleri
 * o hatta verir ve sıfırlama aynı kapıdan geçer. Komut adları iki dilde aynı
 * olmak zorundadır — biri değişirse test kırılır.
 */
const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");

const panelSrc = read("ui", "live", "livePanel.js");
const deviceSrc = read("ui", "ui", "deviceLink.js");
const apiSrc = read("ui", "api", "tauri.js");
const htmlSrc = read("index.html");
const rustCmdSrc = read("src-tauri", "src", "commands", "mag_cmds.rs");
const rustLibSrc = read("src-tauri", "src", "lib.rs");

function fnBody(src, marker, length = 900) {
  const at = src.indexOf(marker);
  expect(at, `${marker} bulunmalı`).toBeGreaterThan(-1);
  return src.slice(at, at + length);
}

describe("CANLI SİNYAL — panel bağlantısı", () => {
  it("satır CANLI 3D panelinde ve canlı akış satırının yanında", () => {
    expect(htmlSrc).toContain('id="live-mag-signal"');
    const rowAt = htmlSrc.indexOf('id="live-mag-signal"');
    const streamAt = htmlSrc.indexOf('id="live-stream-status"');
    expect(streamAt).toBeGreaterThan(-1);
    expect(rowAt).toBeGreaterThan(streamAt);
    // İki yuva arasında başka panel olmamalı (satır canlı künyenin parçası).
    expect(htmlSrc.slice(streamAt, rowAt)).not.toContain('id="live-mode-note"');
  });

  it("panel metni modülden okur (ikinci eşik/açı hesabı YOK)", () => {
    expect(panelSrc).toContain(
      'import { magSignalFeed, magSignalText } from "../device/magSignal.js";'
    );
    const body = fnBody(panelSrc, 'const signalEl = $("live-mag-signal")', 260);
    expect(body).toContain("magSignalText(magSignalFeed().state(), { replaying })");
    expect(body).not.toContain("toFixed");
    expect(body).not.toContain("atan2");
    expect(body).not.toContain("Math.PI");
  });

  it("oynatma durumu panelde ÖLÇÜLÜR ve metne geçirilir", () => {
    // Pencere sinyal satırına kadar UZANIR: durum satırına defter özeti,
    // konum künyesi ve istikamet sebebi eklendikçe fonksiyon başı uzadı
    // (2200 → 3200 → 3800 → 4200).
    const body = fnBody(panelSrc, "function renderStatus()", 5400);
    expect(body).toContain("const replaying = recordingMode(panel.recording) === LIVE_MODE_REPLAY;");
    expect(body).toContain("{ replaying }");
  });

  it("akış çerçeveleri hatta verilir (aynı baytlar, ikinci ayrıştırıcı yok)", () => {
    // Çerçeve işleme TEK yolda: `feedDevicePayload` — Rust dinleyicisi de
    // sınama kapısı da aynı çözücüyü çağırır (ikinci ayrıştırıcı yok).
    const body = fnBody(deviceSrc, "function feedDevicePayload(payload)", 700);
    expect(body).toContain("magSignalFeed().accept(assembler().pushBase64(payload.b64))");
    // Çerçeveyi panel kendisi süzmez.
    expect(body).not.toContain("length === 12");
    // `bt-data` dinleyicisi doğrudan bu yolu çağırır.
    expect(fnBody(deviceSrc, '"bt-data"', 200)).toContain("feedDevicePayload(");
  });

  it("yeni oturum ve 'Akışı Sıfırla' aynı kapıdan sıfırlar", () => {
    const session = fnBody(deviceSrc, "function resetSessionCounters()", 400);
    expect(session).toContain("magSignalFeed().reset()");
    const button = fnBody(deviceSrc, '$("btn-bt-reset")?.addEventListener', 700);
    expect(button).toContain("magSignalFeed().reset()");
  });

  it("köprü komut adları JS ve Rust tarafında AYNI", () => {
    expect(apiSrc).toContain('invokeDesktop("mag_signal_push", { rows })');
    expect(apiSrc).toContain('invokeDesktop("mag_signal_reset")');
    expect(rustCmdSrc).toContain("pub fn mag_signal_push(");
    expect(rustCmdSrc).toContain("pub fn mag_signal_reset(");
    expect(rustLibSrc).toContain("commands::mag_cmds::mag_signal_push,");
    expect(rustLibSrc).toContain("commands::mag_cmds::mag_signal_reset,");
    expect(rustLibSrc).toContain("mod mag_signal;");
  });
});
