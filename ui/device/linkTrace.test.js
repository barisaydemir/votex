import { describe, expect, it } from "vitest";
import {
  LINK_STAGE_FAIL_MARK,
  LINK_STAGE_LABELS,
  formatLinkTrace,
  formatStageDuration,
  linkTraceState,
  linkTraceTitle,
  stageLabel,
} from "./linkTrace.js";

/**
 * Bağlantı adım dökümü (saf biçim).
 *
 * Ölçüm Rust'tan (`BtTrace.stages`), burada yalnız TEK satıra çevrilir:
 * adım sırası korunur, koşmayan adım YAZILMAZ, başarısız adım işaretlenir,
 * süre okunamıyorsa sayı uydurulmaz.
 */
describe("bağlantı adım dökümü — süre biçimi", () => {
  it("milisaniye ve saniye aynı satırda okunur", () => {
    expect(formatStageDuration(12)).toBe("12 ms");
    expect(formatStageDuration(999)).toBe("999 ms");
    expect(formatStageDuration(1000)).toBe("1.0 sn");
    expect(formatStageDuration(4200)).toBe("4.2 sn");
    expect(formatStageDuration(60000)).toBe("60.0 sn");
  });

  it("ölçülemeyen süre için sayı UYDURULMAZ", () => {
    for (const bad of [null, undefined, "", "abc", -5, NaN, Infinity]) {
      expect(formatStageDuration(bad), String(bad)).toBe("süre okunamadı");
    }
  });
});

describe("bağlantı adım dökümü — tek satır", () => {
  it("beş adımı sırayla, ayrıntısıyla ve toplamla yazar", () => {
    const line = formatLinkTrace({
      stages: [
        { id: "adapter", ms: 12, ok: true },
        { id: "scan", ms: 4000, ok: true, detail: "7 cihaz" },
        { id: "connect", ms: 640, ok: true },
        { id: "services", ms: 143, ok: true, detail: "3 servis · 12 karakteristik" },
        { id: "notify", ms: 8, ok: true, detail: "3 kanal" },
      ],
      totalMs: 4810,
    });
    expect(line).toBe(
      "adaptör 12 ms · tarama 4.0 sn (7 cihaz) · bağlanma 640 ms · " +
        "servis 143 ms (3 servis · 12 karakteristik) · bildirim 8 ms (3 kanal) · toplam 4.8 sn",
    );
  });

  it("başarısız adımı ✕ ile işaretler, uzun hata metnini satıra kopyalamaz", () => {
    const line = formatLinkTrace({
      stages: [
        { id: "adapter", ms: 12, ok: true },
        { id: "scan", ms: 4000, ok: true, detail: "7 cihaz" },
        { id: "connect", ms: 2100, ok: false },
      ],
      totalMs: 6200,
      error: "Bağlanılamadı: cihaz yanıt vermedi",
    });
    expect(line).toBe(
      `adaptör 12 ms · tarama 4.0 sn (7 cihaz) · ${LINK_STAGE_FAIL_MARK} bağlanma 2.1 sn · toplam 6.2 sn`,
    );
    expect(line).not.toContain("yanıt vermedi");
  });

  it("koşmayan adımı YAZMAZ (tarama hiç çalışmadıysa 'tarama' geçmez)", () => {
    const line = formatLinkTrace({
      stages: [{ id: "connect", ms: 640, ok: true }],
    });
    expect(line).toBe("bağlanma 640 ms");
    expect(line).not.toContain("tarama");
    expect(line).not.toContain("toplam");
  });

  it("döküm yoksa boş dize (panel satırı gizler)", () => {
    expect(formatLinkTrace(null)).toBe("");
    expect(formatLinkTrace({})).toBe("");
    expect(formatLinkTrace({ stages: [] })).toBe("");
    expect(formatLinkTrace({ stages: [null, 3, "x"] })).toBe("");
  });

  it("hata var ama adım işaretlenmemişse sonucu yine söyler", () => {
    const line = formatLinkTrace({
      stages: [{ id: "adapter", ms: 3, ok: true }],
      error: "BT durum kilidi bozuldu",
    });
    expect(line).toBe(`adaptör 3 ms · ${LINK_STAGE_FAIL_MARK} hata`);
  });

  it("bilinmeyen adım kimliği kaybolmaz (ham kimlik yazılır)", () => {
    expect(stageLabel("rescan")).toBe("rescan");
    expect(stageLabel("")).toBe("adım");
    expect(formatLinkTrace({ stages: [{ id: "rescan", ms: 5, ok: true }] })).toBe(
      "rescan 5 ms",
    );
  });

  it("etiket tablosu Rust sabitleriyle aynı beş kimliği taşır", () => {
    expect(Object.keys(LINK_STAGE_LABELS).sort()).toEqual([
      "adapter",
      "connect",
      "notify",
      "scan",
      "services",
    ]);
  });
});

describe("bağlantı adım dökümü — durum ve ipucu", () => {
  it("tam hata metni ipucunda (title) durur", () => {
    expect(linkTraceTitle({ error: " Cihaz bulunamadı " })).toBe("Cihaz bulunamadı");
    expect(linkTraceTitle({ error: null })).toBe("");
    expect(linkTraceTitle(null)).toBe("");
  });

  it("durum hatadan ve adım sonucundan okunur", () => {
    expect(linkTraceState({ stages: [{ ok: true }] })).toBe("ok");
    expect(linkTraceState({ stages: [{ ok: false }] })).toBe("fail");
    expect(linkTraceState({ stages: [{ ok: true }], error: "x" })).toBe("fail");
  });
});
