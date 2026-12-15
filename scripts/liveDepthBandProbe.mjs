#!/usr/bin/env node
/**
 * liveDepthBandProbe.mjs — DERİNLİK BANDININ KÖKENİ (ölçüm, üretim kodu değişmez).
 *
 * Zincir: kayıt → `stepGridPoints` (|B|) → `buildDataGrid` → `analyzeDepth`
 * (kalibre yol, `cellSizeM` > 0). Bant şu girdilerden doğar:
 *   baseline  = |B| medyanı          (ölçüm verisinden)
 *   span      = max(ntRange, p90?)−baseline  (ntRange = kanal ölçeği)
 *   cellSizeM = hücre boyu (m)      (ızgara geometrisi — kalibrasyon DEĞİL)
 *   soil      = toprak çarpanı      (sabit profil: loam)
 *   spread    = hücre yayılım çarpanı (0.3–3, sonra ×min(2,·))
 * Ölçülen: her girdinin kayıt başına değeri ve `depth` bandı (min/maks/medyan).
 *
 * ÇALIŞTIRMA (düz node olmaz):
 *   VOTEX_DEPTH_BAND_AUDIT=1 VOTEX_DEPTH_LIMIT=94 npx vitest run scripts/liveDepthBandProbe.test.js
 * Çıktı: reports/canli-sinyal/derinlik-bandi.md
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { legacyRowMagnitude, collectLegacyRows, resolveLegacyFieldColumns } from "../ui/device/btStream.js";
import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeDepth } from "../ui/hybrid/depthAnalysis.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { recordings } from "./liveSurfaceSplitProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const quantile = (values, p) => {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const idx = Math.min(list.length - 1, Math.max(0, Math.round((list.length - 1) * p)));
  return list[idx];
};

/** Kayıt → adım ızgarası noktaları (|B|, canlı hatla aynı). */
function stepPoints(file, roles) {
  const base64 = fs.readFileSync(file).toString("base64");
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
  });
  return grid.ok ? grid.points : [];
}

/** Tek kayıt için derinlik bandı ölçümü (analyzeDepth kalibre yolu). */
export function measureDepthBand(file, roles) {
  const name = path.basename(file);
  const points = stepPoints(file, roles);
  if (!points.length) return { name, error: "nokta yok" };
  const grid = buildDataGrid({ points, frame: null });
  const cells = grid.cells;
  const absValues = cells.map((c) => Math.abs(Number(c.magnetic) || 0));
  const baseline = quantile(absValues, 0.5);
  const p90 = quantile(absValues, 0.9);
  const span = p90 != null && baseline != null ? p90 - baseline : null;
  const cellSizeM = grid.stats.cellWidthM;

  const result = analyzeDepth({
    fusionGrid: cells,
    gridRes: grid.gridRes,
    cellSizeM,
    ntRange: p90 ?? 0,
    anomalyOnly: true,
  });
  const depths = result.depthGrid.map((d) => d.depth ?? d.depthM).filter(Number.isFinite);
  const measured = depths.length ? depths : [];
  return {
    name,
    cells: cells.length,
    gridRes: grid.gridRes,
    cellSizeM: round(cellSizeM),
    baseline: round(baseline),
    span: round(span),
    soilFactor: result.stats?.soilFactor ?? null,
    depthMin: round(measured.length ? Math.min(...measured) : null),
    depthMed: round(quantile(measured, 0.5)),
    depthMax: round(measured.length ? Math.max(...measured) : null),
    depthCount: measured.length,
  };
}

/** Sonda koşumu: kayıtlar → ölçüm → rapor. */
export function runDepthBandAudit({ dirArg = null, limit = 3 } = {}) {
  const picked = recordings(dirArg, limit);
  const roles = savedRoles();
  const records = picked.files.map((file) => measureDepthBand(file, roles));
  const lines = [];
  lines.push("# Derinlik bandı — kökeni (ölçüm, üretim kodu değişmedi)");
  lines.push("");
  lines.push(`- Tarih: ${new Date().toISOString().slice(0, 10)} · kayıt klasörü: \`${picked.dir ?? "—"}\``);
  lines.push("- Zincir: `stepGridPoints` (|B|) → `buildDataGrid` → `analyzeDepth` (kalibre yol).");
  lines.push("- Bant girdileri: taban = |B| medyanı; ölçek = p90 − medyan; hücre boyu = ızgara geometrisi (kalibrasyon değil).");
  lines.push("");
  lines.push("## Bant nereden geliyor");
  lines.push("");
  lines.push("- Bant bir ölçüm aralığı değil, `analyzeDepth` içindeki bir formülün sonucudur (`ui/hybrid/depthAnalysis.js` → `calibratedDepth`): derinlik ≈ hücre boyu × 7 × toprak çarpıanı × min(2, yayılım).");
  lines.push("- Medyan hücrede (t = 0) sinyal kısmı hücre boyu × 7 × toprak çarpanıdır; hücre boyu bu kayıtta 1 (tarama birimi, metre değil) ve toprak çarpanı 1 olduğundan sinyal kısmı 7'dir. Medyanın 14 çıkması, yayılım çarpanının üst sınır olan 2'ye (`min(2, yayılım)`) ulaşmasındandır. Alt sınır `max(0.5, …)` ile 0,5'tir.");
  lines.push("- Taban (medyan |B|) ve ölçek (p90 − medyan) yalnız çekirdek girdileri; derinlik değerinin kendisi bu iki sayıdan değil, hücre boyundan türetilir. Metre değeri için kalibrasyon gerekir (`calibration.mode === 'field-stake'`); bu makinede yok, bu yüzden metre iddiası kurulmaz.");
  lines.push("");
  lines.push("| Kayıt | Hücre | Izgara | Hücre boyu (m, ızgara) | Taban (medyan |B|) | Ölçek (p90−medyan) | Toprak çarpanı | Derinlik min | Derinlik medyan | Derinlik maks | Ölçülen hücre |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const r of records) {
    if (r.error) {
      lines.push(`| ${r.name} | — | — | — | — | — | — | — | — | — | ${r.error} |`);
      continue;
    }
    lines.push(`| ${r.name} | ${r.cells} | ${r.gridRes} | ${r.cellSizeM} | ${r.baseline} | ${r.span} | ${r.soilFactor} | ${r.depthMin} | ${r.depthMed} | ${r.depthMax} | ${r.depthCount} |`);
  }
  const text = lines.join("\n");
  const out = path.join(OUT_DIR, "derinlik-bandi.md");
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
  "reports/canli-sinyal/derinlik-bandi.md",
];
