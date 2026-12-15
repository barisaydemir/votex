/**
 * reportSections.test.js — BÖLÜM BAZLI RAPORLAR (ortak motor).
 *
 * Her rapor üç parçadır: şablon markdown (başlıklar + `<!-- AUTO:sN -->`),
 * sondanın yazdığı JSON (`preamble` + `sections`), ve `sectionBlocks` üreteci.
 *
 * Değişmezler (her rapor için):
 *  1. Dosya, `render(template, JSON)` ile BAYT BAYT aynı.
 *  2. Blok DIŞINDA ölçüm sayısı yok.
 *  3. JSON değişince metin değişir; geri yüklenince aynı olur.
 *  4. Aynı ölçüm ikinci kez yazılmaz (`refreshReport` → `changed: false`).
 *  5. Rapor tek parça blok DEĞİL: en az iki blok taşır.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  dateOf,
  handWrittenNumbers,
  proseOf,
  refreshReport,
  renderReport,
  sectionBlocks,
} from "./reportBlocks.mjs";
import { SECTION_REPORTS } from "./reportRegistry.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function load(report) {
  const md = fs.readFileSync(path.join(ROOT, report.md), "utf8");
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, report.json), "utf8"));
  return { md, data };
}

function render(md, data) {
  return renderReport(md, data, {
    blocks: sectionBlocks(data),
    meta: { date: dateOf(data.at), version: String(data.version || "—") },
  });
}

describe.each(SECTION_REPORTS)("bölüm raporu — $md", (report) => {
  it("dosya, şablon + JSON'dan üretilenin TAM AYNISI", () => {
    const { md, data } = load(report);
    expect(render(md, data).text).toBe(md);
    expect(md).not.toContain("{{");
  });

  it("blok dışı metinde ölçüm sayısı yok", () => {
    const { md } = load(report);
    expect(handWrittenNumbers(proseOf(md))).toEqual([]);
  });

  it("JSON değişince metin değişir, geri yüklenince aynı olur", () => {
    const { md, data } = load(report);
    const changed = structuredClone(data);
    changed.sections[0].body.push("ölçüm notu: 7");
    const moved = render(md, changed).text;
    expect(moved).not.toBe(md);
    expect(moved).toContain("ölçüm notu: 7");
    expect(render(md, data).text).toBe(md);
  });

  it("aynı ölçüm ikinci kez YAZILMAZ", () => {
    const { md, data } = load(report);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-sections-"));
    const file = path.join(dir, "rapor.md");
    fs.writeFileSync(file, md, "utf8");
    const first = refreshReport({
      reportPath: file,
      measurement: data,
      blocks: sectionBlocks(data),
      meta: { date: dateOf(data.at), version: String(data.version || "—") },
    });
    expect(first.changed).toBe(false);
    expect(fs.readFileSync(file, "utf8")).toBe(md);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("tek parça blok değil: en az iki bölüm bloğu taşır", () => {
    const { data } = load(report);
    expect((data.sections || []).length).toBeGreaterThan(0);
    expect(Object.keys(sectionBlocks(data)).length).toBeGreaterThan(1);
  });
});
