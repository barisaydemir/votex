/**
 * recordingPlacementProbe.test.js — GEÇİCİ ÖLÇÜM.
 *
 * Soru: kayıt analizinde bulunan objeler ile cihaz izi 3B sahnede AYNI yerde mi
 * duruyor? Üretim zinciri kullanılır (`analyzeRecording` → `recordingTrackOf`);
 * ikinci bir yerleştirme kuralı yazılmaz.
 *
 * Koşum: VOTEX_PLACEMENT_AUDIT=1 npx vitest run scripts/recordingPlacementProbe.test.js
 * (gerçek kayıt okur; varsayılan pakette atlanır)
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { recordingTrackOf } from "../ui/recording/recordingRange.js";
import { recordingFramePlan, structureFrame3D } from "../ui/recording/recordingScene.js";

const AUDIT = process.env.VOTEX_PLACEMENT_AUDIT === "1";
const DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const LIMIT = Math.max(1, Number(process.env.VOTEX_PLACEMENT_LIMIT) || 5);

function newest(limit) {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR)
    .filter((n) => n.toLowerCase().endsWith(".bin"))
    .map((n) => {
      const p = join(DIR, n);
      return { name: n, path: p, mtimeMs: statSync(p).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit);
}

const range = (values) => {
  const nums = values.filter((v) => Number.isFinite(v));
  if (!nums.length) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
};
const fmt = (v) => (Number.isFinite(v) ? v.toFixed(2) : "—");

(AUDIT ? describe : describe.skip)("kayıt 3B yerleşimi (opt-in ölçüm)", () => {
  it("tespit ve cihaz izi aynı sahnede nerede duruyor?", async () => {
    const files = newest(LIMIT);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const bytes = readFileSync(f.path);
      const res = await analyzeRecording({
        file: {
          fileName: f.name,
          base64: bytes.toString("base64"),
          bytes: bytes.length,
          totalBytes: bytes.length,
          truncated: false,
        },
      });
      const dets = res.analysis?.detections || [];
      const track = recordingTrackOf(res.recording, res.built, { scale: res.rangeScale });
      const frame = res.built?.frame || null;
      const origin = res.built?.stats?.origin || null;
      const bbox = structureFrame3D(dets);
      const dx = range(dets.map((d) => Number(d.x)));
      const dz = range(dets.map((d) => Number(d.z)));
      const tx = range(track.map((p) => p.x));
      const tz = range(track.map((p) => p.z));
      // DÜZELTME SONRASI: kadraj cihaz izini de kapsıyor mu?
      const framed = recordingFramePlan(dets, { track });
      const frameCoversTrack = !!(framed && tx && tz
        && tx.min >= framed.cx - framed.radiusM && tx.max <= framed.cx + framed.radiusM
        && tz.min >= framed.cz - framed.radiusM && tz.max <= framed.cz + framed.radiusM);
      const near = dets.map((d) => {
        let best = Infinity;
        for (const p of track) best = Math.min(best, Math.hypot(Number(d.x) - p.x, Number(d.z) - p.z));
        return best;
      }).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
      const atOrigin = dets.filter((d) => Math.abs(Number(d.x)) < 0.5 && Math.abs(Number(d.z)) < 0.5).length;
      console.log(JSON.stringify({
        file: f.name,
        points: res.points,
        cells: res.built?.cells?.length ?? 0,
        gridRes: res.built?.gridRes ?? null,
        frame,
        origin,
        rangeScale: res.rangeScale,
        rangeUnit: res.rangeUnit,
        detections: dets.length,
        detX: dx,
        detZ: dz,
        detAtOrigin: atOrigin,
        trackPoints: track.length,
        trackX: tx,
        trackZ: tz,
        trackFrameOk: !!(tx && tz && tx.min >= -30 && tx.max <= 30),
        nearestTrack: near.length
          ? { min: near[0], median: near[Math.floor(near.length / 2)], p90: near[Math.floor(near.length * 0.9)], max: near[near.length - 1] }
          : null,
        structureBox: bbox,
        framed: framed ? { cx: framed.cx, cz: framed.cz, radiusM: framed.radiusM } : null,
        frameCoversTrack,
        within: (tx && tz && bbox)
          ? {
            trackInsideStructureBoxX: tx.min >= bbox.cx - bbox.radiusM && tx.max <= bbox.cx + bbox.radiusM,
            trackInsideStructureBoxZ: tz.min >= bbox.cz - bbox.radiusM && tz.max <= bbox.cz + bbox.radiusM,
            boxRadius: bbox.radiusM,
            trackSpanX: tx.max - tx.min,
            trackSpanZ: tz.max - tz.min,
          }
          : null,
      }, null, 1));
      expect(res.ok).toBe(true);
    }
  }, 120000);
});
