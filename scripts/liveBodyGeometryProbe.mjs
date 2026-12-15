#!/usr/bin/env node
/**
 * liveBodyGeometryProbe.mjs — "GÖVDELER NEDEN DAR VE AŞAĞI SARKIYOR?" ÖLÇÜMÜ.
 *
 * Soru (operatör, 2026-11-17): canlı 3B'de bulunan objeler dar ve aşağıya doğru
 * görünüyor. Tahminle eşik/ölçü değiştirilmez: gerçek kayıt üretim zincirinden
 * geçirilir ve HER tespitin ÇİZİLEN gövdesi (üretimin kendi kurucusu
 * `buildStructureMesh`) ölçülür.
 *
 * ÖLÇÜLEN ŞEYLER (her tespit için, çapa = ölçülen derinlik noktası):
 *   - `widthM`/`lengthM` (ÖLÇÜLEN ayak izi — raporda referans),
 *   - gösterim yüksekliği ve gövde kutusunun ÇAPADAN aşağı / yukarı uzanımı,
 *   - `height / kısa kenar` oranı (dar-sütun göstergesi),
 *   - `aşağı uzanım / yükseklik` (1,0 = gövde tamamen çapanın ALTINDA,
 *     0,5 = çapa gövdenin ORTASINDA),
 *   - hücre adımı ve "kaç hücre geniş" (dar tespit payı).
 *
 * Zincir ÜRETİMİN kendisidir: kayıt → `pointsFromRecordingBase64` /
 * `stepGridPoints` (|B|) → `buildDataGrid` → `analyzeLiveCells` →
 * `buildStructureMesh` (gövde) → `THREE.Box3` (ölçü).
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_BODY_GEOMETRY_AUDIT=1 npx vitest run scripts/liveBodyGeometryProbe.test.js
 *   (VOTEX_BODY_LIMIT=3 · VOTEX_RECORD_DIR=… · VOTEX_BODY_JSON=<yol> ile ham
 *    özet yazılır; VOTEX_BODY_BEFORE=<yol> verilirse rapor ÖNCE/SONRA yazar)
 * Çıktı: reports/canli-sinyal/govde-geometrisi.md
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as THREE from "three";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { buildStructureMesh } from "../ui/hybrid/structureMeshes.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { pointsOf, savedRoles } from "./structureMergeThresholdProbe.mjs";
import { recordings } from "./liveSurfaceSplitProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const median = (values) => {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};

/**
 * ÜRETİM gövdesini kur ve ÇAPAYA GÖRE dikey uzanımını ölç.
 *
 * Gövde (0,0,0)da kurulur; çapa orijindir. `minY` negatifse gövde çapanın
 * ALTINA sarkıyor demektir — sahne `mesh.position.y = det.y` yaptığı için bu
 * sayı sahnedeki sarkmayla aynıdır (ikinci bir dönüşüm yok).
 *
 * @param {object} det — `analyzeLiveCells` tespiti
 * @returns {{minY:number, maxY:number, heightM:number, hangBelowAnchorM:number,
 *   riseAboveAnchorM:number}|null}
 */
export function bodyExtent(det) {
  if (!det || typeof det !== "object") return null;
  const material = new THREE.MeshBasicMaterial({ transparent: true });
  const mesh = buildStructureMesh({
    shape: det.shape || "unknown",
    widthM: det.widthM ?? null,
    lengthM: det.lengthM ?? null,
    heightM: det.heightM ?? null,
    material,
    metalClass: det.metalClass ?? null,
    metalSpread: det.metalSpread ?? null,
    independent: det.independent === true,
    x0: det.x0,
    z0: det.z0,
    x1: det.x1,
    z1: det.z1,
  });
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  if (!Number.isFinite(box.min.y) || !Number.isFinite(box.max.y)) return null;
  return {
    minY: box.min.y,
    maxY: box.max.y,
    heightM: box.max.y - box.min.y,
    // Çapa 0: alt kenar negatifse gövde çapanın altında.
    hangBelowAnchorM: Math.max(0, -box.min.y),
    riseAboveAnchorM: Math.max(0, box.max.y),
  };
}

/**
 * Tek tespitin ölçüm satırı.
 * @param {object} det
 * @param {{cellStepM?:number}} [options]
 */
export function bodyGeometryRow(det, { cellStepM = null } = {}) {
  const extent = bodyExtent(det);
  const shortSide = Math.min(Number(det.widthM), Number(det.lengthM));
  const longSide = Math.max(Number(det.widthM), Number(det.lengthM));
  const height = extent?.heightM ?? null;
  return {
    shape: det.shape || "unknown",
    type: det.type || null,
    depthKnown: det.depthKnown === true,
    depth: Number.isFinite(Number(det.depth)) ? round(det.depth, 2) : null,
    widthM: round(det.widthM, 2),
    lengthM: round(det.lengthM, 2),
    cellStepM: round(cellStepM, 3),
    cellsWide: Number.isFinite(shortSide) && cellStepM > 0 ? round(shortSide / cellStepM, 1) : null,
    heightM: round(height, 2),
    hangBelowAnchorM: round(extent?.hangBelowAnchorM, 2),
    riseAboveAnchorM: round(extent?.riseAboveAnchorM, 2),
    // 1,0 = tamamen çapanın altında; 0,5 = çapa ortada.
    hangShareOfHeight: Number.isFinite(height) && height > 0
      ? round((extent?.hangBelowAnchorM ?? 0) / height, 2)
      : null,
    heightOverShort: Number.isFinite(shortSide) && shortSide > 0 && Number.isFinite(height)
      ? round(height / shortSide, 2)
      : null,
    aspect: Number.isFinite(shortSide) && shortSide > 0
      ? round(longSide / shortSide, 2)
      : null,
  };
}

/** Ölçüm satırlarının özeti (medyanlar + paylar). */
export function summariseRows(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const known = list.filter((row) => row.depthKnown);
  const heights = list.map((row) => row.heightM);
  const shorts = list.map((row) => Math.min(row.widthM ?? NaN, row.lengthM ?? NaN));
  const hang = list.map((row) => row.hangBelowAnchorM);
  const heightOverShort = list.map((row) => row.heightOverShort);
  const cellsWide = list.map((row) => row.cellsWide);
  const share = (test) => (list.length ? round(list.filter(test).length / list.length, 3) : null);
  // Şekil başına: tünel/oda gibi mimari biçimlerin payı toplamda kaybolmasın.
  const grouped = {};
  for (const row of list) {
    const key = row.shape || "unknown";
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(row);
  }
  const byShape = {};
  for (const [key, rows] of Object.entries(grouped)) {
    byShape[key] = {
      count: rows.length,
      medianShortM: round(median(rows.map((row) => Math.min(row.widthM ?? NaN, row.lengthM ?? NaN))), 2),
      medianHeightM: round(median(rows.map((row) => row.heightM)), 2),
      medianHangM: round(median(rows.map((row) => row.hangBelowAnchorM)), 2),
      medianHeightOverShort: round(median(rows.map((row) => row.heightOverShort)), 2),
      shareHangingFull: round(rows.filter((row) => row.hangShareOfHeight !== null && row.hangShareOfHeight >= 0.9).length / rows.length, 3),
      shareCentered: round(rows.filter((row) => row.hangShareOfHeight !== null && row.hangShareOfHeight <= 0.6).length / rows.length, 3),
    };
  }
  return {
    count: list.length,
    depthKnown: known.length,
    medianDepthM: round(median(known.map((row) => row.depth)), 2),
    medianShortM: round(median(shorts), 2),
    medianHeightM: round(median(heights), 2),
    medianHangM: round(median(hang), 2),
    medianHeightOverShort: round(median(heightOverShort), 2),
    medianCellsWide: round(median(cellsWide), 1),
    // Gövde tamamen çapanın altında mı (oda/tünel davranışı)?
    shareHangingFull: share((row) => row.hangShareOfHeight !== null && row.hangShareOfHeight >= 0.9),
    // Çapa gövdenin ortasında mı (kutu davranışı)?
    shareCentered: share((row) => row.hangShareOfHeight !== null && row.hangShareOfHeight <= 0.6),
    shareTall25: share((row) => row.heightOverShort !== null && row.heightOverShort > 2.5),
    shareTall4: share((row) => row.heightOverShort !== null && row.heightOverShort > 4),
    shareNarrow2cells: share((row) => row.cellsWide !== null && row.cellsWide < 2),
    byShape,
    shapes: list.reduce((acc, row) => {
      acc[row.shape] = (acc[row.shape] || 0) + 1;
      return acc;
    }, {}),
  };
}

/** Bir kaydı ölç (üretim zinciri). */
export function measureRecording(file, roles) {
  const name = path.basename(file);
  const { path: source, points, positionNote } = pointsOf(file, roles);
  if (!points.length) return { name, source, error: "nokta yok", rows: [] };
  const grid = buildDataGrid({ points, frame: null });
  const frame = grid.frame;
  const gridRes = Math.max(1, Number(grid.gridRes) || 1);
  const cellStepM = frame
    ? ((Number(frame.widthM) + Number(frame.lengthM)) / 2) / gridRes
    : null;
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame,
    gridRes,
    sensitivity: 50,
  });
  const rows = (analysis.detections || []).map((det) => bodyGeometryRow(det, { cellStepM }));
  return {
    name,
    source,
    positionNote: positionNote || "",
    frame: frame ? { widthM: round(frame.widthM, 2), lengthM: round(frame.lengthM, 2) } : null,
    gridRes,
    cellStepM: round(cellStepM, 3),
    rows,
    summary: summariseRows(rows),
  };
}

/**
 * ÖNCE/SONRA yalnız AYNI tespit kümesinde karşılaştırılır: cihaz kayıt
 * dosyasına yazmayı sürdürüyorsa tespit sayısı iki koşum arasında değişir ve
 * tabloyu kirletir. Eşleşmeyen kayıtlar dışlanır (sayısı raporda yazılır).
 */
export function comparableSummaries(before, result) {
  if (!before?.records || !result?.records) return null;
  const after = new Map(result.records.map((record) => [record.name, record]));
  const pairs = before.records.filter((record) => {
    const next = after.get(record.name);
    return next && next.rows.length === record.rows.length;
  });
  if (!pairs.length) return null;
  return {
    count: pairs.length,
    excluded: before.records.length - pairs.length,
    before: summariseRows(pairs.flatMap((record) => record.rows)),
    after: summariseRows(pairs.flatMap((record) => after.get(record.name).rows)),
  };
}

/** Rapor metni (ÖNCE/SONRA varsa karşılaştırma tablosu). */
export function bodyGeometryReport(result, before = null) {
  const lines = [];
  lines.push("# Gövde geometrisi — dar ve aşağı sarkan cisimler (ölçüm)");
  lines.push("");
  lines.push(`- Tarih: ${new Date().toISOString().slice(0, 10)} · kayıt klasörü: \`${result.dir ?? "—"}\``);
  lines.push("- Zincir: kayıt → `pointsFromRecordingBase64` / `stepGridPoints` (|B|) → `buildDataGrid` → `analyzeLiveCells` → `buildStructureMesh` → `Box3` (çapaya göre).");
  lines.push("- Çapa = tespitin ÖLÇÜLEN derinlik noktası (`det.y`). `aşağı uzanım / yükseklik` 1,0 ise gövde tamamen çapanın ALTINDA, 0,5 ise çapa gövdenin ORTASINDA.");
  lines.push("- Ölçülen `widthM`/`lengthM`/`depth` DEĞİŞTİRİLMEZ; yalnız gösterim yüksekliği ve gövdenin çapaya göre konumu düzeltilir.");
  lines.push("");
  if (before) {
    const pair = comparableSummaries(before, result);
    if (pair) {
      lines.push(`## ÖNCE → SONRA (${pair.count} kayıt, aynı tespit kümesi)`);
      if (pair.excluded) lines.push(`- ${pair.excluded} kayıt dışlandı: tespit sayısı koşumlar arasında değişti (dosya hâlâ yazılıyor).`);
    } else {
      lines.push("## ÖNCE → SONRA (tüm kayıtlar)");
    }
    lines.push("");
    lines.push("| Ölçü | ÖNCE | SONRA |");
    lines.push("| --- | --- | --- |");
    const a = pair?.before ?? before.overall;
    const b = pair?.after ?? result.overall;
    const row = (label, key, suffix = "") => lines.push(`| ${label} | ${a?.[key] ?? "—"}${suffix} | ${b?.[key] ?? "—"}${suffix} |`);
    row("tespit", "count");
    row("medyan derinlik (m)", "medianDepthM");
    row("medyan kısa kenar (m)", "medianShortM");
    row("medyan gösterim yüksekliği (m)", "medianHeightM");
    row("medyan aşağı uzanım (m)", "medianHangM");
    row("medyan yükseklik / kısa kenar", "medianHeightOverShort");
    row("tamamen çapanın altında (pay)", "shareHangingFull");
    row("çapa ortada (pay)", "shareCentered");
    row("yükseklik/kısa > 2,5 (pay)", "shareTall25");
    row("yükseklik/kısa > 4 (pay)", "shareTall4");
    row("2 hücreden dar (pay)", "shareNarrow2cells");
    lines.push("");
    // Şekil başına: mimari biçimlerin (tünel/oda) yükseklik ve sarkma payı.
    const keys = [...new Set([...Object.keys(a?.byShape || {}), ...Object.keys(b?.byShape || {})])].sort();
    if (keys.length) {
      lines.push("### Şekil başına");
      lines.push("");
      lines.push("| Şekil | ÖNCE n | ÖNCE h÷kısa | ÖNCE tam altında | SONRA n | SONRA h÷kısa | SONRA tam altında |");
      lines.push("| --- | --- | --- | --- | --- | --- | --- |");
      for (const key of keys) {
        const sa = a?.byShape?.[key] || {};
        const sb = b?.byShape?.[key] || {};
        lines.push(`| ${key} | ${sa.count ?? 0} | ${sa.medianHeightOverShort ?? "—"} | ${sa.shareHangingFull ?? "—"} | ${sb.count ?? 0} | ${sb.medianHeightOverShort ?? "—"} | ${sb.shareHangingFull ?? "—"} |`);
      }
      lines.push("");
    }
  }
  for (const record of result.records) {
    lines.push(`## ${record.name}`);
    if (record.error) {
      lines.push(`- ÖLÇÜLEMEDİ: ${record.error}`);
      lines.push("");
      continue;
    }
    const s = record.summary;
    lines.push(`- Kaynak: ${record.source} · çerçeve ${record.frame?.widthM ?? "—"} × ${record.frame?.lengthM ?? "—"} · ızgara ${record.gridRes} · hücre ${record.cellStepM ?? "—"} m`);
    lines.push(`- **${s.count}** tespit (derinliği ölçülü ${s.depthKnown}) · medyan derinlik **${s.medianDepthM ?? "—"} m** · medyan kısa kenar **${s.medianShortM ?? "—"} m** (≈ **${s.medianCellsWide ?? "—"}** hücre)`);
    lines.push(`- gösterim yüksekliği medyan **${s.medianHeightM ?? "—"} m** · yükseklik/kısa medyan **${s.medianHeightOverShort ?? "—"}** · aşağı uzanım medyan **${s.medianHangM ?? "—"} m**`);
    lines.push(`- tamamen çapanın altında **${s.shareHangingFull ?? "—"}** · çapa ortada **${s.shareCentered ?? "—"}** · yükseklik/kısa > 2,5 **${s.shareTall25 ?? "—"}** · > 4 **${s.shareTall4 ?? "—"}** · 2 hücreden dar **${s.shareNarrow2cells ?? "—"}**`);
    lines.push(`- şekiller: ${Object.entries(s.shapes).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}`);
    const worst = [...record.rows]
      .sort((a, b) => (b.heightOverShort || 0) - (a.heightOverShort || 0))
      .slice(0, 5);
    if (worst.length) {
      lines.push("- en dar/uzun 5: " + worst.map((row) => `${row.shape} ${row.widthM}×${row.lengthM} m · h ${row.heightM} m · h/kısa ${row.heightOverShort} · aşağı ${row.hangBelowAnchorM} m`).join(" · "));
    }
    lines.push("");
  }
  return lines.join("\n");
}

/** Sonda koşumu: gerçek kayıtlar → ölçüm → rapor (+ isteğe bağlı JSON). */
export function runBodyGeometryAudit({ dirArg = null, limit = 3, before = null } = {}) {
  const picked = recordings(dirArg, limit);
  const roles = savedRoles();
  const records = picked.files.map((file) => measureRecording(file, roles));
  const overall = summariseRows(records.flatMap((record) => record.rows));
  const result = { ...picked, roles: roles?.key ?? null, records, overall };
  const text = bodyGeometryReport(result, before);
  const out = path.join(OUT_DIR, "govde-geometrisi.md");
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    writeSectionsReport({ reportPath: out, jsonPath: String(out).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
    result.reportPath = out;
  } catch {
    result.reportPath = null;
  }
  result.text = text;
  const jsonPath = process.env.VOTEX_BODY_JSON;
  if (jsonPath) {
    try {
      fs.writeFileSync(jsonPath, JSON.stringify({ dir: result.dir, records, overall, before }, null, 1), "utf-8");
    } catch {
      // JSON yazılamazsa ölçüm yine metinde.
    }
  }
  return result;
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/govde-geometrisi.md",
];
