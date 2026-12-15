#!/usr/bin/env node
/**
 * liveDepthUnitProbe.mjs — DERİNLİK BİRİMİ İDDİASİNİN ÖLÇÜMÜ.
 *
 * Soru (operatör, 2026-11-17): "gerçek kayıtlarda gövdeler hâlâ 6–14 birim
 * aşağıda duruyor ve adım ızgarasında bu derinlik 'm' gibi yazılıp çiziliyor."
 *
 * Ölçülen şey SAYI DEĞİL, İDDİADIR: her tespit için operatörün GÖRDÜĞÜ iki
 * metin üretim biçimlendiricisinden alınır —
 *   - liste satırı derinliği (`objectSummary.formatObjectDepth`),
 *   - 3B sahne etiketi (`objectSummary.objectSceneLabel`),
 * ve bu metinlerin sonunda metre birimi (`… m`) olup olmadığı sayılır. Ayrıca
 * analiz künyesi (`analyzeLiveCells().text`) ve sahne yerleşimi (`det.y` /
 * çerçeve açıklığı) ölçülür.
 *
 * Zincir ÜRETİMİN kendisidir: kayıt → `pointsFromRecordingBase64` /
 * `stepGridPoints` (|B|) → `buildDataGrid` → `analyzeLiveCells` → satır/etiket
 * biçimlendiricileri. İkinci bir hesap yazılmaz.
 *
 * `source === "step-grid"` = konum kapısı reddedildi (hücre = TARAMA SIRASI,
 * metre kanıtı yok) → derinlik de yalnız ÇERÇEVE BİRİMİ olabilir.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_DEPTH_UNIT_AUDIT=1 npx vitest run scripts/liveDepthUnitProbe.test.js
 *   (VOTEX_DEPTH_LIMIT=… · VOTEX_RECORD_DIR=… · VOTEX_DEPTH_JSON=<yol>;
 *    VOTEX_DEPTH_BEFORE=<yol> verilirse rapor ÖNCE/SONRA yazar)
 * Çıktı: reports/canli-sinyal/derinlik-birimi.md
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { formatObjectDepth, objectRow, objectSceneLabel } from "../ui/hybrid/objectSummary.js";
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

/** Metnin DEPTH sonunda metre birimi mi yazıyor ("6,1 m" / "6,1 m derinlik")? */
export function claimsMetre(text) {
  return typeof text === "string" && /\d\s*m(\s|$)/.test(text.trim());
}

/**
 * Konum kaynağından derinlik birimini türet — TEK kural.
 *
 * `points` = konum metre olarak ölçüldü (çerçeve metre). `step-grid` = konum
 * reddedildi, hücre tarama sırasıdır → derinlik de çerçeve birimidir.
 * @param {string|null} source — `pointsOf(...).path`
 */
export function depthUnitOfSource(source) {
  return source === "points" ? "m" : "frame";
}

/**
 * Tek tespitin GÖRÜNEN derinlik iddiası.
 * @param {object} det — `analyzeLiveCells` tespiti
 * @param {{frameSpan?:number|null}} [options] — çerçeve açıklığı (birim)
 */
export function depthClaimRow(det, { frameSpan = null } = {}) {
  if (!det || typeof det !== "object") return null;
  const row = objectRow(det);
  const depthText = formatObjectDepth(row);
  const scene = objectSceneLabel(det);
  const depth = Number.isFinite(Number(det.depth)) ? Number(det.depth) : null;
  const span = Number(frameSpan);
  return {
    shape: det.shape || "unknown",
    type: det.type || null,
    depthKnown: det.depthKnown === true,
    depth: round(depth, 2),
    // Sahne yerleşimi: gövde `mesh.position.y = det.y` ile konur (aynı birim).
    sceneY: round(Number(det.y), 2),
    depthOverSpan: depth !== null && span > 0 ? round(depth / span, 3) : null,
    depthUnit: typeof row.depthUnit === "string" ? row.depthUnit : null,
    depthText,
    sceneLabel: scene.text,
    // İDDİA: metin derinliği metre diye yazıyor mu?
    depthMetre: claimsMetre(depthText),
    sceneMetre: claimsMetre(scene.text),
  };
}

/** Analiz künyesindeki derinlik aralığı metre mi yazıyor? */
export function analysisClaimsMetre(text) {
  return typeof text === "string" && /derinlik\s[\d.,–-]+\s*m\b/.test(text);
}

/** Bir kaydı ölç (üretim zinciri). */
export function measureRecording(file, roles) {
  const name = path.basename(file);
  const { path: source, points, positionNote } = pointsOf(file, roles);
  if (!points.length) return { name, source, error: "nokta yok", rows: [] };
  const grid = buildDataGrid({ points, frame: null });
  const frame = grid.frame;
  const gridRes = Math.max(1, Number(grid.gridRes) || 1);
  const span = frame ? (Number(frame.widthM) + Number(frame.lengthM)) / 2 : null;
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame,
    gridRes,
    sensitivity: 50,
    // Metre YALNIZ konum kanıtı metreyse; adım ızgarasında çerçeve birimi.
    positionUnit: depthUnitOfSource(source) === "m" ? "m" : null,
  });
  const rows = (analysis.detections || [])
    .map((det) => depthClaimRow(det, { frameSpan: span }))
    .filter(Boolean);
  return {
    name,
    source,
    positionNote: positionNote || "",
    frame: frame ? { widthM: round(frame.widthM, 2), lengthM: round(frame.lengthM, 2) } : null,
    gridRes,
    span: round(span, 2),
    depthUnit: analysis.depthUnit ?? null,
    analysisText: analysis.text || "",
    analysisMetre: analysisClaimsMetre(analysis.text || ""),
    rows,
    summary: summariseClaims(rows),
  };
}

/** Tespit iddialarının özeti. */
export function summariseClaims(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const depths = list.map((row) => row.depth);
  const ratios = list.map((row) => row.depthOverSpan);
  const share = (test) => (list.length ? round(list.filter(test).length / list.length, 3) : null);
  return {
    count: list.length,
    depthKnown: list.filter((row) => row.depthKnown).length,
    // Kaç tespit derinliği METRE diye yazılıyor (liste satırı / sahne etiketi)?
    depthMetreClaims: list.filter((row) => row.depthMetre).length,
    sceneMetreClaims: list.filter((row) => row.sceneMetre).length,
    shareDepthMetre: share((row) => row.depthMetre),
    shareSceneMetre: share((row) => row.sceneMetre),
    medianDepth: round(median(depths), 2),
    minDepth: round(Math.min(...depths.filter(Number.isFinite)), 2),
    maxDepth: round(Math.max(...depths.filter(Number.isFinite)), 2),
    // Sahne derinlik ölçeği: derinlik / çerçeve açıklığı (0,2 = haritanın
    // genişliğinin beşte biri kadar aşağıda).
    medianDepthOverSpan: round(median(ratios), 3),
  };
}

/** ÖNCE/SONRA yalnız aynı tespit kümesinde (dosya hâlâ yazılıyor olabilir). */
export function comparableClaims(before, result) {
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
    before: summariseClaims(pairs.flatMap((record) => record.rows)),
    after: summariseClaims(pairs.flatMap((record) => after.get(record.name).rows)),
    beforeAnalysisMetre: pairs.filter((record) => record.analysisMetre === true).length,
    afterAnalysisMetre: pairs.filter((record) => after.get(record.name).analysisMetre === true).length,
  };
}

/** Rapor metni (ÖNCE/SONRA varsa karşılaştırma tablosu). */
export function depthUnitReport(result, before = null) {
  const lines = [];
  lines.push("# Derinlik birimi — adım ızgarasında \"m\" iddiası (ölçüm)");
  lines.push("");
  lines.push(`- Tarih: ${new Date().toISOString().slice(0, 10)} · kayıt klasörü: \`${result.dir ?? "—"}\``);
  lines.push("- Zincir: kayıt → `pointsFromRecordingBase64` / `stepGridPoints` (|B|) → `buildDataGrid` → `analyzeLiveCells` → `formatObjectDepth` / `objectSceneLabel`.");
  lines.push("- `source: step-grid` = konum kapısı reddedildi: hücre TARAMA SIRASIdır, metre kanıtı yoktur. Derinlik modeli hücre geometrisinden türer; bu yüzden birimi de çerçeve birimidir.");
  lines.push("- Ölçülen sayılar (`depth`, `widthM`, `lengthM`) DEĞİŞTİRİLMEZ; yalnız bu sayının hangi birimde sunulduğu ölçülür. Sahne yerleşimi `det.y = −depth` (aynı birim) — `depth / çerçeve` oranı önce/sonra aynı kalmalı.");
  lines.push("");
  if (before) {
    const pair = comparableClaims(before, result);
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
    const row = (label, key) => lines.push(`| ${label} | ${a?.[key] ?? "—"} | ${b?.[key] ?? "—"} |`);
    row("tespit", "count");
    row("derinlik \"m\" yazan liste satırı", "depthMetreClaims");
    row("derinlik \"m\" yazan sahne etiketi", "sceneMetreClaims");
    row("\"m\" iddiası payı (liste)", "shareDepthMetre");
    row("\"m\" iddiası payı (sahne)", "shareSceneMetre");
    row("medyan derinlik", "medianDepth");
    row("en sığ", "minDepth");
    row("en derin", "maxDepth");
    row("medyan derinlik ÷ çerçeve", "medianDepthOverSpan");
    if (pair) {
      lines.push(`| künyede \"… m\" derinlik aralığı (kayıt) | ${pair.beforeAnalysisMetre} | ${pair.afterAnalysisMetre} |`);
    }
    lines.push("");
  }
  for (const record of result.records) {
    lines.push(`## ${record.name}`);
    if (record.error) {
      lines.push(`- ÖLÇÜLEMEDİ: ${record.error}`);
      lines.push("");
      continue;
    }
    const s = record.summary;
    lines.push(`- Kaynak: ${record.source} · çerçeve ${record.frame?.widthM ?? "—"} × ${record.frame?.lengthM ?? "—"} · ızgara ${record.gridRes} · derinlik birimi \`${record.depthUnit ?? "—"}\``);
    lines.push(`- **${s.count}** tespit · derinlik **${s.minDepth ?? "—"}–${s.maxDepth ?? "—"}** (medyan **${s.medianDepth ?? "—"}**) · derinlik ÷ çerçeve medyan **${s.medianDepthOverSpan ?? "—"}**`);
    lines.push(`- metre diye yazan: liste **${s.depthMetreClaims}/${s.count}** · sahne etiketi **${s.sceneMetreClaims}/${s.count}** · künye ${record.analysisMetre ? "**metre**" : "birimsiz/birim"}`);
    lines.push(`- künye: ${record.analysisText}`);
    if (record.rows.length) {
      const worst = [...record.rows].sort((x, y) => (y.depth ?? 0) - (x.depth ?? 0)).slice(0, 3);
      lines.push(`- en derin 3: ${worst.map((row) => `${row.shape} y ${row.sceneY} · "${row.depthText}" · "${row.sceneLabel}"`).join(" · ")}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

/** Sonda koşumu: gerçek kayıtlar → iddia ölçümü → rapor (+ isteğe bağlı JSON). */
export function runDepthUnitAudit({ dirArg = null, limit = 3, before = null } = {}) {
  const picked = recordings(dirArg, limit);
  const roles = savedRoles();
  const records = picked.files.map((file) => measureRecording(file, roles));
  const overall = summariseClaims(records.flatMap((record) => record.rows));
  const result = {
    ...picked,
    roles: roles?.key ?? null,
    records,
    overall,
    analysisMetreRecords: records.filter((record) => record.analysisMetre === true).length,
  };
  const text = depthUnitReport(result, before);
  const out = path.join(OUT_DIR, "derinlik-birimi.md");
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    writeSectionsReport({ reportPath: out, jsonPath: String(out).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
    result.reportPath = out;
  } catch {
    result.reportPath = null;
  }
  result.text = text;
  const jsonPath = process.env.VOTEX_DEPTH_JSON;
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
  "reports/canli-sinyal/derinlik-birimi.md",
];
