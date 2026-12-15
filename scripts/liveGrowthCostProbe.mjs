/**
 * Bağlantı süresi büyüdükçe canlı yolun maliyetini ÖLÇER (kod değiştirmez).
 *
 * Gerçek bir kaydı büyüyen akış gibi besleyip her turda şunları sayar/ölçer:
 *   - bellekteki satır sayısı (assembler.length / collectLegacyRows)
 *   - tam kopya maliyeti: assembler.values() (üretimde her çağrı tam kopya)
 *   - dilim kopyası: rows.slice(0, end) (üretim turu bunu her turda yapar)
 *   - yeniden hesap: collectLegacyRows + stepGridPoints + planLiveGrid
 *     + buildDataGrid + analyzeLiveCells (üretim zinciriyle AYNI modüller)
 *
 * Süreler performance.now() ile ölçülür; sayılar bu dosyada üretilir, üretim
 * kodu değişmez. Node tek başına çalışmaz (üretim modülleri JSON içe aktarır):
 *
 *   VOTEX_GROWTH_COST_AUDIT=1 npx vitest run scripts/liveGrowthCostProbe.test.js
 *   (isteğe bağlı: VOTEX_GROWTH_TURNS=20 · VOTEX_GROWTH_FILE=<.bin yolu>)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows, legacyRowMagnitude, resolveLegacyFieldColumns } from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { STEP_GRID_FREEZE, findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { chunkSizes, OPERATOR_FRAME } from "./liveAnalysisChurnProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const RECORD_DIR = path.join(APPDATA, "Votex", "recordings");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const ms = (t0) => performance.now() - t0;

/** En büyük kayıt (varsayılan) ya da VOTEX_GROWTH_FILE. */
export function pickRecording(explicit = process.env.VOTEX_GROWTH_FILE) {
  if (explicit) return explicit;
  const files = fs.existsSync(RECORD_DIR)
    ? fs.readdirSync(RECORD_DIR).filter((f) => f.endsWith(".bin"))
    : [];
  if (!files.length) return null;
  files.sort((a, b) => fs.statSync(path.join(RECORD_DIR, b)).size - fs.statSync(path.join(RECORD_DIR, a)).size);
  return path.join(RECORD_DIR, files[0]);
}

/**
 * Her turda ölçümler. Dönüş: tur tablosu + toplamlar (ms, sayı).
 * @param {string} file
 * @param {{turns?:number, freeze?:string|null}} [options]
 */
export function measureGrowthCost(file, { turns = 20, freeze = STEP_GRID_FREEZE, warmup = 0, forceGc = false } = {}) {
  // Zorlanmış GC yalnızca `node --expose-gc` ile açılır; yoksa ölçüm yine koşar ve durum raporlanır.
  const gcAvailable = typeof globalThis.gc === "function";
  const runGc = forceGc && gcAvailable;
  const base64 = fs.readFileSync(file).toString("base64");

  // Tam akış: assembler tüm baytları aldıktan sonra satır sayısı.
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const totalRows = assembler.length();

  // Sütun çözümü: kayıtlı alan eşlemesi (üretimdeki gibi) ile tam kayıt üzerinde bir kez.
  const roles = savedRoles();
  const fullCollected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(fullCollected.columns, roles.fieldRoles) : null;
  const shown = mapped?.ok ? mapped.columns : fullCollected.columns;
  const cols = resolveLegacyFieldColumns(shown);
  if (!cols) return { error: "alan sütunları çözülemedi", turns: [], totals: null };

  const allRows = fullCollected.rows;
  const sizes = chunkSizes(allRows.length, turns);

  // Isınma: zamanlamaya girmeden önce tam collect'i `warmup` kez koşar (JIT/GC).
  for (let w = 0; w < warmup; w += 1) {
    collectLegacyRows(assembler.values());
    stepGridPoints({
      rows: allRows,
      stepIndex: findStepColumn(allRows),
      signalOf: (row) => legacyRowMagnitude(row, cols),
      frame: OPERATOR_FRAME,
      frozen: null,
      freeze,
    });
  }
  const frame = OPERATOR_FRAME;
  const ledger = createDetectionLedger();
  let frozenShape = null;
  let planState = null;

  const out = [];
  const stageRows = [];
  const totals = { copyMs: 0, copyRows: 0, sliceMs: 0, recomputeMs: 0, analyzeMs: 0, copyCount: 0 };

  for (const [index, end] of sizes.entries()) {
    // Zorlanmış GC: tur başlamadan yığını temizler; GC ile JIT ısınmasını ayırmak için.
    let heapAfterGcMb = null;
    if (runGc) {
      globalThis.gc();
      heapAfterGcMb = round(process.memoryUsage().heapUsed / 1048576, 2);
    }
    // Üretim: assembler.values() her turda tam kopya üretir (kopya ölçümü).
    const tCopy = performance.now();
    const fullCopy = assembler.values();
    const copyMs = ms(tCopy);

    // Üretim: rows.slice(0, end) dilim kopyası.
    const tSlice = performance.now();
    const slice = allRows.slice(0, end);
    const sliceMs = ms(tSlice);

    // Yeniden hesap: üretim zinciri (|B| sinyali, sıra ızgarası, canlı kafes, analiz).
    const tRe = performance.now();
    const tRows = performance.now();
    const grid = stepGridPoints({
      rows: slice,
      stepIndex: findStepColumn(slice),
      signalOf: (row) => legacyRowMagnitude(row, cols),
      frame,
      frozen: frozenShape,
      freeze,
    });
    const rowsMs = ms(tRows);
    if (grid.ok && !frozenShape) frozenShape = { colCount: grid.colCount, rowCount: grid.rowCount };
    if (!grid.ok) {
      out.push({ turn: index + 1, rows: end, skipped: grid.note || "ızgara kurulamadı" });
      continue;
    }
    const tBuild = performance.now();
    const window = liveFrameFromBounds(dataPointBounds(grid.points));
    const plan = planLiveGrid({ frame: window.frame || frame, points: grid.points, previous: planState });
    planState = plan ?? planState;
    const built = buildDataGrid({
      points: grid.points,
      frame: plan?.frame ?? window.frame ?? frame,
      gridRes: plan?.gridRes,
      origin: plan?.origin,
    });
    const buildMs = ms(tBuild);
    const recomputeMs = ms(tRe);

    // Analiz (ledger'sız) ve ledger'lı çağrı ayrı ölçülür; fark ledger maliyetidir.
    const anFrame = plan?.frame ?? window.frame ?? frame;
    const tAn0 = performance.now();
    analyzeLiveCells({ cells: built.cells, frame: anFrame, gridRes: built.gridRes, sensitivity: 50 });
    const analyzeNoLedgerMs = ms(tAn0);

    const tAn = performance.now();
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: anFrame,
      gridRes: built.gridRes,
      sensitivity: 50,
      ledger,
    });
    const analyzeMs = ms(tAn);
    const ledgerMs = Math.max(0, analyzeMs - analyzeNoLedgerMs);
    totals.rowsMs = (totals.rowsMs || 0) + rowsMs;
    totals.buildMs = (totals.buildMs || 0) + buildMs;
    totals.analyzeNoLedgerMs = (totals.analyzeNoLedgerMs || 0) + analyzeNoLedgerMs;
    totals.ledgerMs = (totals.ledgerMs || 0) + ledgerMs;
    stageRows.push({ turn: index + 1, rowsMs, buildMs, analyzeNoLedgerMs, ledgerMs });

    // Üretim `collectLegacyRows` yolunu da tam akışta ölçmek için ayrı süre
    // (deviceMeterPoints, satır sayısı değişince tam yeniden toplama yapar).
    const heapBefore = process.memoryUsage().heapUsed;
    const tCollect = performance.now();
    collectLegacyRows(assembler.values());
    const collectMs = ms(tCollect);
    const heapAfter = process.memoryUsage().heapUsed;

    totals.copyMs += copyMs;
    totals.copyRows += fullCopy.length;
    totals.copyCount += 1;
    totals.sliceMs += sliceMs;
    totals.recomputeMs += recomputeMs;
    totals.analyzeMs += analyzeMs;

    out.push({
      turn: index + 1,
      rows: end,
      assemblerRows: fullCopy.length,
      copyMs: round(copyMs, 3),
      sliceMs: round(sliceMs, 3),
      collectMs: round(collectMs, 3),
      recomputeMs: round(recomputeMs, 1),
      analyzeMs: round(analyzeMs, 1),
      heapAfterGcMb,
      heapBeforeMb: round(heapBefore / 1048576, 2),
      heapAfterMb: round(heapAfter / 1048576, 2),
      points: grid.points.length,
      analysisCount: analysis?.count ?? analysis?.detections?.length ?? null,
    });
  }

  return {
    file: path.basename(file),
    totalRows,
    gc: { requested: forceGc, available: gcAvailable, applied: runGc },
    turns: out,
    totals: {
      turns: sizes.length,
      copyMsTotal: round(totals.copyMs, 1),
      copyRowsTotal: totals.copyRows,
      sliceMsTotal: round(totals.sliceMs, 1),
      recomputeMsTotal: round(totals.recomputeMs, 1),
      analyzeMsTotal: round(totals.analyzeMs, 1),
      stageRowsMsTotal: round(totals.rowsMs || 0, 1),
      stageBuildMsTotal: round(totals.buildMs || 0, 1),
      stageAnalyzeNoLedgerMsTotal: round(totals.analyzeNoLedgerMs || 0, 1),
      stageLedgerMsTotal: round(totals.ledgerMs || 0, 1),
    },
    stages: stageRows.map((s) => ({
      turn: s.turn,
      rowsMs: round(s.rowsMs, 2),
      buildMs: round(s.buildMs, 2),
      analyzeNoLedgerMs: round(s.analyzeNoLedgerMs, 2),
      ledgerMs: round(s.ledgerMs, 2),
    })),
  };
}

/** Tabloyu Markdown'a yazar (rapor reports/canli-sinyal/bellek-maliyeti.md). */
export function renderGrowthReport(result) {
  const lines = [
    `# Canlı yol: bağlantı süresiyle maliyet (ölçüm)`,
    ``,
    `Kayıt: \`${result.file}\` · toplam satır: **${result.totalRows}**`,
    ``,
    `| tur | satır | copy ms (values) | slice ms | collect ms | yeniden hesap ms | analiz ms | nokta |`,
    `|---:|---:|---:|---:|---:|---:|---:|---:|`,
  ];
  lines.push(``, `Bellek (heapUsed, MB; collect öncesi/sonrası):`, ``);
  const gcApplied = Boolean(result.gc?.applied);
  lines.push(gcApplied ? `| tur | GC sonrası | öncesi | sonrası | collect ms |` : `| tur | öncesi | sonrası | collect ms |`);
  lines.push(gcApplied ? `|---:|---:|---:|---:|---:|` : `|---:|---:|---:|---:|`);
  for (const t of result.turns) {
    if (t.heapBeforeMb === undefined) continue;
    lines.push(gcApplied
      ? `| ${t.turn} | ${t.heapAfterGcMb} | ${t.heapBeforeMb} | ${t.heapAfterMb} | ${t.collectMs} |`
      : `| ${t.turn} | ${t.heapBeforeMb} | ${t.heapAfterMb} | ${t.collectMs} |`);
  }
  for (const t of result.turns) {
    if (t.skipped) {
      lines.push(`| ${t.turn} | ${t.rows} | — | — | — | — | — | atlandı: ${t.skipped} |`);
      continue;
    }
    lines.push(`| ${t.turn} | ${t.rows} | ${t.copyMs} | ${t.sliceMs} | ${t.collectMs} | ${t.recomputeMs} | ${t.analyzeMs} | ${t.points} |`);
  }
  lines.push(``, `Yeniden hesap aşamaları (ms):`, ``);
  lines.push(`| tur | satır döngüsü (stepGridPoints) | ızgara kur (planLiveGrid+buildDataGrid) | analiz (ledger'sız) | ledger farkı |`);
  lines.push(`|---:|---:|---:|---:|---:|`);
  for (const s of result.stages || []) {
    lines.push(`| ${s.turn} | ${s.rowsMs} | ${s.buildMs} | ${s.analyzeNoLedgerMs} | ${s.ledgerMs} |`);
  }
  lines.push(``, `Toplamlar: ${JSON.stringify(result.totals)}`, ``);
  return lines.join("\n");
}

export function writeGrowthReport(result) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, "bellek-maliyeti.md");
  fs.writeFileSync(file, renderGrowthReport(result));
  return file;
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/bellek-maliyeti.md",
];
