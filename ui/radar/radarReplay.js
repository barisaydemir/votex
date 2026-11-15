/**
 * radarReplay.js — KAYITTAN radar derinlik bulutu (üretim zinciri, kopyasız).
 *
 * Amaç: prob bağlı değilken de gerçek ölçümle radarı görebilmek. Zincir canlı
 * yolun TA KENDİSİDİR — burada ikinci bir derinlik/ızgara kuralı YOK:
 *
 *   kayıt (base64) → `pointsFromRecordingBase64` (cihaz çözücüsü)
 *                  → `createRecording`/`planRecording` (çerçeve + ızgara + adımlar)
 *                  → `buildDataGrid` (hücreler)
 *                  → `analyzeLiveCells` → `depth.depthGrid` (hücre başına derinlik)
 *                  → `depthCellsFromAnalysis` + `buildDepthCloudData` (3B noktalar)
 *
 * DEĞİŞMEZ: bulut nokta sayısı = `depthGrid` hücre sayısıdır (her hücre bir
 * nokta). Test bunu kilitler (`radarReplay.test.js`); ara değer/yoğunlaştırma
 * ekleyen bir değişiklik bu sözleşmeyi kırar.
 */

import { createRecording } from "../live/liveRecording.js";
import { pointsFromRecordingBase64 } from "../live/liveStream.js";
import { recordingDeviceMapping } from "../device/deviceProfile.js";
import { buildDataGrid } from "../hybrid/dataGrid.js";
import { analyzeLiveCells } from "../live/liveAnalysis.js";
import { buildDepthCloudData, depthCellsFromAnalysis } from "../viewer/voxelDepthCloud.js";

/**
 * Ölçüm noktalarından radar derinlik verisi (çizim YOK, saf).
 *
 * @param {{points?:Array, frame?:object|null, gridRes?:number, sensitivity?:number}} options
 * @returns {{built:object, analysis:object, depthCells:Array, cloud:object}}
 */
export function radarDepthFromPoints({
  points = [],
  frame = null,
  gridRes = 0,
  sensitivity,
  // Tespit defteri (oynatma kare kare): verilirse aynı nesne turlar arasında
  // korunur — kare başına kaybolma olmaz.
  ledger = null,
  origin = null,
} = {}) {
  const list = Array.isArray(points) ? points : [];
  const built = buildDataGrid({ points: list, frame, gridRes, origin });
  const analysis = analyzeLiveCells({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    ledger,
    origin,
    ...(Number.isFinite(Number(sensitivity)) ? { sensitivity: Number(sensitivity) } : {}),
  });
  const depthCells = depthCellsFromAnalysis(analysis);
  const cloud = buildDepthCloudData({ depthCells, frame: built.frame });
  // Sözleşme: radar çıktısındaki depthGrid = ÇİZİLEN ölçülmüş hücreler.
  // `analyzeLiveCells` tespit için tüm hücreleri taşır; radar yalnız
  // `depthMeasured` olanları yayınlar.
  const measuredAnalysis = {
    ...analysis,
    depth: analysis?.depth
      ? { ...analysis.depth, depthGrid: depthCells, stats: { ...analysis.depth.stats, totalCells: depthCells.length } }
      : analysis?.depth,
  };
  return { built, analysis: measuredAnalysis, depthCells, cloud };
}

/**
 * Kayıt dosyasından radar derinlik verisi.
 *
 * @param {{readRecording:Function, path:string, savedRoles?:object,
 *   savedProfiles?:object}} input — `readRecording` üretim okuyucusudur (Rust
 *   `load_session_recording`); test kendi okuyucusunu verir. `savedRoles`/
 *   `savedProfiles` ortamın kayıtlı eşlemeleridir (çözüm `loadLiveRecording`
 *   ile AYNI `recordingDeviceMapping` kararından geçer).
 * @returns {Promise<{ok:boolean, reason?:string, fileName:string, points:number,
 *   depthGridCount:number, cloudCount:number, built?:object, analysis?:object,
 *   recording?:object, cloud?:object, depthCells?:Array}>}
 */
export async function radarDepthFromRecording({
  readRecording,
  path,
  savedRoles = {},
  savedProfiles = {},
} = {}) {
  const target = String(path || "").trim();
  const empty = (reason, extra = {}) => ({
    ok: false,
    reason,
    fileName: extra.fileName || target,
    points: 0,
    depthGridCount: 0,
    cloudCount: 0,
    ...extra,
  });
  if (!target) return empty("kayıt yolu boş");
  if (typeof readRecording !== "function") return empty("kayıt okuyucu yok");

  let file;
  try {
    file = await readRecording(target);
  } catch (err) {
    return empty(err instanceof Error ? err.message : String(err));
  }
  if (!file?.base64) return empty("kayıt okunamadı (boş dosya)");

  const fileName = file.fileName || target;
  // Çözüm `loadLiveRecording` ile AYNI kapıdan geçer: ilk çözüm sütun adlarını
  // öğrenmek için eşlemesiz koşar, sonra `recordingDeviceMapping` (kayıt
  // künyesi → cihaz profili → kayıtlı roller → hazır 12 kanal profili) seçer.
  const positionCues = {
    anchors: file.anchors || null,
    measurements: file.measurements || null,
    frame: file.frame || null,
  };
  const probe = pointsFromRecordingBase64(file.base64, positionCues);
  const mapping = recordingDeviceMapping({
    transport: file.transport || "",
    port: file.port || "",
    columns: probe.columns,
    savedRoles,
    savedProfiles,
    recordedRoles: file.fieldRoles || null,
    recordedUnit: file.unit || "",
    recordedKey: file.mappingKey || "",
  });
  const mapped = Object.keys(mapping.roles || {}).length > 0;
  const decoded = mapped
    ? pointsFromRecordingBase64(file.base64, {
      ...positionCues,
      fieldRoles: mapping.roles,
      unit: mapping.unit,
    })
    : probe;
  const points = Array.isArray(decoded?.points) ? decoded.points : [];
  // KONUM YOKSA RADAR YOK DEĞİLDİR: gerçek kayıtların tamamı konum kapısından
  // reddediliyor. Tarama sırası ızgarası (`decoded.radarPoints`) derinlik
  // motoruna girer; `points` alanı BOŞ kalır (konum iddiası doğmaz).
  const radarPoints = Array.isArray(decoded?.radarPoints) ? decoded.radarPoints : [];
  if (points.length === 0 && radarPoints.length === 0) {
    return empty(decoded?.positionNote || "kayıtta konum noktası yok", { fileName });
  }

  const recording = createRecording({
    file,
    path: target,
    points,
    radarPoints,
    magneticTrack: decoded.magneticTrack || null,
    series: decoded.series || null,
    shot: decoded.shot || null,
    roles: { ...mapping, applied: !!decoded.rolesApplied, columnCount: decoded.columns.length },
  });
  const geometry = recording.points.length > 0 ? recording.points : recording.radarPoints;
  const replay = radarDepthFromPoints({
    points: geometry,
    frame: recording.plan?.frame ?? file.frame ?? null,
    gridRes: recording.plan?.gridRes ?? 0,
  });
  const depthGridCount = replay.analysis?.depth?.depthGrid?.length ?? 0;
  return {
    ok: true,
    reason: "",
    fileName,
    points: recording.points.length,
    radarPoints: recording.radarPoints.length,
    positionPoints: recording.points.length,
    depthGridCount,
    cloudCount: replay.cloud.count,
    built: replay.built,
    analysis: replay.analysis,
    recording,
    cloud: replay.cloud,
    depthCells: replay.depthCells,
  };
}
