/**
 * tabletLinkContract.test.js — uygulama içindeki tablet hattı ↔ JS köprüsü.
 *
 * Neden: köprü artık İKİ yerde koşabiliyor — geliştirme için
 * `scripts/liveRelay.mjs` (node) ve ÜRÜN için `src-tauri/src/tablet_link.rs`
 * (uygulama açılışında kendiliğinden). İki taraf ayrı sürüklenirse tablet
 * "yayın var" sanıp boş harita gösterir ya da masaüstü yayını 403 yer.
 * Bu test sınırları ve uçları kaynak metninden okuyup karşılaştırır.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  PAIRING_LOCK_MS,
  PAIRING_MAX_ATTEMPTS,
  PAIRING_MAX_TOKENS,
  PAIRING_PIN_LENGTH,
  PAIRING_TOKEN_BYTES,
  RELAY_COMMAND_ACTIONS,
  RELAY_MAX_BODY_BYTES,
  RELAY_MAX_COMMANDS,
  RELAY_MAX_POINTS,
  RELAY_MAX_ROW_VALUES,
  RELAY_PORT,
  RELAY_TOKEN_HEADER,
} from "../../../scripts/liveRelay.mjs";

const rust = readFileSync(new URL("../../../src-tauri/src/tablet_link.rs", import.meta.url), "utf8");
const lib = readFileSync(new URL("../../../src-tauri/src/lib.rs", import.meta.url), "utf8");
const panel = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const command = readFileSync(new URL("../relayCommand.js", import.meta.url), "utf8");

/** Rust sabitini sayı olarak okur (`20_000` → 20000); yoksa null. */
function rustNumber(name) {
  const match = new RegExp(`${name}: usize = ([0-9_]+)`).exec(rust);
  return match ? Number(match[1].replace(/_/g, "")) : null;
}

describe("tablet hattı sözleşmesi (Rust ↔ JS)", () => {
  it("portlar aynı: köprü 1422, tablet sayfası 1421", () => {
    expect(RELAY_PORT).toBe(1422);
    expect(rust).toContain(`TABLET_RELAY_ADDR: &str = "0.0.0.0:${RELAY_PORT}"`);
    expect(rust).toContain('TABLET_PAGE_ADDR: &str = "0.0.0.0:1421"');
  });

  it("sınırlar JS köprüsüyle birebir", () => {
    expect(rustNumber("RELAY_MAX_POINTS")).toBe(RELAY_MAX_POINTS);
    expect(rustNumber("RELAY_MAX_ROW_VALUES")).toBe(RELAY_MAX_ROW_VALUES);
    expect(rustNumber("RELAY_MAX_COMMANDS")).toBe(RELAY_MAX_COMMANDS);
    expect(rustNumber("RELAY_MAX_BODY_BYTES")).toBe(RELAY_MAX_BODY_BYTES);
  });

  it("komut eylemleri aynı sabit liste", () => {
    for (const action of RELAY_COMMAND_ACTIONS) {
      expect(rust).toContain(`"${action}"`);
    }
    expect(RELAY_COMMAND_ACTIONS).toEqual(["record.start", "record.stop"]);
  });

  it("uçlar ve eşleştirme sınırları JS köprüsüyle aynı", () => {
    for (const path of ["/snapshot", "/publish", "/command", "/commands", "/pair", "/pairing", "/pairing/refresh", "/pairing/revoke"]) {
      expect(rust).toContain(`"${path}"`);
    }
    // PIN ve token başlığı iki köprüde aynı sözleşme.
    expect(rust).toContain(`RELAY_TOKEN_HEADER: &str = "${RELAY_TOKEN_HEADER.toLowerCase()}"`);
    expect(RELAY_TOKEN_HEADER.toLowerCase()).toBe("x-votex-pair");
    expect(rustNumber("PAIRING_PIN_LENGTH")).toBe(PAIRING_PIN_LENGTH);
    expect(rustNumber("PAIRING_MAX_ATTEMPTS")).toBe(PAIRING_MAX_ATTEMPTS);
    expect(rustNumber("PAIRING_MAX_TOKENS")).toBe(PAIRING_MAX_TOKENS);
    expect(rustNumber("PAIRING_TOKEN_BYTES")).toBe(PAIRING_TOKEN_BYTES);
    expect(Number(/PAIRING_LOCK_MS: u64 = ([0-9_]+)/.exec(rust)?.[1]?.replace(/_/g, "")))
      .toBe(PAIRING_LOCK_MS);
    // Eşleşmemiş ağ cihazı ölçüm okuyamaz/komut bırakamaz (iki kapı).
    expect(rust.match(/if !pairing_ok \{/g)?.length).toBe(2);
    expect(rust).toContain("relay_response_with_token");
    expect(rust).toContain("is_loopback()");
  });

  it("uygulama açılışında başlar; kabuk/süreç çağırmaz", () => {
    expect(lib).toContain("mod tablet_link;");
    expect(lib).toContain("tablet_link::start(app.handle().clone());");
    expect(rust).not.toContain("Command::new");
  });

  it("tablet sayfası gömülü arayüzden servis edilir (dosya kopyası yok)", () => {
    expect(rust).toContain("asset_resolver()");
    expect(rust).not.toContain("read_to_string");
    // Kök dışına çıkan yol reddedilir.
    expect(rust).toContain('seg == ".."');
  });

  it("operatöre artık `npm run relay` yazılmıyor", () => {
    expect(panel).not.toContain("npm run relay");
    expect(command).not.toContain("npm run relay");
  });
});
