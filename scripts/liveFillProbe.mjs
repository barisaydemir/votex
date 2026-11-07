#!/usr/bin/env node
/**
 * liveFillProbe.mjs — "canlı sahne bir noktadan sonra doluyor, siliniyor ve yeni
 * ölçüm gelmiyor" şikâyetini ÖLÇER (tahmin değil).
 *
 * Neden: canlı hat her turda `deviceLink.deviceMeterPoints`i çağırır; o fonksiyon
 * biriktirilen TÜM satırlar üzerinden konum kapısını (`legacyPositionEvidence`),
 * gerekiyorsa sıra ızgarasını (`stepGridPoints`) ve ızgarayı (`buildDataGrid`)
 * yeniden kurar. Satır sayısı büyüdükçe tur maliyeti büyüyorsa program donar;
 * ızgara hücre tavanı dolduğunda nokta SAYISI düşüyorsa sahne "silinmiş" görünür.
 * Bu sonda ÜRETİM fonksiyonlarını çağırır — ikinci bir kural yazmaz.
 *
 * Kullanım:
 *   node scripts/liveFillProbe.mjs                 # en yeni kayıt
 *   node scripts/liveFillProbe.mjs <dosya.bin>     # belirli kayıt
 *   node scripts/liveFillProbe.mjs --json          # makine okunur çıktı
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  LIVE_MAP_MODE,
  collectLegacyRows,
  legacyPositionEvidence,
  legacyRowsToMeterPoints,
} from "../ui/device/btStream.js";
import { positionDrawPolicy } from "../ui/device/positionSource.js";
import { resolveLegacyFieldColumns } from "../ui/device/fieldRoles.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { decodeBytes, newestRecording } from "./liveDecode.mjs";

/** Operatörün tipik metrajı (EN × BOY, metre) — canlı hat bu çerçeveyi verir. */
const OPERATOR_FRAME = Object.freeze({ widthM: 11, lengthM: 6.3 });
/** Birikim basamakları: satır sayısı büyürken tur maliyeti ve nokta sayısı. */
const STEPS = [500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 128000];

/**
 * Satır listesini N satıra çoğaltır (yetersizse DÖNGÜYLE).
 *
 * Kayıt dosyası kısa olabilir; canlı cihaz ise sınırsız satır biriktirir. Çoğaltma
 * sentetiktir ve raporda yazılır: amaç çözücü kapısının/ızgaranın satır sayısıyla
 * davranışını ölçmek, sinyal içeriği iddiası değil.
 */
export function growRows(rows, n) {
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) out[i] = rows[i % rows.length];
  return out;
}

/**
 * Tek bir satır sayısında canlı turun maliyeti (ÜRETİM fonksiyonları).
 *
 * Sütun çözümü `collectLegacyRows`tan gelir (deviceMeterPoints de böyle yapar);
 * satırlar döngüyle çoğaltıldığı için sütun listesi tabandan alınır.
 */
export function measureTurn(values, { frame = OPERATOR_FRAME, unit = "cm", columns: baseColumns = null } = {}) {
  const t0 = performance.now();
  const { columns, rows } = collectLegacyRows(values);
  const shown = baseColumns || columns;
  // Sütunlar KANONİK ada çözülüyor mu? Çözülmüyorsa (kayıtlı rol haritası yok)
  // metrik nokta ÜRETİLMEZ — bu "veri yok" değil "eşleme yok"tur ve raporda
  // ayrı yazılır (yanlış hüküm verilmez).
  const colsResolved = !!resolveLegacyFieldColumns(shown);
  const { evidence } = legacyPositionEvidence(shown, rows, { unit });
  const tGate = performance.now();
  const policy = positionDrawPolicy(evidence);
  let points = [];
  let gridNote = "";
  if (policy.drawPoints && evidence?.ok === false) {
    const stepIndex = findStepColumn(rows);
    const grid = stepGridPoints({ rows, stepIndex, valueIndex: -1, frame });
    if (grid.ok) {
      points = grid.points;
      gridNote = grid.note;
    }
  }
  // `deviceMeterPoints` sırası: kapı reddederse sıra ızgarası, o da kurulamazsa
  // harita modu dönüşümü (`LIVE_MAP_MODE`). Aynı sıra, aynı fonksiyonlar.
  if (!points.length && policy.drawPoints) {
    points = legacyRowsToMeterPoints(shown, rows, { unit, ...LIVE_MAP_MODE });
  }
  const tGrid = performance.now();
  const built = buildDataGrid({ points, frame, gridRes: 0 });
  const tSurface = performance.now();
  return {
    rows: rows.length,
    colsResolved,
    positionOk: evidence?.ok === true,
    policy: policy?.drawPoints === true,
    points: points.length,
    cells: built.cells.length,
    gateMs: +(tGate - t0).toFixed(1),
    gridMs: +(tGrid - tGate).toFixed(1),
    surfaceMs: +(tSurface - tGrid).toFixed(1),
    totalMs: +(tSurface - t0).toFixed(1),
    gridNote,
  };
}

function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const explicit = args.find((a) => !a.startsWith("--"));
  const target = explicit ? { path: path.resolve(explicit) } : newestRecording();
  if (!target) {
    console.error("kayıt dosyası bulunamadı (Votex/VotexArtemis recordings)");
    process.exitCode = 2;
    return;
  }
  const bytes = fs.readFileSync(target.path);
  const decoded = decodeBytes(bytes);
  const { columns: baseColumns, rows: baseRows } = collectLegacyRows(decoded.values);
  if (!baseRows.length) {
    console.error("kayıtta satır yok — ölçüm yapılmadı");
    process.exitCode = 2;
    return;
  }
  const report = {
    file: target.path,
    baseRows: baseRows.length,
    syntheticGrowth: STEPS.some((n) => n > baseRows.length),
    frame: OPERATOR_FRAME,
    steps: STEPS.map((n) => measureTurn(growRows(baseRows, n), { columns: baseColumns })),
  };
  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log(`kayıt: ${path.basename(report.file)} · taban ${report.baseRows} satır${report.syntheticGrowth ? " (büyüme DÖNGÜYLE çoğaltıldı — sentetik)" : ""}`);
  console.log("  (süreler ms · üretim fonksiyonları: konum kapısı · sıra ızgarası · veri ızgarası)");
  if (report.steps.every((s) => s.colsResolved === false)) {
    console.log("  NOT: sütunlar kanonik ada çözülmedi (kayıtlı rol haritası yok) — metrik nokta sayısı ÖLÇÜLMEDİ; süreler yine ölçümdür.");
  }
  console.log("satır      nokta   hücre   kapı   ızgara  yüzey   toplam");
  for (const s of report.steps) {
    console.log(
      `${String(s.rows).padStart(7)} ${String(s.points).padStart(7)} ${String(s.cells).padStart(6)} ` +
      `${String(s.gateMs).padStart(6)} ${String(s.gridMs).padStart(7)} ${String(s.surfaceMs).padStart(6)} ${String(s.totalMs).padStart(7)} ms` +
      `${s.points === 0 ? "  ← NOKTA YOK" : ""}`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
