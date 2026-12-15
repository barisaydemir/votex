import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SÖZLEŞME: "bilinen yön" işareti uçtan uca TEK yoldan gider.
 *
 * Kayıtta bağımsız yön kanalı yok; operatörün damgası olmadan "ekran açısı
 * gerçek yönde mi" sorusu kanıtlanamaz. Bu test zincirin koptuğu yeri görünür
 * kılar: HTML'de giriş/düğme → panel bağlaması → deviceLink → tauri invoke →
 * Rust komutu → künye alanı. Katmanlardan biri silinirse işaret sessizce
 * kaybolur (ve kanıt yok sanılır).
 */
const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("bilinen yön işareti — uçtan uca bağlama", () => {
  it("HTML kayıt kartında giriş + düğme + not satırı var", () => {
    const html = read("index.html");
    expect(html).toContain('id="live-ref-heading"');
    // Ana yön seçici: kuzey/güney/doğu/batı + derece kutusu.
    expect(html).toContain('id="live-ref-dir"');
    for (const key of ["kuzey", "dogu", "guney", "bati"]) {
      expect(html).toContain(`value="${key}"`);
    }
    expect(html).toContain('id="btn-live-ref-mark"');
    expect(html).toContain('id="live-ref-note"');
  });

  it("panel: doğrulama modülden, yazma deviceLink'ten, düğme bağlı", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain("parseHeadingReference");
    expect(panel).toContain("markRecordHeadingReference");
    expect(panel).toContain('$("btn-live-ref-mark")?.addEventListener');
    expect(panel).toContain('$("live-ref-heading")');
    // Seçici dereceyi doldurur, yazılan derece seçiciyi eşler (tek modül).
    expect(panel).toContain("HEADING_CARDINALS");
    expect(panel).toContain("headingCardinalFor");
    // Damga/kayıt notu ana yön adını aynı modülden alır (ikinci ad listesi yok).
    expect(panel).toContain("markRecordHeadingReference(");
    expect(panel).toContain("headingCardinalFor(parsed.deg)?.label ?? null");
    // O ANDAKİ ölçülen açı damgaya geçer; kapı geçmemişse null (uydurma yok).
    expect(panel).toContain("Number.isFinite(measured) ? measured : null");
    // Kayıt yoksa işaret yazılmaz (uydurma damga yok).
    expect(panel).toContain("önce kaydı başlat");
  });

  it("deviceLink → tauri invoke → Rust komutu aynı adı taşır", () => {
    const device = read("ui/ui/deviceLink.js");
    expect(device).toContain("linkRecordHeadingRef");
    // Ölçülen açı üçüncü argüman olarak zincire girer.
    expect(device).toContain("linkRecordHeadingRef(headingDeg, note, measuredDeg)");
    const api = read("ui/api/tauri.js");
    expect(api).toContain('invokeDesktop("link_record_heading_ref"');
    expect(api).toContain("measuredDeg");
    expect(read("src-tauri/src/lib.rs")).toContain("link_record_heading_ref");
    const cmds = read("src-tauri/src/commands/link_cmds.rs");
    expect(cmds).toContain("pub fn link_record_heading_ref");
    expect(cmds).toContain("session_record::note_heading_reference");
    const record = read("src-tauri/src/session_record.rs");
    expect(record).toContain("pub headings: Option<serde_json::Value>");
    expect(record).toContain("pub fn note_heading_reference");
    // Damganın KENDİ AKIŞ BAĞLAMI künyeye yazılır.
    for (const field of ["byteOffset", "rowIndex", "dataAgeMs", "stale", "measuredDeg"]) {
      expect(record).toContain(`"${field}"`);
    }
  });

  it("kayıt analizi damga/ekran/sapma satırını üretir (ürün yüzeyi)", () => {
    const panel = read("ui/recording/recordingPanel.js");
    expect(panel).toContain("headingReferenceLine");
    expect(panel).toContain("integrityLine");
    expect(panel).toContain('$("recording-heading-note")');
    const html = read("index.html");
    expect(html).toContain('id="recording-heading-note"');
    expect(html).toContain('id="recording-integrity-note"');
  });
});
