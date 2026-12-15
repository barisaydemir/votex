#!/usr/bin/env node
/**
 * release.mjs — Votex sürüm artırma + Windows setup üretimini TEK komuta indirir.
 *
 * Kullanım (--title ve en az bir -m notu ZORUNLU — ön kapı, adım 0):
 *   npm run release -- patch --title "Hassasiyet çubuğu" -m "Ne değişti" -m "Ölçüm: …"
 *   npm run release -- minor --title "Başlık" -m "Not 1" -m "Not 2"
 *   npm run release -- 0.5.0 --title "Özel başlık" -m "Not" --skip-tests --dry-run  ← prova
 *   Yayın ZORUNLUDUR: her release kanalı yazar ve doğrular (atlanamaz)
 *   npm run release -- --channel-check-only  ← yalnız "kanal bu sürümü taşıyor mu?"
 *   npm run release -- --publish-only [--dir <kanal>]  ← bump/derleme yok: mevcut
 *                          derlemeyi kanala yaz ve o kanalı doğrula
 *                          (yayından ÖNCE sıkı hook kapısı yine zorunlu)
 *
 * Adımlar (kural: her işlemde sürüm + setup):
 *   0. Ön kapı: başlık/gerçek not yoksa DURUR (yer tutucu notayla paket üretilmez)
 *   0a. CHANGELOG kapısı: aynı sürüm başlığı iki kez olamaz (elle yazılmış hedef
 *      bölüm de reddedilir — release kendi bölümünü ekleyince çakışırdı)
 *   0b. ÖN UYARI: kanal bu sürümü taşımıyorsa DERLEMEDEN ÖNCE söylenir
 *      (engel değil — kapı 7. adımdadır; sürpriz bir saat sonra öğrenilmesin)
 *   0c. ZORUNLU SIKI HOOK KAPISI: `npm run test:hooks:strict` (H=50) sürüm
 *      dosyaları yazılmadan ve yayın başlamadan ÖNCE koşar. Kırmızıysa
 *      release exit 1 ile durur: package.json/Cargo/CHANGELOG yazılmaz,
 *      derleme ve yayın başlamaz. Atlamak için bayrak YOKTUR (--skip-tests
 *      bu kapıyı atlamaz; --dry-run yalnız hiçbir komut çalıştırmadığı için
 *      atlar). --publish-only de yayından önce aynı kapıyı koşar.
 *   1. Sürümü belirle (patch|minor|major|x.y.z)
 *   2. Sürüm dosyalarını senkronize et: package.json, package-lock.json (yenilenir),
 *      src-tauri/Cargo.toml (+ kök Cargo.lock yenilenir), src-tauri/tauri.conf.json
 *      (sürüm + pencere başlığı), src-tauri/tauri.artemis.conf.json (aynı),
 *      modules/dft_packager/DFT_Suite.iss (sürüm + çıktı adı),
 *      build_single_setup.py, CHANGELOG.md
 *   3. Doğrula: npm run test:js + tam paket DOSYA-sırası shuffle (tek sabit seed,
 *      `testShufflePolicy.mjs`) + git diff --check
 *   4. Üret (Votex): npm run build:installer → build_single_setup.py --skip-tauri
 *   6. Hash tazeliğini doğrula ve özeti bas
 *   6a. KURULUM DUMAN TESTİ: iki setup GEÇİCİ klasöre sessizce kurulur,
 *      beklenen dosyalar + günlük doğrulanır ve kaldırılır
 *      (scripts/installerSmoke.mjs). 0.4.333'te derleme, testler ve hash
 *      kapısı temizken paket açılmıyordu (kurulum anında "Unknown constant") —
 *      bu adım o sınıfı yayından ÖNCE yakalar. --skip-installer-smoke atlar.
 *   6b. YAYIN (ZORUNLU): bump'lanan sürüm + derlenen ikili VAR OLAN HER
 *      güncelleme kanalına yazılır (scripts/publish_update.mjs): depo kanalı +
 *      uygulamanın kayıtlı kanalı. --dir verilirse yalnız o kanal yazılır.
 *      Yayın atlanamaz: hedef yoksa release DERLEMEDEN ÖNCE durur (exit 1).
 *      Derlemesiz yayın: --publish-only · yazmayan prova: --dry-run.
 *   6e. SÜRÜM NOTU TUTARLILIĞI: yayınlanan her kanalın manifesti CHANGELOG'dan
 *      türetilen notları, içindeki OKU.txt ise aynı metni taşımalı. Üç kaynak
 *      ayrışırsa ekran/kayıt/klasör farklı not gösterir (0.4.507'de manifest
 *      "tablet2" yer tutucusunu taşırken CHANGELOG gerçek notu almıştı) — bu
 *      yüzden ayrışma YAYINI DÜŞÜRÜR. Karar: scripts/versionNotesCheck.mjs.
 *      --skip-notes-check atlar.
 *   7. YAYIN DOĞRULAMASI: 6b'de YAZILAN kanalların HEPSİ doğrulanır (sürüm +
 *      notlar + ikili hash) ve her kanal UYGULAMANIN KENDİ okuma yoluyla sınanır
 *      (`update_probe` → `updater::probe_dir`): ekran "Güncel (bu sürüm)" ve
 *      önceki sürümü kuran kurulumda "Güncelleme hazır · a → b" demeli. Biri
 *      tutmazsa release BAŞARISIZ sayılır (exit 1)
 *   8. KALICI TABAN (OTOMATİK): yayın doğrulandıktan SONRA yayınlanan ikili
 *      `KURULUM_PAKETLERI/BASELINE/<sürüm>/Votex.exe` + `baseline.json` altına
 *      kendiliğinden yazılır ve diskten geri okunup doğrulanır (hash = kaynak
 *      ikili, dosya sürümü = sürüm). Yazılamaz/doğrulanamazsa release TAMAM
 *      sayılmaz (exit 1). Böylece her sürümün yükseltme testi kalır; `--publish-only`
 *      de aynı adımı koşar (`scripts/updateBaseline.mjs` → `pinAndVerifyBaseline`).
 *
 * --channel-check-only: sürüm artırmadan YALNIZ 7. adımı koşar (mevcut
 * sürüm kanalda mı?) — yayın sonrası kontrol için.
 */

import { execFileSync, execSync } from "child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "path";
import { pathToFileURL } from "node:url";

// Yayın adımıyla (publish_update.mjs) AYNI saf kararlar — ikinci bir
// kanal/manifest kuralı yazılmaz.
import {
  DEFAULT_EXE,
  VOTEX_FILE,
  configuredChannelFromSettings,
  engineVersionFromSchema,
  manifestNotes,
  parseChangelogSection,
  resolveChannelDir,
} from "./publish_update.mjs";
// Disk: setup kopyaları üç klasöre yazılıyor; saklama penceresi TEK yerde
// (`scripts/setupPrune.mjs`) — sayı burada ikinci kez yazılmaz.
import {
  ARCHIVE_KEEP as ARCHIVE_KEEP_SETUPS,
  DEFAULT_KEEP as DEFAULT_KEEP_SETUPS,
  QUARANTINE_KEEP as QUARANTINE_KEEP_SETUPS,
} from "./setupPrune.mjs";
// Sürüm notu tutarlılığı (manifest ↔ CHANGELOG ↔ OKU.txt) TEK yerde:
// `scripts/versionNotesCheck.mjs`. CLI da aynı kararı okur — ikinci kural yok.
import { checkVersionNotes, formatLines } from "./versionNotesCheck.mjs";
// Sıra bağımlılığı kapısı: komut ve seed TEK yerde (`testShufflePolicy.mjs`).
import { SHIP_SHUFFLE_COMMAND } from "./testShufflePolicy.mjs";
// 8. adım — kalıcı taban pinleme (0.4.893 dersi: pin edilmeyen sürümün
// yükseltme testi kaybolur). Kural tek yerde: `scripts/updateBaseline.mjs`.
import { pinAndVerifyBaseline } from "./updateBaseline.mjs";

const ROOT = join(import.meta.dirname, "..");

/**
 * Kanalın motor yarısı: 4b adımı derler, 6b kanala yazar.
 *
 * Ayrı adım çünkü `tauri build` yalnız uygulama paketini derler; `votex-prob`
 * `target/release/VotexProb.exe` HER turda tazelenmezse kanal aylar öncesinin
 * motorunu taşır (0.4.796'da ölçüldü: kanalda motor dosyası hiç yoktu, manifest
 * `files.vpe` diyordu, sahada sürümsüz `200 OK` yazan eski motor kaldı).
 */
export const VPE_REL = "target/release/VotexProb.exe";

/* ── Saf dönüştürücüler (birim testlenirler) ─────────────── */

/**
 * Hash gate karar mantığı (saf — birim testlenir).
 *
 * Girdi:
 *   exeHash / stagedHash — target/release votex.exe ↔ staging Votex.exe SHA-256
 *   skipBuild            — release --skip-build ile mi koşuldu
 *   nsisSetupExists      — bu turun NSIS setup'ı üretilmiş mi
 * Çıktı:
 *   "ok"                 — hash'ler birebir, bir şey yapma
 *   "refresh"            — staging bayat ama binary taze: staging'e kopyala +
 *                          NSIS yeniden paketle (çift bump olmadan düzeltilir)
 *   "fail"               — otomatik düzeltme imkansız: exit 1
 */
export function resolveHashGateAction({ exeHash, stagedHash, skipBuild, nsisSetupExists }) {
  if (exeHash === stagedHash) return "ok";
  if (!skipBuild && nsisSetupExists) return "refresh";
  return "fail";
}

/**
 * HAT SEÇİMİ — bu yayın hangi çıktıyı üretir (saf; birim testlenir).
 *
 * İki hat var ve ikisi de AYNI sürüm/kanal doğrulamasını kullanır:
 *   • setup hattı (`npm run release`): NSIS + Inno setup üretilir, duman testiyle
 *     gerçekten kurulur. Yeni MAKİNE kurulumu ve paylaşım içindir; setup üç
 *     klasöre tam kopya yazıldığı için her sürümde yüzlerce MB bırakır.
 *   • kanal hattı (`npm run ship` → `--no-setup`): yalnız ikili derlenir ve
 *     güncelleme kanalına yazılır; kurulum `updater::apply_update` ile exe'yi
 *     yerine kopyalar — installer gerekmez.
 *
 * `setupHashGate` setup hattına aittir: kanal hattında `build_single_setup.py`
 * staging yazmadığı için eski/bayat staging'e bakmak yanlış "paket bayat"
 * hatası verirdi.
 */
export function resolveArtifactLane({ noSetup = false, skipBuild = false, only = "" } = {}) {
  const buildSetup = !noSetup;
  // Artemis setup hattı KAPANDI (0.4.512): üretilen tek paket Votex'tir.
  // `--only` yalnız eski çağrıları/prova hattını kırmamak için kabul edilir
  // (artemis değeri argüman ayrıştırmasında reddedilir); ayrı bir ürün
  // bayrağı yazma — ikinci bir hat kararı doğurur.
  const onlyProduct = only === "votex" ? "votex" : "";
  return {
    buildSetup,
    onlyProduct,
    binaryBuild: !skipBuild,
    setupHashGate: buildSetup && !skipBuild,
    installerSmoke: buildSetup && !skipBuild,
    innoSteps: buildSetup && !skipBuild,
  };
}

/** Semver artırımı: "patch" | "minor" | "major" | doğrudan "x.y.z". */
export function bumpVersion(current, mode = "patch") {
  if (/^\d+\.\d+\.\d+$/.test(mode)) return mode;
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(current).trim());
  if (!m) throw new Error(`Geçersiz sürüm: ${current}`);
  const [a, b, c] = m.slice(1).map(Number);
  if (mode === "major") return `${a + 1}.0.0`;
  if (mode === "minor") return `${a}.${b + 1}.0`;
  return `${a}.${b}.${c + 1}`;
}

/** Cargo.toml — yalnız [package] bölümündeki sürümü değiştirir. */
export function syncCargoToml(content, version) {
  return content.replace(
    /(\[package\][\s\S]*?\nversion = ")([^"]+)(")/,
    `$1${version}$3`
  );
}

/** tauri.conf.json — sürüm + pencere başlığı. */
export function syncTauriConf(content, version) {
  return content
    .replace(/("version":\s*")[^"]+(")/, `$1${version}$2`)
    .replace(
      /("title":\s*"Votex )[^—]*( — Magnetic Anomaly Analysis")/,
      `$1${version}$2`
    );
}

/** DFT_Suite.iss — MyAppVersion + OutputBaseFilename. */
export function syncIss(content, version) {
  return content
    .replace(/(#define MyAppVersion ")[^"]+(")/, `$1${version}$2`)
    .replace(/(OutputBaseFilename=DFT_Suite_Setup_)[\d.]+/, `$1${version}`);
}

/** tauri.artemis.conf.json — sürüm + pencere başlığı (VotexArtemis profili). */
export function syncArtemisTauriConf(content, version) {
  return content
    .replace(/^\s*"version":\s*"[^"]+",/m, `  "version": "${version}",`)
    .replace(
      /("title":\s*"Votex Artemis )[^—]*( — Legacy3DMAG")/,
      `$1${version}$2`
    );
}

/** build_single_setup.py — PACKAGE_VERSION. */
export function syncPackagerPy(content, version) {
  return content.replace(/(PACKAGE_VERSION = ")[^"]+(")/, `$1${version}$2`);
}

/** Yer tutucu değerler — release bunlarla BAŞLAMAZ (ön kapı aşağıda). */
export const PLACEHOLDER_TITLE = "Sürüm güncellemeleri";
export const PLACEHOLDER_NOTE = "Bakım sürümü.";

/**
 * Kabuk kaçış artığını temizler (saf — birim testlenir).
 *
 * `-m '… "Analiz Et" …'` gibi bir metni tırnak içinde geçirmek isteyen operatör
 * `'\''` yazınca argv'ya bu dizi OLDUĞU GİBİ gelir ve not/başlık olarak yayına
 * girer (0.4.844 notunda görüldü). Yayın metni kabuk sözdizimi taşımaz: kaçış
 * dizileri tek tırnağa çevrilir.
 */
export function unescapeShellQuoting(text) {
  return String(text ?? "")
    .split("'\\''")
    .join("'")
    .split(`'"'"'`)
    .join("'")
    .replace(/\\+"/g, '"');
}

/**
 * ÖN KAPI (saf — birim testlenir): başlık ve GERÇEK not yoksa hata atar.
 *
 * Geçmişte betiğin varsayılanı `--title` verilmeden "Sürüm güncellemeleri"
 * başlığını (CHANGELOG'da 64 bölüm böyle) ve not verilmeden "Bakım sürümü."
 * maddesini yazıyordu; yani ne değiştiği yazılmadan paket üretilebiliyordu.
 * Kapı bunu keser: yer tutucu başlık/not reddedilir ve KAÇIŞ YOLU YOKTUR —
 * bakım sürümünde de ne değişmediğini yazan gerçek bir satır verilir.
 *
 * @returns {{title:string, notes:string[]}} trim'lenmiş değerler
 */
export function assertReleaseNotes({ title, notes } = {}) {
  const cleanTitle = unescapeShellQuoting(title).trim();
  if (!cleanTitle) {
    throw new Error('sürüm başlığı verilmedi — release başlamaz: --title "Ne değişti (kısa başlık)"');
  }
  if (cleanTitle === PLACEHOLDER_TITLE) {
    throw new Error(`yer tutucu başlık ("${PLACEHOLDER_TITLE}") reddedildi — gerçek bir başlık yazın`);
  }
  const list = (Array.isArray(notes) ? notes : []).map((n) => unescapeShellQuoting(n).trim());
  if (!list.length) {
    throw new Error('sürüm notu verilmedi — release başlamaz: -m "Ne değişti" (en az bir not)');
  }
  const blank = list.findIndex((n) => !n);
  if (blank >= 0) {
    throw new Error(`${blank + 1}. not boş — boş satır yerine ne değiştiğini yazın`);
  }
  const placeholder = list.findIndex((n) => n === PLACEHOLDER_NOTE);
  if (placeholder >= 0) {
    throw new Error(
      `${placeholder + 1}. not yer tutucu ("${PLACEHOLDER_NOTE}") — ne değiştiğini yazın`
    );
  }
  return { title: cleanTitle, notes: list };
}

/** CHANGELOG'ın başına eklenecek yeni bölüm. NOTSUZ bölüm üretilmez. */
export function changelogSection({ version, dateText, title, bullets, setupBuilt }) {
  const clean = (Array.isArray(bullets) ? bullets : [])
    .map((b) => String(b ?? "").trim())
    .filter(Boolean);
  if (!clean.length) {
    throw new Error("CHANGELOG bölümü notsuz üretilemez — yer tutucu nota yazılmaz");
  }
  const list = clean.map((b) => `- ${b}`);
  if (setupBuilt) list.push(`- VOTEX ${version} Windows setup üretildi.`);
  return `## ${version} — ${dateText}\n\n### ${title}\n\n${list.join("\n")}\n\n`;
}

/* ── Yayın doğrulaması (saf dönüştürücüler) ─────────────── */

/** Kanal kaynağının operatöre söylenen adı (yayın + doğrulama aynı sözcüğü okur). */
export const CHANNEL_SOURCE_LABELS = {
  app: "uygulamanın kayıtlı kanalı",
  repo: "depo kanalı",
  dir: "--dir ile verilen kanal",
};

/**
 * Yol kimliği: Windows'ta aynı klasörün iki yazımı iki kanal sayılmasın
 * (ayar `C:\votex\…` yazar, varsayılan `C:\votex\…\` olsa da tek hedef).
 */
export function channelKey(path) {
  return String(path ?? "")
    .trim()
    .replace(/[\\/]+$/, "")
    .toLowerCase();
}

/**
 * YAYIN/DOĞRULAMA HEDEFLERİ (saf — birim testlenir): var olan HER kanal.
 *
 * İki kanal yaşar: varsayılan kanal (`D:\votex_Artemis`, varsa) ve uygulamanın
 * kayıtlı kanalı (ayarlıysa — klasör yoksa da seçilir, çünkü güncelleme
 * ekranının okuduğu yer orasıdır). Aynı klasör iki kez yazılmaz.
 *
 * `--dir` verildiyse YALNIZ o: operatör açıkça bir kanal seçmiştir (USB,
 * paylaşım); "hepsine yaz" onun seçimini ezmemeli.
 * @param {(p:string)=>boolean} exists — dosya sistemi sorgusu (test enjekte eder)
 * @returns {{path:string, source:"app"|"repo"|"dir"}[]}
 */
export function channelTargets({ configured = "", repoDir = "", explicitDir = "", exists } = {}) {
  const has = typeof exists === "function" ? exists : () => false;
  const explicit = String(explicitDir || "").trim();
  if (explicit) return [{ path: explicit, source: "dir" }];
  const out = [];
  const seen = new Set();
  const add = (path, source) => {
    const p = String(path || "").trim();
    const key = channelKey(p);
    if (!p || seen.has(key)) return;
    seen.add(key);
    out.push({ path: p, source });
  };
  if (repoDir && has(repoDir)) add(repoDir, "repo");
  if (configured) add(configured, "app");
  return out;
}

/**
 * Bu sürümden SONRAKİ (yani daha eski) CHANGELOG başlığı — "önceki sürümü
 * kuran operatör güncelleme ekranında ne görür?" sınaması için. Yoksa "".
 */
export function previousVersionFromChangelog(changelog, version) {
  const versions = String(changelog ?? "")
    .split(/\r?\n/)
    .map((l) => /^##\s+(\d+\.\d+\.\d+)\b/.exec(l.trim())?.[1] ?? "")
    .filter(Boolean);
  const i = versions.indexOf(String(version ?? "").trim());
  return i >= 0 && i + 1 < versions.length ? versions[i + 1] : "";
}

/**
 * CHANGELOG sürüm başlıkları — satır numarasıyla (`## 1.2.3 — tarih`).
 *
 * Numaralandırma 1'den başlar ve dosyadaki GERÇEK satırdır: operatöre
 * "hangi satır" denir, tahmin edilmez. Alt başlıklar (`### …`) sayılmaz.
 * @returns {{version:string, line:number}[]}
 */
export function changelogVersionHeadings(changelog) {
  const out = [];
  String(changelog ?? "")
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const version = /^##\s+(\d+\.\d+\.\d+)(\s|$)/.exec(raw.trim())?.[1];
      if (version) out.push({ version, line: i + 1 });
    });
  return out;
}

/** Aynı sürüm başlığı birden fazla olan bölümler (dosya sırasında). */
export function duplicateChangelogVersions(changelog) {
  const byVersion = new Map();
  for (const h of changelogVersionHeadings(changelog)) {
    if (!byVersion.has(h.version)) byVersion.set(h.version, []);
    byVersion.get(h.version).push(h.line);
  }
  return [...byVersion.entries()]
    .filter(([, lines]) => lines.length > 1)
    .map(([version, lines]) => ({ version, lines }));
}

/**
 * CHANGELOG ÇAKIŞMA KURALI — TEK karar (ön kapı, yayın ve doğrulama aynı
 * satırı okur).
 *
 * 0.4.390'da operatör bölümü elle yazmıştı; release kendi bölümünü başa
 * ekleyince `## 0.4.390` iki kez oluştu ve "önceki sürüm" yanlış hesaplandı
 * (güncelleme ekranı sınanamadan 7. adım düştü). Kural: bir sürüm CHANGELOG'da
 * TEK bölüm olarak durur.
 *
 * `addingSection` = yeni bölüm eklenecekse (`release` ana yolu): hedef sürüm
 * zaten yazılmışsa da durur — eklenseydi çakışma olurdu. Yayın/doğrulama
 * yollarında bu bayrak kapalıdır (sürümün bir kez olması normaldir).
 *
 * KAPSAM bilinçli: KAPI yalnız BU KOŞUMUN okuduğu sürüm için durur (hedef
 * sürüm). Depoda eski sürümlerin (0.4.190/0.4.189/0.4.0) yinelenen başlıkları
 * zaten var; onları engel yapmak hiçbir yayını koşturamazdı ve notları/"önceki
 * sürüm" sınamasını da etkilemezler. Onlar `warnings`te satır numarasıyla
 * bildirilir — sessizce yutulmaz, ama yayını durdurmaz.
 *
 * @returns {{ok:boolean, message:string, lines:number[], warnings:string[]}}
 */
export function changelogVersionConflict({ changelog, version = "", addingSection = false } = {}) {
  const want = String(version ?? "").trim();
  const headings = changelogVersionHeadings(changelog);
  const mine = want ? headings.filter((h) => h.version === want) : [];
  const warnings = duplicateChangelogVersions(changelog)
    .filter((d) => d.version !== want)
    .map(
      (d) =>
        `CHANGELOG'da "${d.version}" başlığı ${d.lines.length} kez var (satır ${d.lines.join(", ")}) — ` +
        "eski bölüm, bu sürümün notlarını ve 'önceki sürüm' sınamasını etkilemez (temizlik ayrı iş)"
    );
  const blocked = (message, lines) => ({ ok: false, message, lines, warnings });

  if (addingSection && mine.length) {
    return blocked(
      `CHANGELOG'da ${want} bölümü zaten yazılmış (satır ${mine.map((h) => h.line).join(", ")}) — ` +
        "release kendi bölümünü başa ekleyince aynı sürüm iki kez olur; elle yazılan bölümü silin " +
        "(başlık ve notlar --title / -m ile gelir)",
      mine.map((h) => h.line)
    );
  }
  if (!addingSection && mine.length > 1) {
    return blocked(
      `CHANGELOG'da ${want} başlığı ${mine.length} kez var (satır ${mine.map((h) => h.line).join(", ")}) — ` +
        "notlar İLK bölümden okunur, hangi bölümün geçerli olduğu belirsiz; kopyayı silin ve yeniden koşun",
      mine.map((h) => h.line)
    );
  }
  return { ok: true, message: "", lines: [], warnings };
}

/** Plan sebebi: hangi kanallar (etiketler tek kaynaktan, ikinci sözcük listesi yok). */
export function publishReason(targets = []) {
  return (Array.isArray(targets) ? targets : [])
    .map((t) => CHANNEL_SOURCE_LABELS[t.source] ?? String(t.source))
    .join(" + ");
}

/**
 * YAYIN KARARI (saf — birim testlenir): hangi kanallara yazılır, yoksa neden
 * yazılmaz?
 *
 * Hedefler `channelTargets`ten gelir — TEK kanal seçilmez: depoda kalan kanal
 * ile uygulamanın okuduğu kanal aynı turda tazelenir, yoksa biri sessizce
 * geride kalır ve operatör "güncelleme yok" görür.
 *
 * Atlama YALNIZ iki sebeple olur: `--skip-build` (ikili bu turun derlemesi
 * değil) ya da hiç kanal bulunmaması. İkisi de release'i DURDURUR (`main`),
 * yani `skip` bir başarı değildir — yayınsız release yok.
 * @returns {{action:"publish"|"skip", targets:{path:string,source:string}[], reason:string}}
 */
export function publishChannelPlan({
  configured = "",
  repoDir = "",
  explicitDir = "",
  exists,
  skipBuild = false,
} = {}) {
  const skip = (reason) => ({ action: "skip", targets: [], reason });
  if (skipBuild) return skip("--skip-build: ikili bu turun derlemesi değil, kanala yazılamaz");
  const targets = channelTargets({ configured, repoDir, explicitDir, exists });
  if (!targets.length) {
    return skip("kanal yok — kayıtlı kanal ayarlı değil, depo kanalı da bulunamadı");
  }
  return { action: "publish", targets, reason: publishReason(targets) };
}

function notesEqual(a, b) {
  if (a.length !== b.length) return false;
  return a.every((n, i) => String(n).trim() === String(b[i] ?? "").trim());
}

/**
 * DERLEME ÖNCESİ ÖN UYARI (saf — birim testlenir): kanal bu sürümü ve
 * notları taşıyor mu?
 *
 * 7. adımın kapısından AYRI soru değildir (aynı `manifest` sözleşmesi,
 * aynı `notesEqual`); yalnız erken sorulur ve HASH'E BAKMAZ: derleme henüz
 * yokken "kanaldaki binary bu turun derlemesi mi?" iddiası kurulamaz.
 * Engel de değildir — karar 7. adımda verilir; burada yalnız operatör
 * bir saatlik derlemeden sonra öğrenmesin diye durum söylenir.
 * @returns {{status:"current"|"stale"|"stale-notes"|"missing", lines:string[]}}
 */
export function channelReadinessPreview({ manifest = null, version = "", notes = [] } = {}) {
  const want = String(version ?? "").trim();
  const expected = (Array.isArray(notes) ? notes : [])
    .map((n) => String(n ?? "").trim())
    .filter(Boolean);
  const publish = "6b adımı bu sürümü kanala yazacak";

  if (!manifest || typeof manifest !== "object") {
    return {
      status: "missing",
      lines: [`kanalda manifest yok — bu sürüm (${want || "?"}) henüz yayınlanmadı`, publish],
    };
  }
  const got = String(manifest.version ?? "");
  if (got !== want) {
    return {
      status: "stale",
      lines: [`kanal "${got || "(yok)"}" sürümünde — bu tur "${want}"`, publish],
    };
  }
  const channelNotes = Array.isArray(manifest.notes) ? manifest.notes : [];
  if (!notesEqual(channelNotes, expected)) {
    return {
      status: "stale-notes",
      lines: [
        `kanal "${want}" sürümünde ama notları bu turun notlarıyla aynı değil (${channelNotes.length} ↔ ${expected.length} satır)`,
        "6b adımı kanalı bu turun notlarıyla tazeleyecek",
      ],
    };
  }
  return {
    status: "current",
    lines: [`kanal bu sürümü ve notları taşıyor (${want}) — 6b yine de ikiliyi tazeler`],
  };
}

/**
 * Kanal bu sürümü ve notları taşıyor mu? (saf — birim testlenir)
 *
 * Üç iddia: manifest sürümü = bu sürüm · manifest notları = bu sürümün
 * CHANGELOG notları · kanaldaki Votex.exe = bu turun derlemesi. Hash
 * karşılaştırması "manifest tazelendi ama binary eskisi kaldı" hâlini
 * yakalar (kanalda 0.1.55 binary'si yeni manifestle duruyordu).
 * @returns {string[]} sorunlar; boş dizi = doğrulandı
 */
export function verifyChannelRelease({
  manifest = null,
  expectedVersion = "",
  expectedNotes = [],
  channelExeHash = "",
  expectedExeHash = "",
} = {}) {
  if (!manifest || typeof manifest !== "object") {
    return ["kanal manifesti okunamadı (manifest.json yok/bozuk)"];
  }
  const problems = [];
  const got = String(manifest.version ?? "");
  if (got !== expectedVersion) {
    problems.push(`manifest sürümü "${got || "(yok)"}" ≠ yayın sürümü "${expectedVersion}"`);
  }
  const notes = Array.isArray(manifest.notes) ? manifest.notes : [];
  if (!notes.length) {
    problems.push("manifestte sürüm notu yok — güncelleme ekranı boş görünürdü");
  } else if (!notesEqual(notes, expectedNotes)) {
    problems.push(
      `manifest notları bu sürümün notlarıyla aynı değil (${notes.length} ↔ ${expectedNotes.length} satır)`
    );
  }
  if (!expectedExeHash) {
    problems.push(
      "derleme ikilisi yok (target/release/votex-elic.exe) — kanal tazeliği doğrulanamadı"
    );
  } else if (!channelExeHash) {
    problems.push(`kanalda ${VOTEX_FILE} yok (manifest.files.votex)`);
  } else if (channelExeHash !== expectedExeHash) {
    problems.push(
      `${VOTEX_FILE} bu turun derlemesi değil (kanal ${channelExeHash.slice(0, 12)}… ≠ derleme ${expectedExeHash.slice(0, 12)}…)`
    );
  }
  return problems;
}

/* ── Yardımcılar ─────────────────────────────────────────── */

/**
 * Alt adım zaman aşımı. Tauri release derlemesi + NSIS sıkıştırması bu
 * makinede düzenli olarak 10 dakikayı aşıyor; 600 s sınırı build'i ortasında
 * öldürüyordu (spawnSync ETIMEDOUT). VOTEX_RELEASE_STEP_TIMEOUT_MS ile
 * geçersiz kılınabilir.
 */
export function releaseStepTimeoutMs() {
  const override = Number(process.env.VOTEX_RELEASE_STEP_TIMEOUT_MS);
  return Number.isFinite(override) && override > 0 ? override : 3 * 60 * 60_000;
}

function run(label, cmd) {
  process.stdout.write(`\n🔵 ${label}...`);
  const t0 = Date.now();
  execSync(cmd, { cwd: ROOT, stdio: "inherit", timeout: releaseStepTimeoutMs() });
  process.stdout.write(` ✅ (${Date.now() - t0}ms)\n`);
}

/* ── ZORUNLU SIKI HOOK KAPISI ────────────────────────────── */

/** Kapının TEK komutu — testler ve hata mesajı aynı dizeyi okur (ikinci kopya yok). */
export const HOOK_GATE_COMMAND = "npm run test:hooks:strict";

/**
 * Kapı koşulacak mı? (saf — birim testlenir)
 *
 * Kural: gerçek her release ve `--publish-only` kapıyı koşar; `--dry-run`
 * hiçbir komut çalıştırmaz, `--channel-check-only` salt-okunurdur (yazmaz,
 * yayınlamaz). Başka istisna YOK — `--skip-tests` burayı etkilemez.
 */
export function hookGatePlan({ dryRun = false, channelCheckOnly = false } = {}) {
  if (channelCheckOnly) return { run: false, reason: "channel-check-only salt-okunur" };
  if (dryRun) return { run: false, reason: "dry-run hiçbir komut çalıştırmaz" };
  return { run: true, command: HOOK_GATE_COMMAND, label: "Sıkı hook kapısı (H=50, ZORUNLU)" };
}

/**
 * Kapıyı koşar; kırmızıysa false döner (çağıran exit 1 yapar).
 * `runFn` enjekte edilebilir: testler gerçek kapıyı/yükü başlatmaz.
 */
export function runHookGate({ dryRun = false, channelCheckOnly = false, runFn = run } = {}) {
  const plan = hookGatePlan({ dryRun, channelCheckOnly });
  if (!plan.run) {
    console.log(`\n⏭️  Sıkı hook kapısı atlandı — ${plan.reason}.`);
    return true;
  }
  try {
    runFn(plan.label, plan.command);
    return true;
  } catch (error) {
    console.error("\n❌ SIKI HOOK KAPISI KIRMIZI — sürüm dosyaları yazılmadı, derleme/yayın BAŞLAMADI.");
    console.error(`   ${error?.message ?? error}`);
    console.error(`   Elle: ${HOOK_GATE_COMMAND}`);
    return false;
  }
}

/* ── 8. adım: kalıcı taban (otomatik pin) ───────────────── */

/**
 * 8. ADIM PLANI (saf — birim testlenir): taban yazılacak mı?
 *
 * Kural: yalnız YAYINI DOĞRULANMIŞ bir koşum taban yazar. dry-run ve
 * channel-check-only yayın yapmaz → taban da yazmaz; kısmi yayın da yazmaz
 * (eksik sürümü taban diye saklamak, olmayan bir yayını kanıtlamak olurdu).
 * @returns {{pin:boolean, reason:string}}
 */
export function baselinePinPlan({
  verified = false,
  published = 0,
  failed = 0,
  channelCheckOnly = false,
  dryRun = false,
} = {}) {
  if (channelCheckOnly) return { pin: false, reason: "channel-check-only salt-okunur (yayın yok)" };
  if (dryRun) return { pin: false, reason: "dry-run hiçbir şey yazmaz" };
  if (failed > 0) return { pin: false, reason: "yayın kısmen başarısız — taban yazılmaz" };
  if (!verified) return { pin: false, reason: "yayın doğrulanmadı — taban yazılmaz" };
  if (Number(published) < 1) return { pin: false, reason: "hiçbir kanala yazılmadı — taban yazılmaz" };
  return { pin: true, reason: "yayın doğrulandı" };
}

/** Pinlenecek dosya: YAYINLANAN kanalın ikilisi (ilk var olan). Yoksa "". */
export function publishedExePath(targets = []) {
  for (const t of Array.isArray(targets) ? targets : []) {
    const p = join(t.path, VOTEX_FILE);
    if (existsSync(p)) return p;
  }
  return "";
}

/**
 * 8. KALICI TABAN — yayınlanan ikiliyi saklar VE doğrular.
 *
 * Karar `updateBaseline.mjs`in (`pinAndVerifyBaseline`): dosya sürümü sürüme
 * eşit değilse yazmaz; yazdıktan sonra kopyayı diskten geri okuyup hash'i
 * kaynak ikiliyle, dosya sürümünü kayıtla karşılaştırır. Burada yalnız
 * basılır; kırmızıysa false döner → release exit 1.
 */
export function runBaselinePinStep({ version, exe, source = "", pinFn = pinAndVerifyBaseline } = {}) {
  console.log(`\n🗄️  Kalıcı taban (otomatik pin) — ${version}`);
  if (!exe) {
    console.error("   ❌ yayınlanan ikili bulunamadı — taban yazılmadı, release TAMAM değil.");
    return false;
  }
  let result;
  try {
    result = pinFn({ version, exe, source: source || exe, note: "release yayını sonrası otomatik pin" });
  } catch (e) {
    console.error(`   ❌ taban yazılamadı: ${String(e?.message ?? e).split("\n")[0]}`);
    return false;
  }
  if (!result?.ok) {
    console.error(`   ❌ taban yazılmadı/doğrulanmadı — release TAMAM değil.`);
    for (const p of result?.problems ?? ["bilinmeyen hata"]) console.error(`     ⁃ ${p}`);
    console.error(`   Elle: node scripts/updateBaseline.mjs pin --version ${version} --exe "${exe}"`);
    return false;
  }
  console.log(`   ✅ ${result.dir}`);
  console.log(`   ✅ ${result.meta.sha256} · ${result.meta.bytes} B · dosya sürümü ${result.meta.fileVersion} · doğrulandı`);
  return true;
}

function edit(rel, transform, dryRun) {
  const abs = join(ROOT, rel);
  const before = readFileSync(abs, "utf-8");
  const after = transform(before);
  if (after === before) {
    throw new Error(`${rel}: sürüm değişmedi — desen eşleşmedi mi?`);
  }
  if (!dryRun) writeFileSync(abs, after);
  process.stdout.write(`  📝 ${rel}\n`);
}

/** SHA-256: göreli yol ROOT'a göre, MUTLAK yol (kanal klasörü) olduğu gibi okunur. */
function sha256(p) {
  return createHash("sha256").update(readFileSync(isAbsolute(p) ? p : join(ROOT, p))).digest("hex");
}

function mb(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function printHelp() {
  console.log(
    "Kullanım: node scripts/release.mjs [patch|minor|major|x.y.z] --title \"başlık\" [-m \"not\"]... [--skip-tests] [--skip-build] [--skip-sync-check] [--skip-installer-smoke] [--skip-archive-cleanup] [--skip-setup-prune] [--skip-notes-check] [--keep-setups N] [--no-setup] [--dry-run]\n" +
      "  · --no-setup (npm run ship): yalnız ikili derlenir + kanala yazılır; NSIS/Inno setup,\n" +
      "    hash kapısı ve duman testi atlanır. Rutin güncelleme içindir (disk şişirmez);\n" +
      "    yeni makine kurulumu/paylaşım için setup hattını (--no-setup YOK) kullan.\n" +
      "  · Kurulum duman testi (adım 6a): iki setup geçici klasöre sessizce kurulup kaldırılır;\n" +
      "    başarısızsa release durur (kurulamayan paket kanala gitmez). --skip-installer-smoke atlar.\n" +
      "  · Arşiv temizliği (adım 6c) OTOMATİK DEĞİL: Artemis setup hattı kapandığı için\n" +
      "    yayın akışı karantina klasörü/ARTEMIS-OKU.txt üretmez — elle: node scripts/installerCleanup.mjs\n" +
      "    --skip-archive-cleanup atlar.\n" +
      "  · Sürüm notu tutarlılığı (adım 6e): yayınlanan her kanalın manifesti CHANGELOG'dan\n" +
      "    türetilen notları, OKU.txt de aynı metni taşımalı; ayrışma yayını düşürür.\n" +
      "    --skip-notes-check atlar.\n" +
      "Başlık ve en az bir GERÇEK not zorunludur — yer tutucu notayla paket üretilmez.\n" +
      "  · --channel-check-only: sürüm artırmadan yalnız kanal doğrulaması (mevcut sürüm kanalda mı?)\n" +
      "  · Kalıcı taban (adım 8, OTOMATİK): yayın doğrulanınca yayınlanan ikili\n" +
      "    KURULUM_PAKETLERI/BASELINE/<sürüm>/ altına yazılır ve doğrulanır;\n" +
      "    yazılamazsa release başarısız sayılır. --publish-only de aynı adımı koşar.\n" +
      "  · --publish-only [--dir <kanal>]: bump/derleme yok — mevcut derlemeyi kanallara yaz ve yazdıklarını doğrula\n" +
      "  · --dir <kanal>: yayını o klasöre daraltır (7. adım aynı klasörü doğrular)\n" +
      "  · --only votex|both: yalnız Votex setup hattı (Artemis setup hattı kapandı)\n" +
      "Yayın VAR OLAN her kanala yazılır (depo kanalı + uygulamanın kayıtlı kanalı).\n" +
      "Her kanal uygulamanın kendi güncelleme okuma yoluyla sınanır: ekran \"Güncel\" ve\n" +
      "önceki sürümden \"Güncelleme hazır · a → b\" demeli (update_probe).\n" +
      "Kanallardan biri bu sürümü/notları taşımıyorsa release başarılı sayılmaz.\n" +
      "YAYIN ATLANAMAZ: hedef yoksa release derlemeden önce durur (exit 1).\n" +
      "Derlemesiz yayın: --publish-only · yazmayan prova: --dry-run.\n" +
      "Derlemeden önce her kanalın durumu bir ön uyarı olarak söylenir."
  );
}

/**
 * DTA üç kopya senkron guard'ı: repo / surface-z / C:\votex kopyaları
 * senkron değilse release daha sürümü bump'lamadan durur (DTA'yı da
 * taşıyan sürümlerde bayat kopya bırakmamak için).
 * Python yoksa veya denetleyici script yoksa sessizce geçilir (soft guard).
 */
function runDtaSyncGuard() {
  const checker = join(ROOT, "scripts", "dta_sync_check.py");
  if (!existsSync(checker)) return true; // script yok — engel değil
  let python = "python";
  try {
    execSync("python --version", { cwd: ROOT, stdio: "ignore", timeout: 15_000 });
  } catch {
    const venvPy = "C:\\votex\\Derin_Tarama_Asistan\\.venv_jarvis\\Scripts\\python.exe";
    if (existsSync(venvPy)) python = venvPy;
    else {
      console.log("\n⚠️  dta:sync-check atlandı — python bulunamadı (soft guard)");
      return true;
    }
  }
  try {
    process.stdout.write("\n🔵 DTA repo-kaynağı guard...");
    execSync(`"${python}" "${checker}" --repo-only --allow-missing`, {
      cwd: ROOT,
      stdio: "pipe",
      timeout: 120_000,
    });
    process.stdout.write(" ✅ repo kaynağı hazır\n");
    return true;
  } catch (e) {
    process.stdout.write(" ❌\n");
    const out = String(e.stdout || "") + String(e.stderr || "");
    console.error(out.trim() || e.message);
    console.error("\n❌ Repo içindeki DTA kaynağı release için kullanılamıyor.");
    return false;
  }
}

/* ── Zincirin son adımı: yayın doğrulaması (G/Ç) ─────────── */

function tryRead(abs) {
  try {
    return readFileSync(abs, "utf-8");
  } catch {
    return "";
  }
}

function tryReadJson(abs) {
  try {
    return JSON.parse(readFileSync(abs, "utf-8"));
  } catch {
    return null;
  }
}

/** Uygulamanın kayıtlı kanalı (yoksa "") — publish_update ile AYNI dosya/ayrıştırıcı. */
function configuredChannelPath() {
  return configuredChannelFromSettings(
    tryRead(join(process.env.APPDATA || "", "Votex", "settings.json"))
  );
}

/**
 * 0b. ÖN UYARI — derlemeden ÖNCE kanal durumu, HER kanal için.
 * Hedef listesi 6b/7. adımla AYNI (`channelTargets`); karar
 * `channelReadinessPreview`ten gelir. Kendisi engellemez: yayın hedefi yoksa
 * `main` bu adımdan hemen sonra durur (yayınsız release yok).
 */
function preflightChannelStep({ version, notes, plan, dirArg = "", dryRun }) {
  const targets = channelTargets({
    configured: configuredChannelPath(),
    repoDir: resolveChannelDir(),
    explicitDir: dirArg,
    exists: existsSync,
  });

  console.log("\n🔭 Ön uyarı — derlemeden önce kanal durumu");
  if (!targets.length) {
    console.log("   📂 (kanal klasörü bulunamadı)");
  }
  let stale = 0;
  for (const t of targets) {
    const manifest = tryReadJson(join(t.path, "manifest.json"));
    const preview = channelReadinessPreview({ manifest, version, notes });
    if (preview.status !== "current") stale += 1;
    const mark = preview.status === "current" ? "✅" : "⚠️ ";
    console.log(`   ${mark} ${CHANNEL_SOURCE_LABELS[t.source] ?? t.source}`);
    console.log(`      📂 ${t.path}`);
    for (const line of preview.lines) console.log(`      ${mark} ${line}`);
  }
  // Ne OLACAĞI da burada söylenir: karar `publishChannelPlan`ten gelir (6b'nin
  // kendisi), böylece "uyarı" ile "yayın" birbirini yalanlayamaz.
  if (plan.action === "publish") {
    console.log(
      `   ↪️  6b adımı bu sürümü ${plan.targets.length} kanala yazacak (${plan.reason})`
    );
    for (const t of plan.targets) console.log(`      · ${t.path}`);
  } else {
    console.log(`   ❌ Yayın hedefi yok — ${plan.reason}`);
    if (!dryRun) {
      console.log("      Release bu adımdan sonra durur; kanal verin ya da --publish-only kullanın.");
    }
  }
  if (targets.length && !stale) {
    console.log("   ℹ️  Kanalların hepsi bu sürümü taşıyor; 6b yine de tazeler (ikili hash'i).");
  }
  if (dryRun) console.log("   ℹ️  dry-run — derleme ve yayın koşmayacak.");
}

/**
 * 6b. YAYIN — bump'lanan sürüm + derlenen ikili VAR OLAN HER kanala yazılır.
 *
 * Yayın mantığı BURADA TEKRAR EDİLMEZ: manifest/not/ikili sözleşmesinin tek
 * sahibi `scripts/publish_update.mjs` (CHANGELOG bölümü + not zorunluluğu +
 * kopya hash kontrolü orada). Buradan yalnız hedefler (`publishChannelPlan`)
 * ve sonuç (`verifyChannelStep`) belirlenir.
 *
 * Bir kanalın hatası DİĞERLERİNİ durdurmaz: hepsi denenir, sonra özet basılır
 * (yarıda kesmek "depo tazelendi, uygulamanın kanalı eski kaldı" bırakırdı).
 * @returns {{published:{path:string,source:string}[], failed:{path:string,source:string,message:string}[]}}
 */
function publishChannelStep({ plan, version }) {
  if (plan.action !== "publish") {
    console.log(`\n⏭️  Kanal yayını atlandı — ${plan.reason}`);
    return { published: [], failed: [], blocked: false };
  }
  // YAYINDAN ÖNCE: çakışan CHANGELOG'la kanala yazılmaz — publish_update notları
  // ilk bölümden okur, yani yanlış not yayınlanırdı (`--publish-only` dahil).
  const conflict = changelogVersionConflict({
    changelog: tryRead(join(ROOT, "CHANGELOG.md")),
    version,
  });
  if (!conflict.ok) {
    console.error("\n❌ KANAL YAYINI YAPILMADI —");
    console.error(`   ${conflict.message}`);
    return {
      published: [],
      failed: [{ path: "", source: "dir", message: conflict.message }],
      blocked: true,
    };
  }
  const published = [];
  const failed = [];
  const vpePath = join(ROOT, VPE_REL);
  const engineVersion = engineVersionFromSchema(tryRead(join(ROOT, "votex-prob/src/schema.rs")));
  for (const t of plan.targets) {
    try {
      if (!existsSync(vpePath) || !engineVersion) {
        throw new Error(
          `VPE motoru yok (${VPE_REL}) ya da sürümü okunamadı (0.4.796 dersi: motor kanala girmeli) —`
          + " derleyin: cargo build --release --manifest-path votex-prob/Cargo.toml"
        );
      }
      run(
        `Güncelleme kanalı yayını — ${CHANNEL_SOURCE_LABELS[t.source] ?? t.source}`,
        `node scripts/publish_update.mjs --dir "${t.path}" --exe ${DEFAULT_EXE} --vpe ${VPE_REL} --vpe-version ${engineVersion}`
      );
      published.push({ path: t.path, source: t.source });
    } catch (e) {
      failed.push({ ...t, message: String(e.message).split("\n")[0] });
    }
  }
  if (!failed.length) {
    console.log(`\n✅ ${published.length}/${plan.targets.length} kanal yayınlandı.`);
    return { published, failed, blocked: false };
  }
  console.error(`\n❌ KANAL YAYINI BAŞARISIZ — ${failed.length}/${plan.targets.length} kanal güncellenmedi:`);
  for (const f of failed) {
    console.error(`   • ${CHANNEL_SOURCE_LABELS[f.source] ?? f.source} — ${f.path}`);
    console.error(`     ${f.message}`);
    console.error(`     Elle: node scripts/publish_update.mjs --dir "${f.path}"`);
  }
  return { published, failed, blocked: false };
}

/* ── Uygulamanın KENDİ okuma yolu (update_probe ikilisi) ─────────────── */

/** Release doğrulamasının kullandığı ikili (`cargo --bin update_probe`). */
function updateProbeExe() {
  return join(
    ROOT,
    "target/release",
    process.platform === "win32" ? "update_probe.exe" : "update_probe"
  );
}

/**
 * Ekran sınamasının ikilisini BİR KEZ derler.
 *
 * Kanalın "uygulama gözüyle" doğruluğu (manifest okuma, sürüm karşılaştırması,
 * "Güncelleme hazır"/"Güncel" satırı) bu ikilide ve `updater::probe_dir`de
 * yaşar; JS'e kopyalanmaz. Derlenemezse kapı kurulamaz → release durur
 * (yayın yapılmış olsa da "ekran doğru mu?" iddiası kurulamaz).
 */
function ensureUpdateProbe() {
  try {
    run(
      "Güncelleme okuma yolu (cargo build --release --bin update_probe)",
      "cargo build --release --manifest-path src-tauri/Cargo.toml --bin update_probe"
    );
  } catch (e) {
    console.error("\n❌ Kanalı uygulamanın okuma yoluyla sınayacak ikili derlenemedi:");
    console.error(`   ${String(e.message).split("\n")[0]}`);
    console.error(
      "   Elle: cargo build --release --manifest-path src-tauri/Cargo.toml --bin update_probe"
    );
    process.exit(1);
  }
  const exe = updateProbeExe();
  if (!existsSync(exe)) {
    console.error(`\n❌ ${exe} derleme sonrası bulunamadı — ekran doğrulaması kurulamadı.`);
    process.exit(1);
  }
  return exe;
}

/**
 * Ekran sınamasının argümanları (saf, testli): `--installed` YALNIZ uygulamanın
 * kayıtlı kanalında verilir — depo kanalını kurulu uygulama aramıyorsa ondan
 * "kurulu uygulama bunu okuyor" iddiası kurulamaz.
 */
export function screenProbeArgs({ dir, current, expectVersion, expect, installed = false }) {
  return [
    "--dir",
    String(dir ?? ""),
    "--current",
    String(current ?? ""),
    "--expect-version",
    String(expectVersion ?? ""),
    "--expect",
    String(expect ?? ""),
    ...(installed ? ["--installed"] : []),
  ];
}

/**
 * 7b. EKRAN DOĞRULAMASI — kanal, uygulamanın güncelleme ekranında ne diyor?
 *
 * İki kurulumun gözünden, kararı İKİLİ verir (`--expect`):
 *   · bu derleme      → "Güncel (sürüm)" (güncelleme hazır OLMAMALI)
 *   · önceki sürüm    → "Güncelleme hazır · önceki → bu" (hazır OLMALI)
 * Burada yalnız basılan satır okunur; sürüm/not/ekran kararı uygulamanın.
 *
 * Uygulamanın KAYITLI kanalıysa (`target.source === "app"`) ek sınama:
 * `--installed` ile kanalı kurulu uygulamanın KENDİ araması bulur — yayınlanan
 * klasör ile uygulamanın okuduğu klasör ayrıysa ekran "Güncelleme hazır"
 * demez, bu yüzden o hâlde başarısız sayılır.
 * @returns {string[]} sorunlar (boş = ekran bu kanalı doğru okuyor)
 */
function screenProblems({ exe, target, version, previousVersion }) {
  const problems = [];
  const line = (out) => (/📄 ekran satırı: (.*)/.exec(out)?.[1] ?? "").trim();
  const expect = (label, args) => {
    try {
      const out = execFileSync(exe, args, { cwd: ROOT, encoding: "utf-8", timeout: 120_000 });
      console.log(`   🖥️  ekran (${label}): ${line(out) || "(satır okunamadı)"}`);
      return true;
    } catch (e) {
      const out = String(e.stdout || "");
      if (line(out)) console.log(`   🖥️  ekran (${label}): ${line(out)}`);
      const err = `${e.stderr || ""}`.trim() || String(e.message);
      const first = err.split("\n").filter(Boolean)[0] ?? "bilinmeyen hata";
      problems.push(`ekran (${label}) kanalı doğru okumuyor: ${first.replace(/^❌\s*/, "")}`);
      return false;
    }
  };

  expect(
    `${version} kurulumu`,
    screenProbeArgs({
      dir: target.path,
      current: version,
      expectVersion: version,
      expect: "current",
      installed: target.source === "app",
    })
  );
  if (!previousVersion) {
    console.log(
      "   ℹ️ önceki sürüm yok (CHANGELOG'da daha eski başlık yok) — 'Güncelleme hazır' satırı sınanmadı"
    );
    return problems;
  }
  expect(
    `${previousVersion} kurulumu`,
    screenProbeArgs({
      dir: target.path,
      current: previousVersion,
      expectVersion: version,
      expect: "ready",
      installed: target.source === "app",
    })
  );
  return problems;
}

/**
 * 7. YAYIN DOĞRULAMASI — kurulum paketleri hazır olsa da, operatörün
 * güncelleme ekranında bu sürüm ve ne değiştiği görünmüyorsa yayın
 * yapılmamıştır: release 🎉 basmaz, exit 1 verir.
 *
 * `targets` verilirse DOĞRULANAN kanallar odur: 6b'de yazılanların HEPSİ
 * (kural: yayınladığın kanalı doğrularsın — yayın başka yere gidip doğrulama
 * başka yeri okursa yeşil sonuç hiçbir şey söylemez). Verilmezse hedefler yine
 * tek kaynaktan türetilir (`channelTargets`: var olan her kanal).
 *
 * Her kanal ayrıca EKRANIN gözünden sınanır (`screenProblems`): sürüm/not/hash
 * doğru olsa da güncelleme ekranı yanlış satırı yazıyorsa yayın operatöre
 * ulaşmıyordur.
 *
 * Doğrulanmayan ama var olan kanal BİLGİ olarak söylenir (başarısızlık değil).
 */
function verifyChannelStep({ version, targets = null }) {
  const configured = configuredChannelPath();
  // Varsayılan kanal depo dışında (`D:\votex_Artemis`); yol
  // çözümü TEK yerden (`resolveChannelDir`) — burada `join(ROOT, …)` yazma.
  const repoDir = resolveChannelDir();
  const checked = Array.isArray(targets)
    ? targets
    : channelTargets({ configured, repoDir, exists: existsSync });
  if (!checked.length) {
    return failChannel(
      ["hiç kanal bulunamadı — bu sürüm hiçbir UpdatePackage klasöründe yok"],
      []
    );
  }

  const builtExe = join(ROOT, "target/release/votex-elic.exe");
  const expectedExeHash = existsSync(builtExe) ? sha256(builtExe) : "";
  const changelog = tryRead(join(ROOT, "CHANGELOG.md"));
  // Aynı sürüm iki kez yazılmışsa notlar hangi bölümden okunacağı belirsizdir:
  // yanlış bölümle "✅" basmak doğrulamayı yalancı yapar — durur.
  const conflict = changelogVersionConflict({ changelog, version });
  if (!conflict.ok) {
    console.error("\n❌ KANAL DOĞRULAMASI YAPILMADI —");
    console.error(`   ${conflict.message}`);
    return false;
  }
  const expectedNotes = manifestNotes(parseChangelogSection(changelog, version));
  const previousVersion = previousVersionFromChangelog(changelog, version);
  // Ekranın kendisi de sınanır: karar ikilide (`updater::probe_dir`), burada değil.
  const probeExe = ensureUpdateProbe();

  const bad = [];
  for (const t of checked) {
    const manifest = tryReadJson(join(t.path, "manifest.json"));
    const votexFile = (manifest && manifest.files && manifest.files.votex) || VOTEX_FILE;
    const channelExe = join(t.path, votexFile);
    const channelExeHash = existsSync(channelExe) ? sha256(channelExe) : "";
    const problems = verifyChannelRelease({
      manifest,
      expectedVersion: version,
      expectedNotes,
      channelExeHash,
      expectedExeHash,
    });

    console.log(`\n🔎 Kanal doğrulaması (${CHANNEL_SOURCE_LABELS[t.source] ?? t.source})`);
    console.log(`   📂 ${t.path}`);
    if (problems.length) {
      for (const p of problems) console.error(`   ❌ ${p}`);
      bad.push({ ...t, problems });
      continue;
    }
    console.log(`   ✅ manifest sürümü ${version} · notlar bu sürümün notlarıyla birebir`);
    console.log(`   ✅ ${votexFile} bu turun derlemesi (${channelExeHash.slice(0, 16)}…)`);

    const screen = screenProblems({ exe: probeExe, target: t, version, previousVersion });
    if (screen.length) {
      for (const p of screen) console.error(`   ❌ ${p}`);
      bad.push({ ...t, problems: screen });
    }
  }
  if (bad.length) return failChannel([], bad);

  // Dokunulmayan (ör. --dir yüzünden) kanallar BİLGİ'dir: oradan da dağıtım
  // yapılıyorsa tazelenmeli.
  const checkedKeys = new Set(checked.map((t) => channelKey(t.path)));
  const others = channelTargets({ configured, repoDir, exists: existsSync }).filter(
    (t) => !checkedKeys.has(channelKey(t.path))
  );
  for (const o of others) {
    const m = tryReadJson(join(o.path, "manifest.json"));
    if (m && String(m.version ?? "") !== version) {
      console.log(
        `\n   ❕ dokunulmayan kanal — ${CHANNEL_SOURCE_LABELS[o.source] ?? o.source} ${o.path}` +
          ` "${m.version || "?"}" sürümünde kalmış`
      );
    }
  }
  console.log(
    `\n✅ ${checked.length} kanal doğrulandı — sürüm + notlar + ikili hash` +
      `${checked.length > 1 ? " (hepsi)" : ""} · ekran: "Güncel"` +
      (previousVersion ? ` ve "Güncelleme hazır · ${previousVersion} → ${version}"` : "")
  );
  return true;
}

function failChannel(problems, bad = []) {
  console.error("\n❌ KANAL DOĞRULAMASI BAŞARISIZ — release tamamlanmış sayılmaz:");
  for (const p of problems) console.error(`   • ${p}`);
  for (const b of bad) {
    console.error(`   • ${CHANNEL_SOURCE_LABELS[b.source] ?? b.source} — ${b.path}`);
    for (const p of b.problems ?? []) console.error(`     ⁃ ${p}`);
  }
  const dirs = bad.length
    ? bad.map((b) => ` --dir "${b.path}"`)
    : [""];
  for (const d of dirs) console.error(`\n   Yayınla:  node scripts/publish_update.mjs${d}`);
  return false;
}

/**
 * 6e. SÜRÜM NOTU TUTARLILIĞI — yayınlanan kanalın manifesti CHANGELOG'dan
 * türetilen notları taşımalı, OKU.txt aynı metni basmalı.
 *
 * Karar BURADA VERİLMEZ: `scripts/versionNotesCheck.mjs` → `checkVersionNotes`
 * (CLI `node scripts/versionNotesCheck.mjs` de aynı kararı okur). Burada yalnız
 * yayınlanan kanalların dosyaları okunur ve sonuç yazdırılır.
 *
 * Ayrışma yayını DÜŞÜRÜR (exit 1): sürüm/not/hash doğru olsa da ekranda yer
 * tutucu not ya da klasörde eski metin duruyorsa operatör yanlış şeyi okur.
 * Yayın atlandıysa (0 kanal) hüküm verilmez — bu adım başarısızlık üretmez.
 */
export function verifyNotesStep({ version, targets = [], changelog = "", skipCheck = false } = {}) {
  if (skipCheck) {
    console.log("\n⚠️  Sürüm notu tutarlılığı atlandı (--skip-notes-check).");
    return true;
  }
  if (!targets.length) {
    console.log("\n⏭️  Sürüm notu tutarlılığı atlandı — bu turda yayınlanan kanal yok.");
    return true;
  }
  const channels = targets.map((t) => ({
    label: CHANNEL_SOURCE_LABELS[t.source] ?? t.source,
    dir: t.path,
    manifest: tryReadJson(join(t.path, "manifest.json")),
    oku: tryRead(join(t.path, "OKU.txt")),
  }));
  const result = checkVersionNotes({
    changelog: changelog || tryRead(join(ROOT, "CHANGELOG.md")),
    expectedVersion: version,
    channels,
  });
  console.log("\n📝 Sürüm notu tutarlılığı (manifest ↔ CHANGELOG ↔ OKU.txt)");
  for (const line of formatLines(result)) console.log(`   ${line}`);
  if (!result.ok) {
    console.error("\n❌ SÜRÜM NOTLARI AYRIŞMIŞ — yayın tamamlanmış sayılmaz:");
    for (const c of result.checks.filter((x) => !x.ok)) {
      console.error(`   • ${c.id} ${c.title} — ${c.detail}`);
    }
    console.error("   Elle: node scripts/versionNotesCheck.mjs");
    return false;
  }
  return true;
}

/* ── CLI ─────────────────────────────────────────────────── */

function main() {
  const argv = process.argv.slice(2);
  const bullets = [];
  let title = "";
  let mode = "patch";
  let skipTests = false;
  let skipBuild = false;
  let skipSyncCheck = false;
  let skipInstallerSmoke = false;
  let skipArchiveCleanup = false;
  let skipSetupPrune = false;
  let skipNotesCheck = false;
  let noSetup = false;
  let keepSetups = DEFAULT_KEEP_SETUPS;
  let channelCheckOnly = false;
  let publishOnly = false;
  let onlyArg = "";
  let dirArg = "";
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-m" || a === "--message") bullets.push(argv[++i]);
    else if (a === "--title") title = argv[++i];
    else if (a === "--skip-tests") skipTests = true;
    else if (a === "--skip-build") skipBuild = true;
    else if (a === "--skip-sync-check") skipSyncCheck = true;
    else if (a === "--skip-installer-smoke") skipInstallerSmoke = true;
    else if (a === "--skip-archive-cleanup") skipArchiveCleanup = true;
    else if (a === "--skip-setup-prune") skipSetupPrune = true;
    else if (a === "--skip-notes-check") skipNotesCheck = true;
    else if (a === "--no-setup") noSetup = true;
    else if (a === "--keep-setups") {
      keepSetups = Number(argv[++i]);
      if (!Number.isFinite(keepSetups) || keepSetups < 1) {
        console.error("❌ --keep-setups en az 1 olmalı (0 penceresi kanal ikilisini de siler).");
        process.exit(1);
      }
    }
    else if (a === "--channel-check-only") channelCheckOnly = true;
    else if (a === "--publish-only") publishOnly = true;
    else if (a === "--only") {
      const v = String(argv[++i] ?? "").trim().toLowerCase();
      if (v === "artemis") {
        console.error("❌ --only artemis: Artemis setup hattı kaldırıldı (yalnız Votex üretilir).");
        process.exit(1);
      }
      if (v !== "votex" && v !== "both") {
        console.error("❌ --only votex|both olmalı (verilen: " + (v || "boş") + ").");
        process.exit(1);
      }
      onlyArg = v === "votex" ? "votex" : "";
    }
    else if (a === "--dir") dirArg = argv[++i] ?? "";
    else if (a === "--dry-run") dryRun = true;
    else if (a === "-h" || a === "--help") return printHelp();
    else if (/^(patch|minor|major|\d+\.\d+\.\d+)$/.test(a)) mode = a;
    else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      printHelp();
      process.exit(1);
    }
  }

  // Yalnız kanal kontrolü: sürüm artmaz, dosya yazılmaz, yalnız 7. adım.
  if (channelCheckOnly) {
    const pkgNow = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf-8"));
    process.exit(verifyChannelStep({ version: pkgNow.version }) ? 0 : 1);
  }

  // Yalnız yayın: bump/derleme yok — mevcut derleme VAR OLAN HER kanala yazılır
  // ve yazılanların hepsi doğrulanır (başarısız release sonrası tekrarlama yolu).
  if (publishOnly) {
    const pkgNow = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf-8"));
    const plan = publishChannelPlan({
      configured: configuredChannelPath(),
      repoDir: resolveChannelDir(),
      explicitDir: dirArg,
      exists: existsSync,
    });
    if (plan.action !== "publish") {
      console.error(`\n❌ Yayınlanacak kanal yok — ${plan.reason}`);
      console.error(`   Kanal verin: node scripts/release.mjs --publish-only --dir "<UpdatePackage>"`);
      process.exit(1);
    }
    // 0c. Aynı zorunlu kapı, derlemesiz yayında da yayından ÖNCE.
    if (!runHookGate({})) process.exit(1);
    const outcome = publishChannelStep({ plan, version: pkgNow.version });
    // CHANGELOG çakışması yayını durdurduysa doğrulanacak bir şey yok;
    // "kanal bulunamadı" gibi yanıltıcı ikinci hata basılmaz.
    if (outcome.blocked) process.exit(1);
    // 6e: tekrarlanan yayında da aynı not kapısı (yayın = manifest + OKU.txt).
    if (!verifyNotesStep({ version: pkgNow.version, targets: outcome.published, skipCheck: skipNotesCheck })) {
      process.exit(1);
    }
    const ok = verifyChannelStep({ version: pkgNow.version, targets: outcome.published });
    if (!ok || outcome.failed.length) process.exit(1);
    // 8. Kalıcı taban — doğrulanmış yayının ikilisi kendiliğinden saklanır.
    const pinned = runBaselinePinStep({
      version: pkgNow.version,
      exe: publishedExePath(outcome.published),
      source: outcome.published.map((t) => t.path).join("; "),
    });
    process.exit(pinned ? 0 : 1);
  }

  // 0. ÖN KAPI — başlık + gerçek not yoksa HİÇBİR ŞEY yapılmaz: sürüm
  //    artmaz, dosya yazılmaz, derleme başlamaz (dry-run dahil aynı kapı).
  try {
    const gated = assertReleaseNotes({ title, notes: bullets });
    title = gated.title;
    bullets.length = 0;
    bullets.push(...gated.notes);
  } catch (e) {
    console.error(`\n❌ ${e.message}`);
    printHelp();
    process.exit(1);
  }

  // 1. Sürümü belirle (patch|minor|major|x.y.z)
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf-8"));
  const current = pkg.version;
  const version = bumpVersion(current, mode);

  // 0a. CHANGELOG BÖLÜM KAPISI — bir sürüm TEK bölüm olarak durur. Elle
  //     yazılmış hedef bölüm ya da yinelenmiş başlık varsa HİÇBİR ŞEY
  //     yapılmaz (sürüm artmaz, dosya yazılmaz, derleme/yayın başlamaz;
  //     dry-run dahil aynı kapı). Çakışma yalnız yayında yakalanırsa
  //     notlar ilk bölümden okunur ve "önceki sürüm" yanlış hesaplanır.
  const conflict = changelogVersionConflict({
    changelog: tryRead(join(ROOT, "CHANGELOG.md")),
    version,
    addingSection: true,
  });
  if (!conflict.ok) {
    console.error(`\n❌ ${conflict.message}`);
    console.error("   Sürüm, derleme ve yayın BAŞLAMADI.");
    process.exit(1);
  }
  // Eski sürümlerin tarihsel kopyaları ENGEL DEĞİL (yoksa hiçbir yayın
  // koşmaz) ama görünür: satırıyla söylenir, sessizce yutulmaz.
  for (const w of conflict.warnings) console.log(`\nℹ️  ${w}`);

  const dateText = new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  console.log("╔══════════════════════════════════════════════════╗");
  console.log(`║  VOTEX RELEASE — ${current} → ${version}${" ".repeat(Math.max(0, 27 - current.length - version.length))}║`);
  console.log("╚══════════════════════════════════════════════════╝");

  // 0b. ÖN UYARI — kanal bu sürümü taşımıyorsa şimdi söylenir (ve 6b'de ne
  //     yapılacağı); yayın kararı BİR kez burada kurulur, zincir onu kullanır.
  const publishPlan = publishChannelPlan({
    configured: configuredChannelPath(),
    repoDir: resolveChannelDir(),
    explicitDir: dirArg,
    exists: existsSync,
    skipBuild,
  });
  preflightChannelStep({
    version,
    notes: [title, ...bullets],
    plan: publishPlan,
    dirArg,
    dryRun,
  });
  // YAYINSIZ RELEASE YOK (operatör kuralı): yayın hedefi yoksa sürüm/dosya/derleme
  // başlamadan durulur. Derlemesiz yayın `--publish-only`, yazmayan prova `--dry-run`.
  if (publishPlan.action !== "publish" && !dryRun) {
    console.error(`\n❌ YAYIN YAPILAMAZ — ${publishPlan.reason}`);
    console.error("   Release yayınsız bitmez. Kanal: --dir <klasör> verin ya da ayarlarda kanal tanımlayın.");
    console.error("   Derlemesiz yayın: node scripts/release.mjs --publish-only");
    process.exit(1);
  }

  // 0. DTA kopya senkron guard (sürüm bump'ından ÖNCE — bayat kopyaya
  //    sürüm bulaştırmamak için; dry-run'da da çalışır)
  if (!skipSyncCheck && !runDtaSyncGuard()) {
    process.exit(1);
  }

  // HAT KARARI TEK YERDE ve CHANGELOG BÖLÜMÜNDEN ÖNCE: setup üretilip
  // üretilmeyeceğini CHANGELOG notu da okur. `!skipBuild && !dryRun` yazmak
  // yanlıştı: `--no-setup` hattında paket üretilmediği hâlde "Windows setup
  // üretildi" satırı düşüyordu (0.4.483'te ölçüldü).
  const lane = resolveArtifactLane({ noSetup, skipBuild, only: onlyArg });

  // 0c. ZORUNLU KAPI — sürüm dosyalarına DOKUNMADAN önce. Kırmızıysa buradan
  //     çıkılır: aşağıdaki `edit` çağrıları hiç koşmaz, kanal yazılmaz.
  if (!runHookGate({ dryRun })) process.exit(1);

  // 1–2. Senkronizasyon
  process.stdout.write(`\n📝 Sürüm senkronizasyonu (${dryRun ? "dry-run" : "yazılıyor"}):\n`);
  edit("package.json", (c) => c.replace(/("version":\s*")[^"]+(")/, `$1${version}$2`), dryRun);
  edit("src-tauri/Cargo.toml", (c) => syncCargoToml(c, version), dryRun);
  edit("src-tauri/tauri.conf.json", (c) => syncTauriConf(c, version), dryRun);
  edit("src-tauri/tauri.artemis.conf.json", (c) => syncArtemisTauriConf(c, version), dryRun);
  edit("modules/dft_packager/DFT_Suite.iss", (c) => syncIss(c, version), dryRun);
  edit("modules/dft_packager/build_single_setup.py", (c) => syncPackagerPy(c, version), dryRun);
  edit(
    "CHANGELOG.md",
    (c) =>
      changelogSection({ version, dateText, title, bullets, setupBuilt: lane.buildSetup && !dryRun }) + c,
    dryRun
  );

  if (dryRun) {
    console.log("\n✅ dry-run tamam — dosya yazılmadı, komut çalıştırılmadı.");
    return;
  }

  run("package-lock yenileme", "npm install --package-lock-only --ignore-scripts");
  run("Cargo.lock yenileme (cargo check)", "cargo check --manifest-path src-tauri/Cargo.toml");

  // 3. Doğrulama
  if (!skipTests) {
    run("JS Testleri (vitest)", "npm run test:js");
    // Sıra bağımlılığı kapısı: aynı paket DOSYA sırası karıştırılarak yeniden
    // koşar (tek sabit seed). Kırmızıysa yayın durur — elle tarama unutulmaz.
    run("JS Testleri (dosya sırası shuffle)", SHIP_SHUFFLE_COMMAND);
    run("git diff --check", "git diff --check");
  }

  // 3b. HAT: karar TEK yerde (`resolveArtifactLane`, yukarıda verildi); aşağıdaki
  //     adımlar yalnız bu bayrakları okur, kendi koşullarını yazmaz.
  if (!lane.buildSetup) {
    console.log(
      "\n🚚 KANAL HATTI (--no-setup): yalnız ikili derlenir + kanala yazılır; setup üretilmez.\n" +
        "   Kurulum gerekmez — güncelleme SİSTEM > Güncelleme ekranından uygulanır."
    );
  }

  // 4. Üretim — tek program: Votex (elic). Artemis setup hattı kapandı (0.4.512).
  if (lane.binaryBuild) {
    run(
      lane.buildSetup ? "NSIS Installer (tauri build)" : "Votex ikilisi (tauri build --no-bundle)",
      lane.buildSetup ? "npm run build:installer" : "npm run build:binary"
    );
  }
  // 4b. MOTOR — kanalın ikinci yarısı (VPE). Uygulama derlemesi bunu üretmez.
  if (lane.binaryBuild) {
    run(
      "VPE hesap motoru (cargo build --release votex-prob)",
      "cargo build --release --manifest-path votex-prob/Cargo.toml"
    );
  }
  if (lane.innoSteps) {
    run(
      "Birleşik Setup (build_single_setup.py --skip-tauri)",
      "python modules/dft_packager/build_single_setup.py --skip-tauri"
    );
  }

  // 5. Hash doğrulama + özet — kaynak, moda özel derleme kopyasıdır
  //    (scripts/snapshot_app_binary.mjs): paylaşılan votex.exe iki modun da
  //    hedefi olduğu için ona güvenilmez.
  const exe = "target/release/votex-elic.exe";
  const staged = "modules/dft_packager/staging/VOTEX/Votex.exe";
  if (lane.setupHashGate && existsSync(join(ROOT, exe)) && existsSync(join(ROOT, staged))) {
    const a = sha256(exe);
    const b = sha256(staged);
    console.log(`\n🔑 votex.exe hash:      ${a.slice(0, 16)}…`);
    console.log(`🔑 staging Votex.exe:  ${b.slice(0, 16)}…`);
    const nsisSetup = join(
      ROOT,
      "target",
      "release",
      "bundle",
      "nsis",
      `Votex_${version}_x64-setup.exe`
    );
    const action = resolveHashGateAction({
      exeHash: a,
      stagedHash: b,
      skipBuild,
      nsisSetupExists: existsSync(nsisSetup),
    });
    if (action === "ok") {
      console.log("✅ Hash'ler birebir aynı — paket taze derleme içeriyor.");
    } else if (action === "refresh") {
      // Staging bayat olabilir (önceki turda kopyalanmamış) — votex.exe bu
      // turun sürümüyle derlendiğine göre staging'i tazeleyip NSIS setup'ı
      // yeniden paketliyoruz; böylece kullanıcı çift bump'a düşmez.
      console.log("♻️  Staging bayat — otomatik tazeleniyor ve NSIS setup yeniden paketleniyor...");
      copyFileSync(join(ROOT, exe), join(ROOT, staged));
      run("NSIS Setup yeniden paketleme (tauri build --bundles nsis)", "npm run build:installer");
      const a2 = sha256(exe);
      const b2 = sha256(staged);
      console.log(`🔑 votex.exe hash:      ${a2.slice(0, 16)}…`);
      console.log(`🔑 staging Votex.exe:  ${b2.slice(0, 16)}…`);
      if (a2 !== b2) {
        console.error("❌ Otomatik tazeleme sonrası hash hâlâ uyuşmuyor — manuel müdahale gerekli!");
        process.exit(1);
      }
      console.log("✅ Staging tazelendi — paket bu turun binary'sini içeriyor (çift bump yok).");
    } else {
      console.error("❌ HASH UYUŞMAZLIĞI — paket bayat olabilir!");
      console.error(
        skipBuild
          ? "   (--skip-build modunda otomatik tazeleme yapılmaz; binary'yi staging'e kopyalayıp tekrar deneyin)"
          : "   NSIS setup bulunamadı — manuel müdahale gerekli."
      );
      process.exit(1);
    }
  }

  if (!lane.setupHashGate) {
    console.log(
      "\n⏭️  Setup hash kapısı atlandı — " +
        (lane.buildSetup ? "--skip-build" : "--no-setup: karşılaştırılacak setup staging'i yok") +
        "."
    );
  }

  // 6a. KURULUM DUMAN TESTİ — iki setup GERÇEKTEN kurulur ve kaldırılır
  //     (sessiz, geçici klasör, `/CURRENTUSER`: yönetici/UAC gerekmez;
  //     SMOKETEST kapıları süreç kapatma, runtime, kısayol ve gerçek kurulum
  //     kayıtlarına dokunmayı kapatır). Kapı YAYINDAN ÖNCE koşar: kurulamayan
  //     bir paket kanala yazılmaz.
  if (!skipBuild && !skipInstallerSmoke && lane.installerSmoke) {
    try {
      run(
        "Kurulum duman testi (sessiz kur → doğrula → kaldır)",
        `node scripts/installerSmoke.mjs --version ${version}${lane.onlyProduct ? ` --only ${lane.onlyProduct}` : ""}`
      );
    } catch {
      console.error("\n❌ KURULUM DUMAN TESTİ BAŞARISIZ — paket yayınlanmadı.");
      console.error(`   Tek başına incelemek için: node scripts/installerSmoke.mjs --version ${version}`);
      process.exit(1);
    }
  } else if (!lane.installerSmoke) {
    console.log("\n⏭️  Kurulum duman testi atlandı (--no-setup: setup üretilmedi).");
  } else if (skipBuild) {
    console.log("\n⏭️  Kurulum duman testi atlandı (--skip-build: paketler bu turun derlemesi değil).");
  } else {
    console.log("\n⏭️  Kurulum duman testi atlandı (--skip-installer-smoke).");
  }

  const artifacts = lane.buildSetup
    ? [
        `KURULUM_PAKETLERI/Votex_${version}_Kurulum.exe`,
        `modules/dft_packager/dist/DFT_Suite_Setup_${version}.exe`,
        `target/release/bundle/nsis/Votex_${version}_x64-setup.exe`,
      ]
    : ["target/release/votex-elic.exe", VPE_REL];
  console.log(lane.buildSetup ? "\n📦 Üretilen paketler:" : "\n📦 Üretilen ikililer (setup yok):");
  for (const rel of artifacts) {
    const abs = join(ROOT, rel);
    console.log(existsSync(abs) ? `  ✅ ${mb(statSync(abs).size).padStart(9)}  ${rel}` : `  ⚠️  bulunamadı: ${rel}`);
  }
  // 6b. YAYIN — bump'lanan sürüm + bu turun ikilisi VAR OLAN HER kanala yazılır
  //     (depo + uygulamanın kayıtlı kanalı); 7. adım YAZILANLARIN HEPSİNİ
  //     doğrular (yayın başka yere, doğrulama başka yere bakmaz).
  const publishOutcome = publishChannelStep({ plan: publishPlan, version });
  if (publishOutcome.blocked) process.exit(1);

  // 6e. SÜRÜM NOTU TUTARLILIĞI — yayından hemen sonra, doğrulamadan ÖNCE:
  //     kanal manifesti CHANGELOG'dan türetilen notları taşımıyorsa ya da
  //     OKU.txt aynı metni basmıyorsa yayın tamamlanmış sayılmaz. Karar tek
  //     yerde (`scripts/versionNotesCheck.mjs`), burada yalnız bağlanır.
  if (!verifyNotesStep({ version, targets: publishOutcome.published, skipCheck: skipNotesCheck })) {
    process.exit(1);
  }

  // 6c. ARŞİV YÜZEYİ — Artemis setup hattı kapandı (0.4.512): kırık Artemis
  //     paketleri artık üretilmediği için yayın akışı otomatik temizlik
  //     YAPMAZ (karantina klasörünü yeniden doğururdu). Araç duruyor:
  //     `node scripts/installerCleanup.mjs --apply` elle koşulur.
  if (skipArchiveCleanup) {
    console.log("\n⏭️  Arşiv temizliği atlandı (--skip-archive-cleanup).");
  }

  // 6d. DİSK — setup arşivinde SAKLAMA PENCERESİ: aynı setup üç klasöre tam
  //     kopya yazılıyor (`KURULUM_PAKETLERI`, `dist`, `bundle/nsis`); hiçbiri
  //     silinmediği için 200 MB'lık paket başına ~600 MB birikiyordu. Her
  //     klasör+ürün için en yeni N sürüm kalır, kalanlar silinir. Karar
  //     `scripts/setupPrune.mjs`te (pencere varsayılanı tek kaynak); burada
  //     yalnız bağlanır. Yayın doğrulaması (7) bu dosyalara bakmaz — budama
  //     başarısız olursa release düşmez, yüksek sesle uyarır.
  if (!skipSetupPrune) {
    try {
      run(
        `Setup arşivi budama (üç klasör: en yeni ${keepSetups} · ARSIV: ${ARCHIVE_KEEP_SETUPS}` +
          ` · karantina: ${QUARANTINE_KEEP_SETUPS})`,
        `node scripts/setupPrune.mjs --apply --all --keep ${keepSetups}`,
      );
    } catch {
      console.warn(
        "\n⚠️  Setup budaması tamamlanamadı — disk yine şişebilir." +
          `\n   Elle: node scripts/setupPrune.mjs --apply --all --keep ${keepSetups}`
      );
    }
  } else {
    console.log("\n⏭️  Setup budaması atlandı (--skip-setup-prune).");
  }

  // 7. ZİNCİRİN SONU — YAYIN DOĞRULAMASI: kanallar bu sürümü ve notları
  //    taşımıyorsa release BAŞARILI SAYILMAZ (🎉 basılmaz, exit 1).
  const okChannel = verifyChannelStep({
    version,
    targets: publishOutcome.published,
  });
  if (!okChannel || publishOutcome.failed.length) process.exit(1);

  // 8. KALICI TABAN — yayın doğrulandı; yayınlanan ikili saklanır ve doğrulanır
  //    (0.4.893 dersi: pin edilmeyen sürümün yükseltme testi kaybolur).
  const pinPlan = baselinePinPlan({
    verified: okChannel,
    published: publishOutcome.published.length,
    failed: publishOutcome.failed.length,
    channelCheckOnly,
    dryRun,
  });
  if (pinPlan.pin) {
    const pinned = runBaselinePinStep({
      version,
      exe: publishedExePath(publishOutcome.published),
      source: publishOutcome.published.map((t) => t.path).join("; "),
    });
    if (!pinned) process.exit(1);
  } else {
    console.log(`\n⏭️  Kalıcı taban yazılmadı — ${pinPlan.reason}.`);
  }

  console.log(
    lane.buildSetup
      ? `\n🎉 VOTEX ${version} TAMAM — Votex: KURULUM_PAKETLERI/Votex_${version}_Kurulum.exe`
      : `\n🎉 VOTEX ${version} TAMAM — kanal yayınlandı, setup ÜRETİLMEDİ (--no-setup).` +
          `\n   Güncelleme: uygulama → SİSTEM > Güncelleme (installer çalıştırılmaz).`
  );
  console.log(`   Kalıcı taban: KURULUM_PAKETLERI/BASELINE/${version}/Votex.exe (doğrulandı)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
