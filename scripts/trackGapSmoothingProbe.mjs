#!/usr/bin/env node
/**
 * trackGapSmoothingProbe.mjs — iz boşluğu köprüsü + belirsizlik elipsi ölçümü.
 *
 * İki bölüm:
 *  1. SENTETİK (bilinen yörünge): sabit hızlı düz çizgide 3-4. turlar
 *     ölçülmemiş → köprü hata 0; sınırı aşan boşlukta köprü YOK; elips
 *     yarıçapları ölçülen uncertainty × harita ölçeği (kare/kare olmayan çerçeve).
 *  2. GERÇEK kayıtlar: büyüyen canlı akış gibi beslenir; iz başına boşluk
 *     dağılımı, köprü/kesinti sayısı ve en güvenli kestirimin belirsizliği
 *     ölçülür. Gerçek sahada "doğru köprü" etiketi (ground truth) YOKTUR.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_TRAIL_AUDIT=1 npx vitest run scripts/trackGapSmoothingProbe.test.js
 *   (isteğe bağlı: VOTEX_TRAIL_TURNS=30 · VOTEX_TRAIL_LIMIT=3 ·
 *    VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/bindirme-izi.md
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
  createPositionEstimator,
} from "../ui/live/livePositionEstimate.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import {
  appendTrailEstimates,
  bridgeTrail,
  createTrailSmoother,
  trailText,
} from "../ui/live/trackGapSmoothing.js";
import {
  bestPositionEstimate,
  planUncertaintyEllipse,
} from "../ui/live/planOverlay.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { chunkSizes } from "./liveAnalysisChurnProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (value, digits = 2) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);

const median = (values) => {
  const sorted = (Array.isArray(values) ? values : [])
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Sabit hızlı düz çizgi: x = 0,5 × tur; 3. ve 4. turlar ölçülmemiş. */
export function syntheticStraight() {
  let smoother = createTrailSmoother();
  // Tur sayacı her çağrıda artar: 3. ve 4. tur BOŞ beslenir (ölçüm yok).
  for (let pass = 1; pass <= 8; pass += 1) {
    const skipped = pass === 3 || pass === 4;
    smoother = appendTrailEstimates(smoother, skipped ? [] : [{
      ok: true,
      trackId: "s1",
      x: (pass - 1) * 0.5,
      y: 0,
      confidence: 0.9,
      observations: pass,
    }]).state;
  }
  const points = smoother.tracks.s1?.points || [];
  const bridged = bridgeTrail(points);
  let maxError = 0;
  for (const point of bridged.points) {
    maxError = Math.max(maxError, Math.abs(point.x - (point.pass - 1) * 0.5));
  }
  return {
    measured: points.length,
    nodes: bridged.points.length,
    bridges: bridged.bridges,
    maxError: round(maxError, 6),
    text: trailText(bridged),
  };
}

/** Sınırı aşan boşluk: 1 → 6 tur (5 tur boşluk, sınır 2) — köprü YOK. */
export function syntheticWideGap() {
  const trail = bridgeTrail([
    { pass: 1, x: 0, y: 0 },
    { pass: 6, x: 3, y: 0 },
  ]);
  return {
    bridges: trail.bridges,
    breaks: trail.breaks,
    segments: trail.points.filter((point) => point.breakBefore).length + 1,
  };
}

/** Elips: ölçülen uncertainty × harita ölçeği; kare olmayan çerçevede rx ≠ ry. */
export function syntheticEllipses() {
  const bounds = { xMin: 0, xMax: 10, yMin: 0, yMax: 10 };
  const stretched = { xMin: 0, xMax: 20, yMin: 0, yMax: 10 };
  const layout = { size: 320, ox: 0, oy: 0 };
  const estimate = {
    ok: true,
    trackId: "s1",
    x: 5,
    y: 5,
    uncertainty: 1,
    confidence: 0.8,
  };
  const square = planUncertaintyEllipse({ estimate, bounds, layout });
  const wide = planUncertaintyEllipse({
    estimate: { ...estimate, x: 10 },
    bounds: stretched,
    layout,
  });
  const missing = planUncertaintyEllipse({ estimate: null, bounds, layout });
  return { square, wide, missing };
}

/**
 * Bir gerçek kaydın iz boşluklarını ölç (kayıt büyüyen canlı akış gibi beslenir).
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, sensitivity?:number}} [options]
 */
export function measureTrail(file, roles, { turns = 30, sensitivity = 50 } = {}) {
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
    if (!cols) return { name, source, error: "alan sütunları çözülemedi", tracks: [] };
  }
  const total = source === "points" ? positional.points.length : rows.length;
  const sizes = chunkSizes(total, turns);
  if (!sizes.length) return { name, source, error: "ölçüm yok", tracks: [] };

  const ledger = createDetectionLedger();
  const tracker = createDetectionTracker();
  let estimator = createPositionEstimator();
  let planState = null;
  let smoother = createTrailSmoother();
  const uncertainties = [];

  for (const end of sizes) {
    let points;
    if (source === "points") points = positional.points.slice(0, end);
    else {
      const slice = rows.slice(0, end);
      const grid = stepGridPoints({
        rows: slice,
        stepIndex: findStepColumn(slice),
        signalOf: (row) => legacyRowMagnitude(row, cols),
      });
      if (!grid.ok) continue;
      points = grid.points;
    }
    if (!points.length) continue;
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
    const out = appendTrailEstimates(smoother, estimates);
    smoother = out.state;
    const best = bestPositionEstimate(estimates);
    if (Number.isFinite(Number(best?.uncertainty))) uncertainties.push(Number(best.uncertainty));
  }

  const tracks = Object.values(smoother.tracks || {}).map((entry) => {
    const bridged = bridgeTrail(entry.points || []);
    return {
      id: entry.id || "iz",
      measured: entry.points.length,
      nodes: bridged.points.length,
      bridges: bridged.bridges,
      breaks: bridged.breaks,
      maxGap: bridged.maxGap,
      text: trailText(bridged),
    };
  });
  return {
    name,
    source,
    turns: sizes.length,
    tracks,
    uncertainty: uncertainties.length ? round(median(uncertainties), 3) : null,
  };
}

/** Ölçümü koş, raporu yaz. */
export function runTrailProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_TRAIL_LIMIT ?? 3) || 3);
  const turnCount = Math.max(4, Number(turns ?? process.env.VOTEX_TRAIL_TURNS ?? 30) || 30);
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
  console.log(`iz boşluğu: ${files.length} kayıt · ${turnCount} tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => {
    const record = measureTrail(file, roles, { turns: turnCount });
    if (record.error) {
      console.log(`${record.name} · ÖLÇÜLEMEDİ: ${record.error}`);
      return record;
    }
    const measured = record.tracks.reduce((sum, track) => sum + track.measured, 0);
    const bridges = record.tracks.reduce((sum, track) => sum + track.bridges, 0);
    const breaks = record.tracks.reduce((sum, track) => sum + track.breaks, 0);
    console.log(
      `${record.name} · ${record.turns} tur · ${record.tracks.length} iz`
      + ` · ${measured} ölçüm · ${bridges} köprü · ${breaks} kesinti`
      + ` · belirsizlik ${record.uncertainty} m`,
    );
    return record;
  });

  const straight = syntheticStraight();
  const wide = syntheticWideGap();
  const ellipses = syntheticEllipses();

  const lines = [
    "# Canlı sinyal — iz boşluğu köprüsü + belirsizlik elipsi (Fikir 13 + 14)",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Tur sayısı: ${turnCount} · hassasiyet: %50`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Sentetik doğrulama (bilinen yörünge)",
    "",
    "| koşum | ölçüm | düğüm | köprü | en büyük hata |",
    "|---|---|---|---|---|",
    `| düz çizgi (3–4. turlar ölçülmemiş) | ${straight.measured} | ${straight.nodes} | ${straight.bridges} | ${straight.maxError} |`,
    "",
    `- Düz çizgi satırı: \`${straight.text}\``,
    `- Sınırı aşan boşluk (5 tur > 2): köprü **${wide.bridges}** · kesinti **${wide.breaks}** · segment **${wide.segments}**`,
    "",
    "### Elips (ölçülen uncertainty × harita ölçeği)",
    "",
    "| çerçeve | merkez (px) | rx (px) | ry (px) | belirsizlik (m) |",
    "|---|---|---|---|---|",
    `| 10×10 m kare | ${ellipses.square.cx}×${ellipses.square.cy} | ${ellipses.square.rx} | ${ellipses.square.ry} | ${ellipses.square.uncertaintyM} |`,
    `| 20×10 m kare olmayan | ${ellipses.wide.cx}×${ellipses.wide.cy} | ${ellipses.wide.rx} | ${ellipses.wide.ry} | ${ellipses.wide.uncertaintyM} |`,
    `- Kestirim yoksa: \`ok:${ellipses.missing.ok}\` · sebep: **${ellipses.missing.reason}**`,
    "",
    "## Gerçek kayıtlar — iz boşluğu dağılımı",
    "",
    "| kayıt | yol | tur | iz | ölçüm | köprü | kesinti | en uzun boşluk | belirsizlik medyan (m) |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const record of records) {
    if (record.error) {
      lines.push(`| ${record.name} | ${record.source || "—"} | — | — | — | — | — | — | ${record.error} |`);
      continue;
    }
    const measured = record.tracks.reduce((sum, track) => sum + track.measured, 0);
    const bridges = record.tracks.reduce((sum, track) => sum + track.bridges, 0);
    const breaks = record.tracks.reduce((sum, track) => sum + track.breaks, 0);
    const maxGap = record.tracks.reduce((max, track) => Math.max(max, track.maxGap), 0);
    lines.push(
      `| ${record.name} | ${record.source} | ${record.turns} | ${record.tracks.length}`
      + ` | ${measured} | ${bridges} | ${breaks} | ${maxGap} | ${record.uncertainty} |`,
    );
  }

  const measuredRecords = records.filter((record) => !record.error);
  const totalTracks = measuredRecords.reduce((sum, record) => sum + record.tracks.length, 0);
  const totalMeasured = measuredRecords.reduce(
    (sum, record) => sum + record.tracks.reduce((s, track) => s + track.measured, 0),
    0,
  );
  const totalBridges = measuredRecords.reduce(
    (sum, record) => sum + record.tracks.reduce((s, track) => s + track.bridges, 0),
    0,
  );
  const totalBreaks = measuredRecords.reduce(
    (sum, record) => sum + record.tracks.reduce((s, track) => s + track.breaks, 0),
    0,
  );
  lines.push(
    "",
    "## Havuz",
    "",
    `- Ölçülen iz: **${totalTracks}** · ölçüm noktası **${totalMeasured}**`
    + ` · köprü **${totalBridges}** · kesinti **${totalBreaks}**`,
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Gerçek kayıtta \"doğru köprü\" etiketi (ground truth) YOK → tablo boşluk",
    "  dağılımını ve kesinti oranını ölçer, köprünün doğru cismi bağladığı hükmünü",
    "  VERMEZ; köprü doğruluğu yalnız sentetik bilinen yörüngede (hata 0) sınanır.",
    "- Elips bir MODELDİR: yarıçaplar `livePositionEstimate`in ÖLÇÜLEN",
    "  `uncertainty` (m) değeri × haritanın kendi ölçeğidir; \"cisim elipsin",
    "  içinde\" hükmü verilmez ve yön (dönme) iddiası yoktur (eksen-hizalı, 0°).",
    "- Piksel dönüşümü sentetik çerçevede sınandı; gerçek kayıtta harita ölçeği",
    "  (px/m) ve elips pikseli ÖLÇÜLMEDİ — tabloda metre cinsinden belirsizlik var.",
    "- Kayıt büyüyen canlı akış gibi beslenir (tur dilimleri simülasyon); gerçek",
    "  BLE zamanlaması/operatör etkileşimi yok, tespitler nesne kanıtı değildir.",
    "",
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "bindirme-izi.md");
  // Bölüm blokları: sayılar JSON'dan, markdown ondan üretilir.
  const report = writeSectionsReport({
    reportPath,
    jsonPath: path.join(OUT_DIR, "bindirme-izi.json"),
    lines,
  });
  console.log(`\nrapor: ${reportPath} (${report.changed ? "tazelendi" : "değişmedi"})`);

  return {
    files: files.length,
    records,
    synthetic: { straight, wide, ellipses },
    reportPath,
    totalTracks,
    totalBridges,
    totalBreaks,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/bindirme-izi.md",
];
