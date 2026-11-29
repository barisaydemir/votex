import { describe, it, expect } from "vitest";
import { FRAME_LEGEND, composeFrameImage, frameCaptionLines } from "./recordingFrame.js";

describe("3B kare künyesi", () => {
  it("kayıt adı + hüküm sayıları + birim/derinlik + görsel dil anahtarı", () => {
    const lines = frameCaptionLines({
      fileName: "cihaz-ble-20261124.bin",
      counts: { total: 7, draw: 5, candidate: 2, drop: 3 },
      unit: "m",
      depthText: "tespit derinliği -3,20 … -1,00 m (merkez)",
      approved: 1,
    });
    expect(lines[0]).toBe("cihaz-ble-20261124.bin");
    expect(lines[1]).toBe("7 tespit · 5 dolu · 2 aday · 3 ele · 1 operatör onaylı");
    expect(lines[2]).toBe("birim: m · tespit derinliği -3,20 … -1,00 m (merkez)");
    expect(lines[3]).toBe(FRAME_LEGEND);
  });

  it("metrajsız yolda 'birim: birim' yazmaz — birim ADINI yazar", () => {
    const lines = frameCaptionLines({
      fileName: "cihaz-ble-20261124.bin",
      counts: { total: 2, draw: 1, candidate: 1 },
      unit: "birim",
      depthText: "tespit derinliği -11,39 … -0,50 birim (merkez)",
    });
    expect(lines[2]).toBe("birim: tarama birimi · tespit derinliği -11,39 … -0,50 birim (merkez)");
    expect(lines.join(" ")).not.toContain("birim: birim");
    // Ölçek gerçekten metre ise ADI değişmez.
    expect(frameCaptionLines({ counts: { total: 1 }, unit: "m" })[2]).toBe("birim: m");
  });

  it("tespit yoksa sayı uydurmaz; adsız kare 'kayıt' der", () => {
    expect(frameCaptionLines({ counts: { total: 0 } })).toEqual(["kayıt", "tespit yok", FRAME_LEGEND]);
    expect(frameCaptionLines({ fileName: "   " })[0]).toBe("kayıt");
  });

  it("tarayıcı yoksa (başsız) girdi AYNEN döner — künye iddia edilmez", async () => {
    const png = "data:image/png;base64,AAAA";
    await expect(composeFrameImage(png, { lines: ["x"] })).resolves.toBe(png);
    await expect(composeFrameImage("", { lines: ["x"] })).resolves.toBe("");
  });
});
