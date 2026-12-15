#!/usr/bin/env node
/**
 * updateInstalledPostflight.mjs — GERÇEK kurulu VOTEX üzerinde uçtan uca
 * güncelleme + kurulu kaynak parmak izi kapısı.
 *
 * `updatePostflight.mjs` eski setup'ı geçici klasöre kurup izole hedefi sınar.
 * Bu betik izole hedef KULLANMAZ: hedef gerçek kurulum klasörüdür
 * (varsayılan `%ProgramFiles%\VOTEX`). Kopyalama yine `update_apply_probe` →
 * `updater::apply_update_at` = canlı uygulamanın kopyalama yoludur.
 *
 * Program Files yazılamadığı için betik YÖNETİCİ olarak koşmalıdır; aksi
 * hâlde yardımcı UAC ister ve onay gelmezse iş düşer (bu durum BAŞARISIZ'dır,
 * "geçti" denmez).
 *
 * Kapı: güncelleme sonrası `<kurulum>\build_meta.json → source`, kanal
 * `manifest.json → source` ile `compareSourceFingerprint`te karşılaştırılır —
 * ikinci bir karşılaştırma yazılmaz.
 *
 * Kullanım:
 *   node scripts/updateInstalledPostflight.mjs [--dir "C:\Program Files\VOTEX"]
 *        [--channel D:\votex_Artemis] [--current 0.4.844] [--keep-open]
 *
 * `--current`: updater'a verilen eski sürüm. Kurulu ikili zaten kanal
 * sürümündeyse (tekrar koşum) güncelleme "Zaten güncel" der ve hiçbir şey
 * yazmaz; bu bayrak aynı baytları yeniden yazdırır. Kurulu sürüm her zaman
 * DOSYADAN okunur ve raporda ayrı satırdır — bayrak onun yerine geçmez.
 * Çıktı: reports/guncelleme/<kurulan sürüm>-kurulu-postflight.md
 */

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  compareSourceFingerprint,
  ensureProbe,
  fileVersion,
  readBatchResult,
  readBuildMetaSource,
  sha256File,
  sourceLine,
} from "./updatePostflight.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function defaultInstallDir() {
  const base = process.env.ProgramFiles || "C:\\Program Files";
  return path.join(base, "VOTEX");
}

/** Yeniden açılış kimliği: yardımcı PID'i ile canlı PID aynı olmalı. */
export function relaunchCheck({ helperPid, livePid }) {
  const problems = [];
  const helper = Number(helperPid) || 0;
  const live = Number(livePid) || 0;
  if (!helper) problems.push("yardımcı JSON'da launchedPid 0 — yeniden açılış kimliği bildirilmedi");
  else if (!live) problems.push(`yardımcı PID ${helper} için canlı süreç bulunamadı`);
  else if (helper !== live) problems.push(`yardımcı PID ${helper} ≠ canlı PID ${live}`);
  return { ok: problems.length === 0, helperPid: helper, livePid: live, problems };
}

export function installedReportPath(version) {
  const name = version ? `${version}-kurulu-postflight.md` : "kurulu-postflight.md";
  return path.join(ROOT, "reports", "guncelleme", name);
}

/** Aynı klasör mü? (Windows: harf/bölü ayırıcı farkı aynı yeri gösterir) */
export function samePath(a, b) {
  const norm = (p) =>
    path
      .resolve(String(p || ""))
      .replace(/\//g, "\\")
      .replace(/\\+$/, "")
      .toLowerCase();
  return norm(a) === norm(b);
}

/** CIM/WMI zamanını okunur biçime çevirir (`/Date(ms)/` ya da `YYYYMMDDhhmmss`). */
export function formatWhen(raw) {
  const text = String(raw || "");
  const epoch = text.match(/^\/Date\((\d+)\)\/$/);
  if (epoch) return new Date(Number(epoch[1])).toISOString();
  const m = text.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
  return text || "?";
}

function powershell(command) {
  const out = spawnSync("powershell", ["-NoProfile", "-Command", command], {
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
  });
  return String(out.stdout || "").trim();
}

/** Güncelleme sonrası açılan Votex sürecini bulur (yol + başlangıç zamanı). */
export function findVotexProcess(exe, launchedAfterMs) {
  const escaped = String(exe).replace(/'/g, "''");
  const raw = powershell(
    `Get-CimInstance Win32_Process -Filter "Name='Votex.exe'" | ` +
      `Select-Object ProcessId,ExecutablePath,CreationDate | ConvertTo-Json -Compress`,
  );
  if (!raw) return [];
  let rows;
  try {
    rows = JSON.parse(raw);
  } catch {
    return [];
  }
  for (const row of Array.isArray(rows) ? rows : [rows]) {
    if (!samePath(row.ExecutablePath, exe)) continue;
    if (Number(row.ProcessId) <= 0) continue;
    const when = formatWhen(row.CreationDate);
    if (when !== "?" && !when.startsWith("/")) {
      const local = Date.parse(when.replace(" ", "T"));
      if (Number.isFinite(local) && local + 5_000 < launchedAfterMs) continue;
    }
    return [row];
  }
  return [];
}

/**
 * @param {{dir?:string, channel?:string, keepOpen?:boolean}} [options]
 */
export function runInstalledPostflight({ dir, channel = ROOT, keepOpen = false, current = "" } = {}) {
  const installDir = path.resolve(dir || defaultInstallDir());
  const exe = path.join(installDir, "Votex.exe");
  const buildMetaPath = path.join(installDir, "build_meta.json");
  const staging = path.join(installDir, "_update_staging");
  const resultPath = path.join(staging, "apply_update.result.json");
  const manifestPath = path.join(channel, "manifest.json");
  const channelExe = path.join(channel, "Votex.exe");
  const lines = [];
  const problems = [];
  const startedAt = Date.now();

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const channelHash = existsSync(channelExe) ? sha256File(channelExe) : "";
  const installedVersion = fileVersion(exe);
  const currentArg = String(current || installedVersion || "0.0.0");
  const versionBefore = currentArg;
  const hashBefore = existsSync(exe) ? sha256File(exe) : "";
  const metaBefore = readBuildMetaSource(buildMetaPath);
  const sizeBefore = existsSync(exe) ? statSync(exe).size : 0;

  lines.push(`# Kurulu VOTEX güncellemesi — gerçek kurulum postflight'ı`);
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()}`);
  lines.push(`Kurulum: \`${installDir}\` · kanal: \`${channel}\``);
  const isAdmin = powershell("([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)").trim() === "True";
  lines.push(`Yönetici: **${isAdmin ? "evet" : "hayır"}**`);
  lines.push("");
  lines.push("## Önce");
  lines.push("");
  lines.push(`- Kurulu sürüm (dosyadan): **${installedVersion || "(okunamadı)"}** · ${sizeBefore} bayt`);
  if (currentArg !== installedVersion) {
    lines.push(`- Updater \`--current\`: **${currentArg}** (kurulu ikili zaten kanal sürümünde; yeniden koşum aynı baytları yazar)`);
  }
  lines.push(`- Kurulu SHA-256: \`${hashBefore || "(yok)"}\``);
  lines.push(`- Kurulu kaynak (önce): ${sourceLine(metaBefore.source)}${metaBefore.error ? ` — ${metaBefore.error}` : ""}`);
  lines.push(`- Kanal sürümü: **${manifest.version}** · SHA-256: \`${channelHash || "(yok)"}\``);
  lines.push(`- Kanal kaynağı: ${sourceLine(manifest.source)}`);

  if (!existsSync(exe)) problems.push(`kurulu Votex.exe yok: ${exe}`);
  if (!existsSync(channelExe)) problems.push(`kanal Votex.exe yok: ${channelExe}`);
  if (!existsSync(manifestPath)) problems.push(`kanal manifesti yok: ${manifestPath}`);

  let probeOutput = "";
  let elapsedMs = 0;
  let versionAfter = versionBefore;
  let hashAfter = "";
  let result = null;
  let sourceCheck = null;
  let launched = null;

  if (!problems.length) {
    const probe = ensureProbe("update_apply_probe", "update_apply_probe");
    const startedMarker = path.join(staging, "apply_update.started.txt");
    // Eski sonucu sil: bayat bir sonuç yeni koşumun kanıtı sayılmaz.
    const clear = `Remove-Item -LiteralPath '${resultPath.replace(/'/g, "''")}','${startedMarker.replace(/'/g, "''")}' -Force -ErrorAction SilentlyContinue`;
    powershell(clear);

    lines.push("");
    lines.push("## Güncelleme (gerçek kurulum hedefi)");
    lines.push("");
    const args = [
      "--dir", channel,
      "--target", installDir,
      "--current", versionBefore || "0.0.0",
      "--launch",
      "--json",
    ];
    lines.push(`- Komut: \`update_apply_probe ${args.join(" ")}\``);
    const apply = spawnSync(probe, args, {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 300_000,
      windowsHide: true,
    });
    probeOutput = String(apply.stdout || "").trim();
    const probeErr = String(apply.stderr || "").trim();
    elapsedMs = Date.now() - startedAt;
    lines.push(`- Süre (probe çıkışına kadar): **${(elapsedMs / 1000).toFixed(1)} s** · çıkış: **${apply.status}**`);
    lines.push(`- Çıktı: \`${probeOutput || "(yok)"}\`${probeErr ? ` · hata: \`${probeErr}\`` : ""}`);
    if (apply.status !== 0) problems.push("update_apply_probe başarısız");

    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      if (existsSync(exe)) {
        hashAfter = sha256File(exe);
        versionAfter = fileVersion(exe);
      }
      result = readBatchResult(resultPath, manifest.version);
      if (result?.result?.ok === false) break;
      if (hashAfter && hashAfter === channelHash && result) break;
      sleep(500);
    }
    elapsedMs = Date.now() - startedAt;

    lines.push("");
    lines.push("### Yardımcı sonucu");
    lines.push("");
    lines.push(`- Dosya: \`${resultPath}\``);
    if (!result) {
      lines.push("- Sonuç: **YOK/BOZUK** — başarı sayılmadı");
      problems.push("yardımcı sonuç dosyası yok/bozuk");
    } else {
      lines.push(`- Sonuç: \`${result.raw.trim()}\``);
      if (result.result.ok !== true) problems.push(`yardımcı sonucu ok:true değil (${result.result.error || "?"})`);
      if (Number(result.result.votexBytes) !== statSync(exe).size) {
        problems.push("sonuç votexBytes gerçek kurulu dosya boyutuyla eşleşmiyor");
      }
    }

    lines.push("");
    lines.push("## Sonra");
    lines.push("");
    lines.push(`- Kurulu sürüm: **${versionAfter || "(okunamadı)"}** · ${existsSync(exe) ? statSync(exe).size : 0} bayt`);
    lines.push(`- Kurulu SHA-256: \`${hashAfter || "(yok)"}\``);
    if (versionAfter !== manifest.version) problems.push(`kurulu sürüm ${versionAfter || "?"} ≠ kanal ${manifest.version}`);
    if (hashAfter !== channelHash) problems.push("kurulu SHA-256 kanal ikilisiyle eşleşmiyor");

    // Yeniden açılış kabuk (explorer) üzerinden gelir; süreç hemen görünmeyebilir.
    const launchDeadline = Date.now() + 30_000;
    while (Date.now() < launchDeadline) {
      launched = findVotexProcess(exe, startedAt);
      if (launched.length) break;
      sleep(500);
    }
    elapsedMs = Date.now() - startedAt;
    lines.push("");
    lines.push("## Yeniden açılış");
    lines.push("");
    if (launched.length) {
      const row = launched[0];
      // Başlık pencere kurulunca dolur: boşsa kısa süre yeniden okunur.
      let title = "";
      for (let i = 0; i < 20 && !title; i += 1) {
        title = powershell(`(Get-Process -Id ${Number(row.ProcessId)} -ErrorAction SilentlyContinue).MainWindowTitle`);
        if (!title) sleep(500);
      }
      lines.push(`- Süreç: **PID ${row.ProcessId}** · \`${row.ExecutablePath}\` · başlangıç \`${formatWhen(row.CreationDate)}\``);
      lines.push(`- Pencere başlığı: \`${title || "(boş)"}\``);
      const relaunch = relaunchCheck({
        helperPid: result?.result?.launchedPid,
        livePid: row.ProcessId,
      });
      lines.push(
        `- Yardımcı \`launchedPid\`: **${relaunch.helperPid}** · canlı PID: **${relaunch.livePid}** · aynı süreç: **${relaunch.ok ? "EVET" : "HAYIR"}**`,
      );
      lines.push("- PID ve başlık aynı canlı ölçümden: yardımcının bildirdiği PID, `Win32_Process` sorgusuyla yoldan doğrulandı; başlık o PID'den okundu.");
      for (const problem of relaunch.problems) problems.push(problem);
    } else {
      lines.push("- **Yeni Votex süreci bulunamadı**");
      problems.push("güncelleme sonrası Votex süreci başlamadı");
    }

    // Kapı: yeni build_meta kanal manifestinin kaynağını taşımalı.
    const metaAfter = readBuildMetaSource(buildMetaPath);
    sourceCheck = compareSourceFingerprint(metaAfter.source, manifest.source);
    lines.push("");
    lines.push("## Kurulu kaynak parmak izi (kapı)");
    lines.push("");
    lines.push(`- Dosya: \`${buildMetaPath}\`${metaAfter.error ? ` — **${metaAfter.error}**` : ""}`);
    lines.push(`- Kurulu kaynak: ${sourceLine(metaAfter.source)}`);
    lines.push(`- Kanal manifest kaynağı: ${sourceLine(manifest.source)}`);
    lines.push(`- Karşılaştırma: **${sourceCheck.ok ? "AYNI" : "FARKLI / ÖLÇÜLEMEDİ"}**`);
    lines.push("");
    lines.push("| Alan | Kurulu (build_meta.json) | Kanal (manifest.json) | Aynı |");
    lines.push("| --- | --- | --- | --- |");
    for (const field of sourceCheck.fields) {
      lines.push(
        `| ${field.key} | \`${JSON.stringify(field.installed)}\` | \`${JSON.stringify(field.manifest)}\` | ${field.same ? "evet" : "**hayır**"} |`,
      );
    }
    if (!sourceCheck.ok) {
      for (const problem of sourceCheck.problems) problems.push(`kurulu kaynak: ${problem}`);
    }
  }

  if (launched.length && !keepOpen) {
    spawnSync("taskkill", ["/PID", String(Number(launched[0].ProcessId)), "/F"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 20_000,
    });
    lines.push("");
    lines.push(`- Ölçümden sonra bu süreç kapatıldı (\`taskkill /PID ${Number(launched[0].ProcessId)} /F\`).`);
  }

  lines.push("");
  lines.push("## Hüküm");
  lines.push("");
  lines.push(`- Durum: **${problems.length ? "BAŞARISIZ" : "GEÇTİ"}**`);
  lines.push(`- Sürüm: **${versionBefore || "?"} → ${versionAfter || "?"}**`);
  lines.push(`- Güncelleme süresi (yeniden açılış bulunana kadar): **${(elapsedMs / 1000).toFixed(1)} s**`);
  lines.push(`- Kurulu kaynak parmak izi: **${sourceCheck ? (sourceCheck.ok ? "KANAL İLE AYNI" : "FARKLI / ÖLÇÜLEMEDİ") : "ölçülmedi"}**`);
  lines.push(`- Probe çıktısı: \`${probeOutput || "—"}\``);
  lines.push("- **Yapılmayanlar:** uygulama içi düğmeye tıklanmadı (kopyalama yolu aynıdır: `apply_update_probe` = `updater::apply_update_at`); pencere içeriği denetlenmedi, yalnız süreç + pencere başlığı okundu.");
  if (problems.length) {
    lines.push("");
    lines.push("### Sorunlar");
    for (const problem of problems) lines.push(`- ${problem}`);
  }

  const reportPath = installedReportPath(versionAfter || manifest.version);
  mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  return { ok: problems.length === 0, problems, reportPath, versionBefore, versionAfter, sourceCheck };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  let dir = "";
  let channel = ROOT;
  let current = "";
  let keepOpen = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--dir") dir = argv[++i] ?? dir;
    else if (argv[i] === "--channel") channel = argv[++i] ?? channel;
    else if (argv[i] === "--current") current = argv[++i] ?? current;
    else if (argv[i] === "--keep-open") keepOpen = true;
    else if (argv[i] === "-h" || argv[i] === "--help") {
      console.log('Kullanım: node scripts/updateInstalledPostflight.mjs [--dir "C:\\Program Files\\VOTEX"] [--channel <kanal>] [--current <sürüm>] [--keep-open]');
      process.exit(0);
    }
  }
  const result = runInstalledPostflight({ dir, channel, current, keepOpen });
  if (!result.ok) process.exit(1);
}
