#!/usr/bin/env node
/**
 * liveBriefSample.mjs — GERÇEK kayıttan VİRGÜLLÜ DTA özeti + beklenen sayılar.
 *
 * Amaç: DTA'ya giden özet metnini gerçek bir kayıttan üretip, modelin okuması
 * gereken sayıları (taban/sapma/z/kademe) makine tarafında bilinen değerler
 * olarak dışa vermek. Yanıt bu değerlerle karşılaştırılır (`dtaNumericReadingProbe.py`).
 *
 * Zincir ÜRETİMDEN: kayıt → `pointsOf` (konum kapısı; reddederse `stepGridPoints`)
 * → `liveFrameFromBounds` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells`
 * → `lowFieldSummary`/`noiseFloor` → `buildLiveDtaBrief` → metin.
 *
 * ÇALIŞTIRMA: VOTEX_BRIEF_SAMPLE=1 npx vitest run scripts/liveBriefSample.test.js
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { lowFieldSummary } from "../ui/hybrid/lowField.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { buildLiveDtaBrief, formatLiveDtaBriefText } from "../ui/live/liveDtaBrief.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { noiseFloor } from "../ui/live/noiseFloor.js";
import { pointsOf, savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const OUT_TEXT = path.join("reports", "canli-sinyal", "ornek-ozet.txt");
const OUT_VALUES = path.join("reports", "canli-sinyal", "ornek-ozet.json");
const SENSITIVITY = 50;

/** Ölçülebilir nokta: x/y ve |B| sayı olmalı (eksik alanlı satır ızgarayı bozar). */
const usablePoints = (points) => points.filter(
  (point) => Number.isFinite(point?.x) && Number.isFinite(point?.y) && Number.isFinite(point?.magnetic),
);

/** Bir kaydı üretim zincirinden geçirip özet + beklenen değerleri döner. */
export function briefSampleFor(file, roles = savedRoles()) {
  const { path: source, points: rawPoints } = pointsOf(file, roles);
  const points = usablePoints(rawPoints);
  if (points.length < 20) return null;
  const fit = liveFrameFromBounds(dataPointBounds(points));
  if (!fit?.frame) return null;
  const plan = planLiveGrid({ frame: fit.frame, points });
  const grid = buildDataGrid({
    points,
    frame: fit.frame,
    gridRes: plan.gridRes,
    origin: plan.origin,
  });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: fit.frame,
    gridRes: grid.gridRes,
    origin: plan.origin,
    sensitivity: SENSITIVITY,
  });
  // İlk okunabilir tespit: |B|, z ve kademe birlikte dolu olmalı.
  const rowIndex = (analysis.rows || []).findIndex(
    (row) => row.magnetic !== null && row.zScore !== null && row.tier,
  );
  if (rowIndex < 0) return null;
  const brief = buildLiveDtaBrief({
    frame: fit.frame,
    source: source === "points" ? "measured" : "recording",
    cells: grid.cells,
    sensitivity: SENSITIVITY,
    ntRange: analysis.ntRange ?? null,
    lowField: lowFieldSummary(grid.cells),
    noiseFloor: noiseFloor(points),
    analysis,
  });
  const det = brief.detections[rowIndex];
  return {
    record: path.basename(file),
    positionSource: source === "points" ? "measured" : "step-grid",
    text: formatLiveDtaBriefText(brief),
    values: {
      median: brief.field.median,
      anomaly: det.anomaly,
      zScore: det.zScore,
      tier: det.tier,
      tierWord: det.tierWord,
      noiseFloor: brief.field.noiseFloor,
    },
  };
}

/** En yeni kayıttan başlayıp ölçülebilir ilkini dosyalara yazar. */
export function runBriefSample({
  dir = process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"),
} = {}) {
  const roles = savedRoles();
  const files = fs.readdirSync(dir).filter((name) => name.endsWith(".bin")).sort().reverse();
  for (const name of files) {
    const sample = briefSampleFor(path.join(dir, name), roles);
    if (!sample) continue;
    fs.mkdirSync(path.dirname(OUT_TEXT), { recursive: true });
    fs.writeFileSync(OUT_TEXT, sample.text, "utf8");
    fs.writeFileSync(OUT_VALUES, JSON.stringify(sample, null, 2), "utf8");
    return { ...sample, textPath: OUT_TEXT, valuesPath: OUT_VALUES };
  }
  return null;
}
