/**
 * canliSinyalReports.test.js — CANLI SİNYAL RAPORLARI ÖLÇÜMDEN ÜRETİLİR.
 *
 * Her rapor üç parçadır:
 *   - markdown şablonu (metin + `<!-- AUTO:… -->` blokları),
 *   - ölçüm JSON'u (sayıların TEK kaynağı),
 *   - sonda blokları (üretim yolu; test aynı yolu okur — ikinci biçim yok).
 *
 * Değişmezler:
 *  1. Dosyadaki markdown, şablon + JSON'dan üretilenin TAM AYNISI.
 *  2. AUTO bloklarının DIŞINDA sayı yoktur (sayı iki yerde durmaz).
 *  3. JSON değişince metin değişir (markdown elle düzenlenmez).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { dateOf, handWrittenNumbers, proseOf, renderReport } from "./reportBlocks.mjs";
import {
  REPORT_BLOCKS as CADENCE_BLOCKS,
  REPORT_JSON as CADENCE_JSON,
  REPORT_MD as CADENCE_MD,
} from "./liveAutoAnalyzeCadenceProbe.mjs";
import {
  REPORT_BLOCKS as CHURN_BLOCKS,
  REPORT_JSON as CHURN_JSON,
  REPORT_MD as CHURN_MD,
} from "./liveChurnCadenceProbe.mjs";
import {
  REPORT_BLOCKS as SHAPE_BLOCKS,
  REPORT_JSON as SHAPE_JSON,
  REPORT_MD as SHAPE_MD,
} from "./liveStepGridShapeProbe.mjs";
import {
  REPORT_BLOCKS as SIGNAL_BLOCKS,
  REPORT_JSON as SIGNAL_JSON,
  REPORT_MD as SIGNAL_MD,
} from "./liveStepGridSignalProbe.mjs";
import {
  REPORT_BLOCKS as DRIFT_BLOCKS,
  REPORT_JSON as DRIFT_JSON,
  REPORT_MD as DRIFT_MD,
} from "./liveAnalysisChurnProbe.mjs";
import {
  REPORT_BLOCKS as COUNT_BLOCKS,
  REPORT_JSON as COUNT_JSON,
  REPORT_MD as COUNT_MD,
} from "./liveDetectionCountProbe.mjs";
import {
  REPORT_BLOCKS as LATENCY_BLOCKS,
  REPORT_JSON as LATENCY_JSON,
  REPORT_MD as LATENCY_MD,
} from "./liveLatencyProbe.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const REPORTS = [
  { name: "analiz ritmi", md: CADENCE_MD, json: CADENCE_JSON, blocks: CADENCE_BLOCKS },
  { name: "analiz churn'ü", md: CHURN_MD, json: CHURN_JSON, blocks: CHURN_BLOCKS },
  { name: "sıra ızgarası", md: SHAPE_MD, json: SHAPE_JSON, blocks: SHAPE_BLOCKS },
  { name: "adım ızgarası sinyali", md: SIGNAL_MD, json: SIGNAL_JSON, blocks: SIGNAL_BLOCKS },
  { name: "canlı tur kayması", md: DRIFT_MD, json: DRIFT_JSON, blocks: DRIFT_BLOCKS },
  { name: "tespit sayısı", md: COUNT_MD, json: COUNT_JSON, blocks: COUNT_BLOCKS },
  { name: "gecikme bütçesi", md: LATENCY_MD, json: LATENCY_JSON, blocks: LATENCY_BLOCKS },
];

function readReport(report) {
  const md = fs.readFileSync(path.resolve(ROOT, report.md), "utf8");
  const measurement = JSON.parse(fs.readFileSync(path.resolve(ROOT, report.json), "utf8"));
  return { md, measurement };
}

function render(report, measurement, md) {
  return renderReport(md, measurement, {
    blocks: report.blocks,
    meta: { date: dateOf(measurement.at), version: String(measurement.version || "—") },
  });
}

describe.each(REPORTS)("canlı sinyal raporu — $name", (report) => {
  it("dosya, şablon + JSON'dan üretilenin TAM AYNISI", () => {
    const { md, measurement } = readReport(report);
    const out = render(report, measurement, md);
    expect(out.text).toBe(md);
    expect(out.blocks.length).toBeGreaterThan(0);
    expect(md).not.toContain("{{");
    expect(md).toContain(`Ölçüm: ${measurement.at}`);
  });

  it("blok dışı metinde sayı yok (sayı tek yerde durur)", () => {
    const { md } = readReport(report);
    expect(handWrittenNumbers(proseOf(md))).toEqual([]);
  });

  it("JSON değişince metin değişir, geri yüklenince aynı olur", () => {
    const { md, measurement } = readReport(report);
    const changed = structuredClone(measurement);
    changed.at = "2026-01-02T03:04:05.000Z";
    const moved = render(report, changed, md).text;
    expect(moved).not.toBe(md);
    expect(moved).toContain("Ölçüm: 2026-01-02T03:04:05.000Z");
    expect(render(report, measurement, md).text).toBe(md);
  });
});

describe("canlı sinyal raporları — ölçüm kaynağı", () => {
  it("her raporun kendi JSON'u ve şablonu var", () => {
    for (const report of REPORTS) {
      expect(fs.existsSync(path.resolve(ROOT, report.json))).toBe(true);
      expect(fs.existsSync(path.resolve(ROOT, report.md))).toBe(true);
    }
  });

  it("ritim raporu aralık adaylarını JSON'dan taşır", () => {
    const { md, measurement } = readReport(REPORTS[0]);
    for (const row of measurement.rows) {
      expect(md).toContain(`| ${row.name} | ${row.intervalMs} ms |`);
    }
  });

  it("sıra ızgarası raporu adayları JSON'dan taşır", () => {
    const { md, measurement } = readReport(REPORTS[2]);
    for (const row of measurement.rows) {
      expect(md).toContain(`| ${row.name} | ${row.candidate} |`);
    }
  });

  it("canlı tur kayması raporu kayıt/mod satırlarını JSON'dan taşır", () => {
    const report = REPORTS.find((row) => row.name === "canlı tur kayması");
    const { md, measurement } = readReport(report);
    for (const rec of measurement.records) {
      for (const run of rec.runs.filter((row) => row.summary)) {
        expect(md).toContain(`| ${rec.name} | ${rec.source} | ${run.summary.mode} |`);
      }
    }
  });
});
