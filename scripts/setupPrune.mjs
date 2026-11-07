#!/usr/bin/env node
/**
 * setupPrune.mjs — setup arşivinde SAKLAMA PENCERESİ (disk şişmesini durdurur).
 *
 * Neden: her sürümde aynı setup ÜÇ yere tam kopya olarak yazılıyor —
 * `KURULUM_PAKETLERI/`, `modules/dft_packager/dist/` ve
 * `target/release/bundle/nsis/`. Hiçbiri silinmediği için 200 MB'lık bir paket
 * başına ~600 MB birikiyor; 50 sürüm ~30 GB. Operatör şikâyeti: "sürekli setup
 * kuruyoruz, disk doluyor".
 *
 * Ne yapar: her KLASÖR + ÜRÜN için EN YENİ `keep` sürümü bırakır, kalanları
 * siler (`--apply`). Varsayılan KURU koşumdur: ne silineceğini ve kaç bayt
 * kazanılacağını yazar.
 *
 * Kapılar (uydurma yok):
 *   • Yalnız TANINAN setup adları eşleşir (`SETUP_PATTERNS`); taşınabilir
 *     ikililer (`votex-elic.exe`), manifestler, raporlar DOKUNULMAZ — kanal
 *     yayını bu dosyalara bağlıdır.
 *   • Pencere içindeki en yeni sürüm HER ZAMAN kalır (`keep` en az 1).
 *   • Sürüm karşılaştırması TEK kaynaktan: `installerScan.compareVersions`
 *     (ikinci bir sürüm kuralı yazılmaz).
 *   • Silme geri alınamaz: bu yüzden varsayılan kuru, `--apply` açık ister.
 *     Eski paketler kanıt yüzeyidir (`reports/installer-scan`) — pencereyi
 *     daraltmak o kanıtı da budar; `--keep` ile bilinçli seçilir.
 *
 * Kullanım:
 *   node scripts/setupPrune.mjs                    ← kuru: ne silinir, ne kazanılır
 *   node scripts/setupPrune.mjs --apply            ← uygula (varsayılan keep = 2)
 *   node scripts/setupPrune.mjs --apply --keep 3
 *   node scripts/setupPrune.mjs --apply --all      ← ARSIV + karantina dahil (kendi pencereleriyle)
 *   node scripts/setupPrune.mjs --apply --include-quarantine --keep 1
 *   node scripts/setupPrune.mjs --json             ← makine okunur plan
 */

import { existsSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { compareVersions } from "./installerScan.mjs";

const ROOT = join(import.meta.dirname, "..");

/** Varsayılan saklama penceresi (klasör + ürün başına). */
export const DEFAULT_KEEP = 2;

/** Setup kopyalarının yazıldığı yerler (release'in ürettiği üç yol). */
export const SETUP_DIRS = [
  "KURULUM_PAKETLERI",
  "modules/dft_packager/dist",
  "target/release/bundle/nsis",
];

/**
 * Karantina (kırık paketler `installerCleanup` ile buraya TAŞINIR). Varsayılan
 * taramaya GİRMEZ: taşınmış dosya `--restore` ile geri alınabilir olmalı. Ama
 * disk baskısının en büyük kalemi çoğu zaman burasıdır (ölçüm: 112 Artemis
 * paketi) — `--include-quarantine` bilinçli tercihle tarar.
 */
export const QUARANTINE_SETUP_DIR = "KURULUM_PAKETLERI/_kirik-artemis";

/**
 * Eski sürüm arşivi — setup üretiminin ÜÇ klasörüne girmeyen ayrı kova.
 * Ölçüldü (0.4.452): 49 paket / 12 GB; `--all` olmadan hiçbir pencere onu
 * görmediği için disk burada şişiyordu.
 */
export const ARCHIVE_SETUP_DIR = "KURULUM_PAKETLERI/ARSIV";

/** Eski sürüm arşivinde TUTULAN sürüm sayısı (klasör + ürün). */
export const ARCHIVE_KEEP = 6;

/** Karantinada tutulan sürüm sayısı — kırık paket kanıtı, yalnız en yenisi. */
export const QUARANTINE_KEEP = 1;

/** `--all`: üretim klasörleri + arşiv + karantina (disk baskısının tüm kalemleri). */
export const ALL_SETUP_DIRS = [...SETUP_DIRS, ARCHIVE_SETUP_DIR, QUARANTINE_SETUP_DIR];

/** Klasöre özel pencere; listede olmayan klasör `keep` ile koşar. */
export const KEEP_BY_DIR = {
  [ARCHIVE_SETUP_DIR]: ARCHIVE_KEEP,
  [QUARANTINE_SETUP_DIR]: QUARANTINE_KEEP,
};

/**
 * Tanınan setup adları → ürün + sürüm. Yeni bir paket adı eklerken buraya yaz;
 * tanınmayan dosya plana GİRMEZ (yanlış dosya silinmesin).
 */
export const SETUP_PATTERNS = [
  { product: "votex", pattern: /^Votex_(\d+\.\d+\.\d+)_Kurulum\.exe$/i },
  { product: "votex", pattern: /^Votex_(\d+\.\d+\.\d+)_x64-setup\.exe$/i },
  { product: "votex", pattern: /^DFT_Suite_Setup_(\d+\.\d+\.\d+)\.exe$/i },
  { product: "artemis", pattern: /^VotexArtemis_(\d+\.\d+\.\d+)_Kurulum\.exe$/i },
  { product: "artemis", pattern: /^VotexArtemis_Setup_(\d+\.\d+\.\d+)\.exe$/i },
];

/** Setup adından `{product, version}`; tanınmıyorsa `null`. */
export function parseSetupName(name) {
  const text = String(name ?? "");
  for (const { product, pattern } of SETUP_PATTERNS) {
    const match = pattern.exec(text);
    if (match) return { product, version: match[1] };
  }
  return null;
}

/**
 * Saklama planı — SAF karar (dosya sistemi yalnız enjekte edilen okuyucularla).
 *
 * @param {{dirs?:string[], keep?:number, exists?:Function, list?:Function, sizeOf?:Function}} [options]
 * @returns {{keep:Array, remove:Array, keepBytes:number, removeBytes:number}}
 */
export function retentionPlan({
  dirs = SETUP_DIRS,
  keep = DEFAULT_KEEP,
  keepByDir = {},
  exists = existsSync,
  list = readdirSync,
  sizeOf = (path) => statSync(path).size,
} = {}) {
  const window = Math.max(1, Number.isFinite(Number(keep)) ? Math.floor(Number(keep)) : DEFAULT_KEEP);
  // Klasöre özel pencere: çağıran MUTLAK yol verebilir (`pruneSetups` çözer),
  // `KEEP_BY_DIR` ise GÖRELİ anahtar taşır — bu yüzden eşleşme ayraç/ön ek
  // farkını yok sayar. Ölçüldü (0.4.452): yalnız `keepByDir[dir]` bakmak
  // ARSIV'de pencereyi 2'ye düşürüyor ve 8 dosyayı plana yazıyordu.
  const normaliseDir = (path) => String(path ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  const overrides = Object.entries(keepByDir ?? {}).map(([dir, keepValue]) => [
    normaliseDir(dir),
    keepValue,
  ]);
  const windowFor = (dir) => {
    const target = normaliseDir(dir);
    const hit = overrides.find(([key]) => target === key || target.endsWith(`/${key}`));
    const own = hit?.[1];
    return Math.max(1, Number.isFinite(Number(own)) ? Math.floor(Number(own)) : window);
  };
  const groups = new Map();

  for (const dir of Array.isArray(dirs) ? dirs : []) {
    if (!exists(dir)) continue;
    for (const name of list(dir)) {
      const parsed = parseSetupName(name);
      if (!parsed) continue;
      const path = join(dir, name);
      let bytes = 0;
      try {
        bytes = Number(sizeOf(path)) || 0;
      } catch {
        bytes = 0;
      }
      const key = `${dir}|${parsed.product}`;
      if (!groups.has(key)) groups.set(key, { dir, product: parsed.product, files: [], window: windowFor(dir) });
      groups.get(key).files.push({ name, path, dir, product: parsed.product, version: parsed.version, bytes });
    }
  }

  const kept = [];
  const remove = [];
  for (const group of groups.values()) {
    const sorted = [...group.files].sort((a, b) => compareVersions(b.version, a.version));
    const groupWindow = Number.isFinite(group.window) ? group.window : window;
    sorted.forEach((file, index) => {
      (index < groupWindow ? kept : remove).push(file);
    });
  }

  const total = (rows) => rows.reduce((sum, row) => sum + (Number(row.bytes) || 0), 0);
  return { keep: kept, remove, keepBytes: total(kept), removeBytes: total(remove) };
}

/** Baytı okunur yazar (kuru koşum çıktısı). */
export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace(".", ",")} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1).replace(".", ",")} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1).replace(".", ",")} KB`;
  return `${Math.round(n)} B`;
}

/**
 * Planı uygular (yalnız `apply` true ise siler).
 *
 * @returns {{plan:Object, removed:Array, failed:Array}}
 */
export function pruneSetups({ dirs, keep, keepByDir, apply = false, remove = unlinkSync, ...readers } = {}) {
  const plan = retentionPlan({ dirs, keep, keepByDir, ...readers });
  const removed = [];
  const failed = [];
  if (!apply) return { plan, removed, failed };
  for (const file of plan.remove) {
    try {
      remove(file.path);
      removed.push(file);
    } catch (error) {
      failed.push({ ...file, error: String(error?.message ?? error) });
    }
  }
  return { plan, removed, failed };
}

function main() {
  const argv = process.argv.slice(2);
  let apply = false;
  let keep = DEFAULT_KEEP;
  let json = false;
  let includeQuarantine = false;
  let all = false;
  let dirs = SETUP_DIRS;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") apply = true;
    else if (a === "--json") json = true;
    else if (a === "--include-quarantine") includeQuarantine = true;
    else if (a === "--all") all = true;
    else if (a === "--keep") {
      keep = Number(argv[++i]);
      if (!Number.isFinite(keep) || keep < 1) {
        console.error("❌ --keep en az 1 olmalı (0 penceresi her şeyi siler).");
        process.exit(1);
      }
    } else if (a === "--dir") {
      const value = argv[++i];
      if (!value) {
        console.error("❌ --dir bir klasör ister.");
        process.exit(1);
      }
      dirs = [value];
    } else if (a === "-h" || a === "--help") {
      console.log(
        "Kullanım: node scripts/setupPrune.mjs [--apply] [--keep N] [--all] [--include-quarantine] [--dir <klasör>] [--json]\n" +
          "  Saklama penceresi: her klasör+ürün için en yeni N setup kalır (varsayılan 2).\n" +
          `  --all: üretim klasörleri (--keep) + ${ARCHIVE_SETUP_DIR} (${ARCHIVE_KEEP}) + ${QUARANTINE_SETUP_DIR} (${QUARANTINE_KEEP}).\n` +
          "  Varsayılan KURU koşumdur; silmek için --apply gerekir.",
      );
      return;
    } else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      process.exit(1);
    }
  }

  const chosen = all ? ALL_SETUP_DIRS : includeQuarantine ? [...dirs, QUARANTINE_SETUP_DIR] : dirs;
  const windows = all ? KEEP_BY_DIR : {};
  const resolved = chosen.map((dir) =>
    dir.startsWith("/") || /^[A-Za-z]:/.test(dir) ? dir : join(ROOT, dir),
  );
  const { plan, removed, failed } = pruneSetups({ dirs: resolved, keep, keepByDir: windows, apply });

  if (json) {
    console.log(
      JSON.stringify(
        {
          keep: plan.keep.map((f) => ({ path: f.path, product: f.product, version: f.version, bytes: f.bytes })),
          remove: plan.remove.map((f) => ({ path: f.path, product: f.product, version: f.version, bytes: f.bytes })),
          keepBytes: plan.keepBytes,
          removeBytes: plan.removeBytes,
          applied: apply,
          removed: removed.map((f) => f.path),
          failed,
        },
        null,
        2,
      ),
    );
    process.exit(failed.length ? 1 : 0);
  }

  console.log(`\n📦 Setup arşivi — saklama penceresi ${keep} (klasör + ürün)`);
  console.log(
    `   kalan ${plan.keep.length} dosya · ${formatBytes(plan.keepBytes)}` +
      ` · plan dışı ${plan.remove.length} dosya · ${formatBytes(plan.removeBytes)}`,
  );
  for (const file of plan.remove) {
    const mark = removed.some((r) => r.path === file.path) ? "🗑️ " : "•";
    console.log(`   ${mark} ${file.product} ${file.version}  ${formatBytes(file.bytes).padStart(9)}  ${file.path}`);
  }
  if (!plan.remove.length) console.log("   ✅ Silinecek dosya yok — arşiv pencerede.");
  if (!apply) console.log("\n   (kuru koşum — silmek için --apply)");
  for (const bad of failed) console.error(`   ❌ silinemedi: ${bad.path} — ${bad.error}`);
  process.exit(failed.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
