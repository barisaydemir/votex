import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DTA_GUIDE_ID, dtaGuideText } from "../dtaGuide.js";

const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");

describe("DTA kılavuz satırı", () => {
  it("sıra: bağlantı → nokta → yüzey → analiz", () => {
    expect(dtaGuideText({})).toContain("Cihaz bağlı değil");
    expect(dtaGuideText({ connected: true, points: 0 })).toContain("nokta yok");
    expect(dtaGuideText({ connected: true, points: 12, cells: 0 })).toContain("yüzey henüz kurulmadı");
    expect(dtaGuideText({ connected: true, points: 12, cells: 40 })).toContain("▶ Analiz et");
  });

  it("tespit → kayıt → birleşik gövde → seçim", () => {
    const analyzed = { connected: true, points: 20, cells: 40, analyzed: true };
    expect(dtaGuideText({ ...analyzed, detections: 0 })).toContain("tespit vermedi");
    expect(dtaGuideText({ ...analyzed, detections: 3 })).toContain("● Kayıt");
    expect(dtaGuideText({ ...analyzed, detections: 3, recording: true })).toContain("Listeden bir tespit seç");
    expect(
      dtaGuideText({ ...analyzed, detections: 3, recording: true, merged: 2 }),
    ).toContain("2 birleşik boşluk gövdesi");
  });

  it("sayılar panelin ÖLÇTÜĞÜ değerlerden gelir (uydurma yok)", () => {
    const text = dtaGuideText({ connected: true, points: 7, cells: 9 });
    expect(text).toContain("9 hücre");
    expect(dtaGuideText({ connected: true, points: -3, cells: -1 })).toContain("nokta yok");
  });

  it("satır kimliği index.html'de var (panel aynı kimliği basar)", () => {
    expect(html).toContain(`id="${DTA_GUIDE_ID}"`);
    expect(html).toMatch(new RegExp(`id="${DTA_GUIDE_ID}"[^>]*hidden`));
  });
});
