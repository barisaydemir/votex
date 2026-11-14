#!/usr/bin/env node
/**
 * liveGridStabilityProbe.mjs — CANLI IZGARA ADAYLARINI ÖLÇ (hüküm vermez).
 *
 * Sorun (ölçüldü, `reports/canli-sinyal/kayma-mekanizma.md`): canlı turda
 * tespitler turdan tura 1,85–2,11 m kayıyor, 30 turda 17–178 tespit eklenip
 * 17–139 geri çekiliyor. İki şüpheli var:
 *   1. `buildDataGrid` veriyi çerçeveye ORTALAR → taban her turda veri
 *      merkezini izler, aynı yer başka hücreye düşer.
 *   2. Çözünürlük her turda `estimateSpacingM` ile YENİDEN ölçülür → sıklık
 *      tahmini 0,1↔0,3 arasında oynayınca `res` 3 kata kadar değişir, hücre
 *      boyu metre cinsinden sıçrar.
 *
 * Adaylar (hepsi ÜRETİM `buildDataGrid`'inden geçer, ikinci ızgara yok):
 *   A-orta      — bugünkü davranış: taban ortalanır, `res` her tur yeniden.
 *   B-kare      — hücre boyu İLK turda donar, taban kafese çakılır, çerçeve
 *                 TAM hücre adımlarıyla büyür (kare çerçeve).
 *   C-dikdortgen— aynı donmuş hücre/taban, çerçeve DİKDÖRTGEN ve ölçüye sıkı
 *                 oturur (kare çerçevenin boş alan maliyeti yok).
 *
 * Ölçülen: tur başına `res` değişimi, hayatta kalan tespitin merkez kayması
 * (m), hücreden büyük kayma sayısı, çerçeve doluluğu (veri alanı / çerçeve).
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_GRID_STABILITY_AUDIT=1 npx vitest run scripts/liveGridStabilityProbe.test.js
 *   (VOTEX_CHURN_TURNS=20 · VOTEX_CHURN_LIMIT=2 · VOTEX_RECORD_DIR=…)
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
import {
  DATA_GRID_DEFAULT_RES,
  DATA_GRID_MAX_RES,
  DATA_GRID_MIN_RES,
  buildDataGrid,
  dataPointBounds,
  estimateSpacingM,
  suggestDataGridRes,
} from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { detectionBox } from "../ui/live/structureMerge.js";
import { chunkSizes, movementStats, OPERATOR_FRAME } from "./liveAnalysisChurnProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

/** Ölçülen adaylar. */
export const CANDIDATES = ["A-orta", "B-kare", "C-dikdortgen"];
/** Sıra ızgarası modları (churn sondasıyla AYNI iki mod). */
export const MODES = ["karekok", "metraj"];

const clampRes = (value) => Math.max(DATA_GRID_MIN_RES, Math.min(DATA_GRID_MAX_RES, Math.round(value)));

/**
 * Bir adayın ızgara kararı (saf; sonda her turda bunu çağırır).
 *
 * @param {string} candidate
 * @param {{cellM:number, origin:{x:number,y:number}, frame:object|null}|null} previous
 * @param {{widthM:number,lengthM:number}} frame bu turun canlı penceresi
 * @param {Array} points bu turun noktaları
 * @param {number} [suggested] `A-orta` için üretim çözünürlüğü
 */
export function planCandidate(candidate, previous, frame, points, suggested = 0) {
  if (candidate === "A-orta") {
    return {
      frame,
      gridRes: Number(suggested) > 0 ? Number(suggested) : suggestDataGridRes({ points, frame }),
      origin: null,
      cellM: null,
    };
  }
  const bounds = dataPointBounds(points);
  const spacing = estimateSpacingM(points);
  const fresh = !previous || !(Number(previous.cellM) > 0);
  const cellM = fresh
    ? (Number(spacing) > 0 ? Number(spacing) : Math.max(frame.widthM, frame.lengthM) / DATA_GRID_DEFAULT_RES)
    : Number(previous.cellM);
  // TABAN KAFESE ÇAKILIR: veri alt sınırın altına inerse TAM hücre kaydırılır
  // (faz korunur), böylece mevcut hücre sınırları kaymaz.
  let ox = fresh ? (bounds?.xMin ?? 0) : Number(previous.origin.x);
  let oy = fresh ? (bounds?.yMin ?? 0) : Number(previous.origin.y);
  if (bounds) {
    if (bounds.xMin < ox) ox -= Math.ceil((ox - bounds.xMin) / cellM) * cellM;
    if (bounds.yMin < oy) oy -= Math.ceil((oy - bounds.yMin) / cellM) * cellM;
  }
  const spanX = Math.max(frame.widthM, bounds ? bounds.xMax - ox : 0);
  const spanY = Math.max(frame.lengthM, bounds ? bounds.yMax - oy : 0);
  if (candidate === "B-kare") {
    const res = clampRes(Math.ceil(Math.max(spanX, spanY) / cellM));
    const side = res * cellM;
    return { frame: { widthM: side, lengthM: side }, gridRes: res, origin: { x: ox, y: oy }, cellM };
  }
  const res = clampRes(Math.round(Math.max(spanX, spanY) / cellM));
  return {
    frame: { widthM: spanX, lengthM: spanY },
    gridRes: res,
    origin: { x: ox, y: oy },
    cellM,
  };
}

/** Kaydı sıra ızgarası noktalarına çevir (churn sondasıyla aynı üretim yolu). */
export function loadStepSource(file, roles) {
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  return { rows: collected.rows, cols };
}

/**
 * Bir kaydı iki modda besleyip ÜÇ adayı yan yana ölçer.
 * @param {string} file
 * @param {object|null} roles
 * @param {{turns?:number, sensitivity?:number, candidates?:string[], modes?:string[]}} [options]
 */
export function measureGridCandidates(file, roles, {
  turns = 20,
  sensitivity = 50,
  candidates = CANDIDATES,
  modes = MODES,
} = {}) {
  const { rows, cols } = loadStepSource(file, roles);
  const sizes = chunkSizes(rows.length, turns);
  const runs = [];
  for (const mode of modes) {
    const stepFrame = mode === "metraj" ? OPERATOR_FRAME : null;
    const state = new Map(candidates.map((name) => [name, {
      name, plan: null, ledger: createDetectionLedger(), prevBoxes: new Map(), prevRes: null, rows: [],
    }]));
    for (const [index, end] of sizes.entries()) {
      const slice = rows.slice(0, end);
      const grid = stepGridPoints({
        rows: slice,
        stepIndex: findStepColumn(slice),
        signalOf: (row) => legacyRowMagnitude(row, cols),
        frame: stepFrame,
      });
      if (!grid.ok) continue;
      const window = liveFrameFromBounds(dataPointBounds(grid.points));
      const measured = window.frame || stepFrame;
      const suggested = suggestDataGridRes({ points: grid.points, frame: measured });
      for (const name of candidates) {
        const slot = state.get(name);
        const plan = planCandidate(name, slot.plan, measured, grid.points, suggested);
        const built = buildDataGrid({
          points: grid.points,
          frame: plan.frame,
          gridRes: plan.gridRes,
          origin: plan.origin,
        });
        const analysis = analyzeLiveCells({
          cells: built.cells,
          frame: built.frame,
          gridRes: built.gridRes,
          sensitivity,
          ledger: slot.ledger,
        });
        const boxes = new Map();
        const moved = [];
        for (const detection of analysis.detections) {
          const box = detectionBox(detection);
          if (!box) continue;
          const id = detection?.ledger?.id || "";
          boxes.set(id, box);
          const before = slot.prevBoxes.get(id);
          if (before) moved.push(Math.hypot(box.cx - before.cx, box.cz - before.cz));
        }
        const cellStep = Math.max(
          built.frame.widthM / built.gridRes,
          built.frame.lengthM / built.gridRes,
        );
        slot.rows.push({
          turn: index + 1,
          points: grid.points.length,
          res: built.gridRes,
          resChanged: slot.prevRes !== null && built.gridRes !== slot.prevRes,
          frameW: built.frame.widthM,
          frameL: built.frame.lengthM,
          fillRatio: built.stats.fillRatio,
          detections: analysis.detections.length,
          moved,
          cellM: cellStep,
        });
        slot.prevBoxes = boxes;
        slot.prevRes = built.gridRes;
        slot.plan = plan;
      }
    }
    for (const name of candidates) {
      const slot = state.get(name);
      const measuredTurns = slot.rows;
      const movements = measuredTurns.flatMap((row) => row.moved);
      const stats = movementStats(movements);
      const overCell = measuredTurns.flatMap((row) => row.moved.filter((v) => v > row.cellM));
      const frameArea = measuredTurns.length
        ? measuredTurns.reduce((sum, row) => sum + row.frameW * row.frameL, 0) / measuredTurns.length
        : 0;
      runs.push({
        mode,
        candidate: name,
        turns: measuredTurns.length,
        resChanges: measuredTurns.filter((row) => row.resChanged).length,
        resRange: measuredTurns.length
          ? [Math.min(...measuredTurns.map((row) => row.res)), Math.max(...measuredTurns.map((row) => row.res))]
          : [null, null],
        frameAspect: measuredTurns.length
          ? Number((measuredTurns[measuredTurns.length - 1].frameW / measuredTurns[measuredTurns.length - 1].frameL).toFixed(2))
          : null,
        frameAreaM2: Number(frameArea.toFixed(2)),
        fillRatio: measuredTurns.length
          ? Number((measuredTurns.reduce((sum, row) => sum + row.fillRatio, 0) / measuredTurns.length).toFixed(3))
          : null,
        detections: measuredTurns.length
          ? [Math.min(...measuredTurns.map((row) => row.detections)), Math.max(...measuredTurns.map((row) => row.detections))]
          : [null, null],
        moves: stats,
        overCell: overCell.length,
        movementCount: movements.length,
      });
    }
  }
  return { name: path.basename(file), rows: rows.length, runs };
}

/** Kayıtları bul, adayları ölç, satır satır yazdır. */
export function runGridStabilityProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 2) || 2);
  const turnCount = Math.max(4, Number(turns ?? process.env.VOTEX_CHURN_TURNS ?? 20) || 20);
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
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}` };
  const records = files.map((file) => measureGridCandidates(file, roles, { turns: turnCount }));
  for (const rec of records) {
    for (const run of rec.runs) {
      const m = run.moves;
      console.log(
        `${rec.name} · ${run.mode} · ${run.candidate}`
        + ` · tur ${run.turns} · res değişti ${run.resChanges} (${run.resRange[0]}–${run.resRange[1]})`
        + ` · çerçeve ${run.frameAspect}:1 / ${run.frameAreaM2} m² · doluluk ${run.fillRatio}`
        + ` · tespit ${run.detections[0]}–${run.detections[1]}`
        + ` · kayma medyan ${m.median === null ? "—" : m.median.toFixed(2)} m`
        + ` / p90 ${m.p90 === null ? "—" : m.p90.toFixed(2)} m / max ${m.max === null ? "—" : m.max.toFixed(2)} m`
        + ` · hücreden büyük ${run.overCell}/${run.movementCount}`,
      );
    }
  }
  return { files: files.length, turns: turnCount, records };
}
