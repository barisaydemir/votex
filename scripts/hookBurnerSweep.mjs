#!/usr/bin/env node
/**
 * hookBurnerSweep.mjs — yakıcı sayısını 0'dan 20'ye süpürüp YEŞİL BANDI ölçer.
 *
 * Neden: kapının `burnerLoadFactor` değeri (hedef toplam yük = çekirdek ×
 * factor) 2026-12-07'de "0/4/8 yeşil, 12/16/20 kırmızı" ölçümünden türetilmişti
 * ama o ölçüm SABİT yakıcı rejimindeydi ve dış yük her koşumda aynı değildi.
 * Bu betik her yakıcı sayısını tek tek koşar, koşum öncesi/sonrası DIŞ YÜKÜ
 * örnekler ve "hangi TOPLAM yüke kadar yeşil" sorusunu sayıyla yanıtlar.
 *
 * Ölçüm: gerçek kapı (`hookStrictGate.mjs --burners=N --no-timings`), sıkı küme,
 * H=50. Kapı çıkış kodu + `Hook timed out` + `Tests N failed` sayılır.
 *
 * Kullanım:
 *   node scripts/hookBurnerSweep.mjs                     ← 0..20, adım 1
 *   node scripts/hookBurnerSweep.mjs --step=2            ← 0,2,…,20
 *   node scripts/hookBurnerSweep.mjs --values=8,10,12 --repeat=3
 *   node scripts/hookBurnerSweep.mjs --md-out=reports/hook-yakici-supurme.md
 *   node scripts/hookBurnerSweep.mjs --dry-run
 *
 * Yeşil tanımı: exit 0 VE `Hook timed out` yok VE failed test yok. Aynı yakıcı
 * sayısı birden çok kez koşulursa HEPSİ yeşil olmalı.
 *
 * Türetilen formül: `loadPerCore = (yeşil bandın en yüksek TOPLAM yükü) / çekirdek`.
 * Yani kapı hedefi "bu makinede kanıtla yeşil kalan en yüksek toplam yük"tür;
 * çekirdeğe bölme, bandın çekirdekle doğrusal ölçeklendiği varsayımıdır (sınır).
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { sampleBusyCores } from "./hookStrictGate.mjs";

const ROOT = join(import.meta.dirname, "..");
const GATE = join(ROOT, "scripts", "hookStrictGate.mjs");

export const DEFAULTS = {
  from: 0,
  to: 20,
  step: 1,
  repeat: 1,
  hookTimeout: 50,
  /** Tek koşumun üst sınırı: kızıl koşum makineyi kilitlemesin. */
  runTimeoutMs: 240_000,
  busySampleMs: 250,
};

const int = (value, fallback, label, { min = 0 } = {}) => {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min) {
    throw new Error(`${label} ≥ ${min} tam sayı olmalı (verilen: ${value})`);
  }
  return number;
};

export function parseArgs(argv = []) {
  const plan = {
    ...DEFAULTS,
    values: null,
    merged: [],
    dryRun: false,
    reportOnly: false,
    mdOut: null,
    jsonOut: null,
    help: false,
  };
  for (const arg of argv) {
    if (arg === "--dry-run") { plan.dryRun = true; continue; }
    if (arg === "--report-only") { plan.reportOnly = true; continue; }
    if (arg === "--help" || arg === "-h") { plan.help = true; continue; }
    if (arg.startsWith("--from=")) { plan.from = int(arg.slice(7), plan.from, "--from"); continue; }
    if (arg.startsWith("--to=")) { plan.to = int(arg.slice(5), plan.to, "--to"); continue; }
    if (arg.startsWith("--step=")) { plan.step = int(arg.slice(7), plan.step, "--step", { min: 1 }); continue; }
    if (arg.startsWith("--repeat=")) { plan.repeat = int(arg.slice(9), plan.repeat, "--repeat", { min: 1 }); continue; }
    if (arg.startsWith("--hook-timeout=")) { plan.hookTimeout = int(arg.slice(15), plan.hookTimeout, "--hook-timeout", { min: 1 }); continue; }
    if (arg.startsWith("--run-timeout-ms=")) { plan.runTimeoutMs = int(arg.slice(17), plan.runTimeoutMs, "--run-timeout-ms", { min: 1000 }); continue; }
    if (arg.startsWith("--values=")) {
      const list = arg.slice(9).split(",").map((part) => part.trim()).filter(Boolean).map((part) => int(part, null, "--values"));
      if (list.length === 0) throw new Error("--values boş olamaz");
      plan.values = [...new Set(list)].sort((a, b) => a - b);
      continue;
    }
    if (arg.startsWith("--merge-json=")) { plan.merged.push(arg.slice(13)); continue; }
    if (arg.startsWith("--md-out=")) { plan.mdOut = arg.slice(9); continue; }
    if (arg.startsWith("--json-out=")) { plan.jsonOut = arg.slice(11); continue; }
    throw new Error(`tanınmayan argüman: ${arg}`);
  }
  if (plan.to < plan.from) throw new Error(`--to (${plan.to}) --from (${plan.from})dan küçük olamaz`);
  return plan;
}

/** Süpürülecek yakıcı sayıları: `--values` varsa o, yoksa from..to adım adım. */
export function buildPlan({ from, to, step, values = null }) {
  if (values) return [...values];
  const list = [];
  for (let burners = from; burners <= to; burners += step) list.push(burners);
  return list;
}

/** Önceki süpürme JSON'undan kayıtları okur (tekrar koşmadan birleştirmek için). */
export function loadMergedRecords(paths = [], { read = readFileSync } = {}) {
  const records = [];
  for (const file of paths) {
    const parsed = JSON.parse(read(file, "utf8"));
    if (!Array.isArray(parsed?.records)) throw new Error(`${file}: records dizisi yok`);
    records.push(...parsed.records);
  }
  return records;
}

/** Kapı çıktısından hüküm alanları. Exit kodu ayrıca taşınır. */
export function parseRunOutput(stdout = "") {
  const failedMatch = stdout.match(/Tests\s+(\d+) failed/);
  const filesMatch = stdout.match(/Test Files\s+(\d+) failed/);
  return {
    failedTests: failedMatch ? Number(failedMatch[1]) : 0,
    failedFiles: filesMatch ? Number(filesMatch[1]) : 0,
    hookTimeouts: (stdout.match(/Hook timed out/g) ?? []).length,
    gateSaidGreen: /sonuç: YEŞİL/.test(stdout),
  };
}

const greenOf = (record) =>
  record.exitCode === 0 && record.hookTimeouts === 0 && record.failedTests === 0;

/**
 * Koşum kayıtlarını yakıcı sayısına göre toplar ve YEŞİL BANDI çıkarır.
 *
 * Bant, 0'dan başlayan KESİNTİSİZ yeşil aralıktır: 0 kırmızıysa makine sessiz
 * değildir ve bant yoktur (uydurma bant üretilmez). Bandın üstündeki tekil
 * yeşiller `isolatedGreens` olarak ayrıca raporlanır.
 *
 * @param {{burners:number, busyCores:number, totalLoad:number, exitCode:number,
 *          seconds:number, hookTimeouts:number, failedTests:number}[]} records
 * @param {{cores?:number}} [options]
 */
export function summarizeSweep(records, { cores = os.cpus().length } = {}) {
  const byBurners = new Map();
  for (const record of records) {
    if (!byBurners.has(record.burners)) byBurners.set(record.burners, []);
    byBurners.get(record.burners).push({ ...record, ok: greenOf(record) });
  }
  const counts = [...byBurners.keys()].sort((a, b) => a - b);
  const points = counts.map((burners) => {
    const runs = byBurners.get(burners);
    return {
      burners,
      runs,
      ok: runs.every((run) => run.ok),
      busyCores: Math.max(...runs.map((run) => run.busyCores)),
      totalLoad: Math.max(...runs.map((run) => run.totalLoad)),
      secondsMax: Math.max(...runs.map((run) => run.seconds)),
    };
  });

  const empty = {
    points,
    greenThrough: null,
    redFrom: null,
    isolatedGreens: [],
    greenMaxTotalLoad: null,
    redMinTotalLoad: null,
    loadPerCore: null,
    quiet: false,
  };
  if (points.length === 0) return empty;
  if (points[0].burners !== 0) return empty;
  if (!points[0].ok) return { ...empty, quiet: false };

  let index = 0;
  while (index < points.length && points[index].ok) index += 1;
  const band = points.slice(0, index);
  const rest = points.slice(index);
  const greenThrough = band.at(-1).burners;
  const redFrom = rest.length ? rest[0].burners : null;
  const greenMaxTotalLoad = Math.max(...band.map((point) => point.totalLoad));
  const redMinTotalLoad = rest.length ? Math.min(...rest.map((point) => point.totalLoad)) : null;

  return {
    points,
    greenThrough,
    redFrom,
    isolatedGreens: rest.filter((point) => point.ok).map((point) => point.burners),
    greenMaxTotalLoad,
    redMinTotalLoad,
    loadPerCore: greenMaxTotalLoad / Math.max(1, cores),
    quiet: true,
  };
}

/** Kanıt → formül: hedef toplam yük / çekirdek. Girdi yoksa null (uydurma yok). */
export function deriveLoadPerCore({ greenMaxTotalLoad, cores }) {
  if (!Number.isFinite(greenMaxTotalLoad) || !Number.isFinite(cores) || cores <= 0) return null;
  return greenMaxTotalLoad / cores;
}

const decimal = (value, digits = 1) =>
  Number.isFinite(value) ? Number(value).toFixed(digits).replace(".", ",") : "—";

export function formatMarkdown(summary, { cores = os.cpus().length, hookTimeout = 50 } = {}) {
  const lines = [
    "# Yakıcı süpürmesi — yeşil bant",
    "",
    `Makine: **${cores} mantıksal çekirdek** · sıkı küme · H=${hookTimeout} ms · ` +
      `her yakıcı sayısı için tekrarlar toplanmıştır.`,
    "",
    "| Yakıcı | Koşum | Dış yük (maks) | Toplam yük | Süre (maks) | Sonuç | Hook timeout | Failed test |",
    "|---:|---:|---:|---:|---:|---|---:|---:|",
  ];
  for (const point of summary.points) {
    lines.push(
      `| ${point.burners} | ${point.runs.length} | ${decimal(point.busyCores)} | ${decimal(point.totalLoad)} | ` +
        `${decimal(point.secondsMax)} s | ${point.ok ? "**YEŞİL**" : "KIRMIZI"} | ` +
        `${point.runs.reduce((sum, run) => sum + run.hookTimeouts, 0)} | ` +
        `${point.runs.reduce((sum, run) => sum + run.failedTests, 0)} |`,
    );
  }
  lines.push("");
  if (!summary.quiet) {
    lines.push("**Yeşil bant YOK**: 0 yakıcıda bile koşum yeşil değil — makine sessiz değil, ölçüm tekrarlanmalı.");
  } else if (summary.greenThrough === null) {
    lines.push("**Yeşil bant YOK**: süpürme 0'dan başlamıyor.");
  } else {
    lines.push(
      `**Yeşil bant: 0–${summary.greenThrough} yakıcı** (kesintisiz). ` +
        `İlk kırmızı: ${summary.redFrom ?? "yok"}. ` +
        `Banttaki en yüksek toplam yük: **${decimal(summary.greenMaxTotalLoad)}**.`,
    );
    lines.push("");
    lines.push(
      `**Formül kanıtı:** \`loadPerCore = ${decimal(summary.greenMaxTotalLoad)} / ${cores} = ` +
        `${decimal(summary.loadPerCore, 3)}\` → \`burnerLoadFactor = ${decimal(summary.loadPerCore, 3)}\`.` +
        (summary.redMinTotalLoad !== null
          ? ` İlk kırmızının toplam yükü ${decimal(summary.redMinTotalLoad)}.`
          : ""),
    );
    if (summary.isolatedGreens.length) {
      lines.push("");
      lines.push(`Bandın üstünde tekil yeşiller: ${summary.isolatedGreens.join(", ")} (bant DEĞİL).`);
    }
  }
  lines.push("");
  lines.push("_Sınır: dış yük 250 ms örneklemesiyle ölçülür; toplam yük = yakıcı + ölçülen dış yük. Tek koşum kızıllığı bant dışı sayılır._");
  return lines.join("\n");
}

/** Tek koşum: gerçek kapıyı spawn eder, çıktıyı ayrıştırır. */
export function runGateOnce({ burners, hookTimeout, runTimeoutMs }, { spawn = spawnSync, execPath = process.execPath } = {}) {
  const started = Date.now();
  const result = spawn(
    execPath,
    [GATE, `--burners=${burners}`, `--hook-timeout=${hookTimeout}`, "--no-timings"],
    { cwd: ROOT, encoding: "utf8", timeout: runTimeoutMs, maxBuffer: 64 * 1024 * 1024 },
  );
  return {
    exitCode: typeof result.status === "number" ? result.status : 1,
    timedOut: result.signal === "SIGTERM" || result.error?.code === "ETIMEDOUT",
    seconds: (Date.now() - started) / 1000,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

/**
 * Süpürme döngüsü. `sample` ve `run` enjekte edilebilir (test gerçek yük
 * başlatmaz); kırmızı koşum döngüyü DURDURMAZ — bant dışı kanıt da toplanır.
 */
export async function sweep({
  plan,
  cores = os.cpus().length,
  sample = ({ sampleMs }) => sampleBusyCores({ sampleMs }),
  run = (options) => runGateOnce(options),
  log = (line) => console.log(line),
}) {
  const values = buildPlan(plan);
  const records = [];
  for (const burners of values) {
    for (let repeat = 1; repeat <= plan.repeat; repeat += 1) {
      const busyBefore = await sample({ sampleMs: DEFAULTS.busySampleMs });
      const result = run({ burners, hookTimeout: plan.hookTimeout, runTimeoutMs: plan.runTimeoutMs });
      const busyAfter = await sample({ sampleMs: DEFAULTS.busySampleMs });
      const busyCores = Math.max(busyBefore, busyAfter);
      const parsed = parseRunOutput(result.stdout ?? "");
      const record = {
        burners,
        repeat,
        busyCores,
        totalLoad: burners + busyCores,
        exitCode: result.exitCode,
        timedOut: Boolean(result.timedOut),
        seconds: result.seconds,
        ...parsed,
      };
      // Kırmızının NEDENİ kaybolmasın (timeout/failed test dışı süreç arızası olabilir).
      if (record.exitCode !== 0 || record.hookTimeouts > 0 || record.failedTests > 0) {
        record.stdoutTail = String(result.stdout ?? "").slice(-1500);
      }
      records.push(record);
      log(
        `yakıcı ${String(burners).padStart(2)}${plan.repeat > 1 ? ` (${repeat}/${plan.repeat})` : ""} · ` +
          `dış ${decimal(busyCores)} · toplam ${decimal(record.totalLoad)} · ` +
          `${record.exitCode === 0 && record.hookTimeouts === 0 ? "YEŞİL" : "KIRMIZI"} · ` +
          `${decimal(record.seconds)} s` +
          (record.hookTimeouts ? ` · timeout ${record.hookTimeouts}` : "") +
          (record.failedTests ? ` · failed ${record.failedTests}` : "") +
          (record.timedOut ? " · SÜRE SINIRI" : ""),
      );
    }
  }
  return { records, summary: summarizeSweep(records, { cores }), cores };
}

const USAGE = `kullanım: node scripts/hookBurnerSweep.mjs [seçenekler]
  --from=N --to=N --step=N   aralık (varsayılan 0..20, adım 1)
  --values=0,4,8,12          aralık yerine açık liste
  --repeat=N                 her yakıcı sayısı kaç kez (varsayılan 1)
  --hook-timeout=MS          vitest --hookTimeout (varsayılan 50)
  --run-timeout-ms=MS        tek koşum üst sınırı (varsayılan 240000)
  --merge-json=DOSYA         önceki süpürme kayıtlarıyla birleştir (tekrarlı)
  --report-only              koşum yapma; --merge-json kayıtlarından rapor üret
  --md-out=DOSYA             markdown rapor yaz
  --json-out=DOSYA           ham kayıtları JSON yaz
  --dry-run                  planı bas, koşum yapma`;

export async function main(argv = process.argv.slice(2), { log = (line) => console.log(line) } = {}) {
  let plan;
  try {
    plan = parseArgs(argv);
  } catch (error) {
    console.error(`hookBurnerSweep: ${error.message}`);
    console.error(USAGE);
    return 2;
  }
  if (plan.help) {
    log(USAGE);
    return 0;
  }
  const values = buildPlan(plan);
  const cores = os.cpus().length;
  if (plan.dryRun) {
    log(
      `yakıcı süpürmesi: ${values.join(",")} · ${plan.repeat} tekrar · H=${plan.hookTimeout} · ${cores} çekirdek`,
    );
    return 0;
  }

  const merged = plan.merged.length ? loadMergedRecords(plan.merged) : [];
  if (merged.length) log(`önceki kayıtlarla birleştirildi: ${merged.length} kayıt (${plan.merged.join(", ")})`);
  if (plan.reportOnly) {
    if (merged.length === 0) {
      console.error("hookBurnerSweep: --report-only için --merge-json zorunlu");
      return 2;
    }
    const summary = summarizeSweep(merged, { cores });
    const markdown = formatMarkdown(summary, { cores, hookTimeout: plan.hookTimeout });
    log(markdown);
    if (plan.mdOut) {
      writeFileSync(join(ROOT, plan.mdOut), `${markdown}\n`);
      log(`\nrapor yazıldı: ${plan.mdOut}`);
    }
    return summary.quiet && summary.greenThrough !== null ? 0 : 1;
  }

  const { records: fresh, summary: freshSummary } = await sweep({ plan, cores, log });
  const records = [...merged, ...fresh];
  const summary = merged.length ? summarizeSweep(records, { cores }) : freshSummary;
  const markdown = formatMarkdown(summary, { cores, hookTimeout: plan.hookTimeout });
  log("");
  log(markdown);
  if (plan.mdOut) {
    writeFileSync(join(ROOT, plan.mdOut), `${markdown}\n`);
    log(`\nrapor yazıldı: ${plan.mdOut}`);
  }
  if (plan.jsonOut) {
    writeFileSync(
      join(ROOT, plan.jsonOut),
      `${JSON.stringify({ cores, plan: { ...plan }, records, summary }, null, 2)}\n`,
    );
    log(`ham kayıtlar yazıldı: ${plan.jsonOut}`);
  }
  return summary.quiet && summary.greenThrough !== null ? 0 : 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().then((code) => {
    process.exitCode = code;
  });
}
