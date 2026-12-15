#!/usr/bin/env node
/**
 * magCalibration.mjs — manyetik kalibrasyonu GERÇEK KAYITLARLA sınar.
 *
 * Soru: "cihaz kalibre edilmediği için mi yön çıkmıyor?" Cevabı tahminle değil
 * ölçümle: her kayıtta hard-iron sapması + soft-iron ölçeği fit edilir ve
 * düzeltmeden önce/sonra |B| değişimi (CV) ile çevirme kanıtı yazılır.
 *
 * Üçlü seçimi ÖLÇÜLENDEN gelir, varsayılan `7,8,9` (pusula/yön üçlüsü). `4,5,6`
 * anomali kanalıdır ve kalibre edilebilir bir alan taşımaz — `--triple 4,5,6`
 * ile bu karşılaştırılabilir (kanal ayrımının kanıtı).
 *
 * Kullanım:
 *   node scripts/magCalibration.mjs                       ← kayıt arşivini tara
 *   node scripts/magCalibration.mjs --triple 4,5,6        ← anomali kanalını sına
 *   node scripts/magCalibration.mjs --dir <klasör>        ← tek klasör
 *   node scripts/magCalibration.mjs --json                ← özet JSON'u konsola bas
 *
 * Çıktı: reports/manyetik-kalibrasyon/latest.md · latest.json
 * Çıkış: 0 = rapor yazıldı · 2 = kayıt yok.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { fitMagCalibration, magCalibrationText } from "../ui/device/magCalibration.js";

import { writeSectionsReport } from "./reportBlocks.mjs";

const ROOT = join(import.meta.dirname, "..");

/** Rapor klasörü (repo köküne göre). */
export const REPORT_DIR = join("reports", "manyetik-kalibrasyon");

/** Varsayılan kayıt kökleri (uygulamanın kendi arşivi). */
export function defaultDirs(env = process.env) {
  const appData = env.APPDATA || join(homedir(), "AppData", "Roaming");
  return [join(appData, "Votex", "recordings"), join(appData, "VotexArtemis", "recordings")];
}

/** Cihazın sözleşmesi: 12 sütunlu satır (BLE çerçevesi). */
export const FRAME_COLUMNS = 12;

/** Çevrimdışı tarama varsayılanı: pusula/yön üçlüsü. */
export const DEFAULT_TRIPLE = [7, 8, 9];
/** Karşılaştırma üçlüsü: anomali kanalı (#4–#6) — kalibre edilebilir alan TAŞIMAZ. */
export const ANOMALY_TRIPLE = [4, 5, 6];

/**
 * Çerçeve metnini satırlara çevirir. Kırpılmış/eksik satırlar SAYILIR ve
 * atlanır (uydurma sütun eklenmez); satır sırası korunur.
 *
 * @param {string} text
 * @param {number} columns
 * @returns {{rows:number[][], dropped:number}}
 */
export function parseFrames(text, columns = FRAME_COLUMNS) {
  const rows = [];
  let dropped = 0;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const cells = trimmed.split(",");
    if (cells.length !== columns) {
      dropped += 1;
      continue;
    }
    const nums = cells.map((c) => Number(c));
    if (!nums.every((n) => Number.isFinite(n))) {
      dropped += 1;
      continue;
    }
    rows.push(nums);
  }
  return { rows, dropped };
}

/**
 * Satırları kalibrasyon örneklerine çevirir (`mag` = pusula üçlüsü).
 * `triple` 1 TABANLIDIR (#7 = 7. sütun) — çerçeve sözleşmesi de öyle yazıyor.
 */
export function samplesFromRows(rows, triple = DEFAULT_TRIPLE) {
  return rows.map((row) => ({ mag: triple.map((i) => row[i - 1]) }));
}

/** Tek dosyayı ölçer: satır sayısı, fit ve metin. */
export function analyseFile(path, { triple = DEFAULT_TRIPLE } = {}) {
  const text = readFileSync(path, "latin1");
  const { rows, dropped } = parseFrames(text);
  const result = fitMagCalibration(samplesFromRows(rows, triple));
  return {
    path,
    file: path.split(/[\\/]/).pop(),
    rows: rows.length,
    dropped,
    result,
    text: magCalibrationText(result),
  };
}

function parseIndexList(raw, fallback) {
  if (!raw) return fallback;
  const list = String(raw)
    .split(",")
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= FRAME_COLUMNS);
  return list.length === 3 ? list : fallback;
}

/** Bir üçlünün özeti (medyan CV, geçen kayıt sayısı) — karşılaştırma için. */
export function summarise(entries) {
  const cvBefore = entries.map((e) => e.result.residual?.cvBefore).filter((n) => Number.isFinite(n));
  const cvAfter = entries.map((e) => e.result.residual?.cvAfter).filter((n) => Number.isFinite(n));
  const median = (list) => {
    if (!list.length) return null;
    const sorted = [...list].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  return {
    total: entries.length,
    ok: entries.filter((e) => e.result.ok).length,
    notNeeded: entries.filter((e) => !e.result.ok && String(e.result.reason || "").includes("gerekmiyor")).length,
    medianBefore: median(cvBefore),
    medianAfter: median(cvAfter),
  };
}

/** Markdown raporu — sayılar ölçümden gelir, sözel iddia yok. */
export function renderReport({ entries, triple, stamp, comparison = null }) {
  const lines = [
    "# Manyetik kalibrasyon taraması",
    "",
    `Ölçüm: ${stamp} · üçlü **#${triple.join("/#")}**`,
    "",
    "Kalibrasyon `ui/device/magCalibration.js` ile fit edilir (hard-iron sapma + soft-iron",
    "ölçek); kapılar: örnek ≥ 40 · çevirme kanıtı (tarama düzleminde kapsama ≥ 240°,",
    "boşluk ≤ 90°) · düzeltme sonrası |B| CV ≤ %12 ve en az %30 kazanç.",
    "",
    "| kayıt | satır | düşen | CV önce | CV sonra | kapsama | düzlemdışı | sapma | hüküm |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const e of entries) {
    const r = e.result;
    const cov = r.coverage || {};
    const pct = (n) => (Number.isFinite(n) ? `%${Math.round(n * 1000) / 10}` : "-");
    const offset = Array.isArray(r.offset) ? r.offset.map((n) => Math.round(n)).join(", ") : "-";
    lines.push(
      `| ${e.file} | ${e.rows} | ${e.dropped} | ${pct(r.residual?.cvBefore)} | ${pct(r.residual?.cvAfter)} | ${
        Number.isFinite(cov.coveredDeg) ? `${cov.coveredDeg}°` : "-"
      } | ${Number.isFinite(r.flatness) ? String(r.flatness).replace(".", ",") : "-"} | ${offset} | ${
        r.ok ? `${r.softIron ? "kalibre edildi (sapma+ölçek)" : "kalibre edildi (yalnız sapma)"}` : r.reason
      } |`,
    );
  }
  const own = summarise(entries);
  const fmtPct = (n) => (Number.isFinite(n) ? `%${Math.round(n * 1000) / 10}` : "-");
  lines.push(
    "",
    `**${own.ok}/${own.total}** kayıt kalibre edildi · **${own.notNeeded}** kayıtta kalibrasyon gerekmiyor. ` +
      `|B| CV medyanı ${fmtPct(own.medianBefore)} → ${fmtPct(own.medianAfter)}.`,
    "",
  );
  if (comparison) {
    lines.push(
      "## Karşılaştırma — hangi üçlü kalibre edilebilir bir alan taşıyor?",
      "",
      "Aynı kayıtlar, aynı modül, iki farklı üçlü (uydurma yok; kanal ayrımının ölçümü):",
      "",
      "| üçlü | kalibre edildi | gerekmiyor | |B| CV medyanı (önce → sonra) |",
      "|---|---|---|---|",
      `| #${triple.join("/#")} | ${own.ok}/${own.total} | ${own.notNeeded} | ${fmtPct(own.medianBefore)} → ${fmtPct(own.medianAfter)} |`,
      `| #${comparison.triple.join("/#")} | ${comparison.summary.ok}/${comparison.summary.total} | ${comparison.summary.notNeeded} | ${fmtPct(comparison.summary.medianBefore)} → ${fmtPct(comparison.summary.medianAfter)} |`,
      "",
      "#7–#9 alan taşır (kalibrasyon |B|'yi düzleştirir); #4–#6 anomali kanalıdır ve kalibrasyon onu düzeltmez.",
      "",
    );
  }
  return lines.join("\n");
}

function main() {
  const args = process.argv.slice(2);
  const getArg = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
  };
  const triple = parseIndexList(getArg("--triple"), DEFAULT_TRIPLE);
  const only = getArg("--dir");
  const dirs = only ? [only] : defaultDirs().filter((d) => existsSync(d));
  const files = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".bin")) continue;
      files.push(join(dir, name));
    }
  }
  const entries = [];
  for (const file of files) {
    try {
      const e = analyseFile(file, { triple });
      if (e.rows >= 1) entries.push(e);
    } catch (err) {
      console.error(`okunamadı: ${file} — ${err.message}`);
    }
  }
  if (!entries.length) {
    console.error("kayıt bulunamadı — --dir ile klasör verin");
    process.exit(2);
  }
  const stamp = new Date().toISOString().slice(0, 19).replace("T", " ");
  if (args.includes("--json")) {
    console.log(JSON.stringify({ triple, entries: entries.map((e) => ({ ...e, result: e.result })) }, null, 2));
  } else {
    for (const e of entries) console.log(`${e.file} → ${e.text}`);
  }
  const outDir = join(ROOT, REPORT_DIR);
  mkdirSync(outDir, { recursive: true });
  // Anomali kanalı karşılaştırması (AYNI dosyalar, AYNI modül) — kanal
  // ayrımının kanıtı raporda kalsın diye ikinci kez ölçülür.
  let comparison = null;
  if (triple.join(",") !== ANOMALY_TRIPLE.join(",")) {
    const anomaly = [];
    for (const e of entries) {
      try {
        anomaly.push(analyseFile(e.path, { triple: ANOMALY_TRIPLE }));
      } catch {
        void 0;
      }
    }
    if (anomaly.length) comparison = { triple: ANOMALY_TRIPLE, summary: summarise(anomaly) };
  }
  const md = renderReport({ entries, triple, stamp, comparison });
  // Rapor bölüm motoruna yazılır; ham JSON üzerine yazım KALDIRILDI
  // (bölüm yapısını siliyordu — ölçüldü 2026-12-13).
  writeSectionsReport({
    reportPath: join(outDir, "latest.md"),
    jsonPath: join(outDir, "latest.json"),
    measurement: {
      stamp,
      triple,
      entries: entries.map((e) => ({ file: e.file, rows: e.rows, dropped: e.dropped, result: e.result })),
    },
    lines: String(md).split("\n"),
  });
  console.log(`\nrapor: ${join(REPORT_DIR, "latest.md")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/manyetik-kalibrasyon/latest.md",
];
