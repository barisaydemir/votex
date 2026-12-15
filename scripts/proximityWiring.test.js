import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SÖZLEŞME (0.4.805): iki operatör isteği uçtan uca bağlı kalmalı.
 *  1. Yakalanan obje "ne zaman · nerede · cihaz o an nerede" etiketi taşır.
 *  2. Kilitli objeye yaklaşınca bip sıklaşır, üzerine gelince anons olur.
 * Katmanlardan biri (HTML · panel · analiz · defter/iz) sessizce koparsa
 * özellik ÇALIŞIYOR GİBİ görünür ama hiç ses/etiket üretmez; bu test onu yakalar.
 */
const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("yakalama etiketi — zaman · yer · cihaz konumu", () => {
  it("panel analiz turuna yakalama girdisini verir", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain("capture: {");
    expect(panel).toContain("atMs: Date.now()");
    expect(panel).toContain("devicePoint: lastTrackPoint(deviceTrack)");
  });

  it("analiz yakalamayı defter ve iz katmanına geçirir", () => {
    const analysis = read("ui/live/liveAnalysis.js");
    expect(analysis).toContain("capture = null,");
    expect((analysis.match(/\{ capture \}/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(read("ui/live/liveDetectionLedger.js")).toContain("captureTag(");
    expect(read("ui/live/liveDetectionTrack.js")).toContain("captureTag(");
  });

  it("satır metni etiketi tek biçimlendiriciden basar", () => {
    const summary = read("ui/hybrid/objectSummary.js");
    expect(summary).toContain("captureCaption(row.capture)");
    expect(summary).toContain("capture: det.capture");
  });
});

describe("yaklaşma sesi — kilitli obje", () => {
  it("HTML kayıt/kilit kartında açma kutusu ve not satırı var", () => {
    const html = read("index.html");
    expect(html).toContain('id="live-proximity-sound"');
    expect(html).toContain('id="live-proximity-note"');
    // SAHA AYARI: sayısal ölçüm satırı + oturum özeti + sıfırla.
    expect(html).toContain('id="live-proximity-measure"');
    expect(html).toContain('id="live-proximity-session"');
    expect(html).toContain('id="btn-live-proximity-reset"');
  });

  it("panel: karar modülü + ses çıkışı bağlı, kendi eşiğini yazmaz", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain("createProximityChannel");
    expect(panel).toContain("proximityAudio.beep(");
    expect(panel).toContain("proximityAudio.speak(PROXIMITY_ON_PHRASE)");
    expect(panel).toContain('$("live-proximity-sound")');
    expect(panel).toContain("bindProximitySound();");
    // Mesafe tek kaynaktan: panel kendi hypot'unu yazmaz (kilit eşleştirmesi hariç).
    expect(panel).toContain("rangeBetween(device, target");
    // Ölçüm satırı modülden; panel kendi biçimini yazmaz.
    expect(panel).toContain("proximityTuningText(");
    expect(panel).toContain("proximitySessionText(");
    expect(panel).toContain("createProximitySession(");
    expect(panel).toContain('$("btn-live-proximity-reset")');
  });

  it("mesafe yoksa ses yok — modül sebebi söyler", () => {
    expect(read("ui/live/targetProximity.js")).toContain("PROXIMITY_NO_RANGE");
  });
});
