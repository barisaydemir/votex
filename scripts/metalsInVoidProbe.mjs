#!/usr/bin/env node
/**
 * metalsInVoidProbe.mjs — "boşluk içi metal" ölçümü GERÇEK kayıtlarda.
 *
 * Soru (operatör): "boşluk içi metal · tünel içi metal · oda içi metal · hatta
 * mezar ya da sandık içinde metal gösterilsin." Etiketin ölçülebilir olup
 * olmadığı tahminle değil, gerçek kayıtlarda sayılarak yanıtlanır.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir tespit/etiket kuralı yok):
 *   kayıt → `collectLegacyRows` + |B| sinyali → `stepGridPoints`
 *         → `liveFrameFromBounds` → `planLiveGrid` → `buildDataGrid`
 *         → `analyzeLiveCells` (metal öbeği + `metalInVoid` etiketi)
 *
 * ÖLÇÜLEN: kayıt başına birleşik boşluk gövdesi, metal tespiti, "… içi metal"
 * sayısı (biçime göre), birleşik metal öbeği (metal anahtarı AÇIK koşum).
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır, Vite gerekir):
 *   VOTEX_METALS_VOID_AUDIT=1 npx vitest run scripts/metalsInVoidProbe.test.js
 *   (isteğe bağlı: VOTEX_METALS_VOID_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/metal-bosluk.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { formatObjectRow } from "../ui/hybrid/objectSummary.js";
import {
  LOW_CONTAINER_TYPES,
  METAL_VOID_NONE,
  countMetalsInFootprint,
  metalVoidStatusKind,
  metalVoidStatusText,
  nearestMetalVoidGapM,
} from "../ui/live/metalInVoid.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Duyarlılık kademeleri: aynı kural, ölçüm beş noktada koşar. */
export const METALS_IN_VOID_SENSITIVITIES = [20, 35, 50, 65, 80];

const round = (value, digits = 2) => Number(Number(value).toFixed(digits));

/** Bir kaydı verilen hassasiyetle ÜRETİM zincirinden geçir. */
export function measureMetalsInVoid(file, roles, { sensitivity = 50 } = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, sensitivity, error: "alan sütunları çözülemedi" };
  if (!rows.length) return { name, sensitivity, error: "satır yok" };
  const grid = stepGridPoints({
    rows,
    stepIndex: findStepColumn(rows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
  });
  if (!grid.ok) return { name, sensitivity, error: "sıra ızgarası kurulamadı" };
  const window = liveFrameFromBounds(dataPointBounds(grid.points));
  const plan = planLiveGrid({ frame: window.frame, points: grid.points, previous: null });
  const built = buildDataGrid({
    points: grid.points,
    frame: plan?.frame ?? window.frame,
    gridRes: plan?.gridRes ?? 0,
    origin: plan?.origin ?? null,
  });
  const analysis = analyzeLiveCells({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    sensitivity,
    // METAL ANAHTARI AÇIK: birleşik metal öbekleri de ölçülür (ürün varsayılanı
    // kapalıyı ölçmek için ayrı koşum yok; etiket zaten bağımsız yazılır).
    mergeClasses: { metal: true },
  });
  const metals = analysis.detections.filter((det) => String(det?.type) === "metal");
  // ETİKET KANITI: sayı değil, PANELE YAZILAN sözcük (ör. "BOŞLUK İÇİ METAL").
  // Etiket satır nesnesine `objectRows`ta yazılır (`containerLabel`); sonda
  // onu ve satır metnini okur — kendi cümlesini kurmaz.
  const labelledRows = analysis.rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => String(row?.type) === "metal" && row?.containerLabel);
  const insideLabels = [...new Set(labelledRows.map(({ row }) => String(row.containerLabel)))];
  const insideRowText = labelledRows.length
    ? formatObjectRow(labelledRows[0].row, labelledRows[0].index + 1, { staleNote: false })
    : null;
  // YUVA = tespit edilen düşük-alan yapısı (birleşme şart DEĞİL). Eski sonda
  // yalnız `bodies` (birleşik gövde) sayıyordu ve "boşluk yok" sanılıyordu.
  const voids = analysis.detections.filter((det) => LOW_CONTAINER_TYPES.has(String(det?.type)));
  const nearestGapM = nearestMetalVoidGapM(metals, voids);
  // DERİNLİK KAPISI: kutu içinde olup YALNIZ derinlik yüzünden etiketlenmeyen
  // metal sayısı. "Etiket yok"un sebebi budur ya da geometri (kutu) yoktur.
  const insideIgnoringDepth = countMetalsInFootprint(metals, voids, { ignoreDepth: true });
  const depthBlocked = Math.max(0, insideIgnoringDepth - (Number(analysis.metalsInVoids) || 0));
  return {
    name,
    sensitivity,
    rows: rows.length,
    cells: built.cells.length,
    gridRes: built.gridRes,
    bodies: analysis.bodies.length,
    bodyShapes: analysis.bodies.map((body) => body.shape || "unknown"),
    voids: voids.length,
    voidTypes: voids.map((det) => det.type),
    metals: metals.length,
    inside: analysis.metalsInVoids,
    insideLabels,
    insideRowText,
    insideIgnoringDepth,
    depthBlocked,
    byShape: analysis.metalsInVoidsByShape,
    nearestGapM,
    status: metalVoidStatusText({
      metals: metals.length,
      containers: voids.length,
      inside: analysis.metalsInVoids,
      depthConflicts: depthBlocked,
      nearestGapM,
    }),
    metalGroups: analysis.metalBodies.length,
    metalGroupMembers: analysis.metalBodies.reduce((sum, body) => sum + (Number(body.memberCount) || 0), 0),
  };
}

/** Özet: kayıt/kademe tabloları (saf; test aynı hesabı okur). */
export function summariseMetalsInVoid(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row && !row.error);
  const inside = list.reduce((sum, row) => sum + (Number(row.inside) || 0), 0);
  const metals = list.reduce((sum, row) => sum + (Number(row.metals) || 0), 0);
  const bodies = list.reduce((sum, row) => sum + (Number(row.bodies) || 0), 0);
  const voids = list.reduce((sum, row) => sum + (Number(row.voids) || 0), 0);
  const depthBlocked = list.reduce((sum, row) => sum + (Number(row.depthBlocked) || 0), 0);
  const runsWithDepthBlock = list.filter((row) => Number(row.depthBlocked) > 0).length;
  const groups = list.reduce((sum, row) => sum + (Number(row.metalGroups) || 0), 0);
  const recordsWithVoids = new Set(list.filter((row) => Number(row.voids) > 0).map((row) => row.name)).size;
  // DÜRÜST DURUM SAYILARI: arayüzün yazacağı iki cümle ayrı sayılır; "etiket
  // var" koşumu içinde metal ile aynı satırdır.
  const statusCo = { noContainer: 0, notInside: 0, labelled: 0, silent: 0 };
  const kindKeys = { "no-container": "noContainer", "not-inside": "notInside", labelled: "labelled", silent: "silent" };
  for (const row of list) {
    // Sınıf kuralı TEK yerde (`metalVoidStatusKind`); sonda yalnız sayar.
    statusCo[kindKeys[metalVoidStatusKind({ metals: row.metals, containers: row.voids, inside: row.inside })]] += 1;
  }
  const byShape = {};
  for (const row of list) {
    for (const [shape, count] of Object.entries(row.byShape || {})) {
      byShape[shape] = (byShape[shape] || 0) + Number(count || 0);
    }
  }
  const recordsWithInside = new Set(list.filter((row) => Number(row.inside) > 0).map((row) => row.name)).size;
  const labels = [...new Set(list.flatMap((row) => (Array.isArray(row.insideLabels) ? row.insideLabels : [])))].sort();
  const exampleRow = list.find((row) => typeof row.insideRowText === "string" && row.insideRowText)?.insideRowText || null;
  return {
    labels,
    exampleRow,
    runs: list.length,
    records: new Set(list.map((row) => row.name)).size,
    metals,
    bodies,
    voids,
    recordsWithVoids,
    depthBlocked,
    runsWithDepthBlock,
    statusCo,
    inside,
    recordsWithInside,
    metalGroups: groups,
    byShape,
    insideShare: metals > 0 ? round(inside / metals, 3) : null,
  };
}

function reportText(rows, summary) {
  const lines = [
    "# Boşluk içi metal — gerçek kayıt ölçümü",
    "",
    // KOŞUM ZAMANI: rapor elle kopyalanmış gibi okunmasın (her koşumda tazelenir).
    `- Koşum: ${new Date().toISOString()} · ${summary.runs} koşum · ${summary.records} kayıt · duyarlılık: ${METALS_IN_VOID_SENSITIVITIES.join(" / ")}`,
    `- Metal tespiti: ${summary.metals} · **boşluk ayak izi içinde: ${summary.inside}**`
      + ` (${summary.recordsWithInside} kayıtta > 0)`,
    `- Etiketler: ${summary.labels.length ? summary.labels.join(" · ") : "yok"}`,
    `- Örnek satır: ${summary.exampleRow || "yok"}`,
    `- Boşluk/tünel/oda tespiti: **${summary.voids}** (${summary.recordsWithVoids} kayıtta > 0)`
      + ` · birleşik gövde: ${summary.bodies} · birleşik metal öbeği: ${summary.metalGroups}`,
    `- Arayüz durumu: ${summary.statusCo.noContainer} koşumda "${METAL_VOID_NONE}"`
      + ` · derinlik kapısı ${summary.depthBlocked} metal (${summary.runsWithDepthBlock} koşumda)`
      + ` · ${summary.statusCo.notInside} koşumda "boşluk ayak izi var, hiçbiri metali içermiyor"`
      + ` · etiket ${summary.statusCo.labelled} · sessiz ${summary.statusCo.silent}`,
    `- İçindeki metal oranı: ${summary.insideShare === null ? "—" : `%${Math.round(summary.insideShare * 100)}`}`,
    "",
    "## Kayıt × duyarlılık",
    "",
    "| kayıt | % | hücre | boşluk | metal | içinde | etiket | en yakın m | öbek |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const row of rows) {
    if (row.error) {
      lines.push(`| ${row.name} | ${row.sensitivity} | — | — | — | — | — | ${row.error} |`);
      continue;
    }
    lines.push(    `| ${row.name} | ${row.sensitivity} | ${row.cells} | ${row.voids} | ${row.metals} | ${row.inside} | ${(row.insideLabels || []).join(", ") || "—"} | ${row.nearestGapM ?? "—"} | ${row.metalGroups} |`);
  }
  lines.push(
    "",
    "SINIR: hücre = canlı ızgara; etiket \"metal, ölçülen boşluk ayak izinin içinde\" demektir —",
    "değerli metal hükmü DEĞİLDİR (metal kanıtı genlik, boşluk kanıtı düşük alan).",
    "Boşluk tespiti bu kayıtlarda seyrek; 0 \"etiket çalışmıyor\" demek değil, \"yuva ölçülmedi\" demektir.",
    "Tüm arşiv taraması ve etiket kanıtı: `metal-bosluk-tarama.md` · `metal-bosluk-etiket-kaniti.md`.",
    "",
  );
  return lines.join("\n");
}

/** Kayıtları bul, kademeleri ölç, raporu yaz. */
export function runMetalsInVoidProbe({
  limit: limitArg = null,
  dir: dirArg = null,
  files: filesArg = null,
  reportPath: reportArg = null,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_METALS_VOID_LIMIT ?? 3) || 3);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  // AÇIK DOSYA LISTESI: eski/known kayıtları seçmek için (`VOTEX_METALS_VOID_FILES`).
  const explicit = (filesArg ?? (process.env.VOTEX_METALS_VOID_FILES || "").split(",").map((s) => s.trim()).filter(Boolean))
    .map((file) => path.resolve(file));
  const files = explicit.length
    ? explicit.slice(0, limit)
    : fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((fileName) => fileName.toLowerCase().endsWith(".bin"))
      .map((fileName) => path.join(dir, fileName))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };
  console.log(`boşluk içi metal: ${files.length} kayıt · ${dir}`);
  const rows = [];
  for (const file of files) {
    for (const sensitivity of METALS_IN_VOID_SENSITIVITIES) {
      const row = measureMetalsInVoid(file, roles, { sensitivity });
      rows.push(row);
      console.log(
        `${row.name} · %${row.sensitivity} · ${row.error ? row.error : `hücre ${row.cells} · gövde ${row.bodies} · metal ${row.metals} · içinde ${row.inside} · öbek ${row.metalGroups}`}`,
      );
    }
  }
  const summary = summariseMetalsInVoid(rows);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  // RAPOR YOLU: varsayılan ana rapor; kanıt koşumu ayrı dosyaya yazar ki
  // önceki örneklem raporu ezilmesin (`VOTEX_METALS_VOID_REPORT`).
  const reportPath = path.resolve(reportArg ?? process.env.VOTEX_METALS_VOID_REPORT ?? path.join(OUT_DIR, "metal-bosluk.md"));
  fs.writeFileSync(reportPath, reportText(rows, summary), "utf8");
  return { files: files.length, rows, summary, reportPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = runMetalsInVoidProbe();
  if (result.error) {
    console.error(`⏭️ ${result.error}`);
    process.exit(0);
  }
  console.log(`📄 rapor: ${result.reportPath}`);
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/metal-bosluk.md",
  "reports/canli-sinyal/metal-bosluk-tarama.md",
  "reports/canli-sinyal/metal-bosluk-etiket-kaniti.md",
];
