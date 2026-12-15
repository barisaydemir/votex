/**
 * reportBlocks.test.js — ortak rapor motoru (`scripts/reportBlocks.mjs`).
 *
 * Değişmezler:
 *  1. Bilinmeyen blok/yer tutucu hata verir (yazım hatası raporu boş bırakmaz).
 *  2. Kapanış işaretleri korunur; blok dışı metin değişmez.
 *  3. Aynı ölçüm iki kez üretildiğinde ikinci koşum dosyayı YAZMAZ.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  dataRoots,
  dateOf,
  fmt,
  packageVersion,
  proseOf,
  refreshReport,
  renderReport,
  sourceStamp,
  withSourceData,
} from "./reportBlocks.mjs";

const tempDirs = [];
function tempFile(name, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-report-"));
  tempDirs.push(dir);
  const file = path.join(dir, name);
  fs.writeFileSync(file, text, "utf8");
  return file;
}
afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* yok say */ }
  }
});

const BLOCKS = {
  header: (d, meta) => `${meta.version} · ${d.value}`,
  rows: (d) => `| ${d.value} |`,
};
const META = { date: "2026-12-13", version: "0.4.885" };

describe("biçimleyici", () => {
  it("üç ondalık, Türkçe virgül; sayı değilse tire", () => {
    expect(fmt(3.225)).toBe("3,225");
    expect(fmt(0.5021)).toBe("0,502");
    expect(fmt(4)).toBe("4");
    expect(fmt(undefined)).toBe("—");
    expect(fmt("x")).toBe("—");
  });

  it("tarih ve sürüm ölçümden/meta'dan okunur", () => {
    expect(dateOf("2026-12-13T10:00:00.000Z")).toBe("2026-12-13");
    expect(dateOf("bozuk")).toBe("—");
    expect(packageVersion()).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe("blok üretimi", () => {
  const template = "# R\n\n<!-- AUTO:header -->eski<!-- /AUTO:header -->\n\n<!-- AUTO:rows -->eski<!-- /AUTO:rows -->\n\nKuyruk {{date}}\n";

  it("bloklar ve yer tutucular doldurulur, kapanış işaretleri kalır", () => {
    const out = renderReport(template, { value: 7 }, { blocks: BLOCKS, meta: META });
    expect(out.blocks).toEqual(["header", "rows"]);
    expect(out.tokens).toEqual(["date"]);
    expect(out.text).toContain("<!-- AUTO:header -->\n0.4.885 · 7\n");
    expect(out.text).toContain("<!-- /AUTO:header -->");
    expect(out.text).toContain("<!-- /AUTO:rows -->");
    expect(out.text).toContain("Kuyruk 2026-12-13");
    expect(out.text).not.toContain("eski");
  });

  it("bilinmeyen blok ve yer tutucu hata verir", () => {
    expect(() => renderReport("<!-- AUTO:yok --><!-- /AUTO:yok -->", {}, { blocks: BLOCKS, meta: META }))
      .toThrow(/bilinmeyen otomatik blok/);
    expect(() => renderReport("{{yok}}", {}, { blocks: BLOCKS, meta: META }))
      .toThrow(/bilinmeyen yer tutucu/);
    expect(() => renderReport("x", null, { blocks: BLOCKS, meta: META })).toThrow(/ölçüm yok/);
  });

  it("ölçüm değişince metin değişir; aynı ölçüm kararlı", () => {
    const a = renderReport(template, { value: 7 }, { blocks: BLOCKS, meta: META }).text;
    const b = renderReport(template, { value: 8 }, { blocks: BLOCKS, meta: META }).text;
    expect(b).not.toBe(a);
    expect(b).toContain("| 8 |");
    expect(a).toBe(renderReport(template, { value: 7 }, { blocks: BLOCKS, meta: META }).text);
  });

  it("blok dışı metin ayrı okunabilir (sayı denetimi)", () => {
    const prose = proseOf(template);
    expect(prose).toContain("Kuyruk {{date}}");
    expect(prose).not.toContain("eski");
    expect(prose).not.toContain("AUTO");
  });
});

describe("yerinde tazeleme", () => {
  it("güncel dosyayı ikinci kez YAZMAZ", () => {
    const file = tempFile("r.md", "# R\n\n<!-- AUTO:rows --><!-- /AUTO:rows -->\n");
    const first = refreshReport({ reportPath: file, measurement: { value: 3 }, blocks: BLOCKS, meta: META });
    expect(first.changed).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toContain("| 3 |");
    const second = refreshReport({ reportPath: file, measurement: { value: 3 }, blocks: BLOCKS, meta: META });
    expect(second.changed).toBe(false);
    const third = refreshReport({ reportPath: file, measurement: { value: 4 }, blocks: BLOCKS, meta: META });
    expect(third.changed).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toContain("| 4 |");
  });

  it("şablon yoksa sessiz geçmez", () => {
    expect(() => refreshReport({
      reportPath: path.join(os.tmpdir(), "votex-yok-rapor.md"),
      measurement: {},
      blocks: BLOCKS,
      meta: META,
    })).toThrow(/rapor şablonu yok/);
  });
});

/* ── KAYNAK VERİ PARMAK İZİ ("yeşil ama bayat") ───────────────────────── */

describe("kaynak veri damgası — sourceStamp · dataRoots · withSourceData", () => {
  it("sourceStamp dosya sayısını, baytı ve EN YENİ mtime'ı verir", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-stamp-"));
    tempDirs.push(dir);
    const a = path.join(dir, "a.bin");
    const b = path.join(dir, "alt", "b.bin");
    fs.mkdirSync(path.dirname(b), { recursive: true });
    fs.writeFileSync(a, "aaa");
    fs.writeFileSync(b, "bbbb");
    fs.utimesSync(a, new Date("2026-01-01T00:00:00Z"), new Date("2026-01-01T00:00:00Z"));
    fs.utimesSync(b, new Date("2026-02-02T00:00:00Z"), new Date("2026-02-02T00:00:00Z"));
    const stamp = sourceStamp([dir]);
    expect(stamp.files).toBe(2);
    expect(stamp.bytes).toBe(7);
    expect(stamp.newestAt).toBe(new Date("2026-02-02T00:00:00Z").toISOString());
  });

  it("boş/olmayan kök damga ÜRETMEZ (uydurma değer yok)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-stamp-bos-"));
    tempDirs.push(dir);
    expect(sourceStamp([dir])).toBeNull();
    expect(sourceStamp([path.join(dir, "yok")])).toBeNull();
  });

  it("dataRoots ölçümün kendi yollarını kullanır, yoksa kayıt klasörüne düşer", () => {
    expect(dataRoots({ recordDir: "C:/veri", roots: ["C:/arsiv"] })).toEqual(["C:/veri", "C:/arsiv"]);
    const fallback = dataRoots({}, { env: { VOTEX_RECORD_DIR: "C:/kayit" } });
    expect(fallback).toEqual(["C:/kayit"]);
  });

  it("withSourceData damgayı ekler, var olan damgayı EZMEZ", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-stamp-with-"));
    tempDirs.push(dir);
    fs.writeFileSync(path.join(dir, "x.bin"), "x");
    const stamped = withSourceData({ at: "2026-01-01T00:00:00.000Z", dir });
    expect(stamped.sourceData.files).toBe(1);
    const kept = withSourceData({ sourceData: { files: 9, newestAt: "2026-03-03T00:00:00.000Z" }, dir });
    expect(kept.sourceData.files).toBe(9);
  });
});
