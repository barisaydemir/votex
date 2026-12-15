/**
 * verticalDepthCoherenceProbe.mjs — YEREL DERİNLİK TUTARLILIĞI ÖLÇÜMÜ.
 *
 * Soru: dikey gövde adayının ÖLÇÜLEN derinliği, çevresindeki hücrelerin derinlik
 * alanıyla tutarlı mı? Gerçek yapıda derinlik alanı komşuluk boyunca pürüzsüz
 * olmalı; blok karıştırmada genlik taşındığı için derinlik komşusundan kopar.
 *
 * DERİNLİK NEREDEN GELİYOR (kod kanıtı): `analyzeLiveCells` derinliği
 * `analyzeDepth({ fusionGrid, gridRes, ntRange, cellSizeM, anomalyOnly: true })`
 * ile üretir (ui/live/liveAnalysis.js:712) ve tespitlere kapı olarak verir.
 * Dönen analiz nesnesi `depthGrid` TAŞIMAZ (result alanı yok; yalnız
 * `assembleStructures` seçeneği olarak geçiyor). Bu sonda aynı girdileri aynı
 * üretim fonksiyonuna verip ızgarayı alır — ikinci bir derinlik formülü yok.
 *
 * Ölçüm: her aday için `gap = |derinlik − çevre (1–2 hücre halkası) medyan|`.
 * Aynı 40 kayıt, aynı blok karıştırma ailesi (k=2,3,4,5) + tam karıştırma.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeDepth } from "../ui/hybrid/depthAnalysis.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { robustDisplayRange } from "../ui/hybrid/gridRender.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { blockShuffle, filesOf, globalShuffle, isCompactMetal } from "./verticalBlockControlProbe.mjs";

// `null`/boş = ÖLÇÜ YOK (Number(null) = 0 tuzağı kapatılır).
const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Üretimdeki derinlik çağrısının aynısı (girdiler canlı yoldan). */
export function depthGridOf(cells, frame, gridRes) {
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  const res = Number(gridRes);
  const cellSizeM = res > 0 && widthM > 0 && lengthM > 0 ? ((widthM + lengthM) / 2) / res : 0;
  const ntRange = robustDisplayRange((Array.isArray(cells) ? cells : []).map((cell) => Number(cell.magnetic ?? cell.nT)));
  const depth = analyzeDepth({
    fusionGrid: cells,
    gridRes: res,
    ntRange,
    cellSizeM,
    anomalyOnly: true,
  });
  return { depthGrid: depth?.depthGrid || [], cellSizeM, ntRange };
}

/**
 * Yerel derinlik boşluğu (m/birim): adayın derinliği ile 1–2 hücre
 * halkasındaki ölçülmüş derinliklerin medyanı arasındaki fark.
 * Halkada < 3 ölçülmüş hücre varsa null (kanıt yok).
 */
export function localDepthGap(det, depthGrid = [], frame = null, gridRes = 0) {
  const res = Math.max(1, Math.floor(Number(gridRes) || 0));
  const spanW = Number(frame?.widthM) > 0 ? Number(frame.widthM) : null;
  const spanL = Number(frame?.lengthM) > 0 ? Number(frame.lengthM) : null;
  const depth = num(det?.depth);
  if (!res || spanW === null || spanL === null || depth === null || !Array.isArray(depthGrid)) return null;
  const gx0 = Math.floor((num(det.x) / spanW + 0.5) * res);
  const gy0 = Math.floor((num(det.z) / spanL + 0.5) * res);
  const ring = [];
  for (const cell of depthGrid) {
    const d = num(cell?.depth);
    if (d === null || cell?.depthMeasured === false) continue;
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
    const shell = Math.max(Math.abs(gx - gx0), Math.abs(gy - gy0));
    if (shell < 1 || shell > 2) continue;
    ring.push(d);
  }
  if (ring.length < 3) return null;
  ring.sort((a, b) => a - b);
  const mid = Math.floor(ring.length / 2);
  const median = ring.length % 2 ? ring[mid] : (ring[mid - 1] + ring[mid]) / 2;
  return { gapM: Math.abs(depth - median), ringCells: ring.length, ringMedianM: median };
}

const THRESHOLDS = [0.5, 1, 2, 3];

function medianOf(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
}

const VARIANTS = [
  { name: "gerçek", kind: "real" },
  { name: "blok 2×2", kind: 2 },
  { name: "blok 3×3", kind: 3 },
  { name: "blok 4×4", kind: 4 },
  { name: "blok 5×5", kind: 5 },
  { name: "tam karıştırma", kind: "global" },
];

export function measure(limit = 40) {
  const stats = {};
  for (const variant of VARIANTS) {
    stats[variant.name] = {
      records: 0,
      candidates: 0,
      gaps: [],
      verticalGaps: [],
      verticalBodies: 0,
      gapsMissing: 0,
      cellSizeM: 0,
      depthModel: "",
    };
  }
  for (const file of filesOf(limit)) {
    const roles = savedRoles ? savedRoles() : null;
    const { source, points } = pointsOf(file, roles);
    if (!points.length) continue;
    const plan = source === "points" ? planRecording({ points }) : null;
    const grid = buildDataGrid({ points, frame: plan?.frame ?? null, gridRes: plan?.gridRes });
    for (const variant of VARIANTS) {
      const cells = variant.kind === "real"
        ? grid.cells
        : (variant.kind === "global" ? globalShuffle(grid.cells) : blockShuffle(grid.cells, variant.kind));
      const analysis = analyzeLiveCells({ cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity: 0.5 });
      const dets = analysis?.detections || [];
      const { depthGrid, cellSizeM } = depthGridOf(cells, grid.frame, grid.gridRes);
      const bucket = stats[variant.name];
      bucket.records += 1;
      bucket.cellSizeM = Number(cellSizeM.toFixed(2));
      bucket.depthModel = depthGrid.length ? "relative-amplitude" : "yok";
      const cands = dets.filter((det) => isCompactMetal(det) && det.depthKnown === true);
      bucket.candidates += cands.length;
      for (const det of cands) {
        const gap = localDepthGap(det, depthGrid, grid.frame, grid.gridRes);
        if (!gap) {
          bucket.gapsMissing += 1;
          continue;
        }
        bucket.gaps.push(gap.gapM);
        if (det.shape === "column" || det.type === "shaft") {
          bucket.verticalBodies += 1;
          bucket.verticalGaps.push(gap.gapM);
        }
      }
    }
  }
  const table = VARIANTS.map((variant) => {
    const bucket = stats[variant.name];
    const gates = {};
    for (const limitM of THRESHOLDS) {
      gates[`≤${limitM}`] = bucket.gaps.filter((gap) => gap <= limitM).length;
    }
    return {
      variant: variant.name,
      records: bucket.records,
      candidates: bucket.candidates,
      measured: bucket.gaps.length,
      missing: bucket.gapsMissing,
      medianM: medianOf(bucket.gaps),
      p90M: (() => {
        const sorted = bucket.gaps.slice().sort((a, b) => a - b);
        if (!sorted.length) return null;
        return Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))].toFixed(2));
      })(),
      gates,
      verticalBodies: bucket.verticalBodies,
      verticalMedianM: medianOf(bucket.verticalGaps),
      verticalGates: Object.fromEntries(THRESHOLDS.map((limitM) => [`≤${limitM}`, bucket.verticalGaps.filter((gap) => gap <= limitM).length])),
    };
  });
  return { records: stats["gerçek"].records, cellSizeM: stats["gerçek"].cellSizeM, table };
}
