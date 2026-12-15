#!/usr/bin/env node
/**
 * reportSweep.mjs — BORÇ SATIRLARINI TEK SEFERDE KOŞAR (geçici kanıt aracı).
 *
 * Her satır için rapor YOLUNU kaynağında taşıyan sondaları bulur, tek gerçek
 * üreticiyi seçer (dosya adı + klasör adı birlikte), opt-in env kapısını
 * kaynaktan okur ve testini koşar. Sonuç: reports/_sweep.tsv + reports/_sweep.log
 *
 * Kullanım: node scripts/reportSweep.mjs [--only <alt-dize>] [--limit N]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { discoverProbeReports, legacyReports } from "./reportRegistry.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, "")), "..");
const args = process.argv.slice(2);
const onlyArg = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : 0;

const found = new Map(discoverProbeReports(ROOT).map((row) => [row.report, row]));
const pending = legacyReports(ROOT).filter((row) => row.status === "pending" && row.report.includes(onlyArg));
const LOG = path.join(ROOT, "reports", "_sweep.log");
const RESULT = path.join(ROOT, "reports", "_sweep.tsv");
fs.writeFileSync(LOG, "");
fs.writeFileSync(RESULT, "");

function producersOf(report) {
  const base = path.basename(report);
  const dir = path.basename(path.dirname(report));
  const candidates = (found.get(report)?.writers || [])
    .filter((w) => w.endsWith(".mjs"))
    .filter((w) => {
      const src = fs.readFileSync(path.join(ROOT, w), "utf8");
      if (!src.includes(base)) return false;
      // `latest.md` gibi ortak adlar: klasör adı da kaynakta olmalı.
      return /^latest\./.test(base) ? src.includes(dir) : true;
    });
  return candidates;
}

let run = 0;
for (const entry of pending) {
  if (limit && run >= limit) break;
  const producers = producersOf(entry.report);
  const tests = [...new Set(producers.map((w) => w.replace(/\.mjs$/, ".test.js")))].filter((t) =>
    fs.existsSync(path.join(ROOT, t)),
  );
  const envs = new Set();
  for (const writer of producers) {
    const src = fs.readFileSync(path.join(ROOT, writer), "utf8");
    for (const m of src.matchAll(/process\.env\.(VOTEX_[A-Z0-9_]+)/g)) envs.add(m[1]);
  }
  const envNames = [...envs].filter((name) => /AUDIT|SWEEP|PROBE|RUN/.test(name));
  if (!tests.length) {
    fs.appendFileSync(RESULT, `${entry.report}\tNOTEST\t${producers.join(",") || "-"}\t-\t\t\n`);
    fs.appendFileSync(LOG, `\n===== ${entry.report}\nNO TEST · üretici: ${producers.join(",") || "yok"}\n`);
    continue;
  }
  const test = tests[0];
  run += 1;
  const env = {};
  for (const name of envNames) env[name] = "1";
  const started = Date.now();
  const out = spawnSync("npx", ["vitest", "run", test, "--reporter=dot"], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: "utf8",
    timeout: 600_000,
    shell: true,
  });
  const stdout = `${out.stdout || ""}${out.stderr || ""}`;
  const errorLine = /^(?:Error|AssertionError|TypeError|ReferenceError|FAIL)[^\n]*/m.exec(stdout)?.[0] || "";
  fs.appendFileSync(LOG, `\n===== ${entry.report} · ${test} · ${Object.keys(env).join(",") || "-"} · exit ${out.status}\n${stdout}\n`);
  fs.appendFileSync(RESULT, `${entry.report}\t${test}\t${Object.keys(env).join(",") || "-"}\t${out.status}\t${errorLine.replace(/\t/g, " ").slice(0, 300)}\t${Date.now() - started}\n`);
  console.log(`${entry.report}\t${out.status}\t${errorLine.slice(0, 100)}`);
}
console.log(`koşum: ${run} · günlük: ${LOG}`);
