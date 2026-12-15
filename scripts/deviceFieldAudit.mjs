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
  signatureAudits,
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

const medianOf = (values) => {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  return list[Math.floor((list.length - 1) / 2)];
};

/**
 * Raporun kanıt sütunu — sınıflandırıcının kullandığı aynı audit
 * alanlarından türetilir; burada ikinci bir karar/eşik yoktur.
 */
function reportEvidence(field, signature, files) {
  const audits = signatureAudits(files);
  if (field === 2 || field === 3) {
    const evidence = audits.map((a) => a.position).filter(Boolean);
    if (!evidence.length) return "çift kanıtı yok";
    const cv = medianOf(evidence.map((e) => e.cv));
    const walk = medianOf(evidence.map((e) => e.walk?.progress));
    const kinds = [...new Set(evidence.map((e) => e.kind).filter(Boolean))].join("/");
    return `çift |CV| %${fmt((cv ?? 0) * 100, 1)} · yürüyüş ilerlemesi %${fmt(
      (walk ?? 0) * 100,
      1,
    )} · kapı: ${kinds || "—"}`;
  }
  if (field >= 4 && field <= 6) {
    const med = medianOf(audits.map((a) => a.anomalies.magMedian));
    const peak = Math.max(...audits.map((a) => a.anomalies.magMax).filter(Number.isFinite));
    const ratio = med > 0 ? peak / med : null;
    return `|B| medyan ${fmt(med, 0)} · zirve ${fmt(peak, 0)} · oran ${fmt(ratio, 1)}×`;
  }
  if (field >= 7 && field <= 9) {
    const cv = medianOf(audits.map((a) => a.anomalies.triadMagnitude?.cv));
    const cross = medianOf(
      audits.map((a) =>
        Math.max(...(a.anomalies.triadVsMagComponents ?? [0]).map((v) => Math.abs(v ?? 0))),
      ),
    );
    return `üçlü büyüklük CV %${fmt((cv ?? 0) * 100, 1)} · #4-#6 ile ortanca en büyük |r| ${fmt(cross)}`;
  }
  if (field === 11) {
    const unique = Math.max(...audits.map((a) => a.fields[10].unique));
    return `her kayıtta ${unique} farklı değer`;
  }
  if (field === 12) {
    const r2 = medianOf(audits.map((a) => a.field12PositionR2?.r2));
    return `X/Y ile R² ${fmt(r2)} · kimlik için kontrollü kayıt gerekir`;
  }
  if (signature === "tanımsız") return "veri bu alanı adlandırmaya yetmiyor";
  return "—";
}

/** Markdown için sayı biçimi (Türkçe ondalık). */
function fmt(v, digits = 2) {
  if (v == null || !Number.isFinite(v)) return "—";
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
  out.push("## Kanal kanıtı (sınıflandırıcıyla aynı metrikler)");
  out.push("");
  out.push("| Alan | İmza | Ölçülen kanıt |");
  out.push("|---|---|---|");
  for (const r of rows) {
    out.push(`| #${r.field} | ${r.signature} | ${reportEvidence(r.field, r.signature, files)} |`);
  }
  out.push("");
  out.push("## Ne ölçüldü, ne ÖLÇÜLMEDİ");
  out.push("");
  for (const r of rows) {
    out.push(`- **#${r.field} — ${r.signature}**: ${reportEvidence(r.field, r.signature, files)}.`);
  }
  out.push("");
  out.push("## Sınır — adlandırma ve kontrollü kayıtların nedeni");
  out.push("");
  out.push("`#2/#3` **konum değildir**; `#7-#9` **yüzey tarama veya cihaz konumu değildir**;");
  out.push("`#1`, `#10`, `#12` **tanımsız/kimliksiz** kalır. Hiçbir alan bu kayıtlarla");
  out.push("\"cihaz konumu\" diye adlandırılmaz. Alan adları firmware'de tanımlıdır ve");
  out.push("depoda belge yoktur; kimlik UYARAN altında ölçülür.");
  out.push("");
  out.push("Pasif kayıt bir alanın **oynadığını** gösterir, **neden** oynadığını göstermez;");
  out.push("bu yüzden duruş, 90° çevirme, mıknatıs yaklaştırma, sabit kaydırma ve ısıtma");
  out.push("kontrollü kayıtları gerekir. Bunlar olmadan aynı hareketi yön, konum veya");
  out.push("gürültü de üretir — bu yüzden aşağıdaki beş uyaran ayrı ayrı kaydedilir.");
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
  const valid = signatureAudits(files);
  const cross = medianOf(
    valid.map((a) =>
      Math.max(...(a.anomalies.triadVsMagComponents ?? [0]).map((v) => Math.abs(v ?? 0))),
    ),
  );
  const triadCv = medianOf(valid.map((a) => a.anomalies.triadMagnitude.cv));
  console.log(
    `\n🔬 #7-#9 büyüklük CV (ortanca) ${fmt(triadCv * 100, 1)}% · #4-#6 ile ortanca en büyük |r| ${fmt(cross)} ` +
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

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/cihaz-alanlari/latest.md",
];
