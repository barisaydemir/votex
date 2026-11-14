/**
 * dtaUiPayload.mjs — DTA arayüzünün KANAL yükü (tek kaynak).
 *
 * Neden var: setup olmadan arayüz değişikliği ulaşsın diye güncelleme kanalı
 * yalnız `Votex.exe` taşımıyor; DTA'nın Python arayüz kaynağını da taşıyor.
 * Yük ZIP DEĞİL, düz dosya ağacıdır: her dosyanın sha256'sı manifestte
 * yazılır (`dtaUi.files`), güncelleyici (src-tauri/src/updater.rs) kopyalamadan
 * ÖNCE hash'i doğrular — bozuk/yarım kanal sessizce kurulmaz.
 *
 * Neyi taşır: arayüzü çizen/çalıştıran Python kaynağı (ui.py, main.py,
 * launcher.py, app_config.py, dta_user_data.py) + yerel modülleri
 * (actions/, core/, memory/). Neyi TAŞIMAZ: kurulu runtime (runtime/),
 * wheel deposu (wheels/), kullanıcı verisi (config/, memory verisi, logs/),
 * varlıklar (Fonts/, SFX/) ve test/geliştirme araçları (tests/, tools/).
 * Bu sınır önemlidir: kanal runtime'ı güncellemez, o yüzden yeni bir pip
 * bağımlılığı gerektiren sürüm setup ister — `assertDtaDepsUnchanged` bunu
 * yayın anında yakalar (requirements.txt değiştiyse yayın durur).
 */

import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";

/** Kanal içindeki yük klasörü (manifest `dtaUi.dir` ile aynı). */
export const DTA_UI_DIR = "DTA-UI";
/** Kurulu DTA sürümünü taşıyan işaret dosyası (DTA klasörünün kökünde). */
export const DTA_UI_VERSION_FILE = "dta_ui_version.txt";

/** DTA kökündeki arayüz dosyaları (sıra sabit — deterministik yayın). */
export const DTA_UI_ROOT_FILES = [
  "ui.py",
  "main.py",
  "launcher.py",
  "app_config.py",
  "dta_user_data.py",
  // Yerleşim modülü: ui.py ondan import eder — yükte yoksa kanal güncellemesi
  // kurulu DTA'yı ImportError ile açar.
  "dta_layout.py",
];

/** Yerel modül klasörleri (arayüzün import ettiği kod). */
export const DTA_UI_DIRS = ["actions", "core", "memory"];

/** Yürüyüşte atlanan klasörler — kaynak ağacında olsa bile yüke girmez. */
export const DTA_UI_SKIP_DIRS = new Set([
  "__pycache__",
  ".venv",
  ".venv_jarvis",
  "dist",
  "runtime",
  "vendor",
  "tests",
  "wheels",
  "logs",
  "config",
  "reports",
]);

/** `\` → `/`; manifest yolları platformdan BAĞIMSIZ yazılır. */
export function normaliseRel(rel) {
  return String(rel ?? "").replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

/**
 * Yük yolu güvenli mi? Güncelleyici bu yolu DTA klasörüne GÖRE çözer:
 * `..`, mutlak yol veya sürücü harfi içeren girdi hedef klasörün dışına yazar.
 */
export function isSafeRelPath(rel) {
  const text = normaliseRel(rel);
  if (!text || text.startsWith("/") || /^[A-Za-z]:/.test(text)) return false;
  const parts = text.split("/");
  return parts.every((p) => p && p !== "." && p !== "..");
}

/** Dosya içeriğinin sha256'sı (metin). */
export function sha256Text(text) {
  return createHash("sha256").update(String(text), "utf8").digest("hex");
}

function sha256File(abs) {
  return createHash("sha256").update(readFileSync(abs)).digest("hex");
}

function walk(root, relDir, out) {
  let entries;
  try {
    entries = readdirSync(join(root, relDir), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (DTA_UI_SKIP_DIRS.has(entry.name)) continue;
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) walk(root, rel, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".py")) out.push(rel);
  }
}

/**
 * Yüke girecek dosyaların GÖRELİ yolları (sıralı, tekrarsız).
 * `ui.py` yoksa boş dizi döner — çağıran kapıyı `planDtaUi` kurar.
 */
export function collectDtaUiFiles(root) {
  const out = [];
  for (const rel of DTA_UI_ROOT_FILES) {
    if (existsSync(join(root, rel))) out.push(rel);
  }
  for (const dir of DTA_UI_DIRS) walk(root, dir, out);
  return [...new Set(out.map(normaliseRel))].sort();
}

/**
 * Kanal yükünün planı: her dosyanın mutlak yolu + sha256'sı.
 * @returns {{version:string, dir:string, entries:{rel:string, abs:string, sha256:string, bytes:number}[]}}
 */
export function planDtaUi({ root, version } = {}) {
  const ver = String(version ?? "").trim();
  if (!ver) throw new Error("DTA yükü için sürüm yok — manifest sürümü verilmedi");
  if (!root || !existsSync(root)) throw new Error(`DTA kaynağı yok: ${root}`);
  const files = collectDtaUiFiles(root);
  if (!files.includes("ui.py")) throw new Error(`DTA arayüzü kaynağı yok (ui.py): ${root}`);
  const entries = files.map((rel) => {
    if (!isSafeRelPath(rel)) throw new Error(`DTA yük yolu güvensiz: ${rel}`);
    const abs = join(root, rel);
    return { rel, abs, sha256: sha256File(abs), bytes: statSync(abs).size };
  });
  return { version: ver, dir: DTA_UI_DIR, entries };
}

/** Manifest alanı (`dtaUi`): sürüm + klasör + dosya → sha256. */
export function dtaUiManifest(plan) {
  if (!plan) return null;
  const files = {};
  for (const e of plan.entries) files[e.rel] = e.sha256;
  return { version: plan.version, dir: plan.dir || DTA_UI_DIR, files };
}

/** İnsan okuru özet (yayın çıktısı/test). */
export function dtaUiSummary(plan) {
  if (!plan) return "DTA yükü yok (yalnız uygulama)";
  const bytes = plan.entries.reduce((sum, e) => sum + e.bytes, 0);
  return `DTA arayüzü ${plan.version}: ${plan.entries.length} dosya · ${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Kanal yükünü yazar: `DTA-UI/` klasörü TAZELENİR (eski sürümden kalan dosya
 * kalırsa kurulu DTA'da karışık sürüm olurdu).
 */
export function writeDtaUiPayload({ plan, channelDir, copy = copyFileSync, rm = rmSync, mkdir = mkdirSync }) {
  if (!plan) return { written: 0, removed: false };
  const dest = join(channelDir, plan.dir || DTA_UI_DIR);
  let removed = false;
  if (existsSync(dest)) {
    rm(dest, { recursive: true, force: true });
    removed = true;
  }
  mkdir(dest, { recursive: true });
  for (const entry of plan.entries) {
    const target = join(dest, entry.rel);
    mkdir(dirname(target), { recursive: true });
    copy(entry.abs, target);
  }
  return { written: plan.entries.length, removed };
}

/**
 * Bağımlılık kapısı: requirements.txt DEĞİŞTİYSE kanal DTA'yı güncelleyemez
 * (runtime ve wheel deposu setup ile gelir; yeni bağımlılık sessizce
 * ImportError'a dönüşürdü). Önceki manifestte hash yoksa (ilk yayın) taban
 * olarak bugünkü değer yazılır — engel değil.
 */
export function assertDtaDepsUnchanged(prevManifest, requirementsText) {
  const next = sha256Text(requirementsText);
  const prev = typeof prevManifest?.dtaRequirementsSha256 === "string"
    ? prevManifest.dtaRequirementsSha256
    : "";
  if (prev && prev !== next) {
    throw new Error(
      "DTA requirements.txt değişti — kanal runtime/wheel güncellemez, yeni bağımlılık setup ister. " +
        "Setup yayınlayın ya da yalnız uygulama için --no-dta kullanın."
    );
  }
  return next;
}
