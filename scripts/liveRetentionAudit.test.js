/**
 * RADAR İZİ ÖMRÜ DENETİMİ (opt-in):
 * `VOTEX_LIVE_RETENTION_AUDIT=1 npx vitest run scripts/liveRetentionAudit.test.js`
 *
 * Aynı gerçek kaydı ve ince izi 12 / 24 / 48 karelik emeklilik pencereleriyle
 * koşar. Kare kare eko sayısı, emekliye ayrılan eko ve derinlik yayılımı
 * yazılır. Varsayılan pencere yalnız bu ölçüm gerektiriyorsa değiştirilir.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { createRecording, recordingPlayed, recordingRadarSlice } from "../ui/live/liveRecording.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { REPLAY_LEDGER_RETRACT_PASSES, createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { createRadarDepthLedger, updateRadarDepthLedger } from "../ui/live/radarDepthLedger.js";
import { buildDepthCloudData, depthCellsFromAnalysis } from "../ui/viewer/voxelDepthCloud.js";

const enabled = process.env.VOTEX_LIVE_RETENTION_AUDIT === "1";
const RECORDINGS = path.join(process.env.APPDATA || "", "Votex", "recordings");
const SETTINGS = path.join(process.env.APPDATA || "", "Votex", "settings.json");
const RECORDING = process.env.VOTEX_RECORDING
  || path.join(RECORDINGS, "cihaz-ble-20261115-161539-102.bin");
const WINDOWS = [REPLAY_LEDGER_RETRACT_PASSES, 24, 48];

function profile() {
  const settings = JSON.parse(fs.readFileSync(SETTINGS, "utf8"));
  const entries = Object.values(settings.deviceProfiles || {});
  const found = entries.find((p) => p?.roles?.x_pos && p?.roles?.y_pos && p?.roles?.bx);
  return found ? { roles: found.roles, unit: found.unit || "" } : null;
}

function readMeta(file) {
  const meta = file.replace(/\.bin$/i, ".meta.json");
  return fs.existsSync(meta) ? JSON.parse(fs.readFileSync(meta, "utf8")) : {};
}

function runFrames({ slices, frame, gridRes, origin = null, window }) {
  const detectionLedger = createDetectionLedger();
  const radarLedger = createRadarDepthLedger();
  const rows = [];
  for (let index = 0; index < slices.length; index += 1) {
    const slice = slices[index];
    if (!slice.length) continue;
    const grid = buildDataGrid({ points: slice, frame, gridRes, origin });
    const analysis = analyzeLiveCells({
      cells: grid.cells,
      frame,
      gridRes: grid.gridRes,
      ledger: detectionLedger,
      ledgerRetractPasses: window,
    });
    const radar = updateRadarDepthLedger(radarLedger, depthCellsFromAnalysis(analysis), {
      smoothing: 0.35,
      retractPasses: window,
    });
    const cloud = buildDepthCloudData({
      depthCells: radar.cells,
      frame,
      center: { xM: frame.widthM / 2, yM: frame.lengthM / 2 },
    });
    const visible = cloud.intensities.reduce(
      (n, intensity, i) => (intensity >= 0.22 && cloud.fades[i] > 0 && -cloud.positions[i * 3 + 1] > 0.05 ? n + 1 : n),
      0,
    );
    const depths = Array.from({ length: cloud.count }, (_, i) => -cloud.positions[i * 3 + 1]);
    rows.push({
      frame: index + 1,
      cells: grid.cells.length,
      radarCells: radar.cells.length,
      visible,
      stale: radar.kept,
      added: radar.added,
      refreshed: radar.refreshed,
      retracted: radar.retracted,
      depthSpanM: depths.length ? Number((Math.max(...depths) - Math.min(...depths)).toFixed(6)) : 0,
    });
  }
  const totalRetracted = rows.reduce((sum, row) => sum + row.retracted, 0);
  return {
    window,
    totalRetracted,
    retractedFrames: rows.filter((row) => row.retracted > 0).map((row) => row.frame),
    minRadarCells: Math.min(...rows.map((row) => row.radarCells)),
    maxRadarCells: Math.max(...rows.map((row) => row.radarCells)),
    minVisible: Math.min(...rows.map((row) => row.visible)),
    maxStale: Math.max(...rows.map((row) => row.stale)),
    minDepthSpanM: Math.min(...rows.map((row) => row.depthSpanM)),
    rows,
  };
}

describe.skipIf(!enabled || !fs.existsSync(RECORDING))("radar izi ömrü — gerçek kayıt ve ince iz", () => {
  it("gerçek kayıtta pencere büyütmesi eko sayısını ve derinliği bozmuyor", () => {
    const meta = readMeta(RECORDING);
    const declared = meta?.cues?.frame || null;
    const saved = profile();
    const decoded = pointsFromRecordingBase64(fs.readFileSync(RECORDING).toString("base64"), {
      fieldRoles: saved?.roles || null,
      unit: saved?.unit || "",
      frame: declared,
    });
    const recording = createRecording({
      points: decoded.points,
      radarPoints: decoded.radarPoints,
      series: decoded.series,
      frame: declared || decoded.areaFrame,
    });
    const frame = recording.plan.frame;
    const slices = [];
    for (let index = 0; index < recording.plan.steps.length; index += 1) {
      recording.playback.index = index;
      const played = recordingPlayed(recording);
      slices.push(recordingRadarSlice(recording, played));
    }
    const variants = WINDOWS.map((window) => runFrames({
      slices,
      frame,
      gridRes: recording.plan.gridRes,
      window,
    }));
    const base = variants[0];
    const report = {
      recording: path.basename(RECORDING),
      frame,
      windows: variants.map(({ rows, ...rest }) => rest),
    };
    console.log(JSON.stringify(report, null, 2));
    expect(base.minRadarCells).toBeGreaterThan(0);
    expect(base.minVisible).toBeGreaterThan(0);
    expect(base.minDepthSpanM).toBeGreaterThan(0);
    for (const variant of variants) {
      expect(variant.minRadarCells).toBe(base.minRadarCells);
      expect(variant.minVisible).toBe(base.minVisible);
    }
  });

  it("ince izde pencere büyütmesi eko sayısını ve derinliği bozmuyor", () => {
    const frame = { widthM: 10.82, lengthM: 1.97 };
    const points = [];
    for (let gy = 0; gy < 12; gy += 1) {
      for (let gx = 0; gx < 72; gx += 1) {
        const x = ((gx + 0.5) / 72) * frame.widthM;
        const y = ((gy + 0.5) / 12) * frame.lengthM;
        const magnetic = 900 * Math.exp(-(((x - 3) ** 2) + ((y - 1) ** 2)) / 0.5)
          + 650 * Math.exp(-(((x - 8) ** 2) + ((y - 1) ** 2)) / 0.5)
          + 30;
        points.push({ x, y, magnetic });
      }
    }
    const total = points.length;
    const slices = [];
    for (let f = 1; f <= 12; f += 1) {
      const upto = Math.max(2, Math.round((total * f) / 12));
      slices.push(points.slice(0, upto));
    }
    const variants = WINDOWS.map((window) => runFrames({
      slices,
      frame,
      gridRes: 48,
      origin: { x: 0, y: 0 },
      window,
    }));
    const base = variants[0];
    console.log(JSON.stringify({
      thin: frame,
      windows: variants.map(({ rows, ...rest }) => rest),
    }, null, 2));
    expect(base.minRadarCells).toBeGreaterThan(0);
    expect(base.minVisible).toBeGreaterThan(0);
    expect(base.minDepthSpanM).toBeGreaterThan(0);
    for (const variant of variants) {
      expect(variant.minRadarCells).toBe(base.minRadarCells);
      expect(variant.minVisible).toBe(base.minVisible);
    }
  });
});
