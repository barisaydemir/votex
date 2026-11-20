#!/usr/bin/env node
/**
 * updatePostflight.mjs — 0.4.562 → 0.4.563 güncellemesini GERÇEK updater
 * kopyalama yolundan geçirir.
 *
 * Neden izole hedef: canlı `apply_suite_update` uygulamayı kapatıp kendi exe'sini
 * değiştirir. Postflight bunu kullanıcı kurulumunda yapmaz; 0.4.562 setup'ını
 * SMOKETEST kapılarıyla geçici klasöre kurar, `Votex.exe`yı ayrı bir hedefe
 * kopyalar ve `update_apply_probe` ile `updater::apply_update_at`ı çağırır.
 * Kopyalama adımları, batch ve hedef dosya üretimi canlı yolla aynıdır.
 *
 * Doğrulananlar:
 *   - kanal manifesti ve 0.4.563 binary hash'i,
 *   - eski binary → yeni binary hash değişimi,
 *   - hedef binary dosya sürümü 0.4.563,
 *   - uygulamanın güncelleme ekranı `update_probe` ile "Güncel (0.4.563)",
 *   - kayıt klasörü ve ayarların uygulama kopyalanırken değişmemesi.
 *
 * UYGULAMA PENCERESİ AÇILMAZ; GUI onayı ve ikinci açılış bu betiğin kapsamı
 * dışındadır ve raporda ayrıca "yapılmadı" olarak yazılır.
 *
 * Kullanım:
 *   node scripts/updatePostflight.mjs
 *   node scripts/updatePostflight.mjs --keep
 *   node scripts/updatePostflight.mjs --from 0.4.562 --to 0.4.563
 * Çıktı: reports/guncelleme/0.4.563-postflight.md
 */

import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { LOG_FATAL_MARKERS, LOG_SUCCESS_MARKER } from "./installerSmoke.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "guncelleme", "0.4.563-postflight.md");
const APPDATA = process.env.APPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Roaming");
const RECORDINGS = path.join(APPDATA, "Votex", "recordings");
const SETTINGS = path.join(APPDATA, "Votex", "settings.json");

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const fmt = (value) => value === null || value === undefined ? "—" : String(value);

export function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export function fileVersion(file) {
  if (!existsSync(file)) return "";
  const escaped = file.replace(/'/g, "''");
  const out = spawnSync(
    "powershell",
    ["-NoProfile", "-Command", `(Get-Item -LiteralPath '${escaped}').VersionInfo.FileVersion`],
    { encoding: "utf8", timeout: 30_000, windowsHide: true },
  );
  return String(out.stdout || "").trim().split(/\r?\n/).pop().trim();
}

function dataSnapshot() {
  const recordings = existsSync(RECORDINGS)
    ? readdirSync(RECORDINGS).filter((name) => name.endsWith(".bin"))
    : [];
  const bytes = recordings.reduce((sum, name) => {
    try {
      return sum + statSync(path.join(RECORDINGS, name)).size;
    } catch {
      return sum;
    }
  }, 0);
  return {
    recordings: recordings.length,
    bytes,
    settings: existsSync(SETTINGS) ? sha256File(SETTINGS) : "",
  };
}

function sameSnapshot(a, b) {
  return a.recordings === b.recordings && a.bytes === b.bytes && a.settings === b.settings;
}

/**
 * Batch'in kalıcı sonuç dosyasını oku; yoksa/bozuksa null (başarı sayılmaz).
 * `expectedVersion` verilirse eski bir batch'ten kalan sonucu da reddeder.
 */
export function readBatchResult(file, expectedVersion = "") {
  try {
    if (!existsSync(file)) return null;
    const raw = readFileSync(file, "utf8");
    const result = JSON.parse(raw);
    if (!result || typeof result !== "object" || typeof result.ok !== "boolean") return null;
    if (expectedVersion && result.version !== expectedVersion) return null;
    return { raw, result };
  } catch {
    return null;
  }
}

export function installerArgs({ dir, log }) {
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
    "/SMOKETEST=1",
  ];
}

function readLog(file) {
  try {
    return existsSync(file) ? readFileSync(file, "utf8") : "";
  } catch {
    return "";
  }
}

function runOldInstaller({ setup, workDir, version }) {
  const dir = path.join(workDir, `old-${version}`);
  const log = path.join(workDir, `old-${version}.log`);
  const exe = path.join(dir, "VOTEX", "Votex.exe");
  const started = Date.now();
  const timeoutMs = 300_000;
  const problems = [];
  let spawnError = "";
  let timedOut = false;
  let child = null;
  console.log(`[postflight] eski kurulum başlıyor: ${dir}`);
  try {
    child = spawn(setup, installerArgs({ dir, log }), { stdio: "ignore", windowsHide: true });
    child.on("error", (error) => {
      spawnError = String(error?.message || error);
      console.error(`[postflight] spawn error: ${spawnError}`);
    });
    child.on("exit", (code, signal) => {
      console.log(`[postflight] setup çıkış: code=${code} signal=${signal}`);
    });
  } catch (error) {
    spawnError = String(error?.message || error);
    console.error(`[postflight] spawn throw: ${spawnError}`);
  }

  // Inno bazen kabuğu erken kapatıp işi alt süreçte bitirir; çıkış koduna değil,
  // günlüğün başarı satırına ve dosyanın varlığına bak. Böylece kurulum
  // gerçekten bitmeden uninstaller çağrılmaz.
  while (Date.now() - started < timeoutMs) {
    const text = readLog(log);
    const fatal = LOG_FATAL_MARKERS.filter((marker) => text.includes(marker));
    if (fatal.length) {
      for (const marker of fatal) problems.push(`kurulum günlüğünde hata: ${marker}`);
      console.error(`[postflight] kurulum günlük hatası: ${fatal.join(", ")}`);
      break;
    }
    if (text.includes(LOG_SUCCESS_MARKER) && existsSync(exe)) {
      console.log(`[postflight] kurulum başarılı: ${(Date.now() - started) / 1000}s`);
      break;
    }
    // `spawn` bazı Windows/antivirüs ortamlarında erken `error` olayı üretse de
    // Inno işi alt süreçte bitirebilir; günlük başarı satırı gelene kadar bekle.
    sleep(250);
  }
  const text = readLog(log);
  console.log(`[postflight] kurulum döngüsü bitti: ${(Date.now() - started) / 1000}s · exe=${existsSync(exe)} · success=${text.includes(LOG_SUCCESS_MARKER)}`);
  if (spawnError) console.error(`postflight: kurulum spawn uyarısı: ${spawnError}`);
  if (!text.includes(LOG_SUCCESS_MARKER)) {
    timedOut = Date.now() - started >= timeoutMs;
    problems.push(timedOut ? "kurulum 300 s içinde bitmedi" : "kurulum günlüğünde başarı satırı yok");
  }
  if (!existsSync(exe)) problems.push(`eski binary kurulmadı: ${exe}`);
  if (spawnError && !text.includes(LOG_SUCCESS_MARKER)) {
    problems.push(`kurulum başlatılamadı: ${spawnError}`);
  }
  if (child && !child.killed) {
    try {
      child.kill();
    } catch {
      /* bitmiş olabilir */
    }
  }
  return {
    ok: problems.length === 0,
    problems,
    dir,
    exe,
    log,
    ms: Date.now() - started,
    timedOut,
  };
}

function uninstallOldInstall(dir) {
  const uninstaller = path.join(dir, "unins000.exe");
  if (!existsSync(uninstaller)) return;
  spawnSync(uninstaller, ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"], {
    stdio: "ignore",
    windowsHide: true,
    timeout: 180_000,
  });
}

function ensureProbe(exeName, binName) {
  const names = process.platform === "win32" ? [`${exeName}.exe`] : [exeName];
  for (const profile of ["release", "debug"]) {
    for (const name of names) {
      const existing = path.join(ROOT, "target", profile, name);
      if (existsSync(existing)) return existing;
    }
  }
  const exe = path.join(ROOT, "target", "debug", names[0]);
  const build = spawnSync(
    "cargo",
    ["build", "--manifest-path", "src-tauri/Cargo.toml", "--bin", binName],
    { cwd: ROOT, encoding: "utf8", timeout: 300_000, windowsHide: true },
  );
  if (build.status !== 0) {
    throw new Error(`cargo build --bin ${binName} başarısız:\n${build.stderr || build.stdout || ""}`);
  }
  return exe;
}

function runUpdateProbe({ probe, channel, current, expectVersion, expect }) {
  const args = [
    "--dir", channel,
    "--current", current,
    "--expect-version", expectVersion,
    "--expect", expect,
  ];
  const out = spawnSync(probe, args, { cwd: ROOT, encoding: "utf8", timeout: 120_000, windowsHide: true });
  const text = `${out.stdout || ""}\n${out.stderr || ""}`.trim();
  return { ok: out.status === 0, status: out.status, text };
}

/**
 * @param {{from?:string, to?:string, channel?:string, keep?:boolean}} [options]
 */
export function runUpdatePostflight({
  from = "0.4.562",
  to = "0.4.563",
  channel = ROOT,
  keep = false,
} = {}) {
  const setup = path.join(ROOT, "KURULUM_PAKETLERI", `Votex_${from}_Kurulum.exe`);
  const manifestPath = path.join(channel, "manifest.json");
  const channelExe = path.join(channel, "Votex.exe");
  const channelManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  // Kısa kök: Inno'daki derin Python site-packages yolu 260 karakteri aşarsa
  // kurulum MoveFile code 3 ile geri alınır (ölçüldü). Uzun açıklayıcı ad,
  // gerçek kurulum hatası gibi görünen bu yapay sınırı tetikliyordu.
  const workDir = mkdtempSync(path.join(tmpdir(), "vxpf-"));
  const target = path.join(workDir, "target");
  const targetExe = path.join(target, "Votex.exe");
  const lines = [];
  const problems = [];

  lines.push(`# VOTEX ${from} → ${to} güncelleme postflight'ı`);
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()}`);
  lines.push(`Kanal: \`${channel}\` · çalışma klasörü: \`${workDir}\``);
  lines.push("");
  lines.push("## Kanal ve kaynak");
  lines.push("");
  lines.push(`- Kanal sürümü: **${channelManifest.version}**`);
  lines.push(`- Kanal binary: \`${channelExe}\``);
  lines.push(`- Kanal SHA-256: \`${sha256File(channelExe)}\``);
  lines.push(`- Eski setup: \`${setup}\``);
  if (channelManifest.version !== to) problems.push(`kanal sürümü ${channelManifest.version} ≠ ${to}`);
  if (!existsSync(setup)) problems.push(`eski setup yok: ${setup}`);
  if (!existsSync(channelExe)) problems.push(`kanal binary yok: ${channelExe}`);

  let old = null;
  let probe = null;
  let screen = null;
  let before = null;
  let after = null;
  let targetHashBefore = "";
  let targetHashAfter = "";
  let targetVersion = "";
  let batchResult = null;
  const batchResultPath = path.join(target, "_update_staging", "apply_update.result.json");
  try {
    before = dataSnapshot();
    lines.push("");
    lines.push("## Veri koruma anlık görüntüsü (öncesi)");
    lines.push("");
    lines.push(`- Kayıt: **${before.recordings}** \`.bin\` · **${before.bytes}** bayt`);
    lines.push(`- Ayarlar SHA-256: \`${before.settings || "(yok)"}\``);

    if (!problems.length) {
      lines.push("");
      lines.push("## Eski kurulum (izole)");
      lines.push("");
      old = runOldInstaller({ setup, workDir, version: from });
      lines.push(`- Süre: **${(old.ms / 1000).toFixed(1)} s** · \`${old.exe}\``);
      if (!old.ok) {
        for (const problem of old.problems) problems.push(problem);
      } else {
        const oldVersion = fileVersion(old.exe);
        lines.push(`- Eski binary dosya sürümü: **${oldVersion || "(okunamadı)"}**`);
        if (oldVersion !== from) problems.push(`eski binary sürümü ${oldVersion || "?"} ≠ ${from}`);
        const oldHash = sha256File(old.exe);
        targetHashBefore = oldHash;
        lines.push(`- Eski binary SHA-256: \`${oldHash}\``);
        if (oldHash === sha256File(channelExe)) problems.push("eski ve yeni binary aynı hash — güncelleme ölçülemez");
        mkdirSync(target, { recursive: true });
        copyFileSync(old.exe, targetExe);
      }
    }

    if (!problems.length) {
      lines.push("");
      lines.push("## Gerçek updater kopyalama yolu");
      lines.push("");
      probe = ensureProbe("update_apply_probe", "update_apply_probe");
      const apply = spawnSync(
        probe,
        [
          "--dir", channel,
          "--target", target,
          "--current", from,
          "--expect-version", to,
          "--json",
        ],
        { cwd: ROOT, encoding: "utf8", timeout: 120_000, windowsHide: true },
      );
      lines.push(`- Komut: \`update_apply_probe --current ${from} --expect-version ${to}\``);
      lines.push(`- Çıkış: **${apply.status}** · ${String(apply.stdout || apply.stderr || "").trim()}`);
      if (apply.status !== 0) problems.push("update_apply_probe başarısız");

      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline && !problems.length) {
        if (existsSync(targetExe)) targetHashAfter = sha256File(targetExe);
        // Hash tek başına yetmez: batch kopyalama hatasını da kalıcı sonuçtan
        // oku. Sonuç gelmeden başarı sayılmaz.
        batchResult = readBatchResult(batchResultPath, to);
        // Hata sonucu kesindir: 30 s beklemek yerine hemen rapora düş.
        if (batchResult?.result?.ok === false) break;
        if (targetHashAfter === sha256File(channelExe) && batchResult) break;
        sleep(250);
      }
      targetVersion = fileVersion(targetExe);
      lines.push(`- Hedef binary: \`${targetExe}\``);
      lines.push(`- Hedef SHA-256: \`${targetHashAfter || "(yok)"}\``);
      lines.push(`- Hedef dosya sürümü: **${targetVersion || "(okunamadı)"}**`);
      lines.push(`- Stage yardımcı: \`${path.join(target, "_update_staging", "apply_update.ps1")}\``);
      if (targetHashAfter !== sha256File(channelExe)) problems.push("hedef binary kanal hash'iyle eşleşmiyor");
      if (targetVersion !== to) problems.push(`hedef dosya sürümü ${targetVersion || "?"} ≠ ${to}`);
      lines.push("");
      lines.push("### Batch sonucu (kalıcı dosya)");
      lines.push("");
      lines.push(`- Dosya: \`${batchResultPath}\``);
      if (!batchResult) {
        lines.push("- Sonuç: **YOK/BOZUK** — başarı sayılmadı");
        problems.push("batch sonuç dosyası yok/bozuk");
      } else {
        lines.push(`- Sonuç: \`${batchResult.raw.trim()}\``);
        if (batchResult.result.ok !== true) problems.push("batch sonucu ok:true değil");
        if (Number(batchResult.result.votexBytes) !== statSync(targetExe).size) {
          problems.push("batch sonucu votexBytes hedef boyutuyla eşleşmiyor");
        }
      }
    }

    if (!problems.length) {
      lines.push("");
      lines.push("## Güncelleme ekranı");
      lines.push("");
      const updateProbe = ensureProbe("update_probe", "update_probe");
      screen = runUpdateProbe({
        probe: updateProbe,
        channel,
        current: to,
        expectVersion: to,
        expect: "current",
      });
      lines.push("```text");
      lines.push(screen.text || "(çıktı yok)");
      lines.push("```");
      if (!screen.ok) problems.push("update_probe kanalı 'Güncel' okumadı");
    }

    if (before) {
      after = dataSnapshot();
      lines.push("");
      lines.push("## Veri koruma anlık görüntüsü (sonrası)");
      lines.push("");
      lines.push(`- Kayıt: **${after.recordings}** \`.bin\` · **${after.bytes}** bayt`);
      lines.push(`- Ayarlar SHA-256: \`${after.settings || "(yok)"}\``);
      lines.push(`- Değişti mi: **${sameSnapshot(before, after) ? "HAYIR" : "EVET"}**`);
      if (!sameSnapshot(before, after)) problems.push("kayıt/ayar anlık görüntüsü değişti");
    }
  } catch (error) {
    problems.push(error?.message || String(error));
  } finally {
    if (old?.dir) uninstallOldInstall(old.dir);
    if (!keep) {
      try {
        rmSync(workDir, { recursive: true, force: true });
      } catch {
        /* geçici klasör; kilitliyse kalabilir */
      }
    }
  }

  lines.push("");
  lines.push("## Hüküm");
  lines.push("");
  lines.push(`- Durum: **${problems.length ? "BAŞARISIZ" : "GEÇTİ"}**`);
  lines.push(`- Eski → yeni hash: \`${targetHashBefore || "—"}\` → \`${targetHashAfter || "—"}\``);
  lines.push(`- Kanal hash: \`${existsSync(channelExe) ? sha256File(channelExe) : "—"}\``);
  lines.push(`- Dosya sürümü: **${targetVersion || "—"}**`);
  lines.push("- **Yapılmayanlar:** GUI onayı, uygulama penceresinin ikinci açılışı ve kullanıcı ayarlarının uygulama içi ekrandan kontrolü. Bu postflight gerçek updater kopyalama yolunu izole hedefte çalıştırır; canlı kurulumu değiştirmez.");
  if (problems.length) {
    lines.push("");
    lines.push("### Sorunlar");
    for (const problem of problems) lines.push(`- ${problem}`);
  }
  lines.push("");
  lines.push(`Çalışma klasörü: ${keep ? `\`${workDir}\`` : "(temizlendi)"}`);

  mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, `${lines.join("\n")}\n`);
  for (const line of lines) console.log(line);
  return {
    ok: problems.length === 0,
    problems,
    reportPath: REPORT_PATH,
    workDir: keep ? workDir : "",
    old: old ? { exe: old.exe, ms: old.ms } : null,
    targetHashBefore,
    targetHashAfter,
    targetVersion,
    screen,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  let from = "0.4.562";
  let to = "0.4.563";
  let keep = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--from") from = argv[++i] ?? from;
    else if (argv[i] === "--to") to = argv[++i] ?? to;
    else if (argv[i] === "--keep") keep = true;
    else if (argv[i] === "-h" || argv[i] === "--help") {
      console.log("Kullanım: node scripts/updatePostflight.mjs [--from 0.4.562] [--to 0.4.563] [--keep]");
      process.exit(0);
    }
  }
  const result = runUpdatePostflight({ from, to, keep });
  if (!result.ok) process.exit(1);
}
