#!/usr/bin/env node
/**
 * liveChurnCadenceProbe.mjs — SEÇİLEN ANALİZ ARALIĞININ LİSTE CHURN'ÜNÜ ÖLÇ.
 *
 * Soru (operatör): "1 s / 2,5 s / 5 s aralıklarından hangisi tespit listesini
 * ne kadar sakinleştiriyor?" Ritim ölçümü (`analiz-ritmi.md`) kaç tazeleme
 * olduğunu söylüyor ama liste KARARLILIĞINI söylemiyor: 5 s'de 6 analiz,
 * 1 s'de 30 analiz — peki her analiz arasında liste ne kadar değişiyor?
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir kural yok):
 *   kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid`
 *          → `shouldAutoAnalyze({ minIntervalMs })` → `analyzeLiveCells` + defter
 * Adaylar TEK listeden gelir (`AUTO_ANALYZE_INTERVAL_CHOICES`), ritim/tur modeli
 * `liveAutoAnalyzeCadenceProbe`tan, kayma özeti `liveAnalysisChurnProbe`tan
 * (`movementStats`) — üçüncü bir hesap yazılmaz.
 *
 * ÖLÇÜLEN ŞEYLER (yalnız ANALİZ KOŞAN turlar karşılaştırılır):
 *  - analiz sayısı, karşılaştırma sayısı (analiz − 1),
 *  - defterin EKLEDİĞİ / GERİ ÇEKTİĞİ tespit (churn) → toplam, dakika, karşılaştırma,
 *  - listesi değişen karşılaştırma sayısı,
 *  - hayatta kalan tespitlerin analizden analize MERKEZ KAYMASI (m) ve hücreden
 *    büyük kayma sayısı,
 *  - bayat (defterin tuttuğu) tespit sayısı ve tespit aralığı.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_ANALYSIS_CHURN_AUDIT=1 npx vitest run scripts/liveChurnCadenceProbe.test.js
 *   (VOTEX_CHURN_SECONDS=60 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/analiz-churn.md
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
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { detectionBox } from "../ui/live/structureMerge.js";
import { movementStats } from "./liveAnalysisChurnProbe.mjs";
import { DEVICE_TICK_MS, cadenceTicks } from "./liveAutoAnalyzeCadenceProbe.mjs";
import { dateOf, packageVersion, refreshReport, withSourceData } from "./reportBlocks.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/**
 * Ölçülen aralıklar: operatörün ekranda seçebildiği seçeneklerin KENDİSİ
 * (`AUTO_ANALYZE_INTERVAL_CHOICES` = 1 000 · 2 500 · 5 000 ms). İkinci aday
 * listesi yazma — seçenek değişirse ölçüm de aynı listeyi ölçer.
 */
export const CHURN_INTERVALS = AUTO_ANALYZE_INTERVAL_CHOICES;

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/**
 * Karşılaştırma satırlarından churn özeti (saf; ölçüm yoksa sayı UYDURMAZ).
 *
 * @param {Array<{added:number, dropped:number, moved:number[], cellM:number, stale:number, detections:number}>} rows
 * @param {{analyses?:number, measuredMs?:number}} [meta]
 */
export function summariseChurn(rows, { analyses = null, measuredMs = 0 } = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const added = list.reduce((sum, row) => sum + (Number(row.added) || 0), 0);
  const dropped = list.reduce((sum, row) => sum + (Number(row.dropped) || 0), 0);
  const churn = added + dropped;
  const minutes = (Number(measuredMs) || 0) / 60_000;
  const movements = list.flatMap((row) => (Array.isArray(row.moved) ? row.moved : []));
  const overCell = list.reduce(
    (sum, row) =>
      sum +
      (Array.isArray(row.moved)
        ? row.moved.filter((value) => Number(row.cellM) > 0 && Number(value) > Number(row.cellM)).length
        : 0),
    0
  );
  const analysed = Number(analyses);
  return {
    comparisons: list.length,
    analyses: Number.isFinite(analysed) && analysed > 0 ? analysed : list.length ? list.length + 1 : 0,
    measuredSeconds: round((Number(measuredMs) || 0) / 1000, 1),
    added,
    dropped,
    churn,
    listChanged: list.filter((row) => (Number(row.added) || 0) + (Number(row.dropped) || 0) > 0).length,
    churnPerMinute: minutes > 0 && list.length ? round(churn / minutes, 1) : null,
    churnPerComparison: list.length ? round(churn / list.length, 2) : null,
    staleMax: list.length ? Math.max(...list.map((row) => Number(row.stale) || 0)) : 0,
    detectionsRange: list.length
      ? [
        Math.min(...list.map((row) => Number(row.detections) || 0)),
        Math.max(...list.map((row) => Number(row.detections) || 0)),
      ]
      : [null, null],
    moves: movementStats(movements),
    overCell,
    movementTotal: movements.length,
  };
}

/**
 * Bir kaydı seçilen aralıkla ölç (yalnız kapının koştuğu turlar analiz edilir).
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{seconds?:number, tickMs?:number, sensitivity?:number, intervalMs?:number}} [options]
 */
export function measureIntervalChurn(file, roles, {
  seconds = 60,
  tickMs = DEVICE_TICK_MS,
  sensitivity = 50,
  intervalMs = 2500,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, intervalMs, error: "alan sütunları çözülemedi", comparisons: [] };
  const sizes = cadenceTicks(rows.length, tickMs, seconds);
  if (!sizes.length) return { name, intervalMs, error: "ölçüm yok", comparisons: [] };

  const ledger = createDetectionLedger();
  let planState = null;
  let lastMs = null;
  let analyzedCells = null;
  let prevBoxes = null;
  let analyses = 0;
  const reasons = { run: 0, throttled: 0, "same-cells": 0, selection: 0, "no-cells": 0 };
  const comparisons = [];

  sizes.forEach((end, index) => {
    const nowMs = (index + 1) * tickMs;
    const slice = rows.slice(0, end);
    const grid = stepGridPoints({
      rows: slice,
      stepIndex: findStepColumn(slice),
      signalOf: (row) => legacyRowMagnitude(row, cols),
    });
    if (!grid.ok) return;
    const window = liveFrameFromBounds(dataPointBounds(grid.points));
    const plan = planLiveGrid({ frame: window.frame, points: grid.points, previous: planState });
    const frame = plan?.frame ?? window.frame;
    const built = buildDataGrid({
      points: grid.points,
      frame,
      gridRes: plan?.gridRes ?? 0,
      origin: plan?.origin ?? null,
    });
    planState = plan;
    const decision = shouldAutoAnalyze({
      cells: built.cells.length,
      analyzedCells,
      lastMs,
      nowMs,
      minIntervalMs: intervalMs,
    });
    reasons[decision.reason] = (reasons[decision.reason] || 0) + 1;
    if (!decision.run) return;

    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
      ledger,
    });
    analyses += 1;
    const boxes = new Map();
    const moved = [];
    for (const detection of analysis.detections) {
      const box = detectionBox(detection);
      if (!box) continue;
      const id = detection?.ledger?.id || "";
      boxes.set(id, box);
      const before = prevBoxes?.get(id);
      if (before) moved.push(Math.hypot(box.cx - before.cx, box.cz - before.cz));
    }
    if (prevBoxes) {
      const prevIds = new Set(prevBoxes.keys());
      comparisons.push({
        tick: index + 1,
        nowMs,
        points: end,
        cells: built.cells.length,
        detections: analysis.detections.length,
        added: [...boxes.keys()].filter((id) => !prevIds.has(id)).length,
        dropped: [...prevIds].filter((id) => !boxes.has(id)).length,
        stale: analysis.detections.filter((d) => d?.ledger?.stale).length,
        moved,
        cellM: Math.max(
          Number(built.stats?.cellWidthM) || 0,
          Number(built.stats?.cellLengthM) || 0
        ),
      });
    }
    prevBoxes = boxes;
    analyzedCells = built.cells.length;
    lastMs = nowMs;
  });

  const measuredMs = sizes.length * tickMs;
  return {
    name,
    intervalMs,
    rows: rows.length,
    ticks: sizes.length,
    reasons,
    comparisons,
    summary: summariseChurn(comparisons, { analyses, measuredMs }),
  };
}

/** Konsol/rapor satırı (saf; test aynı biçimi okur). */
export function churnRowText(row) {
  const s = row.summary;
  return (
    `${row.name} · ${row.intervalMs} ms`
    + ` · ${s.analyses} analiz / ${s.comparisons} karşılaştırma`
    + ` · eklenen ${s.added} · geri çekilen ${s.dropped}`
    + ` · churn/dk ${s.churnPerMinute ?? "—"} · churn/karşılaştırma ${s.churnPerComparison ?? "—"}`
    + ` · kayma medyan ${round(s.moves.median, 2)} m / p90 ${round(s.moves.p90, 2)} m`
    + ` · hücreden büyük ${s.overCell}/${s.movementTotal}`
    + ` · bayat max ${s.staleMax} · tespit ${s.detectionsRange[0]}–${s.detectionsRange[1]}`
  );
}

/** Rapor dosyası — sayılar ölçümden (JSON) üretilir, iki yerde durmaz. */
export const REPORT_MD = path.join(OUT_DIR, "analiz-churn.md");
export const REPORT_JSON = path.join(OUT_DIR, "analiz-churn.json");

/**
 * Rapor blokları (ortak motor: `scripts/reportBlocks.mjs`). Sayı taşıyan HER
 * yer burada üretilir; markdown yalnız metni taşır.
 */
export const REPORT_BLOCKS = {
  header: (d) => [
    `- Kayıt klasörü: \`${d.recordDir}\``,
    `- Alan eşlemesi: \`${d.roles ?? "(yok)"}\``,
    `- Zaman modeli: cihaz turu ${d.tickMs} ms · ölçüm penceresi ${d.seconds} s`
      + " (simülasyon — gerçek BLE paket zamanlaması yok)",
    "- Kapı: `liveAnalysis.shouldAutoAnalyze({ minIntervalMs })` — aralıklar operatör seçenekleri (`AUTO_ANALYZE_INTERVAL_CHOICES`)",
    `- Ölçüm: ${d.at}`,
  ].join("\n"),
  pool: (d) => [
    "| aralık | analiz | karşılaştırma | eklenen | geri çekilen | churn/dk | churn/karşılaştırma | listesi değişen | tespit | kayma medyan | kayma p90 | hücreden büyük | bayat (max) |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...(d.pooled || []).map((row) => {
      const s = row.summary || {};
      const moves = s.moves || {};
      const range = s.detectionsRange || [null, null];
      return `| ${row.intervalMs} ms | ${s.analyses} | ${s.comparisons} | ${s.added} | ${s.dropped}`
        + ` | ${s.churnPerMinute ?? "—"} | ${s.churnPerComparison ?? "—"} | ${s.listChanged}`
        + ` | ${range[0]}–${range[1]}`
        + ` | ${round(moves.median, 2)} m | ${round(moves.p90, 2)} m | ${s.overCell}/${s.movementTotal} | ${s.staleMax} |`;
    }),
  ].join("\n"),
  records: (d) => [
    "| kayıt | aralık | analiz | eklenen | geri çekilen | churn/dk | kayma p90 |",
    "|---|---|---|---|---|---|---|",
    ...(d.records || []).flatMap((rec) => (rec.runs || []).map((run) => {
      if (run.error) return `| ${rec.name} | ${run.intervalMs} ms | — | — | — | — | ${run.error} |`;
      const s = run.summary || {};
      return `| ${rec.name} | ${run.intervalMs} ms | ${s.analyses} | ${s.added} | ${s.dropped}`
        + ` | ${s.churnPerMinute ?? "—"} | ${round((s.moves || {}).p90, 2)} m |`;
    })),
  ].join("\n"),
};

/**
 * Kayıtları bul, seçenek aralıklarını ölç, raporu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number, intervals?:number[]}} [options]
 */
export function runChurnCadenceProbe({
  limit: limitArg = null,
  dir: dirArg = null,
  seconds = null,
  intervals = CHURN_INTERVALS,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 3) || 3);
  const span = Math.max(10, Number(seconds ?? process.env.VOTEX_CHURN_SECONDS ?? 60) || 60);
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

  console.log(`analiz churn'ü: ${files.length} kayıt · ${span} s · ${DEVICE_TICK_MS} ms tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const candidates = (Array.isArray(intervals) && intervals.length ? intervals : CHURN_INTERVALS)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);

  const records = files.map((file) => {
    const runs = candidates.map((intervalMs) => measureIntervalChurn(file, roles, { seconds: span, intervalMs }));
    for (const run of runs) {
      if (run.error) {
        console.log(`${run.name} · ${run.intervalMs} ms · ÖLÇÜLEMEDİ: ${run.error}`);
        continue;
      }
      console.log(churnRowText(run));
    }
    return { name: path.basename(file), runs };
  });

  // HAVUZ: aynı aralığın tüm kayıtlardaki karşılaştırmaları tek özette
  // (kayma/hücre eşiği satır bazında taşınır — kayıtlar karışmaz).
  const pooled = candidates.map((intervalMs) => {
    const runs = records.flatMap((rec) => rec.runs.filter((run) => run.intervalMs === intervalMs));
    const measured = runs.filter((run) => !run.error);
    const rows = measured.flatMap((run) => run.comparisons);
    const analyses = measured.reduce((sum, run) => sum + (run.summary?.analyses || 0), 0);
    const measuredMs = measured.reduce((sum, run) => sum + (run.summary?.measuredSeconds || 0) * 1000, 0);
    return { intervalMs, summary: summariseChurn(rows, { analyses, measuredMs }) };
  });

  // TEK ölçüm kaynağı: JSON. Karşılaştırma dizileri JSON'a GİRMEZ (özet yeter).
  const at = new Date().toISOString();
  const measurement = {
    at,
    version: packageVersion(),
    recordDir: dir,
    roles: roles ? roles.key : null,
    tickMs: DEVICE_TICK_MS,
    seconds: span,
    intervals: candidates,
    pooled,
    records: records.map((rec) => ({
      name: rec.name,
      runs: rec.runs.map((run) => ({
        name: run.name,
        intervalMs: run.intervalMs,
        error: run.error || null,
        summary: run.summary || null,
      })),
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
    seconds: span,
    intervals: candidates,
    records,
    pooled,
    reportPath: REPORT_MD,
    jsonPath: REPORT_JSON,
    report,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/analiz-churn.md",
];
