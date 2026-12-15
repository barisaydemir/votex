#!/usr/bin/env node
/**
 * reportCheck.mjs — RAPORU YAZMADAN ÖLÇÜMLE KARŞILAŞTIRIR.
 *
 * Sorun: rapor dosyası bayatlayabilir (ölçüm JSON'u güncel, markdown eski).
 * Bu araç her raporu `reportBlocks.refreshReport`in ÜRETTİĞİ metinle
 * karşılaştırır; `write:false` verdiği için hiçbir dosyaya yazmaz.
 *
 * İki üretim biçimi de denetlenir:
 *   - bölüm raporları (`SECTION_REPORTS` → `sectionBlocks`),
 *   - blok haritalı raporlar (`BLOCK_REPORTS` → üreticinin kendi `REPORT_BLOCKS`u).
 * Üreteç bloğu türetilmez, üreticiden okunur; ikinci bir biçim yazılmaz.
 *
 * TAZELİK: rapor metni ölçümle aynı olsa bile KAYNAK VERİ ölçümden yeni
 * olabilir ("yeşil ama bayat"). Ölçümün `sourceData` damgası yoksa veri
 * kökleri ölçümün kendi alanlarından + kayıt klasöründen okunur; en yeni
 * dosya `at`ten sonraysa satır UYARI basar. Uyarı çıkış kodunu DEĞİŞTİRMEZ:
 * metin ölçümü doğru anlatıyor, veri değişmiş.
 *
 * Çıkış kodu: fark varsa 1, hepsi aynıysa 0.
 *
 * Kullanım: node scripts/reportCheck.mjs [--check] [--root <dizin>] [--only <alt-dize>]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { dataRoots, dateOf, refreshReport, sectionBlocks, sourceStamp } from "./reportBlocks.mjs";
import { BLOCK_REPORTS, SECTION_REPORTS } from "./reportRegistry.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Tek raporu denetler. Dosyaya YAZMAZ.
 *
 * @returns {{report:string, ok:boolean, reason:string}}
 */
/**
 * Kaynak damgası önbelleği: tek denetim koşumu bir anlık görüntüdür, aynı veri
 * kökleri onlarca rapor için tekrar taranmaz (kayıt klasörü binlerce dosya).
 */
const STAMP_CACHE = new Map();

function stampOf(roots) {
  const key = roots.join("\u0000");
  if (!STAMP_CACHE.has(key)) STAMP_CACHE.set(key, sourceStamp(roots));
  return STAMP_CACHE.get(key);
}

/** Bölüm raporlarının varsayılan meta'sı (blok haritalı rapor kendi meta'sını verir). */
function defaultMeta(data) {
  return { date: dateOf(data.at), version: String(data.version || "—") };
}

export function checkReport({ root = ROOT, reportPath, jsonPath, blocks, meta } = {}) {
  const mdPath = path.join(root, reportPath);
  const dataPath = path.join(root, jsonPath || reportPath.replace(/\.md$/, ".json"));
  if (!fs.existsSync(mdPath)) return { report: reportPath, ok: false, reason: `rapor yok: ${reportPath}` };
  if (!fs.existsSync(dataPath)) return { report: reportPath, ok: false, reason: `ölçüm yok: ${jsonPath || dataPath}` };
  try {
    const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
    const result = refreshReport({
      reportPath: mdPath,
      measurement: data,
      blocks: blocks || sectionBlocks(data),
      meta: meta || defaultMeta(data),
      write: false,
    });
    // Kaynak veri ölçümden yeni mi? Damga ölçümde varsa o, yoksa veri kökleri
    // ölçümün kendi alanlarından okunur (ikinci bir damga biçimi yazılmaz).
    const stamp = data.sourceData || stampOf(dataRoots(data));
    const newest = stamp?.newestAt ? Date.parse(stamp.newestAt) : NaN;
    const measured = Date.parse(data.at);
    // 1 sn pay: ölçümün kendi yazdığı dosya milisaniyelerle `at`ten sonra görünebilir.
    const staleData = Number.isFinite(newest) && Number.isFinite(measured) && newest > measured + 1000
      ? { newestAt: stamp.newestAt, at: data.at, files: stamp.files, roots: stamp.roots }
      : null;
    return {
      report: reportPath,
      ok: !result.changed,
      reason: result.changed ? "rapor ölçümden farklı (tazeleme gerekir)" : "",
      staleData,
    };
  } catch (error) {
    return { report: reportPath, ok: false, reason: String(error?.message || error) };
  }
}

/**
 * Tek kaydı denetler: blok haritalıysa blokları ÜRETİCİDEN yükler.
 * Yükleme ya da blok haritası başarısızsa satır KIRMIZI olur (sessizce geçilmez).
 */
async function checkEntry({ root, entry }) {
  if (!entry.module) return checkReport({ root, reportPath: entry.md, jsonPath: entry.json });
  try {
    const mod = await import(pathToFileURL(path.join(root, entry.module)).href);
    const blocks = mod[entry.blockExport || "REPORT_BLOCKS"];
    if (!blocks || typeof blocks !== "object") {
      return { report: entry.md, ok: false, reason: `blok haritası yok: ${entry.module} → ${entry.blockExport}` };
    }
    const jsonPath = path.join(root, entry.json);
    if (!fs.existsSync(jsonPath)) return { report: entry.md, ok: false, reason: `ölçüm yok: ${entry.json}` };
    const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    const metaOf = entry.metaExport ? mod[entry.metaExport] : null;
    if (entry.metaExport && typeof metaOf !== "function") {
      return { report: entry.md, ok: false, reason: `meta üreteci yok: ${entry.module} → ${entry.metaExport}` };
    }
    return checkReport({
      root,
      reportPath: entry.md,
      jsonPath: entry.json,
      blocks,
      meta: metaOf ? metaOf(data) : undefined,
    });
  } catch (error) {
    return { report: entry.md, ok: false, reason: String(error?.message || error) };
  }
}

/** Kayıtlı TÜM raporları (bölüm + blok haritalı, isteğe bağlı süzerek) denetler. */
export async function checkReports({ root = ROOT, reports = [...SECTION_REPORTS, ...BLOCK_REPORTS], only = "" } = {}) {
  const rows = [];
  for (const entry of reports.filter((report) => !only || report.md.includes(only))) {
    rows.push(await checkEntry({ root, entry }));
  }
  return rows;
}

async function main() {
  const args = process.argv.slice(2);
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
  const root = args.includes("--root") ? path.resolve(args[args.indexOf("--root") + 1]) : ROOT;
  const rows = await checkReports({ root, only });
  const bad = rows.filter((row) => !row.ok);
  for (const row of bad) console.log(`FARK: ${row.report} — ${row.reason}`);
  // Veri ölçümden yeni: metin doğru, konu değişmiş. Uyarı; çıkış kodunu değiştirmez.
  const stale = rows.filter((row) => row.ok && row.staleData);
  for (const row of stale) {
    console.log(`BAYAT VERİ: ${row.report} — kaynak ${row.staleData.newestAt} · ölçüm ${row.staleData.at}`);
  }
  if (!rows.length) {
    console.log("denetlenecek rapor yok");
    process.exit(1);
  }
  if (bad.length) {
    console.log(`${bad.length}/${rows.length} rapor ölçümle aynı değil (yazma yok)`);
    process.exit(1);
  }
  console.log(`${rows.length} rapor ölçümle aynı (yazma yok)`);
  if (stale.length) console.log(`${stale.length}/${rows.length} raporun kaynak verisi ölçümden yeni (uyarı; çıkış kodu değişmez)`);
}

if (process.argv[1]?.endsWith("reportCheck.mjs")) await main();
