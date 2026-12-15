#!/usr/bin/env node
/**
 * focusWindowProbe.mjs — P2 KABUL ÖLÇÜMÜ: odak penceresi "ayrıntı" mı, "yakınlaştırma" mı?
 *
 * Öneri (`reports/tarama/hedef-odakli-tarama-onerisi.md` → P2) kabul ölçütünü
 * yazmıştı: odak penceresindeki tespitler KARIŞTIRILMIŞ DEĞER kontrolünü
 * çoğunlukla yenmeli; yenmiyorsa özellik "detay" diye sunulmaz.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir tespit/ızgara kuralı yok):
 *   kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid`
 *          → `analyzeLiveCells` (tüm sahne) → `radarFocusTarget`
 *          → `focusWindowFor` → `focusCells`
 *          → `analyzeLiveCells` (pencere)  ↔  aynı hücreler, KARIŞTIRILMIŞ değer
 *
 * Pencere aynı ızgarada kurulur (`frame`/`gridRes` değişmez): ince ızgara ikinci
 * bir kural olurdu ve ölçülmeden yazılmaz.
 *
 * SÜPÜRME (`runFocusSweep`): pencere payı (`marginCells`) ve asgari pencere
 * (`minCells`) adayları aynı kayıtlarda sınanır. Karar ölçütü: bir aday üretim
 * ayarından DAHA ÇOK koşumda kontrolü yenmeli; kazanç yoksa üretim sabitleri
 * DEĞİŞMEZ (kanıtsız eşik yazma yasağı).
 *
 * ÇALIŞTIRMA (düz `node` olmaz):
 *   VOTEX_FOCUS_AUDIT=1 npx vitest run scripts/focusWindowProbe.test.js
 *   (VOTEX_FOCUS_LIMIT=6 · VOTEX_RECORD_DIR=… · VOTEX_FOCUS_SWEEP=1 süpürme)
 * Çıktı: reports/tarama/odak-penceresi.md · reports/tarama/odak-penceresi-supurme.md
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
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { radarFocusTarget } from "../ui/live/liveRadarFocus.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import {
  FOCUS_MARGIN_CELLS,
  FOCUS_MIN_CELLS,
  focusCells,
  focusWindowFor,
} from "../ui/live/targetFocus.js";
import { savedRoles, shuffled } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "tarama");

/** Ölçüm hassasiyeti (üretim varsayılanı). */
export const FOCUS_SENSITIVITY = 50;

/** Süpürülen pencere payı adayları (hücre). */
export const MARGIN_CANDIDATES = Object.freeze([0, 1, 2, 3, 4, 6]);
/** Süpürülen asgari pencere adayları (hücre, kenar başına). */
export const MIN_CELL_CANDIDATES = Object.freeze([1, 3, 5, 7]);

/** Üretim ayarı — süpürmede referans satır budur. */
export const PRODUCTION_FOCUS = Object.freeze({
  marginCells: FOCUS_MARGIN_CELLS,
  minCells: FOCUS_MIN_CELLS,
});

/** Tüm aday kombinasyonları (tek liste; ikinci bir aday listesi yazma). */
export const FOCUS_CANDIDATES = Object.freeze(
  MARGIN_CANDIDATES.flatMap((marginCells) => (
    MIN_CELL_CANDIDATES.map((minCells) => Object.freeze({ marginCells, minCells }))
  )),
);

/**
 * Kazanç ölçütü (ÖLÇÜMDEN ÖNCE yazıldı — sonuca göre değiştirme).
 *
 * Bir aday üretimi ancak şu şartlarla GEÇER:
 *  1) üretimden çok koşumda kontrolü yenmeli,
 *  2) penceresi üretimden `minSizeRatio` katından fazla büyümemeli — çok büyük
 *     pencere "odak" değil "bağlam"dır (hedef ayrıntısı iddiası kurmaz),
 *  3) kazanç komşu adaylarda tekrarlanmalı — tek bir sıçrama ölçüm gürültüsüdür
 *     (min 5 sütununun her payda 0 vermesi bunun örneği).
 */
export const FOCUS_GAIN = Object.freeze({
  minSizeRatio: 2,
  neighbourShare: 0.5,
});

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

const median = (list) => {
  const nums = list.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = nums.length >> 1;
  return nums.length % 2 ? nums[mid] : round((nums[mid - 1] + nums[mid]) / 2, 2);
};

/**
 * Kaydı pencere ölçümü için hazırla (ızgara + tüm sahne analizi BİR KEZ).
 * Süpürme aynı hazırlığı paylaşır: aday başına ızgara yeniden kurulmaz.
 *
 * @returns {{name:string, cells:object[], frame:object, gridRes:number,
 *   target:object}|{name:string, error:string}}
 */
export function prepareFocusRecord(file, roles) {
  const name = path.basename(file);
  let base64;
  try {
    base64 = fs.readFileSync(file).toString("base64");
  } catch (error) {
    return { name, error: `okunamadı: ${error?.message || error}` };
  }
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  if (!cols) return { name, error: "alan sütunları çözülemedi" };
  const grid = stepGridPoints({
    rows: collected.rows,
    stepIndex: findStepColumn(collected.rows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
  });
  if (!grid.ok) return { name, error: grid.note || "ızgara kurulamadı" };

  const windowFrame = liveFrameFromBounds(dataPointBounds(grid.points));
  const plan = planLiveGrid({ frame: windowFrame.frame, points: grid.points, previous: null });
  const frame = plan?.frame ?? windowFrame.frame;
  const built = buildDataGrid({
    points: grid.points,
    frame,
    gridRes: plan?.gridRes ?? 0,
    origin: plan?.origin ?? null,
  });
  if (!built.cells.length) return { name, error: "hücre yok" };

  const full = analyzeLiveCells({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    sensitivity: FOCUS_SENSITIVITY,
  });
  const target = radarFocusTarget(full.detections);
  if (!target) {
    return {
      name,
      cells: built.cells,
      cellsTotal: built.cells.length,
      detectionsTotal: full.detections.length,
      error: "ölçülmüş hedef yok (pencere kurulamadı)",
    };
  }
  return {
    name,
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    target,
    detectionsTotal: full.detections.length,
  };
}

/**
 * Bir aday pencereyi ölç: pencere içi tespitler ↔ aynı pencere, karıştırılmış değer.
 */
export function evaluateFocusCandidate(prep, {
  marginCells = FOCUS_MARGIN_CELLS,
  minCells = FOCUS_MIN_CELLS,
  sensitivity = FOCUS_SENSITIVITY,
} = {}) {
  const window = focusWindowFor({
    detection: prep.target.detection,
    frame: prep.frame,
    gridRes: prep.gridRes,
    marginCells,
    minCells,
  });
  if (!window) return { marginCells, minCells, error: "pencere kurulamadı (ayak izi okunamadı)" };
  const cells = focusCells(prep.cells, window);
  if (!cells.length) return { marginCells, minCells, error: "pencerede hücre yok" };

  const focusAnalysis = analyzeLiveCells({
    cells,
    frame: prep.frame,
    gridRes: prep.gridRes,
    sensitivity,
  });
  // KONTROL: aynı pencere ve ızgara, yalnız DEĞERLER karıştırılır.
  const values = shuffled(cells.map((cell) => Number(cell.magnetic ?? cell.nT)));
  const controlCells = cells.map((cell, index) => ({
    ...cell,
    magnetic: values[index],
    nT: values[index],
  }));
  const control = analyzeLiveCells({
    cells: controlCells,
    frame: prep.frame,
    gridRes: prep.gridRes,
    sensitivity,
  });
  return {
    marginCells,
    minCells,
    focusCells: cells.length,
    focusDetections: focusAnalysis.detections.length,
    controlDetections: control.detections.length,
    beatsControl: focusAnalysis.detections.length > control.detections.length,
  };
}

/**
 * Bir kaydı üretim ayarıyla ölçer (mevcut kabul ölçümü).
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 */
export function measureFocus(file, roles, { sensitivity = FOCUS_SENSITIVITY } = {}) {
  const prep = prepareFocusRecord(file, roles);
  if (prep.error) {
    return {
      name: prep.name,
      cells: prep.cellsTotal,
      detections: prep.detectionsTotal,
      error: prep.error,
    };
  }
  const row = evaluateFocusCandidate(prep, PRODUCTION_FOCUS);
  if (row.error) return { name: prep.name, error: row.error };
  const window = focusWindowFor({
    detection: prep.target.detection,
    frame: prep.frame,
    gridRes: prep.gridRes,
  });
  return {
    name: prep.name,
    cells: prep.cells.length,
    focusCells: row.focusCells,
    detections: prep.detectionsTotal,
    targetAmplitude: round(prep.target.amplitude, 1),
    windowNote: window?.note,
    focusDetections: row.focusDetections,
    controlDetections: row.controlDetections,
    beatsControl: row.beatsControl,
    sensitivity,
  };
}

/** Havuz: kaç koşumda pencere kontrolü yendi (hüküm metni buradan türetilir). */
export function focusSummary(records) {
  const measured = records.filter((rec) => !rec.error && Number.isFinite(rec.focusDetections));
  const beats = measured.filter((rec) => rec.beatsControl).length;
  const ties = measured.filter((rec) => rec.focusDetections === rec.controlDetections).length;
  return {
    measured: measured.length,
    beats,
    ties,
    share: measured.length ? round(beats / measured.length, 3) : null,
    focusDetections: measured.reduce((sum, rec) => sum + rec.focusDetections, 0),
    controlDetections: measured.reduce((sum, rec) => sum + rec.controlDetections, 0),
  };
}

/**
 * Aday süpürmesi: her aday için kontrolü yenen koşum sayısı ve pencere boyu.
 * Yalnız o adayın ÖLÇÜLEBİLİR satırları sayılır (ölçülemeyen satır paydası yok).
 */
export function sweepSummary(records, candidates = FOCUS_CANDIDATES) {
  return candidates.map(({ marginCells, minCells }) => {
    const rows = records.flatMap((rec) => (Array.isArray(rec.rows) ? rec.rows : []))
      .filter((row) => !row.error && row.marginCells === marginCells && row.minCells === minCells);
    const beats = rows.filter((row) => row.beatsControl).length;
    const ties = rows.filter((row) => row.focusDetections === row.controlDetections).length;
    return {
      marginCells,
      minCells,
      measured: rows.length,
      beats,
      ties,
      share: rows.length ? round(beats / rows.length, 3) : null,
      focusDetections: rows.reduce((sum, row) => sum + row.focusDetections, 0),
      controlDetections: rows.reduce((sum, row) => sum + row.controlDetections, 0),
      medianFocusCells: median(rows.map((row) => row.focusCells)),
    };
  });
}

/** Adayın komşuları (pay veya asgari bir adım oynatılmış, ölçülmüş satırlar). */
function neighbourRows(rows, target) {
  const marginAt = MARGIN_CANDIDATES.indexOf(target.marginCells);
  const minAt = MIN_CELL_CANDIDATES.indexOf(target.minCells);
  const out = [];
  for (const [dMargin, dMin] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const marginCells = MARGIN_CANDIDATES[marginAt + dMargin];
    const minCells = MIN_CELL_CANDIDATES[minAt + dMin];
    if (marginCells === undefined || minCells === undefined) continue;
    const row = rows.find((candidate) => (
      candidate.marginCells === marginCells && candidate.minCells === minCells && candidate.measured
    ));
    if (row) out.push(row);
  }
  return out;
}

/**
 * Süpürme hükmü: üretim ayarını GEÇEN aday var mı?
 *
 * Eşitlik kazanç sayılmaz. Nominal olarak önde olan aday `FOCUS_GAIN`
 * şartlarını da tutmalı; tutmuyorsa üretim sabitleri KORUNUR.
 */
export function sweepVerdict(rows, production = PRODUCTION_FOCUS) {
  const base = rows.find((row) => (
    row.marginCells === production.marginCells && row.minCells === production.minCells
  ));
  if (!base || !base.measured) return { keep: true, winner: null, text: "hiçbir kayıtta pencere kurulamadı — ölçülemedi" };
  const winners = rows
    .filter((row) => row.measured && row.beats > base.beats)
    .sort((a, b) => (b.beats - a.beats) || (b.focusDetections - a.focusDetections));
  if (!winners.length) {
    return {
      keep: true,
      winner: null,
      base,
      reasons: [],
      text: `üretim ayarı korundu (pay ${production.marginCells} · asgari ${production.minCells}):`
        + ` ${base.beats}/${base.measured} — onu geçen aday yok`,
    };
  }
  const best = winners[0];
  const sizeRatio = base.medianFocusCells && best.medianFocusCells
    ? round(best.medianFocusCells / base.medianFocusCells, 2)
    : null;
  const neighbours = neighbourRows(rows, best);
  const neighbourBest = neighbours.length ? Math.max(...neighbours.map((row) => row.beats)) : null;
  const reasons = [];
  if (sizeRatio !== null && sizeRatio >= FOCUS_GAIN.minSizeRatio) {
    reasons.push(`pencere ${sizeRatio}× büyük (medyan ${base.medianFocusCells}→${best.medianFocusCells} hücre) — kazanç odak değil bağlam`);
  }
  if (neighbourBest !== null && neighbourBest < best.beats * FOCUS_GAIN.neighbourShare) {
    reasons.push(`komşu adaylarda tekrar yok (komşu en iyi ${neighbourBest}/${best.measured})`);
  }
  if (reasons.length) {
    return {
      keep: true,
      winner: best,
      base,
      neighbours,
      sizeRatio,
      neighbourBest,
      reasons,
      text: `üretim ayarı korundu (pay ${production.marginCells} · asgari ${production.minCells}):`
        + ` ${base.beats}/${base.measured} · aday pay ${best.marginCells}·asgari ${best.minCells}`
        + ` nominal ${best.beats}/${best.measured} göründü ama ${reasons.join("; ")}`,
    };
  }
  return {
    keep: false,
    winner: best,
    base,
    neighbours,
    sizeRatio,
    neighbourBest,
    reasons,
    text: `aday üretimi geçti: pay ${best.marginCells} · asgari ${best.minCells} →`
      + ` ${best.beats}/${best.measured} (üretim ${base.beats}/${base.measured})`
      + ` · pencere ${sizeRatio ?? "?"}× · komşu en iyi ${neighbourBest ?? "—"}`,
  };
}

/** Ölçümü koş, raporu yaz. */
export function runFocusProbe({ limit: limitArg = null, dir: dirArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_FOCUS_LIMIT ?? 6) || 6);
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

  console.log(`odak penceresi: ${files.length} kayıt · ${dir}`);
  const records = files.map((file) => {
    const rec = measureFocus(file, roles);
    if (rec.error) {
      console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
      return rec;
    }
    console.log(
      `${rec.name} · sahne ${rec.cells} hücre · pencere ${rec.focusCells}`
      + ` · odakta ${rec.focusDetections} tespit / kontrol ${rec.controlDetections}`,
    );
    return rec;
  });
  const summary = focusSummary(records);
  const verdict = !summary.measured
    ? "hiçbir kayıtta pencere kurulamadı — ölçülemedi"
    : summary.beats > summary.measured / 2
      ? `pencere kontrolü ${summary.beats}/${summary.measured} koşumda yendi`
      : `pencere kontrolü ${summary.beats}/${summary.measured} koşumda yendi — "ayrıntı" iddiası kurulmaz`;
  console.log(`sonuç: ${verdict}`);

  const lines = [
    "# Odak penceresi — kabul ölçümü (P2)",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    "- Zincir: `stepGridPoints` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells` → `radarFocusTarget` → `focusWindowFor` → `focusCells` → `analyzeLiveCells` (+ karıştırılmış kontrol)",
    `- Hassasiyet: %${FOCUS_SENSITIVITY} · pencere AYNI ızgarada (ince ızgara ikinci kural olurdu)`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Kayıt başına",
    "",
    "| kayıt | sahne hücre | pencere hücre | hedef genlik | odak tespit | kontrol tespit | kontrolü yendi |",
    "|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | ${rec.cells ?? "—"} | — | — | — | — | ${rec.error} |`);
      continue;
    }
    lines.push(
      `| ${rec.name} | ${rec.cells} | ${rec.focusCells} | ${rec.targetAmplitude ?? "—"}`
      + ` | ${rec.focusDetections} | ${rec.controlDetections} | ${rec.beatsControl ? "✓" : "✗"} |`,
    );
  }
  lines.push(
    "",
    "## Havuz",
    "",
    `- Ölçülen kayıt: ${summary.measured}`,
    `- Kontrolü yenen: ${summary.beats} (berabere ${summary.ties})`,
    `- Odak tespit toplamı: ${summary.focusDetections} · kontrol: ${summary.controlDetections}`,
    "",
    "## Sonuç (ölçülen sayıdan türetildi)",
    "",
    `- ${verdict}`,
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Pencere hücre cinsindendir: canlı haritada hücre tarama sırasıdır, metre iddiası yoktur.",
    "- Kontrol aynı pencere ve aynı ızgaradır; yalnız hücre DEĞERLERİ karıştırılır.",
    "- Tespitler nesne kanıtı değildir; bu ölçüm yalnız \"pencere ayrıntı mı\" sorusunu sınar.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "odak-penceresi.md");
  writeSectionsReport({ reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines });
  console.log(`rapor: ${reportPath}`);
  return { files: files.length, records, summary, verdict, reportPath };
}

/**
 * Pencere payı + asgari pencere süpürmesi (aynı kayıtlar, aynı ızgara).
 * Kazanç yoksa üretim sabitleri DEĞİŞTİRİLMEZ.
 */
export function runFocusSweep({ limit: limitArg = null, dir: dirArg = null, candidates = FOCUS_CANDIDATES } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_FOCUS_LIMIT ?? 6) || 6);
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
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null, verdict: null };

  console.log(`odak süpürmesi: ${files.length} kayıt × ${candidates.length} aday · ${dir}`);
  const records = files.map((file) => {
    const prep = prepareFocusRecord(file, roles);
    if (prep.error) {
      console.log(`${prep.name} · ÖLÇÜLEMEDİ: ${prep.error}`);
      return { name: prep.name, cells: prep.cellsTotal, detections: prep.detectionsTotal, error: prep.error, rows: [] };
    }
    const rows = candidates.map((candidate) => evaluateFocusCandidate(prep, candidate));
    const usable = rows.filter((row) => !row.error);
    console.log(
      `${prep.name} · sahne ${prep.cells.length} hücre · ${usable.length}/${rows.length} aday ölçüldü`
      + ` · ölçülen pencereler ${usable.map((row) => row.focusCells).join("/")}`,
    );
    return { name: prep.name, cells: prep.cells.length, detections: prep.detectionsTotal, rows };
  });

  const rows = sweepSummary(records, candidates);
  const decision = sweepVerdict(rows);
  console.log(`sonuç: ${decision.text}`);

  const lines = [
    "# Odak penceresi — pay/asgari süpürmesi (P2)",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Zincir: aynı üretim zinciri (\`prepareFocusRecord\` ızgarayı BİR KEZ kurar; adaylar yalnız pencereyi değiştirir)`,
    `- Hassasiyet: %${FOCUS_SENSITIVITY} · üretim ayarı: pay ${PRODUCTION_FOCUS.marginCells} · asgari ${PRODUCTION_FOCUS.minCells}`,
    `- Adaylar: pay ${MARGIN_CANDIDATES.join("/")} × asgari ${MIN_CELL_CANDIDATES.join("/")} = ${candidates.length}`,
    `- Kazanç ölçütü (ölçümden önce yazıldı): aday üretimden çok koşumda yenmeli; pencere ≥${FOCUS_GAIN.minSizeRatio}× büyürse kazanç "odak" değil "bağlam" sayılır; kazanç komşu adaylarda tekrarlamalı (tek sıçrama gürültüdür).`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Aday tablosu",
    "",
    "| pay | asgari | ölçülen | kontrolü yenen | pay % | odak tespit | kontrol tespit | pencerede medyan hücre |",
    "|---|---|---|---|---|---|---|---|",
  ];
  for (const row of rows) {
    lines.push(
      `| ${row.marginCells} | ${row.minCells} | ${row.measured} | ${row.beats} |`
      + ` ${row.share === null ? "—" : `%${Math.round(row.share * 100)}`}`
      + ` | ${row.focusDetections} | ${row.controlDetections} | ${row.medianFocusCells ?? "—"} |`,
    );
  }
  lines.push(
    "",
    "## Kayıt başına aday satırları",
    "",
    "| kayıt | pay | asgari | pencere hücre | odak tespit | kontrol tespit | kontrolü yendi |",
    "|---|---|---|---|---|---|---|",
  );
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | — | ${rec.error} |`);
      continue;
    }
    for (const row of rec.rows) {
      if (row.error) {
        lines.push(`| ${rec.name} | ${row.marginCells} | ${row.minCells} | — | — | — | ${row.error} |`);
        continue;
      }
      lines.push(
        `| ${rec.name} | ${row.marginCells} | ${row.minCells} | ${row.focusCells}`
        + ` | ${row.focusDetections} | ${row.controlDetections} | ${row.beatsControl ? "✓" : "✗"} |`,
      );
    }
  }
  lines.push(
    "",
    "## Sonuç (ölçülen sayıdan türetildi)",
    "",
    `- ${decision.text}`,
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Pencere hücre cinsindendir: canlı haritada hücre tarama sırasıdır, metre iddiası yoktur.",
    "- Kontrol aynı pencere ve aynı ızgaradır; yalnız hücre DEĞERLERİ karıştırılır.",
    "- Ölçülemeyen aday satırı paydaya GİRMEZ; \"ölçülemedi\" hüküm değildir.",
    "- Tespitler nesne kanıtı değildir; bu ölçüm yalnız pencere ayrıntısını sınar.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "odak-penceresi-supurme.md");
  writeSectionsReport({ reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines });
  console.log(`rapor: ${reportPath}`);
  return { files: files.length, records, rows, decision, reportPath };
}

if (process.argv[1] && process.argv[1].endsWith("focusWindowProbe.mjs")) {
  console.error("Bu sonda Vite gerektirir: VOTEX_FOCUS_AUDIT=1 npx vitest run scripts/focusWindowProbe.test.js");
  process.exitCode = 2;
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/tarama/odak-penceresi.md",
  "reports/tarama/odak-penceresi-supurme.md",
];
