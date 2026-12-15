#!/usr/bin/env node
/**
 * reportConvert.mjs — TEK RAPORU BÖLÜM MOTORUNA TAŞIR (geçici geçiş aracı).
 *
 * Sıra: sonda yazımını `writeSectionsReport`a çevir → md yedeği al → sondanın
 * opt-in testini gerçek kayıtlarla koş → geçtiyse JSON'u bölüm şablonuna çevir,
 * eski markdown'daki (sondanın üretmediği) bölümleri JSON'a taşı, sayı taşıyan
 * BAŞLIKLARI sayısız ada çevir ve markdown'ı `render` ile yaz. Kaldıysa geri alır.
 *
 * Kullanım: node scripts/reportConvert.mjs <rapor.md> <sonda.mjs> [--env NAME]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { dateOf, renderReport, sectionBlocks, splitSections, templateFromSections } from "./reportBlocks.mjs";
import { discoverProbeReports } from "./reportRegistry.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, "")), "..");
const [mdArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const envArg = process.argv.includes("--env") ? process.argv[process.argv.indexOf("--env") + 1] : "";

const mdPath = path.join(ROOT, mdArg);
const base = path.basename(mdArg);
const dirName = path.basename(path.dirname(mdArg));
const allWriters = [...new Set(discoverProbeReports(ROOT).find((row) => row.report === mdArg)?.writers || [])]
  .filter((w) => w.endsWith(".mjs"));
const strict = allWriters.filter((w) => {
  const src = fs.readFileSync(path.join(ROOT, w), "utf8");
  // Aynı dosya adı iki klasörde olabilir: klasör adı da kaynakta geçmeli.
  return src.includes(base) && src.includes(dirName);
});
const writerCandidates = (strict.length ? strict : allWriters.filter((w) => fs.readFileSync(path.join(ROOT, w), "utf8").includes(base)))
  .filter((w) => fs.existsSync(path.join(ROOT, w.replace(/\.mjs$/, ".test.js"))))
  .sort((a, b) => {
    const wa = fs.readFileSync(path.join(ROOT, a), "utf8");
    const wb = fs.readFileSync(path.join(ROOT, b), "utf8");
    return (wb.includes(base) ? 1 : 0) - (wa.includes(base) ? 1 : 0);
  });
if (!writerCandidates.length) {
  console.log(`ÜRETİCİ YOK: ${mdArg}`);
  process.exit(3);
}
const writerArg = writerCandidates[0];
const writerPath = path.join(ROOT, writerArg);
const jsonPath = mdPath.replace(/\.md$/, ".json");
const testPath = writerPath.replace(/\.mjs$/, ".test.js");
const importLine = 'import { writeSectionsReport } from "./reportBlocks.mjs";';
/** `writeFileSync(` çağrılarını argümanları ve bitiş konumuyla bulur (çok satırlı). */
function findWrites(text) {
  const writes = [];
  let at = text.indexOf("writeFileSync(");
  while (at >= 0) {
    const parsed = splitArgs(text, at + "writeFileSync(".length);
    if (parsed.args.length >= 2) writes.push({ at, end: parsed.end, args: parsed.args });
    at = text.indexOf("writeFileSync(", Math.max(at + 1, parsed.end));
  }
  return writes;
}

/** `writeFileSync(a, b)` argümanlarını parantez/tırnak dengeleyerek ayırır. */
function splitArgs(text, start) {
  const args = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") { current += ch + text[i + 1]; i += 1; continue; }
      if (ch === quote) quote = "";
      current += ch;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; current += ch; continue; }
    if (ch === "(" || ch === "[" || ch === "{") { depth += 1; current += ch; continue; }
    if (ch === ")") {
      if (depth === 0) { args.push(current.trim()); return { args, end: i + 1 }; }
      depth -= 1; current += ch; continue;
    }
    if (ch === "]" || ch === "}") { depth -= 1; current += ch; continue; }
    if (ch === "," && depth === 0) { args.push(current.trim()); current = ""; continue; }
    current += ch;
  }
  args.push(current.trim());
  return { args, end: text.length };
}

/** Markdown'ı üreten yazma satırını bulur: { index, indent, target, linesArg }. */
function findMdWrite(lines) {
  let found = null;
  lines.forEach((line, index) => {
    const at = line.indexOf("writeFileSync(");
    if (at < 0) return;
    const args = splitArgs(line, at + "writeFileSync(".length);
    if (args.length < 2) return;
    const [target, value] = args;
    if (/json/i.test(target) || /\.json/.test(line)) return;
    let linesArg;
    const template = /^`([\s\S]*)$/.exec(value);
    if (template) {
      const expr = /\$\{([\s\S]+?)\}/.exec(value)?.[1]?.trim() || "";
      if (!expr) return;
      const base = expr.replace(/\.join\([^)]*\)$/, "");
      linesArg = base !== expr ? base : `String(${expr}).split("\\n")`;
    } else if (/^[\w.$]+$/.test(value) || /^[\w.$]+\([\s\S]*\)$/.test(value)) {
      linesArg = `String(${value}).split("\\n")`;
    } else {
      return;
    }
    found = { index, indent: /^\s*/.exec(line)[0], target, linesArg };
  });
  return found;
}

const originalMd = fs.readFileSync(mdPath, "utf8");
const originalWriter = fs.readFileSync(writerPath, "utf8");
const backup = path.join(process.env.TEMP || "/tmp", `votex-report-${path.basename(mdPath)}`);
fs.writeFileSync(backup, originalMd, "utf8");

function revert(note) {
  fs.writeFileSync(writerPath, originalWriter, "utf8");
  fs.writeFileSync(mdPath, originalMd, "utf8");
  if (fs.existsSync(jsonPath)) fs.rmSync(jsonPath);
  console.log(`GERİ ALINDI: ${mdArg} — ${note}`);
  process.exit(2);
}

/** Yazma değerini `lines` argümanına çevirir; tanınmazsa null. */
function linesArgOf(value) {
  const template = /^`[\s\S]*`$/.test(value.trim());
  if (template) {
    // Şablonun TAMAMI korunur: `${...}` içindeki nesne/parantez içeren
    // ifadeler regex ile kesilirse üretilen kod bozulur ve vitest probe'u
    // hiç yükleyemez ("no tests" — ölçüldü 2026-12-13).
    return `String(${value.trim()}).split("\\n")`;
  }
  if (/^[\w.$]+$/.test(value.trim()) || /^[\w.$]+\([\s\S]*\)$/.test(value.trim())) {
    return `String(${value.trim()}).split("\\n")`;
  }
  // `[ ... ].join(...)` gibi çok satırlı birleşimler: diziyi saran ifade.
  const joined = /^\[([\s\S]*)\]\s*\.join\(/.exec(value.trim());
  if (joined) return `[${joined[1]}].filter((line) => true)`;
  return null;
}

// 1) sonda yazımını bölüm motoruna çevir
if (!originalWriter.includes("writeSectionsReport")) {
  const writes = findWrites(originalWriter)
    .map((write) => ({ ...write, linesArg: linesArgOf(write.args[1] || "") }))
    .filter((write) => write.linesArg && !/json/i.test(write.args[0]));
  if (!writes.length) revert("tek md yazma satırı yok");
  let next = originalWriter;
  for (const write of [...writes].sort((a, b) => b.at - a.at)) {
    // `fs.writeFileSync(` çağrısında `fs.` ÖNEKİ de değiştirilir: yoksa
    // `fs.writeSectionsReport is not a function` verir (ölçüldü 0.4.888).
    const start = next.slice(Math.max(0, write.at - 3), write.at) === "fs." ? write.at - 3 : write.at;
    const target = write.args[0].trim();
    next = `${next.slice(0, start)}writeSectionsReport({ reportPath: ${target}, `
      + `jsonPath: String(${target}).replace(/\\.md$/, ".json"), lines: ${write.linesArg} });`
      + next.slice(write.end);
  }
  if (!next.includes("writeSectionsReport")) revert("tek md yazma satırı yok");
  if (!next.includes(importLine)) {
    // İçe aktarma DOSYANIN SONUNA eklenir: çok satırlı `import { ... }`
    // bloğunun ortasına düşüp kaynağı bozmasın (ölçüldü 2026-12-13).
    // ESM'de import bildirimleri yukarı taşınır; sıra sonucu değiştirmez.
    next = `${next.replace(/\s*$/, "")}\n${importLine}\n`;
  }
  fs.writeFileSync(writerPath, next, "utf8");
}

// 2) sondayı koş
const env = { ...process.env };
let envName = envArg;
if (!envName) {
  // KAPI TEST DOSYASINDA: `it.skipIf(!process.env.VOTEX_...)`.
  const testSource = fs.readFileSync(testPath, "utf8");
  envName = /VOTEX_[A-Z0-9_]*(?:AUDIT|SWEEP|PROBE|RUN)[A-Z0-9_]*/.exec(testSource)?.[0] || "";
}
if (envName) env[envName] = "1";
const out = spawnSync("npx", ["vitest", "run", path.relative(ROOT, testPath).replace(/\\/g, "/"), "--reporter=dot"], {
  cwd: ROOT,
  env,
  encoding: "utf8",
  timeout: 900_000,
  shell: true,
});
fs.writeFileSync(path.join(ROOT, "reports", `_convert-${path.basename(mdPath, ".md")}.log`), `${out.stdout || ""}${out.stderr || ""}`, "utf8");
if (/\b1 skipped\b|no tests|Tests\s+0 passed/.test(`${out.stdout || ""}`)) {
  revert(`test koşmadı (kapı ${envName || "bulunamadı"}): ${/Tests\s+[^\n]*/.exec(out.stdout || "")?.[0] || ""}`);
}
if (out.status !== 0 || !fs.existsSync(jsonPath)) {
  // Test raporu yazmadı: sondayı BAŞSIZ (node) koş.
  const direct = spawnSync(process.execPath, [path.relative(ROOT, writerPath)], {
    cwd: ROOT,
    env,
    encoding: "utf8",
    timeout: 900_000,
  });
  const directText = `${direct.stdout || ""}${direct.stderr || ""}`;
  fs.writeFileSync(path.join(ROOT, "reports", `_convert-${path.basename(mdPath, ".md")}-node.log`), directText, "utf8");
  // Rapor yazıldıysa (`📝 rapor:` + JSON) sonuç kodu KALDI/exit 1 olsa da kabul et.
  if (!fs.existsSync(jsonPath)) {
    const text = `${out.stdout || ""}${out.stderr || ""}\n${directText}`;
    const errorLine = /^(?:Error|AssertionError|TypeError|ReferenceError|FAIL)[^\n]*/m.exec(text)?.[0] || `exit ${out.status}`;
    revert(`koşum kırmızı: ${errorLine.slice(0, 300)}`);
  }
}

// 3) JSON + eski markdown bölümlerini birleştir
const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
const known = new Set((data.sections || []).map((s) => s.heading));
const old = splitSections(originalMd.split(/\r?\n/));
let nextId = (data.sections || []).length + 1;
for (const section of old.sections) {
  if (known.has(section.heading)) continue;
  data.sections.push({ id: `s${nextId}`, heading: section.heading, body: section.body });
  known.add(section.heading);
  nextId += 1;
}
// Sayı taşıyan BAŞLIKLAR bloğun dışında kalır: başlıktaki sayıyı gövdeye taşı.
data.sections = data.sections.map((section) => {
  if (!/\d/.test(section.heading)) return section;
  const bare = section.heading.replace(/[—–-]?\s*\(?[^()]*\d[^()]*\)?\s*$/u, "").trim() || "## Ölçüm";
  const moved = section.heading.replace(/^##\s*/, "");
  return { ...section, heading: bare, body: [`- Ölçüm notu: ${moved}`, "", ...section.body] };
});
fs.writeFileSync(jsonPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");

// 4) şablon + markdown (preamble s0 BLOĞUNDA kalır)
const title = originalMd.split(/\r?\n/).find((line) => line.startsWith("# ")) || `# ${path.basename(mdPath, ".md")}`;
const template = templateFromSections({
  title,
  preamble: ["", "Bu dosya ELLE yazılır, SAYILARI elle yazılmaz: aşağıdaki `AUTO` blokları sonda",
    `koşumunda ölçümden üretilir. Sayı kaynağı \`${path.relative(ROOT, jsonPath).replace(/\\/g, "/")}\`dur.`],
  sections: data.sections,
});
const rendered = renderReport(template, data, {
  blocks: sectionBlocks(data),
  meta: { date: dateOf(data.at), version: String(data.version || "—") },
}).text;
fs.writeFileSync(mdPath, rendered, "utf8");
console.log(`TAŞINDI: ${mdArg} · ${data.sections.length} bölüm · ${path.relative(ROOT, jsonPath)}`);
