/**
 * tabletCheckWiring.test.js — uygulama içi tablet denetiminin BAĞLANTISI.
 *
 * Kilitlenen sözleşmeler:
 *  - Panel düğümleri index.html'de var, düğme ui/main.js'te TEK yerde bağlanır.
 *  - Rust komutu kayıtlı (`tablet_lan_report`) ve `npm run lan` ile AYNI kural
 *    adını kullanır (iki ayrı ad yazılırsa denetim yanlış soruyu sorar).
 *  - Portlar iki tarafta da 1421/1422'dir.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

const html = read("../../../index.html");
const main = read("../../main.js");
const module = read("../tabletCheck.js");
const rust = read("../../../src-tauri/src/tablet_link.rs");
const cmds = read("../../../src-tauri/src/commands/tablet_cmds.rs");
const lib = read("../../../src-tauri/src/lib.rs");
const lanScript = read("../../../scripts/lanPublish.mjs");

describe("tablet denetimi bağlantısı", () => {
  it("SİSTEM panelinde kat, düğme ve not yuvası var", () => {
    expect(html).toContain('id="tablet-fold"');
    expect(html).toContain('id="tablet-panel"');
    expect(html).toContain('id="btn-tablet-check"');
    expect(html).toContain('id="tablet-check-note"');
    expect(html).toContain('data-fold="sys"');
    // Düğme aynı katın içinde: tablet-fold bloğu nota kadar uzanır.
    const fold = html.slice(html.indexOf('id="tablet-fold"'));
    expect(fold.indexOf('id="btn-tablet-check"')).toBeLessThan(
      fold.indexOf('id="tablet-check-note"'),
    );
  });

  it("düğme TEK yerde bağlanır (ui/main.js)", () => {
    expect(main).toContain('from "./app/tabletCheck.js"');
    expect(main.match(/bindTabletCheck\(/g) || []).toHaveLength(1);
  });

  it("Rust komutu kayıtlı ve tek ölçüm üretir", () => {
    expect(lib).toContain("commands::tablet_cmds::tablet_lan_report");
    expect(cmds).toContain("#[tauri::command]\npub fn tablet_lan_report() -> serde_json::Value");
    // Portlar GERÇEKTEN denenir (iddia değil): TCP bağlantı denemesi var.
    expect(rust).toContain("TcpStream::connect_timeout");
    expect(rust).toContain("fn port_listening");
    // Ağa bakan servis modülü süreç çağırmaz: netsh sorgusu ayrı modülde.
    expect(rust).not.toContain("Command::new");
    expect(cmds).toContain("Command::new(\"netsh\")");
  });

  it("kural adı `npm run lan` ile AYNI (tek ad, iki tüketici)", () => {
    expect(cmds).toMatch(/pub const FIREWALL_RULE: &str = "([^"]+)";/);
    const rustRule = cmds.match(/pub const FIREWALL_RULE: &str = "([^"]+)";/)[1];
    const scriptRule = lanScript.match(/export const FIREWALL_RULE = "([^"]+)";/)[1];
    expect(rustRule).toBe(scriptRule);
    expect(module).toContain("npm run lan -- --fix-firewall");
  });

  it("portlar iki tarafta da 1421 · 1422", () => {
    expect(rust).toContain('TABLET_PAGE_ADDR: &str = "0.0.0.0:1421"');
    expect(rust).toContain('TABLET_RELAY_ADDR: &str = "0.0.0.0:1422"');
    expect(lanScript).toContain("PAGE_PORT = 1421");
    expect(lanScript).toContain("RELAY_PORT = 1422");
  });
});
