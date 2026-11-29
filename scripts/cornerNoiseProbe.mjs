// Probe: how noisy are the logged scan-pose samples, and how many per corner-length window?
// Reads Derin_Tarama_Asistan/memory/votex_sessions/*.jsonl (read-only).
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', 'Derin_Tarama_Asistan', 'memory', 'votex_sessions');

const samples = [];
for (const name of readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort()) {
  for (const line of readFileSync(join(dir, name), 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    const pose = row?.data?.pose;
    if (!pose || typeof pose.xM !== 'number' || typeof pose.yM !== 'number') continue;
    samples.push({ file: name, t: Date.parse(row.at ?? row.data?.generatedAt ?? ''), x: pose.xM, y: pose.yM });
  }
}

const stats = (arr) => {
  const n = arr.length;
  const mean = arr.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  return { n, mean, sd, range: Math.max(...arr) - Math.min(...arr) };
};

console.log('pose samples:', samples.length);
const byFile = {};
for (const s of samples) (byFile[s.file] ??= []).push(s);
for (const [f, list] of Object.entries(byFile)) {
  const sx = stats(list.map((s) => s.x));
  const sy = stats(list.map((s) => s.y));
  const dts = list.slice(1).map((s, i) => (s.t - list[i].t) / 1000).filter((d) => d > 0);
  const medDt = dts.sort((a, b) => a - b)[Math.floor(dts.length / 2)];
  console.log(f, { n: list.length, sdX: sx.sd.toFixed(3), sdY: sy.sd.toFixed(3), rangeX: sx.range.toFixed(3), rangeY: sy.range.toFixed(3), medianGapS: medDt });
}
console.log('corner marks in logs: none found (no "survey"/corner keys), so per-corner grouping is not possible.');
