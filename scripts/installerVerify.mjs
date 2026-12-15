#!/usr/bin/env node
/**
 * installerVerify.mjs — ŞÜPHELİ (ölçülmemiş) kurulum paketlerini ATILABİLİR bir
 * Windows Sandbox içinde GERÇEKTEN kurar ve hükmü "şüpheli"den "ölçüldü"ye
 * çevirir.
 *
 * Neden sandbox: arşivdeki eski paketler (0.4.151–0.4.333) `SMOKETEST`
 * kapılarını TAŞIMAZ — çalıştırıldıklarında gerçek kurulumu kaldırır,
 * runtime'ları (Node/Rust/WebView2/VC++) yeniden kurar ve Add/Remove kaydını
 * ezer. Bu yüzden ev sahibinde KOŞMAZLAR. Sandbox her koşumda sıfırdan açılır,
 * içindeki her yan etki (dosya, kayıt, süreç) makineyle birlikte atılır.
 *
 * MİMARİ — misafir ÖLÇER, Node HÜKMEDER:
 *   • Misafir (PowerShell, SYSTEM görevinde) yalnız OLGU toplar: çıkış kodu,
 *     kurulan dosyalar, kurulum günlüğü → `out/facts.json` + `out/install.log`.
 *   • Karar ev sahibinde TEK yerde: `installerVerdicts.decideVerdict`.
 *     Misafir "ok/kuruldu" YAZMAZ; yazarsa iki karar noktası doğardı.
 *   • `facts.json` hiç gelmezse (sandbox açılmadı, kurulum kilitlendi) sonuç
 *     "ölçülemedi" kalır — "kurulamadı" DENMEZ.
 *   • Ev sahibinde çalıştırılan tek program `WindowsSandbox.exe`; kurulum
 *     `.exe`si yalnız misafirin içinde başlatılır.
 *
 * Kullanım:
 *   node scripts/installerVerify.mjs                       ← KURU: plan + artefaktlar
 *   node scripts/installerVerify.mjs --run                 ← sandbox'ta gerçekten kur
 *   node scripts/installerVerify.mjs --run --limit 5
 *   node scripts/installerVerify.mjs --run --version 0.4.300
 *   node scripts/installerVerify.mjs --status              ← sandbox var mı?
 *   node scripts/installerVerify.mjs --enable-step         ← tek seferlik etkinleştirme komutu
 *
 * Çıkış kodu: 0 = koşum tamam (hüküm ne olursa olsun) · 2 = ÖLÇÜLEMEDİ
 * (sandbox yok/Windows değil) · 1 = argüman/ölçüm hatası.
 */

import { spawn as nodeSpawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { PRODUCTS, compareVersions, scanArchive } from "./installerScan.mjs";
import { QUARANTINE_DIR, SUSPECT_STATE, rowsToWithdraw } from "./installerCleanup.mjs";
import { expectedFiles } from "./installerSmoke.mjs";
import {
  VERDICT_DIR,
  VERDICT_SOURCE,
  decideVerdict,
  loadVerdicts,
  saveVerdicts,
  verdictKey,
  verdictSummary,
  withVerdict,
} from "./installerVerdicts.mjs";

const ROOT = join(import.meta.dirname, "..");
const ARCHIVE = join(ROOT, "KURULUM_PAKETLERI");

/** Windows Sandbox çalıştırıcısı (tek çalıştırılan ev sahibi programı). */
export const SANDBOX_EXE = "C:\\Windows\\System32\\WindowsSandbox.exe";
/** Misafirdeki paylaşım/çıktı yuvaları (.wsb eşlemesiyle aynı olmalı). */
export const GUEST_SHARE = "C:\\votex-verify\\share";
export const GUEST_OUT = "C:\\votex-verify\\out";
/** Misafirde kurulumun yapıldığı yer (paket varsayılanına değil buraya). */
export const GUEST_APP = "C:\\votex-verify\\app";
/** Tek seferlik etkinleştirme (yönetici + yeniden başlatma gerekir). */
export const ENABLE_COMMAND =
  'powershell -NoProfile -Command "Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All"';

/* ── Saf yardımcılar (birim testlenir) ───────────────────── */

/**
 * Sandbox kullanılabilir mi? Kullanılamıyorsa ÖLÇÜM YAPILMAZ (ev sahibine
 * düşülmez) — sebep açıkça döner.
 */
export function sandboxStatus({
  platform = process.platform,
  exists = existsSync,
  exe = SANDBOX_EXE,
} = {}) {
  if (platform !== "win32") {
    return { available: false, reason: "Windows değil — Windows Sandbox yalnız Windows'ta koşar" };
  }
  if (!exists(exe)) {
    return {
      available: false,
      reason: `Windows Sandbox kurulu değil (${exe} yok) — etkinleştirmek için: ${ENABLE_COMMAND} (sonrasında yeniden başlatma gerekir)`,
    };
  }
  return { available: true, reason: "" };
}

/**
 * Ölçülecek satırlar: yalnız ŞÜPHELİLER (belgelenmiş sınıf, ölçülmemiş).
 * `measured-ok/fail` yeniden ölçülmez (varsa `--force`), "ölçülemedi" sınıfı
 * (duman kapılı olmayan tüm Votex arşivi) bu akışın kapsamı dışındadır.
 */
export function verifyTargets({ rows = [], limit = 1, version = "", product = "", force = false } = {}) {
  const wanted = String(product ?? "").trim().toLowerCase();
  const only = String(version ?? "").trim();
  const list = (Array.isArray(rows) ? rows : [])
    .filter((row) => (wanted ? row.product === wanted : true))
    .filter((row) => (only ? row.version === only : row.state === SUSPECT_STATE || (force && row.state === "measured-ok")))
    .sort((a, b) => compareVersions(a.version, b.version));
  const count = Number(limit) > 0 ? Number(limit) : list.length;
  return list.slice(0, count);
}

/** Misafirde kullanılacak EXE adı (paket adı korunur). */
export function sandboxExeName(name) {
  return basename(String(name ?? ""));
}

function xmlEscape(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * .wsb yapılandırması: arşiv klasörü SALT-OKUNUR eşelenir (sandbox arşive
 * yazamaz), yalnız çıktı klasörü yazılabilir. Ağ varsayılan (operatörün
 * koşuluyla aynı); `network:false` ile kapalı ölçüm yapılabilir.
 */
export function wsbConfig({
  packageDir,
  runDir,
  logonCommand,
  memoryMB = 4096,
  network = true,
} = {}) {
  return [
    "<Configuration>",
    `  <Networking>${network ? "Default" : "Disable"}</Networking>`,
    "  <ClipboardRedirection>Disable</ClipboardRedirection>",
    "  <vGPU>Disable</vGPU>",
    `  <MemoryInMB>${Number(memoryMB) || 4096}</MemoryInMB>`,
    "  <MappedFolders>",
    "    <MappedFolder>",
    `      <HostFolder>${xmlEscape(packageDir)}</HostFolder>`,
    `      <SandboxFolder>${xmlEscape(GUEST_SHARE)}</SandboxFolder>`,
    "      <ReadOnly>true</ReadOnly>",
    "    </MappedFolder>",
    "    <MappedFolder>",
    `      <HostFolder>${xmlEscape(runDir)}</HostFolder>`,
    `      <SandboxFolder>${xmlEscape(GUEST_OUT)}</SandboxFolder>`,
    "      <ReadOnly>false</ReadOnly>",
    "    </MappedFolder>",
    "  </MappedFolders>",
    "  <LogonCommand>",
    `    <Command>${xmlEscape(logonCommand)}</Command>`,
    "  </LogonCommand>",
    "</Configuration>",
    "",
  ].join("\n");
}

/**
 * Misafir betikleri — yalnız OLGU toplar.
 *   logon : paketi salt-okunur paylaşımdan kopyalar, SYSTEM görevini başlatır,
 *           `facts.json`u bekler (bounded) ve sandbox'ı kapatır.
 *   install: kurulumu gerçek argümanlarla çalıştırır, çıkış kodu + dosyalar +
 *           günlük → `facts.json`. `SMOKETEST` GEÇİLMEZ: ölçüm gerçek yolu
 *           ölçer (eski paketlerde o kapı hiç yok).
 */
export function guestScripts({
  product,
  version,
  exeName,
  installTimeoutMs = 10 * 60_000,
  factsTimeoutSec = 900,
} = {}) {
  const expected = expectedFiles(product);
  const copy = `$share = '${GUEST_SHARE}'`;
  const logon = [
    "$ErrorActionPreference = 'Stop'",
    copy,
    `$out = '${GUEST_OUT}'`,
    "$work = 'C:\\\\votex-verify\\\\work'",
    `$app = '${GUEST_APP}'`,
    'New-Item -ItemType Directory -Force -Path $work, $app | Out-Null',
    `Copy-Item (Join-Path $share '${exeName}') (Join-Path $work '${exeName}') -Force`,
    "$install = Join-Path $out 'install.ps1'",
    "$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -File \"' + $install + '\"')",
    "$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest",
    "Register-ScheduledTask -TaskName 'VotexVerify' -Action $action -Principal $principal -Force | Out-Null",
    "Start-ScheduledTask -TaskName 'VotexVerify'",
    "$facts = Join-Path $out 'facts.json'",
    `$deadline = (Get-Date).AddSeconds(${Number(factsTimeoutSec) || 900})`,
    "while ((Get-Date) -lt $deadline) {",
    "  if (Test-Path $facts) { break }",
    "  Start-Sleep -Seconds 2",
    "}",
    "if (-not (Test-Path $facts)) {",
    "  Set-Content -Path (Join-Path $out 'facts-error.txt') -Value 'facts.json yazilmadi (zaman asimi)' -Encoding UTF8",
    "}",
    "Start-Sleep -Seconds 2",
    "shutdown.exe /s /t 5 /f",
    "",
  ].join("\r\n");

  const expectList = expected.map((rel) => `'${rel.replace(/\\/g, "\\\\")}'`).join(", ");
  const install = [
    "$ErrorActionPreference = 'Stop'",
    `$exe = 'C:\\\\votex-verify\\\\work\\${exeName}'`,
    `$dir = '${GUEST_APP}'`,
    "$log = 'C:\\\\votex-verify\\\\install.log'",
    `$out = '${GUEST_OUT}'`,
    "$started = Get-Date",
    "$exit = $null",
    "$timedOut = $false",
    "$errorText = ''",
    "try {",
    "  $arguments = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/NOICONS', '/TASKS=', ('/DIR=' + $dir), ('/LOG=' + $log))",
    "  $process = Start-Process -FilePath $exe -ArgumentList $arguments -PassThru",
    `  if (-not $process.WaitForExit(${Number(installTimeoutMs) || 600000})) { $timedOut = $true } else { $exit = $process.ExitCode }`,
    "} catch { $errorText = $_.Exception.Message }",
    "$duration = [int]((Get-Date) - $started).TotalMilliseconds",
    `$expected = @(${expectList})`,
    "$files = @()",
    "foreach ($rel in $expected) { if (Test-Path (Join-Path $dir $rel)) { $files += $rel } }",
    "$logText = ''",
    "if (Test-Path $log) { $logText = (Get-Content -Path $log -Raw -ErrorAction SilentlyContinue) }",
    "if ($logText -and $logText.Length -gt 20000) { $logText = $logText.Substring($logText.Length - 20000) }",
    "if (Test-Path $log) { Copy-Item $log (Join-Path $out 'install.log') -Force }",
    "$facts = [ordered]@{ product = '" + product + "'; version = '" + version + "'; exitCode = $exit; timedOut = $timedOut; error = $errorText; files = $files; logText = $logText; durationMs = $duration }",
    "$facts | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $out 'facts.json') -Encoding UTF8",
    "",
  ].join("\r\n");

  return { logon, install };
}

/** BOM'lu JSON (PowerShell `Set-Content -Encoding UTF8` BOM yazar) → nesne. */
export function parseJsonLoose(text) {
  const clean = String(text ?? "").replace(/^\uFEFF/, "").trim();
  if (!clean) return null;
  try {
    return JSON.parse(clean);
  } catch {
    return null;
  }
}

/** Misafirin yazdığı olgu dosyası → `decideVerdict` girdisi. */
export function factsToVerdict(facts, { product, version, logText = "", measuredAt = "" } = {}) {
  if (!facts || typeof facts !== "object") return null;
  return decideVerdict({
    product: String(facts.product ?? product ?? ""),
    version: String(facts.version ?? version ?? ""),
    exitCode: facts.exitCode === undefined ? null : facts.exitCode,
    logText: logText || String(facts.logText ?? ""),
    files: Array.isArray(facts.files) ? facts.files.map(String) : [],
    timedOut: Boolean(facts.timedOut),
    error: String(facts.error ?? ""),
    durationMs: facts.durationMs,
    measuredAt,
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * TEK paketi sandbox'ta ölçer. Ev sahibinde çalıştırılan tek program
 * `sandbox.exe` (varsayılan WindowsSandbox.exe); kurulum EXE'si yalnız
 * misafir betiğinin içinde anılır.
 *
 * `deps` testte enjekte edilir: {spawn, exists, read, now, sleep}.
 */
export async function runOne({
  row,
  packagePath,
  runRoot,
  sandbox = SANDBOX_EXE,
  timeoutMs = 20 * 60_000,
  installTimeoutMs = 10 * 60_000,
  network = true,
  deps = {},
} = {}) {
  const spawnFn = deps.spawn ?? nodeSpawn;
  const exists = deps.exists ?? existsSync;
  const read = deps.read ?? ((path) => readFileSync(path, "utf-8"));
  const wait = deps.sleep ?? sleep;
  const now = deps.now ?? (() => Date.now());

  const status = sandboxStatus({ exists, exe: sandbox });
  if (!status.available) return { state: "unmeasured", reason: status.reason };

  if (!exists(packagePath)) {
    return { state: "unmeasured", reason: `paket yok: ${packagePath}` };
  }

  const runDir = join(runRoot, `${row.product}-${row.version}-${now()}`);
  mkdirSync(runDir, { recursive: true });
  const exeName = sandboxExeName(packagePath);
  const scripts = guestScripts({ product: row.product, version: row.version, exeName, installTimeoutMs });
  const wsb = wsbConfig({
    packageDir: dirname(packagePath),
    runDir,
    network,
    logonCommand: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${join(GUEST_OUT, "verify.logon.ps1")}"`,
  });
  writeFileSync(join(runDir, "verify.logon.ps1"), scripts.logon, "utf-8");
  writeFileSync(join(runDir, "install.ps1"), scripts.install, "utf-8");
  const wsbPath = join(runDir, "verify.wsb");
  writeFileSync(wsbPath, wsb, "utf-8");

  let spawnError = "";
  try {
    const child = spawnFn(sandbox, [wsbPath], { stdio: "ignore", windowsHide: false });
    child?.on?.("error", (error) => {
      spawnError = String(error?.message || error);
    });
  } catch (error) {
    return { state: "unmeasured", reason: `sandbox başlatılamadı: ${error?.message || error}`, artifacts: { wsbPath } };
  }

  const factsPath = join(runDir, "facts.json");
  const started = now();
  let facts = null;
  // Saat ilerlemezse sonsuz bekleme olmasın: tur sayısı da sınırlıdır.
  let polls = 0;
  const maxPolls = Math.ceil(timeoutMs / 1000) + 2;
  while (polls++ < maxPolls && now() - started < timeoutMs) {
    if (spawnError) break;
    if (exists(factsPath)) {
      facts = parseJsonLoose(read(factsPath));
      if (facts) break;
    }
    await wait(1000);
  }

  if (!facts) {
    return {
      state: "unmeasured",
      reason: spawnError
        ? `sandbox başlatılamadı: ${spawnError}`
        : "misafir olgu dosyası gelmedi (sandbox açılmadı/kurulum kilitlendi) — hüküm verilmedi",
      artifacts: { wsbPath, runDir },
    };
  }

  const logPath = join(runDir, "install.log");
  const logText = exists(logPath) ? read(logPath) : "";
  const verdict = factsToVerdict(facts, {
    product: row.product,
    version: row.version,
    logText,
    measuredAt: new Date().toISOString(),
  });
  return { state: verdict.ok ? "measured-ok" : "measured-fail", verdict, artifacts: { wsbPath, runDir } };
}

/** Ölçüm raporu (markdown) — satırlar hükümlerden, sayaçlar `verdictSummary`den. */
export function verifyReportMarkdown({ verdicts, generatedAt = "" } = {}) {
  const list = [...(verdicts instanceof Map ? verdicts.values() : [])].sort(
    (a, b) => compareVersions(a.version, b.version),
  );
  const summary = verdictSummary(verdicts);
  const lines = [
    "# Sandbox kurulum ölçümü",
    "",
    generatedAt ? `Üretim: ${generatedAt}` : "",
    "Atılabilir Windows Sandbox içinde GERÇEKTEN kuruldu; yan etkiler makineyle birlikte atıldı.",
    "",
    "| Paket | Hüküm | Sebep | Çıkış kodu | Ölçüm |",
    "| --- | --- | --- | --- | --- |",
    ...list.map(
      (item) =>
        `| ${item.product} ${item.version} | ${item.ok ? "✅ kuruldu" : "❌ kurulamadı"} | ${
          (item.reasons ?? []).join(" · ") || "—"
        } | ${item.exitCode ?? "?"} | ${item.measuredAt || "—"} |`,
    ),
    "",
    "## Özet",
    "",
    `- ölçüldü (kuruldu): **${summary.ok}**`,
    `- ölçüldü (kurulamadı): **${summary.fail}**`,
    "",
    "> Hüküm yalnız bu dosyadaki ölçümden gelir; ölçüm yapılamayan paket",
    '> "ölçülemedi" kalır ve raporda hüküm olarak SAYILMAZ.',
    "",
  ];
  return lines.filter((line) => line !== "").join("\n");
}

function printHelp() {
  console.log(
    "Kullanım: node scripts/installerVerify.mjs [--run] [--limit N] [--version x.y.z] [--only votex|artemis]\n" +
      "         [--force] [--no-network] [--timeout dk] [--status] [--enable-step]\n" +
      `  Şüpheli paketleri atılabilir Windows Sandbox içinde kurar (varsayılan KURU).\n` +
      `  Hüküm deposu: ${join(VERDICT_DIR, "verdicts.json")}\n` +
      "  Sandbox yoksa ÖLÇÜM YAPILMAZ (ev sahibine düşülmez).",
  );
}

async function main() {
  const argv = process.argv.slice(2);
  let run = false;
  let limit = 1;
  let version = "";
  let product = "";
  let force = false;
  let network = true;
  let timeoutMs = 20 * 60_000;
  let archiveDir = ARCHIVE;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--run") run = true;
    else if (a === "--limit") limit = Number(argv[++i]) || 1;
    else if (a === "--version") version = argv[++i] ?? "";
    else if (a === "--only") product = (argv[++i] ?? "").toLowerCase();
    else if (a === "--force") force = true;
    else if (a === "--no-network") network = false;
    else if (a === "--timeout") timeoutMs = (Number(argv[++i]) || 20) * 60_000;
    else if (a === "--dir") archiveDir = argv[++i] ?? archiveDir;
    else if (a === "--status") {
      const status = sandboxStatus();
      console.log(status.available ? "✅ Windows Sandbox hazır" : `⛔ ${status.reason}`);
      const verdicts = loadVerdicts({ dir: join(ROOT, VERDICT_DIR) });
      const summary = verdictSummary(verdicts);
      console.log(`📋 ölçülmüş hüküm: ${summary.total} (kuruldu ${summary.ok} · kurulamadı ${summary.fail})`);
      process.exit(status.available ? 0 : 2);
    } else if (a === "--enable-step") {
      console.log("Tek seferlik etkinleştirme (yönetici PowerShell + yeniden başlatma):");
      console.log(`  ${ENABLE_COMMAND}`);
      console.log("  Ardından makineyi yeniden başlatın; sonra: node scripts/installerVerify.mjs --status");
      return;
    } else if (a === "-h" || a === "--help") return printHelp();
    else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      printHelp();
      process.exit(1);
    }
  }

  const artemis = PRODUCTS.find((item) => item.key === "artemis");
  const scan = scanArchive({ dir: archiveDir, product: product || artemis.key, run: false });
  const targets = verifyTargets({ rows: scan.rows, limit, version, product, force });

  if (!targets.length) {
    const suspects = rowsToWithdraw(scan.rows).filter((row) => row.state === SUSPECT_STATE).length;
    console.log(`ℹ️  Ölçülecek şüpheli paket yok (şüpheli: ${suspects}).`);
    return;
  }

  console.log("╔══════════════════════════════════════════════════════╗");
  console.log("║  SANDBOX KURULUM ÖLÇÜMÜ — şüpheli → ölçüldü          ║");
  console.log("╚══════════════════════════════════════════════════════╝");
  console.log(`📦 arşiv:   ${archiveDir}`);
  console.log(`🚚 karantina: ${join(archiveDir, QUARANTINE_DIR)}`);
  console.log(`🎯 hedef:   ${targets.length} paket (${targets.map((row) => `${row.label} ${row.version}`).join(", ")})`);

  if (!run) {
    console.log("\n▶ KURU koşum — sandbox açılmadı. Ölçmek için: --run");
    for (const row of targets) {
      const status = sandboxStatus();
      console.log(`  • ${row.name} → ${status.available ? "sandbox hazır" : "sandbox YOK (ölçülemedi kalır)"}`);
    }
    return;
  }

  if (!sandboxStatus().available) {
    console.error(`\n⛔ ÖLÇÜM YAPILMADI — ${sandboxStatus().reason}`);
    console.error("   Paketler ev sahibinde ÇALIŞTIRILMAZ (gerçek kurulumu/kaydı ezer).");
    process.exit(2);
  }

  const runRoot = join(ROOT, VERDICT_DIR, "runs");
  let verdicts = loadVerdicts({ dir: join(ROOT, VERDICT_DIR) });
  let unmeasured = 0;

  for (const row of targets) {
    process.stdout.write(`🔎 ${row.label} ${row.version} sandbox'ta kuruluyor... `);
    const result = await runOne({
      row,
      packagePath: join(archiveDir, row.quarantined ? QUARANTINE_DIR : "", row.name),
      runRoot,
      timeoutMs,
      network,
    });
    if (result.state === "unmeasured") {
      unmeasured += 1;
      console.log("⏭️  ÖLÇÜLEMEDİ");
      console.log(`   ${result.reason}`);
      continue;
    }
    verdicts = withVerdict(verdicts, result.verdict);
    console.log(result.verdict.ok ? "✅ kuruldu" : "❌ kurulamadı");
    for (const reason of result.verdict.reasons) console.log(`   · ${reason}`);
  }

  const dir = join(ROOT, VERDICT_DIR);
  const storePath = saveVerdicts(verdicts, { dir });
  const generatedAt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short" }).format(new Date());
  writeFileSync(join(dir, "latest.md"), verifyReportMarkdown({ verdicts, generatedAt }), "utf-8");
  const summary = verdictSummary(verdicts);
  console.log(`\n📋 hüküm: kuruldu ${summary.ok} · kurulamadı ${summary.fail} · ölçülemedi ${unmeasured}`);
  console.log(`📄 depo: ${storePath}`);
  console.log("   taramayı tazeleyin: node scripts/installerScan.mjs --no-run");
  if (unmeasured === targets.length) process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur.
 */
export const REPORT_PATHS = [
  "reports/installer-verify/latest.md",
];
