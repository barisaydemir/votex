#!/usr/bin/env node
/**
 * hookTimingReport.mjs — hook süre kayıtlarını (JSONL) p50/p95 tablosuna çevirir.
 *
 * Girdi: `scripts/hookTimingReporter.mjs`in yazdığı JSONL dosyaları (bir veya
 * birden çok). Her dosya bir koşumdur (sıkı küme H=50, tüm paket H=1000).
 *
 * Çıktı: dosya+hook başına n, p50, p95, max ve sınıra kalan pay (H − p95).
 * Pay NEGATİFSE o hook ölçülen koşumda sınırı aşmıştır (kırmızı koşumda olur).
 *
 * Kullanım:
 *   node scripts/hookTimingReport.mjs --limit=50 <timings.jsonl>
 *   node scripts/hookTimingReport.mjs --limit=1000 --top=40 <full.jsonl>
 *   node scripts/hookTimingReport.mjs --limit=50 --json <timings.jsonl>
 *
 * Sınır: p50/p95 nearest-rank ile hesaplanır (küçük n'de muhafazakâr);
 * ölçüm reporter'ın gördüğü duvar saatidir, Vitest'in iç sayacı değil.
 */
import { readFileSync } from "node:fs";
import { join, relative, isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

export const ROOT = join(import.meta.dirname, "..");

/** Kapının ve setup dosyasının paylaştığı ortam değişkeni (JSONL çıktı yolu). */
export const TIMINGS_ENV = "VOTEX_HOOK_TIMINGS";

const decimal = (value, digits = 1) =>
  Number(value).toFixed(digits).replace(".", ",");

/** Proje içindeki dosyayı köke göre, ayraçları `/` olacak şekilde kısaltır. */
export function normalizeFile(file, root = ROOT) {
  if (!file) return "<unknown>";
  if (!isAbsolute(file)) return file.replaceAll("\\", "/");
  const rel = relative(root, file);
  return (rel.startsWith("..") ? file : rel).replaceAll("\\", "/");
}

/**
 * JSONL metnini kayıtlara çevirir. Boş satır ve bozuk satır ATLANIR (sayılır);
 * tek bir bozuk satır tüm ölçümü düşürmez.
 * @returns {{records:{file:string,hook:string,ms:number,suite?:string}[], skipped:number}}
 */
export function parseTimings(text, root = ROOT) {
  const records = [];
  let skipped = 0;
  for (const line of String(text).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let raw;
    try {
      raw = JSON.parse(trimmed);
    } catch {
      skipped += 1;
      continue;
    }
    const ms = Number(raw?.ms);
    if (!Number.isFinite(ms) || ms < 0 || typeof raw?.hook !== "string") {
      skipped += 1;
      continue;
    }
    records.push({
      file: normalizeFile(raw.file, root),
      hook: raw.hook,
      ms,
      ...(typeof raw.suite === "string" && raw.suite ? { suite: raw.suite } : {}),
    });
  }
  return { records, skipped };
}

export function readTimings(path, root = ROOT) {
  return parseTimings(readFileSync(path, "utf8"), root);
}

/** Nearest-rank yüzdelik: sıralı dizide ceil(q·n)−1 (0 tabanlı). */
export function quantile(sorted, q) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[index];
}

/** Bir grup ölçümün özeti + sınıra kalan pay. */
export function describe(samples, limit) {
  const sorted = [...samples].sort((a, b) => a - b);
  const p50 = quantile(sorted, 0.5);
  const p95 = quantile(sorted, 0.95);
  const max = sorted[sorted.length - 1] ?? 0;
  const over = sorted.filter((ms) => ms >= limit).length;
  return {
    count: sorted.length,
    p50,
    p95,
    max,
    headroomP50: limit - p50,
    headroomP95: limit - p95,
    usedP95: limit > 0 ? p95 / limit : 0,
    over,
  };
}

/**
 * Kayıtları "dosya + hook" düzeyinde toplar.
 * @param {{file:string,hook:string,ms:number,suite?:string}[]} records
 * @param {{limit:number}} options
 * @returns {{rows:object[], byHook:object[], count:number, files:number, limit:number}}
 */
export function summarize(records, { limit }) {
  const groups = new Map();
  for (const record of records) {
    const label = record.suite ? `${record.hook} · ${record.suite}` : record.hook;
    const key = `${record.file}::${label}`;
    if (!groups.has(key)) groups.set(key, { file: record.file, hook: label, samples: [] });
    groups.get(key).samples.push(record.ms);
  }
  const rows = [...groups.values()].map(({ file, hook, samples }) => ({
    file,
    hook,
    ...describe(samples, limit),
  }));
  // En dar pay önce: rapor "neye ne kadar kaldı" sorusunu ilk satırda yanıtlar.
  rows.sort((a, b) => a.headroomP95 - b.headroomP95 || a.file.localeCompare(b.file) || a.hook.localeCompare(b.hook));

  const hookGroups = new Map();
  for (const record of records) {
    if (!hookGroups.has(record.hook)) hookGroups.set(record.hook, []);
    hookGroups.get(record.hook).push(record.ms);
  }
  const byHook = [...hookGroups.entries()]
    .map(([hook, samples]) => ({ hook, ...describe(samples, limit) }))
    .sort((a, b) => a.headroomP95 - b.headroomP95);

  return {
    rows,
    byHook,
    count: records.length,
    files: new Set(records.map((record) => record.file)).size,
    limit,
  };
}

/** Markdown tablo (rapora yapıştırılabilir). */
export function formatTable(rows, { limit, maxRows = rows.length } = {}) {
  const selected = rows.slice(0, maxRows);
  const lines = [
    `| Dosya | Hook | n | p50 (ms) | p95 (ms) | max (ms) | H−p95 (ms) | p95/H |`,
    `|---|---|---:|---:|---:|---:|---:|---:|`,
  ];
  for (const row of selected) {
    lines.push(
      `| \`${row.file}\` | ${row.hook} | ${row.count} | ${decimal(row.p50)} | ${decimal(row.p95)} | ` +
        `${decimal(row.max)} | ${decimal(row.headroomP95)} | ${decimal(row.usedP95 * 100, 0)}% |`,
    );
  }
  if (rows.length > selected.length) {
    lines.push(`| … ${rows.length - selected.length} satır daha | | | | | | | |`);
  }
  if (limit) lines.push(`\n_H=${limit} ms · sıralama H−p95 artan (en dar pay önce)._`);
  return lines.join("\n");
}

/** Kapı için tek satırlık özet (konsol). */
export function formatRowLine(row) {
  return (
    `${row.file} · ${row.hook} · n=${row.count} · p50 ${decimal(row.p50)} ms · ` +
    `p95 ${decimal(row.p95)} ms · max ${decimal(row.max)} ms · pay(p95) ${decimal(row.headroomP95)} ms`
  );
}

function intArg(value, fallback, label) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new Error(`${label} pozitif tam sayı olmalı (verilen: ${value})`);
  return number;
}

export function parseArgs(argv = []) {
  const plan = { limit: null, top: null, json: false, files: [], help: false };
  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") { plan.help = true; continue; }
    if (arg === "--json") { plan.json = true; continue; }
    if (arg.startsWith("--limit=")) { plan.limit = intArg(arg.slice(8), null, "--limit"); continue; }
    if (arg.startsWith("--top=")) { plan.top = intArg(arg.slice(6), null, "--top"); continue; }
    if (arg.startsWith("--")) throw new Error(`tanınmayan argüman: ${arg}`);
    plan.files.push(arg);
  }
  return plan;
}

const USAGE = `kullanım: node scripts/hookTimingReport.mjs --limit=50 [--top=N] [--json] <timings.jsonl> [...]
  --limit=MS   hook sınırı (sıkı küme 50, --full 1000); pay buna göre hesaplanır
  --top=N      tabloda en dar paylı N satır (varsayılan: hepsi)
  --json       tablo yerine JSON özeti`;

export function main(argv = process.argv.slice(2), log = (line) => console.log(line)) {
  let plan;
  try {
    plan = parseArgs(argv);
  } catch (error) {
    console.error(`hookTimingReport: ${error.message}`);
    console.error(USAGE);
    return 2;
  }
  if (plan.help || plan.files.length === 0) {
    log(USAGE);
    return plan.help ? 0 : 2;
  }
  if (plan.limit === null) {
    console.error("hookTimingReport: --limit zorunlu (H=50 veya H=1000)");
    return 2;
  }

  const records = [];
  let skipped = 0;
  for (const file of plan.files) {
    try {
      const parsed = readTimings(file);
      records.push(...parsed.records);
      skipped += parsed.skipped;
    } catch (error) {
      console.error(`hookTimingReport: ${file} okunamadı: ${error.message}`);
      return 1;
    }
  }

  const summary = summarize(records, { limit: plan.limit });
  if (plan.json) {
    log(JSON.stringify({ ...summary, skipped }, null, 2));
    return 0;
  }

  log(`hook süreleri · ${summary.count} kayıt · ${summary.files} dosya · H=${plan.limit} ms` +
    (skipped ? ` · ${skipped} bozuk satır atlandı` : ""));
  log("");
  log("Hook türüne göre:");
  for (const row of summary.byHook) {
    log(
      `  ${row.hook.padEnd(22)} n=${String(row.count).padStart(6)}  p50 ${decimal(row.p50).padStart(8)}  ` +
        `p95 ${decimal(row.p95).padStart(8)}  max ${decimal(row.max).padStart(8)}  pay(p95) ${decimal(row.headroomP95).padStart(8)} ms`,
    );
  }
  log("");
  log(formatTable(summary.rows, { limit: plan.limit, maxRows: plan.top ?? summary.rows.length }));
  return 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  process.exitCode = main();
}
