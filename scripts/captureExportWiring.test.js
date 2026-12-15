import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SÖZLEŞME (0.4.808): yakalama etiketi (zaman · obje konumu · cihaz konumu)
 * hem CSV/JSON dışa aktarımında hem de KAYIT KÜNYESİNDE (`cues.captures`)
 * taşınır. Katmanlardan biri (HTML · panel · köprü · Rust komutu) sessizce
 * koparsa liste ya dosyada ya kayıtta kaybolur; özellik "çalışıyor" görünür.
 * Uçtan uca davranış panel testinde ölçülür — burada zincir kilitlenir.
 */
const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("yakalanan objeler — CSV/JSON dışa aktarım zinciri", () => {
  it("HTML iki dışa aktarım düğmesi + not yuvası taşır", () => {
    const html = read("index.html");
    expect(html).toContain('id="btn-live-capture-csv"');
    expect(html).toContain('id="btn-live-capture-json"');
    expect(html).toContain('id="live-capture-note"');
  });

  it("panel planı çağırır, düğmeleri bağlar ve yazma seamını okur", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain('from "./captureExport.js"');
    expect(panel).toContain("captureExportPlan({");
    // Kaynak: panelin KENDİ satırları (ikinci yakalama okuması yok).
    expect(panel).toContain("rows: panel.analysis?.rows || []");
    expect(panel).toContain('btn-live-capture-csv');
    expect(panel).toContain('btn-live-capture-json');
    expect(panel).toContain('panel.writeFile');
  });

  it("dışa aktarım modülü yakalama etiketini tek biçimlendiriciden okur", () => {
    const mod = read("ui/live/captureExport.js");
    expect(mod).toContain("captureCaption");
    // Eksik konum BOŞ/null kalır: 0 yazılmaz.
    expect(mod).toContain("? \"\" : n.toFixed(2)");
    expect(mod).toContain("CAPTURE_UNIT_UNKNOWN");
  });
});

describe("yakalanan objeler — kayıt künyesi zinciri", () => {
  it("panel yeni etiketleri kayıt sürerken bir kez gönderir", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain("noteNewCaptures(panel.analysis?.rows || [])");
    expect(panel).toContain("markRecordCapture({");
    // Kayıt yoksa künye yazılmaz.
    expect(panel).toContain("const record = deviceSession.record();");
  });

  it("köprü komutu `link_record_capture` taşır", () => {
    expect(read("ui/api/tauri.js")).toContain('invokeDesktop("link_record_capture"');
    const link = read("ui/ui/deviceLink.js");
    expect(link).toContain("linkRecordCapture");
    expect(link).toContain("export async function markRecordCapture");
  });

  it("Rust künye alanı + doğrulama + komut kaydı yerinde", () => {
    const record = read("src-tauri/src/session_record.rs");
    expect(record).toContain("pub captures: Option<serde_json::Value>");
    expect(record).toContain("pub fn note_capture(");
    expect(record).toContain("self.cues.captures = Some(serde_json::Value::Array(list));");
    const cmds = read("src-tauri/src/commands/link_cmds.rs");
    expect(cmds).toContain("pub fn link_record_capture(");
    expect(cmds).toContain("captures: None");
    expect(read("src-tauri/src/lib.rs")).toContain("link_cmds::link_record_capture");
  });
});
