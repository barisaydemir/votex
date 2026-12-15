#!/usr/bin/env node
/**
 * liveDetectionCountProbe.mjs — TESPİT SAYISINI NE BELİRLİYOR?
 *
 * Soru (operatör): ızgara çökmesi gitti (res 41–68, hücre başına ölçüm 2) ama
 * tespitler 5 / 36 / 7 / 9'da kalıyor. Bu sayıyı belirleyen şey ızgara
 * çözünürlüğü/destek mi, dedektör eşiği mi (min alan / güven / tohum), yoksa
 * veri yoğunluğu mu?
 *
 * Ölçüm ÜRETİM zincirinden geçer, tek fark deney düzenekleridir:
 *   kayıt → `stepGridPoints` (|B|) → `planLiveGrid`/`buildDataGrid`
 *          → `analyzeLiveCells` (kayıt için) + aşama sayımı
 * Aşama sayımı `analyzeLiveCells`in kullandığı AYNI üretim fonksiyonlarıyla
 * yapılır (`analyzeDepth` → `buildStructureDetections` → `summarizeTiers`);
 * ikinci bir dedektör/eşik yazılmaz.
 *
 * DÜZENEKLER
 *  1. `üretim`      — birim uzayı ilk turdan devralınan plan (bugünkü canlı yol)
 *  2. `sıfırdan`    — aynı metre noktalarıyla sıfırdan plan
 *  3. `ızgara`      — AYNI hücre değerleri, `gridRes` zorlanmış (24…96)
 *  4. `hassasiyet`  — AYNI hücreler, yalnız hassasiyet yüzdesi (20…95)
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_DETECTION_COUNT_AUDIT=1 npx vitest run scripts/liveDetectionCountProbe.test.js
 * Çıktı: reports/canli-sinyal/tespit-sayisi.md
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
import { robustDisplayRange } from "../ui/hybrid/gridRender.js";
import { analyzeDepth } from "../ui/hybrid/depthAnalysis.js";
import { buildStructureDetections } from "../ui/hybrid/structureTiers.js";
import {
  calculateSensitivityParameters,
  summarizeTiers,
} from "../ui/hybrid/sensitivity.js";
import { LOW_FIELD_K } from "../ui/hybrid/lowField.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { dateOf, packageVersion, refreshReport, withSourceData } from "./reportBlocks.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** Rapor dosyası — sayılar ölçümden (JSON) üretilir, iki yerde durmaz. */
export const REPORT_MD = path.join(OUT_DIR, "tespit-sayisi.md");
export const REPORT_JSON = path.join(OUT_DIR, "tespit-sayisi.json");

/** "Az tespit" eşiği — tek yerde; bulgu cümlesi bu sayıyı kullanır. */
export const MIN_DETECTIONS = 10;

/** Rapor blokları (ortak motor: `scripts/reportBlocks.mjs`). */
export const REPORT_BLOCKS = {
  header: (d) => [
    `- Kayıt klasörü: \`${d.recordDir}\``,
    `- Alan eşlemesi: \`${d.roles ?? "(yok)"}\``,
    `- Zincir: kayıt → \`stepGridPoints\` (|B|) → plan → \`buildDataGrid\` → \`analyzeLiveCells\`; aşama sayımı \`analyzeDepth\` → \`buildStructureDetections\` → \`summarizeTiers\``,
    `- Çerçeve: ${d.frame.widthM} × ${d.frame.lengthM} m (birim uzayından metreye geçiş senaryosu) · hassasiyet %${d.sensitivity}`,
    `- Ölçüm: ${d.at}`,
  ].join("\n"),
  pool: (d) => {
    const rows = [
      ["üretim (devralınan plan)", d.pooled.production],
      ["sıfırdan plan", d.pooled.fresh],
    ];
    return [
      "| düzenek | kayıt | res (ort.) | destek (ort.) | tespit (ort.) |",
      "|---|---|---|---|---|",
      ...rows.map(([label, row]) => `| ${label} | ${row.records} | ${row.resMean} | ${row.supportMean} | ${row.detectionsMean} |`),
    ].join("\n");
  },
  perRecord: (d) => [
    "| kayıt | düzenek | res | hücre (m) | destek | doluluk | ham | onaylı | aday | tespit |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...(d.records || []).flatMap((rec) => [["üretim", rec.production], ["sıfırdan", rec.fresh]]
      .map(([label, row]) => `| ${rec.name} | ${label} | ${row.gridRes} | ${row.cellM} | ${row.supportMedian}/${row.supportMax}`
        + ` | %${Math.round(row.fillRatio * 100)} | ${row.raw} | ${row.confirmed} | ${row.candidate} | ${row.detections} |`)),
  ].join("\n"),
  gridSweep: (d) => [
    "| kayıt | res | hücre (m) | destek | doluluk | ham | onaylı | aday | tespit |",
    "|---|---|---|---|---|---|---|---|---|",
    ...(d.records || []).flatMap((rec) => (rec.gridSweep || [])
      .filter((row) => !row.error)
      .map((row) => `| ${rec.name} | ${row.gridRes} | ${row.cellM} | ${row.supportMedian}/${row.supportMax}`
        + ` | %${Math.round(row.fillRatio * 100)} | ${row.raw} | ${row.confirmed} | ${row.candidate} | ${row.detections} |`)),
  ].join("\n"),
  sensSweep: (d) => [
    "| kayıt | % | tohum z | min alan (hücre) | ham | onaylı | aday | gürültü | tespit |",
    "|---|---|---|---|---|---|---|---|---|",
    ...(d.records || []).flatMap((rec) => (rec.sensSweep || [])
      .map((row) => `| ${rec.name} | ${row.percent} | ${row.params?.seedZ} | ${row.params?.minArea}`
        + ` | ${row.raw} | ${row.confirmed} | ${row.candidate} | ${row.noise} | ${row.kept} |`)),
  ].join("\n"),
  findings: (d) => {
    const min = d.minDetections;
    const short = (list) => list.map((rec) => `${rec.name} (${rec.detections})`).join(" · ");
    return [
      d.productionShort.length
        ? `- Üretim planında ${min} tespitin altında kalan kayıt: ${short(d.productionShort)}.`
        : `- Üretim planında bütün kayıtlar ≥ ${min} tespit veriyor.`,
      d.freshShort.length
        ? `- Sıfırdan planda da ${min}'un altında kalan kayıt: ${short(d.freshShort)} — bu kayıtlarda tespit sayısı ızgara planından değil VERİDEN geliyor.`
        : `- Sıfırdan plan bütün kayıtlarda ≥ ${min} tespit veriyor; fark üretim planının devraldığı hücre boyunda.`,
      "- Izgara süpürmesi: aynı noktalarda res büyüdükçe tespit sayısının değişimi yukarıdaki tabloda; destek düşük kalan satırlar karşılaştırılabilir.",
      "- Hassasiyet süpürmesi: hücreler değişmeden yalnız eşik düşürülünce kazanılan tespit sayısı — fark büyükse sınır dedektör eşiğidir, küçükse veri.",
    ].join("\n");
  },
};

/**
 * Hücre listesini ÜRETİM dedektöründen geçir ve AŞAMA sayılarını ver.
 *
 * `analyzeLiveCells` ile aynı girdiler/parametreler kullanılır; amaç tespitin
 * hangi kapıda elendiğini saymaktır (ham küme → onaylı/aday → gürültü).
 *
 * @param {Array} cells `buildDataGrid` hücreleri
 * @param {{widthM:number,lengthM:number}} frame
 * @param {number} gridRes
 * @param {number} percent hassasiyet yüzdesi
 */
export function detectionStages(cells, frame, gridRes, percent = 50) {
  const list = Array.isArray(cells) ? cells : [];
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  if (!list.length || !res) return { raw: 0, confirmed: 0, candidate: 0, noise: 0, kept: 0 };
  const params = calculateSensitivityParameters(percent);
  const values = list.map((cell) => Number(cell.magnetic ?? cell.nT)).filter(Number.isFinite);
  const ntRange = robustDisplayRange(values);
  const cellSizeM = ((Number(frame?.widthM) || 0) + (Number(frame?.lengthM) || 0)) / 2 / res;
  const depth = analyzeDepth({ fusionGrid: list, gridRes: res, ntRange, cellSizeM, anomalyOnly: true });
  const detections = buildStructureDetections({
    fusionGrid: list,
    depthResult: depth,
    frameWidthM: Number(frame?.widthM) || null,
    frameLengthM: Number(frame?.lengthM) || null,
    gridRes: res,
    sensitivityParams: {
      seedZ: params.seedZ,
      confirmedZ: params.confirmedZ,
      confirmedConf: params.confirmedConf,
      minConfidence: params.minConfidence,
      minArea: params.minArea,
      lowSeedZ: LOW_FIELD_K,
    },
  });
  const tiers = summarizeTiers(detections, percent);
  return {
    raw: detections.length,
    confirmed: tiers.confirmed,
    candidate: tiers.candidate,
    noise: tiers.noise,
    kept: tiers.kept,
    params: { seedZ: params.seedZ, minArea: params.minArea, minConfidence: params.minConfidence },
  };
}

/** Ölçülen hücrelerden tek satır (saf). */
export function cellRowText(cfg, row) {
  if (row?.error) return `${cfg} · ÖLÇÜLEMEDİ: ${row.error}`;
  return (
    `${cfg} · res ${row.gridRes} · hücre ${row.cellM} m · destek ${row.supportMedian}/${row.supportMax}`
    + ` · doluluk %${Math.round((row.fillRatio || 0) * 100)}`
    + ` · ham ${row.raw} → onaylı ${row.confirmed} + aday ${row.candidate} = ${row.kept}`
  );
}

/**
 * Bir nokta kümesini planla, ölç ve aşamaları say.
 *
 * `grid` verilirse AYNI hücreler yeniden kurulmaz (hassasiyet süpürmesi üretim
 * hücrelerini doğrudan kullanır — ikinci bir ızgara kurulumu yok).
 */
export function measureCells(points, plan, percent = 50, grid = null) {
  if (!plan) return { points: points.length, error: "ızgara planı kurulamadı" };
  const built = grid ?? buildDataGrid({
    points,
    frame: plan.frame,
    gridRes: plan.gridRes,
    origin: plan.origin,
  });
  const supports = built.cells.map((cell) => Number(cell.pointCount) || 0).sort((a, b) => a - b);
  const analysis = analyzeLiveCells({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    sensitivity: percent,
  });
  const stages = detectionStages(built.cells, built.frame, built.gridRes, percent);
  return {
    points: points.length,
    gridRes: built.gridRes,
    cellM: round(Math.max(built.stats?.cellWidthM || 0, built.stats?.cellLengthM || 0), 3),
    cells: built.cells.length,
    fillRatio: Number(built.stats?.fillRatio) || 0,
    supportMedian: supports.length ? supports[Math.floor(supports.length / 2)] : 0,
    supportMax: supports.length ? supports[supports.length - 1] : 0,
    detections: (analysis.detections || []).length,
    ...stages,
  };
}

/**
 * Bir kaydı düzeneklerle ölç (üretim / sıfırdan / ızgara / hassasiyet).
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object}|null} roles
 * @param {{frame?:{widthM:number,lengthM:number}, resolutions?:number[], percents?:number[]}} [options]
 */
export function measureRecord(file, roles, {
  frame = { widthM: 12, lengthM: 12 },
  resolutions = [24, 32, 40, 48, 56, 64, 72, 80, 88, 96],
  percents = [20, 35, 50, 65, 80, 95],
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  if (!cols) return { name, error: "alan sütunları çözülemedi" };
  const rows = collected.rows;
  const cut = Math.max(4, Math.round(rows.length * 0.1));
  const firstRows = rows.slice(0, cut);
  const unitGrid = stepGridPoints({
    rows: firstRows,
    stepIndex: findStepColumn(firstRows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
  });
  const meterGrid = stepGridPoints({
    rows,
    stepIndex: findStepColumn(rows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
    frame,
    frameSource: "position",
  });
  if (!unitGrid.ok || !meterGrid.ok) return { name, error: "ızgaralar kurulamadı" };
  const unitPlan = planLiveGrid({
    frame: liveFrameFromBounds(dataPointBounds(unitGrid.points)).frame,
    points: unitGrid.points,
    originAtZero: true,
  });
  const window = liveFrameFromBounds(dataPointBounds(meterGrid.points));
  const prodPlan = planLiveGrid({
    frame: window.frame,
    points: meterGrid.points,
    previous: unitPlan,
    originAtZero: true,
  });
  const freshPlan = planLiveGrid({
    frame: window.frame,
    points: meterGrid.points,
    originAtZero: true,
  });
  if (!prodPlan || !freshPlan) return { name, error: "plan kurulamadı" };

  // Üretim hücreleri BİR kez kurulur: hem üretim satırı hem hassasiyet
  // süpürmesi aynı `buildDataGrid` çıktısını okur.
  const prodGrid = buildDataGrid({
    points: meterGrid.points,
    frame: prodPlan.frame,
    gridRes: prodPlan.gridRes,
    origin: prodPlan.origin,
  });
  const production = measureCells(meterGrid.points, prodPlan, 50, prodGrid);
  const fresh = measureCells(meterGrid.points, freshPlan);

  // IZGARA: noktalar aynı, yalnız çözünürlük zorlanır (dedektör ölçeği).
  const gridSweep = resolutions.map((gridRes) => {
    const plan = { ...prodPlan, gridRes };
    return { requested: gridRes, ...measureCells(meterGrid.points, plan) };
  });

  // HASSASİYET: hücreler AYNI (üretim hücreleri), yalnız eşik değişir.
  const sensSweep = percents.map((percent) => {
    const stages = detectionStages(prodGrid.cells, prodGrid.frame, prodGrid.gridRes, percent);
    return { percent, ...stages };
  });

  return {
    name,
    rows: rows.length,
    stepPoints: meterGrid.points.length,
    production,
    fresh,
    gridSweep,
    sensSweep,
  };
}

/** Havuz: düzenek başına kayıt ortalaması (sayı uydurmadan). */
export function summariseRecords(records) {
  const ok = (records || []).filter((rec) => !rec.error);
  const mean = (list, pick) => {
    const values = list.map(pick).filter((v) => Number.isFinite(v));
    return values.length ? round(values.reduce((s, v) => s + v, 0) / values.length, 2) : null;
  };
  return {
    production: {
      records: ok.length,
      resMean: mean(ok, (rec) => rec.production.gridRes),
      supportMean: mean(ok, (rec) => rec.production.supportMedian),
      detectionsMean: mean(ok, (rec) => rec.production.detections),
    },
    fresh: {
      records: ok.length,
      resMean: mean(ok, (rec) => rec.fresh.gridRes),
      supportMean: mean(ok, (rec) => rec.fresh.supportMedian),
      detectionsMean: mean(ok, (rec) => rec.fresh.detections),
    },
  };
}

/** Kayıtları bul, ölç, raporu yaz. */
export function runDetectionCountProbe({ limit: limitArg = null, dir: dirArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 4) || 4);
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

  console.log(`tespit sayısı ölçümü: ${files.length} kayıt · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => {
    const rec = measureRecord(file, roles);
    if (rec.error) {
      console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
      return rec;
    }
    console.log(`\n${rec.name} · ${rec.rows} satır → ${rec.stepPoints} nokta`);
    console.log(`  üretim   · ${cellRowText("plan", rec.production)}`);
    console.log(`  sıfırdan · ${cellRowText("plan", rec.fresh)}`);
    for (const row of rec.gridSweep) console.log(`  ızgara ${row.requested} · ${cellRowText("", row)}`);
    for (const row of rec.sensSweep) {
      console.log(`  hassasiyet %${row.percent} · ham ${row.raw} → onaylı ${row.confirmed} + aday ${row.candidate} = ${row.kept}`);
    }
    return rec;
  });

  const pooled = summariseRecords(records);
  const measured = records.filter((rec) => !rec.error);

  // KARAR SAYILARI: üretim ile sıfırdan plan arasındaki fark ve eşik etkisi.
  const productionShort = measured
    .filter((rec) => rec.production.detections < MIN_DETECTIONS)
    .map((rec) => ({ name: rec.name, detections: rec.production.detections }));
  const freshShort = measured
    .filter((rec) => rec.fresh.detections < MIN_DETECTIONS)
    .map((rec) => ({ name: rec.name, detections: rec.fresh.detections }));

  // TEK ölçüm kaynağı: JSON; markdown ondan üretilir.
  const at = new Date().toISOString();
  const measurement = {
    at,
    version: packageVersion(),
    recordDir: dir,
    roles: roles ? roles.key : null,
    frame: { widthM: 12, lengthM: 12 },
    sensitivity: 50,
    minDetections: MIN_DETECTIONS,
    pooled,
    productionShort,
    freshShort,
    records: measured.map((rec) => ({
      name: rec.name,
      rows: rec.rows,
      stepPoints: rec.stepPoints,
      production: rec.production,
      fresh: rec.fresh,
      gridSweep: rec.gridSweep,
      sensSweep: rec.sensSweep,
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
    productionShort,
    freshShort,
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
  "reports/canli-sinyal/tespit-sayisi.md",
];
