#!/usr/bin/env node
/**
 * metalsInVoidScan.mjs — TÜM gerçek kayıtları tarar: "boşluk içi metal"
 * etiketinin gerçek veride oluştuğu bir koşum var mı?
 *
 * `metalsInVoidProbe.measureMetalsInVoid` ÜRETİM zincirini koşar (kayıt →
 * |B| sinyali → sıra ızgarası → canlı ızgara → `analyzeLiveCells`). Burada
 * ikinci bir tespit/etiket kuralı YOK — yalnız dosya listesi geniştir.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_METALS_VOID_SCAN=1 npx vitest run scripts/metalsInVoidScan.test.js
 *   (isteğe bağlı: VOTEX_METALS_VOID_SCAN_LIMIT=493 · VOTEX_METALS_VOID_SCAN_SENS=50)
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { measureMetalsInVoid } from "./metalsInVoidProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

/** Kayıt dosyaları: boş olmayanlar, en yeniden eskiye. */
export function listRecordings(dir) {
  const root = path.resolve(dir ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  if (!fs.existsSync(root)) return { root, files: [] };
  const files = fs.readdirSync(root)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => path.join(root, name))
    .filter((file) => {
      try { return fs.statSync(file).size > 0; } catch { return false; }
    })
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return { root, files };
}

/**
 * Tüm kayıtları tek duyarlılıkla tara. Dönen satırlar yalnız ÖZET taşır
 * (tam tespit listesi tutulmaz — 493 kayıt × tespit belleğe sığmaz).
 */
export function scanMetalsInVoid({ dir = null, sensitivity = 50, limit = null } = {}) {
  const { root, files } = listRecordings(dir);
  const sliced = Number(limit) > 0 ? files.slice(0, Number(limit)) : files;
  const roles = savedRoles();
  const rows = [];
  for (const file of sliced) {
    const row = measureMetalsInVoid(file, roles, { sensitivity });
    if (row.error) {
      rows.push({ name: row.name, error: row.error });
      continue;
    }
    rows.push({
      name: row.name,
      rows: row.rows,
      cells: row.cells,
      voids: row.voids,
      metals: row.metals,
      inside: row.inside,
      insideLabels: row.insideLabels,
      insideRowText: row.insideRowText,
      insideIgnoringDepth: row.insideIgnoringDepth,
      depthBlocked: row.depthBlocked,
      nearestGapM: row.nearestGapM,
      metalGroups: row.metalGroups,
      status: row.status,
      byShape: row.byShape,
    });
  }
  const ok = rows.filter((row) => !row.error);
  const hits = ok.filter((row) => Number(row.inside) > 0);
  const depthHits = ok.filter((row) => Number(row.insideIgnoringDepth) > 0 && Number(row.inside) === 0);
  const touching = ok.filter((row) => Number(row.nearestGapM) === 0);
  const withVoids = ok.filter((row) => Number(row.voids) > 0);
  const totals = {
    files: sliced.length,
    labels: [...new Set(ok.flatMap((row) => (Array.isArray(row.insideLabels) ? row.insideLabels : [])))].sort(),
    exampleRow: ok.find((row) => typeof row.insideRowText === "string" && row.insideRowText)?.insideRowText || null,
    measured: ok.length,
    errors: rows.length - ok.length,
    metals: ok.reduce((sum, row) => sum + (Number(row.metals) || 0), 0),
    voids: ok.reduce((sum, row) => sum + (Number(row.voids) || 0), 0),
    inside: ok.reduce((sum, row) => sum + (Number(row.inside) || 0), 0),
    depthBlocked: ok.reduce((sum, row) => sum + (Number(row.depthBlocked) || 0), 0),
    runsWithVoids: withVoids.length,
    runsTouching: touching.length,
    insideRuns: hits.length,
  };
  return { root, sensitivity, rows, totals, hits, depthHits, touching };
}

/** Kısa insan okur özet (konsol). */
export function scanReportText(result) {
  const t = result.totals || {};
  const lines = [
    "# Boşluk içi metal — tüm gerçek kayıt taraması",
    "",
    `- Koşum: ${new Date().toISOString()} · klasör: ${result.root} · duyarlılık %${result.sensitivity}`,
    `- Kayıt: ${t.files} dosya · ölçülen ${t.measured} · hata ${t.errors}`,
    `- Metal tespiti: ${t.metals} · boşluk/tünel/oda tespiti: ${t.voids} (${t.runsWithVoids} kayıtta) · **içinde: ${t.inside}** (${t.insideRuns} kayıtta)`,
    `- Etiketler: ${t.labels?.length ? t.labels.join(" · ") : "yok"}`,
    `- Örnek satır: ${t.exampleRow || "yok"}`,
    `- Kutu teması 0,0 m olan kayıt: ${t.runsTouching} · derinlik kapısında elenen metal: ${t.depthBlocked}`,
    "",
    "## Etiketli koşumlar (İÇİ METAL)",
    "",
    "| kayıt | metal | boşluk | içinde | etiket | en yakın m |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const hit of result.hits) {
    lines.push(`| ${hit.name} | ${hit.metals} | ${hit.voids} | ${hit.inside} | ${(hit.insideLabels || []).join(", ")} | ${hit.nearestGapM ?? "—"} |`);
  }
  if (!result.hits.length) lines.push("| — | — | — | 0 | yok | — |");
  const hitRows = result.hits.filter((hit) => hit.insideRowText);
  if (hitRows.length) {
    lines.push("", "Panele yazılan satırlar:", "");
    for (const hit of hitRows) lines.push(`- \`${hit.name}\` → ${hit.insideRowText}`);
  }
  lines.push(
    "",
    "## Kutu içinde ama derinlik kapısında elenen",
    "",
    "| kayıt | kutu içinde | elenen |",
    "| --- | --- | --- |",
  );
  for (const row of result.depthHits) {
    lines.push(`| ${row.name} | ${row.insideIgnoringDepth} | ${row.depthBlocked} |`);
  }
  if (!result.depthHits.length) lines.push("| — | — | — |");
  lines.push(
    "",
    "## Tüm kayıtlar",
    "",
    "| kayıt | metal | boşluk | içinde | en yakın m |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const row of result.rows) {
    if (row.error) lines.push(`| ${row.name} | — | — | — | ${row.error} |`);
    else lines.push(`| ${row.name} | ${row.metals} | ${row.voids} | ${row.inside} | ${row.nearestGapM ?? "—"} |`);
  }
  lines.push(
    "",
    "SINIR: hücre = canlı ızgara; etiket \"metal, ölçülen boşluk ayak izinin içinde\" demektir —",
    "değerli metal hükmü DEĞİLDİR. Bu tarama tek bir duyarlılıkta koştu; etiketli dosyalar",
    "`metalsInVoidProbe` ile beş duyarlılıkta ayrıca doğrulanır.",
    "",
  );
  return lines.join("\n");
}

/** Kısa insan okur özet (konsol). */
export function scanSummaryText(result) {
  const t = result.totals || {};
  const lines = [
    `tarama: ${t.measured ?? 0}/${t.files ?? 0} kayıt (hata ${t.errors ?? 0}) · duyarlılık %${result.sensitivity}`,
    `metal ${t.metals ?? 0} · boşluk ${t.voids ?? 0} (${t.runsWithVoids ?? 0} kayıtta) · içinde ${t.inside ?? 0} · derinlik kapısı ${t.depthBlocked ?? 0}`,
    `kutu teması 0,0 m olan koşum: ${t.runsTouching ?? 0}`,
    `ETİKETLİ koşum: ${result.hits.length}`,
  ];
  for (const hit of result.hits) {
    lines.push(`  ✅ ${hit.name} · metal ${hit.metals} · boşluk ${hit.voids} · içinde ${hit.inside} · ${JSON.stringify(hit.byShape)}`);
  }
  for (const row of result.depthHits) {
    lines.push(`  ◐ ${row.name} · kutu içinde ${row.insideIgnoringDepth} ama derinlik eliyor (${row.depthBlocked})`);
  }
  return lines.join("\n");
}

/** Rapor dosyası (tarama kanıtı) — varsayılan `metal-bosluk-tarama.md`. */
export function writeScanReport(result, reportPath = null) {
  const target = path.resolve(reportPath ?? process.env.VOTEX_METALS_VOID_SCAN_REPORT
    ?? path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), ".."), "reports", "canli-sinyal", "metal-bosluk-tarama.md"));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, scanReportText(result), "utf8");
  return target;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  const result = scanMetalsInVoid({
    limit: process.env.VOTEX_METALS_VOID_SCAN_LIMIT ?? null,
    sensitivity: Number(process.env.VOTEX_METALS_VOID_SCAN_SENS ?? 50),
  });
  console.log(scanSummaryText(result));
  console.log(`📄 rapor: ${writeScanReport(result)}`);
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/metal-bosluk-tarama.md",
];
