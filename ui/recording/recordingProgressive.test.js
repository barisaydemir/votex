import { describe, expect, it, vi } from "vitest";

/**
 * KAYIT ANALİZİ → ZİNCİR SÖZLEŞMESİ: kayıt yolu `radarDepthFromRecording`i
 * İLERLEMELİ açar (`progressive: true`) — canlı oturumun veri büyürken yaptığı
 * koşunun birleşiği. Zincir burada SAHTELENİR: ölçülen şey analiz sonucu değil,
 * kayıt yolunun hangi kapıyı açtığıdır (kilit).
 */
const h = vi.hoisted(() => ({ calls: [] }));

vi.mock("../radar/radarReplay.js", () => ({
  radarDepthFromRecording: async (options) => {
    h.calls.push(options);
    return {
      ok: true,
      fileName: "test.bin",
      points: 0,
      built: { cells: [], frame: { widthM: 10, lengthM: 10 }, gridRes: 10, stats: { bounds: null } },
      recording: null,
      analysis: { detections: [], depth: null, depthUnit: "birim" },
    };
  },
}));

import { analyzeRecording } from "./recordingAnalysis.js";

describe("analyzeRecording — ilerlemeli zincir", () => {
  it("kayıt yolu zinciri progressive:true ile açar", async () => {
    h.calls.length = 0;
    await analyzeRecording({ path: "test.bin", file: { base64: "AA==" } });
    expect(h.calls.length).toBe(1);
    expect(h.calls[0].progressive).toBe(true);
  });

  it("hassasiyet verilirse zincire AYNEN geçer, verilmezse anahtar hiç yazılmaz", async () => {
    h.calls.length = 0;
    await analyzeRecording({ path: "test.bin", file: { base64: "AA==" }, sensitivity: 65 });
    await analyzeRecording({ path: "test.bin", file: { base64: "AA==" } });
    expect(h.calls[0].sensitivity).toBe(65);
    // Varsayılan uydurulmaz: anahtar yoksa zincirin kendi varsayılanı geçerlidir.
    expect("sensitivity" in h.calls[1]).toBe(false);
  });
});
