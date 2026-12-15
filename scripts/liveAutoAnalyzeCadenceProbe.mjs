#!/usr/bin/env node
/**
 * liveAutoAnalyzeCadenceProbe.mjs — EŞ ZAMANLI ANALİZ RİTMİNİ ÖLÇ (hüküm vermez).
 *
 * Soru: canlı turda ağır motor ne sıklıkla koşuyor ve tespit LİSTESİ ne sıklıkla
 * yenileniyor? Kapı tek yerde (`liveAnalysis.shouldAutoAnalyze`): hücre sayısı
 * değişmediyse koşmaz, satır seçiliyken ertelenir, son koşumdan bu yana
 * `minIntervalMs` geçmediyse bekler. Şüphe: 700 ms aralığı gerçek cihaz ritminde
 * (ölçüm turu 250 ms) neredeyse her turda analizi yeniden koşturuyor → liste
 * sürekli değişiyor.
 *
 * Ölçüm ÜRETİM zincirini kullanır (ikinci bir kural yok):
 *   kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid`
 *          → `analyzeLiveCells` + tespit defteri
 * ve aday aralıklar yalnız `shouldAutoAnalyze({ minIntervalMs })` ile ayrılır.
 *
 * ZAMAN MODELİ (açıkça yazılır, uydurma yok): cihaz turu 250 ms (`liveAnalysis`
 * yorumundaki üretim ritmi); kayıt bu ritimde `tickCount` tura eşit bölünür.
 * Her turda önce veri büyür, sonra KAPI sorulur; koşarsa analiz + liste sayımı
 * yapılır. Gerçek BLE paket zamanlaması yoktur — bu bir simülasyondur.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_CADENCE_AUDIT=1 npx vitest run scripts/liveAutoAnalyzeCadenceProbe.test.js
 *   (VOTEX_CADENCE_SECONDS=30 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/analiz-ritmi.md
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
import { analyzeLiveCells, shouldAutoAnalyze } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { detectionBox } from "../ui/live/structureMerge.js";
import { dateOf, packageVersion, refreshReport, withSourceData } from "./reportBlocks.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/**
 * Ölçülen aralıklar (ms): eski 700 ms taban + operatör seçenekleri
 * (`AUTO_ANALYZE_INTERVAL_CHOICES` = 1 000 · 2 500 · 5 000).
 */
export const CADENCE_CANDIDATES = [700, 1000, 2500, 5000];

/** Cihaz canlı tur ritmi (ms) — `liveAnalysis` yorumundaki üretim değeri. */
export const DEVICE_TICK_MS = 250;

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/**
 * Bir kaydı `tickCount` tura böler (her tur `tickMs` sürer).
 *
 * @param {number} total satır sayısı
 * @param {number} tickMs tur süresi
 * @param {number} seconds ölçüm süresi
 * @returns {number[]} her turun kümülatif satır ucu
 */
export function cadenceTicks(total, tickMs = DEVICE_TICK_MS, seconds = 30) {
  const rows = Math.max(0, Math.floor(Number(total) || 0));
  const tick = Math.max(1, Math.floor(Number(tickMs) || DEVICE_TICK_MS));
  const span = Math.max(1, Number(seconds) || 30);
  const count = Math.max(1, Math.floor((span * 1000) / tick));
  if (rows === 0) return [];
  const perTick = Math.max(1, Math.ceil(rows / count));
  const out = [];
  for (let end = perTick; end < rows; end += perTick) out.push(end);
  out.push(rows);
  return out;
}

/**
 * Tespit listesinin KİMLİK kümesi (liste yenilendi mi sorusunun ölçüsü).
 * @param {Array} detections
 */
export function detectionKey(detections) {
  return (Array.isArray(detections) ? detections : [])
    .map((d) => {
      const box = detectionBox(d);
      const id = d?.ledger?.id || "";
      // Kutu yoksa ham merkez okunur (ikinci bir kutu kuralı yazılmaz) — konum
      // değişimi listeyi yine "yenilendi" yapar.
      const pos = box
        ? `${round(box.cx, 1)}|${round(box.cz, 1)}`
        : `${round(Number(d?.x), 1)}|${round(Number(d?.z), 1)}`;
      return `${id}@${pos}`;
    })
    .sort()
    .join(",");
}

/**
 * Kaydı aday aralıklarla ölç.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{seconds?:number, tickMs?:number, sensitivity?:number, candidates?:number[]}} [options]
 */
export function measureCadence(file, roles, {
  seconds = 30,
  tickMs = DEVICE_TICK_MS,
  sensitivity = 50,
  candidates = CADENCE_CANDIDATES,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, error: "alan sütunları çözülemedi", runs: [] };
  const sizes = cadenceTicks(rows.length, tickMs, seconds);
  if (!sizes.length) return { name, error: "ölçüm yok", runs: [] };

  const runs = [];
  for (const interval of candidates) {
    const ledger = createDetectionLedger();
    let planState = null;
    let lastMs = null;
    let analyzedCells = null;
    let prevKey = null;
    let cellsNow = 0;
    const reasons = { run: 0, throttled: 0, "same-cells": 0, selection: 0, "no-cells": 0 };
    const samples = [];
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
      cellsNow = built.cells.length;
      const decision = shouldAutoAnalyze({
        cells: cellsNow,
        analyzedCells,
        lastMs,
        nowMs,
        minIntervalMs: interval,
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
      const key = detectionKey(analysis.detections);
      const changed = prevKey === null ? analysis.detections.length > 0 : key !== prevKey;
      prevKey = key;
      analyzedCells = cellsNow;
      lastMs = nowMs;
      samples.push({
        tick: index + 1,
        nowMs,
        cells: cellsNow,
        detections: analysis.detections.length,
        changed,
      });
    });
    const measuredMs = sizes.length * tickMs;
    const changed = samples.filter((s) => s.changed).length;
    const perMinute = (value) => round((value / Math.max(1, measuredMs)) * 60_000, 1);
    runs.push({
      intervalMs: interval,
      ticks: sizes.length,
      measuredSeconds: round(measuredMs / 1000, 1),
      runs: samples.length,
      runsPerMinute: perMinute(samples.length),
      listChanges: changed,
      listChangesPerMinute: perMinute(changed),
      reasons,
      detectionsRange: samples.length
        ? [Math.min(...samples.map((s) => s.detections)), Math.max(...samples.map((s) => s.detections))]
        : [null, null],
    });
  }
  return { name, rows: rows.length, ticks: sizes.length, runs };
}

/** Rapor dosyası — sayılar ölçümden (JSON) üretilir, iki yerde durmaz. */
export const REPORT_MD = path.join(OUT_DIR, "analiz-ritmi.md");
export const REPORT_JSON = path.join(OUT_DIR, "analiz-ritmi.json");

/**
 * Rapor blokları. Sayı taşıyan HER yer burada üretilir; markdown yalnız
 * metni taşır (`scripts/reportBlocks.mjs` motoru).
 */
export const REPORT_BLOCKS = {
  header: (d) => [
    `- Kayıt klasörü: \`${d.recordDir}\``,
    `- Alan eşlemesi: \`${d.roles ?? "(yok)"}\``,
    `- Zaman modeli: cihaz turu ${d.tickMs} ms · ölçüm penceresi ${d.seconds} s`
      + " (simülasyon — gerçek BLE paket zamanlaması yok)",
    "- Kapı: `liveAnalysis.shouldAutoAnalyze` (üretim kuralı; adaylar yalnız `minIntervalMs` ile ayrılır)",
    `- Ölçüm: ${d.at}`,
  ].join("\n"),
  rows: (d) => [
    "| kayıt | aralık | analiz | analiz/dk | liste yenilendi | liste/dk | tespit | kapı gerekçeleri |",
    "|---|---|---|---|---|---|---|---|",
    ...(d.rows || []).map((row) => {
      const reasons = Object.entries(row.reasons || {})
        .filter(([, n]) => n > 0)
        .map(([reason, n]) => `${reason} ${n}`)
        .join(" · ");
      return `| ${row.name} | ${row.intervalMs} ms | ${row.runs} / ${row.measuredSeconds} s | ${row.runsPerMinute}`
        + ` | ${row.listChanges} | ${row.listChangesPerMinute} | ${row.detectionsRange[0]}–${row.detectionsRange[1]} | ${reasons} |`;
    }),
  ].join("\n"),
};

/** Ölçüm satırlarını konsol metnine çevir (saf; test aynı biçimi okur). */
export function cadenceRowText(row) {
  return (
    `${row.name} · ${row.intervalMs} ms`
    + ` · ${row.runs} analiz / ${row.measuredSeconds} s (${row.runsPerMinute}/dk)`
    + ` · liste yenilendi ${row.listChanges} (${row.listChangesPerMinute}/dk)`
    + ` · tespit ${row.detectionsRange[0]}–${row.detectionsRange[1]}`
    + ` · kapı: ${Object.entries(row.reasons)
      .filter(([, n]) => n > 0)
      .map(([reason, n]) => `${reason} ${n}`)
      .join(" · ")}`
  );
}

/**
 * Kayıtları bul, aday aralıkları ölç, raporu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number}} [options]
 */
export function runCadenceProbe({ limit: limitArg = null, dir: dirArg = null, seconds = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 3) || 3);
  const span = Math.max(5, Number(seconds ?? process.env.VOTEX_CADENCE_SECONDS ?? 30) || 30);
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

  console.log(`analiz ritmi: ${files.length} kayıt · ${span} s · ${DEVICE_TICK_MS} ms tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => measureCadence(file, roles, { seconds: span }));
  const rows = records.flatMap((rec) => (rec.error ? [] : rec.runs.map((run) => ({ name: rec.name, ...run }))));
  for (const row of rows) console.log(cadenceRowText(row));

  // TEK ölçüm kaynağı: JSON. Rapor bundan üretilir; markdown'a sayı yazılmaz.
  const at = new Date().toISOString();
  const measurement = {
    at,
    version: packageVersion(),
    recordDir: dir,
    roles: roles ? roles.key : null,
    tickMs: DEVICE_TICK_MS,
    seconds: span,
    candidates: CADENCE_CANDIDATES,
    rows,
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
  return { files: files.length, seconds: span, rows, reportPath: REPORT_MD, jsonPath: REPORT_JSON, report };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/analiz-ritmi.md",
];
