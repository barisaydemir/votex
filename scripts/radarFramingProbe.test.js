/**
 * radarFramingProbe.test.js — 3D RADAR sekmesi cihazı ve objeleri AYNI kadrajda
 * gösteriyor mu? (opt-in ölçüm)
 *
 * Koşum:
 *   VOTEX_RADAR_FRAMING_AUDIT=1 npx vitest run scripts/radarFramingProbe.test.js
 *
 * Yöntem: gerçek kayıt → üretim analizi (`analyzeRecording`) → 3B RADAR'ın
 * ÇİZDİĞİ içerik (derinlik bulutu, tespit ayak izi köşeleri, konum izi) →
 * ÜRETİM kamera pozu (`voxelRadarController.radarDataPose`) → gerçek projeksiyon
 * (`THREE.Vector3.project`). Ölçüt: `|NDC.x| ≤ 1`, `|NDC.y| ≤ 1`, `0 ≤ z ≤ 1`.
 *
 * İkinci kamera/kadraj kuralı YOKTUR: poz üretim fonksiyonundan gelir.
 */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { recordingTrackOf } from "../ui/recording/recordingRange.js";
import { radarDataPose } from "../ui/ui/voxelRadarController.js";
import { depthCellsFromAnalysis } from "../ui/viewer/voxelDepthCloud.js";
import { buildDepthCloudData, buildAnomalyOutlines, buildAnomalyPoints, frameExtent } from "../ui/viewer/voxelDepthCloud.js";
import { buildVoxelPositionTrack } from "../ui/viewer/voxelPositionTrack.js";

const AUDIT = process.env.VOTEX_RADAR_FRAMING_AUDIT === "1";
const DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const LIMIT = Math.max(1, Number(process.env.VOTEX_RADAR_FRAMING_LIMIT) || 3);
const ASPECT = 513 / 363;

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

function projectStats(camera, points) {
  const ndc = [];
  for (const p of points) {
    const v = new THREE.Vector3(p.x, p.y ?? 0, p.z).project(camera);
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) continue;
    ndc.push({ x: v.x, y: v.y, z: v.z, inView: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= 0 && v.z <= 1 });
  }
  const inside = ndc.filter((n) => n.inView).length;
  const maxAbsX = ndc.reduce((m, n) => Math.max(m, Math.abs(n.x)), 0);
  const maxAbsY = ndc.reduce((m, n) => Math.max(m, Math.abs(n.y)), 0);
  return {
    total: ndc.length,
    inside,
    insidePct: ndc.length ? Math.round((inside / ndc.length) * 100) : 0,
    maxAbsX: Number(maxAbsX.toFixed(3)),
    maxAbsY: Number(maxAbsY.toFixed(3)),
  };
}

function triplesToPoints(positions) {
  const out = [];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    out.push({ x: positions[i], y: positions[i + 1], z: positions[i + 2] });
  }
  return out;
}

/** 3B RADAR'ın ÇİZDİĞİ içerik: derinlik bulutu + tespit kutuları + konum izi. */
function radarContent(res) {
  const frame = res.built?.frame || null;
  const extent = frameExtent(frame);
  const depthCells = depthCellsFromAnalysis(res.analysis);
  const center = extent ? { xM: extent.centerX, yM: extent.centerY } : null;
  const cloud = buildDepthCloudData({ depthCells, frame, center, extent });
  const anomalies = (res.analysis?.detections || []).filter((det) => det && det.depthKnown !== false);
  const outline = buildAnomalyOutlines(anomalies);
  const points = buildAnomalyPoints(anomalies);
  const track = recordingTrackOf(res.recording, res.built, { scale: res.rangeScale })
    .map((p) => ({ x: p.x, y: p.z }));
  const last = track[track.length - 1] || null;
  const trackGeo = buildVoxelPositionTrack({
    ok: true,
    mode: "probe",
    points: track,
    position: last ? { x: last.x, y: last.y } : null,
  });
  return {
    frame,
    depthCells,
    rawTrack: { ok: true, mode: "probe", points: track, position: last },
    anomalies,
    cloudPoints: triplesToPoints(cloud.positions),
    outlinePoints: triplesToPoints(outline.positions),
    anomalyPoints: triplesToPoints(points.positions),
    trackPoints: trackGeo.points,
    trackMarker: trackGeo.marker ? [trackGeo.marker] : [],
    peakDepthM: cloud.peakDepthM,
    extent,
  };
}

(AUDIT ? describe : describe.skip)("3B RADAR kadraj kapsaması (opt-in)", () => {
  it("derinlik hücreleri, tespitler ve cihaz izi aynı kadrajda mı?", async () => {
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
      const content = radarContent(res);
      const fit = radarDataPose(content.depthCells, content.frame, res.analysis?.depthUnit || "m", {
        track: content.rawTrack,
        anomalies: content.anomalies,
        fovDeg: 45,
        aspect: ASPECT,
      });
      expect(fit).not.toBeNull();
      const camera = new THREE.PerspectiveCamera(45, ASPECT, 0.1, 5000);
      camera.position.set(...fit.pose.position);
      camera.lookAt(...fit.pose.target);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();
      const levels = {
        cells: projectStats(camera, content.cloudPoints),
        anomalyCenters: projectStats(camera, content.anomalyPoints),
        anomalyOutlines: projectStats(camera, content.outlinePoints),
        track: projectStats(camera, content.trackPoints),
        marker: projectStats(camera, content.trackMarker),
      };
      // VERİ SONRADAN GELİRSE: `openVoxelRadarPanel` veri yokken sabit pozu
      // kilitler (`lockRadarCamera`). O poz da aynı içerikle ölçülür.
      const locked = new THREE.PerspectiveCamera(45, ASPECT, 0.1, 5000);
      locked.position.set(22, 16, 24);
      locked.lookAt(0, -6.5, 0);
      locked.updateMatrixWorld(true);
      locked.updateProjectionMatrix();
      const lockedLevels = {
        cells: projectStats(locked, content.cloudPoints),
        anomalyOutlines: projectStats(locked, content.outlinePoints),
        track: projectStats(locked, content.trackPoints),
        marker: projectStats(locked, content.trackMarker),
      };
      console.log(JSON.stringify({
        file: f.name,
        frame: content.frame,
        cells: content.depthCells.length,
        drawnCells: content.cloudPoints.length,
        anomalies: content.anomalyPoints.length,
        trackPoints: content.trackPoints.length,
        pose: fit.pose,
        peakDepthM: Number(Number(content.peakDepthM).toFixed(2)),
        ...levels,
        lockedCamera: lockedLevels,
      }, null, 1));
      // KANIT: çizilen her şey aynı görüş hacminde (cihaz + objeler).
      for (const key of ["cells", "anomalyCenters", "anomalyOutlines", "track", "marker"]) {
        expect(levels[key].inside, `${f.name} · ${key}`).toBe(levels[key].total);
      }
    }
  }, 180000);
});
