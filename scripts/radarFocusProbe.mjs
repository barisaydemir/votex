#!/usr/bin/env node
/**
 * radarFocusProbe.mjs — RADAR KİPİNDE "HEDEFE KİLİTLİ ÇEKİM" ÖNCE/SONRA ÖLÇÜMÜ.
 *
 * Soru (operatör, 2026-11-10): radar kipindeki çekim hedefe değil sahaya
 * odaklanıyor; kadraj ölçülen tespite kilitlenmeli. "Daha iyi görünüyor" bir
 * ölçüm değildir: bu sonda AYNI kayıt için hedefin EKRANDAKİ payını iki kamera
 * pozuyla ölçer.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci kural yok):
 *   kayıt → noktalar (`pointsFromRecordingBase64` / adım ızgarası)
 *         → canlı pencere (`liveFrameFromBounds`) + `buildDataGrid`
 *         → `analyzeLiveCells` (tespitler)
 *         → `updateLiveScene` (radar kipi: zemin + disk + prob) ve
 *           `showLiveStructures` (ölçülen gövdeler)
 *         → ÖNCE: `frameLiveScene` (içerik kadrajı — bugünkü davranış)
 *         → SONRA: `flyCameraPose` (hedef kilit pozu; `flyCameraTo` ile aynı kural)
 *
 * ÖLÇÜLEN: hedef gövdenin dikey kadraj payı — gövdenin 8 köşesi kameraya
 * yansıtılır, NDC düşey açıklığının yarısı (ekran yüksekliğinin payı). Kamera
 * mesafeleri de yazılır. Hedef = `radarFocusTarget` (en güçlü ÖLÇÜLMÜŞ genlik).
 *
 * SINIR: kayıtlar gerçek, ama "hedef" operatörün doğruladığı nesne değildir —
 * tespit listesinin en güçlü üyesidir. Pay, geometrik izdüşümdür (nesne
 * görünürlüğü/örtülme hesabı yok). Ölçüm eşik/aralık DEĞİŞTİRMEZ.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_RADAR_FOCUS_AUDIT=1 npx vitest run scripts/radarFocusProbe.test.js
 * Çıktı: reports/canli-sinyal/radar-odak.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as THREE from "three";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { PROBE_VIEW_MODES } from "../ui/live/probeRadarView.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { FOCUS_DEFAULT_FOV_DEG } from "../ui/live/liveFocusCamera.js";
import {
  framingShare,
  radarDiskRadiusM,
  radarFocusTarget,
  radarLockApplies,
} from "../ui/live/liveRadarFocus.js";
import {
  focusLiveStructures,
  frameLiveScene,
  showLiveStructures,
  updateLiveScene,
} from "../ui/live/liveScene.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { flyCameraPose } from "../ui/viewer/labels.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "canli-sinyal", "radar-odak.md");

/** Ölçümde kullanılan dikey görüş açısı (kamera fov'u okunamazsa `liveFocusCamera` varsayılanı). */
export const PROBE_FOV_DEG = FOCUS_DEFAULT_FOV_DEG;

/** Ölçüm görüntü oranı (panel tuvaliyle aynı aile; pay dikey olduğu için sonucu değiştirmez). */
export const PROBE_ASPECT = 16 / 9;

const round = (value, digits = 3) =>
  (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

/**
 * Kaydı üretim okuyucusuyla noktalara çevir.
 *
 * @param {string} file
 * @param {{fieldRoles?:object, unit?:string}|null} roles
 * @returns {{source:string, points:Array, error:string|null}}
 */
export function loadRecordingPoints(file, roles) {
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  if (positional.points?.length) {
    return { source: "points", points: positional.points, error: null };
  }
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  if (!cols) return { source: "step-grid", points: [], error: "alan sütunları çözülemedi" };
  const grid = stepGridPoints({
    rows: collected.rows,
    stepIndex: findStepColumn(collected.rows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
  });
  if (!grid.ok) return { source: "step-grid", points: [], error: grid.note || "ızgara kurulamadı" };
  return { source: "step-grid", points: grid.points, error: null };
}

/**
 * Gövdelerin dikey/yatay kadraj payı — GERÇEK izdüşüm (NDC).
 *
 * @param {Array} meshes
 * @param {THREE.PerspectiveCamera} camera
 * @returns {{vertical:number|null, horizontal:number|null, corners:number}}
 */
export function projectShare(meshes, camera) {
  const list = Array.isArray(meshes) ? meshes : [];
  if (!camera || list.length === 0) return { vertical: null, horizontal: null, corners: 0 };
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let projected = 0;
  for (const mesh of list) {
    const box = new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty()) continue;
    for (let i = 0; i < 8; i += 1) {
      const corner = new THREE.Vector3(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      );
      corner.project(camera);
      if (!Number.isFinite(corner.x) || corner.z > 1) continue;
      projected += 1;
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }
  }
  if (projected === 0) return { vertical: null, horizontal: null, corners: 0 };
  return {
    // NDC açıklığı 2 birim = ekranın tamamı; pay = açıklık / 2.
    vertical: (maxY - minY) / 2,
    horizontal: (maxX - minX) / 2,
    corners: projected,
  };
}

/** Sahneyi radar kipinde kur (üretim çizimi) ve ölçüm kamerasını hazırla. */
function buildRadarStage({ cells, frame, gridRes, detections, bodies }) {
  const scene = new THREE.Scene();
  updateLiveScene(scene, {
    cells,
    frame,
    gridRes,
    viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
    probeOrientation: { gravity: [0, 0, 1040], headingDeg: 0, magneticNorm: 0, depthM: null },
  });
  // Gövdeler ÜRETİM çizimiyle: hedef gövdenin kutusu ölçülen ayak izinden gelir.
  showLiveStructures(scene, detections, { bodies });
  const camera = new THREE.PerspectiveCamera(PROBE_FOV_DEG, PROBE_ASPECT, 0.01, 5000);
  camera.updateProjectionMatrix();
  return { scene, camera };
}

/**
 * Tek kaydın ölçümü: önce (içerik kadrajı) → sonra (hedef kilidi).
 *
 * @param {string} file
 * @param {{fieldRoles?:object, unit?:string}|null} roles
 * @param {{sensitivity?:number}} [options]
 */
export function measureRecording(file, roles, { sensitivity = 50 } = {}) {
  const name = path.basename(file);
  const loaded = loadRecordingPoints(file, roles);
  if (loaded.error) return { name, ok: false, reason: loaded.error };
  const window = liveFrameFromBounds(dataPointBounds(loaded.points));
  if (!window?.frame) return { name, ok: false, reason: "pencere kurulamadı" };
  const built = buildDataGrid({ points: loaded.points, frame: window.frame, gridRes: 0 });
  const analysis = analyzeLiveCells({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    sensitivity,
  });
  const target = radarFocusTarget(analysis.detections);
  if (!target) {
    return {
      name,
      source: loaded.source,
      ok: false,
      reason: "ölçülmüş kutu taşıyan tespit yok",
      diskRadiusM: round(radarDiskRadiusM(built.frame), 2),
      detections: analysis.detections.length,
    };
  }
  const { scene, camera } = buildRadarStage({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    detections: analysis.detections,
    bodies: analysis.bodies || [],
  });
  const hit = focusLiveStructures(scene, [target.detection]);
  if (!hit) return { name, ok: false, reason: "hedef gövdesi sahnede yok" };
  // ÖNCE: bugünkü davranış — içerik kadrajı (üretim `liveFraming`).
  const framed = frameLiveScene(scene, camera, null);
  const beforeShare = projectShare(hit.meshes, camera);
  const beforeDistance = camera.position.distanceTo(hit.position);
  // SONRA: hedef kilit pozu (üretim `flyCameraPose` = `flyCameraTo` kuralı).
  // PANEL KAPISI AYNEN KOŞAR: kilit yalnız kamera yaklaşıyorsa uygulanır.
  const pose = flyCameraPose(hit.position, hit.radiusM);
  if (!pose) return { name, ok: false, reason: "kilit pozu kurulamadı" };
  const applied = radarLockApplies({
    lockDistanceM: pose.distanceM,
    currentDistanceM: beforeDistance,
  });
  let afterShare = beforeShare;
  if (applied) {
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    afterShare = projectShare(hit.meshes, camera);
  }
  return {
    name,
    source: loaded.source,
    ok: true,
    points: loaded.points.length,
    cells: built.cells.length,
    detections: analysis.detections.length,
    target: target.detection.type || "tespit",
    targetRadiusM: round(target.radiusM, 2),
    diskRadiusM: round(radarDiskRadiusM(built.frame), 2),
    framed: framed?.fitted === true,
    before: { vertical: round(beforeShare.vertical), horizontal: round(beforeShare.horizontal) },
    after: { vertical: round(afterShare.vertical), horizontal: round(afterShare.horizontal) },
    applied,
    beforeDistanceM: round(beforeDistance, 2),
    afterDistanceM: round(applied ? pose.distanceM : beforeDistance, 2),
    // Model sütunu: analitik küre payı (`framingShare`), ölçümün yerine geçmez.
    afterModel: round(framingShare({ radiusM: hit.radiusM, distanceM: pose.distanceM, fovDeg: PROBE_FOV_DEG })),
  };
}

/** Satır listesinden sağlam özet (medyan). */
export function shareSummary(rows = []) {
  const list = (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.ok === true)
    .map((row) => ({
      before: Number(row?.before?.vertical),
      after: Number(row?.after?.vertical),
    }))
    .filter((row) => Number.isFinite(row.before) && Number.isFinite(row.after));
  if (list.length === 0) return { count: 0, before: null, after: null, ratio: null };
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const before = median(list.map((r) => r.before));
  const after = median(list.map((r) => r.after));
  return {
    count: list.length,
    before: round(before),
    after: round(after),
    ratio: before > 0 ? round(after / before, 1) : null,
  };
}

const pct = (value) => (Number.isFinite(value) ? `${(value * 100).toFixed(1)} %` : "—");
const meters = (value) => (Number.isFinite(value) ? `${value.toFixed(2)} m` : "—");

/** Rapor metni — YALNIZ ölçülen satırlardan. */
export function buildReport({ rows = [], recordDir = "" } = {}) {
  const ok = rows.filter((row) => row?.ok === true);
  const summary = shareSummary(rows);
  const lines = [];
  lines.push("# Radar kipi — hedefe kilitli çekim (önce/sonra)");
  lines.push("");
  lines.push("Tarih: 10 Kasım 2026 · Durum: ölçüldü (gerçek kayıtlar, üretim zinciri)");
  lines.push("");
  lines.push("Ölçülen: hedef gövdenin **dikey kadraj payı** (ekran yüksekliğinin oranı).");
  lines.push("ÖNCE = bugünkü içerik kadrajı (`frameLiveScene`); SONRA = hedef kilit pozu");
  lines.push("(`flyCameraPose`, `flyCameraTo` ile aynı kural). Hedef `radarFocusTarget`:");
  lines.push("en güçlü ÖLÇÜLMÜŞ genlikli, ölçülmüş kutusu olan tespit.");
  lines.push("");
  if (recordDir) {
    lines.push(`Kayıt klasörü: \`${recordDir}\``);
    lines.push("");
  }
  lines.push("| kayıt | tespit | hedef | disk yarıçapı | önce pay | sonra pay | önce mesafe | sonra mesafe | kilit |");
  lines.push("|---|---|---|---|---|---|---|---|---|");
  for (const row of rows) {
    if (row?.ok !== true) {
      lines.push(`| ${row?.name || "—"} | ${row?.detections ?? "—"} | — | ${meters(row?.diskRadiusM)} | ölçülemedi: ${row?.reason || "hedef yok"} | — | — | — | — |`);
      continue;
    }
    lines.push(
      `| ${row.name} | ${row.detections} | ${row.target} · r ${meters(row.targetRadiusM)} | ${meters(row.diskRadiusM)}`
      + ` | ${pct(row.before?.vertical)} | ${pct(row.after?.vertical)}`
      + ` | ${meters(row.beforeDistanceM)} | ${meters(row.afterDistanceM)}`
      + ` | ${row.applied === true ? "uygulandı" : "atlandı (uzaklaşırdı)"} |`,
    );
  }
  lines.push("");
  lines.push(
    summary.count === 0
      ? "Özet: ölçülemedi — hiçbir kayıtta ölçülmüş kutu taşıyan tespit yok (uydurma satır yazılmaz)."
      : `Özet (${summary.count} kayıt): medyan pay ${pct(summary.before)} → ${pct(summary.after)}`
        + (summary.ratio === null ? "" : ` · ${summary.ratio}×`) + ".",
  );
  lines.push("");
  lines.push("## Hüküm");
  lines.push("");
  if (ok.length === 0) {
    lines.push("- Ölçüm yok: hedef kilitlenmedi (kayıt yok ya da tespitlerde ölçülmüş kutu yok).");
  } else if (summary.after > summary.before) {
    lines.push(`- Hedef kilidi kadraj payını ${pct(summary.before)} → ${pct(summary.after)} çıkarıyor (medyan).`);
    lines.push("- Bu bir GEOMETRİK izdüşüm ölçümüdür: nesnenin görünürlüğü/örtülmesi ölçülmedi.");
  } else {
    lines.push(`- Hedef kilidi payı ARTIRMADI (${pct(summary.before)} → ${pct(summary.after)}); kural bu veriyle gerekçelenmedi.`);
  }
  lines.push("");
  lines.push("## Sınırlar");
  lines.push("");
  lines.push("- \"Hedef\" = tespit listesinin en güçlü üyesi; operatörün doğruladığı nesne değil.");
  lines.push("- `flyCameraDistance` tabanı 4 m'dir: küçük hedefte kamera en yakın 9,6 m'ye iner —");
  lines.push("  pay bu tabanla sınırlıdır (kural değiştirilmedi, ölçüldü).");
  lines.push("- Ölçüm eşik/hassasiyet DEĞİŞTİRMEZ; yalnız iki kamera pozunun payını karşılaştırır.");
  lines.push("");
  return `${lines.join("\n")}\n`;
}

/** Raporu yaz (sonda koşumunun tek yan etkisi). */
export function writeReport(options = {}) {
  const text = buildReport(options);
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeSectionsReport({ reportPath: REPORT_PATH, jsonPath: String(REPORT_PATH).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
  return REPORT_PATH;
}

/** Ölçümü koş, raporu yaz. Dönüş özet ÖLÇÜMDÜR (hüküm değil). */
export function runRadarFocusProbe({ limit: limitArg = null, dir: dirArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_RADAR_FOCUS_LIMIT ?? 3) || 3);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (files.length === 0) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null, rows: [] };
  const rows = files.map((file) => {
    try {
      return measureRecording(file, roles);
    } catch (error) {
      return { name: path.basename(file), ok: false, reason: `koşum hatası: ${error?.message || error}` };
    }
  });
  const reportPath = writeReport({ rows, recordDir: dir });
  return { files: files.length, rows, summary: shareSummary(rows), reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/radar-odak.md",
];
