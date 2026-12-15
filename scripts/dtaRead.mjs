#!/usr/bin/env node
/**
 * dta:read — sayısal okuma ölçümünü TEK komuta bağlar.
 *
 * 1) GERÇEK kayıttan virgüllü CANLI 3D özeti (üretim zinciri, `liveBriefSample`)
 * 2) Aynı özeti DTA'nın üretim talimatıyla metin modeline sorar (`dtaNumericReadingProbe.py`)
 * 3) Aynı özeti gerçek canlı ses modeline sorar (`dtaLiveNumericProbe.py`)
 * Rapor: reports/canli-sinyal/dta-sayisal-okuma.md (2. adım yazar, 3. adım ekler)
 *
 * Model emekli (404) / yoğun (503) / kota (429) ise sebep konsola ve rapora yazılır;
 * sayı uydurulmaz. Ön koşul: `Derin_Tarama_Asistan/.venv` + `config/api_keys.json`.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPORT = path.join(ROOT, "reports", "canli-sinyal", "dta-sayisal-okuma.md");
const WIN = process.platform === "win32";
const PYTHON = process.env.DTA_PYTHON
  || path.join(ROOT, "Derin_Tarama_Asistan", ".venv", WIN ? "Scripts/python.exe" : "bin/python");
const VITEST = path.join(ROOT, "node_modules", "vitest", "vitest.mjs");

/** Adımı koşar; `quiet` verilmezse çıktıyı basar (vitest gürültüsü yalnız hata halinde). */
function step(label, command, args, { env = {}, quiet = false } = {}) {
  process.stdout.write(`\n== ${label} ==\n`);
  const run = spawnSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  const output = `${run.stdout || ""}${run.stderr || ""}`.trim();
  if ((!quiet || run.status !== 0) && output) console.log(output);
  return { ok: run.status === 0, output };
}

function fail(message, detail = "") {
  console.error(`\nHATA: ${message}`);
  if (detail) console.error(detail.split("\n").slice(-12).join("\n"));
  process.exit(1);
}

if (!fs.existsSync(PYTHON)) {
  fail(
    `Python ortamı yok: ${path.relative(ROOT, PYTHON)}`,
    "Derin_Tarama_Asistan/.venv kurun ya da DTA_PYTHON=<python yolu> verin.",
  );
}
if (!fs.existsSync(VITEST)) fail(`vitest bulunamadı: ${path.relative(ROOT, VITEST)}`, "Önce `npm install`.");

const sample = step("1/3 gerçek kayıttan virgüllü özet", process.execPath,
  [VITEST, "run", "scripts/liveBriefSample.test.js"], { env: { VOTEX_BRIEF_SAMPLE: "1" }, quiet: true });
if (!sample.ok) fail("Özet üretilemedi (gerçek kayıt okunamadı).", sample.output);

const textRun = step("2/3 metin modeli · DTA üretim talimatı", PYTHON, ["scripts/dtaNumericReadingProbe.py"]);
const liveRun = step("3/3 canlı ses modeli · metin girdisi (3 oturum)", PYTHON, ["scripts/dtaLiveNumericProbe.py"]);

if (!fs.existsSync(REPORT)) fail("Rapor yazılmadı.", `${textRun.output}\n${liveRun.output}`);

console.log(`\nrapor: ${path.relative(ROOT, REPORT)}`);
if (!textRun.ok || !liveRun.ok) {
  console.warn("UYARI: bir adım hata koduyla bitti; rapor nedeni ve ölçülen sayıları taşıyor.");
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/dta-sayisal-okuma.md",
];
