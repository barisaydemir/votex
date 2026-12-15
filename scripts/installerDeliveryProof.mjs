#!/usr/bin/env node
/**
 * installerDeliveryProof.mjs — TESLİM KANITI: iki kurulum paketi (Inno + NSIS)
 * gerçekten kuruluyor mu, kurulan Votex.exe çalışıyor ve sürümünü gösteriyor mu,
 * uygulamanın KENDİ güncelleme okuma yolu "Güncel" diyor mu, gömülü DTA yükü
 * kurulum sonrası dizinde var mı — ve hepsi KALINTI BIRAKMADAN kaldırılıyor mu?
 *
 * Farkı (installerSmoke'tan): burada kurulum KALDIRILMADAN ÖNCE uygulama
 * BAŞLATILIR (pencere başlığı = sürüm), update_probe ile ekran satırı okunur,
 * kurulan exe'nin hash'i depodaki ikiliyle karşılaştırılır ve DTA yükü denetlenir.
 *
 * Kullanım:
 *   node scripts/installerDeliveryProof.mjs                ← package.json sürümü
 *   node scripts/installerDeliveryProof.mjs --version 0.4.815
 *   node scripts/installerDeliveryProof.mjs --only inno|nsis
 *   node scripts/installerDeliveryProof.mjs --keep         ← klasörleri bırak (inceleme)
 *
 * Çıkış: 0 = tüm kapılar geçti · 1 = en az bir kapı kırmızı · Windows dışında atlar.
 * Rapor: reports/kurulum/kurulum-kanit.json (+ konsol özeti)
 */

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  expectedFiles,
  guardChanges,
  guardSnapshot,
  installArgs,
  registryChanges,
  registrySnapshot,
  uninstallArgs,
} from "./installerSmoke.mjs";

const ROOT = join(import.meta.dirname, "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** DTA yükünden kurulum sonrası GÖRÜLMESİ gereken temsilî dosyalar (yükün tamamı değil). */
export const DTA_EXPECTED = [
  "DerinTaramaAsistan/launcher.py",
  "DerinTaramaAsistan/ui.py",
  "DerinTaramaAsistan/main.py",
  "DerinTaramaAsistan/requirements.txt",
  "DerinTaramaAsistan/dta_ui_version.txt",
  "DerinTaramaAsistan/actions/respan_gateway.py",
  "DerinTaramaAsistan/core/prompt.txt",
  "DerinTaramaAsistan/runtime/python312-amd64/python.exe",
];

/** NSIS (Tauri) kurulumunda beklenen çekirdek dosyalar. */
export const NSIS_EXPECTED = ["Votex.exe"];

export function sha256File(path) {
  const hash = createHash("sha256");
  hash.update(readFileSync(path));
  return hash.digest("hex");
}

/**
 * İki ikili arasındaki bayt farkı (aralıklar). Tauri NSIS derlemesi exe'ye
 * "bundle type information" damgası vurur: DOSYA BOYU AYNI kalır, yalnız PE
 * sürüm kaynağındaki birkaç bayt değişir (ölçüm: 12.056.064 bayt, 2 aralık).
 * Bu yüzden NSIS kurulumunda birebir hash beklenmez; sınırlı damga kanıtlanır.
 */
export function binaryDelta(aPath, bPath) {
  const a = readFileSync(aPath);
  const b = readFileSync(bPath);
  const n = Math.min(a.length, b.length);
  const ranges = [];
  let total = 0;
  let start = -1;
  for (let i = 0; i < n; i += 1) {
    if (a[i] !== b[i]) {
      total += 1;
      if (start < 0) start = i;
    } else if (start >= 0) {
      ranges.push({ start, end: i - 1 });
      start = -1;
    }
  }
  if (start >= 0) ranges.push({ start, end: n - 1 });
  return {
    sizeA: a.length,
    sizeB: b.length,
    total,
    rangeCount: ranges.length,
    ranges: ranges.slice(0, 12),
  };
}

/** Tauri'nin NSIS için ikiliye vurduğu damga (ölçüldü, 2026-12-06). */
export const BUNDLE_TYPE_MARKER = "__TAURI_BUNDLE_TYPE_VAR_";
export const BUNDLE_TYPE_REFERENCE_TAG = "UNK";
export const BUNDLE_TYPE_NSIS_TAG = "NSS";

/** PE bölüm adı: verilen dosya ofseti hangi bölümün içinde? (kanıt metni için) */
export function peSectionAt(buffer, offset) {
  const peOff = buffer.readUInt32LE(0x3c);
  if (buffer.toString("ascii", peOff, peOff + 4) !== "PE\0\0") return "(PE değil)";
  const coff = peOff + 4;
  const sectionCount = buffer.readUInt16LE(coff + 2);
  const optSize = buffer.readUInt16LE(coff + 16);
  const table = coff + 20 + optSize;
  for (let i = 0; i < sectionCount; i += 1) {
    const o = table + i * 40;
    const rawPtr = buffer.readUInt32LE(o + 20);
    const rawSize = buffer.readUInt32LE(o + 16);
    if (offset >= rawPtr && offset < rawPtr + rawSize) {
      return buffer.toString("ascii", o, o + 8).replace(/\0+$/, "");
    }
  }
  return "(başlık)";
}

/**
 * Kurulan exe ile referans ikili arasındaki farkı AÇIKLAR: Tauri NSIS derlemesi
 * `.rdata` içindeki `__TAURI_BUNDLE_TYPE_VAR_UNK` sabitinin son üç baytını
 * `NSS` yapar (bundle_type() = Nsis). Ölçüldü (0.4.815): aynı boyut, tam 3 bayt,
 * tek aralık, ofset 0x7E35A2–0x7E35A4 (marker 0x…58A + 24). Bu fonksiyon o
 * imzayı BİREBİR arar; imza tutmazsa fark açıklanamamış sayılır.
 *
 * @returns {{ok:boolean, reason:string, markerOffset:number, section:string,
 *   totalChanged:number, offset:number}} — `ok` yalnız imza birebir tutunca true.
 */
export function verifyBundleStamp(installedPath, referencePath) {
  const a = readFileSync(installedPath);
  const b = readFileSync(referencePath);
  const base = { markerOffset: -1, section: "", totalChanged: 0, offset: -1 };
  if (a.length !== b.length) {
    return { ...base, ok: false, reason: `boyut farkı ${a.length} ≠ ${b.length}` };
  }
  const ia = a.indexOf(BUNDLE_TYPE_MARKER);
  const ib = b.indexOf(BUNDLE_TYPE_MARKER);
  if (ia < 0 || ia !== ib) {
    return { ...base, markerOffset: ia, ok: false, reason: "bundle_type marker bulunamadı/eşleşmedi" };
  }
  const tagOff = ia + BUNDLE_TYPE_MARKER.length;
  const tagA = a.toString("latin1", tagOff, tagOff + 3);
  const tagB = b.toString("latin1", tagOff, tagOff + 3);
  if (tagB !== BUNDLE_TYPE_REFERENCE_TAG || tagA !== BUNDLE_TYPE_NSIS_TAG) {
    return {
      ...base,
      markerOffset: ia,
      ok: false,
      reason: `damga beklenen UNK→NSS değil: referans ${JSON.stringify(tagB)} · kurulan ${JSON.stringify(tagA)}`,
    };
  }
  const delta = binaryDelta(installedPath, referencePath);
  const expected = [tagOff, tagOff + 1, tagOff + 2];
  const diffIndexes = [];
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) diffIndexes.push(i);
  const exact =
    delta.total === 3 &&
    delta.rangeCount === 1 &&
    diffIndexes.length === 3 &&
    diffIndexes.every((pos, k) => pos === expected[k]);
  return {
    markerOffset: ia,
    offset: tagOff,
    section: peSectionAt(a, tagOff),
    totalChanged: delta.total,
    referenceTag: tagB,
    installedTag: tagA,
    ok: exact,
    reason: exact
      ? "Tauri NSIS bundle damgası: UNK→NSS, 3 bayt, tek aralık"
      : `beklenen 3 bayt (offset 0x${tagOff.toString(16)}) dışında fark var: ${delta.total} bayt / ${delta.rangeCount} aralık`,
  };
}

/** Paket hedefleri: Inno ürün setup'ı + Tauri NSIS paketi (farklı üreticiler). */
export function deliveryTargets({ root = ROOT, version }) {
  return [
    {
      key: "inno",
      label: "Inno (DFT Suite)",
      setup: join(root, "KURULUM_PAKETLERI", `Votex_${version}_Kurulum.exe`),
      mirror: join(root, "modules", "dft_packager", "dist", `DFT_Suite_Setup_${version}.exe`),
      expected: expectedFiles("votex"),
      dta: DTA_EXPECTED,
      // Inno, kanal ikilisiyle BİREBİR aynı olmalı (staging'den paketlenir).
      reference: join(root, "Votex.exe"),
    },
    {
      key: "nsis",
      label: "NSIS (Tauri)",
      setup: join(root, "target", "release", "bundle", "nsis", `Votex_${version}_x64-setup.exe`),
      mirror: "",
      expected: NSIS_EXPECTED,
      dta: [],
      // NSIS payload'ı Tauri'nin kendi derleme çıktısıdır; bundle damgası bu
      // dosyaya göre 3 bayttır (kanal ikilisi AYRI derlemedir: PE zaman damgası
      // 0xF8 + PDB GUID 0xB0BBD0–DF farkı ölçüldü — kod farkı değil).
      reference: join(root, "target", "release", "votex.exe"),
    },
  ];
}

/** Kurulum argümanları: Inno kendi kapılarını taşır; NSIS `/S` + `/D=` (son, tırnaksız). */
export function nsisInstallArgs(dir) {
  return ["/S", `/D=${dir}`];
}

/** Kaldırıcı: NSIS `uninstall.exe /S`; Inno `unins000.exe` + standart bayraklar. */
export function nsisUninstallArgs() {
  return ["/S"];
}

/** Depodaki çalıştırılabilir (pakete giren ikili) — hash karşılaştırmasının referansı. */
export function referenceBinary(root = ROOT) {
  const direct = join(root, "Votex.exe");
  if (existsSync(direct)) return direct;
  return join(root, "target", "release", "votex.exe");
}

/** PowerShell: dosya sürüm kaynağı (FileVersion + ProductVersion). */
function readExeVersion(path) {
  const ps =
    `$i = Get-Item -LiteralPath '${path.replace(/'/g, "''")}';` +
    ` $v = $i.VersionInfo;` +
    ` Write-Output ($v.FileVersion + '|' + $v.ProductVersion + '|' + $v.FileDescription)`;
  return powershell(ps).trim();
}

/** PowerShell yardımcı: komut başarısızsa boş dize (kapı bunu "okunamadı" sayar). */
export function powershell(script, timeoutMs = 60_000) {
  const res = spawnSyncCapture("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], timeoutMs);
  return res.status === 0 ? res.stdout : "";
}

/** spawn + zaman aşımı (süreç kapanmazsa öldür, sonucu "timedOut" işaretle). */
export function spawnSyncCapture(file, args, timeoutMs = 300_000) {
  const res = spawnSync(file, args, {
    windowsHide: true,
    timeout: timeoutMs,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  return {
    status: res.error ? null : res.status,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
    timedOut: res.error?.code === "ETIMEDOUT",
    error: res.error ? String(res.error.message) : "",
  };
}
/** Bir süreci başlatır ve kapanmasını bekler (kurulum/kaldırma). */
function runExe(file, args, timeoutMs = 300_000) {
  return new Promise((resolve) => {
    const started = Date.now();
    let child;
    try {
      child = spawn(file, args, { stdio: "ignore", windowsHide: true });
    } catch (error) {
      resolve({ ok: false, ms: 0, exitCode: null, error: String(error?.message || error) });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* süreç bitmiş olabilir */
      }
      resolve({ ok: false, ms: Date.now() - started, exitCode: null, timedOut: true });
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ok: false, ms: Date.now() - started, exitCode: null, error: String(error?.message || error) });
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, ms: Date.now() - started, exitCode: code });
    });
  });
}

/** Beklenen dosyalar görünene kadar bekle (kurulum arka planda bitirebilir). */
async function waitForFiles(dir, expected, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  let missing = expected;
  while (Date.now() < deadline) {
    missing = expected.filter((rel) => !existsSync(join(dir, rel)));
    if (!missing.length) return { ok: true, missing };
    await sleep(400);
  }
  return { ok: false, missing };
}

/** Registry'deki Uninstall alt anahtarları (Add/Remove görünümü). */
export function uninstallKeySnapshot() {
  const roots = [
    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
    "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
  ];
  const keys = [];
  for (const root of roots) {
    const out = powershell(`Get-ChildItem -LiteralPath 'Registry::${root}' -ErrorAction SilentlyContinue | ForEach-Object { $_.PSChildName }`);
    for (const name of out.split(/\r?\n/)) {
      const trimmed = name.trim();
      if (trimmed) keys.push(`${root}\\${trimmed}`);
    }
  }
  return keys.sort();
}

/** Başlat menüsü + masaüstü kısayolları (dosya adları, tam yol). */
export function shortcutSnapshot() {
  const paths = [
    join(process.env.APPDATA || join(homedir(), "AppData", "Roaming"), "Microsoft", "Windows", "Start Menu", "Programs"),
    join(homedir(), "Desktop"),
  ];
  const found = [];
  for (const base of paths) {
    if (!existsSync(base)) continue;
    for (const name of readdirSync(base)) {
      const full = join(base, name);
      found.push(full);
      if (statSync(full).isDirectory()) {
        try {
          for (const inner of readdirSync(full)) found.push(join(full, inner));
        } catch {
          /* okunamadı */
        }
      }
    }
  }
  return found.sort();
}

function diffSets(before, after) {
  const a = new Set(before);
  const b = new Set(after);
  return {
    added: [...b].filter((x) => !a.has(x)),
    removed: [...a].filter((x) => !b.has(x)),
  };
}

/** Kurulu Votex.exe'yi başlatır, pencere başlığını bekler, sürümü okur, kapatır. */
async function launchAndReadVersion(exe, timeoutMs = 60_000) {
  const started = Date.now();
  let child;
  try {
    child = spawn(exe, [], { stdio: "ignore", windowsHide: false, detached: false });
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
  const pid = child.pid;
  let title = "";
  let responsive = false;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(700);
    const out = powershell(
      `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue;` +
        ` if ($p) { Write-Output ($p.MainWindowTitle + '|' + $p.Responding) } else { Write-Output 'GONE|' }`,
      20_000
    ).trim();
    const [t, resp] = out.split("|");
    if (t && t !== "GONE") {
      title = t;
      responsive = resp === "True";
      if (title.trim()) break;
    }
    if (t === "GONE") break;
  }
  // Pencere başlığı geldiyse kısa bir “yaşıyor” turu daha (kazara erken kapanma yok).
  if (title) await sleep(1200);
  const stillAlive = powershell(
    `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { 'alive' } else { 'gone' }`,
    15_000
  ).trim();
  // Bizim başlattığımız süreç: kapat.
  try {
    powershell(`Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`, 20_000);
  } catch {
    /* zaten kapanmış olabilir */
  }
  if (child && !child.killed) {
    try {
      child.kill();
    } catch {
      /* zaten kapanmış olabilir */
    }
  }
  return {
    ok: Boolean(title),
    pid,
    title,
    responsive,
    aliveAfterWait: stillAlive === "alive",
    ms: Date.now() - started,
  };
}

/**
 * Tek paket için tam kanıt turu: kur → dosya/hash/DTA → başlat → güncelleme satırı
 * → kaldır → kalıntı karşılaştırması.
 */
export async function proveOne(target, { version, channel, keep = false, log = console.log } = {}) {
  const result = { key: target.key, label: target.label, setup: target.setup, problems: [], steps: {} };
  if (!existsSync(target.setup)) {
    result.problems.push(`paket yok: ${target.setup}`);
    return result;
  }
  result.setupSha256 = sha256File(target.setup);
  result.setupBytes = statSync(target.setup).size;
  if (target.mirror) {
    if (!existsSync(target.mirror)) {
      result.problems.push(`yedek kopya yok: ${target.mirror}`);
    } else {
      result.mirrorSha256 = sha256File(target.mirror);
      if (result.mirrorSha256 !== result.setupSha256) {
        result.problems.push(`yedek kopya farklı (${target.mirror})`);
      }
    }
  }

  const dir = mkdtempSync(join(tmpdir(), `votex-proof-${target.key}-`));
  result.dir = dir;
  let innoLog = "";
  const guardsBefore = guardSnapshot();
  const registryBefore = registrySnapshot();
  const addRemoveBefore = uninstallKeySnapshot();
  const shortcutsBefore = shortcutSnapshot();
  log(`🔎 ${target.label}: ${target.setup}`);

  try {
    // ── 1. Kurulum ──
    const installStart = Date.now();
    let install;
    if (target.key === "inno") {
      innoLog = join(tmpdir(), `votex-proof-inno-${process.pid}.log`);
      install = await runExe(target.setup, installArgs({ dir, log: innoLog }), 20 * 60_000);
      result.steps.installLog = innoLog;
    } else {
      install = await runExe(target.setup, nsisInstallArgs(dir), 20 * 60_000);
    }
    result.steps.install = { ...install, seconds: Number(((Date.now() - installStart) / 1000).toFixed(1)) };
    if (!install.ok) {
      result.problems.push(
        install.error
          ? `kurulum başlatılamadı: ${install.error}`
          : install.timedOut
            ? "kurulum zaman aşımı (sessiz kurulum takıldı)"
            : `kurulum hata kodu: ${install.exitCode}`
      );
      return result;
    }

    const files = await waitForFiles(dir, target.expected);
    result.steps.files = { ok: files.ok, missing: files.missing };
    if (!files.ok) result.problems.push(`kurulmayan dosyalar: ${files.missing.join(", ")}`);
    if (!files.ok) return result;

    // Kaldırıcı var mı? (kısayol/uninstall kırığı burada yakalanır)
    const uninstaller = target.key === "inno"
      ? join(dir, "unins000.exe")
      : ["uninstall.exe", "Uninstall.exe"].map((n) => join(dir, n)).find(existsSync) || "";
    result.steps.uninstaller = uninstaller || "(yok)";
    if (!uninstaller || !existsSync(uninstaller)) result.problems.push("kaldırıcı bulunamadı");

    // ── 2. Çalıştırılabilir kimliği + sürüm kaynağı ──
    const exe = target.key === "inno" ? join(dir, "VOTEX", "Votex.exe") : join(dir, "Votex.exe");
    if (!existsSync(exe)) {
      result.problems.push(`kurulan exe yok: ${exe}`);
      return result;
    }
    result.steps.exe = { path: exe, sha256: sha256File(exe), bytes: statSync(exe).size };
    const ref = target.reference && existsSync(target.reference) ? target.reference : referenceBinary();
    if (existsSync(ref)) {
      result.steps.reference = { path: ref, sha256: sha256File(ref) };
      if (result.steps.reference.sha256 !== result.steps.exe.sha256) {
        result.steps.exactMatch = false;
        result.steps.binaryDelta = binaryDelta(exe, ref);
        const stamp = verifyBundleStamp(exe, ref);
        result.steps.bundleStamp = stamp;
        if (stamp.ok) {
          // Tauri NSIS paketi exe'ye bundle tipi damgası vurur (UNK→NSS, 3 bayt).
          result.steps.bundlePatched = true;
        } else {
          result.problems.push(`kurulan Votex.exe depodaki ikiliden FARKLI ve fark AÇIKLANAMADI — ${stamp.reason}`);
        }
      } else {
        result.steps.exactMatch = true;
      }
    }
    const versionText = readExeVersion(exe);
    result.steps.exeVersion = versionText;
    if (!versionText.includes(version)) {
      result.problems.push(`kurulan exe sürüm kaynağı ${version} taşımıyor: ${versionText || "(okunamadı)"}`);
    }

    // ── 3. DTA yükü (yalnız Inno ürün setup'ı taşır) ──
    if (target.dta.length) {
      const dtaMissing = target.dta.filter((rel) => !existsSync(join(dir, rel)));
      const dtaBytes = dtaMissing.length
        ? 0
        : target.dta.reduce((sum, rel) => sum + statSync(join(dir, rel)).size, 0);
      result.steps.dta = { ok: !dtaMissing.length, missing: dtaMissing, bytes: dtaBytes };
      if (dtaMissing.length) result.problems.push(`DTA yükü eksik: ${dtaMissing.join(", ")}`);
    }

    // ── 4. Uygulamayı GERÇEKTEN başlat ──
    const run = await launchAndReadVersion(exe, 60_000);
    result.steps.launch = run;
    if (!run.ok) result.problems.push("kurulan uygulama pencere açmadı (başlatma kanıtı yok)");
    else if (!run.title.includes(version)) {
      result.problems.push(`pencere başlığı sürümü taşımıyor: "${run.title}"`);
    }

    // ── 5. Güncelleme ekranı (uygulamanın kendi okuma yolu) ──
    const probe = join(ROOT, "target", "release", "update_probe.exe");
    if (!existsSync(probe)) {
      result.problems.push("update_probe.exe yok (cargo build --release --bin update_probe)");
    } else {
      const p = spawnSyncCapture(
        probe,
        ["--dir", channel, "--current", version, "--expect", "current", "--expect-version", version],
        120_000
      );
      result.steps.updateProbe = {
        exitCode: p.status,
        stdout: p.stdout.trim().split(/\r?\n/).slice(0, 12),
        stderr: p.stderr.trim(),
      };
      if (p.status !== 0) result.problems.push(`güncelleme ekranı "Güncel" demiyor: ${p.stderr.trim() || p.stdout.trim()}`);
    }
  } finally {
    // ── 6. Kaldırma + kalıntı ──
    if (result.steps.uninstaller && existsSync(result.steps.uninstaller)) {
      const args = target.key === "inno" ? uninstallArgs() : nsisUninstallArgs();
      const un = await runExe(result.steps.uninstaller, args, 5 * 60_000);
      result.steps.uninstall = un;
      if (!un.ok) result.problems.push(`kaldırıcı hata kodu: ${un.exitCode ?? un.error ?? "zaman aşımı"}`);
      const exeLeft = (target.expected || []).filter((rel) => existsSync(join(dir, rel)));
      const deadline = Date.now() + 120_000;
      while (exeLeft.length && Date.now() < deadline) {
        await sleep(500);
        exeLeft.length = 0;
        for (const rel of target.expected) if (existsSync(join(dir, rel))) exeLeft.push(rel);
      }
      result.steps.uninstallLeft = exeLeft;
      if (exeLeft.length) result.problems.push(`kaldırma sonrası dosyalar duruyor: ${exeLeft.join(", ")}`);
    }

    const leaks = guardChanges(guardsBefore, guardSnapshot());
    for (const path of leaks) result.problems.push(`kalıcı iz: ${path}`);
    const regLeaks = registryChanges(registryBefore, registrySnapshot());
    for (const key of regLeaks) result.problems.push(`kaldırma kaydı değişti: ${key}`);
    const addRemove = diffSets(addRemoveBefore, uninstallKeySnapshot());
    result.steps.addRemove = addRemove;
    for (const key of addRemove.added) result.problems.push(`Add/Remove kaydı kaldı: ${key}`);
    const shortcuts = diffSets(shortcutsBefore, shortcutSnapshot());
    result.steps.shortcuts = shortcuts;
    for (const path of shortcuts.added) result.problems.push(`kısayol kaldı: ${path}`);
    // Kısayol/kalıntı temizliği YAPILMAZ: kapı kırmızı yanar, kök neden düzeltilir.

    if (!keep) {
      if (innoLog) {
        try {
          rmSync(innoLog, { force: true });
        } catch {
          /* günlük zaten yok */
        }
      }
      // NSIS kaldırıcısı kendini geçici kopyadan çalıştırıp dosyaları gecikmeli
      // siler; tek denemede klasör kalabiliyor (ölçüldü). 60 s'ye kadar dene.
      let removed = false;
      for (let attempt = 0; attempt < 60 && !removed; attempt += 1) {
        try {
          rmSync(dir, { recursive: true, force: true });
          removed = !existsSync(dir);
        } catch {
          removed = false;
        }
        if (!removed) await sleep(1000);
      }
      if (!removed) result.problems.push(`geçici klasör silinemedi: ${dir}`);
    }
  }

  return result;
}

function printSummary(results) {
  for (const r of results) {
    const icon = r.problems.length ? "❌" : "✅";
    console.log(`${icon} ${r.label} — ${r.problems.length ? `${r.problems.length} sorun` : "temiz"}`);
    if (r.setupSha256) console.log(`   sha256 ${r.setupSha256} · ${(r.setupBytes / 1024 / 1024).toFixed(1)} MB`);
    if (r.steps?.launch?.title) console.log(`   başlatıldı: "${r.steps.launch.title}" · yanıt veriyor: ${r.steps.launch.responsive}`);
    if (r.steps?.dta) console.log(`   DTA yükü: ${r.steps.dta.ok ? `tam (${r.steps.dta.bytes} bayt denetlendi)` : `EKSİK: ${r.steps.dta.missing.join(", ")}`}`);
    if (r.steps?.updateProbe?.stdout?.length) {
      const screen = r.steps.updateProbe.stdout.find((l) => l.includes("ekran satırı")) || "";
      console.log(`   ${screen.trim()}`);
    }
    if (r.steps?.exeVersion) console.log(`   dosya sürümü: ${r.steps.exeVersion}`);
    if (r.steps?.bundleStamp) {
      const s = r.steps.bundleStamp;
      console.log(
        `   ikili farkı: ${r.steps.binaryDelta.sizeA} bayt · ${s.totalChanged} bayt @0x${s.offset.toString(16)} ` +
          `(${s.section}) · marker 0x${s.markerOffset.toString(16)} "${s.referenceTag}"→"${s.installedTag}"` +
          (s.ok ? " · Tauri bundle damgası doğrulandı" : ` · AÇIKLANAMADI: ${s.reason}`)
      );
    }
    for (const p of r.problems) console.log(`   · ${p}`);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  let version = "";
  let only = "";
  let keep = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--version") version = argv[++i] ?? "";
    else if (a === "--only") only = argv[++i] ?? "";
    else if (a === "--keep") keep = true;
    else if (a === "-h" || a === "--help") {
      console.log("Kullanım: node scripts/installerDeliveryProof.mjs [--version x.y.z] [--only inno|nsis] [--keep]");
      return;
    } else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      process.exit(1);
    }
  }
  if (process.platform !== "win32") {
    console.log("⏭️ kurulum kanıtı atlandı — bu adım yalnız Windows'ta koşar");
    return;
  }
  if (!version) version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
  const channel = ROOT; // depo kanalı: manifest.json + Votex.exe
  const targets = deliveryTargets({ root: ROOT, version }).filter((t) => !only || t.key === only);
  if (!targets.length) {
    console.error(`❌ Paket seçilemedi (--only ${only})`);
    process.exit(1);
  }

  console.log(`🎯 teslim kanıtı · sürüm ${version} · kanal ${channel}`);
  const results = [];
  for (const target of targets) results.push(await proveOne(target, { version, channel, keep }));
  printSummary(results);

  const reportDir = join(ROOT, "reports", "kurulum");
  mkdirSync(reportDir, { recursive: true });
  const out = join(reportDir, "kurulum-kanit.json");
  writeFileSync(
    out,
    JSON.stringify(
      {
        version,
        channel,
        generatedAt: new Date().toISOString(),
        results,
      },
      null,
      2
    )
  );
  console.log(`\n📝 kanıt dosyası: ${out}`);

  const failed = results.filter((r) => r.problems.length).length;
  if (failed) {
    console.error(`\n❌ Teslim kanıtı: ${failed}/${results.length} paket kırmızı`);
    process.exit(1);
  }
  console.log(`\n✅ Teslim kanıtı: ${results.length}/${results.length} paket kuruldu, çalıştırıldı, doğrulandı ve kaldırıldı (${version})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
