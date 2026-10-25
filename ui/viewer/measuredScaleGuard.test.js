/**
 * measuredScaleGuard.test.js — abartı regresyon denetimi.
 *
 * Ölçülen boyut değişkenlerine (width/length/height/wM/…) doğrudan büyük sayısal
 * katsayı uygulanması, ölçüye sadakat ihlali olduğu için yasaktır. Kasıtlı
 * bir istisna eklemek isteyen, o satırın TAMAMINI ALLOWLIST içine gerekçesiyle
 * yazmak zorundadır — böylece yeni bir çarpan sessizce geri giremez.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const VIEWER_DIR = fileURLToPath(new URL(".", import.meta.url));

/** Ölçülen boyutu ifade eden değişken adları. */
const MEASURED_IDENTS = [
  "width", "length", "height", "heightM", "widthM", "lengthM",
  "wM", "lM", "hM", "diam", "rx", "ry", "sphereR",
  "rTop", "rBot", "corridorW", "corridorH", "depthHeight",
];

/**
 * Kasıtlı istisnalar: satırın içermesi gereken benzersiz parça + gerekçe.
 * Tercih edilen yol sabiti kaynakta isimlendirmek (örn. METAL_GLOW_ENVELOPE),
 * böylece buraya hiçbir şey girmez. Boş tutulması amaçlanır.
 */
const ALLOWLIST = [];

const MAX_ALLOWED = 1.1;

/**
 * `.` veya başka bir kelime karakterinden sonra gelen `rx`/`length` gibi
 * eşleşmeleri (örn. `values.length`, `obj.width`) dışarıda bırak.
 * `rx * 2` / `ry * 2` yarıçap→çap dönüşümüdür, büyütme değildir.
 */
const PATTERN = new RegExp(
  `(?<![.\\w$])(${MEASURED_IDENTS.join("|")})\\s*\\*\\s*(\\d+(?:\\.\\d+)?)`,
  "g",
);

function jsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "__tests__" || entry === "node_modules") continue;
      out.push(...jsFiles(full));
      continue;
    }
    if (!entry.endsWith(".js") || entry.endsWith(".test.js")) continue;
    out.push(full);
  }
  return out;
}

function isExempt(text) {
  return ALLOWLIST.some((entry) => text.includes(entry.match));
}

function isRadiusToDiameter(ident, value) {
  return (ident === "rx" || ident === "ry") && value === 2;
}

/** Ölçülen boyut × sayısal sabit > 1.1 olan tüm satırları döndürür. */
export function findExaggerationMultipliers(files) {
  const hits = [];
  for (const file of files) {
    const short = file.replace(/\\/g, "/").split(/[\\/]/).pop();
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      const text = line.trim();
      if (text.startsWith("//") || text.startsWith("*") || text.startsWith("/*")) return;
      PATTERN.lastIndex = 0;
      let match = PATTERN.exec(text);
      while (match) {
        const [, ident, raw] = match;
        const value = Number(raw);
        if (value > MAX_ALLOWED && !isRadiusToDiameter(ident, value) && !isExempt(text)) {
          hits.push({ file: short, line: index + 1, ident, value, text });
        }
        match = PATTERN.exec(text);
      }
    });
  }
  return hits;
}

describe("measured-scale exaggeration guard", () => {
  const files = jsFiles(VIEWER_DIR);

  it("scans a non-empty renderer set", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("never multiplies a measured dimension by more than 1.1", () => {
    const hits = findExaggerationMultipliers(files);
    const report = hits.map((h) => `${h.file}:${h.line} ${h.ident} * ${h.value} → ${h.text}`);
    expect(report).toEqual([]);
  });

  it("needs no blanket exceptions for decorative multipliers", () => {
    // Dekoratif çarpanlar kaynakta isimli sabit olarak tanımlanır; istisna
    // listesi boş kalmalı. Kayıt eklenirse gerekçesi zorunlu olsun.
    expect(ALLOWLIST).toEqual([]);
    for (const entry of ALLOWLIST) {
      expect(typeof entry.reason).toBe("string");
      expect(entry.reason.length).toBeGreaterThan(10);
      expect(entry.match.length).toBeGreaterThan(10);
    }
  });

  it("detects a synthetic exaggeration so the guard is not vacuous", () => {
    const hits = findExaggerationMultipliers([]);
    expect(hits).toEqual([]);
    // Aynı taramayı bilinen kötü bir satırla sınama: eşleşme kuralı çalışıyor.
    const probe = "const bad = width * 1.55;";
    PATTERN.lastIndex = 0;
    const found = PATTERN.exec(probe);
    expect(found).toBeTruthy();
    expect(Number(found[2])).toBeGreaterThan(MAX_ALLOWED);
  });
});
