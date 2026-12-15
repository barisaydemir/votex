#!/usr/bin/env node
/**
 * timeFusionReplayProbe.mjs — konum+zaman birleştirmesini KAYITLA yeniden oynatır.
 *
 * Soru (operatör, 2026-12-03): "konum verisi ve saat bilgisi ikisi de
 * bilgisayardan; birleştirmede ne kadar başarılıyız?" Bu sonda ÜRETİM
 * zincirini gerçek kayıtla koşar ve ESKİ ↔ YENİ sayıları yan yana yazar:
 *
 *   kayıt → assembler (satırlar) → `parseArrivals` (varış damgaları)
 *        → DEMET kümeleme (≤3 ms) → oturum kadansı (`cadence`)
 *        → demet-farkında etkin zamanlar (`burstEffectiveTimes`)
 *        → oturum kapısı (`sessionSilenceGateMs`)
 *        → sabit ölçüm (`fixUncertainty`)
 *        → `analyzeLiveCells` İKİ defterle: saf örtüşme ↔ dt genişletmeli
 *
 * SAYILAR: varış aralığı dağılımı, demet boyu, kadans/p90, kapı (hızlı/yavaş
 * cihaz simülasyonu), zaman belirsizliği, kimlik kaybı (eklenen) ve kayma.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_TIME_FUSION_AUDIT=1 npx vitest run scripts/timeFusionReplayProbe.test.js
 *   (isteğe bağlı: VOTEX_FUSION_RECORD=<dosya> · VOTEX_FUSION_TURNS=24)
 * Çıktı: reports/kayit-analizi/zaman-konum-birlestirme.md + .json
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { LINK_SILENT_MS } from "../ui/device/linkHealth.js";
import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows } from "../ui/device/btStream.js";
import {
  BURST_MAX_GAP_MS,
  burstEffectiveTimes,
  createCadenceMeter,
  sessionSilenceGateMs,
} from "../ui/device/cadence.js";
import { fixUncertainty } from "../ui/live/fixUncertainty.js";
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { STEP_GRID_FREEZE, findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { detectionBox } from "../ui/live/structureMerge.js";
import { parseArrivals } from "./clockArrivalProbe.mjs";
import { chunkSizes, movementStats } from "./liveAnalysisChurnProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "kayit-analizi");

/** Ölçülen kayıt (operatör: cihaz-ble-20261203-092952). */
export const DEFAULT_RECORD = "cihaz-ble-20261203-092952-379";

/** |B| varsayılan sütunu (0 tabanlı; kayıtta başlık yok — adsız alanlar). */
export const SIGNAL_COLUMN = 9;
export const REPORT_NAME = "zaman-konum-birlestirme.md";
export const EVIDENCE_NAME = "zaman-konum-birlestirme.json";

/** Varış aralığı kovaları (ms) — sınırlar [min, max] KAPALI aralıktır. */
export const GAP_BUCKETS = Object.freeze([
  { label: "≤3 ms (demet içi)", min: 0, max: 3 },
  { label: "4–20 ms", min: 4, max: 20 },
  { label: "21–40 ms", min: 21, max: 40 },
  { label: "41–70 ms", min: 41, max: 70 },
  { label: "71–200 ms", min: 71, max: 200 },
  { label: ">200 ms", min: 201, max: Infinity },
]);

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** Aralık dağılımı: her kovada sayı + yüzde (toplam aralık = payda). */
export function gapBuckets(gaps) {
  const list = (Array.isArray(gaps) ? gaps : [])
    .filter((v) => v !== null && v !== undefined && v !== "")
    .map(Number)
    .filter((v) => Number.isFinite(v));
  const total = list.length;
  const rows = GAP_BUCKETS.map((bucket) => {
    const count = list.filter((v) => v >= bucket.min && v <= bucket.max).length;
    return { label: bucket.label, count, share: total ? round((100 * count) / total, 1) : null };
  });
  const max = total ? Math.max(...list) : null;
  return { total, rows, max };
}

/**
 * Varış zamanlarını DEMETLERE kümeler (≤3 ms aynı demet). Her demet
 * `{first, count, start, end}` taşır — `first` satır indeksidir.
 */
export function burstClusters(times) {
  const list = (Array.isArray(times) ? times : [])
    .map((t, i) => ({ t: Number(t), i }))
    .filter((x) => Number.isFinite(x.t));
  const clusters = [];
  for (const item of list) {
    const last = clusters[clusters.length - 1];
    if (last && item.t - last.end <= BURST_MAX_GAP_MS) {
      last.end = item.t;
      last.count += 1;
    } else {
      clusters.push({ first: item.i, start: item.t, end: item.t, count: 1 });
    }
  }
  const sizes = clusters.map((c) => c.count).sort((a, b) => a - b);
  const clustered = clusters.reduce((sum, c) => sum + (c.count > 1 ? c.count : 0), 0);
  return {
    clusters,
    count: clusters.length,
    medianSize: sizes.length ? sizes[Math.floor(sizes.length / 2)] : null,
    maxSize: sizes.length ? sizes[sizes.length - 1] : null,
    shareClustered: list.length ? round((100 * clustered) / list.length, 1) : null,
  };
}

/**
 * 12 alanın herhangi biri SATIR BAŞINA monoton artan tamsayı mı?
 *
 * Ölçüt: değerlerin ≥%90'ı tamsayı, her adım >0 ve son değer ilkinden büyük
 * (boşluk/atlama serbest). Uyan sütun yoksa `index: null` — "yok" hükmü.
 */
export function counterColumnOf(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => Array.isArray(r));
  if (list.length < 8) return { index: null, note: "satır az" };
  const width = Math.max(...list.map((r) => r.length));
  let best = null;
  for (let col = 0; col < width; col += 1) {
    const values = list.map((r) => Number(r[col])).filter((v) => Number.isFinite(v));
    if (values.length < list.length * 0.9) continue;
    if (!values.every((v) => Number.isInteger(v))) continue;
    let steps = 0;
    let ok = 0;
    for (let i = 1; i < values.length; i += 1) {
      const d = values[i] - values[i - 1];
      if (d === 0) continue;
      steps += 1;
      if (d > 0) ok += 1;
    }
    const share = steps ? round((100 * ok) / steps, 1) : 0;
    if (!best || share > best.increaseShare) best = { index: col, increaseShare: share, steps };
    if (steps >= values.length * 0.5 && ok === steps && values[values.length - 1] > values[0]) {
      return { index: col, note: "monoton tamsayı sütun bulundu", steps, best };
    }
  }
  // En iyi aday bile monoton değilse "yok" — ama nerede olduğu rapor edilir.
  return { index: null, note: "monoton tamsayı sütun yok", best };
}

/** Metrik özet: sayı/medyan/p90 (kayma ve belirsizlik için). */
function summary(values) {
  const list = (Array.isArray(values) ? values : [])
    .filter((v) => v !== null && v !== undefined && v !== "")
    .map(Number)
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!list.length) return { count: 0, median: null, p90: null };
  return {
    count: list.length,
    median: list[Math.floor(list.length / 2)],
    p90: list[Math.min(list.length - 1, Math.floor(0.9 * list.length))],
  };
}

/**
 * Kaydı yeniden oynatır: demet-farkında damga, oturum kapısı, belirsizlik ve
 * iki defterin (saf örtüşme ↔ dt genişletmeli) kimlik kaybı/kayma sayıları.
 */
export function replayFusion(file, arrivalsFile, {
  turns = 24,
  sensitivity = 50,
  freeze = STEP_GRID_FREEZE,
} = {}) {
  const name = path.basename(file).replace(/\.bin$/i, "");
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const rows = collected.rows;
  // Kayıt 12 adsız sütun taşır (başlık satırı YOK): hangi sütunun |B| olduğu
  // varsayılır — `SIGNAL_COLUMN` (10. sütun). İki eşleştirme kuralı AYNI
  // veriyle karşılaştırıldığı için hüküm bu varsayıma bağlıdır.
  const signalOf = (row) => {
    const v = Math.abs(Number(row[SIGNAL_COLUMN]));
    return Number.isFinite(v) ? v : 0;
  };
  const arrivals = parseArrivals(fs.readFileSync(arrivalsFile, "utf8")).rows;
  const n = Math.min(rows.length, arrivals.length);
  if (n < 8) return { name, error: "ölçüm için satır az" };

  // 1) HAM aralıklar (bilgisayar saatı) — eski sayılar.
  const rawTimes = arrivals.slice(0, n).map((a) => a.ms);
  const rawGaps = [];
  for (let i = 1; i < rawTimes.length; i += 1) rawGaps.push(rawTimes[i] - rawTimes[i - 1]);
  const gaps = gapBuckets(rawGaps);

  // 2) DEMETLER + OTURUM KADANSI (demetler arası boşluklardan).
  const burst = burstClusters(rawTimes);
  const cadence = createCadenceMeter();
  for (let i = 1; i < burst.clusters.length; i += 1) {
    cadence.sampleGap(burst.clusters[i].start - burst.clusters[i - 1].end);
  }
  const cadenceMs = cadence.cadenceMs();
  const p90Ms = cadence.p90Ms();

  // 3) DEMET-FARKINDA ETKİN ZAMANLAR (ham korunur).
  const effective = new Array(n);
  for (const cluster of burst.clusters) {
    const times = burstEffectiveTimes(cluster.end, cluster.count, cadenceMs);
    for (let k = 0; k < cluster.count; k += 1) {
      const index = cluster.first + k;
      if (index < n) effective[index] = times[k];
    }
  }
  // Etkin aralıklar (kare düzeyinde) — demet içi 0–3 ms kaybolur.
  const effectiveGaps = [];
  for (let i = 1; i < n; i += 1) {
    if (Number.isFinite(effective[i]) && Number.isFinite(effective[i - 1])) {
      effectiveGaps.push(effective[i] - effective[i - 1]);
    }
  }
  const effGaps = gapBuckets(effectiveGaps);

  // 4) KAPI: oturumdan (PROTON hızlı) + yavaş cihaz simülasyonu (p90 ×10).
  const gateFast = sessionSilenceGateMs({ baseMs: LINK_SILENT_MS, p90Ms, samples: cadence.count() });
  const slowP90 = p90Ms ? p90Ms * 10 : null;
  const gateSlow = sessionSilenceGateMs({ baseMs: LINK_SILENT_MS, p90Ms: slowP90, samples: cadence.count() });

  // 5) BELİRSİZLİK (sabit başına): demet boyu + kadans + jitter.
  const stepM = 0.3;
  const uncertainties = burst.clusters
    .map((c) => fixUncertainty({ cadenceMs, p90Ms, burstFrames: c.count, stepM }))
    .filter(Boolean);
  const timeUnc = summary(uncertainties.map((u) => u.timeUncertaintyMs));
  const posUnc = summary(uncertainties.map((u) => u.positionSigmaM));

  // 6) İKİ DEFTER: saf örtüşme ↔ dt genişletmeli (aynı turlar, aynı veri).
  const sizes = chunkSizes(n, turns);
  const runs = {};
  for (const mode of ["base", "time"]) {
    const ledger = createDetectionLedger();
    let planState = null;
    let frozenShape = null;
    let prevBoxes = new Map();
    let prevEndIndex = 0;
    const added = [];
    const moved = [];
    for (const end of sizes) {
      const slice = rows.slice(0, end);
      const grid = stepGridPoints({
        rows: slice,
        stepIndex: findStepColumn(slice),
        signalOf,
        frozen: frozenShape,
        freeze,
      });
      if (!grid.ok) continue;
      if (!frozenShape) frozenShape = { colCount: grid.colCount, rowCount: grid.rowCount };
      const window = liveFrameFromBounds(dataPointBounds(grid.points));
      const plan = planLiveGrid({ frame: window.frame, points: grid.points, previous: planState });
      const built = buildDataGrid({
        points: grid.points,
        frame: plan?.frame ?? window.frame,
        gridRes: plan?.gridRes ?? 0,
        origin: plan?.origin ?? null,
      });
      planState = plan;
      const dtMs = mode === "time" && prevEndIndex > 0
        ? effective[end - 1] - effective[prevEndIndex - 1]
        : null;
      const analysis = analyzeLiveCells({
        cells: built.cells,
        frame: built.frame,
        gridRes: built.gridRes,
        sensitivity,
        ledger,
        ...(Number.isFinite(dtMs) ? { dtMs: Math.max(0, Math.min(dtMs, 60000)) } : {}),
      });
      const boxes = new Map();
      for (const detection of analysis.detections) {
        const box = detectionBox(detection);
        if (!box) continue;
        const id = detection?.ledger?.id || "";
        boxes.set(id, box);
        const before = prevBoxes.get(id);
        if (before) moved.push(Math.hypot(box.cx - before.cx, box.cz - before.cz));
      }
      const prevIds = new Set(prevBoxes.keys());
      const ids = new Set(boxes.keys());
      added.push([...ids].filter((id) => !prevIds.has(id)).length);
      prevBoxes = boxes;
      prevEndIndex = end;
    }
    const move = movementStats(moved);
    runs[mode] = {
      added: added.reduce((a, b) => a + b, 0),
      turns: added.length,
      moveMedian: round(move.median, 2),
      moveP90: round(move.p90, 2),
    };
  }

  return {
    name,
    rows: n,
    seconds: round((rawTimes[n - 1] - rawTimes[0]) / 1000, 1),
    rate: round(n / ((rawTimes[n - 1] - rawTimes[0]) / 1000), 1),
    gaps,
    bursts: {
      count: burst.count,
      medianSize: burst.medianSize,
      maxSize: burst.maxSize,
      shareClustered: burst.shareClustered,
    },
    cadenceMs: round(cadenceMs, 1),
    p90Ms: round(p90Ms, 1),
    cadenceSamples: cadence.count(),
    gateFast,
    gateSlow,
    slowP90: round(slowP90, 1),
    effectiveGaps: effGaps,
    uncertainty: { timeMs: timeUnc, positionM: posUnc, stepM },
    counter: counterColumnOf(rows),
    runs,
  };
}

/** Raporu ÖLÇÜMDEN yazar (elle sayı yazılmaz). */
export function runTimeFusionProbe({ dir = null, record = DEFAULT_RECORD, outDir = OUT_DIR, turns = 24 } = {}) {
  const recDir = dir || path.join(APPDATA, "Votex", "recordings");
  const file = path.join(recDir, `${record}.bin`);
  const arrivalsFile = path.join(recDir, `${record}.arrivals.csv`);
  if (!fs.existsSync(file) || !fs.existsSync(arrivalsFile)) {
    return { ok: false, reason: "kayıt bulunamadı", file };
  }
  const result = replayFusion(file, arrivalsFile, { turns });
  if (result.error) return { ok: false, reason: result.error, file };
  fs.mkdirSync(outDir, { recursive: true });
  const json = path.join(outDir, EVIDENCE_NAME);
  fs.writeFileSync(json, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  const md = path.join(outDir, REPORT_NAME);
  writeSectionsReport({ reportPath: md, jsonPath: String(md).replace(/\.md$/, ".json"), lines: String(fusionReportText(result)).split("\n") });
  return { ok: true, reportPath: md, evidencePath: json, result };
}

/** Rapor metni — tüm sayılar ölçümden (`result`). */
export function fusionReportText(result) {
  const pct = (v) => (v === null ? "—" : `${String(v).replace(".", ",")} %`);
  const num = (v, d = 1) => (v === null ? "—" : String(v).replace(".", ","));
  const rows = result.gaps.rows
    .map((r) => `| ${r.label} | ${r.count} | ${pct(r.share)} |`)
    .join("\n");
  const effRows = result.effectiveGaps.rows
    .map((r) => `| ${r.label} | ${r.count} | ${pct(r.share)} |`)
    .join("\n");
  return [
    "## Konum + zaman birleştirmesi — kayıtla yeniden oynatma",
    "",
    `- Kayıt: \`${result.name}\` · ${result.rows} kare · ${num(result.seconds)} sn · ${num(result.rate)} kare/sn`,
    `- Demet: ${result.bursts.count} demet · medyan boy **${result.bursts.medianSize}** · en büyük **${result.bursts.maxSize}** · demetteki kare payı **${pct(result.bursts.shareClustered)}**`,
    `- Oturum kadansı: **${num(result.cadenceMs)} ms** · p90 **${num(result.p90Ms)} ms** · ${result.cadenceSamples} örnek`,
    `- Kapı: hızlı cihaz (PROTON) **${num(result.gateFast, 0)} ms** · yavaş cihaz simülasyonu (p90 ${num(result.slowP90)} ms) **${num(result.gateSlow, 0)} ms**`,
    "",
    "### Ham varış aralıkları (eski ölçüm)",
    "",
    "| Aralık | Kare | Pay |",
    "| --- | ---: | ---: |",
    rows,
    `- En büyük aralık: **${num(result.gaps.max, 0)} ms**`,
    "",
    "### Demet-farkında etkin aralıklar (yeni)",
    "",
    "| Aralık | Kare | Pay |",
    "| --- | ---: | ---: |",
    effRows,
    `- En büyük etkin aralık: **${num(result.effectiveGaps.max, 0)} ms**`,
    "",
    "### Belirsizlik (sabit başına)",
    "",
    `- Zaman: medyan **±${num(result.uncertainty.timeMs.median, 0)} ms** · p90 **±${num(result.uncertainty.timeMs.p90, 0)} ms**`,
    `- Konum: medyan **±${num(result.uncertainty.positionM.median, 2)} m** · p90 **±${num(result.uncertainty.positionM.p90, 2)} m** (hücre adımı ${num(result.uncertainty.stepM, 2)} m varsayımı)`,
    "",
    "### Cihaz sayacı",
    "",
    `- ${result.counter.index === null
      ? "**yok** — 12 alanın hiçbiri satır başına monoton artan tamsayı değil"
      : `sütun #${result.counter.index + 1} monoton tamsayı`} (${result.counter.note}${result.counter.best ? `; en yakın aday sütun #${result.counter.best.index + 1}: artış payı ${pct(result.counter.best.increaseShare)}` : ""})`,
    "",
    "### Eşleştirme: saf örtüşme ↔ dt genişletmeli",
    "",
    "| Yol | Eklenen (kimlik kaybı) | Kayma medyan | Kayma p90 |",
    "| --- | ---: | ---: | ---: |",
    `| Saf örtüşme | ${result.runs.base.added} | ${num(result.runs.base.moveMedian, 2)} m | ${num(result.runs.base.moveP90, 2)} m |`,
    `| dt genişletmeli | ${result.runs.time.added} | ${num(result.runs.time.moveMedian, 2)} m | ${num(result.runs.time.moveP90, 2)} m |`,
    "",
    `- Turlar: ${result.runs.base.turns} · duyarlılık %50 · sıra ızgarası dondurulmuş (\`${STEP_GRID_FREEZE}\`)`,
    "- Sınırlar: yol farkı YALNIZ bu kayıtta ölçüldü (tek cihaz, tek oturum); hücre adımı metre varsayımı 0,3 m'dir ve ölçülmüş konum değildir. dt canlıda kapalı — canlı hat saf örtüşmeyle aynı kalır.",
  ].join("\n");
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/kayit-analizi/zaman-konum-birlestirme.md",
];
