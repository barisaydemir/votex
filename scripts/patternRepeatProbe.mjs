#!/usr/bin/env node
/**
 * patternRepeatProbe.mjs — P4 ÖLÇÜM: sahadaki örüntü TEKRAR ediyor mu?
 *
 * Öneri (`reports/tarama/hedef-odakli-tarama-onerisi.md` → P4): örüntüye sınıf
 * ya da şekil adı yazmadan önce TEKRARLANABİLİRLİK ölçülmeli. Bu sonda üretim
 * desen izleyicisini (`ui/live/patternFollow.followPatternConsistency`) gerçek
 * kayıtlarda ardışık turlar boyunca koşar ve yalnız ŞUNU sayar:
 *
 *  - kaç turda kaç tespit üretildi,
 *  - kaç tespit için iki turun deseni KARŞILAŞTIRILABİLDİ (≥3 ortak kutu),
 *  - ölçülebilen çiftlerin desen tutarlılık metni kaç kez yazıldı.
 *
 * Hüküm: hiçbir kayıtta ölçülebilir çift yoksa "örüntü tekrarı ÖLÇÜLEMEDİ"
 * yazılır. Sınıf/şekil etiketi ÜRETİLMEZ (ölçümsüz etiket yasağı).
 *
 * ÇALIŞTIRMA (düz `node` olmaz):
 *   VOTEX_PATTERN_REPEAT_AUDIT=1 npx vitest run scripts/patternRepeatProbe.test.js
 *   (VOTEX_PATTERN_LIMIT=3 · VOTEX_PATTERN_TURNS=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/tarama/oruntu-tekrar.md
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
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { followPatternConsistency } from "../ui/live/patternFollow.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "tarama");

/** Ölçüm hassasiyeti (üretim varsayılanı). */
export const PATTERN_SENSITIVITY = 50;

const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/**
 * Bir kaydı `turns` tura böler (ARTIMLI dilimler: canlı akış gibi büyür) ve her
 * turda örüntü izleyicisini koşar.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number}} [options]
 */
export function measurePatternRepeat(file, roles, { turns = 3 } = {}) {
  const name = path.basename(file);
  let base64;
  try {
    base64 = fs.readFileSync(file).toString("base64");
  } catch (error) {
    return { name, error: `okunamadı: ${error?.message || error}` };
  }
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  if (!cols) return { name, error: "alan sütunları çözülemedi" };
  const rows = collected.rows;
  const count = Math.max(2, Math.floor(Number(turns) || 3));
  if (rows.length < count * 30) return { name, error: "satır az" };

  const ledger = createDetectionLedger();
  let planState = null;
  let previous = null;
  let detectionsTotal = 0;
  let measurable = 0;
  let texts = 0;
  const perTurn = [];

  for (let turn = 1; turn <= count; turn += 1) {
    const end = Math.floor((rows.length * turn) / count);
    const slice = rows.slice(0, end);
    const grid = stepGridPoints({
      rows: slice,
      stepIndex: findStepColumn(slice),
      signalOf: (row) => legacyRowMagnitude(row, cols),
    });
    if (!grid.ok) continue;
    const window = liveFrameFromBounds(dataPointBounds(grid.points));
    const plan = planLiveGrid({ frame: window.frame, points: grid.points, previous: planState });
    const frame = plan?.frame ?? window.frame;
    const built = buildDataGrid({
      points: grid.points,
      frame,
      gridRes: plan?.gridRes ?? 0,
      origin: plan?.origin ?? null,
    });
    planState = plan;
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity: PATTERN_SENSITIVITY,
      ledger,
    });
    const follow = followPatternConsistency({
      detections: analysis.detections,
      cells: built.cells,
      frame: built.frame,
      previous,
    });
    previous = follow.profiles;
    detectionsTotal += analysis.detections.length;
    measurable += follow.pairs.size;
    texts += [...follow.texts.values()].filter(Boolean).length;
    perTurn.push({
      turn,
      rows: end,
      cells: built.cells.length,
      detections: analysis.detections.length,
      pairs: follow.pairs.size,
      texts: [...follow.texts.values()].filter(Boolean).length,
    });
  }

  return {
    name,
    rows: rows.length,
    turns: perTurn.length,
    detectionsTotal,
    measurable,
    texts,
    perTurn,
  };
}

/** Havuz: ölçülebilir desen çifti var mı? */
export function patternRepeatSummary(records) {
  const measured = records.filter((rec) => !rec.error);
  const detections = measured.reduce((sum, rec) => sum + (rec.detectionsTotal || 0), 0);
  const measurable = measured.reduce((sum, rec) => sum + (rec.measurable || 0), 0);
  const texts = measured.reduce((sum, rec) => sum + (rec.texts || 0), 0);
  return {
    records: measured.length,
    detections,
    measurable,
    texts,
    share: detections ? round(measurable / detections, 3) : null,
  };
}

/** Ölçümü koş, raporu yaz. */
export function runPatternRepeatProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_PATTERN_LIMIT ?? 3) || 3);
  const span = Math.max(2, Number(turns ?? process.env.VOTEX_PATTERN_TURNS ?? 3) || 3);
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
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`örüntü tekrarı: ${files.length} kayıt × ${span} tur · ${dir}`);
  const records = files.map((file) => {
    const rec = measurePatternRepeat(file, roles, { turns: span });
    if (rec.error) {
      console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
      return rec;
    }
    console.log(
      `${rec.name} · ${rec.turns} tur · tespit ${rec.detectionsTotal}`
      + ` · ölçülebilir desen çifti ${rec.measurable} · tutarlılık metni ${rec.texts}`,
    );
    return rec;
  });
  const summary = patternRepeatSummary(records);
  const verdict = !summary.records
    ? "hiçbir kayıt ölçülemedi"
    : summary.measurable === 0
      ? "örüntü tekrarı bu kayıtlarda ÖLÇÜLEMEDİ (≥3 ortak kutu yok) — sınıf/şekil etiketi yazılmaz"
      : `ölçülebilir desen çifti ${summary.measurable}/${summary.detections} tespit (${summary.texts} tutarlılık metni)`;
  console.log(`sonuç: ${verdict}`);

  const lines = [
    "# Örüntü tekrarı — P4 ölçümü",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Zincir: \`stepGridPoints\` → \`planLiveGrid\` → \`buildDataGrid\` → \`analyzeLiveCells\` → \`followPatternConsistency\` (ÜRETİM izleyicisi)`,
    `- Tur: ${span} artımlı dilim (canlı akış gibi büyür) · hassasiyet %${PATTERN_SENSITIVITY}`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Kayıt başına",
    "",
    "| kayıt | satır | tur | tespit (toplam) | ölçülebilir desen çifti | tutarlılık metni |",
    "|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | ${rec.error} |`);
      continue;
    }
    lines.push(
      `| ${rec.name} | ${rec.rows} | ${rec.turns} | ${rec.detectionsTotal} | ${rec.measurable} | ${rec.texts} |`,
    );
  }
  lines.push(
    "",
    "## Havuz",
    "",
    `- Ölçülen kayıt: ${summary.records} · tespit: ${summary.detections}`,
    `- Ölçülebilir desen çifti: ${summary.measurable} (pay ${summary.share === null ? "—" : `%${Math.round(summary.share * 100)}`})`,
    `- Tutarlılık metni yazılan: ${summary.texts}`,
    "",
    "## Sonuç (ölçülen sayıdan türetildi)",
    "",
    `- ${verdict}`,
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Desen `cellPattern` korelasyonunu kullanır (≥3 ortak kutu ister); altında gösterge yazılmaz.",
    "- Turlar artımlı dilimlerdir; gerçek BLE zamanlaması ve operatör etkileşimi yoktur.",
    "- \"Aynı cisim\" iddiası burada kurulmaz: defter kimliği korunuyorsa çift vardır.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "oruntu-tekrar.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`rapor: ${reportPath}`);
  return { files: files.length, turns: span, records, summary, verdict, reportPath };
}

if (process.argv[1] && process.argv[1].endsWith("patternRepeatProbe.mjs")) {
  console.error("Bu sonda Vite gerektirir: VOTEX_PATTERN_REPEAT_AUDIT=1 npx vitest run scripts/patternRepeatProbe.test.js");
  process.exitCode = 2;
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/tarama/oruntu-tekrar.md",
];
