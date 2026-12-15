#!/usr/bin/env node
/**
 * testJsShuffle.mjs — SIRA BAĞIMLILIĞI KAPISI (kalıcı).
 *
 * Neden var?
 *   §26–§29'da sıra bağımlılıkları ELLE tarandı (40 dosya × 12 seed, tam paket
 *   dosya sırası × 3 seed). Elle tarama unutulur; bu betik aynı taramayı iki
 *   komuta indirir ve çıkış kodunu vitest'ten AYNEN taşır:
 *
 *     npm run test:js:shuffle       40 başsız dosya · TEST sırası · sabit seedler
 *     npm run test:js:shuffle:files TAM paket · DOSYA sırası · tek sabit seed
 *
 *   Dosya listesi/seed'ler `testShufflePolicy.mjs`te (tek karar yeri); ship
 *   hattı tam-paket komutunu oradan okur (`release.mjs`).
 *
 * Neden yük ölçümü?
 *   Kapı yanlış kırmızı üretirse güvenilirliğini kaybeder. `--load` mevcut
 *   yakıcı politikasını (`hookStrictGate.resolveBurners` — çekirdek × ölçülen
 *   faktör, dış yük düşülür) uygular; `--timings` her koşumun hook p95'ini
 *   `vitest.config.js`teki `hookTimeout` sınırına karşı basar. Seed seçimi bu
 *   iki bayrakla yapıldı (rapor §33.3): pay p95 üzerinden okunur, "test geçti"
 *   tek başına yeterli sayılmaz.
 *
 * Kullanım:
 *   npm run test:js:shuffle
 *   npm run test:js:shuffle -- --seed=8            ← tek seed (tanı)
 *   npm run test:js:shuffle -- --list              ← keşfedilen dosyaları bas
 *   npm run test:js:shuffle -- --load --timings    ← yük altında + hook p95
 *   npm run test:js:shuffle:files
 *   node scripts/testJsShuffle.mjs --help
 *
 * Sınır: dosyalar Vitest havuzunda PARALEL koşar; "yeşil" başsız ortam
 * içindir. Gerçek BLE/tarayıcı zamanlaması ve operatör etkileşimi kapsam dışı.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  DEFAULTS as HOOK_DEFAULTS,
  burnerCommand,
  resolveBurners,
  sampleBusyCores,
} from "./hookStrictGate.mjs";
import { TIMINGS_ENV, parseTimings, summarize } from "./hookTimingReport.mjs";
import {
  FULL_PACKAGE_FILE_SEED,
  HEADLESS_SEEDS,
  fileListHash,
  fullPackageShuffleArgs,
  headlessShuffleArgs,
  headlessTestFiles,
  hookTimeoutLimit,
  parseTestFilesSummary,
  parseVitestSummary,
  runSeeds,
} from "./testShufflePolicy.mjs";

const ROOT = join(import.meta.dirname, "..");
const VITEST_ENTRY = join(ROOT, "node_modules", "vitest", "vitest.mjs");

const USAGE = `kullanım: node scripts/testJsShuffle.mjs [seçenekler]

  (varsayılan)          40 başsız dosya · test sırası shuffle · sabit seed listesi
  --files               tam paket · dosya sırası shuffle · tek sabit seed
  --seed=N              yalnız bu seed'i koş (tanı; sabit listeyi değiştirmez)
  --list                keşfedilen dosyaları ve liste parmak izini bas, koşma
  --load                hook yakıcılarını başlat (hookStrictGate politikası)
  --timings             her seed için hook p95 + H sınırına pay bas
  --help`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const int = (value, label) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(`${label} pozitif tam sayı olmalı (verilen: ${value})`);
  }
  return number;
};

/** CLI → plan. Hata fırlatır; `main` çıkış koduna çevirir. */
export function parseCli(argv = []) {
  const plan = {
    mode: "headless",
    seed: null,
    list: false,
    load: false,
    timings: false,
  };
  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") { plan.help = true; continue; }
    if (arg === "--files") { plan.mode = "files"; continue; }
    if (arg === "--list") { plan.list = true; continue; }
    if (arg === "--load") { plan.load = true; continue; }
    if (arg === "--timings") { plan.timings = true; continue; }
    if (arg.startsWith("--seed=")) { plan.seed = int(arg.slice("--seed=".length), "--seed"); continue; }
    throw new Error(`tanınmayan argüman: ${arg}`);
  }
  plan.seeds = plan.seed !== null
    ? [plan.seed]
    : (plan.mode === "files" ? [FULL_PACKAGE_FILE_SEED] : [...HEADLESS_SEEDS]);
  return plan;
}

/** Bu koşumda kullanılacak dosyalar (tam pakette boş — vitest hepsini alır). */
export function filesForMode(plan, root = ROOT) {
  return plan.mode === "files" ? [] : headlessTestFiles(root);
}

/** Vitest argümanları — mod tek yerde ayrışır. */
export function vitestArgsFor(plan, files) {
  return plan.mode === "files" ? fullPackageShuffleArgs(plan.seeds[0]) : headlessShuffleArgs(files, plan.seeds[0]);
}

/** Özet satırı: dosya/test sayıları + süre. */
export function summaryLine({ output, seconds }) {
  const files = parseTestFilesSummary(output);
  const tests = parseVitestSummary(output);
  const parts = [];
  if (files) parts.push(`${files.passed}/${files.total} dosya`);
  if (tests) {
    const counts = [];
    if (tests.failed) counts.push(`${tests.failed} KIRMIZI`);
    if (tests.passed) counts.push(`${tests.passed} geçti`);
    if (tests.skipped) counts.push(`${tests.skipped} atlandı`);
    if (counts.length) parts.push(counts.join(" · "));
  }
  parts.push(`${seconds.toFixed(1).replace(".", ",")} s`);
  return parts.join(" · ");
}

/** Hook kayıtlarını özetle: en yüksek p95, sınır ve pay. */
export function hookTimingLine(file, limit) {
  let parsed;
  try {
    parsed = parseTimings(readFileSync(file, "utf8"));
  } catch {
    return "hook p95: kayıt dosyası okunamadı";
  }
  if (!parsed.records.length) return "hook p95: kayıt yok";
  const summary = summarize(parsed.records, { limit: limit ?? Number.POSITIVE_INFINITY });
  let worst = null;
  for (const row of summary.byHook) {
    if (!worst || row.p95 > worst.p95) worst = row;
  }
  if (!worst) return "hook p95: kayıt yok";
  const p95 = worst.p95.toFixed(1).replace(".", ",");
  const max = worst.max.toFixed(1).replace(".", ",");
  const headroom = limit === null
    ? "H okunamadı"
    : `pay ${(limit - worst.p95).toFixed(1).replace(".", ",")} ms · H=${limit} ms`;
  return `hook p95 ${p95} ms (${worst.hook} · max ${max} ms · ${headroom})`;
}

/**
 * Yakıcıları başlat (hookStrictGate politikası: hedef toplam yük = çekirdek ×
 * faktör, dış yük düşülür). Dönen çocuklar çağıranda öldürülür.
 */
async function startBurners({ log }) {
  const busy = await sampleBusyCores();
  const cores = os.cpus().length;
  const count = resolveBurners({ cores, busyCores: busy });
  log(
    `yük: ${busy.toFixed(1).replace(".", ",")}/${cores} çekirdek meşgul → ${count} yakıcı ` +
      `(hedef toplam ${Math.max(0, Math.round(cores * HOOK_DEFAULTS.burnerLoadFactor))})`,
  );
  const [command, args] = burnerCommand(HOOK_DEFAULTS.burnMs);
  const children = [];
  for (let i = 0; i < count; i += 1) {
    const child = spawn(command, args, { stdio: "ignore", windowsHide: true });
    child.on?.("error", () => {});
    children.push(child);
  }
  if (children.length) await sleep(HOOK_DEFAULTS.warmupMs);
  return children;
}

function stopBurners(children) {
  for (const child of children) {
    try { child.kill(); } catch { /* zaten ölmüş */ }
  }
}

/**
 * Kapıyı koşar. `spawnFn` enjekte edilebilir (test: gerçek vitest başlatmaz).
 *
 * @returns {Promise<number>} çıkış kodu
 */
export async function runGate({
  plan,
  root = ROOT,
  spawnSyncFn = spawnSync,
  log = (line) => console.log(line),
  now = Date.now,
  startLoad = startBurners,
}) {
  const files = filesForMode(plan, root);
  if (plan.mode === "headless" && files.length === 0) {
    log("HATA: başsız test dosyası bulunamadı (headlessScene işareti) — kapı boş kümede yeşil demez.");
    return 1;
  }
  if (plan.list) {
    log(`başsız dosyalar: ${files.length} · sha256 ${fileListHash(files)}`);
    for (const file of files) log(`  ${file}`);
    log(`test seedleri: ${HEADLESS_SEEDS.join(", ")} · tam paket dosya seed: ${FULL_PACKAGE_FILE_SEED}`);
    return 0;
  }

  const limit = hookTimeoutLimit(root);
  const tmpDir = plan.timings ? mkdtempSync(join(os.tmpdir(), "votex-shuffle-")) : null;
  const burners = plan.load ? await startLoad({ log }) : [];
  const startedAll = now();
  let code = 0;

  try {
    const scope = plan.mode === "files"
      ? `tam paket · dosya sırası shuffle · tek seed ${plan.seeds[0]}`
      : `${files.length} başsız dosya · test sırası shuffle · seed listesi ${plan.seeds.join(", ")}`;
    log(`sıra kapısı: ${scope}`);
    if (plan.mode === "headless") log(`liste sha256: ${fileListHash(files)}`);
    if (plan.timings) log(`hook sınırı: ${limit === null ? "okunamadı" : `${limit} ms (vitest.config.js)`}`);

    code = runSeeds({
      seeds: plan.seeds,
      log,
      runSeed: (seed) => {
        const args = [VITEST_ENTRY, ...vitestArgsFor({ ...plan, seeds: [seed] }, files)];
        const timingsFile = tmpDir ? join(tmpDir, `seed-${seed}.jsonl`) : null;
        const env = timingsFile ? { ...process.env, [TIMINGS_ENV]: timingsFile } : process.env;
        const started = now();
        const result = spawnSyncFn(process.execPath, args, {
          cwd: root,
          encoding: "utf8",
          env,
          windowsHide: true,
          maxBuffer: 64 * 1024 * 1024,
        });
        const seconds = (now() - started) / 1000;
        const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
        const ok = result.status === 0;
        log(`  ${ok ? "✓" : "✗"} ${summaryLine({ output, seconds })}`);
        if (timingsFile && existsSync(timingsFile)) log(`  ${hookTimingLine(timingsFile, limit)}`);
        if (!ok) {
          const lines = output.trimEnd().split("\n");
          const cap = plan.mode === "files" ? 400 : 200;
          const shown = lines.slice(-cap).join("\n");
          log(shown);
          if (lines.length > cap) log(`… ${lines.length - cap} satır daha (tam çıktı yukarıda kırpıldı)`);
        }
        return ok;
      },
    });
  } finally {
    if (burners.length) {
      stopBurners(burners);
      log(`yakıcılar durduruldu: ${burners.length}`);
    }
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  }

  const seconds = ((now() - startedAll) / 1000).toFixed(1).replace(".", ",");
  log(`sonuç: ${code === 0 ? "YEŞİL" : "KIRMIZI"} · çıkış ${code} · ${seconds} s`);
  return code;
}

async function main(argv) {
  let plan;
  try {
    plan = parseCli(argv);
  } catch (error) {
    console.error(`testJsShuffle: ${error.message}`);
    console.error(USAGE);
    return 2;
  }
  if (plan.help) {
    console.log(USAGE);
    return 0;
  }
  return runGate({ plan });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
