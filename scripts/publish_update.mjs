#!/usr/bin/env node
/**
 * publish_update.mjs — sürüm notlarını güncelleme KANALINA yayınlar.
 *
 * Kanal sözleşmesi (src-tauri/src/updater.rs):
 *   UpdatePackage/
 *     manifest.json    ← sürüm + notlar + dosya adları; uygulamanın
 *                        "SİSTEM > Güncelleme" ekranı TAM OLARAK buradan okur
 *     Votex.exe        ← paket binary'si (manifest.files.votex)
 *     VotexProb.exe    ← opsiyonel (VPE; verilmezse kanaldaki kopya korunur)
 *     DTA-UI/          ← DTA Python arayüz kaynağı (manifest.dtaUi.files +
 *                        dosya başına sha256); SİSTEM > Güncelleme bunu da
 *                        kurar, yani arayüz değişikiliği setup istemez.
 *                        Runtime/wheel/config taşınmaz; requirements
 *                        değiştiyse yayın DURUR (setup gerekir).
 *
 * Kullanım:
 *   node scripts/publish_update.mjs                     # varsayılan kanal klasörü
 *   node scripts/publish_update.mjs --dry-run           # yalnız manifesti bas, yazma
 *   node scripts/publish_update.mjs --dir "D:\\USB\\UpdatePackage"
 *   node scripts/publish_update.mjs --exe target/release/votex-elic.exe
 *   node scripts/publish_update.mjs --vpe target/release/VotexProb.exe --vpe-version <motor sürümü>
 *
 * Sürüm notları TEK kaynaktan gelir: CHANGELOG.md ilgili sürüm bölümü
 * (alt başlık + maddeler). Bölüm yoksa ya da not boşsa YAYIN YAPILMAZ —
 * 0.4.303'te notsuz manifest yayınlandığı için güncelleme ekranı boştu;
 * kapı bu yüzden burada durur, release betiğine kopyalanmaz.
 */

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { fingerprintLine, sourceFingerprint } from "./sourceFingerprint.mjs";
import {
  DTA_UI_DIR,
  assertDtaDepsUnchanged,
  dtaUiManifest,
  dtaUiSummary,
  planDtaUi,
  writeDtaUiPayload,
} from "./dtaUiPayload.mjs";

const ROOT = join(import.meta.dirname, "..");

/**
 * Kanal klasörü — TEK kaynak (bu betik + `scripts/release.mjs` okur).
 * Operatör isteğiyle depo dışına taşındı: yeni güncelleme dosyası
 * (`manifest.json` + `Votex.exe`) artık `D:\votex_Artemis` klasöründe üretilir,
 * depo içindeki `modules/dft_packager/dist/UpdatePackage` varsayılan değildir.
 * Depo içi yol istenirse `--dir` ile açıkça verilir; ikinci bir varsayılan yazma.
 */
export const DEFAULT_CHANNEL_DIR = "D:\\votex_Artemis";

/** Sürücü harfli / UNC / POSIX kök → mutlak yol; değilse depo köküne göre. */
const ABSOLUTE_PATH = /^([A-Za-z]:[\\/]|\\\\|\/)/;

/**
 * Kanal klasörünün MUTLAK yolu. Mutlak yol OLDUĞU GİBİ döner (yeniden
 * çözülmez: `path.resolve` platforma bağlıdır ve `D:\…` yolunu POSIX'te
 * bozar); göreli yol depo köküne eklenir.
 */
export function resolveChannelDir(dir = DEFAULT_CHANNEL_DIR, root = ROOT) {
  const text = String(dir ?? "").trim();
  if (!text) return root;
  return ABSOLUTE_PATH.test(text) ? text : resolve(root, text);
}
export const DEFAULT_EXE = "target/release/votex-elic.exe";
export const VOTEX_FILE = "Votex.exe";
export const VPE_FILE = "VotexProb.exe";

/**
 * Motorun sürümü TEK kaynaktan: `votex-prob/src/schema.rs` → `ENGINE_VERSION`.
 * İkinci bir sürüm yazma — kanal manifesti (`vpeVersion`) ile motorun `/health`
 * yanıtı aynı sabitten türemeli, yoksa "kanaldaki motor hangi sürüm?" sorusu
 * iki ayrı cevap alır.
 */
export function engineVersionFromSchema(source) {
  const m = /ENGINE_VERSION:\s*&str\s*=\s*"([^"]+)"/.exec(String(source ?? ""));
  return m ? m[1] : "";
}

/**
 * VPE yayın kararı (saf — birim testlenir): kanal motordan bahsediyorsa
 * gerçekten taşımalı.
 *
 * Eski davranış sessiz bir yalan üretiyordu: `buildUpdateManifest` her zaman
 * `files.vpe = "VotexProb.exe"` yazıyor, ama yayın adımı `--vpe` ALMADIĞI için
 * kanalda motor dosyası hiç yoktu. Güncelleme motoru taşımıyor, kurulu eski
 * motor (sürümsüz `200 OK` yazan) sahada kalıyor ve HUD çipi yalnız istemci
 * toleransı sayesinde yeşil görünüyordu (0.4.796'da ölçüldü).
 */
export function vpePublishPlan({ vpe = null, channelHasFile = false, skip = false } = {}) {
  if (skip) {
    return { ok: true, mode: "skip", vpeFile: "", message: "--no-vpe: kanal motor taşımıyor (bilinçli)" };
  }
  if (vpe) return { ok: true, mode: "new", vpeFile: VPE_FILE, message: "yeni motor kopyalanıyor" };
  if (channelHasFile) {
    return { ok: true, mode: "keep", vpeFile: VPE_FILE, message: "kanaldaki kopya korunuyor" };
  }
  return {
    ok: false,
    mode: "missing",
    vpeFile: "",
    message:
      "kanalda VotexProb.exe YOK ve --vpe verilmedi — manifest motoru taşıdığını "
      + "söylerken dosya bulunmazdı, güncelleme eski motoru bırakırdı. "
      + "--vpe <binary> verin ya da --no-vpe ile bilinçli atlayın.",
  };
}

const TR_MONTHS = {
  ocak: 1,
  şubat: 2,
  mart: 3,
  nisan: 4,
  mayıs: 5,
  haziran: 6,
  temmuz: 7,
  ağustos: 8,
  eylül: 9,
  ekim: 10,
  kasım: 11,
  aralık: 12,
};

/* ── Saf dönüştürücüler (birim testlenirler) ─────────────── */

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * CHANGELOG.md içinden sürüm bölümünü çıkarır (bir sonraki `##` başlığına kadar).
 * @returns {{heading:string, dateText:string, title:string, bullets:string[]}|null}
 */
export function parseChangelogSection(content, version) {
  const lines = String(content ?? "").split(/\r?\n/);
  const head = new RegExp(`^##\\s+${escapeRe(version)}(\\s|$)`);
  const start = lines.findIndex((l) => head.test(l.trim()));
  if (start < 0) return null;

  const heading = lines[start].trim();
  const dash = heading.indexOf("—");
  const dateText = dash >= 0 ? heading.slice(dash + 1).trim() : "";

  const title = [];
  const bullets = [];
  for (let i = start + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (/^##\s/.test(raw.trim())) break;
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[-•]\s+(.*)$/.exec(line);
    if (bullet) bullets.push(bullet[1].trim());
    else if (/^###\s+/.test(line)) title.push(line.replace(/^###\s+/, "").trim());
    else if (bullets.length) bullets[bullets.length - 1] += ` ${line}`;
    else if (title.length) title[title.length - 1] += ` ${line}`;
  }
  return { heading, dateText, title: title.join(" ").trim(), bullets };
}

/** Manifest notları: alt başlık (varsa) + maddeler, yazıldığı sırayla. */
export function manifestNotes(section) {
  if (!section) return [];
  return [...(section.title ? [section.title] : []), ...section.bullets];
}

/** "16 Ekim 2026" → "2026-10-16" · okunamıyorsa "" (tarih uydurulmaz). */
export function releaseDateIso(dateText) {
  const m = /(\d{1,2})\s+([^\s]+)\s+(\d{4})/.exec(String(dateText ?? "").trim());
  if (!m) return "";
  const month = TR_MONTHS[m[2].toLocaleLowerCase("tr")];
  if (!month) return "";
  return `${m[3]}-${String(month).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
}

/**
 * Kanal manifesti (updater.rs `UpdateManifest` alan adlarıyla birebir).
 * Not yoksa hata atar: notsuz yayın, ekranı boş bırakır.
 */
export function buildUpdateManifest({
  version,
  changelog,
  vpeVersion = "",
  product = "votex-suite",
  votexFile = VOTEX_FILE,
  vpeFile = VPE_FILE,
  schemaVersion = 1,
  source = null,
} = {}) {
  const section = parseChangelogSection(changelog, version);
  if (!section) throw new Error(`CHANGELOG.md'de ${version} bölümü yok — manifest yayınlanmadı`);
  const notes = manifestNotes(section);
  if (!notes.length) {
    throw new Error(`${version} bölümünde sürüm notu yok — manifest yayınlanmadı (ekran boş kalırdı)`);
  }
  const manifest = {
    schemaVersion,
    product,
    version,
    votexVersion: version,
    vpeVersion: vpeVersion || "",
    releasedAt: releaseDateIso(section.dateText),
    notes,
    files: { votex: votexFile, vpe: vpeFile },
  };
  // Kaynak parmak izi (git SHA + kirli ağaç): "bu paket hangi kodu içeriyor?"
  // sorusu mtime/hash tahminine kalmadan manifestten okunur.
  if (source) manifest.source = source;
  return manifest;
}

/** package.json ↔ Cargo.toml ↔ tauri.conf.json sürümü aynı mı? */
export function assertVersionsAligned({ pkgVersion, cargoToml, tauriConf }) {
  const cargo = /\[package\][\s\S]*?\nversion = "([^"]+)"/.exec(String(cargoToml ?? ""))?.[1] ?? "";
  const tauri = /"version":\s*"([^"]+)"/.exec(String(tauriConf ?? ""))?.[1] ?? "";
  const bad = [];
  if (cargo !== pkgVersion) bad.push(`src-tauri/Cargo.toml: ${cargo || "(okunamadı)"}`);
  if (tauri !== pkgVersion) bad.push(`src-tauri/tauri.conf.json: ${tauri || "(okunamadı)"}`);
  if (bad.length) {
    throw new Error(`sürüm senkron değil — package.json ${pkgVersion}, ${bad.join(" · ")}`);
  }
  return { cargo, tauri };
}

/**
 * Kanal okuma notu: sürüm + notlar BİREBİR (notlar CHANGELOG'dan geldiği gibi,
 * Türkçe karakterler korunur) + nereden seçileceğini söyleyen tek satır.
 */
export function channelReadme({ version, notes, dateText = "" }) {
  const head = `VOTEX Suite UpdatePackage ${version}`;
  const body = [head, "=".repeat(head.length), ""];
  if (dateText) body.push(dateText, "");
  for (const n of notes) body.push(`- ${n}`);
  body.push("", "Uygulama icinde: SISTEM > Guncelleme (paket klasoru buradan secilir).");
  return `${body.join("\n")}\n`;
}

/** Uygulamanın ayarlarında kayıtlı kanal yolu (yoksa ""). */
export function configuredChannelFromSettings(settingsJson) {
  try {
    const m = /"updatePackagePath"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(String(settingsJson ?? ""));
    if (!m) return "";
    return JSON.parse(`"${m[1]}"`);
  } catch {
    return "";
  }
}

/* ── Yayın ───────────────────────────────────────────────── */

function sha256(abs) {
  return createHash("sha256").update(readFileSync(abs)).digest("hex");
}

function readPrevManifest(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, "manifest.json"), "utf-8"));
  } catch {
    return null;
  }
}

function printHelp() {
  console.log(
    "Kullanım: node scripts/publish_update.mjs [--dir <kanal klasörü>] [--exe <binary>] " +
      "[--vpe <binary> --vpe-version <v> | --no-vpe] [--no-dta] [--dry-run]"
  );
}

function main() {
  const argv = process.argv.slice(2);
  let dir = DEFAULT_CHANNEL_DIR;
  let exe = DEFAULT_EXE;
  let vpe = null;
  let vpeVersion = null;
  let noVpe = false;
  let noDta = false;
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dir") dir = argv[++i];
    else if (a === "--exe") exe = argv[++i];
    else if (a === "--vpe") vpe = argv[++i];
    else if (a === "--vpe-version") vpeVersion = argv[++i];
    else if (a === "--no-vpe") noVpe = true;
    else if (a === "--no-dta") noDta = true;
    else if (a === "--dry-run") dryRun = true;
    else if (a === "-h" || a === "--help") return printHelp();
    else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      printHelp();
      process.exit(1);
    }
  }
  if (!dir || !exe) return printHelp();

  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf-8"));
  const version = pkg.version;
  assertVersionsAligned({
    pkgVersion: version,
    cargoToml: readFileSync(join(ROOT, "src-tauri/Cargo.toml"), "utf-8"),
    tauriConf: readFileSync(join(ROOT, "src-tauri/tauri.conf.json"), "utf-8"),
  });

  const targetDir = resolveChannelDir(dir);
  const exeSrc = resolve(ROOT, exe);
  if (!existsSync(exeSrc)) {
    console.error(`❌ Paket binary'si yok: ${exe}\n   Önce derleyin: npm run build:installer`);
    process.exit(1);
  }

  const prev = readPrevManifest(targetDir);
  if (vpe && !vpeVersion) {
    console.error("❌ Yeni VPE binary'si verildi ama --vpe-version yok — sürüm iddiası uydurulmaz.");
    process.exit(1);
  }
  // VPE verilmezse kanaldaki kopya korunur; sürümü de yalnız binary GERÇEKTEN
  // dururken önceki manifestten devralınır (olmayan binary için iddia yazmayız).
  const vpePlan = vpePublishPlan({
    vpe,
    channelHasFile: existsSync(join(targetDir, VPE_FILE)),
    skip: noVpe,
  });
  if (!vpePlan.ok) {
    console.error(`❌ ${vpePlan.message}`);
    process.exit(1);
  }
  const prevVpe = vpePlan.mode === "keep" ? prev?.vpeVersion : null;
  const carriedVpe = typeof prevVpe === "string" ? prevVpe : "";

  const source = sourceFingerprint(ROOT);
  let manifest;
  try {
    manifest = buildUpdateManifest({
      version,
      changelog: readFileSync(join(ROOT, "CHANGELOG.md"), "utf-8"),
      vpeVersion: vpePlan.mode === "skip" ? "" : (vpeVersion ?? carriedVpe),
      vpeFile: vpePlan.vpeFile,
      source,
    });
  } catch (e) {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  }

  const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf-8");
  const dateText = parseChangelogSection(changelog, version)?.dateText ?? "";

  // DTA arayüz yükü — kanalın ikinci yarısı. `requirements.txt` değiştiyse
  // yayın DURUR: runtime/wheel kanaldan gelmez, yeni bağımlılık sahada
  // ImportError olurdu (setup gerekir).
  const dtaRoot = join(ROOT, "Derin_Tarama_Asistan");
  const dtaRequirements = readFileSync(join(dtaRoot, "requirements.txt"), "utf-8");
  let dtaPlan = null;
  if (noDta) {
    console.log("\n⏭️  --no-dta: DTA arayüz yükü yayınlanmıyor (yalnız uygulama).");
  } else {
    try {
      manifest.dtaRequirementsSha256 = assertDtaDepsUnchanged(prev, dtaRequirements);
      dtaPlan = planDtaUi({ root: dtaRoot, version });
      manifest.dtaVersion = version;
      manifest.dtaUi = dtaUiManifest(dtaPlan);
    } catch (e) {
      console.error(`❌ ${e.message}`);
      process.exit(1);
    }
  }

  console.log("╔══════════════════════════════════════════════════╗");
  console.log(`║  GÜNCELLEME KANALI — ${version}${" ".repeat(Math.max(0, 27 - version.length))}║`);
  console.log("╚══════════════════════════════════════════════════╝");
  console.log(`📂 kanal:     ${targetDir}`);
  console.log(`📦 binary:    ${exe} (${(statSync(exeSrc).size / 1024 / 1024).toFixed(1)} MB)`);
  console.log(`🧩 VPE:       ${vpePlan.message}`);
  console.log(`🧿 ${dtaUiSummary(dtaPlan)}`);
  console.log(`🧾 ${fingerprintLine(source)}`);
  console.log(`📝 notlar (${manifest.notes.length}):`);
  for (const n of manifest.notes) console.log(`   - ${n.slice(0, 120)}${n.length > 120 ? "…" : ""}`);
  console.log("\nmanifest.json:");
  console.log(JSON.stringify(manifest, null, 2));

  const configured = configuredChannelFromSettings(
    tryRead(join(process.env.APPDATA || "", "Votex", "settings.json"))
  );
  if (configured && resolve(configured).toLowerCase() !== targetDir.toLowerCase()) {
    console.log(
      `\n⚠️  Uygulamanın kayıtlı kanalı başka: ${configured}\n` +
        `   Paket uygulamada görünsün diye aynı komutu oraya da koşun (--dir).`
    );
  }
  if (manifest.version === pkg.version) {
    console.log(
      `\nℹ️  Manifest sürümü derleme sürümüyle aynı: bu kurulum "Güncel (${version})" der; ` +
        `eski (ör. 0.1.x) kurulum aynı pakette "Güncelleme hazır" görür.`
    );
  }
  if (dryRun) {
    console.log("\n✅ dry-run — hiçbir dosya yazılmadı.");
    return;
  }

  mkdirSync(targetDir, { recursive: true });
  copyFileSync(exeSrc, join(targetDir, VOTEX_FILE));
  if (vpe) copyFileSync(resolve(ROOT, vpe), join(targetDir, VPE_FILE));
  if (dtaPlan) {
    const payload = writeDtaUiPayload({ plan: dtaPlan, channelDir: targetDir });
    console.log(
      `  ✅ ${String(payload.written).padStart(9)}   ${join(dir, dtaPlan.dir || DTA_UI_DIR)}/ (DTA arayüzü${payload.removed ? ", eski yük silindi" : ""})`
    );
  }
  writeFileSync(join(targetDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
  writeFileSync(
    join(targetDir, "OKU.txt"),
    channelReadme({ version, notes: manifest.notes, dateText }),
    "utf-8"
  );

  const srcHash = sha256(exeSrc);
  const dstHash = sha256(join(targetDir, VOTEX_FILE));
  if (srcHash !== dstHash) {
    console.error("❌ Kopyalanan binary kaynakla aynı değil — yayın güvenilmez.");
    process.exit(1);
  }
  for (const f of ["manifest.json", VOTEX_FILE, "OKU.txt", ...(vpePlan.mode === "skip" ? [] : [VPE_FILE])]) {
    console.log(`  ✅ ${statSync(join(targetDir, f)).size.toString().padStart(9)} B  ${join(dir, f)}`);
  }
  console.log(`\n🔑 ${VOTEX_FILE} sha256: ${dstHash.slice(0, 16)}… (kaynakla birebir)`);
  console.log(`🎉 ${version} kanalı yayında.`);
}

function tryRead(abs) {
  try {
    return readFileSync(abs, "utf-8");
  } catch {
    return "";
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
