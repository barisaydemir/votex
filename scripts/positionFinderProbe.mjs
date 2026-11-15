#!/usr/bin/env node
/**
 * positionFinderProbe.mjs — GERÇEK kayıtla konum modülü sınaması.
 *
 * Kullanım: node scripts/positionFinderProbe.mjs [kayıt.bin]
 * Verilmezse `%APPDATA%/Votex/recordings` içindeki EN GÜNCEL .bin seçilir.
 *
 * Kayıt başlıksız 12 kanaldır. Sütun adları YALNIZ gerçek alan rollerini
 * bildirmek için eklenir (değerler değişmez); varsa BLE RSSI/çıpa alanı yoktur.
 */

import fs from "node:fs";
import path from "node:path";
import { findPositionFromRows } from "../ui/konum/positionFinder.js";

const dir = process.env.APPDATA ? path.join(process.env.APPDATA, "Votex", "recordings") : "";
const explicit = process.argv[2] ? path.resolve(process.argv[2]) : "";
const newest = () => {
  if (!dir || !fs.existsSync(dir)) return "";
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith(".bin"))
    .map((name) => ({ name, mtime: fs.statSync(path.join(dir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
    .map((entry) => path.join(dir, entry.name))[0] || "";
};

const file = explicit || newest();
if (!file || !fs.existsSync(file)) {
  console.error("kayıt bulunamadı — yol ver: node scripts/positionFinderProbe.mjs <kayit.bin>");
  process.exit(2);
}

const text = fs.readFileSync(file, "utf8");
const rows = text.trim().split(/\r?\n/).filter(Boolean).map((line) => line.split(",").map(Number));
const names = [
  "acc_x", "acc_y", "acc_z", "m1", "m2", "m3",
  "bx", "by", "bz", "x_coords", "y_coords", "z_coords",
];
const track = findPositionFromRows({ rows, names });

const out = {
  file,
  rowsRead: rows.length,
  ok: track.ok,
  mode: track.mode,
  position: track.position,
  steps: track.steps,
  distanceM: track.distanceM,
  stepLengthM: track.stepLengthM,
  assumedStepLength: track.assumedStepLength,
  headingDeg: track.headingDeg,
  uncertaintyM: track.uncertaintyM,
  driftPct: track.driftPct,
  confidence: track.confidence,
  signals: track.signals,
  missingSignals: track.missingSignals,
  assumptions: track.assumptions,
  reason: track.reason,
  trace: track.points.map((point) => ({
    step: point.step,
    row: point.row ?? null,
    x: Number(point.x.toFixed(3)),
    y: Number(point.y.toFixed(3)),
    headingDeg: point.headingDeg ?? null,
  })),
};
console.log(JSON.stringify(out, null, 2));

// İz tutarlılığı: başlangıç (0,0), her sıçrama adım boyunu aşmaz, son mesafe
// adım × adım boyuyla uyuşur.
const start = track.points[0];
const maxJump = Math.max(0, ...track.points.slice(1).map((point, i) => {
  const previous = track.points[i];
  return Math.hypot(point.x - previous.x, point.y - previous.y);
}));
const distanceOk = Math.abs(track.distanceM - track.steps * track.stepLengthM) < 1e-6;
const startOk = start && Math.abs(start.x) < 1e-9 && Math.abs(start.y) < 1e-9;
const jumpOk = maxJump <= track.stepLengthM + 1e-9;
console.log(`KONTROL başlangıç=(0,0):${startOk ? "OK" : "HAYIR"} · max adım sıçraması=${maxJump.toFixed(3)} m · adım/mesafe:${distanceOk ? "OK" : "HAYIR"}`);
if (!track.ok || !startOk || !jumpOk || !distanceOk) process.exit(1);