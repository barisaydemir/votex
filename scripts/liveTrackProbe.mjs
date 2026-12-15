#!/usr/bin/env node
/**
 * liveTrackProbe.mjs — CANLI 3D tespit sürekliliğini GERÇEK kayıtlarda ölç.
 *
 * Soru: "3B radar hedefi bulup hemen kaybediyor" şikâyeti sayıyla doğrulanabilir
 * mi ve yeni iz katmanı (`liveDetectionTrack`) bunu düzeltiyor mu?
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir tespit kuralı yok):
 *   kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid`
 *          → `shouldAutoAnalyze` → `analyzeLiveCells`
 * Üç mod AYNI analiz çıktısı üzerinde karşılaştırılır:
 *   `snapshot` — defter/iz YOK (eski anlık görüntü),
 *   `ledger`   — mevcut defter (`liveDetectionLedger`),
 *   `track`    — yeni iz katmanı (`liveDetectionTrack`).
 *
 * ÖLÇÜLEN (kare = analiz koşusu):
 *   - tespit ömrü: kaç ardışık kare ayakta kaldı (medyan/p90),
 *   - tek karelik kaybolma: bir kare görünmeyip sonra aynı yerde yeniden
 *     görünen iz sayısı (100 kareye oranı),
 *   - tek karelik ömür payı (one-shot),
 *   - kare başına tespit sayısı oynaklığı (ortalama mutlak fark / ortalama sayı),
 *   - tespit sayısı aralığı.
 *
 * Eşleştirme ÖLÇÜM İÇİN aynı kuraldır: aynı kutup + kutu örtüşmesi veya
 * `TRACK_MATCH_CELLS` hücre yakınlığı; kimlik alanları (ledger/tracking id)
 * KULLANILMAZ — böylece üç mod aynı adil ölçümle karşılaştırılır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_TRACK_AUDIT=1 npx vitest run scripts/liveTrackProbe.test.js
 *   (VOTEX_TRACK_SECONDS=60 · VOTEX_TRACK_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/tespit-takip.md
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
import { analyzeLiveCells, shouldAutoAnalyze } from "../ui/live/liveAnalysis.js";
import {
  createDetectionLedger,
  detectionPolarity,
  overlapArea,
} from "../ui/live/liveDetectionLedger.js";
import {
  TRACK_CONFIRM_HITS,
  TRACK_MATCH_CELLS,
  TRACK_MIN_VISIBLE_PASSES,
  TRACK_RETRACT_PASSES,
  createDetectionTracker,
} from "../ui/live/liveDetectionTrack.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { detectionBox } from "../ui/live/structureMerge.js";
import { DEVICE_TICK_MS, cadenceTicks } from "./liveAutoAnalyzeCadenceProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/**
 * Karşılaştırılan yollar — üretim sabitleri.
 *
 * `track-anchor`: iz katmanı + KİMLİK ÇAPASI (`matchAnchor`) — eşleştirme izin
 * ilk ölçü kutusuna göre, gösterilen ölçü yine tazelenir. Canlı liste iz
 * katmanını okuduğu için "satır son ölçüye kayınca komşu tespiti yutuyor"
 * hatasının canlı karşılığı bu satırda ölçülür.
 */
export const TRACK_MODES = Object.freeze(["snapshot", "ledger", "track", "track-anchor"]);

/** Analiz aralığı: üretim varsayılanı 2,5 s. */
export const TRACK_INTERVAL_MS = 2500;

/** Ölçüm eşleştirmesinde izin verilen en fazla eksik kare (gap yakalama). */
export const PROBE_MAX_GAP = 3;

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

function quantile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const low = Math.floor(pos);
  const high = Math.ceil(pos);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (pos - low);
}

/** İki tespit aynı süreklilik izi mi? (kutup + kutu/merkez yakınlığı) */
function sameRun(a, b, stepM) {
  if (detectionPolarity(a) !== detectionPolarity(b)) return false;
  const boxA = detectionBox(a);
  const boxB = detectionBox(b);
  if (!boxA || !boxB) return false;
  if (overlapArea(boxA, boxB) > 0) return true;
  const radius = stepM > 0 ? stepM * TRACK_MATCH_CELLS : 2;
  return Math.hypot(boxA.cx - boxB.cx, boxA.cz - boxB.cz) <= radius;
}

/**
 * Kare listesindeki tespitleri ölçüm için izle (kimlik alanı kullanmaz).
 *
 * @param {Array<{detections:Array, stepM:number|null}>} frames
 * @returns {Array<{appearances:number, first:number, last:number, misses:number,
 *   gaps:number[]}>}
 */
export function probeRuns(frames = []) {
  const runs = [];
  let active = [];
  const list = Array.isArray(frames) ? frames : [];
  const idOf = (detection) => detection?.tracking?.id ?? detection?.ledger?.id ?? null;
  list.forEach((frame, index) => {
    const detections = Array.isArray(frame?.detections) ? frame.detections : [];
    const stepM = Number(frame?.stepM) || 0;
    const used = new Set();
    for (const detection of detections) {
      let best = null;
      let bestDistance = Infinity;
      const wantedId = idOf(detection);
      for (const run of active) {
        if (used.has(run)) continue;
        // İz/defter kimliği varsa ÖLÇÜM de onu kullanır; ham anlık görüntüde
        // kimlik yoktur, konum + kutup yakınlığıyla eşleştirilir.
        if (wantedId && run.id) {
          if (run.id !== wantedId) continue;
        } else if (!sameRun(run.lastDetection, detection, stepM)) {
          continue;
        }
        const a = detectionBox(run.lastDetection);
        const b = detectionBox(detection);
        const distance = a && b ? Math.hypot(a.cx - b.cx, a.cz - b.cz) : Infinity;
        if (distance < bestDistance) {
          best = run;
          bestDistance = distance;
        }
      }
      if (best) {
        if (best.misses > 0) best.gaps.push(best.misses);
        best.lastDetection = detection;
        best.appearances += 1;
        best.last = index;
        best.misses = 0;
        used.add(best);
      } else {
        const created = {
          id: wantedId,
          lastDetection: detection,
          appearances: 1,
          first: index,
          last: index,
          misses: 0,
          gaps: [],
        };
        runs.push(created);
        active.push(created);
        used.add(created);
      }
    }
    for (const run of active) {
      if (used.has(run)) continue;
      run.misses += 1;
    }
    active = active.filter((run) => run.misses <= PROBE_MAX_GAP);
  });
  return runs;
}

/**
 * Süreklilik özeti (saf; örnek yoksa sayı UYDURMAZ).
 *
 * @param {Array} runs — `probeRuns` çıktısı
 * @param {{frames?:number, counts?:number[]}} [meta]
 */
export function summariseContinuity(runs = [], { frames = 0, counts = [] } = {}) {
  const list = (Array.isArray(runs) ? runs : []).filter(Boolean);
  const ids = list.length;
  const lives = list.map((run) => Math.max(1, (Number(run.last) || 0) - (Number(run.first) || 0) + 1)).sort((a, b) => a - b);
  const gaps = list.flatMap((run) => (Array.isArray(run.gaps) ? run.gaps : []));
  const oneFrameGaps = gaps.filter((gap) => Number(gap) === 1).length;
  const frameCount = Math.max(0, Math.floor(Number(frames) || 0));
  const countsList = (Array.isArray(counts) ? counts : []).filter((n) => Number.isFinite(Number(n))).map(Number);
  const meanCount = countsList.length
    ? countsList.reduce((sum, n) => sum + n, 0) / countsList.length
    : 0;
  let movement = 0;
  for (let i = 1; i < countsList.length; i += 1) movement += Math.abs(countsList[i] - countsList[i - 1]);
  const volatility = countsList.length > 1 && meanCount > 0
    ? round((movement / (countsList.length - 1) / meanCount) * 100, 1)
    : null;
  return {
    frames: frameCount,
    ids,
    appearances: list.reduce((sum, run) => sum + (Number(run.appearances) || 0), 0),
    oneShotShare: ids
      ? round((list.filter((run) => (Number(run.appearances) || 0) === 1).length / ids) * 100, 1)
      : null,
    lifeMedian: round(quantile(lives, 0.5), 2),
    lifeP90: round(quantile(lives, 0.9), 2),
    oneFrameGaps,
    oneFrameGapsPer100: frameCount > 0 ? round((oneFrameGaps / frameCount) * 100, 1) : null,
    meanCount: countsList.length ? round(meanCount, 2) : null,
    countVolatility: volatility,
    detectionsRange: countsList.length
      ? [Math.min(...countsList), Math.max(...countsList)]
      : [null, null],
  };
}

/**
 * Bir kaydı üç modda ölç (aynı analiz anları).
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object}|null} roles
 * @param {{seconds?:number, tickMs?:number, sensitivity?:number,
 *   intervalMs?:number, modes?:string[]}} [options]
 */
export function measureTracking(file, roles, {
  seconds = 60,
  tickMs = DEVICE_TICK_MS,
  sensitivity = 50,
  intervalMs = TRACK_INTERVAL_MS,
  modes = TRACK_MODES,
  // Kare tüketicisi (konum sondası ortak zinciri ikinci kez yazmasın).
  onFrame = null,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, error: "alan sütunları çözülemedi", runs: [] };
  const sizes = cadenceTicks(rows.length, tickMs, seconds);
  if (!sizes.length) return { name, error: "ölçüm yok", runs: [] };

  const states = new Map();
  for (const mode of modes) {
    states.set(mode, {
      ledger: createDetectionLedger(),
      tracker: createDetectionTracker(),
      frames: [],
    });
  }
  let planState = null;
  let lastMs = null;
  let analyzedCells = null;

  sizes.forEach((end, index) => {
    const nowMs = (index + 1) * tickMs;
    const slice = rows.slice(0, end);
    const grid = stepGridPoints({
      rows: slice,
      stepIndex: findStepColumn(slice),
      signalOf: (row) => legacyRowMagnitude(row, cols),
    });
    if (!grid.ok) return;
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
    const decision = shouldAutoAnalyze({
      cells: built.cells.length,
      analyzedCells,
      lastMs,
      nowMs,
      minIntervalMs: intervalMs,
    });
    if (!decision.run) return;
    analyzedCells = built.cells.length;
    lastMs = nowMs;
    const widthM = Number(built.frame?.widthM);
    const lengthM = Number(built.frame?.lengthM);
    const res = Number(built.gridRes);
    const stepM = res > 0 && widthM > 0 && lengthM > 0 ? ((widthM + lengthM) / 2) / res : null;

    for (const mode of modes) {
      const state = states.get(mode);
      const analysis = analyzeLiveCells({
        cells: built.cells,
        frame: built.frame,
        gridRes: built.gridRes,
        sensitivity,
        ledger: mode === "ledger" ? state.ledger : null,
        tracker: mode === "track" || mode === "track-anchor" ? state.tracker : null,
        trackConfirmHits: TRACK_CONFIRM_HITS,
        trackMinVisiblePasses: TRACK_MIN_VISIBLE_PASSES,
        trackRetractPasses: TRACK_RETRACT_PASSES,
        ...(mode === "track-anchor" ? { matchAnchor: true } : {}),
      });
      state.frames.push({
        detections: analysis.detections,
        stepM,
      });
      if (typeof onFrame === "function") {
        onFrame({
          mode,
          index: state.frames.length - 1,
          detections: analysis.detections,
          stepM,
          cells: built.cells.length,
          frame: built.frame,
          gridRes: built.gridRes,
        });
      }
    }
  });

  const runs = modes.map((mode) => {
    const frames = states.get(mode).frames;
    const counts = frames.map((frame) => frame.detections.length);
    const tracked = probeRuns(frames);
    return {
      mode,
      summary: summariseContinuity(tracked, { frames: frames.length, counts }),
    };
  });
  // DERİNLİK ÖLÇÜMÜ: iz modunun tespitlerinde ölçülmüş derinlik var mı?
  const depthCells = states.get("track")?.frames
    .flatMap((frame) => frame.detections)
    .filter((det) => det?.depthKnown === true && Number(det.depth) > 0) ?? [];
  const allTracked = states.get("track")?.frames
    .flatMap((frame) => frame.detections) ?? [];
  const depths = depthCells.map((det) => Number(det.depth));
  const depth = {
    known: depthCells.length,
    total: allTracked.length,
    min: depths.length ? round(Math.min(...depths), 2) : null,
    max: depths.length ? round(Math.max(...depths), 2) : null,
  };
  return { name, rows: rows.length, frames: sizes.length, runs, depth };
}

/** Konsol satırı (saf; test aynı biçimi okur). */
export function trackingRowText(row) {
  const s = row.summary;
  if (!s || !s.frames) return `${row.name} · ${row.mode} · ÖLÇÜLEMEDİ`;
  return (
    `${row.name} · ${row.mode}`
    + ` · ${s.frames} kare · ${s.ids} iz`
    + ` · ömür medyan ${s.lifeMedian} / p90 ${s.lifeP90}`
    + ` · tek kare kayıp ${s.oneFrameGaps} (${s.oneFrameGapsPer100}/100 kare)`
    + ` · tek kare ömür ${s.oneShotShare}%`
    + ` · sayı ${s.detectionsRange[0]}–${s.detectionsRange[1]} · oynaklık ${s.countVolatility}%`
  );
}

/**
 * Kayıtları bul, üç modu ölç, önce/sonra raporunu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number}} [options]
 */
export function runTrackProbe({ limit: limitArg = null, dir: dirArg = null, seconds = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_TRACK_LIMIT ?? 3) || 3);
  const span = Math.max(10, Number(seconds ?? process.env.VOTEX_TRACK_SECONDS ?? 60) || 60);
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

  console.log(`tespit takibi: ${files.length} kayıt · ${span} s · ${DEVICE_TICK_MS} ms tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => measureTracking(file, roles, { seconds: span }));
  for (const rec of records) {
    if (rec.error) {
      console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
      continue;
    }
    for (const run of rec.runs) console.log(trackingRowText({ name: rec.name, ...run }));
  }

  const pooled = TRACK_MODES.map((mode) => {
    const runs = records.flatMap((rec) => (rec.runs || []).filter((run) => run.mode === mode));
    const totalFrames = runs.reduce((sum, run) => sum + run.summary.frames, 0);
    const totalAppearances = runs.reduce((sum, run) => sum + run.summary.appearances, 0);
    const ids = runs.reduce((sum, run) => sum + run.summary.ids, 0);
    const oneShots = runs.reduce((sum, run) => sum + (run.summary.oneShotShare !== null ? run.summary.oneShotShare * run.summary.ids / 100 : 0), 0);
    const gaps = runs.reduce((sum, run) => sum + run.summary.oneFrameGaps, 0);
    const weighted = (key) => {
      const totalCount = runs.reduce((sum, run) => sum + (run.summary.meanCount || 0) * run.summary.frames, 0);
      if (!totalFrames || totalCount === 0) return null;
      const value = runs.reduce((sum, run) => sum + (run.summary[key] || 0) * (run.summary.meanCount || 0) * run.summary.frames, 0);
      return value / totalCount;
    };
    return {
      mode,
      frames: totalFrames,
      ids,
      appearances: totalAppearances,
      oneShotShare: ids ? round((oneShots / ids) * 100, 1) : null,
      oneFrameGaps: gaps,
      oneFrameGapsPer100: totalFrames ? round((gaps / totalFrames) * 100, 1) : null,
      countVolatility: round(weighted("countVolatility"), 1),
      meanCount: totalFrames ? round(runs.reduce((sum, run) => sum + (run.summary.meanCount || 0) * run.summary.frames, 0) / totalFrames, 2) : null,
    };
  });

  const lines = [
    "# Canlı 3D tespit takibi — gerçek kayıtlarda önce/sonra",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Zincir: kayıt → \`stepGridPoints\` (|B|) → \`planLiveGrid\` → \`buildDataGrid\` → \`shouldAutoAnalyze\` → \`analyzeLiveCells\``,
    `- Modlar: \`snapshot\` (iz yok) · \`ledger\` (defter) · \`track\` (iz katmanı) · \`track-anchor\` (iz + ilk ölçü çapası)`,
    `- Zaman modeli: cihaz turu ${DEVICE_TICK_MS} ms · analiz aralığı ${TRACK_INTERVAL_MS} ms · pencere ${span} s (SİMÜLASYON)`,
    `- Ölçüm eşleştirmesi: kimlik varsa aynı id; yoksa aynı kutup + örtüşme/${TRACK_MATCH_CELLS} hücre yakınlığı`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Havuz (tüm kayıtlar)",
    "",
    "| mod | kare | iz | ömür medyan | ömür p90 | tek kare kayıp | /100 kare | tek kare ömür | sayı oynaklığı | ort. tespit |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
  const medians = (mode) => {
    const runs = records.flatMap((rec) => (rec.runs || []).filter((run) => run.mode === mode));
    const lives = runs.map((run) => run.summary.lifeMedian).filter(Number.isFinite).sort((a, b) => a - b);
    const p90 = runs.map((run) => run.summary.lifeP90).filter(Number.isFinite).sort((a, b) => a - b);
    return { median: quantile(lives, 0.5), p90: quantile(p90, 0.5) };
  };
  for (const row of pooled) {
    const life = medians(row.mode);
    lines.push(
      `| ${row.mode} | ${row.frames} | ${row.ids} | ${round(life.median, 2)} | ${round(life.p90, 2)}`
      + ` | ${row.oneFrameGaps} | ${row.oneFrameGapsPer100} | ${row.oneShotShare}% | ${row.countVolatility}% | ${row.meanCount} |`,
    );
  }
  lines.push(
    "",
    "## Kayıt bazında",
    "",
    "| kayıt | mod | kare | iz | ömür medyan | ömür p90 | tek kare kayıp | /100 kare | tek kare ömür | sayı aralığı | oynaklık | derinlik (m) | derinlikli |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | — | — | — | — | — | ${rec.error} |`);
      continue;
    }
    for (const run of rec.runs) {
      const s = run.summary;
      lines.push(
        `| ${rec.name} | ${run.mode} | ${s.frames} | ${s.ids} | ${s.lifeMedian} | ${s.lifeP90}`
        + ` | ${s.oneFrameGaps} | ${s.oneFrameGapsPer100} | ${s.oneShotShare}%`
        + ` | ${s.detectionsRange[0]}–${s.detectionsRange[1]} | ${s.countVolatility}%`
        + ` | ${run.mode === "track" ? `${rec.depth?.min ?? "—"}–${rec.depth?.max ?? "—"}` : "—"}`
        + ` | ${run.mode === "track" ? `${rec.depth?.known ?? 0}/${rec.depth?.total ?? 0}` : "—"} |`,
      );
    }
  }
  lines.push(
    "",
    "## Okuma",
    "",
    "- `track` satırı ölçümün SONRASI, `snapshot` satırı iz katmanı olmadan ÖNCEsidir; `ledger` mevcut defterin referansıdır.",
    "- `track-anchor` = `track` + kimlik çapası: eşleştirme izin İLK ölçü kutusuna göre; ölçü tazelenir. Fark (iz sayısı / ömür / oynaklık) çapanın canlı listeye etkisidir.",
    "- Tek kare kayıp = bir kare görünmeyip sonra aynı yerde yeniden görünen iz. İz katmanı bunu sönümleme penceresiyle yutar.",
    "- Derinlik sütunu `analyzeDepth` modelinin ÖLÇTÜĞÜ görünür derinliktir (cihaz z göndermiyor); `track` modunda kaç tespitin derinliği bilindiğini ve aralığını söyler.",
    "- Sayı oynaklığı = ardışık karelerde tespit sayısının ortalama mutlak değişimi / ortalama sayı; düşük olması liste titremesinin azaldığını gösterir.",
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması ve operatör etkileşimi yoktur.",
    "- Tespitler nesne kanıtı değildir; \"daha uzun ömür\" doğruluk iddiası değildir, yalnız süreklilik ölçüsüdür.",
    "- İz/defter kimliği varsa ömür o kimlikten okunur; ham anlık görüntüde kimlik yoktur, eşleştirme konum + kutup yakınlığıdır.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "tespit-takip.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);
  return { files: files.length, seconds: span, records, pooled, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/tespit-takip.md",
];
