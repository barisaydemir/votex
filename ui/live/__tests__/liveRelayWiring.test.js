/**
 * liveRelayWiring.test.js — MASAÜSTÜ → TABLET canlı yayın bağlantısı (kaynak kilidi).
 *
 * Ölçülen iddialar:
 *  - Masaüstünde yayıncı başlar, tarayıcıda okuyucu noktaları verir (tek yol).
 *  - Durum/konum satırı yüzeye göre tek kaynaktan yazılır (`positionNoteNow`).
 *  - Menzil birimi tarayıcıda köprüden gelir (metre iddiası uydurulmaz).
 *  - Köprü yazma kapısı geri döngüdür; okuma salt-okunurdur.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const panel = read("../livePanel.js");
const publish = read("../relayPublish.js");
const client = read("../relayClient.js");
const server = read("../../../scripts/liveRelay.mjs");
const html = read("../../../index.html");
const css = read("../../styles.css");
const pkg = JSON.parse(read("../../../package.json"));

describe("canlı yayın köprüsü bağlantısı", () => {
  it("panel iki tarafı da bağlar: masaüstü yayıncı, tarayıcı okuyucu", () => {
    expect(panel).toContain('from "./relayClient.js"');
    expect(panel).toContain('from "./relayPublish.js"');
    // Okuyucu PANEL AÇILIRKEN kurulur (ilk tick beklenmez) ve noktalar aynı
    // okuyucudan okunur — ikinci bir okuma yolu yok.
    expect(panel).toContain("else if (!isTauriRuntime()) {");
    expect(panel).toContain("const reader = relayReaderNow();");
    expect(panel).toContain("panel.readPoints = () => reader.readPoints();");
    // İlk cevap gelir gelmez bir tur koşar (sabit aralık beklenmez) + ilk tur
    // aralığı beklemez.
    expect(panel).toContain(".then(() => tickLivePanel())");
    expect(panel).toContain("tickLivePanel();\n  }");
    expect(panel).toContain("relayPublisherNow();");
    // Masaüstü ayrıca tabletin kayıt komutlarını tüketir (tek yoklayıcı).
    expect(panel).toContain("startRelayCommands();");
    expect(panel).toContain('createRelayCommandPoller({');
  });

  it("durum satırı ve menzil birimi tek kaynaktan okunur", () => {
    expect(panel).toContain("positionNote: magneticNow || positionNoteNow(),");
    expect(panel).toContain("if (!isTauriRuntime()) return _relayReader?.unit?.() === \"m\" ? \"m\" : null;");
  });

  it("yayın birimi ve nokta sınırı TEK yerden gelir (ikinci sabit yok)", () => {
    expect(publish).toContain('from "../../scripts/liveRelay.mjs"');
    expect(publish).toContain("RELAY_MAX_POINTS");
    expect(publish).not.toContain("20000");
  });

  it("okuyucu bayat yayında nokta döndürmez (donmuş harita canlı sanılmaz)", () => {
    expect(client).toContain("RELAY_STALE_MS");
    expect(client).toContain("if (age === null || !(age <= staleMs)) return [];");
    // Yaş sunucunun `ageMs`inden + yerel geçen süreden; her yoklamada sıfırlanmaz.
    expect(client).toContain("if (key !== state.snapshotKey) {");
    expect(client).toContain("state.ageMs = snapshot.ageMs !== null");
  });

  it("büyük bağlantı bandı saha katmanında, metni tek kaynaktan", () => {
    expect(html).toContain('id="relay-band"');
    expect(html).toContain('id="relay-band-main"');
    expect(html).toContain('id="relay-band-age"');
    expect(panel).toContain("function renderRelayBand()");
    expect(panel).toContain("relayBandModel(_relayReader.state");
    expect(panel).toContain("renderRelayBand();");
    expect(css).toContain('body[data-saha="1"] #relay-band:not([hidden])');
    expect(css).toContain('body[data-saha="1"] #relay-band[data-state="stale"]');
  });

  it("köprü: yazma yalnız geri döngüden, okuma salt-okunur", () => {
    expect(server).toContain("if (!isLoopback(remoteAddress))");
    expect(server).toContain('path === "/snapshot" && method === "GET"');
    expect(server).toContain('path === "/publish" && method === "POST"');
  });

  it("köprü bir npm betiğiyle açılır", () => {
    expect(pkg.scripts.relay).toBe("node scripts/liveRelay.mjs");
  });

  it("masaüstü TEŞHİS SATIRINI ve kayıt künyesini yayınlar (tablet monitörü/prob döner)", () => {
    expect(panel).toContain("row: panel.lastRawParsed,");
    expect(panel).toContain("text: recordStatusText(deviceSession.record()),");
    expect(publish).toContain("row: sanitiseRow(row),");
    expect(publish).toContain("record: sanitiseRecord(record),");
  });

  it("tablet köprüden gelen satırı AYNI monitör/prob yoluna verir", () => {
    expect(panel).toContain("if (!isTauriRuntime()) applyRelayRows();");
    expect(panel).toContain("function applyRelayRow(values, atMs)");
    expect(panel).toContain("paintProbe(probeOrientationNow());");
    // Aynı satır iki kez uygulanmaz (kare/monitör sayacı şişmesin).
    expect(panel).toContain("if (at !== panel.relayRowAt)");
  });

  it("tablet 'Kaydı başlat' komutu köprüye bırakır; masaüstü geri döngüden tüketir", () => {
    expect(panel).toContain('sendRelayCommand("record.start", { baseUrl: relayCommandBase() })');
    expect(panel).toContain('sendRelayCommand("record.stop", { baseUrl: relayCommandBase() })');
    expect(panel).toContain("setRecordCommandNote(relayCommandNoteText(");
    expect(server).toContain('path === "/command" && method === "POST"');
    expect(server).toContain('path === "/commands" && method === "GET"');
    expect(server).toContain("RELAY_COMMAND_ACTIONS");
  });

  it("tek kayıt: kare kaydı kodu kaldırıldı", () => {
    expect(panel).not.toContain("tickFrameRecord");
    expect(panel).not.toContain("appendFrame(panel.frameRecord");
    const html = read("../../../index.html");
    for (const id of ["btn-live-frame-start", "btn-live-frame-stop", "btn-live-frame-export", "live-frame-record-status"]) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });
});
