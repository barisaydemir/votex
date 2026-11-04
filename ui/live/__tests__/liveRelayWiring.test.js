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
const pkg = JSON.parse(read("../../../package.json"));

describe("canlı yayın köprüsü bağlantısı", () => {
  it("panel iki tarafı da bağlar: masaüstü yayıncı, tarayıcı okuyucu", () => {
    expect(panel).toContain('from "./relayClient.js"');
    expect(panel).toContain('from "./relayPublish.js"');
    expect(panel).toContain("else if (!isTauriRuntime()) panel.readPoints = () => relayReaderNow().readPoints();");
    expect(panel).toContain("if (isTauriRuntime()) relayPublisherNow();");
  });

  it("durum satırı ve menzil birimi tek kaynaktan okunur", () => {
    expect(panel).toContain("positionNote: positionNoteNow(),");
    expect(panel).toContain("if (!isTauriRuntime()) return _relayReader?.unit?.() === \"m\" ? \"m\" : null;");
  });

  it("yayın birimi ve nokta sınırı TEK yerden gelir (ikinci sabit yok)", () => {
    expect(publish).toContain('from "../../scripts/liveRelay.mjs"');
    expect(publish).toContain("RELAY_MAX_POINTS");
    expect(publish).not.toContain("20000");
  });

  it("okuyucu bayat yayında nokta döndürmez (donmuş harita canlı sanılmaz)", () => {
    expect(client).toContain("RELAY_STALE_MS");
    expect(client).toContain("if (!(age <= staleMs)) return [];");
  });

  it("köprü: yazma yalnız geri döngüden, okuma salt-okunur", () => {
    expect(server).toContain("if (!isLoopback(remoteAddress))");
    expect(server).toContain('path === "/snapshot" && method === "GET"');
    expect(server).toContain('path === "/publish" && method === "POST"');
  });

  it("köprü bir npm betiğiyle açılır", () => {
    expect(pkg.scripts.relay).toBe("node scripts/liveRelay.mjs");
  });
});
