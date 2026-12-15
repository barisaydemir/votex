#!/usr/bin/env node
/**
 * liveDwellProbe.mjs — TESPİT ÖMRÜ: "bulunan çoğu kalıcı olmuyor" sorusunu ölç.
 *
 * Soru (operatör): "birden fazla hızla yeni bir şey buluyoruz ve çoğu kalıcı
 * olmuyor — bunu stabil hale getirebiliriz." Defter (`liveDetectionLedger`)
 * kaybolan tespiti `LEDGER_RETRACT_PASSES` tur tutar; o pencere küçükse aynı
 * cisim ızgara kaydığında eski satır hızla düşer, yenisi eklenir → liste
 * "hızlı buluyor, çabuk kaybediyor" görünür.
 *
 * Bu sonda ÜRETİM zincirini büyüyen canlı akış gibi koşar (ikinci kural yok):
 *   kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid`
 *          → `shouldAutoAnalyze` → `analyzeLiveCells` (defter YOK)
 *          → `updateDetectionLedger({ retractPasses })`
 * Yani tek değişen şey geri çekme penceresidir; eşleştirme/eşik DEĞİŞMEZ.
 *
 * ÖLÇÜLEN: kimlik sayısı, tek turda görünen (one-shot) pay, ≥2/≥3/≥5 tur
 * yaşayan pay, ömür medyanı/p90 (analiz sayısı), churn (eklenen+çekilen),
 * son liste boyu, bayat max.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_DWELL_AUDIT=1 npx vitest run scripts/liveDwellProbe.test.js
 *   (VOTEX_DWELL_SECONDS=60 · VOTEX_DWELL_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/tespit-kalicilik.md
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
import { DEVICE_TICK_MS, cadenceTicks } from "./liveAutoAnalyzeCadenceProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Üretim penceresi + adaylar (üretim sabiti `LEDGER_RETRACT_PASSES` = 3). */
export const DWELL_CANDIDATES = Object.freeze([3, 6, 9, 12]);

/** Analiz aralığı: üretim varsayılanı (2,5 s). */
export const DWELL_INTERVAL_MS = 2500;

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** Sıralı dizide doğrusal ara değerli yüzdelik. */
function quantile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const low = Math.floor(pos);
  const high = Math.ceil(pos);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (pos - low);
}

/**
 * Ömür tablosundan özet (saf; örnek yoksa sayı UYDURMAZ).
 *
 * @param {Array<{appearances:number, first:number, last:number}>} lives
 * @param {{analyses?:number, added?:number, retracted?:number, finalSize?:number, staleMax?:number}} [meta]
 */
export function summariseDwell(lives, meta = {}) {
  const list = Array.isArray(lives) ? lives.filter(Boolean) : [];
  const ids = list.length;
  const spans = list.map((life) => Math.max(1, (Number(life.last) || 0) - (Number(life.first) || 0) + 1)).sort((a, b) => a - b);
  const atLeast = (n) => (ids ? round((list.filter((life) => (Number(life.appearances) || 0) >= n).length / ids) * 100, 1) : null);
  const added = Number(meta.added) || 0;
  const retracted = Number(meta.retracted) || 0;
  return {
    ids,
    analyses: Number(meta.analyses) || 0,
    churn: added + retracted,
    added,
    retracted,
    finalSize: Number(meta.finalSize) || 0,
    staleMax: Number(meta.staleMax) || 0,
    oneShotShare: ids ? round((list.filter((life) => (Number(life.appearances) || 0) === 1).length / ids) * 100, 1) : null,
    repeatShare: atLeast(2),
    atLeast3: atLeast(3),
    atLeast5: atLeast(5),
    lifeMedian: round(quantile(spans, 0.5), 2),
    lifeP90: round(quantile(spans, 0.9), 2),
  };
}

/**
 * Bir kaydı tek pencereyle ölç (yalnız analiz koşan turlar sayılır).
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object}|null} roles
 * @param {{seconds?:number, tickMs?:number, sensitivity?:number, retractPasses?:number, intervalMs?:number}} [options]
 */
export function measureDwell(file, roles, {
  seconds = 60,
  tickMs = DEVICE_TICK_MS,
  sensitivity = 50,
  retractPasses = 3,
  intervalMs = DWELL_INTERVAL_MS,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, retractPasses, error: "alan sütunları çözülemedi", lives: [] };
  const sizes = cadenceTicks(rows.length, tickMs, seconds);
  if (!sizes.length) return { name, retractPasses, error: "ölçüm yok", lives: [] };

  const ledger = createDetectionLedger();
  const lives = new Map();
  let planState = null;
  let lastMs = null;
  let analyzedCells = null;
  let analyses = 0;
  let added = 0;
  let retracted = 0;
  let finalSize = 0;
  let staleMax = 0;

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
    if (!decision.run) return;

    // 1) Bu turun ÖLÇÜLEN tespitleri (defter yok — anlık görüntü).
    const raw = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
    });
    // 2) Defter: TEK değişen `retractPasses`.
    const merged = updateLedger(ledger, raw.detections, {
      frame: built.frame,
      gridRes: built.gridRes,
      cells: built.cells,
      retractPasses,
    });
    analyses += 1;
    added += merged.added;
    retracted += merged.retracted;
    finalSize = merged.detections.length;
    staleMax = Math.max(staleMax, merged.detections.filter((d) => d?.ledger?.stale).length);
    for (const detection of merged.detections) {
      const id = detection?.ledger?.id;
      if (!id) continue;
      const life = lives.get(id) || { id, appearances: 0, first: analyses, last: analyses };
      life.appearances += 1;
      life.last = analyses;
      lives.set(id, life);
    }
    analyzedCells = built.cells.length;
    lastMs = nowMs;
  });

  return {
    name,
    retractPasses,
    analyses,
    lives: [...lives.values()],
    summary: summariseDwell([...lives.values()], {
      analyses,
      added,
      retracted,
      finalSize,
      staleMax,
    }),
  };
}

// `updateDetectionLedger` ismi doğrudan içe aktarılır; sarmalayıcı, üretim
// fonksiyonunun imzasını tek yerde tutar (sondada ikinci kural yok).
import { updateDetectionLedger as updateLedger } from "../ui/live/liveDetectionLedger.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

/** Konsol satırı (saf; test aynı biçimi okur). */
export function dwellRowText(run) {
  const s = run.summary;
  if (!s || !s.ids) return `${run.name} · ${run.retractPasses} tur · ÖLÇÜLEMEDİ`;
  return (
    `${run.name} · pencere ${run.retractPasses} tur`
    + ` · ${s.analyses} analiz · ${s.ids} kimlik`
    + ` · tek tur ${s.oneShotShare}% · ≥2 tur ${s.repeatShare}% · ≥3 tur ${s.atLeast3}% · ≥5 tur ${s.atLeast5}%`
    + ` · ömür medyan ${s.lifeMedian} / p90 ${s.lifeP90}`
    + ` · churn ${s.churn} (ekle ${s.added} / çek ${s.retracted}) · son liste ${s.finalSize} · bayat max ${s.staleMax}`
  );
}

/**
 * Kayıtları bul, pencereleri süpür, raporu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number, candidates?:number[]}} [options]
 */
export function runDwellProbe({
  limit: limitArg = null,
  dir: dirArg = null,
  seconds = null,
  candidates = DWELL_CANDIDATES,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_DWELL_LIMIT ?? 3) || 3);
  const span = Math.max(10, Number(seconds ?? process.env.VOTEX_DWELL_SECONDS ?? 60) || 60);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const windows = (Array.isArray(candidates) && candidates.length ? candidates : DWELL_CANDIDATES)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);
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

  console.log(`tespit ömrü: ${files.length} kayıt · ${span} s · ${DEVICE_TICK_MS} ms tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);

  const records = files.map((file) => {
    const runs = windows.map((retractPasses) => measureDwell(file, roles, { seconds: span, retractPasses }));
    for (const run of runs) {
      if (run.error) {
        console.log(`${run.name} · ${run.retractPasses} tur · ÖLÇÜLEMEDİ: ${run.error}`);
        continue;
      }
      console.log(dwellRowText(run));
    }
    return { name: path.basename(file), runs };
  });

  // HAVUZ: aynı pencerenin tüm kayıtlardaki kimlikleri tek özette.
  const pooled = windows.map((retractPasses) => {
    const runs = records.flatMap((rec) => rec.runs.filter((run) => run.retractPasses === retractPasses));
    const measured = runs.filter((run) => !run.error);
    const lives = measured.flatMap((run) => run.lives);
    const meta = measured.reduce((acc, run) => ({
      analyses: acc.analyses + (run.summary?.analyses || 0),
      added: acc.added + (run.summary?.added || 0),
      retracted: acc.retracted + (run.summary?.retracted || 0),
      finalSize: acc.finalSize + (run.summary?.finalSize || 0),
      staleMax: Math.max(acc.staleMax, run.summary?.staleMax || 0),
    }), { analyses: 0, added: 0, retracted: 0, finalSize: 0, staleMax: 0 });
    return { retractPasses, summary: summariseDwell(lives, meta) };
  });

  const lines = [
    "# Tespit ömrü — geri çekme penceresi süpürmesi",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Zincir: kayıt → \`stepGridPoints\` (|B|) → \`planLiveGrid\` → \`buildDataGrid\` → \`shouldAutoAnalyze\` → \`analyzeLiveCells\` → \`updateDetectionLedger({ retractPasses })\``,
    `- Analiz aralığı: ${DWELL_INTERVAL_MS} ms (üretim varsayılanı) · zaman modeli ${DEVICE_TICK_MS} ms tur · pencere ${span} s (SİMÜLASYON)`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Havuz (tüm kayıtlar)",
    "",
    "| pencere (tur) | analiz | kimlik | tek tur | ≥2 tur | ≥3 tur | ≥5 tur | ömür medyan | ömür p90 | churn | ekle/çek | son liste | bayat max |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const row of pooled) {
    const s = row.summary;
    lines.push(
      `| ${row.retractPasses} | ${s.analyses} | ${s.ids} | ${s.oneShotShare}% | ${s.repeatShare}% | ${s.atLeast3}% | ${s.atLeast5}%`
      + ` | ${s.lifeMedian} | ${s.lifeP90} | ${s.churn} | ${s.added}/${s.retracted} | ${s.finalSize} | ${s.staleMax} |`,
    );
  }
  lines.push(
    "",
    "## Kayıt bazında",
    "",
    "| kayıt | pencere | kimlik | tek tur | ≥2 tur | ömür medyan | ömür p90 | churn | son liste |",
    "|---|---|---|---|---|---|---|---|---|",
  );
  for (const rec of records) {
    for (const run of rec.runs) {
      if (run.error) {
        lines.push(`| ${rec.name} | ${run.retractPasses} | — | — | — | — | — | — | ${run.error} |`);
        continue;
      }
      const s = run.summary;
      lines.push(
        `| ${rec.name} | ${run.retractPasses} | ${s.ids} | ${s.oneShotShare}% | ${s.repeatShare}%`
        + ` | ${s.lifeMedian} | ${s.lifeP90} | ${s.churn} | ${s.finalSize} |`,
      );
    }
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması ve operatör etkileşimi yoktur.",
    "- Ömür, DEFTER KİMLİĞİ ömrüdür: kaymış \"aynı cisim\" yeni kimlik alırsa kısa ömürlü görünür (kimlik kaybı ölçümü `liveLedgerIdentityProbe`).",
    "- Tespitler nesne kanıtı değildir; \"daha uzun ömür\" doğruluk iddiası değildir.",
    "- Tek değişen `retractPasses`tir; eşleştirme kuralı (ayak izi örtüşmesi) sabittir.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "tespit-kalicilik.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);
  return { files: files.length, seconds: span, windows, records, pooled, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/tespit-kalicilik.md",
];
