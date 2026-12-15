import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import { runAssemblyProbe } from "./buildingAssemblyProbe.mjs";

/**
 * RAPOR SAYISI SAYAÇTAN GELİR — kilit testi.
 *
 * İki değişmez:
 *  1. Rapor metni işlenen kayıt sayısını sondanın KENDİ sayacından taşır
 *     (`Örneklem: N kayıt` ve `| işlenen kayıt | N |`). Örneklem değişince
 *     metin de değişir.
 *  2. Sonda kaynağında sabit kayıt sayısı YOKTUR: ne bilinen üç haneli bir
 *     sayı (yüzde `100` dışında), ne de klasördeki kayıt sayısı yazılıdır.
 *
 * Test gerçek kayıtların üzerine yazmaz: rapor geçici klasöre çıkar.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const RECORD_DIR = process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings");
const PROBES = [
  "scripts/buildingAssemblyProbe.mjs",
  "scripts/wallFragmentProbe.mjs",
  "scripts/wallSeedThresholdProbe.mjs",
  "scripts/wallPanelThicknessProbe.mjs",
];

/** Üç haneli sayılar: yalnız yüzde çarpanı `100` meşru. */
const ALLOWED_LITERALS = new Set(["100"]);

const recordings = (() => {
  if (!fs.existsSync(RECORD_DIR)) return [];
  return fs.readdirSync(RECORD_DIR)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .filter((name) => {
      try {
        return fs.statSync(path.join(RECORD_DIR, name)).size > 0;
      } catch {
        return false;
      }
    });
})();

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-probe-count-"));
afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

/** Rapordaki "işlenen kayıt" satırının değeri. */
function reportCountOf(text) {
  const match = /\| işlenen kayıt \| \*\*(\d+)\*\* \|/.exec(text);
  return match ? Number(match[1]) : null;
}

describe("rapor kayıt sayısı — sayaçtan gelir, sabit yazılmaz", () => {
  it("sonda kaynaklarında sabit kayıt sayısı yok", () => {
    for (const relative of PROBES) {
      const source = fs.readFileSync(path.join(ROOT, relative), "utf-8");
      const literals = (source.match(/\b\d{3,}\b/g) || []).filter((value) => !ALLOWED_LITERALS.has(value));
      expect(literals, `${relative}: üç haneli sabit sayı yazma (rapor sayısı sayaçtan gelir)`).toEqual([]);
      if (recordings.length) {
        expect(
          new RegExp(`\\b${recordings.length}\\b`).test(source),
          `${relative}: klasördeki kayıt sayısı (${recordings.length}) kaynağa yazılmamalı`,
        ).toBe(false);
      }
    }
  });

  it.skipIf(!recordings.length)("rapor metni sayacı taşır ve örneklem değişince değişir", { timeout: 240_000 }, () => {
    const small = runAssemblyProbe({
      limit: 3,
      dir: RECORD_DIR,
      outPath: path.join(tempDir, "kucuk.md"),
      csvPath: path.join(tempDir, "kucuk.csv"),
    });
    const large = runAssemblyProbe({
      limit: 5,
      dir: RECORD_DIR,
      outPath: path.join(tempDir, "buyuk.md"),
      csvPath: path.join(tempDir, "buyuk.csv"),
    });
    const smallText = fs.readFileSync(path.join(tempDir, "kucuk.md"), "utf-8");
    const largeText = fs.readFileSync(path.join(tempDir, "buyuk.md"), "utf-8");

    // Metin, dönen sayacın kendisini yazar.
    expect(reportCountOf(smallText)).toBe(small.usable);
    expect(reportCountOf(largeText)).toBe(large.usable);
    expect(smallText).toContain(`Örneklem: **${small.usable} kayıt**`);
    expect(largeText).toContain(`Örneklem: **${large.usable} kayıt**`);
    // Örneklem değişti → metin değişti: sabit bir sayı yazılmıyor.
    expect(small.usable).not.toBe(large.usable);
    expect(reportCountOf(smallText)).not.toBe(reportCountOf(largeText));
  });
});
