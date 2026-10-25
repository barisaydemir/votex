import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Canlı doğrulamada yakalanan çökmeye karşı tarama testi:
 * `t(` kullanan her UI modülü `t`'yi import etmeli (veya lokalde tanımlamalı).
 * Aksi halde paket çalışma zamanında "ReferenceError: t is not defined"
 * ile o akışı çökertir (vite build bunu yakalamaz).
 */

const UI_DIR = join(process.cwd(), "ui");

function listJsFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...listJsFiles(p));
    else if (name.endsWith(".js") && !name.endsWith(".test.js")) out.push(p);
  }
  return out;
}

// t'nin import listesinde olması: `import { t } from ...` veya `import { x, t, y } from ...`
const importRe = /import\s*\{([^}]*)\}\s*from/g;
const localDefRe = /(function\s+t\s*\(|const\s+t\s*=|let\s+t\s*=|var\s+t\s*=)/;

describe("i18n t() import taraması", () => {
  it("t( kullanan her ui/ modülü t'ye erişebilmeli (import veya lokal tanım)", () => {
    const broken = [];
    for (const file of listJsFiles(UI_DIR)) {
      const src = readFileSync(file, "utf8");

      // Hızlı yoklama: kelime sınırıyla t( — //t(, .t(, 't(' hariç
      const uses = src.match(/(?<![\w$."'"`])t\(/g);
      if (!uses || uses.length === 0) continue;
      if (localDefRe.test(src)) continue;

      let imported = false;
      for (const m of src.matchAll(importRe)) {
        const names = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]);
        if (names.includes("t")) { imported = true; break; }
      }
      if (!imported) broken.push(file.replace(/\\/g, "/"));
    }

    expect(broken, "t( kullanıp import etmeyen dosyalar: " + broken.join(", ")).toEqual([]);
  });

  it("csvPanel t'yi i18n/index.js'ten import ediyor olmalı", () => {
    const src = readFileSync(join(process.cwd(), "ui", "ui", "csvPanel.js"), "utf8");
    expect(src).toMatch(/import\s*\{[^}]*\bt\b[^}]*\}\s*from\s*"\.\.\/i18n\/index\.js"/);
  });
});
