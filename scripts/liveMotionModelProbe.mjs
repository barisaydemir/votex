#!/usr/bin/env node
/**
 * liveMotionModelProbe.mjs — sınıfa özgü IMM hareket modelinin ölçümü.
 *
 * Gerçek kayıt büyüyen canlı akış gibi beslenir; her tur ÜRETİM zinciri koşar
 * (kayıt → |B| adım ızgarası → canlı pencere/ızgara → `analyzeLiveCells` +
 * izleyici + konum kestirici). Her turda `positionEstimates[].motion` okunur:
 * model (duran/hareketli), sınıf (metal/boşluk), tur başına hız, model
 * değişimi. Gerçek veride "doğru hareket" etiketi YOKTUR; bu yüzden bu tablo
 * dağılım/kararlılık ölçer, doğruluk hükmü vermez.
 *
 * Sentetik doğrulama ayrı bölümde ÜRETİM yolundan (`updatePositionEstimates`
 * → `motionModelOf`) bilinen düz çizgi ve sabit nokta ile sınanır; hız hatası
 * yalnız orada sayıyla yazılır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_MOTION_AUDIT=1 npx vitest run scripts/liveMotionModelProbe.test.js
 *   (isteğe bağlı: VOTEX_MOTION_TURNS=30 · VOTEX_MOTION_LIMIT=3 ·
 *    VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/hareket-modeli.md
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
  motionClassOf,
  motionModelOf,
  motionSpeedUnit,
} from "../ui/live/liveMotionModel.js";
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

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const det = (x, z, pass, { type = "metal", sign = 1 } = {}) => ({
  type,
  sign,
  x,
  z,
  widthM: 1,
  lengthM: 1,
  magnetic: type === "metal" ? 900 : -600,
  depth: 2,
  depthKnown: true,
  tracking: {
    id: "t1",
    age: pass,
    hits: pass,
    misses: 0,
    confidence: 1,
    confirmed: true,
  },
});

const syntheticTrack = (points) => {
  let state = createPositionEstimator();
  let estimates = [];
  for (const point of points) {
    const out = updatePositionEstimates(state, [point], {
      pass: point.tracking.age,
      unit: "m",
      cellSizeM: 0.25,
    });
    state = out.state;
    estimates = out.estimates;
  }
  return estimates[0]?.motion ?? null;
};

/**
 * Bir gerçek kaydın tur tur hareket modeli dağılımını ölçer.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, sensitivity?:number}} [options]
 */
export function measureMotion(file, roles, { turns = 30, sensitivity = 50 } = {}) {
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
  const trackModels = new Map();
  let modelSwitches = 0;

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
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
      ledger,
      tracker,
      positionEstimator: estimator,
      positionUnit: "m",
      origin: plan?.origin ?? null,
    });
    estimator = analysis.positionState || estimator;
    const estimates = analysis.positionEstimates || [];
    let moving = 0;
    let stationary = 0;
    let metal = 0;
    let nonmetal = 0;
    const speeds = { metal: [], nonmetal: [] };
    const probabilities = { metal: [], nonmetal: [] };
    for (const estimate of estimates) {
      const motion = estimate.motion;
      if (!motion || motion.ok !== true) continue;
      const cls = motion.class === "metal" ? "metal" : "nonmetal";
      if (cls === "metal") metal += 1;
      else nonmetal += 1;
      if (motion.model === "moving") moving += 1;
      else stationary += 1;
      if (Number.isFinite(Number(motion.speed))) speeds[cls].push(Number(motion.speed));
      if (Number.isFinite(Number(motion.movingProbability))) {
        probabilities[cls].push(Number(motion.movingProbability));
      }
      const id = estimate.trackId;
      if (id) {
        const previous = trackModels.get(id);
        if (previous && previous !== motion.model) modelSwitches += 1;
        trackModels.set(id, motion.model);
      }
    }
    turnRows.push({
      turn: index + 1,
      tracks: estimates.length,
      moving,
      stationary,
      metal,
      nonmetal,
      speedMetal: speeds.metal.length ? median(speeds.metal) : null,
      speedNonmetal: speeds.nonmetal.length ? median(speeds.nonmetal) : null,
      probabilityMetal: probabilities.metal.length ? median(probabilities.metal) : null,
      probabilityNonmetal: probabilities.nonmetal.length ? median(probabilities.nonmetal) : null,
    });
  }

  const measured = turnRows.filter((row) => !row.skipped);
  const allSpeeds = measured.flatMap((row) => (
    [row.speedMetal, row.speedNonmetal].filter((value) => value !== null)
  ));
  const allProbabilities = measured.flatMap((row) => (
    [row.probabilityMetal, row.probabilityNonmetal].filter((value) => value !== null)
  ));
  const totalTracks = measured.reduce((sum, row) => sum + (row.tracks || 0), 0);
  return {
    name,
    source,
    turns: measured.length,
    skipped: turnRows.length - measured.length,
    tracks: totalTracks,
    moving: measured.reduce((sum, row) => sum + row.moving, 0),
    stationary: measured.reduce((sum, row) => sum + row.stationary, 0),
    metal: measured.reduce((sum, row) => sum + row.metal, 0),
    nonmetal: measured.reduce((sum, row) => sum + row.nonmetal, 0),
    speed: allSpeeds.length ? median(allSpeeds) : null,
    probability: allProbabilities.length ? median(allProbabilities) : null,
    modelSwitches,
    turnRows,
  };
}

/**
 * Ölçümü koş, raporu yaz.
 * @param {{limit?:number, dir?:string, turns?:number}} [options]
 */
export function runMotionProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_MOTION_LIMIT ?? 3) || 3);
  const turnCount = Math.max(4, Number(turns ?? process.env.VOTEX_MOTION_TURNS ?? 30) || 30);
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

  console.log(`hareket modeli: ${files.length} kayıt · ${turnCount} tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => {
    const rec = measureMotion(file, roles, { turns: turnCount });
    if (rec.error) { console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`); return rec; }
    console.log(
      `${rec.name} · ${rec.turns} tur · ${rec.tracks} iz`
      + ` · hareketli ${rec.moving} · duran ${rec.stationary}`
      + ` · metal ${rec.metal} · boşluk ${rec.nonmetal}`
      + ` · hız medyan ${round(rec.speed)} m/tur`
      + ` · model değişimi ${rec.modelSwitches}`,
    );
    return rec;
  });

  const synthetic = {
    metalLine: syntheticTrack(Array.from({ length: 12 }, (_, i) => det(i * 0.8, 0, i + 1))),
    nonmetalLine: syntheticTrack(Array.from({ length: 12 }, (_, i) => (
      det(i * 0.8, 0, i + 1, { type: "void", sign: -1 })
    ))),
    stationary: syntheticTrack(Array.from({ length: 14 }, (_, i) => (
      det(2 + (i % 2 ? 0.12 : -0.12), -1 + (i % 2 ? -0.1 : 0.1), i + 1)
    ))),
  };

  const lines = [
    "# Canlı sinyal — sınıfa özgü IMM hareket modeli (8. madde)",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Tur sayısı: ${turnCount} · hassasiyet: %50`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Gerçek kayıtlar — model dağılımı",
    "",
    "| kayıt | yol | tur | iz | hareketli | duran | metal | boşluk | hız medyan (m/tur) | ort. hareket olasılığı | model değişimi |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | ${rec.source || "—"} | — | — | — | — | — | — | — | — | ${rec.error} |`);
      continue;
    }
    lines.push(
      `| ${rec.name} | ${rec.source} | ${rec.turns} | ${rec.tracks}`
      + ` | ${rec.moving} | ${rec.stationary} | ${rec.metal} | ${rec.nonmetal}`
      + ` | ${round(rec.speed)} | ${round(rec.probability)} | ${rec.modelSwitches} |`,
    );
  }

  const measuredRecords = records.filter((rec) => !rec.error);
  const totalTracks = measuredRecords.reduce((sum, rec) => sum + rec.tracks, 0);
  lines.push(
    "",
    "## Havuz",
    "",
    `- Ölçülen iz: **${totalTracks}** · hareketli **${measuredRecords.reduce((sum, rec) => sum + rec.moving, 0)}**`
    + ` · duran **${measuredRecords.reduce((sum, rec) => sum + rec.stationary, 0)}**`,
    `- Sınıf: metal **${measuredRecords.reduce((sum, rec) => sum + rec.metal, 0)}**`
    + ` · boşluk **${measuredRecords.reduce((sum, rec) => sum + rec.nonmetal, 0)}**`,
    `- Hız medyanı: ${round(measuredRecords.length ? median(measuredRecords.map((rec) => rec.speed).filter((v) => v !== null)) : null)} m/tur`
    + ` · hareket olasılığı medyanı ${round(measuredRecords.length ? median(measuredRecords.map((rec) => rec.probability).filter((v) => v !== null)) : null)}`
    + ` · model değişimi ${measuredRecords.reduce((sum, rec) => sum + rec.modelSwitches, 0)}`,
    "",
    "## Sentetik doğrulama (üretim yolu: `updatePositionEstimates` → `motionModelOf`)",
    "",
    "| koşum | beklenen | model | hız | hata | olasılık | sınıf |",
    "|---|---|---|---|---|---|---|",
  );
  const checks = [
    ["metal düz çizgi", "hareketli", synthetic.metalLine, 0.8],
    ["boşluk düz çizgi", "hareketli", synthetic.nonmetalLine, 0.8],
    ["sabit nokta (gürültülü)", "duran", synthetic.stationary, 0],
  ];
  for (const [label, expected, motion, truth] of checks) {
    const speed = motion?.ok ? motion.speed : null;
    const error = speed !== null ? Math.abs(speed - truth) : null;
    const probability = motion?.movingProbability ?? null;
    lines.push(
      `| ${label} | ${expected} | ${motion?.model ?? "yok"}`
      + ` | ${round(speed)} ${motion?.speedUnit ?? ""}`
      + ` | ${round(error)} | ${round(probability)} | ${motion?.class ?? "—"} |`,
    );
  }
  // Sentetik SINIF farkı kuraldan okunur (uzun çizgide iki olasılık 1'e doyar).
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Gerçek kayıtta HAREKET ETİKETİ (ground truth) yok → tablo model dağılımı/kararlılığı ölçer,"
    + " doğruluk hükmü VERMEZ; sınıfa özgü doğruluk yalnız sentetik bilinen yörüngede sınanır.",
    "- Zaman ekseni tur/karedir: hız birimi `m/tur` ya da `birim/tur`; saniye ölçülmediği için"
    + " `m/s` iddiası YOK.",
    "- Model geçiş/süreç kuralları SINIFTAN gelir (metal hareket etmeye daha yatkın, boşluk daha"
    + " durağan); bu fiziksel bir hüküm değil, ölçümle seçilecek varsayımdır.",
    "- Kayıt büyüyen canlı akış gibi beslenir; gerçek BLE zamanlaması/operatör etkileşimi yok."
    + " Tespitler nesne kanıtı değildir.",
    "",
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "hareket-modeli.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);

  return {
    files: files.length,
    records,
    synthetic,
    reportPath,
    totalTracks,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/hareket-modeli.md",
];
