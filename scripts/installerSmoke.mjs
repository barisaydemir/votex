#!/usr/bin/env node
/**
 * installerSmoke.mjs — üretilen kurulum paketlerini sessizce KURAR ve KALDIRIR.
 *
 * Neden: Inno Setup'ta tanımsız bir sabit/yanlış bir parametre DERLEMEDE değil
 * KURULUM ANINDA patlar. 0.4.333 Artemis paketi bu yüzden kurulamadı
 * (`Runtime error: Internal error: Unknown constant 'userprofile'`) — derleme,
 * birim testleri ve hash kapısı temizdi, paket yine de açılmıyordu. Bu betik
 * paketi gerçekten kurar, beklenen dosyaları ve kurulum günlüğünü doğrular,
 * sonra kaldırır.
 *
 * Kurulum YAN ETKİSİZDİR: betiklerdeki `SMOKETEST=1` kapıları süreç kapatma,
 * eski kurulum kaldırma, runtime (VC++/WebView2/Node/Rust), ayar yazma ve DTA
 * hazırlık adımlarını atlar; `AppRoot` her şeyi `/DIR` ile verilen geçici
 * klasörde tutar; AppId `-SMOKE` ekiyle ayrıdır (gerçek kurulumun kaldırma
 * kaydına dokunulmaz); `/CURRENTUSER` ile yönetici yetkisi/UAC istemi yoktur;
 * `/NOICONS` + `/TASKS=""` ile kısayol yazılmaz.
 *
 * Kullanım:
 *   node scripts/installerSmoke.mjs                     ← package.json sürümü
 *   node scripts/installerSmoke.mjs --version 0.4.335
 *   node scripts/installerSmoke.mjs --only artemis      ← tek paket
 *   node scripts/installerSmoke.mjs --keep              ← başarıda da klasörü bırak
 *
 * Çıkış kodu: 0 = paket(ler) kurulup kaldırıldı · 1 = kurulum/kaldırma/yan etki
 * sorunu · Windows dışında hiçbir şey kurulmaz (atlandı, çıkış 0).
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = join(import.meta.dirname, "..");

/** Duman testi kapısı: .iss dosyaları bu parametreyi okur (`{param:SMOKETEST|0}`). */
export const SMOKE_PARAM = "SMOKETEST";
/** Inno günlüğündeki başarı satırı (gerçek kurulumda ölçüldü). */
export const LOG_SUCCESS_MARKER = "Installation process succeeded.";
/**
 * Kurulum ANINDA patlayan hata izleri. `Runtime error`/`Unknown constant`
 * doğrudan 0.4.333 vakasıdır; hepsi günlükte satır olarak görünür.
 */
export const LOG_FATAL_MARKERS = [
  "Runtime error",
  "Internal error",
  "Unknown constant",
  "Access violation",
  "Unknown identifier",
];

/** Bu turun paketlerinin yazmaması gereken kullanıcı/sistem konumları. */
export const GUARDED_DIRS = (env = process.env) => {
  const local = env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
  const roaming = env.APPDATA || join(homedir(), "AppData", "Roaming");
  const pf = env.ProgramFiles || "C:\\Program Files";
  return [
    join(local, "Programs", "VOTEX"),
    join(local, "Programs", "DerinTaramaAsistan"),
    join(local, "Programs", "DFT_Suite"),
    join(pf, "VOTEX"),
    join(pf, "DerinTaramaAsistan"),
    join(pf, "DFT_Suite"),
    join(pf, "VotexArtemis"),
    join(roaming, "Microsoft", "Windows", "Start Menu", "Programs", "DFT Suite"),
    join(roaming, "Microsoft", "Windows", "Start Menu", "Programs", "VotexArtemis"),
    // Masaüstü: /TASKS="" kısayolu kapatır — yazılırsa burada görünür.
    env.USERPROFILE ? join(env.USERPROFILE, "Desktop") : join(homedir(), "Desktop"),
  ];
};

/* ── Saf yardımcılar (birim testlenir) ───────────────────── */

/**
 * Kurulum argümanları. Sıra/sözdizimi Inno Setup 6'ya göre ÖLÇÜLDÜ:
 *   `/TASKS=""` hiçbir görev seçmez (masaüstü kısayolu yok),
 *   `/CURRENTUSER` yönetici olmayan modu zorlar (aksi hâlde UAC istemi
 *     kurulumu bekletir; ölçüldü: istemsiz koşum 180 s asılı kaldı),
 *   `/DIR=` ve `/LOG=` değerleri TIRNAKSIZ verilir: değerin içine konan
 *     `"` Inno'nun ayrıştırmasını bozuyor ve kurulum günlük bile açmadan
 *     hata koduyla dönüyordu (ölçüldü). Boşluklu yolları Node kendisi
 *     tırnaklar, Inno bunu doğru okur.
 */
export function installArgs({ dir, log }) {
  return [
    "/VERYSILENT",
    "/SUPPRESSMSGBOXES",
    "/NORESTART",
    "/SP-",
    "/CURRENTUSER",
    "/NOICONS",
    '/TASKS=""',
    `/DIR=${dir}`,
    `/LOG=${log}`,
    `/${SMOKE_PARAM}=1`,
  ];
}

/** Kaldırıcı argümanları (kaldırıcı `_?=` olmadan kendi kaydını da siler). */
export function uninstallArgs() {
  return ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"];
}

/**
 * Ürün başına kurulumdan sonra GÖRÜLMESİ gereken dosyalar (kurulum köküne
 * göre). TEK kaynak: duman testi (`installerSmoke`) ve sandbox ölçümü
 * (`installerVerdicts`) aynı listeyi okur — ikinci bir liste yazma.
 */
export function expectedFiles(product) {
  if (product === "votex") {
    return [
      join("VOTEX", "Votex.exe"),
      join("VOTEX", "VotexProb.exe"),
      join("DerinTaramaAsistan", "launcher.py"),
      "unins000.exe",
    ];
  }
  if (product === "artemis") return ["VotexArtemis.exe", "VotexProb.exe", "unins000.exe"];
  return [];
}

/** Doğrulanacak paketler: bu turun iki setup'ı ve kurulumdan sonra beklenen dosyalar. */
export function smokeTargets({ root = ROOT, version, only = "" } = {}) {
  const dir = join(root, "KURULUM_PAKETLERI");
  const all = [
    {
      key: "votex",
      label: "Votex",
      exe: join(dir, `Votex_${version}_Kurulum.exe`),
      expected: expectedFiles("votex"),
    },
    {
      key: "artemis",
      label: "VotexArtemis",
      exe: join(dir, `VotexArtemis_${version}_Kurulum.exe`),
      expected: expectedFiles("artemis"),
    },
  ];
  // Varsayılan YALNIZ Votex: Artemis setup'ı artık üretilmiyor (0.4.512).
  // Artemis hedefi tarihsel paketleri ölçmek için açık `--only artemis` ile gelir.
  const want = String(only ?? "").trim().toLowerCase() || "votex";
  return all.filter((target) => target.key === want);
}

/** Günlükteki ölümcül satırlar (boş dizi = kurulum hata basmadı). */
export function installLogProblems(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .filter((line) => LOG_FATAL_MARKERS.some((marker) => line.includes(marker)))
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 6);
}

/** Günlük başarı satırını taşıyor mu? */
export function logSucceeded(text) {
  return String(text ?? "").includes(LOG_SUCCESS_MARKER);
}

/** Klasörün tek seviye dökümü (ad + boyut): kurulumun dokunup dokunmadığını ölçer. */
export function snapshotDir(path) {
  if (!existsSync(path)) return "yok";
  try {
    return readdirSync(path)
      .sort()
      .map((name) => {
        try {
          return `${name}:${statSync(join(path, name)).size}`;
        } catch {
          return `${name}:?`;
        }
      })
      .join("|");
  } catch {
    return "okunamadı";
  }
}

/** İki döküm arasındaki değişen adlar (boş dizi = dokunulmadı). */
export function snapshotChanged(before, after) {
  if (before === after) return [];
  const names = new Set();
  const parse = (dump) => (dump === "yok" || dump === "okunamadı"
    ? []
    : dump.split("|").map((entry) => entry.split(":")[0]));
  for (const name of [...parse(before), ...parse(after)]) names.add(name);
  const list = (dump) => new Set(parse(dump));
  const a = list(before);
  const b = list(after);
  return [...names].filter((name) => a.has(name) !== b.has(name)).sort();
}

/** Kurulumun ve kaldırmanın yol açmaması gereken kullanıcı konumları. */
export function guardSnapshot(dirs = GUARDED_DIRS()) {
  return dirs.map((path) => ({ path, dump: snapshotDir(path) }));
}

/** Dökümlerden değişenler (kurulum gerçek kuruluma dokunduysa dolu döner). */
export function guardChanges(before, after) {
  return before
    .map((entry, index) => ({
      path: entry.path,
      changed: entry.dump !== after[index]?.dump,
    }))
    .filter((entry) => entry.changed)
    .map((entry) => entry.path);
}

/**
 * Ürünlerin kaldırma (Add/Remove) kayıtları — duman testi bunlara dokunmamalı.
 * Adlar Inno'nun ürettiği gibidir (AppId'nin sonunda İKİ kapanış parantezi).
 */
export const UNINSTALL_KEYS = [
  "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{A7E3C2B1-DFT1-4E8A-9F01-VOTEXDTA0001}}_is1",
  "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{A7E3C2B1-DFT1-4E8A-9F01-VOTEXDTA0001}}_is1",
  "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{B8F4D3C2-ART2-5F9B-A012-VOTEXART0002}}_is1",
  "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{B8F4D3C2-ART2-5F9B-A012-VOTEXART0002}}_is1",
];

function registryExists(key) {
  if (process.platform !== "win32") return false;
  const res = spawnSync("reg", ["query", key], { stdio: "ignore", windowsHide: true });
  return res.status === 0;
}

/** Kayıt dökümü: anahtar → var mı? */
export function registrySnapshot() {
  return UNINSTALL_KEYS.map((key) => ({ key, exists: registryExists(key) }));
}

/** Değişen kayıtlar (duman testi gerçek kayda dokunduysa dolu döner). */
export function registryChanges(before, after) {
  return before
    .filter((entry, index) => entry.exists !== after[index]?.exists)
    .map((entry) => entry.key);
}

export function timeoutMsFrom(env = process.env) {
  const override = Number(env.VOTEX_SMOKE_TIMEOUT_MS);
  return Number.isFinite(override) && override > 0 ? override : 20 * 60_000;
}

/* ── Koşum ───────────────────────────────────────────────── */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readLog(path) {
  if (!existsSync(path)) return "";
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

/**
 * Kurulumu başlatır ve biter/kilitlenir. Kilitlenme iki türlüdür: süreç
 * kapanmıyor (görünür hata kutusu) ya da Inno günlüğe ölümcül satır yazmış.
 * Her ikisi de burada yakalanır — 20 dakika beklemek gerekmez.
 */
function runInstaller({ exe, dir, log, timeoutMs }) {
  return new Promise((resolve) => {
    const started = Date.now();
    let exitCode = null;
    let exited = false;
    let spawnError = "";
    let settled = false;

    const finish = (extra) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      resolve({ ms: Date.now() - started, exitCode, ...extra });
    };

    let child;
    try {
      child = spawn(exe, installArgs({ dir, log }), { stdio: "ignore", windowsHide: true });
    } catch (error) {
      resolve({ ms: 0, exitCode: null, spawnError: String(error?.message || error) });
      return;
    }
    child.on("error", (error) => {
      spawnError = String(error?.message || error);
    });
    child.on("exit", (code) => {
      exitCode = code;
      exited = true;
    });

    const timer = setInterval(() => {
      const fatal = installLogProblems(readLog(log));
      if (fatal.length) finish({ fatal });
      else if (spawnError) finish({ spawnError });
      else if (exited) finish({ fatal: [] });
      else if (Date.now() - started > timeoutMs) {
        try {
          child.kill();
        } catch {
          /* süreç zaten bitmiş olabilir */
        }
        finish({ fatal: [], timedOut: true });
      }
    }, 250);
  });
}

/** Kurulum bittikten sonra dosya/günlük doğrulaması (yeniden başlatılan kurulum için bekler). */
async function verifyInstall({ dir, log, expected, graceMs = 90_000 }) {
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline) {
    const missing = expected.filter((rel) => !existsSync(join(dir, rel)));
    if (!missing.length && logSucceeded(readLog(log))) return { ok: true, missing };
    await sleep(400);
  }
  return {
    ok: false,
    missing: expected.filter((rel) => !existsSync(join(dir, rel))),
    succeeded: logSucceeded(readLog(log)),
  };
}

const line = (icon, text) => console.log(`${icon} ${text}`);

async function smokeOne(target, { timeoutMs, keep }) {
  if (!existsSync(target.exe)) {
    line("❌", `${target.label}: paket yok — ${target.exe}`);
    return { ok: false };
  }
  const dir = mkdtempSync(join(tmpdir(), `votex-smoke-${target.key}-`));
  const log = join(tmpdir(), `votex-smoke-${target.key}-${process.pid}.log`);
  const guardsBefore = guardSnapshot();
  const registryBefore = registrySnapshot();

  line("🔎", `${target.label}: ${target.exe}`);
  line("   ", `kurulum klasörü: ${dir} (sessiz · /CURRENTUSER · SMOKETEST=1)`);

  const install = await runInstaller({ exe: target.exe, dir, log, timeoutMs });
  const problems = [];
  if (install.spawnError) problems.push(`kurulum başlatılamadı: ${install.spawnError}`);
  if (install.timedOut) {
    problems.push(`kurulum ${Math.round(timeoutMs / 1000)} s içinde bitmedi (hata kutusu/kilitlenme)`);
  }
  if (install.fatal?.length) problems.push(`günlükte hata: ${install.fatal.join(" · ")}`);
  if (!install.spawnError && !install.timedOut && install.exitCode !== 0) {
    problems.push(`kurulum hata kodu döndürdü: ${install.exitCode ?? "?"}`);
  }

  let verified = { ok: false };
  if (!problems.length) {
    verified = await verifyInstall({ dir, log, expected: target.expected });
    if (!verified.ok) {
      if (verified.missing?.length) {
        problems.push(`kurulmayan dosyalar: ${verified.missing.join(", ")}`);
      }
      if (!verified.succeeded) problems.push("günlükte başarı satırı yok");
    }
  }

  let uninstall = { ok: false, reason: "kurulum doğrulanamadı" };
  if (!problems.length) {
    uninstall = await runUninstall({ dir, expected: target.expected });
    if (!uninstall.ok) problems.push(uninstall.reason);
  }

  const leaks = guardChanges(guardsBefore, guardSnapshot());
  for (const path of leaks) problems.push(`gerçek kuruluma dokunuldu: ${path}`);
  const registryLeaks = registryChanges(registryBefore, registrySnapshot());
  for (const key of registryLeaks) problems.push(`kaldırma kaydı değişti: ${key}`);

  const seconds = (install.ms / 1000).toFixed(1);
  if (!problems.length) {
    line("✅", `${target.label} kuruldu (${seconds} s) · ${target.expected.length} dosya doğrulandı · kaldırıldı`);
  } else {
    line("❌", `${target.label} duman testi BAŞARISIZ (${seconds} s)`);
    for (const problem of problems) line("   ", `· ${problem}`);
    line("   ", `kurulum klasörü incelenebilir: ${dir}`);
    line("   ", `kurulum günlüğü: ${log}`);
  }

  if (!problems.length && !keep) {
    rmSync(dir, { recursive: true, force: true });
    rmSync(log, { force: true });
  }
  return { ok: !problems.length, problems };
}

/** Kaldırıcıyı çalıştırır ve kurulan dosyaların gerçekten silinmesini bekler. */
async function runUninstall({ dir, expected }) {
  const uninstaller = join(dir, "unins000.exe");
  if (!existsSync(uninstaller)) {
    return { ok: false, reason: "kaldırıcı (unins000.exe) kurulmadı" };
  }
  const res = spawnSync(uninstaller, uninstallArgs(), { windowsHide: true, timeout: 300_000 });
  if (res.error) return { ok: false, reason: `kaldırıcı çalışmadı: ${res.error.message}` };
  if (typeof res.status === "number" && res.status !== 0) {
    return { ok: false, reason: `kaldırıcı hata kodu döndürdü: ${res.status}` };
  }
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const left = expected.filter((rel) => existsSync(join(dir, rel)));
    if (!left.length) return { ok: true };
    await sleep(400);
  }
  return {
    ok: false,
    reason: `kaldırma sonrası dosyalar duruyor: ${expected.filter((rel) => existsSync(join(dir, rel))).join(", ")}`,
  };
}

function printHelp() {
  console.log(
    "Kullanım: node scripts/installerSmoke.mjs [--version x.y.z] [--only votex|artemis] [--keep]\n" +
      "  Paket(ler)i geçici bir klasöre sessizce kurar, doğrular ve kaldırır (SMOKETEST kapıları).\n" +
      "  --keep   : başarılı koşumda da geçici kurulum klasörünü silme\n" +
      "  Zaman aşımı: VOTEX_SMOKE_TIMEOUT_MS (varsayılan 20 dk)"
  );
}

async function main() {
  const argv = process.argv.slice(2);
  let version = "";
  let only = "";
  let keep = false;
  let timeoutMs = timeoutMsFrom();

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--version") version = argv[++i] ?? "";
    else if (a === "--only") only = argv[++i] ?? "";
    else if (a === "--keep") keep = true;
    else if (a === "--timeout") timeoutMs = Number(argv[++i]) || timeoutMs;
    else if (a === "-h" || a === "--help") return printHelp();
    else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      printHelp();
      process.exit(1);
    }
  }

  if (process.platform !== "win32") {
    line("⏭️", "kurulum duman testi atlandı — bu adım yalnız Windows'ta koşar");
    return;
  }

  if (!version) {
    version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
  }
  const targets = smokeTargets({ root: ROOT, version, only });
  if (!targets.length) {
    console.error(`❌ Paket seçilemedi (--only ${only})`);
    process.exit(1);
  }

  const results = [];
  for (const target of targets) {
    results.push(await smokeOne(target, { timeoutMs, keep }));
  }

  const failed = results.filter((result) => !result.ok).length;
  if (failed) {
    console.error(`\n❌ Kurulum duman testi: ${failed}/${results.length} paket başarısız`);
    process.exit(1);
  }
  console.log(`\n✅ Kurulum duman testi: ${results.length} paket kuruldu ve kaldırıldı (${version})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
