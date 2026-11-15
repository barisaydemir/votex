/**
 * liveAreaAudit.mjs — GERÇEK kayıtla alan zinciri denetimi.
 *
 * Tek soru: 3B canlı, 2B harita ve radar aynı ölçülen alanı mı gösteriyor?
 * Zincir ÜRETİM modüllerinden kurulur (ikinci formül yok):
 *   kayıt → pointsFromRecordingBase64 → planRecording / planLiveGrid
 *   → buildDataGrid → frameExtent + buildDepthCloudData
 *
 * Kullanım: node scripts/liveAreaAudit.mjs [kayıt.bin]
 * (JSON içe aktaran modüller yüzünden düz node çalışmazsa vitest üzerinden:
 *  VOTEX_LIVE_AREA_AUDIT=1 npx vitest run scripts/liveAreaAudit.test.js)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { planBounds } from "../ui/live/livePlanMap.js";
import { positionTrackFrame, resolveAreaFrame } from "../ui/live/positionFrame.js";
import { buildDepthCloudData, frameExtent } from "../ui/viewer/voxelDepthCloud.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RECORDINGS = path.join(process.env.APPDATA || "", "Votex", "recordings");
const SETTINGS = path.join(process.env.APPDATA || "", "Votex", "settings.json");

export function newestRecording() {
  const all = fs.existsSync(RECORDINGS)
    ? fs.readdirSync(RECORDINGS).filter((n) => n.endsWith(".bin"))
    : [];
  if (!all.length) return null;
  return path.join(
    RECORDINGS,
    all.map((name) => ({ name, t: fs.statSync(path.join(RECORDINGS, name)).mtimeMs }))
      .sort((a, b) => b.t - a.t)[0].name,
  );
}

function savedProfile() {
  try {
    const settings = JSON.parse(fs.readFileSync(SETTINGS, "utf8"));
    const profiles = settings.deviceProfiles || {};
    const key = Object.keys(profiles).find((k) => {
      const roles = profiles[k]?.roles || {};
      return roles.x_pos && roles.y_pos && roles.bx;
    });
    if (!key) return null;
    return { key, roles: profiles[key].roles, unit: profiles[key].unit || "" };
  } catch {
    return null;
  }
}

const round = (n) => Number(Number(n).toFixed(3));

/**
 * @param {string} [recording] — .bin yolu (verilmezse en yeni kayıt)
 * @param {{profile?:{roles:object,unit:string,key?:string}|null}} [options]
 */
export function auditRecording(recording = newestRecording(), options = {}) {
  if (!recording || !fs.existsSync(recording)) {
    throw new Error(`kayıt bulunamadı: ${recording}`);
  }
  const metaPath = recording.replace(/\.bin$/i, ".meta.json");
  const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : {};
  const declared = meta?.cues?.frame || null;
  const profile = options.profile === undefined ? savedProfile() : options.profile;
  const base64 = fs.readFileSync(recording).toString("base64");
  const decoded = pointsFromRecordingBase64(base64, {
    fieldRoles: profile?.roles || null,
    unit: profile?.unit || "",
    frame: declared,
  });
  // CANLI yol: kayıt künyesi YOK — alan konum izinden, ızgara aynı çerçevede.
  const liveDecoded = pointsFromRecordingBase64(base64, {
    fieldRoles: profile?.roles || null,
    unit: profile?.unit || "",
    frame: null,
  });

  const trackFrame = positionTrackFrame(decoded.magneticTrack);
  const live = resolveAreaFrame({
    track: decoded.magneticTrack,
    declared: null,
    preferTrack: true,
  });
  const replayFrame = declared || decoded.areaFrame || null;
  const plan = planRecording({
    points: decoded.points,
    radarPoints: decoded.radarPoints,
    seriesCount: decoded.series?.count || 0,
    liveFrame: replayFrame,
  });
  const grid = buildDataGrid({
    points: decoded.radarPoints.length ? decoded.radarPoints : decoded.points,
    frame: plan.frame,
    gridRes: plan.gridRes,
  });
  const bounds = planBounds({ frame: plan.frame, origin: grid.stats.origin });
  const depthCells = grid.cells.map((cell) => ({ ...cell, depth: 1 }));
  const extent = frameExtent(plan.frame);
  const cloud = buildDepthCloudData({
    depthCells,
    frame: plan.frame,
    center: grid.stats.origin
      ? { xM: grid.stats.origin.x + plan.frame.widthM / 2, yM: grid.stats.origin.y + plan.frame.lengthM / 2 }
      : null,
  });
  const livePlan = planLiveGrid({
    frame: live.frame,
    points: liveDecoded.radarPoints.length ? liveDecoded.radarPoints : liveDecoded.points,
    originAtZero: true,
  });

  const thinFrame = positionTrackFrame({
    ok: true,
    points: [
      { x: 0, y: 0 },
      { x: 10.72, y: 1.87 },
    ],
  });
  const thinPlan = planLiveGrid({
    frame: thinFrame,
    points: [{ x: 0, y: 0 }, { x: 10.72, y: 1.87 }],
    originAtZero: true,
  });
  const thinPose = frameExtent(thinFrame);
  const thinCloud = buildDepthCloudData({
    depthCells: [{ x: 0.5, y: 0.5, depth: 1, magnetic: 5 }],
    frame: thinFrame,
  });

  const report = {
    recording: path.basename(recording),
    metaDeclaredFrame: declared,
    profile: profile?.key || null,
    unit: profile?.unit || null,
    rows: decoded.messageCount,
    positionNote: decoded.positionNote,
    positionTrackFrame: trackFrame,
    decodedArea: { frame: decoded.areaFrame, source: decoded.areaSource },
    liveArea: live,
    replay: {
      planFrame: plan.frame,
      basis: plan.basis,
      gridRes: plan.gridRes,
      bounds,
      boundsWidthM: bounds ? round(bounds.xMax - bounds.xMin) : null,
      boundsLengthM: bounds ? round(bounds.yMax - bounds.yMin) : null,
    },
    radar: {
      extent: extent
        ? {
          widthM: round(extent.widthM),
          lengthM: round(extent.lengthM),
          centerX: round(extent.centerX),
          centerY: round(extent.centerY),
        }
        : null,
      cloud: { widthM: round(cloud.widthM), lengthM: round(cloud.lengthM), count: cloud.count },
    },
    consistency: {
      replayFrameWidthM: round(plan.frame.widthM),
      planBoundsWidthM: bounds ? round(bounds.xMax - bounds.xMin) : null,
      radarWidthM: extent ? round(extent.widthM) : null,
      cloudWidthM: round(cloud.widthM),
      sameWidth: [plan.frame.widthM, bounds?.xMax - bounds?.xMin, extent?.widthM, cloud.widthM]
        .every((v) => Math.abs(Number(v) - Number(plan.frame.widthM)) < 1e-6),
      sameLength: [plan.frame.lengthM, bounds?.yMax - bounds?.yMin, extent?.lengthM, cloud.lengthM]
        .every((v) => Math.abs(Number(v) - Number(plan.frame.lengthM)) < 1e-6),
    },
    thinTrack: {
      frame: thinFrame,
      planFrame: thinPlan?.frame || null,
      radarExtent: thinPose
        ? {
          widthM: round(thinPose.widthM),
          lengthM: round(thinPose.lengthM),
          centerX: round(thinPose.centerX),
          centerY: round(thinPose.centerY),
        }
        : null,
      cloud: { widthM: round(thinCloud.widthM), lengthM: round(thinCloud.lengthM) },
    },
    livePlanFrame: livePlan
      ? { widthM: round(livePlan.frame.widthM), lengthM: round(livePlan.frame.lengthM) }
      : null,
  };
  return report;
}

const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    const report = auditRecording(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
    console.log(JSON.stringify(report, null, 2));
    const ok = report.consistency.sameWidth && report.consistency.sameLength
      && report.replay.planFrame.widthM === 24
      && report.replay.planFrame.lengthM === 15;
    process.exit(ok ? 0 : 1);
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
