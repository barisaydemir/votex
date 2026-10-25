import { describe, expect, it } from "vitest";
import {
  PROBE_SAMPLE_PREVIEW_CHARS,
  decodeProbeSample,
  probeResultText,
  probeSampleText,
  probeState,
} from "./linkProbe.js";

/**
 * Port denemesi metni (saf).
 *
 * Saha: cihaz Bluetooth üzerinden SPP (COM) ile konuşur; doğru port/baud
 * seçimi bu ölçümle yapılır. Kural: "veri geldi" yalnız BAYT SAYISI > 0 ise
 * yazılır, "port açılamadı" ayrı söylenir, örnek uydurulmaz.
 */
const b64 = (text) => Buffer.from(text, "binary").toString("base64");

describe("port denemesi — sonuç metni", () => {
  it("veri geldiğinde sayıları ve yolu yazar", () => {
    const line = probeResultText({
      port: "COM5",
      baud: 9600,
      bytes: 348,
      chunks: 7,
      waitedMs: 2400,
      timedOut: false,
    });
    expect(line).toBe(
      "COM5 · 9600 baud · 2.4 sn dinlendi · 348 bayt (7 paket) geldi — bu port veri veriyor",
    );
    expect(probeState({ bytes: 348 })).toBe("ok");
  });

  it("veri gelmediğinde sebep yolunu söyler, 'bağlandı' demez", () => {
    const line = probeResultText({ port: "COM5", baud: 115200, bytes: 0, chunks: 0, waitedMs: 2500 });
    expect(line).toContain("veri gelmedi");
    expect(line).toContain("baud yanlış olabilir");
    expect(line).not.toContain("geldi —");
    expect(probeState({ bytes: 0 })).toBe("fail");
  });

  it("port açılamadı hatası ölçüm gibi sunulmaz", () => {
    const line = probeResultText({ error: "COM9 açılamadı: erişim reddedildi" });
    expect(line).toBe("Port denemesi: COM9 açılamadı: erişim reddedildi");
    expect(probeState({ error: "x", bytes: 10 })).toBe("fail");
  });

  it("boş/bozuk girdi metin üretmez", () => {
    expect(probeResultText(null)).toBe("");
    expect(probeResultText({})).toContain("veri gelmedi");
  });
});

describe("port denemesi — örnek önizlemesi", () => {
  it("yazdırılabilir baytları metin olarak gösterir", () => {
    expect(decodeProbeSample(b64('{"bx":1.2}\n'))).toBe('{"bx":1.2}\n');
  });

  it("ikili veriyi hex gösterir (metin gibi göstermez)", () => {
    const binary = String.fromCharCode(0x00, 0x01, 0xfe, 0xff, 0x80, 0x7f);
    const decoded = decodeProbeSample(b64(binary));
    expect(decoded).toBe("00 01 fe ff 80 7f");
  });

  it("önizleme sınırı aşılmaz ve örnek yoksa satır yazılmaz", () => {
    const long = decodeProbeSample(b64("x".repeat(500)));
    expect(long.length).toBe(PROBE_SAMPLE_PREVIEW_CHARS);
    expect(probeSampleText({ sampleB64: null })).toBe("");
    expect(probeSampleText({ sampleB64: "!!!bozuk" })).toBe("");
    expect(probeSampleText({ sampleB64: b64("OK") })).toBe("ilk baytlar: OK");
  });
});
