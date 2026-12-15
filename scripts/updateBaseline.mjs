#!/usr/bin/env node
/**
 * updateBaseline.mjs — ESKİ SÜRÜM İKİLİSİNİ KALICI SAKLA (güncelleme testinin tabanı).
 *
 * Sorun: 0.4.893 kanal ikilisi 0.4.894 yayınında üzerine yazıldı ve o sürümün
 * kurulum paketi hiç üretilmedi (`ship` hattı setup yazmaz). Böylece "0.4.893
 * kurulumundan yükselt" testi bir daha koşulamadı — eski ikili kayboldu.
 *
 * Çözüm: her yayınlanan ikili, sürüm adıyla KALICI bir tabana kopyalanır
 * (`KURULUM_PAKETLERI/BASELINE/<sürüm>/Votex.exe` + `baseline.json`). Sonraki
 * turlar yükseltme testini kurulum paketi aramadan, bu tabandan koşar.
 *
 * Kullanım:
 *   node scripts/updateBaseline.mjs pin --version 0.4.895 [--exe <yol>] [--note "…"]
 *   node scripts/updateBaseline.mjs list
 *   node scripts/updateBaseline.mjs verify --version 0.4.895
 *
 * `--exe` verilmezse kanal ikilisi (`publish_update.DEFAULT_CHANNEL_DIR`) alınır.
 */

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { VOTEX_FILE } from "./publish_update.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Tabandaki sikke dosyaları nerede durur (tek kaynak). */
export function baselineRoot(root = ROOT) {
  return path.join(root, "KURULUM_PAKETLERI", "BASELINE");
}

export function baselineDir(version, root = ROOT) {
  return path.join(baselineRoot(root), String(version ?? "").trim());
}

export function baselineExePath(version, root = ROOT) {
  return path.join(baselineDir(version, root), VOTEX_FILE);
}

export function baselineMetaPath(version, root = ROOT) {
  return path.join(baselineDir(version, root), "baseline.json");
}

export function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/** PE dosya sürümü (kaynak: VersionInfo.FileVersion). Okunamazsa "". */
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

/**
 * Sürümle ikilinin uyumu: dosya sürümü istenen sürüme eşit olmalı.
 * Uyuşmazsa taban YAZILMAZ — yanlış ikili "0.4.893 tabanı" diye saklanamaz.
 */
export function versionMatches(fileVersionText, version) {
  return String(fileVersionText ?? "").trim() === String(version ?? "").trim();
}

/**
 * Bir ikiliyi tabana sabitler.
 * @returns {{ok:boolean, dir:string, meta:object, problems:string[]}}
 */
export function pinBaseline({
  version,
  exe,
  note = "",
  root = ROOT,
  source = "",
  fileVersionOf = fileVersion,
} = {}) {
  const want = String(version ?? "").trim();
  const problems = [];
  if (!/^\d+\.\d+\.\d+$/.test(want)) problems.push(`geçersiz sürüm: "${want}"`);
  if (!exe || !existsSync(exe)) problems.push(`ikili yok: ${exe || "(boş)"}`);
  if (problems.length) return { ok: false, dir: baselineDir(want, root), meta: {}, problems };

  const actual = fileVersionOf(exe);
  if (!versionMatches(actual, want)) {
    problems.push(`dosya sürümü ${actual || "(okunamadı)"} ≠ ${want} — taban yazılmadı`);
    return { ok: false, dir: baselineDir(want, root), meta: {}, problems };
  }

  const dir = baselineDir(want, root);
  mkdirSync(dir, { recursive: true });
  const dest = baselineExePath(want, root);
  copyFileSync(exe, dest);
  const meta = {
    version: want,
    fileVersion: actual,
    sha256: sha256File(dest),
    bytes: statSync(dest).size,
    pinnedAt: new Date().toISOString(),
    source: source || exe,
    note,
  };
  writeFileSync(baselineMetaPath(want, root), `${JSON.stringify(meta, null, 2)}\n`, "utf8");
  return { ok: true, dir, meta, problems };
}

/**
 * Pin + hemen doğrula (yayın hattının kendi çağırdığı adım — 0.4.893 dersi).
 *
 * `pinBaseline` yazar; burada yazılan kopya diskten geri okunup iki şey ölçülür:
 *   1. kopyanın hash'i KAYNAK ikilinin hash'iyle aynı mı (yanlış dosya saklanmasın),
 *   2. `verifyBaseline` sağlam diyor mu (hash, dosya sürümü, dosya var).
 * @returns {{ok:boolean, dir:string, meta:object, problems:string[]}}
 */
export function pinAndVerifyBaseline({
  version,
  exe,
  note = "",
  root = ROOT,
  source = "",
  fileVersionOf = fileVersion,
} = {}) {
  const pin = pinBaseline({ version, exe, note, root, source, fileVersionOf });
  if (!pin.ok) return pin;
  const problems = [];
  const sourceHash = sha256File(exe);
  if (pin.meta.sha256 !== sourceHash) {
    problems.push(
      `taban hash'i kaynak ikiliyle aynı değil: ${String(pin.meta.sha256).slice(0, 16)}… ≠ ${sourceHash.slice(0, 16)}… — taban GÜVENİLİR DEĞİL`
    );
  }
  const verified = verifyBaseline(version, root, { fileVersionOf });
  problems.push(...verified.problems);
  return { ...pin, ok: problems.length === 0, problems };
}

/** Tabanın kaydı (yoksa null). */
export function readBaseline(version, root = ROOT) {
  try {
    const meta = JSON.parse(readFileSync(baselineMetaPath(version, root), "utf8"));
    const exe = baselineExePath(version, root);
    return { ...meta, exe, exists: existsSync(exe) };
  } catch {
    return null;
  }
}

/** Kayıtlı tabanlar (sürüme göre artan). */
export function listBaselines(root = ROOT) {
  let names = [];
  try {
    names = readdirSync(baselineRoot(root), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
  return names
    .map((name) => readBaseline(name, root))
    .filter(Boolean)
    .sort((a, b) => String(a.version).localeCompare(String(b.version), undefined, { numeric: true }));
}

/**
 * Tabanın hâlâ sağlam olduğunu ölçer: dosya var, hash kayıtla aynı, sürüm aynı.
 * @returns {{ok:boolean, problems:string[]}}
 */
export function verifyBaseline(version, root = ROOT, { fileVersionOf = fileVersion } = {}) {
  const meta = readBaseline(version, root);
  if (!meta) return { ok: false, problems: [`taban kaydı yok: ${version}`] };
  const problems = [];
  if (!meta.exists) problems.push(`ikili yok: ${meta.exe}`);
  else {
    const hash = sha256File(meta.exe);
    if (hash !== meta.sha256) problems.push(`hash değişmiş: ${hash.slice(0, 16)}… ≠ ${String(meta.sha256).slice(0, 16)}…`);
    const actual = fileVersionOf(meta.exe);
    if (actual !== meta.fileVersion) problems.push(`dosya sürümü ${actual || "(okunamadı)"} ≠ ${meta.fileVersion}`);
  }
  return { ok: problems.length === 0, problems };
}

function main() {
  const argv = process.argv.slice(2);
  const command = argv[0] || "list";
  const value = (name) => {
    const at = argv.indexOf(name);
    return at >= 0 ? argv[at + 1] ?? "" : "";
  };
  if (command === "list") {
    const rows = listBaselines();
    if (!rows.length) {
      console.log("kayıtlı taban yok — pin: node scripts/updateBaseline.mjs pin --version <sürüm>");
      return;
    }
    for (const row of rows) console.log(`${row.version}  ${row.sha256.slice(0, 16)}…  ${row.fileVersion}  ${row.exe}`);
    return;
  }
  if (command === "verify") {
    const version = value("--version");
    const result = verifyBaseline(version);
    console.log(result.ok ? `✅ ${version} tabanı sağlam` : `❌ ${version} tabanı bozuk: ${result.problems.join(" · ")}`);
    process.exit(result.ok ? 0 : 1);
  }
  if (command === "pin") {
    const version = value("--version");
    const exe = value("--exe");
    const note = value("--note");
    const result = pinAndVerifyBaseline({ version, exe, note });
    if (!result.ok) {
      console.error(`❌ taban yazılmadı/doğrulanmadı: ${result.problems.join(" · ")}`);
      process.exit(1);
    }
    console.log(`✅ ${version} tabanı yazıldı ve doğrulandı: ${result.meta.sha256} · ${result.meta.bytes} B · ${result.dir}`);
    return;
  }
  console.error("Kullanım: node scripts/updateBaseline.mjs pin --version <sürüm> [--exe <yol>] [--note \"…\"]");
  console.error("         node scripts/updateBaseline.mjs list · verify --version <sürüm>");
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
