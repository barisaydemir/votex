#!/usr/bin/env node
/**
 * liveFieldProbe.mjs — `field` BLOĞU GERÇEK KAYITTA DOLUYOR MU?
 *
 * Soru: DTA'ya gönderilen özetteki `field` (median/sigma/lowThreshold/
 * lowCells/lowShare/noiseFloor) gerçek bir kayıtta gerçekten doluyor mu, yoksa
 * `null` mu kalıyor? Boşsa kaynak (sahne kurulumu) düzeltilir.
 *
 * Yöntem — ÜRETİM zinciri, iki yol AYNI kayıttan:
 *   OYNATMA: kayıt → `pointsFromRecordingBase64` → `planRecording` (çerçeve +
 *     gridRes) → `buildDataGrid` → `lowFieldSummary` + `noiseFloor` → özet.
 *   CANLI (ölçülen): aynı noktalar → `liveFrameFromBounds` → `planLiveGrid`
 *     (hücre boyu/taban) → `buildDataGrid(origin)` → aynı iki ölçüm → özet.
 * Özet `buildLiveDtaBrief` ile kurulur; DTA'nın göreceği alanlar sayılır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_LIVE_FIELD_AUDIT=1 npx vitest run scripts/liveFieldProbe.test.js
 *   (VOTEX_RECORD_DIR=… · VOTEX_CHURN_LIMIT=6)
 * Çıktı: reports/canli-sinyal/alan-tabani.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid, dataPointBounds, suggestDataGridRes } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { lowFieldSummary } from "../ui/hybrid/lowField.js";
import { buildLiveDtaBrief } from "../ui/live/liveDtaBrief.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { stepGridPoints } from "../ui/live/stepGrid.js";
import { noiseFloor } from "../ui/live/noiseFloor.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
// Alan eşlemesi TEK kaynaktan (diğer sondalarla aynı).
import { writeSectionsReport } from "./reportBlocks.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const REPORT = path.join("reports", "canli-sinyal", "alan-tabani.md");

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const round = (value, digits = 2) => {
  const n = num(value);
  if (n === null) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** Ölçümü (hücre + düşük alan + gürültü) tek yerden kurar. */
function measure(cells, points) {
  const lowField = lowFieldSummary(cells);
  const noise = noiseFloor(points);
  return {
    cells: cells.length,
    median: round(lowField?.median, 1),
    sigma: round(lowField?.sigma, 2),
    threshold: round(lowField?.threshold, 1),
    lowCells: num(lowField?.cells),
    lowShare: round(lowField?.share, 3),
    measured: lowField?.measured === true,
    noise: {
      measured: noise?.measured === true,
      floor: round(noise?.floor, 2),
      runs: num(noise?.runs),
      readings: num(noise?.readings),
      why: String(noise?.why || ""),
    },
  };
}

/** DTA özetinde `field` alanlarından hangileri dolu? */
function briefFill(row, frame) {
  const brief = buildLiveDtaBrief({
    frame,
    source: "recording",
    cells: row.cellsSample,
    lowField: row.lowFieldRaw,
    noiseFloor: row.noiseRaw,
    analysis: {
      gridRes: row.gridRes,
      rows: [],
      detections: [],
      sensitivityParams: { seedZ: 1.75, confirmedZ: 3.5, minConfidence: 0.45, minArea: 40, lowSeedZ: 2.5 },
    },
  });
  const field = brief?.field || {};
  const keys = ["median", "sigma", "min", "max", "peakAnomaly", "lowThreshold", "lowCells", "lowShare", "noiseFloor"];
  const filled = keys.filter((key) => field[key] !== null && field[key] !== undefined);
  const empty = keys.filter((key) => field[key] === null || field[key] === undefined);
  return { filled, empty, field };
}

/**
 * Bir kaydı iki üretim yolundan geçirir.
 * @param {string} file kayıt yolu
 * @param {{fieldRoles?:object|null, unit?:string}} [options]
 */
export function measureLiveField(file, { fieldRoles = null, unit = "" } = {}) {
  const name = path.basename(file);
  const decoded = pointsFromRecordingBase64(fs.readFileSync(file).toString("base64"), { fieldRoles, unit });
  const readable = (list) => (Array.isArray(list) ? list : []).filter(
    (point) => Number.isFinite(Number(point?.x)) && Number.isFinite(Number(point?.y))
      && Number.isFinite(Number(point?.magnetic ?? point?.nT)),
  );
  let points = readable(decoded?.points);
  let positionSource = "measured";
  if (points.length < 2) {
    // Konum kapısı reddetti: ÜRETİM canlı yolu sıra ızgarasına düşer (|B|
    // sinyali). Harita bu noktalardan çizilir; `field` de buradan doğar.
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(fs.readFileSync(file).toString("base64"));
    const collected = collectLegacyRows(assembler.values());
    const mapped = fieldRoles ? applyFieldRoles(collected.columns, fieldRoles) : null;
    const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
    if (!cols) return { name, error: "alan sütunları çözülemedi" };
    const grid = stepGridPoints({ rows: collected.rows, signalOf: (row) => legacyRowMagnitude(row, cols) });
    if (!grid.ok) return { name, error: grid.note || "sıra ızgarası kurulamadı" };
    points = readable(grid.points);
    positionSource = "step-grid";
  }
  if (points.length < 2) return { name, error: "ölçülebilir nokta yok" };
  const bounds = dataPointBounds(points);
  if (!bounds) return { name, error: "sınır kurulamadı" };

  // OYNATMA (panel kayıt oynatırken `source: "recording"`).
  const recording = planRecording({ points, seriesCount: points.length });
  const playGrid = buildDataGrid({ points, frame: recording.frame, gridRes: recording.gridRes });
  const playback = measure(playGrid.cells, points);

  // CANLI (ölçülen yol, `source: "measured"`).
  const fit = liveFrameFromBounds(bounds);
  if (!fit?.frame) return { name, error: fit?.reason || "çerçeve kurulamadı" };
  const plan = planLiveGrid({ frame: fit.frame, points });
  const liveGrid = buildDataGrid({
    points,
    frame: fit.frame,
    gridRes: plan?.gridRes ?? suggestDataGridRes({ points, frame: fit.frame }),
    origin: plan?.origin ?? null,
  });
  const live = measure(liveGrid.cells, points);

  const fillPlay = briefFill(
    { ...playback, gridRes: playGrid.gridRes, cellsSample: playGrid.cells, lowFieldRaw: lowFieldSummary(playGrid.cells), noiseRaw: noiseFloor(points) },
    recording.frame,
  );
  const fillLive = briefFill(
    { ...live, gridRes: liveGrid.gridRes, cellsSample: liveGrid.cells, lowFieldRaw: lowFieldSummary(liveGrid.cells), noiseRaw: noiseFloor(points) },
    fit.frame,
  );

  return {
    name,
    points: points.length,
    positionSource,
    frame: { widthM: round(recording.frame?.widthM, 2), lengthM: round(recording.frame?.lengthM, 2), basis: recording.basis },
    playback: { ...playback, gridRes: playGrid.gridRes, fill: fillPlay },
    live: { ...live, gridRes: liveGrid.gridRes, fill: fillLive },
  };
}

/** Kayıtların hükmü (saf). */
export function summariseLiveField(records) {
  const rows = (Array.isArray(records) ? records : []).filter((rec) => !rec?.error);
  const withCells = rows.filter((rec) => rec.playback.cells > 0 || rec.live.cells > 0);
  return {
    records: rows.length,
    withCells: withCells.length,
    measuredPosition: rows.filter((rec) => rec.positionSource === "measured").length,
    // `median` ölçümün kendisidir: sahne kurulduysa dolmalı.
    medianDolu: withCells.filter((rec) => rec.playback.median !== null).length,
    sigmaDolu: withCells.filter((rec) => rec.playback.sigma !== null).length,
    thresholdDolu: withCells.filter((rec) => rec.playback.threshold !== null).length,
    noiseDolu: withCells.filter((rec) => rec.playback.noise.measured).length,
    // Gürültü tabanı neden boş: "durgun durak yok" gibi sebep (ölçüm değil sınır).
    noiseWhy: [...new Set(withCells.map((rec) => rec.playback.noise.why).filter(Boolean))],
    // DTA özetinde alanların kaçı dolu (iki yol için en kötüsü).
    playFilled: withCells.map((rec) => rec.playback.fill.filled.length),
    liveFilled: withCells.map((rec) => rec.live.fill.filled.length),
    playEmpty: withCells.flatMap((rec) => rec.playback.fill.empty),
  };
}

function cell(value) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

/** Markdown raporu (saf). */
export function liveFieldMarkdown(records, summary) {
  const lines = [
    "# `field` (nT) gerçek kayıtta dolu mu?",
    "",
    "## Özet",
    "",
    `Ölçülen kayıt: ${summary.records} · sahnede hücresi olan: ${summary.withCells}`,
    `Taban dolu (oynatma): ${summary.medianDolu} · sigma: ${summary.sigmaDolu} · eşik: ${summary.thresholdDolu} · gürültü tabanı: ${summary.noiseDolu}`
    + (summary.noiseWhy.length ? ` (sebep: ${summary.noiseWhy.join(" · ")})` : "")
    + ` · ölçülen konumlu kayıt: ${summary.measuredPosition}`,
    `DTA alan doluluğu (9 alan) — oynatma: ${summary.playFilled.join(", ") || "—"} · canlı: ${summary.liveFilled.join(", ") || "—"}`,
    summary.playEmpty.length
      ? `Boş kalan alanlar (oynatma): ${[...new Set(summary.playEmpty)].join(", ")}`
      : "Boş kalan alan yok.",
    "",
    "## Kayıt tablosu",
    "",
    "| Kayıt | Konum | Nokta | Hücre | Taban | sigma | Eşik | Düşük hücre | Pay | Gürültü | Dolu |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${cell(rec.name)} | — | — | — | — | — | — | — | — | ölçülemedi: ${cell(rec.error)} | — |`);
      continue;
    }
    const p = rec.playback;
    lines.push(
      `| ${rec.name} | ${rec.positionSource} | ${rec.points} | ${p.cells} | ${cell(p.median)} | ${cell(p.sigma)} | ${cell(p.threshold)} | `
      + `${cell(p.lowCells)} | ${cell(p.lowShare)} | `
      + `${p.noise.measured ? `${cell(p.noise.floor)} nT · ${cell(p.noise.runs)} durak` : `ölçülemedi: ${cell(p.noise.why)}`} | `
      + `${p.fill.filled.length}/9 |`,
    );
  }
  lines.push(
    "",
    "## Not",
    "",
    "Not: taban/sigma `lowFieldSummary` (robust medyan/MAD), eşik = taban − k·sigma",
    "(`LOW_FIELD_K`); gürültü tabanı durgun durakların medyan sigma'sıdır. \"—\" ölçüm",
    "YOK demektir (0 değil).",
    "",
  );
  return lines.join("\n");
}

/** Kayıtlar + rapor yazımı (sonda koşumu). */
export function runLiveFieldProbe({
  dir = process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"),
  limit = Number(process.env.VOTEX_CHURN_LIMIT || 6),
  outPath = REPORT,
} = {}) {
  const roles = savedRoles();
  const files = fs.readdirSync(dir).filter((n) => n.endsWith(".bin")).sort().slice(-Math.max(1, limit));
  const records = files.map((file) => measureLiveField(path.join(dir, file), {
    fieldRoles: roles?.fieldRoles || null,
    unit: roles?.unit || "",
  }));
  const summary = summariseLiveField(records);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  // Bölüm blokları: sayılar JSON'dan, markdown ondan üretilir.
  const jsonPath = outPath.replace(/\.md$/, ".json");
  writeSectionsReport({
    reportPath: outPath,
    jsonPath,
    lines: String(liveFieldMarkdown(records, summary)).split("\n"),
  });
  return { records, summary, outPath, jsonPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/alan-tabani.md",
];
