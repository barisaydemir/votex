#!/usr/bin/env node
/**
 * installerCleanup.mjs — kırık Artemis kurulum paketlerini İNDİRME YÜZEYİNDEN
 * (KURULUM_PAKETLERI kökü) çeker ve yerine ÇALIŞAN sürümü işaret eder.
 *
 * Neden: `{userprofile}` sabiti Artemis betiğinde 0.4.151'den 0.4.333'e kadar
 * vardı; o paketler kurulum sonunda "Unknown constant" ile duruyordu. Klasörde
 * durdukça operatör (ve paylaşan herkes) yanlışlıkla eskisini çalıştırıyor —
 * ekran görüntüsündeki 0.4.333 vakası tam olarak buydu.
 *
 * Ne yapar:
 *   • Hükmü ÜRETMEZ: kırık listesi `installerScan` satırlarından gelir
 *     (statik kanıt + ölçüm + belgelenmiş sınıf; tek kaynak).
 *   • SİLMEZ: dosyaları `KURULUM_PAKETLERI/_kirik-artemis/` altına TAŞIR
 *     (geri alınabilir: `--restore`).
 *   • Kök klasöre `ARTEMIS-OKU.txt` bırakır: hangi sürümler çekildi, hangi
 *     dosya çalışıyor, kanıt nerede (reports/installer-scan/latest.md).
 *
 * Kullanım:
 *   node scripts/installerCleanup.mjs                ← neler taşınacak (kuru)
 *   node scripts/installerCleanup.mjs --apply        ← taşı + işaretçiyi yaz
 *   node scripts/installerCleanup.mjs --restore      ← taşınanları geri al
 *   node scripts/installerCleanup.mjs --pointer-only ← yalnız işaretçiyi tazele
 *   node scripts/installerCleanup.mjs --include-suspect / --only-measured
 */

import { existsSync, mkdirSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  GATED_FROM,
  PRODUCTS,
  compareVersions,
  scanArchive,
} from "./installerScan.mjs";

const ROOT = join(import.meta.dirname, "..");
const ARCHIVE = join(ROOT, "KURULUM_PAKETLERI");
/** Karantina: kök klasörün DIŞINDA değil, içinde ama ayrı adla — aranınca görünmez. */
export const QUARANTINE_DIR = "_kirik-artemis";
export const POINTER_FILE = "ARTEMIS-OKU.txt";

/** Kırık sayılan kanıt seviyeleri (ölçülmüş/statik/belgelenmiş). */
export const BROKEN_STATES = ["measured-fail", "static-broken", "documented-broken"];
/** Aynı betik sınıfını taşıyan ama ölçülmemiş sürümler (varsayılan: çekilir). */
export const SUSPECT_STATE = "documented-suspect";

/**
 * Çekilecek satırlar. `includeSuspect`: ölçülmemiş ama aynı sınıftaki sürümler
 * de indirme yüzeyinden çekilsin mi (operatör isteği: 0.4.151–0.4.333).
 */
export function rowsToWithdraw(rows, options = {}) {
  return (Array.isArray(rows) ? rows : []).filter((row) => isWithdrawable(row, options));
}

/** Tek satır çekilecek mi? (tek kaynak — `rowsToWithdraw` de bunu okur) */
export function isWithdrawable(row, { includeSuspect = true } = {}) {
  const states = includeSuspect ? [...BROKEN_STATES, SUSPECT_STATE] : BROKEN_STATES;
  return states.includes(row?.state);
}

/**
 * En yüksek sürümlü ÇALIŞAN paket (kırık listede olmayanlar arasından).
 * KARANTİNADAKİ dosya "çalışan paket" SAYILMAZ: işaretçi download yüzeyinde
 * GERÇEKTEN duran bir dosyayı göstermek zorundadır. Sandbox ölçümü eskiden
 * şüpheli bir sürümü "kuruldu" yapabilir — o zaman en yüksek çalışan sürüm o
 * olur ve karantinadaki dosyayı işaret ederdi (operatör bulamazdı).
 */
export function newestWorking(rows, product = "artemis") {
  const working = rows
    .filter((row) => row.product === product && !isWithdrawable(row) && !row.quarantined)
    .sort((a, b) => compareVersions(b.version, a.version));
  return working[0] ?? null;
}

/**
 * Taşıma planı: kaynak → hedef. Zaten karantinada olan ya da kaynakta
 * bulunmayan dosya plana girmez (idempotent).
 */
export function movePlan({ rows, archiveDir, quarantineDir = QUARANTINE_DIR, exists = existsSync }) {
  const plan = [];
  for (const row of rows) {
    // Tarama karantinayı da görür (kanıt kaybolmasın) — zaten taşınmış olanı
    // yeniden planlama.
    if (row.quarantined) continue;
    const from = join(archiveDir, row.name);
    const to = join(archiveDir, quarantineDir, row.name);
    if (!exists(from)) continue;
    plan.push({ name: row.name, version: row.version, product: row.product, from, to });
  }
  return plan;
}

/** Kök klasöre bırakılan işaretçi metni (çalışan sürüm + kanıt + geri alma). */
export function pointerText({ withdrawn = [], newest = null, quarantineDir = QUARANTINE_DIR } = {}) {
  const versions = withdrawn
    .map((row) => row.version)
    .sort(compareVersions);
  const range = versions.length ? `${versions[0]} – ${versions[versions.length - 1]}` : "yok";
  const proven = withdrawn.filter(
    (row) => BROKEN_STATES.includes(row.state) && row.state !== "measured-fail",
  );
  const suspect = withdrawn.filter((row) => row.state === SUSPECT_STATE);
  const measuredFail = withdrawn.filter((row) => row.state === "measured-fail");
  const measuredOk = withdrawn.filter((row) => row.state === "measured-ok");

  const lines = [
    "ARTEMIS KURULUM — OKU",
    "=====================",
    `(bu dosya: ${POINTER_FILE} · KURULUM_PAKETLERI kökünde) — paylaşırken birlikte gönderin.`,
    "",
    `Bu klasördeki VotexArtemis paketlerinden ${withdrawn.length} tanesi geri çekildi`,
    `(${range}): ${QUARANTINE_DIR} altına taşındı.`,
    "",
    newest
      ? `ÇALIŞAN PAKET: ${newest.name}`
      : "ÇALIŞAN PAKET: bu klasörde doğrulanmış Artemis paketi yok — yeni sürüm üretin.",
    newest ? "Bu dosyayı kullanın; altındaki eski sürümleri değil." : "",
    "",
    "Neden: Artemis kurulum betiği 0.4.151'den 0.4.333'e kadar tanımsız",
    "`{userprofile}` sabitini okuyordu. Kurulum dosyaları kopyaladıktan sonra",
    "runtime adımında \"Runtime error: Internal error: Unknown constant\"",
    "verip yarıda kalıyordu. 0.4.334'te düzeltildi.",
    "",
    `Kanıt: reports/installer-scan/latest.md (yeniden: node scripts/installerScan.mjs)`,
    `  · statik kanıtla kırık: ${proven.length} paket`,
    `  · aynı betik sınıfı, ölçülmedi (şüpheli): ${suspect.length} paket`,
    measuredFail.length
      ? `  · sandbox'ta ölçüldü, kurulamadı: ${measuredFail.length} paket`
      : "",
    measuredOk.length
      ? `  · sandbox'ta ölçüldü, kuruldu ama ESKİ sürüm: ${measuredOk.length} paket (kullanmayın)`
      : "",
    `  · duman testi ${GATED_FROM} ve sonrasında gerçek kurulum yapar`,
    suspect.length
      ? `  · şüphelileri ölçmek için: node scripts/installerVerify.mjs --run`
      : "",
    "",
    "Geri almak için (eski paketleri tekrar köke taşır):",
    "  node scripts/installerCleanup.mjs --restore",
    "",
    "Not: yeni sürümler bu klasöre eklenir; her zaman EN YÜKSEK sürümlü",
    "VotexArtemis_*_Kurulum.exe dosyasını seçin.",
    "",
  ];
  return lines.filter((line) => line !== undefined).join("\n");
}

/** Karantinadaki paketleri köke geri taşır (silme yok). */
export function restorePlan({ archiveDir, quarantineDir = QUARANTINE_DIR, exists = existsSync } = {}) {
  const dir = join(archiveDir, quarantineDir);
  if (!exists(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /\.exe$/i.test(name))
    .sort()
    .map((name) => ({ name, from: join(dir, name), to: join(archiveDir, name) }));
}

function moveFile({ from, to }) {
  mkdirSync(dirname(to), { recursive: true });
  renameSync(from, to);
}

function printHelp() {
  console.log(
    "Kullanım: node scripts/installerCleanup.mjs [--apply|--restore|--pointer-only]\n" +
      "         [--include-suspect|--only-measured] [--dir <arşiv>]\n" +
      "  Kırık Artemis paketlerini KURULUM_PAKETLERI kökünden " +
      `${QUARANTINE_DIR}/ altına taşır ve ${POINTER_FILE} işaretçisini yazar.\n` +
      "  Varsayılan KURU koşumdur (hiçbir dosya taşınmaz).",
  );
}

function main() {
  const argv = process.argv.slice(2);
  let archiveDir = ARCHIVE;
  let apply = false;
  let restore = false;
  let pointerOnly = false;
  let includeSuspect = true;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") apply = true;
    else if (a === "--restore") restore = true;
    else if (a === "--pointer-only") pointerOnly = true;
    else if (a === "--include-suspect") includeSuspect = true;
    else if (a === "--only-measured") includeSuspect = false;
    else if (a === "--dir") archiveDir = argv[++i] ?? archiveDir;
    else if (a === "-h" || a === "--help") return printHelp();
    else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      printHelp();
      process.exit(1);
    }
  }

  if (!existsSync(archiveDir)) {
    console.error(`❌ Arşiv klasörü yok: ${archiveDir}`);
    process.exit(1);
  }

  if (restore) {
    const plan = restorePlan({ archiveDir });
    if (!plan.length) {
      console.log("ℹ️  Geri alınacak dosya yok — karantina boş.");
      return;
    }
    for (const item of plan) {
      if (existsSync(item.to)) {
        console.log(`  ⚠️  kökte zaten var, atlandı: ${item.name}`);
        continue;
      }
      moveFile(item);
      console.log(`  ↺ ${item.name}`);
    }
    console.log(`\n✅ ${plan.length} paket köke geri taşındı.`);
    return;
  }

  // Hüküm ÜRETİLMEZ: kırık listesi taramanın satırlarından gelir.
  const artemis = PRODUCTS.find((item) => item.key === "artemis");
  const { rows } = scanArchive({ dir: archiveDir, product: artemis.key, run: false });
  const withdrawRows = rowsToWithdraw(rows, { includeSuspect });
  const newest = newestWorking(rows, artemis.key);
  const quarantine = join(archiveDir, QUARANTINE_DIR);

  if (pointerOnly) {
    // Yeni sürüm çıktıkça işaretçi tazelenir; karantina yoksa yazılacak bir
    // şey de yok (klasörü boşuna oluşturma).
    const quarantined = existsSync(quarantine)
      ? rows.filter((row) => existsSync(join(quarantine, row.name)))
      : [];
    if (!quarantined.length) {
      console.log("ℹ️  Karantinada kırık Artemis paketi yok — işaretçi gerekmiyor.");
      return;
    }
    mkdirSync(quarantine, { recursive: true });
    writeFileSync(
      join(archiveDir, POINTER_FILE),
      pointerText({ withdrawn: quarantined, newest }),
      "utf-8",
    );
    console.log(`✅ işaretçi tazelendi → ${join(archiveDir, POINTER_FILE)}`);
    return;
  }

  const plan = movePlan({ rows: withdrawRows, archiveDir });
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║  KIRIK ARTEMIS PAKETLERİ — İNDİRME YÜZEYİNDEN ÇEK ║");
  console.log("╚══════════════════════════════════════════════════╝");
  console.log(`📂 arşiv:       ${archiveDir}`);
  console.log(`🚚 karantina:   ${join(archiveDir, QUARANTINE_DIR)}`);
  console.log(`🟢 çalışan:     ${newest ? newest.name : "(yok)"}`);
  console.log(`📋 hüküm:       ${rows.length} paket tarandı · ${withdrawRows.length} geri çekilecek`);
  if (!includeSuspect) console.log("   (yalnız kanıtlı kırıklar — şüpheliler yerinde kalıyor)");
  for (const item of plan) {
    const size = (statSync(item.from).size / (1024 * 1024)).toFixed(1);
    console.log(`  • ${item.name} (${size} MB)`);
  }
  if (!plan.length) {
    console.log("  (taşınacak dosya yok — hepsi zaten karantinada)");
  }

  if (!apply) {
    console.log("\n▶ kuru koşum — hiçbir dosya taşınmadı. Uygulamak için: --apply");
    return;
  }

  let moved = 0;
  for (const item of plan) {
    if (existsSync(item.to)) {
      // Kökte ve karantinada aynı ad varsa kökteki kopya kaldırılmaz: elle
      // bakılacak bir durumdur, sessizce silmek veri kaybı olur.
      console.log(`  ⚠️  karantinada zaten var, kökte bırakıldı: ${item.name}`);
      continue;
    }
    moveFile(item);
    moved += 1;
  }

  const withdrawn = rows.filter((row) => existsSync(join(quarantine, row.name)));
  writeFileSync(join(archiveDir, POINTER_FILE), pointerText({ withdrawn, newest }), "utf-8");
  writeFileSync(
    join(quarantine, "OKU.txt"),
    [
      "Bu klasör: kurulamayan Artemis paketleri (0.4.151 – 0.4.333 aralığı).",
      "Saklanıyor (silinmedi) — kanıt/arşiv. Geri almak için:",
      "  node scripts/installerCleanup.mjs --restore",
      "Çalışan paket KURULUM_PAKETLERI kökündeki en yüksek sürümdedir.",
      "",
    ].join("\n"),
    "utf-8",
  );
  console.log(`\n✅ ${moved} paket karantinaya taşındı · işaretçi: ${POINTER_FILE}`);
  console.log(`   geri almak için: node scripts/installerCleanup.mjs --restore`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
