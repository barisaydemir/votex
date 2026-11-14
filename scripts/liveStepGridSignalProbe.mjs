#!/usr/bin/env node
/**
 * liveStepGridSignalProbe.mjs — ADIM IZGARASI SİNYALİ: bx mi, |B| mi? (GERÇEK kayıt)
 *
 * Soru: konum kapısı reddedildiğinde canlı haritayı kuran sıra ızgarası hücre
 * değerini TEK EKSENDEN (bx) mi yoksa |B| büyüklüğünden (üç eksen → hypot) mi
 * almalı? Tahminle karar verilmez: aynı kayıt İKİ sinyalle de üretim zincirinden
 * geçirilir ve tespit sayıları karşılaştırılır.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir tespit kuralı yok):
 *   kayıt → `collectLegacyRows` (+ kayıtlı alan eşlemesi)
 *         → `stepGridPoints` (sinyal: `valueIndex: cols.bx`  ↔  `signalOf: legacyRowMagnitude`)
 *         → `dataGrid.buildDataGrid` → `liveAnalysis.analyzeLiveCells`
 *
 * KONTROL: hücre değerleri deterministik karıştırılır (`shuffled`); tespit sayısı
 * kontrolde de aynı/artıyorsa sayı sinyalden değil ızgara geometrisinden doğuyor
 * demektir — satır "tespit" diye sunulmaz. Sonda HÜKÜM VERMEZ, sayı yazar.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır, Vite gerekir):
 *   VOTEX_STEP_GRID_SIGNAL_AUDIT=1 npx vitest run scripts/liveStepGridSignalProbe.test.js
 *   (isteğe bağlı: VOTEX_STEP_GRID_SIGNAL_LIMIT=10 · VOTEX_RECORD_DIR=<klasör>)
 * Çıktı: reports/canli-sinyal/adim-izgara-sinyali.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { savedRoles, shuffled } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** İki aday sinyal: eski yol (tek eksen) ve |B| (üretim büyüklük kuralı). */
export const SIGNAL_MODES = ["bx", "magnitude"];
export const SENSITIVITIES = [20, 35, 50, 65, 80];

/**
 * Sinyal modunun `stepGridPoints` parametreleri.
 * @param {string} mode
 * @param {{bx:number,by:number,bz:number,bMag?:number}|null} cols
 */
export function signalGridParams(mode, cols) {
  if (mode === "magnitude") {
    return { valueIndex: -1, signalOf: (row) => legacyRowMagnitude(row, cols) };
  }
  return { valueIndex: cols ? Number(cols.bx) : -1, signalOf: null };
}

/**
 * Bir kaydı iki sinyalle üretim zincirinden geçirir.
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {number[]} [sensitivities]
 */
export function measureRecord(file, roles, sensitivities = SENSITIVITIES) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  if (positional.points?.length) {
    // Konum kanalı ÖLÇÜLDÜ: canlı hat sıra ızgarasına düşmez, sinyal sorusu yok.
    return { name, path: "points", skipped: "konum kanalı ölçüldü — sıra ızgarası kullanılmıyor", runs: [] };
  }
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(columns, roles.fieldRoles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  const cols = resolveLegacyFieldColumns(shown);
  if (!cols) return { name, path: "step-grid", error: "alan sütunları çözülemedi", runs: [] };

  const stepIndex = findStepColumn(rows);
  const runs = [];
  for (const mode of SIGNAL_MODES) {
    const grid = stepGridPoints({ rows, stepIndex, frame: null, ...signalGridParams(mode, cols) });
    if (!grid.ok) {
      runs.push({ mode, error: "ızgara kurulamadı", note: grid.note });
      continue;
    }
    for (const sensitivity of sensitivities) {
      const built = buildDataGrid({ points: grid.points, frame: null });
      const analysis = analyzeLiveCells({
        cells: built.cells,
        frame: built.frame,
        gridRes: built.gridRes,
        sensitivity,
      });
      // KONTROL: aynı hücrelere karıştırılmış değerler — sinyal sürekliliği yok.
      const controlValues = shuffled(built.cells.map((cell) => cell.magnetic));
      const controlCells = built.cells.map((cell, index) => ({
        ...cell,
        magnetic: controlValues[index],
        nT: controlValues[index],
      }));
      const control = analyzeLiveCells({
        cells: controlCells,
        frame: built.frame,
        gridRes: built.gridRes,
        sensitivity,
      });
      const detections = analysis.detections || [];
      runs.push({
        mode,
        sensitivity,
        cells: built.cells.length,
        stars: grid.points.length,
        detections: detections.length,
        voids: detections.filter((det) => det.type === "void").length,
        controlDetections: (control.detections || []).length,
        range: valueRange(grid.points),
      });
    }
  }
  return {
    name,
    path: "step-grid",
    rows: rows.length,
    sequenceMode: stepIndex === null,
    runs,
  };
}

const valueRange = (points) => {
  const values = points.map((p) => Number(p.magnetic)).filter((v) => Number.isFinite(v));
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { min, max, span: max - min };
};

/**
 * Sinyal başına toplam (hüküm değil, ölçüm).
 * @param {Array<{runs?:Array<object>}>} records
 */
export function signalSummary(records) {
  const out = new Map();
  for (const rec of records) {
    for (const run of rec.runs || []) {
      if (run.error) continue;
      const key = `${run.mode}|${run.sensitivity}`;
      const acc = out.get(key) || {
        mode: run.mode,
        sensitivity: run.sensitivity,
        records: 0,
        detections: 0,
        voids: 0,
        controlDetections: 0,
        better: 0,
      };
      acc.records += 1;
      acc.detections += run.detections;
      acc.voids += run.voids;
      acc.controlDetections += run.controlDetections;
      acc.better += run.detections > run.controlDetections ? 1 : 0;
      out.set(key, acc);
    }
  }
  return [...out.values()].sort(
    (a, b) => a.mode.localeCompare(b.mode) || a.sensitivity - b.sensitivity,
  );
}

/**
 * Ölçümü koş ve raporu yaz. Dönüş değeri ÖZET ÖLÇÜMDÜR.
 * @param {{limit?:number, dir?:string, sensitivities?:number[]}} [options]
 */
export function runSignalProbe({ limit: limitArg = null, dir: dirArg = null, sensitivities = SENSITIVITIES } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_STEP_GRID_SIGNAL_LIMIT ?? 10) || 10);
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
  if (!files.length) return { files: 0, modes: SIGNAL_MODES, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`adım ızgarası sinyali: ${files.length} kayıt · hassasiyet %${sensitivities.join("/")} · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok — ham sütunlar)"}`);
  const records = files.map((file) => {
    const rec = measureRecord(file, roles, sensitivities);
    if (rec.error) { console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`); return rec; }
    if (rec.skipped) { console.log(`${rec.name} · ATLANDI: ${rec.skipped}`); return rec; }
    for (const run of rec.runs) {
      if (run.error) { console.log(`${rec.name} · ${run.mode} · ÖLÇÜLEMEDİ: ${run.error}`); continue; }
      console.log(
        `${rec.name} · ${run.mode} · %${run.sensitivity} · ${run.cells} hücre`
        + ` · tespit ${run.detections} (boşluk ${run.voids}) · kontrol ${run.controlDetections}`
        + ` · aralık ${run.range ? Math.round(run.range.span) : "—"}`,
      );
    }
    return rec;
  });

  const summary = signalSummary(records);
  const measured = records.filter((rec) => (rec.runs || []).some((run) => !run.error));
  console.log("\n== SİNYAL TOPLAMI (gerçek ↔ karıştırılmış kontrol) ==");
  for (const row of summary) {
    const real = summary.filter((r) => r.mode === "magnitude").find((r) => r.sensitivity === row.sensitivity);
    const base = summary.filter((r) => r.mode === "bx").find((r) => r.sensitivity === row.sensitivity);
    if (row.mode === "bx") continue;
    console.log(
      `%${row.sensitivity} · bx ${base ? `${base.detections} tespit/${base.controlDetections} kontrol` : "—"}`
      + ` · |B| ${row.detections} tespit/${row.controlDetections} kontrol`
      + ` · |B| kontrolü geçen kayıt ${row.better}/${row.records}`,
    );
  }

  const lines = [
    "# Adım ızgarası sinyali — bx ↔ |B| (gerçek kayıt)",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Hassasiyet kademeleri: ${sensitivities.map((s) => `%${s}`).join(" · ")}`,
    `- Ölçüm: ${new Date().toISOString()}`,
    `- Kayıt: ${files.length} · sıra ızgarası kurulan: ${measured.length}`,
    "",
    "## Kayıt başına (sinyal · hassasiyet)",
    "",
    "| kayıt | sinyal | hassasiyet | hücre | tespit | boşluk | kontrol tespit | değer aralığı |",
    "|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.skipped || rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | — | ${rec.skipped || rec.error} | — |`);
      continue;
    }
    for (const run of rec.runs) {
      if (run.error) {
        lines.push(`| ${rec.name} | ${run.mode} | — | — | — | — | ${run.error} | — |`);
        continue;
      }
      lines.push(
        `| ${rec.name} | ${run.mode} | %${run.sensitivity} | ${run.cells} | ${run.detections}`
        + ` | ${run.voids} | ${run.controlDetections} | ${run.range ? Math.round(run.range.span) : "—"} |`,
      );
    }
  }
  lines.push(
    "",
    "## Sinyal toplamı",
    "",
    "| hassasiyet | sinyal | tespit | boşluk | kontrol tespit | kontrolü geçen kayıt |",
    "|---|---|---|---|---|---|",
  );
  for (const row of summary) {
    lines.push(
      `| %${row.sensitivity} | ${row.mode} | ${row.detections} | ${row.voids} | ${row.controlDetections} | ${row.better}/${row.records} |`,
    );
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- `step-grid` yolunda hücre TARAMA SIRASIDIR: metre iddiası yoktur, yalnız hücre/hücre karşılaştırılır.",
    "- Kontrol (karıştırılmış değerler) gerçeği geçiyorsa sayı sinyalden değil ızgara geometrisinden doğuyor demektir; o satır \"ölçülmüş nesne\" diye sunulmaz.",
    "- Eşik/hassasiyet seçimi bu raporla DEĞİŞTİRİLMEZ; sinyal seçimi (bx ↔ |B|) bu ölçümle karara bağlanır.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "adim-izgara-sinyali.md");
  fs.writeFileSync(reportPath, `${lines.join("\n")}\n`, "utf8");
  console.log(`\nrapor: ${reportPath}`);
  return {
    files: files.length,
    modes: SIGNAL_MODES,
    measured: measured.length,
    summary,
    records,
    reportPath,
  };
}
