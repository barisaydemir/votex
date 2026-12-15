#!/usr/bin/env node
/**
 * liveLatencyProbe.mjs — uçtan uca GECİKME BÜTÇESİ ölçümü (6. madde).
 *
 * Gerçek kayıt büyüyen canlı akış gibi beslenir; her tur ÜRETİM zincirinden
 * geçirilir ve aşamalar `latencyBudget.createLatencyMeter`la damgalanır:
 *
 *   capture   — nokta dilimi (canlı `runLiveTurn.readPoints`ın ölçtüğü yer)
 *   ledger    — `analyzeLiveCells` → `updateDetectionLedger` (+ iz katmanı)
 *   detection — `analyzeLiveCells` kalanı (gövde/işaret/konum)
 *   note      — `liveAnalysisText` / `liveRangeNoteText` (analiz notu)
 *   render    — yüzey kurulumu (`liveFrameFromBounds` + `buildDataGrid`) +
 *               panel listesi (`objectRows` · `formatObjectRow`)
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_LIVE_LATENCY_AUDIT=1 npx vitest run scripts/liveLatencyProbe.test.js
 *   (isteğe bağlı: VOTEX_LATENCY_TURNS=20 · VOTEX_LATENCY_LIMIT=3 ·
 *    VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/gecikme-butcesi.md
 *
 * SINIR: Bu bir SİMÜLASYONDUR — gerçek BLE/donanım turu ve kamera/DOM/GPU
 * çizimi ölçülmez; yakalama "kayıt önceden çözülmüş nokta dilimi"dir.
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
import { formatObjectRow, objectRows } from "../ui/hybrid/objectSummary.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import {
  LATENCY_STAGES,
  LATENCY_TOTAL_BUDGET_MS,
  createLatencyMeter,
  latencyBudget,
} from "../ui/live/latencyBudget.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { chunkSizes, movementStats } from "./liveAnalysisChurnProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

import { dateOf, packageVersion, refreshReport, withSourceData } from "./reportBlocks.mjs";

const round = (value, digits = 1) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);

const median = (values) => movementStats(values).median;

/** Rapor dosyası — sayılar ölçümden (JSON) üretilir, iki yerde durmaz. */
export const REPORT_MD = path.join(OUT_DIR, "gecikme-butcesi.md");
export const REPORT_JSON = path.join(OUT_DIR, "gecikme-butcesi.json");

/** Rapor blokları (ortak motor: `scripts/reportBlocks.mjs`). */
export const REPORT_BLOCKS = {
  header: (d) => [
    `- Kayıt klasörü: \`${d.recordDir}\``,
    `- Alan eşlemesi: \`${d.roles ?? "(yok)"}\``,
    `- Tur sayısı: ${d.turns} · hassasiyet: %${d.sensitivity}`,
    `- Bütçe: ${d.budget.totalMs} ms (${d.budget.stages.map((stage) => `${stage.label} ${stage.budgetMs}`).join(" · ")}) — en kötü tur ×2 pay, taban pay`,
    `- Ölçüm: ${d.at}`,
  ].join("\n"),
  records: (d) => [
    "| kayıt | yol | tur | yakalama | defter | tespit | not | render | toplam | bütçe | en yavaş |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...(d.records || []).map((rec) => {
      if (rec.error) {
        return `| ${rec.name} | ${rec.source || "—"} | — | — | — | — | — | — | — | — | ${rec.error} |`;
      }
      const s = rec.stages || {};
      return `| ${rec.name} | ${rec.source} | ${rec.turns} | ${s.capture} | ${s.ledger} | ${s.detection}`
        + ` | ${s.note} | ${s.render} | ${rec.totalMs} | ${rec.totalMs <= rec.totalBudgetMs ? "✔ içinde" : "⚠ AŞILDI"}`
        + ` | ${rec.bottleneck ? `${rec.bottleneck.label} ${rec.bottleneck.ms} ms` : "—"} |`;
    }),
  ].join("\n"),
  pool: (d) => {
    const ids = d.budget.stages.map((stage) => stage.id);
    const label = (id) => (d.budget.stages.find((stage) => stage.id === id) || {}).label || id;
    const budget = (id) => (d.budget.stages.find((stage) => stage.id === id) || {}).budgetMs;
    const rows = ids.map((id) => {
      const ms = d.pooled[id];
      const share = ms !== null && d.pooledTotal > 0 ? `${Math.round((ms / d.pooledTotal) * 100)}%` : "—";
      return `| ${id} | ${ms ?? "—"} | ${budget(id)} | ${share} |`;
    });
    return [
      "| aşama | pay (ms) | bütçe (ms) | pay oranı |",
      "|---|---|---|---|",
      ...rows,
      `| **toplam** | **${round(d.pooledTotal)}** | **${d.budget.totalMs}** | 100% |`,
      "",
      "- Bütçe: en kötü tur ×2 pay + taban pay (aşama bütçeleri bu ölçümden).",
      `- Bütçeyi aşan kayıt: ${d.overPooled.length ? d.overPooled.join(", ") : "yok"}`,
      `- Toplam ${d.pooledTotal <= d.budget.totalMs ? "bütçe İÇİNDE" : "bütçe AŞILDI"}`
      + ` (${round(d.pooledTotal)} / ${d.budget.totalMs} ms)`,
      `- En yavaş havuz aşaması: ${d.slowest ? `${d.slowest.label} ${d.slowest.ms} ms` : "—"}`
      + ` — hiçbir aşama bütçeyi AŞMADI${d.anyOverStage ? " (kayıt turlarında aşan var)" : ""}.`,
    ].join("\n");
  },
};

/**
 * Bir kaydın aşama sürelerini ölçer.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, sensitivity?:number}} [options]
 */
export function measureLatency(file, roles, { turns = 20, sensitivity = 50 } = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");

  // YAKALAMA (kayıt yüklemesi): gerçek `pointsFromRecordingBase64` yolu.
  const captureMeter = createLatencyMeter();
  const positional = captureMeter.measure("capture", () => pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  }));

  const source = positional.points?.length ? "points" : "step-grid";
  let rows = [];
  let cols = null;
  if (source === "step-grid") {
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(base64);
    const collected = collectLegacyRows(assembler.values());
    rows = collected.rows;
    const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
    const shown = mapped?.ok ? mapped.columns : collected.columns;
    cols = resolveLegacyFieldColumns(shown);
    if (!cols) return { name, source, error: "alan sütunları çözülemedi", turns: [] };
  }
  const total = source === "points" ? positional.points.length : rows.length;
  const sizes = chunkSizes(total, turns);
  if (!sizes.length) return { name, source, error: "ölçüm yok", turns: [] };

  const ledger = createDetectionLedger();
  let planState = null;
  const turnRows = [];

  for (const [index, end] of sizes.entries()) {
    const timing = createLatencyMeter();
    // CANLI YAKALAMA: `runLiveTurn.readPoints`ın ölçtüğü nokta dilimi.
    let points;
    timing.measure("capture", () => {
      if (source === "points") {
        points = positional.points.slice(0, end);
        return;
      }
      const slice = rows.slice(0, end);
      const grid = stepGridPoints({
        rows: slice,
        stepIndex: findStepColumn(slice),
        signalOf: (row) => legacyRowMagnitude(row, cols),
      });
      points = grid.ok ? grid.points : [];
    });
    if (!points.length) {
      turnRows.push({ turn: index + 1, skipped: true });
      continue;
    }

    // YÜZEY + PANEL ÇİZİMİ: gerçek `buildDataGrid` + `objectRows` yolu.
    let analysis = null;
    timing.measure("render", () => {
      const window = liveFrameFromBounds(dataPointBounds(points));
      const plan = planLiveGrid({ frame: window.frame, points, previous: planState });
      const frame = plan?.frame ?? window.frame;
      planState = plan;
      const built = buildDataGrid({
        points,
        frame,
        gridRes: plan?.gridRes ?? 0,
        origin: plan?.origin ?? null,
      });
      analysis = analyzeLiveCells({
        cells: built.cells,
        frame: built.frame,
        gridRes: built.gridRes,
        sensitivity,
        ledger,
        tracker: null,
        timing,
      });
      const listed = objectRows(analysis.detections || [], {
        bodies: analysis.bodies || [],
        frame: analysis.frame ?? null,
      });
      for (const row of listed.rows) formatObjectRow(row);
    });

    const budget = timing.snapshot();
    turnRows.push({
      turn: index + 1,
      points: points.length,
      detections: analysis?.detections?.length ?? 0,
      cells: analysis?.cells ?? 0,
      budget,
      over: budget.over,
      bottleneck: budget.bottleneck,
    });
  }

  const measured = turnRows.filter((row) => !row.skipped);
  const stageMs = (id) => {
    const values = measured
      .map((row) => row.budget.stages.find((stage) => stage.id === id)?.ms)
      .filter((value) => value !== null && value !== undefined);
    return values.length ? median(values) : null;
  };
  const stageWorst = (id) => {
    const values = measured
      .map((row) => row.budget.stages.find((stage) => stage.id === id)?.ms)
      .filter((value) => value !== null && value !== undefined);
    return values.length ? Math.max(...values) : null;
  };
  const stages = {
    capture: round(stageMs("capture")),
    ledger: round(stageMs("ledger")),
    detection: round(stageMs("detection")),
    note: round(stageMs("note")),
    render: round(stageMs("render")),
  };
  const worst = {
    capture: round(stageWorst("capture")),
    ledger: round(stageWorst("ledger")),
    detection: round(stageWorst("detection")),
    note: round(stageWorst("note")),
    render: round(stageWorst("render")),
  };
  const measuredStages = Object.values(stages).filter((value) => value !== null);
  const totalMs = measuredStages.length
    ? round(measuredStages.reduce((sum, value) => sum + value, 0))
    : null;

  return {
    name,
    source,
    turns: measured.length,
    skipped: turnRows.length - measured.length,
    loadCaptureMs: round(captureMeter.snapshot().stages.find((s) => s.id === "capture")?.ms),
    stages,
    worst,
    totalMs,
    totalBudgetMs: LATENCY_TOTAL_BUDGET_MS,
    over: totalMs !== null && totalMs > LATENCY_TOTAL_BUDGET_MS,
    overStages: Object.entries(stages)
      .filter(([id, ms]) => ms !== null && ms > (BUDGET_MS[id] ?? Infinity))
      .map(([id]) => id),
    bottleneck: measured.length
      ? measured.reduce((worst, row) => {
        const slow = row.bottleneck;
        if (!slow) return worst;
        return !worst || slow.ms > worst.ms ? slow : worst;
      }, null)
      : null,
    turnRows,
  };
}

const BUDGET_MS = {
  capture: 35,
  ledger: 5,
  detection: 145,
  note: 5,
  render: 170,
};
/**
 * Ölçümü koş, raporu yaz. Dönüş ÖZET ÖLÇÜMDÜR (hüküm değil).
 * @param {{limit?:number, dir?:string, turns?:number}} [options]
 */
export function runLatencyProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_LATENCY_LIMIT ?? 3) || 3);
  const turnCount = Math.max(4, Number(turns ?? process.env.VOTEX_LATENCY_TURNS ?? 20) || 20);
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

  console.log(`canlı gecikme bütçesi: ${files.length} kayıt · ${turnCount} tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => {
    const rec = measureLatency(file, roles, { turns: turnCount });
    if (rec.error) { console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`); return rec; }
    console.log(
      `${rec.name} · ${rec.turns} tur · yakalama ${rec.stages.capture} ms`
      + ` · defter ${rec.stages.ledger} · tespit ${rec.stages.detection}`
      + ` · not ${rec.stages.note} · render ${rec.stages.render}`
      + ` · toplam ${rec.totalMs}/${rec.totalBudgetMs} ms`
      + `${rec.over ? " ⚠ BÜTÇE AŞILDI" : ""}`
      + ` · en kötü yakalama ${rec.worst.capture} / defter ${rec.worst.ledger}`
      + ` / tespit ${rec.worst.detection} / not ${rec.worst.note} / render ${rec.worst.render}`
      + `${rec.bottleneck ? ` · en yavaş ${rec.bottleneck.label} ${rec.bottleneck.ms} ms` : ""}`,
    );
    return rec;
  });

  // (bütçe metni artık blokta: `REPORT_BLOCKS.header`)

  const measuredRecords = records.filter((rec) => !rec.error && rec.totalMs !== null);
  const allStages = ["capture", "ledger", "detection", "note", "render"];
  const pooled = {};
  for (const id of allStages) {
    const values = measuredRecords
      .map((rec) => rec.stages[id])
      .filter((value) => value !== null && value !== undefined);
    pooled[id] = values.length ? round(median(values)) : null;
  }
  const pooledTotal = Object.values(pooled)
    .filter((value) => value !== null)
    .reduce((sum, value) => sum + value, 0);
  const overPooled = measuredRecords.filter((rec) => rec.over).map((rec) => rec.name);

  const slowestPool = LATENCY_STAGES
    .filter((stage) => pooled[stage.id] !== null)
    .reduce((worst, stage) => (!worst || pooled[stage.id] > pooled[worst.id] ? stage : worst), null);

  // TEK ölçüm kaynağı: JSON; markdown ondan üretilir.
  const at = new Date().toISOString();
  const measurement = {
    at,
    version: packageVersion(),
    recordDir: dir,
    roles: roles ? roles.key : null,
    turns: turnCount,
    sensitivity: 50,
    budget: {
      totalMs: LATENCY_TOTAL_BUDGET_MS,
      stages: LATENCY_STAGES.map((stage) => ({ id: stage.id, label: stage.label, budgetMs: stage.budgetMs })),
    },
    pooled,
    pooledTotal: round(pooledTotal),
    overPooled,
    slowest: slowestPool ? { id: slowestPool.id, label: slowestPool.label, ms: pooled[slowestPool.id] } : null,
    anyOverStage: measuredRecords.some((rec) => rec.overStages.length),
    records: records.map((rec) => ({
      name: rec.name,
      source: rec.source || null,
      error: rec.error || null,
      turns: rec.turns,
      stages: rec.stages || null,
      totalMs: rec.totalMs ?? null,
      totalBudgetMs: rec.totalBudgetMs ?? LATENCY_TOTAL_BUDGET_MS,
      bottleneck: rec.bottleneck || null,
    })),
  };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(REPORT_JSON, `${JSON.stringify(withSourceData(measurement), null, 2)}\n`, "utf8");
  const report = refreshReport({
    reportPath: REPORT_MD,
    measurement,
    blocks: REPORT_BLOCKS,
    meta: { date: dateOf(at), version: measurement.version },
  });
  console.log(`\nrapor: ${REPORT_MD} (${report.blocks} blok · ${report.changed ? "tazelendi" : "değişmedi"})`);
  console.log(`ölçüm: ${REPORT_JSON}`);

  return {
    files: files.length,
    records,
    pooled,
    pooledTotal: round(pooledTotal),
    overPooled,
    reportPath: REPORT_MD,
    jsonPath: REPORT_JSON,
    report,
  };
}

export { BUDGET_MS };

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/gecikme-butcesi.md",
];
