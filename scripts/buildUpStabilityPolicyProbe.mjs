#!/usr/bin/env node
/**
 * buildUpStabilityPolicyProbe.mjs — kararlılık kapısı politika matrisi.
 *
 * Aynı gerçek replay dizileri (analiz önekleri + tarama dilimleri) her politika
 * için yeniden beslenir. Üretim politikası (2/2 ardışık) DEĞİŞTİRİLMEZ; bu
 * yalnız "daha toleranslı bir kapı neyi gösterir/gizler?" karşılaştırmasıdır.
 *
 * ÇALIŞTIRMA:
 *   VOTEX_BUILD_UP_POLICY_AUDIT=1 npx vitest run scripts/buildUpStabilityPolicyProbe.test.js
 *   (isteğe bağlı: VOTEX_BUILD_UP_LIMIT, VOTEX_RECORD_DIR,
 *    VOTEX_REPLAY_TURNS, VOTEX_REPLAY_SEGMENTS)
 * Çıktı: reports/canli-insa/kapi-politikalari.md
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  STABILITY_POLICIES,
  createBuildUpStabilityPolicyGate,
} from "../ui/live/buildUpStabilityPolicy.js";
import {
  auditSteps,
  loadBuildUpReplay,
} from "./buildUpReplayProbe.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "canli-insa", "kapi-politikalari.md");

const round = (value, digits = 2) => (
  Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : null
);
const rate = (shown, raw) => raw > 0 ? `${round((shown / raw) * 100, 1)}%` : "—";
const sum = (audits, key) => audits.reduce((total, audit) => total + (Number(audit[key]) || 0), 0);

function aggregate(audits) {
  const keys = [
    "steps",
    "raw",
    "visible",
    "pending",
    "filtered",
    "stableReference",
    "shownTransient",
    "hiddenStable",
  ];
  const total = {};
  for (const key of keys) total[key] = sum(audits, key);
  return total;
}

/**
 * Replay kayıtlarını her politika için ayrı ayrı sınar.
 * @param {Array} records — `loadBuildUpReplay().records`
 */
export function runPolicyMatrix(records = []) {
  const measured = (Array.isArray(records) ? records : []).filter((record) => !record.error);
  return STABILITY_POLICIES.map((policy) => {
    const analysisAudits = [];
    const sliceAudits = [];
    for (const record of measured) {
      analysisAudits.push(auditSteps(
        record.analysis,
        createBuildUpStabilityPolicyGate(policy),
      ));
      sliceAudits.push(auditSteps(
        record.slices,
        createBuildUpStabilityPolicyGate(policy),
      ));
    }
    return {
      policy,
      analysisAudits,
      sliceAudits,
      analysis: aggregate(analysisAudits),
      slices: aggregate(sliceAudits),
    };
  });
}

/**
 * @param {{dir?:string, limit?:number, turns?:number, segments?:number}} [options]
 */
export function runBuildUpStabilityPolicyProbe({
  dir = undefined,
  limit = 0,
  turns = undefined,
  segments = undefined,
} = {}) {
  const replay = loadBuildUpReplay({ dir, limit, turns, segments });
  const measured = replay.records.filter((record) => !record.error);
  const rows = runPolicyMatrix(replay.records);
  const lines = [];
  lines.push("# CANLI \"ÜZERİNE İNŞA\" — kararlılık kapısı politika matrisi");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()} · kayıt klasörü: \`${replay.dir}\``);
  lines.push(`Dolu kayıt: **${replay.files}/${replay.allFiles}** · ölçülen: **${measured.length}**`);
  lines.push(`Replay: **${turns ?? 6} kümülatif analiz öneki** + **${segments ?? 6} tarama dilimi** (nokta sırası).`);
  lines.push("Üretim kapısı: **2/2 ardışık** · bu matris canlı politikayı değiştirmez.");
  lines.push("");

  if (!measured.length) {
    lines.push(`**Ölçülemedi:** ${replay.error || "hiçbir kayıt replay edilemedi"}.`);
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, `${lines.join("\n")}\n`);
    for (const line of lines) console.log(line);
    return { reportPath: REPORT_PATH, files: replay.files, measured: 0, rows, records: replay.records };
  }

  lines.push("## Politika özeti");
  lines.push("");
  lines.push("| politika | analiz ham | analiz gösterilen | analiz süzülen | analiz yanlış | analiz gizlenen | dilim ham | dilim gösterilen | dilim süzülen | dilim yanlış | dilim gizlenen |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const row of rows) {
    lines.push(`| ${row.policy.id} | ${row.analysis.raw} | ${row.analysis.visible} | ${row.analysis.filtered} | ${row.analysis.shownTransient} | ${row.analysis.hiddenStable} | ${row.slices.raw} | ${row.slices.visible} | ${row.slices.filtered} | ${row.slices.shownTransient} | ${row.slices.hiddenStable} |`);
  }
  lines.push("");
  lines.push("`yanlış` = gösterilen öneri sonraki adımda yok; `gizlenen` = ham öneri sonraki adımda var ama gösterilmedi. İkisi de bir sonraki adıma dayanıklılık vekilidir ve son adımı saymaz.");
  lines.push("");

  lines.push("## Gösterim oranı ve kararlı referans");
  lines.push("");
  lines.push("| politika | analiz gösterim | analiz kararlı referans | analiz gizlenen | dilim gösterim | dilim kararlı referans | dilim gizlenen |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|");
  for (const row of rows) {
    lines.push(`| ${row.policy.id} | ${rate(row.analysis.visible, row.analysis.raw)} | ${row.analysis.stableReference} | ${row.analysis.hiddenStable} | ${rate(row.slices.visible, row.slices.raw)} | ${row.slices.stableReference} | ${row.slices.hiddenStable} |`);
  }
  lines.push("");

  const baseline = rows[0];
  lines.push("## Hüküm");
  lines.push("");
  lines.push(`- Üretim politikası (${baseline.policy.id}): analiz **${baseline.analysis.visible}/${baseline.analysis.raw}**, dilim **${baseline.slices.visible}/${baseline.slices.raw}** gösterim.`);
  for (const row of rows.slice(1)) {
    const analysisDelta = row.analysis.visible - baseline.analysis.visible;
    const sliceDelta = row.slices.visible - baseline.slices.visible;
    const hiddenDelta = row.slices.hiddenStable - baseline.slices.hiddenStable;
    lines.push(`- ${row.policy.id}: analiz **${analysisDelta >= 0 ? "+" : ""}${analysisDelta}**, dilim **${sliceDelta >= 0 ? "+" : ""}${sliceDelta}** görünür öneri; gizlenen kararlı dilim farkı **${hiddenDelta >= 0 ? "+" : ""}${hiddenDelta}**.`);
  }
  lines.push("- Daha toleranslı politika daha çok öneri gösterir; bu, önerinin doğru olduğu anlamına gelmez. Hangi politikanın sahada kabul edilebilir olduğu operatör kararıdır ve bu matris üretim varsayılanını değiştirmez.");
  lines.push("");

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${lines.join("\n")}\n`);
  for (const line of lines) console.log(line);
  return { reportPath: REPORT_PATH, files: replay.files, measured: measured.length, rows, records: replay.records };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-insa/kapi-politikalari.md",
];
