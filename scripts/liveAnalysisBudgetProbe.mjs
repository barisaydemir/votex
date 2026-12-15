#!/usr/bin/env node
/**
 * liveAnalysisBudgetProbe.mjs — duyarlı analiz bütçesinin ölçümü.
 *
 * Gerçek kayıt büyüyen canlı akış gibi beslenir; her tur ÜRETİM zinciri koşar
 * (kayıt → |B| adım ızgarası → canlı pencere/ızgara → `analyzeLiveCells` +
 * izleyici + konum kestirici + gecikme ölçeri). Her turun ÖLÇÜLEN analiz süresi
 * (`timing.snapshot().totalMs`) bütçeye verilir ve 1 s / 2,5 s seçimlerinde
 * sonraki aralık hesaplanır. Bu, gerçek bir zamanlayıcı koşumu değil, ölçülen
 * maliyetler üzerinden aralık hesabıdır (30 tur = 7,5 s); operatör etkileşimi ve
 * gerçek BLE zamanlaması yoktur, tespitler nesne kanıtı değildir.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_BUDGET_AUDIT=1 npx vitest run scripts/liveAnalysisBudgetProbe.test.js
 *   (isteğe bağlı: VOTEX_BUDGET_TURNS=30 · VOTEX_BUDGET_LIMIT=3 ·
 *    VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/analiz-butcesi.md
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
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { createDetectionTracker } from "../ui/live/liveDetectionTrack.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import {
  ANALYSIS_BUDGET_SHARE,
  analysisBudgetInterval,
  analysisBudgetText,
} from "../ui/live/analysisBudget.js";
import {
  AUTO_ANALYZE_MIN_INTERVAL_MS,
  AUTO_ANALYZE_INTERVAL_CHOICES,
} from "../ui/live/liveAnalysis.js";
import { createLatencyMeter } from "../ui/live/latencyBudget.js";
import {
  createPositionEstimator,
  updatePositionEstimates,
} from "../ui/live/livePositionEstimate.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { chunkSizes, movementStats } from "./liveAnalysisChurnProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (value, digits = 2) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);
const median = (values) => movementStats(values).median;
const p90 = (values) => movementStats(values).p90;
const num = (value, digits = 2) => {
  const n = round(value, digits);
  return n === null ? "—" : String(n).replace(".", ",");
};

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Bir gerçek kaydın tur tur analiz maliyetini ölçer.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, sensitivity?:number}} [options]
 */
export function measureBudget(file, roles, { turns = 30, sensitivity = 50 } = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  const source = positional.points?.length ? "points" : "step-grid";
  let rows = [];
  let cols = null;
  if (source === "step-grid") {
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(base64);
    const collected = collectLegacyRows(assembler.values());
    rows = collected.rows;
    const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
    cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
    if (!cols) return { name, source, error: "alan sütunları çözülemedi", turns: [] };
  }
  const total = source === "points" ? positional.points.length : rows.length;
  const sizes = chunkSizes(total, turns);
  if (!sizes.length) return { name, source, error: "ölçüm yok", turns: [] };

  const ledger = createDetectionLedger();
  const tracker = createDetectionTracker();
  let estimator = createPositionEstimator();
  let planState = null;
  const turnRows = [];

  for (const [index, end] of sizes.entries()) {
    let points;
    if (source === "points") points = positional.points.slice(0, end);
    else {
      const slice = rows.slice(0, end);
      const grid = stepGridPoints({
        rows: slice,
        stepIndex: findStepColumn(slice),
        signalOf: (row) => legacyRowMagnitude(row, cols),
      });
      if (!grid.ok) {
        turnRows.push({ turn: index + 1, skipped: grid.note || "ızgara kurulamadı" });
        continue;
      }
      points = grid.points;
    }
    if (!points.length) {
      turnRows.push({ turn: index + 1, skipped: "nokta yok" });
      continue;
    }
    const window = liveFrameFromBounds(dataPointBounds(points));
    const plan = planLiveGrid({ frame: window.frame, points, previous: planState });
    planState = plan;
    const built = buildDataGrid({
      points,
      frame: plan?.frame ?? window.frame,
      gridRes: plan?.gridRes ?? 0,
      origin: plan?.origin ?? null,
    });
    const timing = createLatencyMeter();
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
      timing,
      ledger,
      tracker,
      positionEstimator: estimator,
      positionUnit: "m",
      origin: plan?.origin ?? null,
    });
    estimator = analysis.positionState || estimator;
    const cost = finite(timing.snapshot()?.totalMs);
    const estimates = analysis.positionEstimates || [];
    turnRows.push({
      turn: index + 1,
      cells: built.cells.length,
      detections: analysis.detections?.length || 0,
      estimates: estimates.length,
      cost: cost === null ? null : Math.max(0, cost),
    });
  }

  const measured = turnRows.filter((row) => !row.skipped && row.cost !== null);
  const costs = measured.map((row) => row.cost);
  const budgets = {};
  for (const selected of AUTO_ANALYZE_INTERVAL_CHOICES) {
    const intervals = costs.map((cost) => analysisBudgetInterval({
      selectedMs: selected,
      costMs: cost,
    }));
    budgets[selected] = {
      selectedMs: selected,
      medianMs: intervals.length ? median(intervals.map((b) => b.intervalMs)) : null,
      p90Ms: intervals.length ? p90(intervals.map((b) => b.intervalMs)) : null,
      stretched: intervals.filter((b) => b.stretched).length,
    };
  }
  return {
    name,
    source,
    turns: measured.length,
    skipped: turnRows.length - measured.length,
    cost: {
      median: costs.length ? median(costs) : null,
      p90: costs.length ? p90(costs) : null,
      max: costs.length ? Math.max(...costs) : null,
    },
    shareAtOneSecond: costs.length
      ? Math.max(...costs) / AUTO_ANALYZE_INTERVAL_CHOICES[0]
      : null,
    budgets,
    turnRows,
  };
}

/**
 * Ölçümü koş, raporu yaz.
 * @param {{limit?:number, dir?:string, turns?:number}} [options]
 */
export function runBudgetProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_BUDGET_LIMIT ?? 3) || 3);
  const turnCount = Math.max(4, Number(turns ?? process.env.VOTEX_BUDGET_TURNS ?? 30) || 30);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`analiz bütçesi: ${files.length} kayıt · ${turnCount} tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => {
    const rec = measureBudget(file, roles, { turns: turnCount });
    if (rec.error) { console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`); return rec; }
    const one = rec.budgets[AUTO_ANALYZE_INTERVAL_CHOICES[0]];
    console.log(
      `${rec.name} · ${rec.turns} tur · maliyet med ${round(rec.cost.median)} ms`
      + ` · p90 ${round(rec.cost.p90)} · 1 s bütçe ${round(one.medianMs / 1000)} s`
      + ` · uzatılan ${one.stretched}/${rec.turns}`,
    );
    return rec;
  });

  const measuredRecords = records.filter((rec) => !rec.error && rec.turns > 0);
  const allCosts = measuredRecords.flatMap((rec) => rec.turnRows
    .filter((row) => !row.skipped && row.cost !== null)
    .map((row) => row.cost));
  const aggregate = {};
  for (const selected of AUTO_ANALYZE_INTERVAL_CHOICES) {
    const intervals = allCosts.map((cost) => analysisBudgetInterval({ selectedMs: selected, costMs: cost }));
    aggregate[selected] = {
      medianMs: intervals.length ? median(intervals.map((b) => b.intervalMs)) : null,
      p90Ms: intervals.length ? p90(intervals.map((b) => b.intervalMs)) : null,
      stretched: intervals.filter((b) => b.stretched).length,
    };
  }

  const synthetic = [
    { cost: 0, selected: 1000 },
    { cost: 20, selected: 1000 },
    { cost: 84, selected: 1000 },
    { cost: 84, selected: 2500 },
    { cost: 10_000, selected: 1000 },
  ].map((entry) => ({
    ...entry,
    budget: analysisBudgetInterval({ selectedMs: entry.selected, costMs: entry.cost }),
  }));

  const lines = [
    "# Canlı sinyal — duyarlı analiz bütçesi (Fikir 9)",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Tur sayısı: ${turnCount} · hassasiyet: %50`,
    `- Bütçe payı: **%${Math.round(ANALYSIS_BUDGET_SHARE * 100)}** (analiz, duvar saatinin en fazla bu kadarını kullanır)`,
    `- Seçenekler: ${AUTO_ANALYZE_INTERVAL_CHOICES.map((ms) => `${num(ms / 1000)} s`).join(" · ")} · varsayılan ${num(AUTO_ANALYZE_MIN_INTERVAL_MS / 1000)} s`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Gerçek kayıtlar — ölçülen analiz maliyeti",
    "",
    "| kayıt | yol | tur | maliyet med (ms) | p90 | en yüksek | 1 s'de en yüksek pay | 1 s bütçe med | 1 s bütçe p90 | 1 s uzatılan |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | ${rec.source || "—"} | — | — | — | — | — | — | — | ${rec.error} |`);
      continue;
    }
    const one = rec.budgets[AUTO_ANALYZE_INTERVAL_CHOICES[0]];
    lines.push(
      `| ${rec.name} | ${rec.source} | ${rec.turns}`
      + ` | ${num(rec.cost.median)} | ${num(rec.cost.p90)} | ${num(rec.cost.max)}`
      + ` | ${num(rec.shareAtOneSecond * 100, 1)}%`
      + ` | ${num(one.medianMs / 1000)} s | ${num(one.p90Ms / 1000)} s`
      + ` | ${one.stretched}/${rec.turns} |`,
    );
  }

  lines.push(
    "",
    "## Havuz (tüm gerçek turlar)",
    "",
    `- Ölçülen tur: **${allCosts.length}** · maliyet medyan **${num(median(allCosts))} ms**`
    + ` · p90 **${num(p90(allCosts))} ms** · en yüksek **${num(allCosts.length ? Math.max(...allCosts) : null)} ms**`,
    "",
    "| seçilen aralık | bütçe medyan | bütçe p90 | uzatılan tur |",
    "|---|---|---|---|",
  );
  for (const selected of AUTO_ANALYZE_INTERVAL_CHOICES) {
    const entry = aggregate[selected];
    lines.push(
      `| ${num(selected / 1000)} s | ${num(entry.medianMs / 1000)} s`
      + ` | ${num(entry.p90Ms / 1000)} s | ${entry.stretched}/${allCosts.length} |`,
    );
  }

  lines.push(
    "",
    "## Bütçe kuralı — sentetik doğrulama (gerçek ölçüm değil)",
    "",
    "| analiz maliyeti | seçilen | bütçe aralığı | satır |",
    "|---|---|---|---|",
  );
  for (const entry of synthetic) {
    lines.push(
      `| ${num(entry.cost)} ms | ${num(entry.selected / 1000)} s`
      + ` | ${num(entry.budget.intervalMs / 1000)} s`
      + ` | ${analysisBudgetText(entry.budget)} |`,
    );
  }

  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Bu koşum **gerçek bir zamanlayıcı değildir**: her turda analiz koşulur ve maliyet"
    + " ölçülür; bütçe aralığı bu maliyetlerden HESAPLANIR. 30 tur = 7,5 s'lik pencere;"
    + " 60 s'lik canlı oturum ve operatör etkileşimi simüle edilmedi.",
    "- Gerçek kayıtta **hareket/nesne etiketi (ground truth) yok**; maliyet ve aralık"
    + " ölçülür, tespit doğruluğu hükmü verilmez.",
    "- Kayıt büyüyen canlı akış gibi beslenir; BLE paket zamanlaması, donanım ve"
    + " operatör tıklaması yoktur.",
    "- Bütçe yalnız EŞ ZAMANLI analizi seyreltir; operatörün seçtiği aralığın altına"
    + " inmez ve elle 🔎 analizini sınırlamaz.",
    "",
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "analiz-butcesi.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);

  return {
    files: files.length,
    records,
    aggregate,
    synthetic,
    reportPath,
    measuredTurns: allCosts.length,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/analiz-butcesi.md",
];
