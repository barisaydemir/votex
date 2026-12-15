/**
 * corridorDropProbe.mjs — KORİDOR SAYISI DÜŞEN KAYITLAR (ölçüm).
 *
 * Soru: yığılma birleştirmesi üretime girince koridor sayısı 67 → 65 oldu.
 * Bu iki kayıtta kaybolan koridor çifti GERÇEK iki paralel duvar mıydı, yoksa
 * aynı şeridin çift okunması (kopya) mıydı?
 *
 * Yöntem: her kayıt için aynı hücreler ve aynı `assembleWalls` iki kez koşar:
 * ham koşular (önce) ve üretim panelleri (sonra). Koridor bileşenlerinin iki
 * duvarı hücreleriyle birlikte yazılır; kaybolan çiftin hatları, aralığı,
 * örtüşmesi ve yığılma kalınlığı raporlanır.
 *
 * Koşum:
 *   VOTEX_CORRIDOR_DROP_AUDIT=1 npx vitest run scripts/corridorDropProbe.test.js
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { assembleWalls } from "../ui/hybrid/structureAssembly.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

function filesOf(limit = null) {
  const dir = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.toLowerCase().endsWith(".bin")) continue;
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (stat.size > 0) files.push({ file: path.join(dir, name), mtimeMs: stat.mtimeMs });
    } catch {
      // okunamayan dosya atlanır
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files.slice(0, limit ? Math.max(1, Number(limit)) : undefined).map((entry) => entry.file);
}

const countsOf = (result) => ({
  corridors: Number(result?.counts?.corridors) || 0,
  panels: Number(result?.counts?.panels) || 0,
  walls: Number(result?.counts?.walls) || 0,
  closed: Number(result?.counts?.closed) || 0,
});

/** Bir duvarın ölçülen özeti: hat, yay, kalınlık (kaç ayrı hat okundu). */
function wallBrief(wall) {
  const ats = [...new Set((wall.cells || []).map(([, gy]) => gy))];
  const atsX = [...new Set((wall.cells || []).map(([gx]) => gx))];
  const lines = wall.axis === "x" ? ats.length : atsX.length;
  return {
    axis: wall.axis,
    at: Number(wall.at),
    from: Number(wall.from),
    to: Number(wall.to),
    lengthCells: Number(wall.lengthCells) || Number(wall.to) - Number(wall.from) + 1,
    thicknessCells: Number(wall.thicknessCells) || 1,
    lines,
    cellCount: (wall.cells || []).length,
    ats: wall.axis === "x" ? ats.sort((a, b) => a - b) : atsX.sort((a, b) => a - b),
  };
}

/** Montajın tüm duvarlarını kısa özetle yaz. */
function allWalls(result) {
  return (result?.mergedWalls || []).map((wall) => ({
    id: wall.id,
    ...wallBrief(wall),
    cells: wall.cells || [],
  }));
}

/** Bir duvarın hücreleriyle en çok örtüşen başka panelleri bul. */
function matchPanels(panel, others) {
  const mine = new Set((panel.cells || []).map(([gx, gy]) => `${gx},${gy}`));
  return others
    .map((other) => {
      const hit = (other.cells || []).filter(([gx, gy]) => mine.has(`${gx},${gy}`)).length;
      return { other, share: mine.size ? hit / mine.size : 0 };
    })
    .filter((entry) => entry.share > 0)
    .sort((a, b) => b.share - a.share)
    .slice(0, 3)
    .map((entry) => ({
      share: Number(entry.share.toFixed(2)),
      axis: entry.other.axis,
      at: entry.other.at,
      ats: entry.other.ats,
      from: entry.other.from,
      to: entry.other.to,
      thicknessCells: entry.other.thicknessCells,
      lines: entry.other.lines,
    }));
}

/** Montajdan koridor çiftlerini çıkar; duvarları kimlikle birlikte yaz. */
function corridorPairs(result) {
  const byId = new Map((result?.mergedWalls || []).map((wall) => [wall.id, wall]));
  return (result?.components || [])
    .filter((component) => component.kind === "corridor")
    .map((component) => {
      const walls = (component.walls || []).map((id) => byId.get(id)).filter(Boolean);
      if (walls.length < 2) return null;
      const [a, b] = walls.map(wallBrief);
      const from = Math.max(a.from, b.from);
      const to = Math.min(a.to, b.to);
      return {
        axis: a.axis,
        gapCells: Math.abs(a.at - b.at),
        overlapCells: Math.max(0, to - from + 1),
        a,
        b,
        aAt2: a.ats.length, // hat sayısı: >1 ise yığılmış (kalın) panel
        bAt2: b.ats.length,
      };
    })
    .filter(Boolean);
}

function measure(file, roles, sensitivity) {
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return null;
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    sensitivity,
  });
  const assembly = analysis.assembly;
  if (!assembly) return null;
  const { frame, gridRes, cells } = grid;
  const stats = assembly.stats;
  const raw = assembly.parts?.rawWalls || [];
  const production = assembly.parts?.walls || [];
  const before = assembleWalls({ walls: raw, gridRes, frame, cells, stats });
  const after = assembleWalls({ walls: production, gridRes, frame, cells, stats });
  const beforeWalls = allWalls(before);
  const afterWalls = allWalls(after);
  // Aradaki şeridin ölçülen değeri (koridor kapısı: medyan < ortalama).
  const valueAt = new Map();
  for (const cell of cells) {
    valueAt.set(`${Math.floor(Number(cell.gx))},${Math.floor(Number(cell.gy))}`, Number(cell.magnetic));
  }
  const mean = Number(stats?.mean);
  const stripMedian = (axis, mid, from, to) => {
    const values = [];
    for (let k = from; k <= to; k += 1) {
      const gx = axis === "x" ? k : mid;
      const gy = axis === "x" ? mid : k;
      const value = valueAt.get(`${gx},${gy}`);
      if (value !== undefined) values.push(value);
    }
    if (!values.length) return null;
    const sorted = values.sort((x, y) => x - y);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const beforePairs = corridorPairs(before);
  const afterPairs = corridorPairs(after);
  // Kaybolan çiftleri kimlikle ayır: aynı hat çifti "sonra"da yoksa kayıp.
  const samePair = (p, q) => p.axis === q.axis
    && Math.min(p.a.at, p.b.at) === Math.min(q.a.at, q.b.at)
    && Math.max(p.a.at, p.b.at) === Math.max(q.a.at, q.b.at);
  const lost = beforePairs
    .filter((pair) => !afterPairs.some((other) => samePair(pair, other)))
    .map((pair) => {
      const a = beforeWalls.find((wall) => wall.axis === pair.a.axis && wall.at === pair.a.at
        && wall.from === pair.a.from && wall.to === pair.a.to);
      const b = beforeWalls.find((wall) => wall.axis === pair.b.axis && wall.at === pair.b.at
        && wall.from === pair.b.from && wall.to === pair.b.to);
      const aAfter = a ? matchPanels(a, afterWalls) : [];
      const bAfter = b ? matchPanels(b, afterWalls) : [];
      // En iyi eşleşen panellerin `at` değerleri (koridor kapısının okuduğu hat).
      const atAfterA = aAfter[0]?.at;
      const atAfterB = bAfter[0]?.at;
      const overlapFrom = Math.max(pair.a.from, pair.b.from);
      const overlapTo = Math.min(pair.a.to, pair.b.to);
      const midBefore = Math.round((pair.a.at + pair.b.at) / 2);
      const midAfter = Number.isFinite(atAfterA) && Number.isFinite(atAfterB)
        ? Math.round((atAfterA + atAfterB) / 2)
        : null;
      return {
        ...pair,
        aAfter,
        bAfter,
        gate: {
          mean,
          midBefore,
          medianBefore: stripMedian(pair.axis, midBefore, overlapFrom, overlapTo),
          midAfter,
          medianAfter: midAfter === null ? null : stripMedian(pair.axis, midAfter, overlapFrom, overlapTo),
          atAfterA: Number.isFinite(atAfterA) ? atAfterA : null,
          atAfterB: Number.isFinite(atAfterB) ? atAfterB : null,
        },
      };
    });
  const countsBefore = countsOf(before);
  const countsAfter = countsOf(after);
  // "Sonra"da koridor kapısından geçen/geçmeyen tüm paralel çiftler.
  const candidates = [];
  const wallsAfter = after.mergedWalls || [];
  for (let i = 0; i < wallsAfter.length; i += 1) {
    for (let j = i + 1; j < wallsAfter.length; j += 1) {
      const a = wallsAfter[i];
      const b = wallsAfter[j];
      if (a.axis !== b.axis) continue;
      const from = Math.max(Number(a.from), Number(b.from));
      const to = Math.min(Number(a.to), Number(b.to));
      const overlap = to - from + 1;
      const gap = Math.abs(Number(a.at) - Number(b.at));
      if (gap < 2 || overlap < 3) continue;
      const mid = Math.round((Number(a.at) + Number(b.at)) / 2);
      const median = stripMedian(a.axis, mid, from, to);
      candidates.push({
        axis: a.axis,
        ats: [Number(a.at), Number(b.at)],
        gap,
        overlap,
        mid,
        median,
        low: median !== null && median < mean,
      });
    }
  }
  return {
    file: path.basename(file),
    before: { counts: countsBefore, pairs: beforePairs },
    after: { counts: countsAfter, pairs: afterPairs },
    lost,
    // Yalnız sayı düşen kayıtta ham koşuları da yaz (tanı için).
    raw: countsAfter.corridors < countsBefore.corridors
      ? raw.map((wall) => ({ axis: wall.axis, at: Number(wall.at), from: Number(wall.from), to: Number(wall.to) }))
      : null,
    afterWalls: countsAfter.corridors < countsBefore.corridors
      ? afterWalls.map(({ cells, ...brief }) => brief)
      : null,
    candidates: countsAfter.corridors < countsBefore.corridors ? candidates : null,
  };
}

export function runCorridorDropProbe({ limit = null, sensitivity = 50 } = {}) {
  const roles = savedRoles();
  const files = filesOf(limit);
  const records = [];
  for (const file of files) {
    try {
      const record = measure(file, roles, sensitivity);
      if (record) records.push(record);
    } catch {
      // atlanan kayıt
    }
  }
  const dropped = records.filter((record) => record.after.counts.corridors < record.before.counts.corridors);
  const gained = records.filter((record) => record.after.counts.corridors > record.before.counts.corridors);
  const outPath = path.join(os.tmpdir(), "corridor-drop.json");
  try {
    fs.writeFileSync(outPath, JSON.stringify({ dropped, gained }, null, 2), "utf-8");
  } catch {
    // yazılamazsa özet yine döner
  }
  return {
    records: records.length,
    before: records.reduce((total, record) => total + record.before.counts.corridors, 0),
    after: records.reduce((total, record) => total + record.after.counts.corridors, 0),
    dropped,
    gained,
    outPath,
  };
}
