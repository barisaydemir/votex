import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { en, tr } from "../i18n/locales.js";
import { sourceLabel, sourceTitle } from "./updateSource.js";

const SOURCE = {
  gitSha: "bf3933afbbc9cc763fb0d981a4d53db5abfa0410",
  branch: "main",
  dirty: false,
  dirtyCount: 0,
};

describe("güncelleme ekranı — kaynak satırı", () => {
  it("temiz ağaçta kısa SHA + dal + 'temiz' yazar", () => {
    expect(sourceLabel(SOURCE)).toBe("bf3933afbbc9 (main) · temiz");
  });

  it("kirli ağaçta KİRLİ ve dosya sayısını yazar", () => {
    expect(sourceLabel({ ...SOURCE, dirty: true, dirtyCount: 316 })).toBe(
      "bf3933afbbc9 (main) · KİRLİ · 316 dosya"
    );
  });

  it("sayı okunamıyorsa yalnız 'KİRLİ' yazar (0 dosya demek yalan olur)", () => {
    expect(sourceLabel({ ...SOURCE, dirty: true, dirtyCount: undefined })).toBe(
      "bf3933afbbc9 (main) · KİRLİ"
    );
    // `Number(null) === 0` tuzağı: 0 "dosya yok" değil "sayı okunamadı"dır.
    expect(sourceLabel({ ...SOURCE, dirty: true, dirtyCount: 0 })).toBe(
      "bf3933afbbc9 (main) · KİRLİ"
    );
    expect(sourceLabel({ ...SOURCE, dirty: true, dirtyCount: Number.NaN })).not.toContain("dosya");
  });

  it("eski paket (parmak izi yok) bilinmiyor der, uydurmaz", () => {
    expect(sourceLabel(null)).toBe("bilinmiyor");
    expect(sourceLabel({})).toBe("bilinmiyor");
    expect(sourceTitle(null)).toContain("eski yayın");
    // Kurulu derleme için "yok" gerekçesi farklıdır (build_meta.json).
    expect(sourceTitle(null, { fallback: "build_meta.json yok" })).toBe("build_meta.json yok");
  });

  it("tooltip TAM SHA'yı taşır (kısa SHA tek başına kimlik değildir)", () => {
    expect(sourceTitle(SOURCE)).toContain(SOURCE.gitSha);
    expect(sourceTitle({ ...SOURCE, dirty: true, dirtyCount: 2 })).toContain("KİRLİ · 2 dosya");
    expect(sourceTitle({ ...SOURCE, dirty: true, dirtyCount: undefined })).toMatch(/· KİRLİ$/);
  });

  it("etiket i18n anahtarına bağlı (diğer satırlar gibi), metin iki dilde de var", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    expect(html).toContain('data-i18n="upd.source"');
    expect(html).toContain('data-i18n="upd.installedSource"');
    expect(html).toContain('id="update-installed-source"');
    expect(tr.upd.source).toBe("Kaynak:");
    expect(en.upd.source).toBe("Source:");
    expect(tr.upd.installedSource).toBe("Kurulu kaynak:");
    expect(en.upd.installedSource).toBe("Installed source:");
  });
});
