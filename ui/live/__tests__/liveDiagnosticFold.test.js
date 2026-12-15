/**
 * liveDiagnosticFold.test.js — CANLI 3D kartının TEŞHİS satırları tek kapalı
 * `details` içinde mi?
 *
 * Neden: "sinyal · mod · ham bayt" satırları kartın üstünde sürekli görünürken
 * kartı şişiriyordu (operatör: "kalan teşhis satırlarını sıkıştır, kart daha
 * kompakt olsun"). METİNLER VE KARARLAR DEĞİŞMEDİ — yalnız görünürlük katlandı:
 * üç satır da kendi tek kaynağından yazılmaya devam eder (`magSignalText` ·
 * `replayModeNoteText` · `rawFrameLine`), panel yalnız yazar.
 *
 * Bu test YAPIYI kilitler: üç kimlik de TEK yerde ve kapalı bir `<details>`
 * içinde; ikinci bir kopya satır yok (aynı bilgi iki yerde yaşamasın).
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const INDEX_HTML = readFileSync(resolve(ROOT, "index.html"), "utf8");

/** Katlamanın kendi gövdesi (özet + satırlar). */
const IDS = ["live-mag-signal", "live-mode-note", "live-frame-raw", "live-grid-resets"];

function foldBlock() {
  const start = INDEX_HTML.indexOf('<details id="live-diagnostic-fold"');
  expect(start).toBeGreaterThan(-1);
  const end = INDEX_HTML.indexOf("</details>", start);
  expect(end).toBeGreaterThan(start);
  return INDEX_HTML.slice(start, end);
}

describe("CANLI 3D teşhis katlaması", () => {
  it("üç teşhis satırı TEK kapalı details içinde (kopya kimlik yok)", () => {
    const block = foldBlock();
    // Varsayılan KAPALI: açılış etiketinde `open` özniteliği olmamalı — kart
    // açılışta kompakt kalır, operatör açınca satırlar gelir.
    const openTag = block.slice(0, block.indexOf(">"));
    expect(openTag).not.toContain("open");
    for (const id of IDS) {
      expect(block).toContain(`id="${id}"`);
      // Kimlik TÜM belgede BİR kez: aynı satırın ikinci yüzeyi yok.
      expect(INDEX_HTML.split(`id="${id}"`).length - 1).toBe(1);
    }
  });

  it("katlama özeti ne olduğunu söyler (boş kapak yok)", () => {
    const block = foldBlock();
    const summaryStart = block.indexOf("<summary");
    expect(summaryStart).toBeGreaterThan(-1);
    const summary = block.slice(summaryStart, block.indexOf("</summary>"));
    expect(summary).toContain("TEŞHİS");
    expect(summary).toContain("sinyal");
    expect(summary).toContain("ham bayt");
  });
});
