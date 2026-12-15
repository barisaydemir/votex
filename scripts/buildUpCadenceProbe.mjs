#!/usr/bin/env node
/**
 * buildUpCadenceProbe.mjs — "üzerine inşa" hayalet önerisini CANLI KADANSLA
 * yeniden oynatır. Önceki `buildUpReplayProbe` kümülatif önek/dilim kullanıyordu;
 * bu sonda 250 ms cihaz turlarını, `shouldAutoAnalyze` kapısını ve gerçek
 * `buildUpProposals` + kararlılık kapısını birlikte koşar.
 *
 * Zincir ÜRETİMİN kendisidir:
 *   kayıt → satırlar → `stepGridPoints` (|B|, ilk biçim dondurulur)
 *         → `liveFrameFromBounds` → `planLiveGrid` → `buildDataGrid`
 *         → `analyzeLiveCells` (+ defter)
 *         → `buildUpProposals` → 2/2 üretim kapısı + 2/3, 3/4 adayları
 *
 * ZAMAN MODELİ: cihaz turu 250 ms; kayıt bu ritimde `seconds` saniyeye eşit
 * bölünür. Her turda önce veri büyür, sonra analiz kapısı sorulur. Gerçek BLE
 * paket zamanlaması ve operatör etkileşimi YOKTUR — bu bir simülasyondur.
 *
 * ÇALIŞTIRMA (düz `node` olmaz; üretim modülleri JSON içe aktarır):
 *   VOTEX_BUILD_UP_CADENCE_AUDIT=1 npx vitest run scripts/buildUpCadenceProbe.test.js
 *   (VOTEX_BUILD_UP_CADENCE_SECONDS=30 · VOTEX_BUILD_UP_CADENCE_LIMIT=0 ·
 *    VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-insa/kadans-replay.md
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
import {
  AUTO_ANALYZE_INTERVAL_CHOICES,
  analyzeLiveCells,
  shouldAutoAnalyze,
} from "../ui/live/liveAnalysis.js";
import { buildUpProposals } from "../ui/live/buildUp.js";
import { createBuildUpStabilityGate } from "../ui/live/buildUpStability.js";
import {
  STABILITY_POLICIES,
  createBuildUpStabilityPolicyGate,
} from "../ui/live/buildUpStabilityPolicy.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { STEP_GRID_FREEZE, findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { cadenceTicks, DEVICE_TICK_MS } from "./liveAutoAnalyzeCadenceProbe.mjs";
import { recordingFiles } from "./buildUpProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "canli-insa", "kadans-replay.md");

/** Üretim seçenekleri; sıra `liveAnalysis`teki tek listeyle aynıdır. */
export const CADENCE_INTERVALS = AUTO_ANALYZE_INTERVAL_CHOICES;

/** Üretim kapısı + iki ölçüm politikası; hiçbiri canlıya bağlanmaz. */
export const CADENCE_POLICIES = Object.freeze([
  { id: "2/2 · üretim", policy: null },
  { id: "2/3 · bir boşluk", policy: STABILITY_POLICIES[1] },
  { id: "3/4 · iki boşluk", policy: STABILITY_POLICIES[2] },
]);

const round = (value, digits = 2) => (
  Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : null
);
const fmt = (value) => (value === null || value === undefined ? "—" : String(value));

function stepMOf(frame, gridRes) {
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  const res = Number(gridRes);
  if (!(width > 0) || !(length > 0) || !(res > 0)) return 0.5;
  return ((width + length) / 2) / res;
}

/**
 * Kaydı canlı büyüyen ızgaraya çevirir; her turun hücrelerini BİR KEZ kurar.
 * Böylece üç analiz aralığı aynı veriyi farklı kadanslarda paylaşır.
 *
 * @param {{source:"points"|"step-grid", points?:Array, rows?:Array, cols?:number|null,
 *   sizes:number[], tickMs?:number}} input
 */
export function buildCadenceSnapshots({
  source,
  points = [],
  rows = [],
  cols = null,
  sizes,
  tickMs = DEVICE_TICK_MS,
}) {
  const out = [];
  let frozenShape = null;
  let planState = null;
  for (const [index, end] of sizes.entries()) {
    let at;
    let shape = null;
    if (source === "points") {
      at = points.slice(0, end);
    } else {
      const slice = rows.slice(0, end);
      const grid = stepGridPoints({
        rows: slice,
        stepIndex: findStepColumn(slice),
        signalOf: (row) => legacyRowMagnitude(row, cols),
        frozen: frozenShape,
        freeze: STEP_GRID_FREEZE,
      });
      if (!grid.ok) {
        out.push({ index, nowMs: (index + 1) * tickMs, skipped: grid.note || "ızgara kurulamadı" });
        continue;
      }
      if (!frozenShape) frozenShape = { colCount: grid.colCount, rowCount: grid.rowCount };
      at = grid.points;
      shape = `${grid.colCount}×${grid.rowCount}`;
    }
    if (!at?.length) {
      out.push({ index, nowMs: (index + 1) * tickMs, skipped: "nokta yok" });
      continue;
    }
    const window = liveFrameFromBounds(dataPointBounds(at));
    const plan = planLiveGrid({ frame: window.frame, points: at, previous: planState });
    const frame = plan?.frame ?? window.frame;
    if (!frame) {
      out.push({ index, nowMs: (index + 1) * tickMs, skipped: "çerçeve yok" });
      continue;
    }
    const built = buildDataGrid({
      points: at,
      frame,
      gridRes: plan?.gridRes ?? 0,
      origin: plan?.origin ?? null,
    });
    planState = plan;
    out.push({
      index,
      nowMs: (index + 1) * tickMs,
      cells: built.cells,
      cellsCount: built.cells.length,
      frame: built.frame,
      gridRes: built.gridRes,
      origin: built.stats?.origin ?? null,
      stepM: stepMOf(built.frame, built.gridRes),
      shape,
    });
  }
  return out;
}

/**
 * Bir kaydı tek kadans aralığında koşar.
 *
 * @param {Array} snapshots
 * @param {number} intervalMs
 */
export function runCadenceInterval(snapshots, intervalMs) {
  const ledger = createDetectionLedger();
  const production = createBuildUpStabilityGate();
  const policyGates = CADENCE_POLICIES.slice(1).map((entry) => ({
    id: entry.id,
    gate: createBuildUpStabilityPolicyGate(entry.policy),
  }));
  let lastMs = null;
  let analyzedCells = null;
  let analysisIndex = 0;
  const reasons = { run: 0, throttled: 0, "same-cells": 0, selection: 0, "no-cells": 0 };
  const run = {
    intervalMs,
    analyses: 0,
    raw: 0,
    rawAnalyses: 0,
    visible: 0,
    visibleAnalyses: 0,
    firstVisibleMs: null,
    pending: 0,
    policies: Object.fromEntries(policyGates.map((entry) => [entry.id, {
      visible: 0,
      visibleAnalyses: 0,
      firstVisibleMs: null,
    }])),
  };

  for (const snapshot of snapshots) {
    if (snapshot?.skipped) continue;
    const decision = shouldAutoAnalyze({
      cells: snapshot.cellsCount,
      analyzedCells,
      lastMs,
      nowMs: snapshot.nowMs,
      minIntervalMs: intervalMs,
    });
    reasons[decision.reason] = (reasons[decision.reason] || 0) + 1;
    if (!decision.run) continue;

    const analysis = analyzeLiveCells({
      cells: snapshot.cells,
      frame: snapshot.frame,
      gridRes: snapshot.gridRes,
      ledger,
      origin: snapshot.origin,
    });
    const built = buildUpProposals({
      detections: analysis.detections || [],
      cells: snapshot.cells,
      frame: snapshot.frame,
      gridRes: snapshot.gridRes,
    });
    const productionResult = production.update(built.proposals, { stepM: snapshot.stepM });
    const policyResults = policyGates.map((entry) => ({
      id: entry.id,
      result: entry.gate.update(built.proposals, {
        stepM: snapshot.stepM,
        index: analysisIndex,
      }),
    }));

    analysisIndex += 1;
    run.analyses += 1;
    run.raw += built.proposals.length;
    if (built.proposals.length) run.rawAnalyses += 1;
    run.visible += productionResult.visible.length;
    run.pending += productionResult.pendingCount;
    if (productionResult.visible.length) {
      run.visibleAnalyses += 1;
      if (run.firstVisibleMs === null) run.firstVisibleMs = snapshot.nowMs;
    }
    for (const entry of policyResults) {
      const target = run.policies[entry.id];
      target.visible += entry.result.visible.length;
      if (entry.result.visible.length) {
        target.visibleAnalyses += 1;
        if (target.firstVisibleMs === null) target.firstVisibleMs = snapshot.nowMs;
      }
    }
    analyzedCells = snapshot.cellsCount;
    lastMs = snapshot.nowMs;
  }
  run.reasons = reasons;
  return run;
}

/**
 * Bir kaydı üç kadans aralığında ölçer.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{seconds?:number, tickMs?:number, intervals?:number[]}} [options]
 */
export function measureBuildUpCadence(file, roles, {
  seconds = 30,
  tickMs = DEVICE_TICK_MS,
  intervals = CADENCE_INTERVALS,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  let source = "points";
  let points = positional.points || [];
  let rows = [];
  let cols = null;
  if (!points.length) {
    source = "step-grid";
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(base64);
    const collected = collectLegacyRows(assembler.values());
    rows = collected.rows;
    const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
    cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
    if (!cols) return { name, source, error: "alan sütunları çözülemedi", runs: [] };
  }
  const total = source === "points" ? points.length : rows.length;
  const sizes = cadenceTicks(total, tickMs, seconds);
  if (!sizes.length) return { name, source, error: "ölçüm yok", runs: [] };
  const snapshots = buildCadenceSnapshots({
    source,
    points,
    rows,
    cols,
    sizes,
    tickMs,
  });
  const runs = intervals.map((interval) => runCadenceInterval(snapshots, interval));
  return {
    name,
    source,
    total,
    ticks: sizes.length,
    snapshots: snapshots.length,
    skipped: snapshots.filter((item) => item.skipped).length,
    runs,
  };
}

function aggregate(records, intervalMs) {
  const rows = records.filter((record) => !record.error).map((record) => {
    const run = record.runs.find((item) => item.intervalMs === intervalMs);
    return { record, run };
  }).filter((item) => item.run);
  const sum = (key) => rows.reduce((total, item) => total + Number(item.run[key] || 0), 0);
  const policies = Object.fromEntries(CADENCE_POLICIES.slice(1).map((entry) => {
    const visible = rows.reduce((total, item) => total + Number(item.run.policies[entry.id]?.visible || 0), 0);
    const visibleAnalyses = rows.reduce((total, item) => total + Number(item.run.policies[entry.id]?.visibleAnalyses || 0), 0);
    return [entry.id, { visible, visibleAnalyses }];
  }));
  return {
    intervalMs,
    records: rows.length,
    recordsWithRaw: rows.filter((item) => item.run.raw > 0).length,
    recordsWithVisible: rows.filter((item) => item.run.visible > 0).length,
    analyses: sum("analyses"),
    raw: sum("raw"),
    rawAnalyses: sum("rawAnalyses"),
    visible: sum("visible"),
    visibleAnalyses: sum("visibleAnalyses"),
    firstVisibleRecords: rows.filter((item) => item.run.firstVisibleMs !== null).length,
    policies,
  };
}

/**
 * Kayıtları bul, üç kadansı ölç, raporu yaz.
 * @param {{dir?:string, limit?:number, seconds?:number, intervals?:number[]}} [options]
 */
export function runBuildUpCadenceProbe({
  dir = path.join(APPDATA, "Votex", "recordings"),
  limit = 0,
  seconds = 30,
  intervals = CADENCE_INTERVALS,
} = {}) {
  const files = recordingFiles(dir, limit);
  const roles = savedRoles();
  const lines = [];
  lines.push("# CANLI \"ÜZERİNE İNŞA\" — kadans-farkında replay");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()} · kayıt klasörü: \`${dir}\``);
  lines.push(`Dolu kayıt: **${files.length}** · zaman modeli: cihaz turu **${DEVICE_TICK_MS} ms** · pencere **${seconds} s**`);
  lines.push(`Eşleme: ${roles ? `\`${roles.key}\` → ${JSON.stringify(roles.fieldRoles)} (birim ${roles.unit})` : "YOK — ölçüm yapılamaz"}`);
  lines.push("Zincir: `stepGridPoints` (|B|) → `liveFrameFromBounds` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells` + defter → `buildUpProposals` → kapı.");
  lines.push("Ölçülen: analiz koşusu, ham öneri, üretim 2/2 görünümü ve 2/3 · 3/4 aday politikaları. Öneri tespit değildir.");
  lines.push("");

  if (!files.length || !roles) {
    lines.push(`**Ölçülemedi:** ${files.length ? "kayıtlı alan eşlemesi yok" : "kayıt dosyası yok"}.`);
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    writeSectionsReport({ reportPath: REPORT_PATH, jsonPath: String(REPORT_PATH).replace(/\.md$/, ".json"), lines: lines });;
    for (const line of lines) console.log(line);
    return { reportPath: REPORT_PATH, files: files.length, measured: 0, records: [], summary: [] };
  }

  const records = [];
  for (const file of files) {
    try {
      records.push(measureBuildUpCadence(file, roles, { seconds, intervals }));
    } catch (error) {
      records.push({ name: path.basename(file), error: error?.message || String(error), runs: [] });
    }
  }
  const measured = records.filter((record) => !record.error);
  const errored = records.filter((record) => record.error);
  const summary = intervals.map((interval) => aggregate(records, interval));

  lines.push("## Özet");
  lines.push("");
  lines.push(`Ölçülen: **${measured.length}/${files.length}** · ölçülemeyen: **${errored.length}**.`);
  lines.push("");
  lines.push("| aralık | kayıt | analiz | ham | ham analiz | görünen | görünen analiz | ilk görünüm kaydı | 2/3 görünen | 3/4 görünen |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const row of summary) {
    const p23 = row.policies["2/3 · bir boşluk"];
    const p34 = row.policies["3/4 · iki boşluk"];
    lines.push(`| ${row.intervalMs} ms | ${row.records} | ${row.analyses} | ${row.raw} | ${row.rawAnalyses} | ${row.visible} | ${row.visibleAnalyses} | ${row.firstVisibleRecords} | ${p23?.visible ?? 0} | ${p34?.visible ?? 0} |`);
  }
  lines.push("");
  lines.push("`ham` = analiz başına bulunan öneri toplamı; `görünen` = 2/2 kapısının gösterdiği öneri toplamı. Aynı aday birden çok analizde sayılabilir.");
  lines.push("");

  lines.push("## Kayıt başına");
  lines.push("");
  lines.push("| kayıt | kaynak | girdi | 1 s analiz/ham/görünen | 2,5 s analiz/ham/görünen | 5 s analiz/ham/görünen |");
  lines.push("|---|---|---:|---:|---:|---:|");
  const cell = (run) => run ? `${run.analyses}/${run.raw}/${run.visible}` : "—";
  for (const record of records) {
    if (record.error) {
      lines.push(`| ${record.name} | — | — | — | — | — |`);
      continue;
    }
    const at = (interval) => record.runs.find((run) => run.intervalMs === interval);
    lines.push(`| ${record.name} | ${record.source} | ${record.total} | ${cell(at(1000))} | ${cell(at(2500))} | ${cell(at(5000))} |`);
  }
  lines.push("");
  if (errored.length) {
    lines.push("### Ölçülemeyen kayıtlar");
    lines.push("");
    for (const record of errored) lines.push(`- ${record.name}: ${record.error}`);
    lines.push("");
  }
  lines.push("## Analiz kapısı gerekçeleri");
  lines.push("");
  for (const row of summary) {
    const reasons = measured
      .map((record) => record.runs.find((run) => run.intervalMs === row.intervalMs)?.reasons)
      .filter(Boolean)
      .reduce((total, item) => {
        for (const [key, value] of Object.entries(item)) total[key] = (total[key] || 0) + value;
        return total;
      }, {});
    lines.push(`- **${row.intervalMs} ms**: ${Object.entries(reasons).filter(([, n]) => n > 0).map(([key, n]) => `${key} ${n}`).join(" · ")}`);
  }
  lines.push("");
  lines.push("## Sınırlar");
  lines.push("");
  lines.push("- SİMÜLASYON: kayıt 250 ms turlara eşit bölünür; gerçek BLE paket zamanlaması, gecikme ve operatör etkileşimi yoktur.");
  lines.push("- Nokta sırası/ızgarası gerçek tarama sırasıdır; öneri tespit değildir, kararlılık kapısı yalnız geometri tekrarına bakar.");
  lines.push("- 2/3 ve 3/4 yalnız ölçüm adaylarıdır; üretim varsayılanı 2/2'dir.");
  lines.push("");

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeSectionsReport({ reportPath: REPORT_PATH, jsonPath: String(REPORT_PATH).replace(/\.md$/, ".json"), lines: lines });;
  for (const line of lines) console.log(line);
  console.log(`\nrapor: ${REPORT_PATH}`);
  return {
    reportPath: REPORT_PATH,
    files: files.length,
    measured: measured.length,
    records,
    summary,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-insa/kadans-replay.md",
];
