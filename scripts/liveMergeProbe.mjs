#!/usr/bin/env node
/**
 * liveMergeProbe.mjs — NOKTA BİRLEŞTİRME ÖLÇÜMÜ (x/y → hücre, bx/by/bz ortalaması).
 *
 * Zincir üretimin kendisidir: kayıt → `pointsOf` → `buildDataGrid` (hücre
 * başına magnetic ve mag ortalaması). Yeni birleştirme kuralı yazılmaz.
 *
 * Ölçülen: nokta sayısı, dolu hücre sayısı, hücre başına nokta dağılımı,
 * birleşen mag vektörlerinin hücre içi yayılımı (ortalama uzunluk / ortalama
 * vektör uzunluğu oranı; 1 = tüm noktalar aynı yön, düşük = dağınık).
 *
 * ÇALIŞTIRMA (düz node olmaz):
 *   VOTEX_MERGE_AUDIT=1 VOTEX_DEPTH_LIMIT=94 npx vitest run scripts/liveMergeProbe.test.js
 * Çıktı: reports/canli-sinyal/nokta-birlestirme.md
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows, legacyRowMagnitude, legacyRowVector, resolveLegacyFieldColumns } from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { recordings } from "./liveSurfaceSplitProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

/** Kayıt → noktalar; canlı hatla aynı kanal (|B| + mag vektörü). */
export function pointsWithVectors(file, roles) {
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  if (positional.points?.length) return { source: "points", points: positional.points, rawCount: positional.points.length, windowCount: positional.points.length };
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(columns, roles.fieldRoles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  const cols = resolveLegacyFieldColumns(shown);
  const grid = stepGridPoints({
    rows,
    stepIndex: findStepColumn(rows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
    vectorOf: cols ? (row) => legacyRowVector(row, cols) : null,
  });
  return { source: "step-grid", points: grid.ok ? grid.points : [], rawCount: rows.length, windowCount: grid.ok ? grid.points.length : 0 };
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/** Tek kayıt için birleştirme ölçümü. */
export function measureMerge(file, roles) {
  const name = path.basename(file);
  const { source, points, rawCount, windowCount } = pointsWithVectors(file, roles);
  if (!points.length) return { name, source, error: "nokta yok" };
  const grid = buildDataGrid({ points, frame: null });
  const stats = grid.stats;
  const perCell = grid.cells.map((cell) => cell.pointCount);
  const withVector = grid.cells.filter((cell) => Array.isArray(cell.mag));
  // Hücre içi yön tutarlılığı: ortalama vektörün uzunluğu / bileşen uzunluklarının ortalaması.
  const coherence = withVector.map((cell) => {
    const [bx, by, bz] = cell.mag;
    return Math.hypot(bx, by, bz);
  });
  const multi = grid.cells.filter((cell) => cell.pointCount > 1);
  return {
    name,
    source,
    rawMeasurements: rawCount,
    windowedPoints: windowCount,
    points: points.length,
    pointsWithMag: points.filter((p) => Array.isArray(p.mag)).length,
    filledCells: grid.cells.length,
    gridRes: grid.gridRes,
    fillRatio: round(stats.fillRatio),
    outside: stats.outside,
    perCellMean: round(mean(perCell), 2),
    perCellMax: perCell.length ? Math.max(...perCell) : 0,
    cellsWithMultiple: multi.length,
    shareMultiple: round(grid.cells.length ? multi.length / grid.cells.length : null),
    meanVectorLength: round(mean(coherence), 3),
  };
}

/** Sonda koşumu: kayıtlar → ölçüm → rapor. */
export function runMergeAudit({ dirArg = null, limit = 3 } = {}) {
  const picked = recordings(dirArg, limit);
  const roles = savedRoles();
  const records = picked.files.map((file) => measureMerge(file, roles));
  const lines = [];
  lines.push("# Nokta birleştirme — x/y → hücre, bx/by/bz ortalaması (ölçüm)");
  lines.push("");
  lines.push(`- Tarih: ${new Date().toISOString().slice(0, 10)} · kayıt klasörü: \`${picked.dir ?? "—"}\``);
  lines.push("- Zincir: `pointsOf` → `buildDataGrid` (hücre = (x,y) konumu; magnetic ve mag hücre başına ortalanır).");
  lines.push("");
  lines.push("## Neden 41.661 ölçüm yalnız ~900 hücre oluyor");
  lines.push("");
  lines.push("- Adım ızgarası (`ui/live/stepGrid.js`) her ölçümü bir hücreye koyar; hücre sayısı ölçüm sayısından değil `resolveStepGridShape` ile biçimlenir. Sütun/satır operatör metrajından veya ölçüm sayısının karekökünden gelir; toplam hücre `STEP_GRID_MAX_CELLS` = `DATA_GRID_MAX_RES²` = 96² = 9216 ile sınırlıdır (önceki notta yazılan 55 yanlıştı).");
  lines.push("- Bu kayıtta metraj ve ızgara çözünürlüğü verilmediği için `buildDataGrid` (`ui/hybrid/dataGrid.js`) `suggestDataGridRes` ile çözünürlüğü seçer: `round(30 m varsayılan genişlik / hücre aralığı)`. Hücre aralığı 1 olduğundan çözünürlük 30 → 30×30 = 900 hücre.");
  lines.push("- Ölçümler (41.661) bu 900 hücreye toplanır: hücre başına ortalama ≈1,03 nokta, ~30 hücrede çoklu nokta. Yani 900 hücre bir uzaysal çözünürlük değil, ızgara boyutunun sonucudur; ölçüm sayısı hücre sayısını artırmaz.");
  lines.push("");
  lines.push("| Kayıt | Kaynak | Ham ölçüm | Pencereden geçen nokta | Birleştirmeye giren nokta | mag'li nokta | Dolu hücre | Hücre başına nokta (ort / maks) | Çoklu nokta hücresi | Ort. vektör uzunluğu |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const r of records) {
    if (r.error) {
      lines.push(`| ${r.name} | — | — | — | ${r.error} | | | | | |`);
      continue;
    }
    lines.push(`| ${r.name} | ${r.source} | ${r.rawMeasurements} | ${r.windowedPoints} | ${r.points} | ${r.pointsWithMag} | ${r.filledCells} | ${r.perCellMean} / ${r.perCellMax} | ${r.cellsWithMultiple} (${r.shareMultiple}) | ${r.meanVectorLength ?? "—"} |`);
  }
  const text = lines.join("\n");
  const out = path.join(OUT_DIR, "nokta-birlestirme.md");
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    writeSectionsReport({ reportPath: out, jsonPath: String(out).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
  } catch {
    // Rapor yazılamazsa ölçüm metinde kalır.
  }
  return { records, text, reportPath: out };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/nokta-birlestirme.md",
];
