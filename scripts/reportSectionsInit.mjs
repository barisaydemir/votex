#!/usr/bin/env node
/**
 * reportSectionsInit.mjs — MEVCUT BİR RAPORU BÖLÜM BLOKLU ŞABLONA ÇEVİRİR.
 *
 * Geçiş aracı (üretimde çalışmaz): raporu bir kez okur, `## ` başlıklarından
 * bölümlere ayırır ve dosyayı şu biçimde yazar:
 *
 *   # Başlık
 *   (kısa not)
 *   <!-- AUTO:s0 --> … <!-- /AUTO:s0 -->
 *   ## Bölüm
 *   <!-- AUTO:s1 --> … <!-- /AUTO:s1 -->
 *
 * GÖVDELER BOŞALTILIR: içerik artık sondanın yazdığı JSON'dan gelir. Şablon bir
 * kez yazılır, commit'te durur; test dosyayı `render(şablon, JSON)` ile
 * karşılaştırır.
 *
 * Kullanım:
 *   node scripts/reportSectionsInit.mjs --md reports/canli-sinyal/doygunluk.md
 *   node scripts/reportSectionsInit.mjs --md … --json reports/canli-sinyal/doygunluk.json
 */

import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

import { splitSections, templateFromSections } from "./reportBlocks.mjs";

function argOf(args, name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function main() {
  const args = process.argv.slice(2);
  const md = argOf(args, "--md");
  if (!md) throw new Error("--md gerekli");
  const json = argOf(args, "--json") || md.replace(/\.md$/, ".json");
  const source = readFileSync(md, "utf8");
  const lines = source.split("\n");
  const title = lines.find((line) => line.startsWith("# ")) || `# ${basename(md, ".md")}`;
  const { preamble, sections } = splitSections(lines);
  // Preamble'ın ilk satırı başlıktır: şablonda başlık olarak durur.
  const body = preamble.filter((line) => line !== title);
  while (body.length && body[0] === "") body.shift();
  body.push(
    "",
    "Bu dosya ELLE yazılır, SAYILARI elle yazılmaz: aşağıdaki `AUTO` blokları sonda",
    `koşumunda ölçümden üretilir. Sayı kaynağı \`${json.split(/[\\/]/).slice(-2).join("/")}\`dur.`,
  );
  const template = templateFromSections({ title, preamble: body, sections });
  writeFileSync(md, template, "utf8");
  console.log(`şablon: ${md} · ${sections.length} bölüm + preamble`);
}

main();
