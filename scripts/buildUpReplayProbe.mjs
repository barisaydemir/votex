#!/usr/bin/env node
/**
 * buildUpReplayProbe.mjs — GERÇEK kayıtları büyüyen analiz akışı ve tarama
 * dilimleri gibi yeniden oynatıp "üzerine inşa" önerisinin ham/bekleyen/
 * gösterilen ölçümünü verir.
 *
 * Zincir ÜRETİMİN kendisidir:
 *   kayıt → `pointsOf` → `buildDataGrid` → `analyzeLiveCells`
 *         → `buildUpProposals` (panel çağrısıyla aynı)
 *         → `createBuildUpStabilityGate` (canlı 2/2 kapısı)
 *
 * İki gerçek replay seti:
 *   1. `analiz` — nokta listesinin kümülatif önekleri (canlı analiz büyümesi)
 *   2. `dilim`  — nokta sırasına göre 6 ardışık tarama dilimi
 *
 * Ölçülenler: ham öneri, bekleyen aday, gösterilen kararlı öneri, süzülen;
 * ayrıca bir sonraki adıma dayanıklılık referansıyla "yanlış gösterim" ve
 * "gizlenen kararlı öneri" vekilleri. Bu bir zaman/BLE iddiası değildir.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_BUILD_UP_REPLAY_AUDIT=1 npx vitest run scripts/buildUpReplayProbe.test.js
 *   (isteğe bağlı: VOTEX_BUILD_UP_LIMIT, VOTEX_RECORD_DIR,
 *    VOTEX_REPLAY_TURNS, VOTEX_REPLAY_SEGMENTS)
 * Çıktı: reports/canli-insa/saha-replay.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { buildUpProposals } from "../ui/live/buildUp.js";
import {
  createBuildUpStabilityGate,
  sameBuildUpProposal,
} from "../ui/live/buildUpStability.js";
import { recordingFiles } from "./buildUpProbe.mjs";
import { pointsOf, savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "canli-insa", "saha-replay.md");
export const DEFAULT_TURNS = 6;
export const DEFAULT_SEGMENTS = 6;

const round = (value, digits = 2) => (
  Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : null
);
const fmt = (value) => (value === null || value === undefined ? "—" : String(value));

/**
 * Kümülatif önek uçları. Son uç her zaman tam boydur; tekrar eden dilim yok.
 * @param {number} total
 * @param {number} requestedTurns
 * @returns {number[]}
 */
export function prefixSizes(total, requestedTurns) {
  const size = Math.max(0, Math.floor(Number(total) || 0));
  if (size === 0) return [];
  const want = Math.max(1, Math.floor(Number(requestedTurns) || 1));
  const step = Math.max(1, Math.ceil(size / want));
  const out = [];
  for (let end = step; end < size; end += step) out.push(end);
  out.push(size);
  return out;
}

/**
 * Nokta sırasına göre eşit tarama dilimleri. 4'ten az nokta analiz edilmez.
 * @param {Array} points
 * @param {number} segments
 * @returns {Array<{index:number, points:Array}>}
 */
export function scanSlices(points, segments = DEFAULT_SEGMENTS) {
  const list = Array.isArray(points) ? points : [];
  const count = Math.max(1, Math.floor(Number(segments) || 1));
  const per = Math.max(1, Math.ceil(list.length / count));
  const out = [];
  for (let index = 0; index < count; index += 1) {
    const slice = list.slice(index * per, (index + 1) * per);
    if (slice.length >= 4) out.push({ index: index + 1, points: slice });
  }
  return out;
}

function analyzePoints(points) {
  const grid = buildDataGrid({ points, frame: null });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    origin: grid.stats?.origin ?? null,
  });
  return { grid, detections: analysis.detections || [] };
}

function proposalsFor(run) {
  return buildUpProposals({
    detections: run.detections,
    cells: run.grid.cells,
    frame: run.grid.frame,
    gridRes: run.grid.gridRes,
  });
}

function stepMOf(run) {
  return ((run.grid.frame.widthM + run.grid.frame.lengthM) / 2)
    / Math.max(1, run.grid.gridRes);
}

function replayStep(points, index) {
  const run = analyzePoints(points);
  const built = proposalsFor(run);
  return {
    index,
    proposals: built.proposals,
    checked: built.checked,
    voids: run.detections.filter((det) => det.type === "void").length,
    stepM: stepMOf(run),
  };
}

/**
 * Bir kaydı iki replay setine çevirir. Grid'ler adımlardan sonra bırakılır;
 * rapor için yalnız öneri/ölçüm izleri tutulur.
 * @param {string} file
 * @param {object|null} roles
 * @param {{turns?:number, segments?:number}} [options]
 */
export function replayRecording(file, roles, {
  turns = DEFAULT_TURNS,
  segments = DEFAULT_SEGMENTS,
} = {}) {
  const name = path.basename(file);
  const decoded = pointsOf(file, roles);
  if (!decoded.points?.length) {
    return { file: name, error: decoded.positionNote || "nokta yok" };
  }
  const points = decoded.points;
  const full = analyzePoints(points);
  const fullBuildUp = proposalsFor(full);
  const analysis = prefixSizes(points.length, turns).map((end, index) => (
    replayStep(points.slice(0, end), index + 1)
  ));
  const slices = scanSlices(points, segments).map((slice) => (
    replayStep(slice.points, slice.index)
  ));
  return {
    file: name,
    source: decoded.path,
    points: points.length,
    cells: full.grid.cells.length,
    gridRes: full.grid.gridRes,
    voids: full.detections.filter((det) => det.type === "void").length,
    fullProposals: fullBuildUp.proposals,
    fullChecked: fullBuildUp.checked,
    analysis,
    slices,
  };
}

/**
 * Adım dizisini bir kapıdan geçirir ve gösterim kalitesini ölçer.
 *
 * "Kararlı referans": ham öneri bir sonraki adımda aynı kimlikle var.
 * "Yanlış gösterim": gösterilen öneri sonraki adımda yok.
 * "Gizlenen kararlı": ham öneri sonraki adımda var ama bu adımda gösterilmedi.
 * Son adımın sonraki adımı olmadığı için kalite sayaçlarına girmez.
 *
 * @param {Array<{proposals:Array, stepM:number}>} steps
 * @param {{update:Function, reset?:Function, policyId?:string}} gate
 */
export function auditSteps(steps, gate) {
  const list = Array.isArray(steps) ? steps : [];
  const audit = {
    policy: gate?.policyId || "production-2/2",
    steps: list.length,
    raw: 0,
    visible: 0,
    pending: 0,
    filtered: 0,
    stableReference: 0,
    shownTransient: 0,
    hiddenStable: 0,
    firstVisibleIndex: null,
  };
  gate?.reset?.();
  for (let i = 0; i < list.length; i += 1) {
    const step = list[i];
    const result = gate.update(step.proposals || [], { stepM: step.stepM });
    const visible = result.visible || [];
    audit.raw += result.rawCount;
    audit.visible += result.visibleCount;
    audit.pending += result.pendingCount;
    audit.filtered += result.rawCount - result.visibleCount;
    if (visible.length && audit.firstVisibleIndex === null) {
      audit.firstVisibleIndex = list[i].index ?? i + 1;
    }
    if (i + 1 >= list.length) continue;
    const next = list[i + 1].proposals || [];
    for (const proposal of step.proposals || []) {
      const stable = next.some((candidate) => sameBuildUpProposal(candidate, proposal, {
        stepM: step.stepM,
      }));
      if (!stable) continue;
      audit.stableReference += 1;
      const shown = visible.some((candidate) => sameBuildUpProposal(candidate, proposal, {
        stepM: step.stepM,
      }));
      if (!shown) audit.hiddenStable += 1;
    }
    for (const proposal of visible) {
      const survives = next.some((candidate) => sameBuildUpProposal(candidate, proposal, {
        stepM: step.stepM,
      }));
      if (!survives) audit.shownTransient += 1;
    }
  }
  return audit;
}

function sumAudits(audits) {
  const total = {
    steps: 0,
    raw: 0,
    visible: 0,
    pending: 0,
    filtered: 0,
    stableReference: 0,
    shownTransient: 0,
    hiddenStable: 0,
  };
  for (const audit of audits) {
    for (const key of Object.keys(total)) total[key] += Number(audit[key]) || 0;
  }
  return total;
}

/**
 * Tüm kayıtları replay setlerine çevirir. Rapor yazmaz; politika matrisi de
 * aynı dizileri kullanır.
 *
 * @param {{dir?:string, limit?:number, turns?:number, segments?:number}} [options]
 */
export function loadBuildUpReplay({
  dir = path.join(APPDATA, "Votex", "recordings"),
  limit = 0,
  turns = DEFAULT_TURNS,
  segments = DEFAULT_SEGMENTS,
} = {}) {
  const allFiles = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((name) => name.endsWith(".bin")).length
    : 0;
  const files = recordingFiles(dir, limit);
  const roles = savedRoles();
  const records = [];
  if (!files.length || !roles) {
    return { dir, allFiles, files: files.length, roles, records, error: !files.length ? "kayıt yok" : "alan eşlemesi yok" };
  }
  for (const file of files) {
    try {
      records.push(replayRecording(file, roles, { turns, segments }));
    } catch (error) {
      records.push({ file: path.basename(file), error: error?.message || String(error) });
    }
  }
  return { dir, allFiles, files: files.length, roles, records };
}

/**
 * @param {{dir?:string, limit?:number, turns?:number, segments?:number}} [options]
 */
export function runBuildUpReplayProbe({
  dir = path.join(APPDATA, "Votex", "recordings"),
  limit = 0,
  turns = DEFAULT_TURNS,
  segments = DEFAULT_SEGMENTS,
} = {}) {
  const replay = loadBuildUpReplay({ dir, limit, turns, segments });
  const measured = replay.records.filter((record) => !record.error);
  const lines = [];
  lines.push("# CANLI \"ÜZERİNE İNŞA\" — gerçek saha replay ölçümü");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()} · kayıt klasörü: \`${replay.dir}\``);
  lines.push(`Dolu kayıt: **${replay.files}/${replay.allFiles}** \`.bin\` (boş dosyalar ölçüme alınmaz).`);
  lines.push(`Eşleme: ${replay.roles ? `\`${replay.roles.key}\` → ${JSON.stringify(replay.roles.fieldRoles)} (birim ${replay.roles.unit})` : "YOK — ölçüm yapılamaz"}`);
  lines.push("Zincir: `pointsOf` → `buildDataGrid` → `analyzeLiveCells` → `buildUpProposals` → canlı `2/2` kapısı.");
  lines.push(`Replay seti: **${turns} kümülatif analiz öneki** + **${segments} tarama dilimi** (nokta sırası; BLE/zaman iddiası değil).`);
  lines.push("Öneri tespit değildir; ham/bekleyen/gösterilen sütunları yalnız hayalet öneri ölçümüdür.");
  lines.push("");

  if (!measured.length) {
    lines.push(`**Ölçülemedi:** ${replay.error || "hiçbir kayıt replay edilemedi"}.`);
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, `${lines.join("\n")}\n`);
    for (const line of lines) console.log(line);
    return {
      reportPath: REPORT_PATH,
      files: replay.files,
      measured: 0,
      analysis: null,
      slices: null,
      records: replay.records,
    };
  }

  const records = [];
  const analysisAudits = [];
  const sliceAudits = [];
  for (const record of measured) {
    const analysisGate = createBuildUpStabilityGate();
    const sliceGate = createBuildUpStabilityGate();
    const analysis = auditSteps(record.analysis, analysisGate);
    const slices = auditSteps(record.slices, sliceGate);
    analysisAudits.push(analysis);
    sliceAudits.push(slices);
    records.push({ ...record, analysisAudit: analysis, sliceAudit: slices });
  }
  const analysis = sumAudits(analysisAudits);
  const slices = sumAudits(sliceAudits);
  const rate = (shown, raw) => raw > 0 ? `${round((shown / raw) * 100, 1)}%` : "—";

  lines.push("## Özet");
  lines.push("");
  lines.push("| akış | kayıt | adım | ham | bekleyen | gösterilen | süzülen | kararlı referans | yanlış gösterim | gizlenen kararlı | gösterim |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  lines.push(`| analiz öneki | ${measured.length} | ${analysis.steps} | ${analysis.raw} | ${analysis.pending} | ${analysis.visible} | ${analysis.filtered} | ${analysis.stableReference} | ${analysis.shownTransient} | ${analysis.hiddenStable} | ${rate(analysis.visible, analysis.raw)} |`);
  lines.push(`| tarama dilimi | ${measured.length} | ${slices.steps} | ${slices.raw} | ${slices.pending} | ${slices.visible} | ${slices.filtered} | ${slices.stableReference} | ${slices.shownTransient} | ${slices.hiddenStable} | ${rate(slices.visible, slices.raw)} |`);
  lines.push("");
  lines.push("`kararlı referans` = ham önerinin bir sonraki adımda aynı kimlikle bulunması. `yanlış gösterim` = gösterilen önerinin sonraki adımda bulunmaması. `gizlenen kararlı` = sonraki adımda bulunan ham önerinin bu adımda gösterilmemesi. Son adım kalite sayaçlarına girmez.");
  lines.push("");

  lines.push("## Kayıt başına");
  lines.push("");
  lines.push("| kayıt | kaynak | nokta | hücre | boşluk | tam öneri | analiz ham/gösterilen | dilim ham/gösterilen | ilk gösterim (analiz) |");
  lines.push("|---|---|---:|---:|---:|---:|---:|---:|---:|");
  for (const record of records) {
    const first = record.analysisAudit.firstVisibleIndex;
    lines.push(`| ${record.file} | ${record.source} | ${record.points} | ${record.cells} | ${record.voids} | ${record.fullProposals.length} | ${record.analysisAudit.raw} / ${record.analysisAudit.visible} | ${record.sliceAudit.raw} / ${record.sliceAudit.visible} | ${fmt(first)} |`);
  }
  const errors = replay.records.filter((record) => record.error);
  if (errors.length) {
    lines.push("");
    lines.push("### Ölçülemeyen kayıtlar");
    lines.push("");
    for (const record of errors) lines.push(`- \`${record.file}\`: ${record.error}`);
  }

  lines.push("");
  lines.push("## Ölçüm sınırları");
  lines.push("");
  lines.push("- Replay, kayıttaki **nokta sırasına** göre kümülatif önek ve eşit dilimlerdir; gerçek zaman/BLE ritmi değildir.");
  lines.push("- Analiz önekleri canlı panelin büyüyen nokta akışını temsil eder; ızgara/pencere yeniden çözümü `buildDataGrid({ frame: null })` ile sabitlenir.");
  lines.push("- Kapı her kayıt için sıfırdan kurulur; kayıtlar arasında aday taşınmaz.");
  lines.push("- \"Yanlış/gizlenen\" sayaçları bir sonraki adıma dayanıklılık vekilidir, saha gerçeği değildir.");
  lines.push("");

  const firstAnalysis = records.find((record) => record.analysisAudit.visible > 0);
  lines.push("## Hüküm");
  lines.push("");
  lines.push(`- Ölçülen kayıt: **${measured.length}/${replay.files}** · replay adımı: **${analysis.steps + slices.steps}**`);
  lines.push(`- Ham öneri: analiz **${analysis.raw}** · dilim **${slices.raw}**`);
  lines.push(`- Canlı 2/2 kapısından gösterilen: analiz **${analysis.visible}** · dilim **${slices.visible}**`);
  lines.push(`- Gösterilen kayıt: ${firstAnalysis ? `**${records.filter((record) => record.analysisAudit.visible > 0).length}** (analiz)` : "**0** (analiz)"} · dilimde **${records.filter((record) => record.sliceAudit.visible > 0).length}**`);
  lines.push(`- Kararlı referans: analiz **${analysis.stableReference}** · dilim **${slices.stableReference}**; gizlenen kararlı: analiz **${analysis.hiddenStable}** · dilim **${slices.hiddenStable}**`);
  lines.push("- Bu rapor hiçbir üretim eşiğini/politikasını değiştirmez; canlıda 2/2 kapısı aynen kalır.");
  lines.push("");

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${lines.join("\n")}\n`);
  for (const line of lines) console.log(line);
  return {
    reportPath: REPORT_PATH,
    files: replay.files,
    measured: measured.length,
    analysis,
    slices,
    records,
    replay,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-insa/saha-replay.md",
];
