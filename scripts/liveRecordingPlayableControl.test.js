/**
 * KAYIT OYNATILABİLİRLİK KONTROLÜ (opt-in):
 * `VOTEX_RECORDING_CONTROL=1 npx vitest run scripts/liveRecordingPlayableControl.test.js`
 *
 * İki gerçek kaydı (eski ve yeni) `loadLiveRecording` ile AYNI çözüm yoluyla
 * açar: pointsFromRecordingBase64 → recordingDeviceMapping → createRecording,
 * sonra Oynat düğmesini açan `recordingHasPlayable` kapısını okur.
 * Eşleme/birim kaydın künyesinden (meta.json) ve kayıtlı ayarlardan gelir.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { createRecording, recordingHasPlayable } from "../ui/live/liveRecording.js";
import { recordingDeviceMapping } from "../ui/device/deviceProfile.js";

const enabled = process.env.VOTEX_RECORDING_CONTROL === "1";
const APPDATA = process.env.APPDATA || "";
const RECORDINGS = path.join(APPDATA, "Votex", "recordings");
const SETTINGS = path.join(APPDATA, "Votex", "settings.json");
const FILES = [
  "cihaz-ble-20261121-133655-811.bin", // eski: Oynat açılmadı
  "cihaz-ble-20261121-140359-439.bin", // yeni: Oynat açıldı
];

function readJson(file, fallback) {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
}

function loadLike(name) {
  const bin = path.join(RECORDINGS, name);
  const file = {
    base64: fs.readFileSync(bin).toString("base64"),
    ...readJson(bin.replace(/\.bin$/i, ".meta.json"), {}),
  };
  const settings = readJson(SETTINGS, {});
  const savedProfiles = settings.deviceProfiles || {};
  const positionCues = {
    anchors: file.cues?.anchors || null,
    measurements: file.cues?.measurements || null,
    frame: file.cues?.frame || null,
    lineLengthM: Number(file.lineLengthM) > 0 ? Number(file.lineLengthM) : null,
  };
  const probe = pointsFromRecordingBase64(file.base64, positionCues);
  const mapping = recordingDeviceMapping({
    transport: file.transport,
    port: file.port,
    columns: probe.columns,
    savedRoles: null,
    savedProfiles,
    recordedRoles: file.fieldRoles || null,
    recordedUnit: file.unit || "",
    recordedKey: file.mappingKey || "",
  });
  const mapped = Object.keys(mapping.roles).length > 0;
  const decoded = mapped
    ? pointsFromRecordingBase64(file.base64, { ...positionCues, fieldRoles: mapping.roles, unit: mapping.unit })
    : probe;
  const recording = createRecording({
    file,
    path: bin,
    points: decoded.points,
    radarPoints: decoded.radarPoints || [],
    magneticTrack: decoded.magneticTrack || null,
    series: decoded.series || null,
    shot: decoded.shot || null,
    axes: decoded.deviceAxes || null,
    roles: { ...mapping, applied: !!decoded.rolesApplied, columnCount: decoded.columns.length },
    liveFrame: file.frame || null,
  });
  return { recording, decoded, mapping };
}

describe.skipIf(!enabled || !APPDATA)("kayıt oynatılabilirlik kontrolü", () => {
  for (const name of FILES) {
    it(`${name} Oynat kapısını açar`, () => {
      if (!fs.existsSync(path.join(RECORDINGS, name))) {
        console.log(`atlandı (dosya yok): ${name}`);
        return;
      }
      const { recording, decoded, mapping } = loadLike(name);
      console.log(JSON.stringify({
        name,
        mapped: Object.keys(mapping.roles).length > 0,
        points: recording.points?.length ?? 0,
        radarPoints: recording.radarPoints?.length ?? 0,
        seriesOk: decoded.series?.ok === true,
        recordingHasPlayable: recordingHasPlayable(recording),
      }, null, 2));
      expect(recordingHasPlayable(recording)).toBe(true);
    });
  }
});
