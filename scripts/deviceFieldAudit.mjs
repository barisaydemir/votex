#!/usr/bin/env node
/**
 * deviceFieldAudit.mjs — cihazın HAM kayıtlarındaki 12 alanı ÖLÇER ve raporlar.
 *
 * Neden: program hattı yalnız `#2/#3` (konum) + `#4/#5/#6` (manyetik) alanlarını
 * tüketiyor; cihaz 12 alan gönderiyor. "Diğer alanlar ne?" sorusu firmware
 * belgesi olmadan ancak VERİDEN yanıtlanır.
 *
 * SINIFLANDIRMA KURALI BURADA DEĞİL: ölçüm + imza kuralları
 * `ui/device/fieldSignatures.js`tedir (cihaz rol ekranı da aynı modülü okur).
 * Bu betik yalnız dosya/klasör okur, markdown basar ve çıktıyı yazar —
 * ikinci bir eşik/karar yolu yazma.
 *
 * Kullanım:
 *   node scripts/deviceFieldAudit.mjs                       # tüm kayıtlar + rapor
 *   node scripts/deviceFieldAudit.mjs --file cihaz-ble-...  # tek dosya
 *   node scripts/deviceFieldAudit.mjs --dir "C:\\veri" --no-write
 *
 * Çıktı: `reports/cihaz-alanlari/latest.md` + `latest.json` (--no-write kapatır).
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";

import {
  POSITION_MAX_WITHIN_SD,
  TRIAD_MAX_CROSS_CORR,
  TRIAD_MAX_CV,
  auditRecording,
  combinedFieldRows,
  parseRecording,
} from "../ui/device/fieldSignatures.js";


// Saf ölçüm yardımcıları tek kaynaktan gelir; mevcut çağıranlar/testler bu
// adlarla okumaya devam etsin diye yeniden dışa açılır.
export {
  POSITION_MAX_WITHIN_SD,
  POSITION_MIN_RANGE,
  TRIAD_MAX_CROSS_CORR,
  TRIAD_MAX_CV,
  TRIAD_MAX_Z,
  auditRecording,
  circularCorrelation,
  combinedFieldRows,
  fieldSignature,
  leastSquares,
  measureStreamSignatures,
  parseRecording,
} from "../ui/device/fieldSignatures.js";

/** Kayıt klasörleri — uygulamanın kendi yolları (Votex + VotexArtemis). */
export function defaultRecordingDirs() {
  const roaming = process.env.APPDATA || join(homedir(), "AppData", "Roaming");
  return [join(roaming, "Votex", "recordings"), join(roaming, "VotexArtemis", "recordings")];
}

const REPORT_DIR = resolve("reports", "cihaz-alanlari");

/** Markdown için sayı biçimi (Türkçe ondalık). */
function fmt(v, digits = 2) {
  if (v == null || Number.isNaN(v)) return "—";
  return String(Number.isInteger(v) ? v : Number(v).toFixed(digits)).replace(".", ",");
}

/** Markdown raporu — yalnız ÖLÇÜLEN sayılar ve testler. */
export function buildMarkdown({ files, dirs, generatedAt }) {
  const rows = combinedFieldRows(files);
  const out = [];
  out.push("# Cihaz alanları — ölçülen envanter");
  out.push("");
  out.push(`Tarih: ${generatedAt} · kayıt: **${files.length}** dosya · ` +
    `satır: **${files.reduce((s, f) => s + f.audit.rows, 0)}**`);
  out.push("");
  out.push(`Kaynak: ${dirs.join(" · ")}`);
  out.push("");
  out.push("> Alan **adları** firmware'de tanımlıdır ve bu depoda belge yoktur; burada yalnız");
  out.push("> ÖLÇÜLEN imzalar yazılır. \"tanımsız\" = veri o alanı adlandırmaya yetmiyor.");
  out.push("> Hücre içi sd: aynı 5 cm hücrede tekrar eden okumaların yayılımı (cihaz gürültüsü).");
  out.push("");
  out.push("## Özet (tüm kayıtlar)");
  out.push("");
  out.push("| Alan | Aralık (tüm kayıtlar) | Hücre içi sd | CV | İmza |");
  out.push("|---|---|---|---|---|");
  for (const r of rows) {
    out.push(`| #${r.field} | ${fmt(r.min, 0)}…${fmt(r.max, 0)} | ${fmt(r.withinCellSd)} | ${fmt(r.cv, 0)}% | ${r.signature} |`);
  }
  out.push("");
  out.push("## Testler (kayıt başına)");
  out.push("");
  out.push("| Kayıt | satır | \\|B\\| p50 / max | #7-#9 büyüklük p50 / CV | anomali zirve z | #7-#9 ↔ #4-#6 korel. | #10 | #12~konum R² |");
  out.push("|---|---|---|---|---|---|---|---|");
  for (const f of files) {
    const a = f.audit;
    out.push(
      `| ${f.name} | ${a.rows} | ${fmt(a.anomalies.magMedian, 0)} / ${fmt(a.anomalies.magMax, 0)} | ` +
        `${fmt(a.anomalies.triadMagnitude.median, 0)} / ${fmt(a.anomalies.triadMagnitude.cv * 100, 1)}% | ` +
        `${fmt(a.anomalies.triadAtMagPeaksZ)} | ` +
        `${(a.anomalies.triadVsMagComponents ?? []).map((v) => fmt(v)).join(" / ")} | ` +
        `${fmt(a.fields[9].min, 0)}…${fmt(a.fields[9].max, 0)} | ${fmt(a.field12PositionR2?.r2)} |`,
    );
  }
  out.push("");
  out.push("## Ne ölçüldü, ne ÖLÇÜLMEDİ");
  out.push("");
  out.push("- **#2/#3**: hücre içi yayılım ≈ 1,3 cm, açıklığı yüzlerce cm → **konum**; profil");
  out.push("  `votex-ble-12` bu iki alanı zaten Konum X/Y olarak eşliyor.");
  out.push("- **#4/#5/#6**: sıfır merkezli, |B| en büyüğü ortancanın > 5 katı → **manyetik anomali**");
  out.push("  bileşenleri (hattın bugün kullandığı tek sensör).");
  out.push("- **#7/#8/#9**: üçlünün büyüklüğü kayıttan kayıda **neredeyse sabit** (p50 ≈ 220–251,");
  out.push("  CV %0,5–8) ve bu değer |B46| ortancası 32 iken de 428 iken de aynı; bileşen");
  out.push("  korelasyonu #4-#6 ile **≈ 0** (en büyük |r| 0,29) → **sabit büyüklüklü yön");
  out.push("  vektörü** (oryantasyon/referans adayı), anomali kanalı DEĞİL. Hangi fiziksel");
  out.push("  sensör olduğu veriden çıkmıyor; anomali hattına bu üçlüyü bağlama.");
  out.push("- **#1**: tamsayı, ±yüzler aralığında, +1'lik adım payı %1–9 → **sayaç DEĞİL**,");
  out.push("  mod 256/65536 sarma testi de geçmiyor → **tanımsız**.");
  out.push("- **#10**: tamsayı, -33 086…11 864 sıçramalar; |B| türevi ve hız ile korelasyonu");
  out.push("  ≈ 0 (|r| < 0,15), 65536 sarma testi geçmiyor → **tanımsız** (firmware gerekir).");
  out.push("- **#11**: tüm kayıtlarda tam olarak 0 → kullanılmıyor görünüyor.");
  out.push("- **#12**: hücre içi yayılım ≈ 2,3 cm, X/Y ile doğrusal bağlı (R² 0,38–0,93) ama");
  out.push("  kat edilen yolla bağlı DEĞİL (|r| < 0,4) → **konum benzeri**, kimlik yok;");
  out.push("  X/Y'nin yerine kullanma.");
  out.push("");
  out.push("## Alanı adlandırmanın tek dürüst yolu: kimlik testi");
  out.push("");
  out.push("1. Cihaz masada dursun, 30 sn kaydet → **gürültü tabanı** (hangi alan oynuyor).");
  out.push("2. Cihazı 90° çevir, 20 sn kaydet → **yönle dönen** üçlü (pusula/manyetik) belli olur.");
  out.push("3. Mıknatısı 10 cm yaklaştır → **manyetik** kanal anında sıçrar.");
  out.push("4. Cihazı 1 m sabit hızla kaydır → konum/encoder alanı doğrusal artar.");
  out.push("5. Eliyle 30 sn ısıt → sıcaklık/drift kanalı yavaş kayar.");
  out.push("");
  out.push("Bu beş kayıttan sonra `node scripts/deviceFieldAudit.mjs` aynı alanları karşılaştırır ve");
  out.push("kimlik **ölçümle** yazılır (uydurma ad yok).");
  return out.join("\n");
}

function readDir(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith(".bin"))
    .map((n) => {
      const full = join(dir, n);
      return { name: n, path: full, size: statSync(full).size };
    })
    .filter((f) => f.size > 0);
}

function main(argv = process.argv.slice(2)) {
  let dirArg = "";
  let fileArg = "";
  let write = true;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--dir") dirArg = argv[++i] ?? "";
    else if (a === "--file") fileArg = argv[++i] ?? "";
    else if (a === "--no-write") write = false;
    else if (a === "-h" || a === "--help") {
      console.log("Kullanım: node scripts/deviceFieldAudit.mjs [--dir <klasör>] [--file <ad>] [--no-write]");
      return 0;
    }
  }
  const dirs = dirArg ? [dirArg] : defaultRecordingDirs().filter((d) => existsSync(d));
  const recordings = dirs.flatMap((dir) => readDir(dir).map((f) => ({ ...f, dir })));
  const selected = fileArg ? recordings.filter((f) => f.name.includes(fileArg)) : recordings;
  if (!selected.length) {
    console.error(`❌ Kayıt bulunamadı (${dirs.join(", ") || "klasör yok"}) — --dir ile klasör verin.`);
    return 1;
  }

  const files = selected.map((rec) => {
    const { rows, bad } = parseRecording(readFileSync(rec.path, "utf8"));
    return { name: rec.name, bytes: rec.size, bad, audit: auditRecording(rows) };
  });

  const rows = combinedFieldRows(files);
  console.log(`\n📊 ${files.length} kayıt · ${files.reduce((s, f) => s + f.audit.rows, 0)} satır`);
  console.log("   alan  aralık (tüm kayıtlar)   hücre-içi sd   cv     imza");
  for (const r of rows) {
    console.log(
      `   #${String(r.field).padEnd(3)} ${`${fmt(r.min, 0)}…${fmt(r.max, 0)}`.padEnd(22)} ` +
        `${fmt(r.withinCellSd).padStart(12)} ${`${fmt(r.cv, 0)}%`.padStart(6)}  ${r.signature}`,
    );
  }
  const cross = Math.max(
    ...files.map((f) =>
      Math.max(...(f.audit.anomalies.triadVsMagComponents ?? [0]).map((v) => Math.abs(v ?? 0))),
    ),
  );
  const triadCv = files
    .map((f) => f.audit.anomalies.triadMagnitude.cv)
    .sort((a, b) => a - b)[Math.floor(files.length / 2)];
  console.log(
    `\n🔬 #7-#9 büyüklük CV (ortanca) ${fmt(triadCv * 100, 1)}% · #4-#6 ile en büyük |r| ${fmt(cross)} ` +
      `→ ${cross <= TRIAD_MAX_CROSS_CORR && triadCv <= TRIAD_MAX_CV ? "anomali kanalı DEĞİL (yön vektörü)" : "anomaliyle bağlı"}`,
  );
  const posNoise = rows.filter((r) => r.signature === "konum").map((r) => r.withinCellSd);
  if (posNoise.length) {
    console.log(`🔬 konum alanlarında hücre içi yayılım ≈ ${fmt(Math.max(...posNoise))} cm (sınır ${POSITION_MAX_WITHIN_SD})`);
  }

  const generatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
  const markdown = buildMarkdown({ files, dirs, generatedAt });
  if (write) {
    mkdirSync(REPORT_DIR, { recursive: true });
    writeFileSync(join(REPORT_DIR, "latest.md"), `${markdown}\n`, "utf8");
    writeFileSync(
      join(REPORT_DIR, "latest.json"),
      `${JSON.stringify(
        {
          generatedAt,
          dirs,
          files: files.map((f) => ({
            name: f.name,
            bytes: f.bytes,
            bad: f.bad,
            audit: f.audit,
          })),
          signatures: rows,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    console.log("\n✅ Rapor yazıldı: reports/cihaz-alanlari/latest.md · .json");
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}
