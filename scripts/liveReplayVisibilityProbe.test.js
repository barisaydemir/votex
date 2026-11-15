/**
 * CANLI OYNATMA GÖRÜNÜRLÜK SONDASI (opt-in):
 * `VOTEX_LIVE_VISIBILITY_AUDIT=1 npx vitest run scripts/liveReplayVisibilityProbe.test.js`
 *
 * Gerçek kaydı ÜRETİM oynatma dilimleriyle koşar; her karede:
 *   yüzey hücresi · analiz tespiti · derinlik hücresi · radar noktası ·
 *   shader eşiğini geçen görünür nokta sayısı
 * yazar. Eşik/derinlik kopyalanmaz; üretim modülleri okunur.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { createRecording, recordingPlayed, recordingRadarSlice } from "../ui/live/liveRecording.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import {
  REPLAY_LEDGER_RETRACT_PASSES,
  createDetectionLedger,
} from "../ui/live/liveDetectionLedger.js";
import {
  createRadarDepthLedger,
  updateRadarDepthLedger,
  REPLAY_RADAR_DEPTH_RETENTION_PASSES,
} from "../ui/live/radarDepthLedger.js";
import { buildDepthCloudData, depthCellsFromAnalysis, depthColor } from "../ui/viewer/voxelDepthCloud.js";

const enabled = process.env.VOTEX_LIVE_VISIBILITY_AUDIT === "1";
const RECORDINGS = path.join(process.env.APPDATA || "", "Votex", "recordings");
const SETTINGS = path.join(process.env.APPDATA || "", "Votex", "settings.json");
const RECORDING = process.env.VOTEX_RECORDING
  || path.join(RECORDINGS, "cihaz-ble-20261115-161539-102.bin");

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

describe.skipIf(!enabled || !fs.existsSync(RECORDING))("gerçek kayıt — oynatma görünürlüğü", () => {
  it("ardışık karelerde yüzey, tespit ve radar noktaları sıfıra düşmez", () => {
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
    const detectionLedger = createDetectionLedger();
    const radarLedger = createRadarDepthLedger();
    const steps = recording.plan.steps;
    const rows = [];

    for (let index = 0; index < steps.length; index += 1) {
      recording.playback.index = index;
      const played = recordingPlayed(recording);
      const slice = recordingRadarSlice(recording, played);
      if (!slice.length) continue;
      const grid = buildDataGrid({
        points: slice,
        frame,
        gridRes: recording.plan.gridRes,
        origin: null,
      });
      const analysis = analyzeLiveCells({
        cells: grid.cells,
        frame,
        gridRes: grid.gridRes,
        ledger: detectionLedger,
        ledgerRetractPasses: REPLAY_LEDGER_RETRACT_PASSES,
      });
      const radar = updateRadarDepthLedger(radarLedger, depthCellsFromAnalysis(analysis), {
        smoothing: 0.35,
        retractPasses: REPLAY_RADAR_DEPTH_RETENTION_PASSES,
      });
      const cloud = buildDepthCloudData({
        depthCells: radar.cells,
        frame,
        center: { xM: frame.widthM / 2, yM: frame.lengthM / 2 },
      });
      const threshold = 0.22; // varsayılan slader eşiği
      const visible = cloud.intensities.reduce(
        (n, intensity, i) => (intensity >= threshold && cloud.fades[i] > 0 && -cloud.positions[i * 3 + 1] > 0.05 ? n + 1 : n),
        0,
      );
      const depths = Array.from({ length: cloud.count }, (_, i) => -cloud.positions[i * 3 + 1]);
      rows.push({
        index,
        played,
        cells: grid.cells.length,
        detections: analysis.detections.length,
        depthCells: analysis.depth?.depthGrid?.length || 0,
        radarCells: radar.cells.length,
        stats: { added: radar.added, refreshed: radar.refreshed, kept: radar.kept, retracted: radar.retracted },
        cloud: cloud.count,
        visible,
        peakDepthM: Number(cloud.peakDepthM || 0),
        depthSpanM: depths.length ? Math.max(...depths) - Math.min(...depths) : 0,
      });
    }

    console.log(JSON.stringify({
      recording: path.basename(RECORDING),
      frame,
      steps: steps.length,
      rows,
      minima: {
        cells: Math.min(...rows.map((r) => r.cells)),
        detections: Math.min(...rows.map((r) => r.detections)),
        radarCells: Math.min(...rows.map((r) => r.radarCells)),
        cloud: Math.min(...rows.map((r) => r.cloud)),
        visible: Math.min(...rows.map((r) => r.visible)),
        depthSpanM: Math.min(...rows.map((r) => r.depthSpanM)),
      },
    }, null, 2));

    expect(rows.length).toBeGreaterThan(2);
    expect(rows.every((r) => r.cells > 0)).toBe(true);
    expect(rows.every((r) => r.cloud > 0)).toBe(true);
    expect(rows.every((r) => r.visible > 0)).toBe(true);
    expect(rows.every((r) => r.peakDepthM > 0)).toBe(true);
    expect(rows.every((r) => r.depthSpanM > 0)).toBe(true);
    // Derinlik ipucu renk bandı: sığ ve derin AYNI renge çakılı değil.
    expect(depthColor(0.5)).not.toEqual(depthColor(2.5));
  });

  it("ince iz (10,82 × 1,97 m) karelerinde de nokta/eko sıfıra düşmez", () => {
    const frame = { widthM: 10.82, lengthM: 1.97 };
    // İnce çerçevede gerçek tarama gibi iki ölçülmüş tepe (Gauss) üretilir;
    // hücre koordinatları çerçevenin 0…w yerel uzayındadır.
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
    const detectionLedger = createDetectionLedger();
    const radarLedger = createRadarDepthLedger();
    const frames = [];
    const total = points.length;
    for (let f = 1; f <= 12; f += 1) {
      const upto = Math.max(2, Math.round((total * f) / 12));
      const slice = points.slice(0, upto);
      const data = buildDataGrid({ points: slice, frame, gridRes: 48, origin: { x: 0, y: 0 } });
      const analysis = analyzeLiveCells({
        cells: data.cells,
        frame,
        gridRes: data.gridRes,
        ledger: detectionLedger,
        ledgerRetractPasses: REPLAY_LEDGER_RETRACT_PASSES,
      });
      const radar = updateRadarDepthLedger(radarLedger, depthCellsFromAnalysis(analysis), {
        smoothing: 0.35,
        retractPasses: REPLAY_RADAR_DEPTH_RETENTION_PASSES,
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
      frames.push({ f, cells: data.cells.length, radarCells: radar.cells.length, cloud: cloud.count, visible, peakDepthM: cloud.peakDepthM });
    }
    console.log(JSON.stringify({ thin: frame, frames }, null, 2));
    expect(frames.every((r) => r.cells > 0)).toBe(true);
    expect(frames.every((r) => r.cloud > 0 && r.visible > 0)).toBe(true);
    expect(frames.every((r) => r.peakDepthM > 0)).toBe(true);
  });
});
