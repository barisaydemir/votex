/**
 * channelPositionWiring.test.js — konum modülünün CANLI ekrana bağlantısı.
 *
 * Ölçülen iddialar:
 *  - CANLI 3D'de ayrı konum kartı ve dört metin yuvası vardır.
 *  - Panel modülü `deviceChannelMap` üzerinden okur; ikinci eşleme deposu yok.
 *  - Satır hem masaüstü akışında hem tablet köprüsünde modüle gider.
 *  - Modül kanal çözümünü paylaşılan sözlükten yapar; sabit sütun varsaymaz.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const html = read("../../../index.html");
const panel = read("../../live/livePanel.js");
const moduleSource = read("../channelPosition.js");

describe("konum modülü — canlı ekran bağlantısı", () => {
  it("ayrı kart ve durum/koordinat/meta/sinyal yuvaları vardır", () => {
    for (const id of [
      "device-position-card",
      "device-position-state",
      "device-position-note",
      "device-position-coords",
      "device-position-meta",
      "device-position-signals",
      "btn-device-position-reset",
    ]) expect(html).toContain(`id="${id}"`);
    expect(html).toContain("Konum Modülü");
  });

  it("panel eşlemeyi tek depodan okur ve satırı iki canlı yola da besler", () => {
    expect(panel).toContain('from "../konum/channelPosition.js"');
    expect(panel).toContain("panel.readChannelMap?.()");
    expect(panel).toContain("createChannelPosition({ fields: map.fields, roles: map.roles })");
    expect(panel.match(/feedDevicePosition\(values\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(panel).toContain('$("device-position-note")');
  });

  it("modül kanalı paylaşılan sözlükten çözer; eşleme kapısı ve eksik girdi var", () => {
    expect(moduleSource).toContain('from "../device/channelRoles.js"');
    expect(moduleSource).toContain("roleChannelWarnings");
    expect(moduleSource).toContain("channelSemanticOf");
    expect(moduleSource).toContain("konum hesaplanamıyor");
    expect(moduleSource).toContain("missing");
    expect(moduleSource).toContain("conflicts");
  });
});
