#!/usr/bin/env node
/**
 * updatePostflight.mjs — güncelleme hattını GERÇEK updater kopyalama yolundan
 * geçirir ve kanıtı rapora yazar.
 *
 * Varsayılanlar ELE GÖMÜLÜ DEĞİLDİR (eskiden 0.4.562 → 0.4.563'e sabitti ve
 * sürüm ilerledikçe bayatladı): `--to` kanal `manifest.json` sürümüdür, `--from`
 * `KURULUM_PAKETLERI/` içindeki o sürümden ESKİ EN YENİ setup'tır. Tek komut:
 * `npm run test:update-postflight`.
 *
 * Neden izole hedef: canlı `apply_suite_update` uygulamayı kapatıp kendi exe'sini
 * değiştirir. Postflight bunu kullanıcı kurulumunda yapmaz; eski setup'ı
 * SMOKETEST kapılarıyla geçici klasöre kurar, `Votex.exe`yı ayrı bir hedefe
 * kopyalar ve `update_apply_probe` ile `updater::apply_update_at`ı çağırır.
 * Kopyalama adımları, batch ve hedef dosya üretimi canlı yolla aynıdır.
 *
 * Doğrulananlar:
 *   - kanal manifesti ve hedef binary hash'i,
 *   - eski binary → yeni binary hash değişimi,
 *   - hedef binary dosya sürümü (kanal sürümü),
 *   - uygulamanın güncelleme ekranı `update_probe` ile "Güncel (<hedef>)",
 *   - kayıt klasörü ve ayarların uygulama kopyalanırken değişmemesi.
 *
 * UYGULAMA PENCERESİ AÇILMAZ; GUI onayı ve ikinci açılış bu betiğin kapsamı
 * dışındadır ve raporda ayrıca "yapılmadı" olarak yazılır.
 *
 * Kullanım:
 *   node scripts/updatePostflight.mjs
 *   node scripts/updatePostflight.mjs --keep
 *   node scripts/updatePostflight.mjs --from 0.4.822 --to 0.4.846
 * Çıktı: reports/guncelleme/<hedef sürüm>-postflight.md
 */

import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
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
import { listBaselines, readBaseline } from "./updateBaseline.mjs";
import {
  UI_PAYLOAD_NEEDLES,
  binaryHasText,
  recordedAssetsFor,
  uiPayloadAssets,
  uiPayloadGate,
} from "./uiPayloadAssets.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/**
 * Kanıt dosyası HEDEF sürümden türer: sabit ad her koşumda önceki raporun üzerine
 * yazıyordu (0.4.822 koşumu 0.4.563 kanıtını sildi — geri alındı).
 */
export function reportPathFor(version) {
  return path.join(ROOT, "reports", "guncelleme", `${version}-postflight.md`);
}

const SETUP_DIR = "KURULUM_PAKETLERI";
const SETUP_FILE = /^Votex_(\d+\.\d+\.\d+)_Kurulum\.exe$/i;

/** `Votex_<sürüm>_Kurulum.exe` adlarından sürümleri çıkarır (diğer dosyalar yok sayılır). */
export function setupVersions(names) {
  const versions = [];
  for (const name of names) {
    const match = SETUP_FILE.exec(String(name));
    if (match) versions.push(match[1]);
  }
  return versions;
}

function compareVersions(a, b) {
  const pa = String(a).split(".").map((part) => Number(part) || 0);
  const pb = String(b).split(".").map((part) => Number(part) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

/**
 * Varsayılan sürüm çifti: `to` kanal sürümü, `from` kanaldan ESKİ en yeni setup.
 * Eski setup yoksa `from` boş kalır ve koşum "eski setup yok" diye BAŞARISIZ olur
 * (uydurma sürümle ölçüm yapılmaz).
 */
export function pickDefaultVersions(versions, channelVersion) {
  const older = versions
    .filter((version) => compareVersions(version, channelVersion) < 0)
    .sort(compareVersions);
  return { from: older.length ? older[older.length - 1] : "", to: String(channelVersion || "") };
}

/** Depodaki gerçek setup listesi + kanal manifesti ile varsayılanları seçer. */
export function defaultVersions({ channel = ROOT } = {}) {
  const manifest = JSON.parse(readFileSync(path.join(channel, "manifest.json"), "utf8"));
  let names = [];
  try {
    names = readdirSync(path.join(ROOT, SETUP_DIR));
  } catch {
    names = [];
  }
  return pickDefaultVersions(setupVersions(names), manifest.version);
}
const APPDATA = process.env.APPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Roaming");
const RECORDINGS = path.join(APPDATA, "Votex", "recordings");
const SETTINGS = path.join(APPDATA, "Votex", "settings.json");

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const fmt = (value) => value === null || value === undefined ? "—" : String(value);

/**
 * ARAYÜZ PAKETİ KAPISI — ayrıntı `scripts/uiPayloadAssets.mjs` (tek kaynak).
 *
 * Kanıt ikilinin KENDİ derleme kaydından gelir (`<ikili>.assets.json`,
 * `snapshot_app_binary` yazar): Vite varlık adları derleme başına değişebildiği
 * için CANLI `dist` adları kullanılmaz — bayat ad listesi yanlış kırmızı/yeşil
 * üretirdi.
 */
export { UI_PAYLOAD_NEEDLES, binaryHasText, uiPayloadAssets, uiPayloadGate }; // eslint-disable-line no-unused-vars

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

/** Parmak izi karşılaştırmasında okunan alanlar (`SourceInfo`, ikinci liste yok). */
export const SOURCE_FIELDS = ["gitSha", "branch", "dirty", "dirtyCount"];

/** Kaynak parmak izini karşılaştırılabilir biçime indirger; `gitSha` boşsa yok sayılır. */
export function normaliseSource(source) {
  if (!source || typeof source !== "object") return null;
  const gitSha = String(source.gitSha ?? "").trim();
  if (!gitSha) return null;
  const dirtyCount = Number(source.dirtyCount);
  return {
    gitSha,
    branch: String(source.branch ?? "").trim(),
    dirty: source.dirty === true,
    dirtyCount: Number.isFinite(dirtyCount) ? dirtyCount : 0,
  };
}

/**
 * KURULU parmak izi (`build_meta.json → source`) kanal manifestininkiyle aynı mı?
 *
 * Kapı UYDURMAZ: iki taraftan biri parmak izsizse "aynı" DENMEZ; gerekçe
 * `problems`a yazılır. `dirtyFiles` gibi taşınmayan alanlar karşılaştırmaya
 * girmez (build_meta yalnız dört alanı taşır).
 */
export function compareSourceFingerprint(installed, manifest) {
  const a = normaliseSource(installed);
  const b = normaliseSource(manifest);
  const problems = [];
  const fields = [];
  if (!a && !b) problems.push("iki tarafta da kaynak parmak izi yok — kapı ölçülemedi");
  else if (!a) problems.push("kurulu build_meta.json'da kaynak parmak izi yok — kapı ölçülemedi");
  else if (!b) problems.push("kanal manifestinde kaynak parmak izi yok — kapı ölçülemedi");
  if (a && b) {
    for (const key of SOURCE_FIELDS) {
      const same = a[key] === b[key];
      fields.push({ key, installed: a[key], manifest: b[key], same });
      if (!same) {
        problems.push(`${key}: kurulu ${JSON.stringify(a[key])} ≠ kanal ${JSON.stringify(b[key])}`);
      }
    }
  }
  return { ok: problems.length === 0, installed: a, manifest: b, fields, problems };
}

/** `build_meta.json`tan `source`u okur; dosya yok/bozuksa `source: null` + gerekçe. */
export function readBuildMetaSource(file) {
  try {
    if (!existsSync(file)) return { source: null, error: "dosya yok" };
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return { source: parsed?.source ?? null, error: "" };
  } catch {
    return { source: null, error: "okunamadı/bozuk" };
  }
}

/** Raporda tek satır: tam SHA taşınır, kısaltma türetilmez. */
export function sourceLine(source) {
  const s = normaliseSource(source);
  if (!s) return "— (parmak izi yok)";
  return `\`${s.gitSha}\` · dal \`${s.branch || "?"}\` · ${s.dirty ? "KİRLİ" : "temiz"} · ${s.dirtyCount} dosya`;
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

/**
 * `--from-baseline auto`: kanaldan ESKİ en yeni kalıcı tabanı seçer.
 * Sabit sürüm yazılmaz (bayat sabit 0.4.562 vakası tekrarlanmasın).
 */
export function pickBaselineVersion(rows = [], channelVersion = "") {
  const older = (Array.isArray(rows) ? rows : [])
    .filter((row) => compareVersions(row.version, channelVersion) < 0)
    .sort((a, b) => compareVersions(a.version, b.version));
  return older.length ? older[older.length - 1].version : "";
}

/**
 * KANAL İNDİRMESİ (izole): güncellemenin okuyacağı dosyaları ayrı bir klasöre
 * kopyalar — "indirme" adımı böylece gerçek dosya kopyasıyla sınanır, kanal
 * klasörünün kendisi değişmez.
 *
 * Yalnız manifestin bildirdiği dosyalar + manifest/OKU.txt (ve varsa DTA yükü)
 * kopyalanır; depo kökü kanal olduğu için "tüm klasörü kopyala" yanlış olurdu.
 */
export function stageDownloadCopy({ channel, manifest, dest }) {
  mkdirSync(dest, { recursive: true });
  const files = new Set(["manifest.json", "OKU.txt"]);
  for (const value of Object.values(manifest?.files || {})) {
    if (typeof value === "string" && value.trim()) files.add(value.trim());
  }
  for (const name of files) {
    const src = path.join(channel, name);
    if (!existsSync(src)) continue;
    const out = path.join(dest, name);
    mkdirSync(path.dirname(out), { recursive: true });
    copyFileSync(src, out);
  }
  const dtaDir = String(manifest?.dtaUi?.dir || "").trim();
  const dtaSrc = dtaDir ? path.join(channel, dtaDir) : "";
  if (dtaSrc && existsSync(dtaSrc)) cpSync(dtaSrc, path.join(dest, dtaDir), { recursive: true });
  return dest;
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

/** Sondanın okuduğu kaynakların en yeni yazma zamanı (bayat ikili kapısı). */
function newestProbeSourceMtime(binName) {
  let newest = 0;
  for (const rel of ["src-tauri/src/updater.rs", `src-tauri/src/bin/${binName}.rs`]) {
    try {
      newest = Math.max(newest, statSync(path.join(ROOT, rel)).mtimeMs);
    } catch {
      /* kaynak yoksa kapı kurulmaz */
    }
  }
  return newest;
}

export function ensureProbe(exeName, binName) {
  const names = process.platform === "win32" ? [`${exeName}.exe`] : [exeName];
  // EN YENİ ikili kullanılır: eski bir release sondası yeni yardımcı betiği
  // taşımaz (0.4.846'da ölçüldü: release 00:47, düzeltme 01:14 — eski sonda
  // yeniden açılışı düşürüyordu). Kaynak ikiliden yeniyse yeniden derlenir.
  const candidates = [];
  for (const profile of ["release", "debug"]) {
    for (const name of names) {
      const existing = path.join(ROOT, "target", profile, name);
      if (existsSync(existing)) candidates.push({ file: existing, mtime: statSync(existing).mtimeMs });
    }
  }
  candidates.sort((a, b) => b.mtime - a.mtime);
  const sourceMtime = newestProbeSourceMtime(binName);
  if (candidates.length && candidates[0].mtime >= sourceMtime) return candidates[0].file;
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
 * `from`/`to` verilmezse kanal manifesti ve depodaki setup listesi kullanılır.
 */
export function runUpdatePostflight({
  from,
  to,
  channel = ROOT,
  keep = false,
  baseline = null,
} = {}) {
  const manifestPath = path.join(channel, "manifest.json");
  const channelExe = path.join(channel, "Votex.exe");
  const channelManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const picked = defaultVersions({ channel });
  from = from || picked.from;
  to = to || picked.to;
  const setup = path.join(ROOT, SETUP_DIR, `Votex_${from}_Kurulum.exe`);
  // Kısa kök: Inno'daki derin Python site-packages yolu 260 karakteri aşarsa
  // kurulum MoveFile code 3 ile geri alınır (ölçüldü). Uzun açıklayıcı ad,
  // gerçek kurulum hatası gibi görünen bu yapay sınırı tetikliyordu.
  const workDir = mkdtempSync(path.join(tmpdir(), "vxpf-"));
  const downloadDir = path.join(workDir, "kanal-indirme");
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
  lines.push(baseline ? `- Eski taban: \`${baseline.exe}\`` : `- Eski setup: \`${setup}\``);
  if (channelManifest.version !== to) problems.push(`kanal sürümü ${channelManifest.version} ≠ ${to}`);
  if (!from) problems.push(`eski sürüm yok: ${SETUP_DIR} içinde kanal sürümünden (${to}) eski kurulum paketi de kalıcı taban da bulunamadı`);
  else if (!baseline && !existsSync(setup)) problems.push(`eski setup yok: ${setup}`);
  if (baseline && !existsSync(baseline.exe)) problems.push(`taban ikilisi yok: ${baseline.exe}`);
  if (baseline && baseline.sha256 && existsSync(baseline.exe) && sha256File(baseline.exe) !== baseline.sha256) {
    problems.push("taban ikilisi kayıttaki hash ile aynı değil — yeniden pin edin");
  }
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
  let sourceCheck = null;
  let payloadSummary = "ölçülmedi";
  let negSummary = "ölçülmedi";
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
      lines.push("## Kanal indirmesi (izole kopya)");
      lines.push("");
      stageDownloadCopy({ channel, manifest: channelManifest, dest: downloadDir });
      const downloadedExe = path.join(downloadDir, String(channelManifest?.files?.votex || "Votex.exe"));
      const downloadHash = existsSync(downloadedExe) ? sha256File(downloadedExe) : "";
      const buildExe = path.join(ROOT, "target", "release", "votex-elic.exe");
      const buildHash = existsSync(buildExe) ? sha256File(buildExe) : "";
      lines.push(`- İndirilen ikili: \`${downloadedExe}\``);
      lines.push(`- İndirilen SHA-256: \`${downloadHash || "(yok)"}\``);
      lines.push(`- Derleme SHA-256: \`${buildHash || "(yok)"}\``);
      lines.push(`- Kanal klasörü SHA-256: \`${existsSync(channelExe) ? sha256File(channelExe) : "(yok)"}\``);
      if (!downloadedExe || !downloadHash) problems.push("indirilen ikili yok");
      else if (!buildHash) problems.push("derleme ikilisi yok (target/release/votex-elic.exe) — indirme karşılaştırılamadı");
      else if (downloadHash !== buildHash) problems.push("indirilen ikili bu turun derlemesi değil");

      lines.push("");
      lines.push(baseline ? "## Eski sürüm — kalıcı taban (izole)" : "## Eski kurulum (izole)");
      lines.push("");
      if (baseline) {
        // KALICI TABAN: eski ikili kurulum paketi olmadan da yükseltme ölçülür
        // (`scripts/updateBaseline.mjs` pin). Kurulum pakiti yoksa tek yol budur.
        old = { ok: true, problems: [], exe: baseline.exe, ms: 0, dir: "", log: "", timedOut: false };
        lines.push(`- Taban sürümü: **${from}** · kaynak: \`${baseline.exe}\``);
      } else {
        old = runOldInstaller({ setup, workDir, version: from });
      }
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
          "--dir", downloadDir,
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

      // KURULU kaynak parmak izi: güncelleme `build_meta.json`u manifestin
      // `source`uyla tazeler (`updater::stage_build_meta`). Dosya kanalın
      // kaynağını taşımıyorsa "güncelleme doğru koddan geldi" DENMEZ.
      const buildMetaPath = path.join(target, "build_meta.json");
      const buildMeta = readBuildMetaSource(buildMetaPath);
      sourceCheck = compareSourceFingerprint(buildMeta.source, channelManifest.source);
      lines.push("");
      lines.push("## Kurulu kaynak parmak izi");
      lines.push("");
      lines.push(`- Dosya: \`${buildMetaPath}\`${buildMeta.error ? ` — **${buildMeta.error}**` : ""}`);
      lines.push(`- Kurulu kaynak: ${sourceLine(buildMeta.source)}`);
      lines.push(`- Kanal manifest kaynağı: ${sourceLine(channelManifest.source)}`);
      lines.push(`- Karşılaştırma: **${sourceCheck.ok ? "AYNI" : "FARKLI / ÖLÇÜLEMEDİ"}**`);
      for (const field of sourceCheck.fields) {
        lines.push(`  - ${field.key}: \`${JSON.stringify(field.installed)}\` ↔ \`${JSON.stringify(field.manifest)}\``);
      }
      if (!sourceCheck.ok) {
        for (const problem of sourceCheck.problems) problems.push(`kurulu kaynak: ${problem}`);
      }
    }

    if (!problems.length) {
      lines.push("");
      lines.push("## Arayüz paketi — yeni plan kodu");
      lines.push("");
      // Varlık adları DERLEMENİN KENDİ kaydından gelir (`snapshot_app_binary`
      // ikiliyle aynı anda yazar). Canlı `dist` adları derleme başına değiştiği
      // için kullanılmaz; kayıt ikilinin hash'iyle eşleşmezse kapı ÖLÇÜLEMEZ.
      const buildExe = path.join(ROOT, "target", "release", "votex-elic.exe");
      const buildRecord = recordedAssetsFor(buildExe);
      const payload = buildRecord?.assets || [];
      lines.push(`- Aranan izler: ${UI_PAYLOAD_NEEDLES.map((needle) => `\`${needle}\``).join(" · ")}`);
      lines.push(
        `- Derleme kaydı: \`${buildExe.replace(/\.exe$/i, ".assets.json")}\`` +
          ` ${buildRecord ? `· ${payload.length} varlık` : "**YOK/BAYAT**"}`,
      );
      if (!buildRecord) {
        problems.push("arayüz kaydı yok ya da derleme ikilisiyle eşleşmiyor — `npm run build:binary` ile yeniden derleyin");
      }
      if (!payload.length) {
        lines.push("- Sonuç: **YOK** — bu derlemenin arayüzünde yeni plan kodu yok");
        problems.push("derleme kaydında yeni plan kodunu taşıyan varlık yok (dist bayat mı?)");
      }
      let payloadOk = payload.length > 0;
      for (const asset of payload) {
        const inNew = binaryHasText(targetExe, asset.name);
        const inOld = old?.exe ? binaryHasText(old.exe, asset.name) : false;
        const inChannel = binaryHasText(channelExe, asset.name);
        lines.push(
          `- \`${asset.name}\` (${asset.needles.join(", ")}): hedef **${inNew ? "VAR" : "YOK"}**` +
            ` · eski ${inOld ? "VAR (ayırt etmiyor)" : "yok"} · kanal ${inChannel ? "VAR" : "YOK"}`,
        );
        if (!inNew) problems.push(`hedef ikili ${asset.name} varlığını taşımıyor — yeni plan kodu ikilide yok`);
        if (old?.exe && inOld) problems.push(`eski ikili de ${asset.name} taşıyor — kapı eski/yeni ayırt etmiyor`);
        if (!inChannel) problems.push(`kanal ikilisi ${asset.name} taşımıyor`);
        if (!inNew || !inChannel || inOld) payloadOk = false;
      }
      payloadSummary = payloadOk
        ? `GEÇTİ — ${payload.length} varlık hedef ikilide, eski ikilde yok`
        : "BAŞARISIZ / ÖLÇÜLEMEDİ";

      // NEGATİF KONTROL: aynı kapı ESKİ ikilide KIRMIZI olmalı. Yeşil çıkarsa
      // "eski/yeni ayırt etmiyor" demektir — kanıt sayılmaz.
      if (old?.exe) {
        const control = uiPayloadGate({ exe: old.exe, assets: payload });
        lines.push(
          `- Negatif kontrol (eski ikili \`${path.basename(old.exe)}\`): **${control.ok ? "YEŞİL — KAPI AYIRT ETMİYOR" : "KIRMIZI ✓"}**` +
            ` (${control.missing.length}/${payload.length} varlık eski ikilde yok)`,
        );
        negSummary = control.ok
          ? "YEŞİL — KAPI AYIRT ETMİYOR"
          : `KIRMIZI ✓ (${control.missing.length}/${payload.length} varlık eski ikilde yok)`;
        if (control.ok) problems.push("negatif kontrol yeşil — arayüz kapısı eski/yeni ayırt etmiyor");
      } else {
        negSummary = "ölçülmedi (eski ikili yok)";
      }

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
  lines.push(
    `- Kurulu kaynak parmak izi: **${sourceCheck ? (sourceCheck.ok ? "KANAL İLE AYNI" : "FARKLI / ÖLÇÜLEMEDİ") : "ölçülmedi"}**`,
  );
  lines.push(
    `- Arayüz paketi (yeni plan kodu): **${payloadSummary}**`,
  );
  lines.push(
    `- Negatif kontrol (eski ikili aynı kapıda): **${negSummary}**`,
  );
  lines.push("- **Yapılmayanlar:** GUI onayı, uygulama penceresinin ikinci açılışı ve kullanıcı ayarlarının uygulama içi ekrandan kontrolü. Bu postflight gerçek updater kopyalama yolunu izole hedefte çalıştırır; canlı kurulumu değiştirmez.");
  if (problems.length) {
    lines.push("");
    lines.push("### Sorunlar");
    for (const problem of problems) lines.push(`- ${problem}`);
  }
  lines.push("");
  lines.push(`Çalışma klasörü: ${keep ? `\`${workDir}\`` : "(temizlendi)"}`);

  const reportPath = reportPathFor(targetVersion || to);
  mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${lines.join("\n")}\n`);
  for (const line of lines) console.log(line);
  return {
    ok: problems.length === 0,
    problems,
    reportPath,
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
  let from = "";
  let to = "";
  let keep = false;
  let baselineVersion = "";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--from") from = argv[++i] ?? from;
    else if (argv[i] === "--from-baseline") {
      // Değer verilmezse ya da bir bayrak gelirse: kanaldan eski en yeni taban.
      const next = argv[i + 1] ?? "";
      baselineVersion = next && !next.startsWith("-") ? argv[++i] : "auto";
    }
    else if (argv[i] === "--to") to = argv[++i] ?? to;
    else if (argv[i] === "--keep") keep = true;
    else if (argv[i] === "-h" || argv[i] === "--help") {
      const picked = defaultVersions();
      console.log(`Kullanım: node scripts/updatePostflight.mjs [--from ${picked.from || "<sürüm>"} | --from-baseline <sürüm>] [--to ${picked.to}] [--keep]`);
      console.log("Varsayılanlar kanal manifestinden gelir; npm run test:update-postflight aynı yolu koşar.");
      process.exit(0);
    }
  }
  // KALICI TABAN: `--from-baseline <sürüm>` kurulum pakiti aramaz; eski ikili
  // `scripts/updateBaseline.mjs` ile sabitlenmiş kopyadan gelir. Böylece eski
  // sürümün setup'ı silinse de yükseltme testi her turda koşulabilir.
  let baseline = null;
  if (baselineVersion === "auto") {
    const channelVersion = to || JSON.parse(readFileSync(path.join(ROOT, "manifest.json"), "utf8")).version;
    const picked = pickBaselineVersion(listBaselines(), channelVersion);
    if (!picked) {
      console.error("❌ kanaldan eski kayıtlı taban yok — pin: node scripts/updateBaseline.mjs pin --version <sürüm>");
      process.exit(1);
    }
    console.log(`[postflight] otomatik taban: ${picked}`);
    baselineVersion = picked;
  }
  if (baselineVersion) {
    const pinned = readBaseline(baselineVersion);
    if (!pinned || !pinned.exists) {
      console.error(`❌ kalıcı taban yok: ${baselineVersion} — pin: node scripts/updateBaseline.mjs pin --version ${baselineVersion}`);
      process.exit(1);
    }
    baseline = pinned;
    from = from || pinned.version;
  }
  const result = runUpdatePostflight({ from, to, keep, baseline });
  if (!result.ok) process.exit(1);
}
