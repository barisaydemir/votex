#!/usr/bin/env node
/**
 * recordingSegmentProbe.mjs — "ÖNEMLİ BULGU ÇIKINCA KAYDI KES, YENİSİNİ AÇ"
 * önerisinin ÖLÇÜMÜ (üretim kodu değişmez).
 *
 * Operatör sorusu: kayıt tek dosya yerine PERİYOTLU olsa — önemli boşluk/tünel/
 * oda ya da kompakt metal bulunduğu anda kayıt kapansa, yeni dosya açılsa —
 * ne olur? Bu sonda kararı vermez, ÖLÇER: öneri gerçek kayıtlarda kaç bölüt
 * üretir, bölütler ne kadar sürer, kural ne kadar yanlış tetiklenir.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir analiz/kutu/eşik yok):
 *   kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid`
 *          → `shouldAutoAnalyze({ minIntervalMs })` → `analyzeLiveCells` + defter
 * Tetik kuralı da ÜRETİM sözlüğünü okur:
 *   · `detectionClaim` (yapı mı? üç durumlu iddia)
 *   · `LOW_FIELD_TYPES` (void/chamber/tunnel ailesi)
 *   · `VOID_MIN_SPAN_M` (ölçülmüş en küçük boşluk açıklığı)
 *   · `SHAPE_BANDS.tunnel` (tünel ölçü bandı)
 *   · `metalSignature.SPREAD_SHARP` / `METAL_CLASS.PRECIOUS` (kompakt metal)
 *   · `structureMerge.detectionBox` (aynı cismin kimliği — kutu örtüşmesi)
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_SEGMENT_AUDIT=1 npx vitest run scripts/recordingSegmentProbe.test.js
 *   (VOTEX_SEGMENT_SECONDS=60 · VOTEX_SEGMENT_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/kayit/periyotlu-kayit-olcum.md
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
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { SPREAD_SHARP } from "../ui/hybrid/metalSignature.js";
import { VOID_MIN_SPAN_M } from "../ui/hybrid/structureTiers.js";
// KURAL TEK YERDE: sonda, panelin kullandığı ÜRETİM modülünü okur.
// (Kopya kural sürüklenirdi; bu dosya yalnız ölçüm/rapor yapar.)
import {
  SEGMENT_POLICY_DEFAULTS,
  compactMetal,
  confirmedPasses,
  createSegmenter,
  detectionSpan,
  segmentSignificance,
} from "../ui/live/segmentTrigger.js";
import { DEVICE_TICK_MS, cadenceTicks } from "./liveAutoAnalyzeCadenceProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "kayit");

/** Analiz ritmi: operatörün varsayılanı (`AUTO_ANALYZE_MIN_INTERVAL_MS` = 2 500 ms). */
export const SEGMENT_INTERVAL_MS = 2500;

/**
 * Aday politika. Sayılar ÖLÇÜLECEK varsayımlardır — üretim eşiği DEĞİL.
 * (Rapor bunları "öneri" diye yazar; hangisi seçilirse seçilsin önce bu
 * sondanın sayıları okunur.)
 */
/** Aday politika = ÜRETİM varsayılanı (tek yer: `live/segmentTrigger`). */
export const SEGMENT_DEFAULTS = SEGMENT_POLICY_DEFAULTS;

// Sonda bu adları DIŞA VERİR (testler tek kaynaktan okur), kopyalamaz.
export { compactMetal, confirmedPasses, detectionSpan, segmentSignificance };

const round = (value, digits = 2) =>
  Number.isFinite(value) ? Number(Number(value).toFixed(digits)) : null;

/**
 * Bölütleme simülasyonu — saf; ölçüm listesi dışında girdi almaz.
 *
 * @param {Array<{nowMs:number, detections:Array}>} passes — analiz koşan turlar
 * @param {object} [config] — `SEGMENT_DEFAULTS` alanları
 * @returns {{segments:Array, triggers:Array, blockedByMin:number, suppressed:number,
 *   maxSegmentCloses:number, spanMs:number}}
 */
export function simulateSegments(passes, config = {}) {
  const cfg = { ...SEGMENT_DEFAULTS, ...(config || {}) };
  const list = Array.isArray(passes) ? passes : [];
  const spanMs = list.length ? Number(list[list.length - 1].nowMs) || 0 : 0;
  const segments = [];
  const triggers = [];
  let suppressed = 0;
  let blockedByMin = 0;
  let maxSegmentCloses = 0;
  let startMs = 0;
  // KARAR ÜRETİM MODÜLÜNDEN: panel ile aynı sınıf, aynı kural, aynı politika.
  // Tavan burada KAPALI: zorla kesme zaman çizelgesinde (aşağıda) hesaplanır,
  // böylece iki tur arasında düşen tavan anı da raporlanır.
  const segmenter = createSegmenter({ ...cfg, maxSegmentMs: 0 });
  segmenter.reset(0);

  for (const pass of list) {
    const nowMs = Number(pass.nowMs) || 0;
    const detections = Array.isArray(pass.detections) ? pass.detections : [];
    const out = segmenter.evaluate({ detections, nowMs });
    suppressed += out.suppressed;
    blockedByMin += out.blockedByMin;
    if (!out.rotate) continue;
    const trigger = out.trigger
      ? { ...out.trigger, spanM: round(out.trigger.spanM, 2) }
      : null;
    if (trigger) triggers.push(trigger);
    segments.push({
      startMs,
      endMs: nowMs,
      durationMs: Math.max(0, nowMs - startMs),
      trigger,
      forced: false,
    });
    startMs = nowMs;
  }
  // Kapanmayan son bölüt (kayıt hâlâ açık) — `trigger: null`.
  segments.push({
    startMs,
    endMs: spanMs,
    durationMs: Math.max(0, spanMs - startMs),
    trigger: null,
    forced: false,
  });
  // ZORLA KESME: `maxSegmentMs` aşılırsa bölüt kesilir (tetik yok).
  if (cfg.maxSegmentMs > 0) {
    const split = [];
    for (const segment of segments) {
      let cursor = segment.startMs;
      while (segment.endMs - cursor > cfg.maxSegmentMs) {
        split.push({ startMs: cursor, endMs: cursor + cfg.maxSegmentMs, durationMs: cfg.maxSegmentMs, trigger: null, forced: true });
        cursor += cfg.maxSegmentMs;
        maxSegmentCloses += 1;
      }
      split.push({ ...segment, startMs: cursor, durationMs: Math.max(0, segment.endMs - cursor) });
    }
    segments.length = 0;
    segments.push(...split);
  }
  return { segments, triggers, blockedByMin, suppressed, maxSegmentCloses, spanMs };
}

/** Simülasyon özeti (saf; ölçüm yoksa sayı UYDURMAZ). */
export function summariseSegments(result, { files = null } = {}) {
  const segments = Array.isArray(result?.segments) ? result.segments : [];
  const triggers = Array.isArray(result?.triggers) ? result.triggers : [];
  const durations = segments.map((s) => Number(s.durationMs) || 0).filter((ms) => ms > 0);
  const sorted = [...durations].sort((a, b) => a - b);
  const kindCount = (kind) => triggers.filter((t) => t.kind === kind).length;
  const minutes = (Number(result?.spanMs) || 0) / 60_000;
  return {
    files: files === null ? null : Number(files),
    spanSeconds: round((Number(result?.spanMs) || 0) / 1000, 1),
    segments: segments.length,
    triggers: triggers.length,
    perMinute: minutes > 0 ? round(triggers.length / minutes, 1) : null,
    durationMedianS: sorted.length ? round(sorted[Math.floor(sorted.length / 2)] / 1000, 1) : null,
    durationMinS: sorted.length ? round(sorted[0] / 1000, 1) : null,
    durationMaxS: sorted.length ? round(sorted[sorted.length - 1] / 1000, 1) : null,
    kinds: {
      metal: kindCount("metal"),
      tunnel: kindCount("tunnel"),
      chamber: kindCount("chamber"),
      void: kindCount("void"),
    },
    blockedByMin: Number(result?.blockedByMin) || 0,
    suppressed: Number(result?.suppressed) || 0,
    forced: Number(result?.maxSegmentCloses) || 0,
  };
}

/**
 * GERÇEK DOSYA DÖNÜŞÜ — Rust `rotate` kuralının bayt düzeyinde sınaması.
 *
 * Simülasyonun ürettiği tetik ANINI gerçek dosyada o an yazılmış satır sayısına
 * çevirir (`passes[].points`), kesimi SON `\n` sınırına oturtur ve parçaları
 * yeniden birleştirir. Doğrulanan: (1) her kesim satır sınırında, (2) parçalar
 * birleşince dosya BİREBİR aynı, (3) satır toplamı korunur, (4) dosya sonunda
 * yarım satır varsa o baytlar `carry` olarak yeni bölütün başına taşınır.
 *
 * @returns {{file:string, bytes:number, rows:number, carryBytes:number,
 *   cuts:number[], parts:number, rowCounts:number[], triggers:number,
 *   ok:boolean, error?:string}}
 */
export function verifyRotateOnRealFile(file, rec, config = {}) {
  const result = simulateSegments(rec?.passes, config);
  const bytes = fs.readFileSync(file);
  const ends = [];
  for (let i = 0; i < bytes.length; i += 1) if (bytes[i] === 0x0a) ends.push(i + 1);
  const completeBytes = ends.length ? ends[ends.length - 1] : 0;
  const carryBytes = bytes.length - completeBytes;
  const pointsAt = new Map((rec?.passes || []).map((p) => [Number(p.nowMs), Number(p.points) || 0]));
  const cuts = [];
  for (const trigger of result.triggers) {
    const rows = pointsAt.get(Number(trigger.atMs));
    const cut = rows ? ends[rows - 1] : null;
    if (Number.isFinite(cut)) cuts.push(cut);
  }
  const uniq = [...new Set(cuts)].sort((a, b) => a - b);
  const parts = [];
  let prev = 0;
  for (const cut of uniq) {
    parts.push(bytes.subarray(prev, cut));
    prev = cut;
  }
  parts.push(bytes.subarray(prev));
  const rowCounts = parts.map((part) => {
    let n = 0;
    for (const b of part) if (b === 0x0a) n += 1;
    return n;
  });
  const partBytes = parts.map((part) => part.length);
  const rebuilt = Buffer.concat(parts);
  const rowsKept = rowCounts.reduce((a, b) => a + b, 0) === ends.length;
  const boundariesOk = parts.slice(0, -1).every((part) => part.length > 0 && part[part.length - 1] === 0x0a);
  // BAYT MUHASEBESİ: parça toplamı = orijinal boyut, yeniden birleşim birebir.
  const bytesKept = partBytes.reduce((a, b) => a + b, 0) === bytes.length;
  return {
    file: path.basename(file),
    bytes: bytes.length,
    rows: ends.length,
    carryBytes,
    cuts: uniq,
    parts: parts.length,
    rowCounts,
    partBytes,
    triggers: result.triggers.length,
    ok: rebuilt.equals(bytes) && rowsKept && boundariesOk && bytesKept,
  };
}

/**
 * Bir kaydı üretim zincirinden geçir ve ANALİZ KOŞAN turların tespit
 * listelerini döndür (simülasyon sonra bunun üzerinde koşar).
 */
export function collectAnalysisPasses(file, roles, {
  seconds = 60,
  tickMs = DEVICE_TICK_MS,
  sensitivity = 50,
  intervalMs = SEGMENT_INTERVAL_MS,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, error: "alan sütunları çözülemedi", passes: [], spanMs: 0 };
  const sizes = cadenceTicks(rows.length, tickMs, seconds);
  if (!sizes.length) return { name, error: "ölçüm yok", passes: [], spanMs: 0 };

  const ledger = createDetectionLedger();
  let planState = null;
  let lastMs = null;
  let analyzedCells = null;
  const passes = [];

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
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
      ledger,
    });
    analyzedCells = built.cells.length;
    lastMs = nowMs;
    passes.push({
      nowMs,
      tick: index + 1,
      points: end,
      detections: analysis.detections.map((det) => ({
        type: det.type,
        widthM: det.widthM,
        lengthM: det.lengthM,
        metalClass: det.metalClass,
        metalSpread: det.metalSpread,
        symmetry: det.symmetry,
        symmetryReliable: det.symmetryReliable,
        symmetryColumns: det.symmetryColumns,
        symmetryAxes: det.symmetryAxes,
        sign: det.sign,
        zScore: det.zScore,
        ledger: det.ledger ? { ...det.ledger } : null,
      })),
    });
  });

  return { name, rows: rows.length, ticks: sizes.length, passes, spanMs: Math.max(0, ...sizes.map((_, i) => (i + 1) * tickMs)) };
}

/** Aday politikalar (ölçülecek küme) — rapor tablosu bunları yazar. */
export function segmentCandidates() {
  return [
    { key: "onay 1 · min 0 s", confirmPasses: 1, minSegmentMs: 0 },
    { key: "onay 3 · min 0 s", confirmPasses: 3, minSegmentMs: 0 },
    { key: "onay 6 · min 0 s", confirmPasses: 6, minSegmentMs: 0 },
    { key: "onay 3 · min 20 s", confirmPasses: 3, minSegmentMs: 20_000 },
    { key: "onay 3 · min 45 s", confirmPasses: 3, minSegmentMs: 45_000 },
  ];
}

/**
 * Kayıtları bul, aday politikaları ölç, raporu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number, candidates?:Array}} [options]
 */
export function runSegmentProbe({
  limit: limitArg = null,
  dir: dirArg = null,
  seconds = null,
  candidates = null,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_SEGMENT_LIMIT ?? 3) || 3);
  const span = Math.max(10, Number(seconds ?? process.env.VOTEX_SEGMENT_SECONDS ?? 60) || 60);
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

  console.log(`bölütleme ölçümü: ${files.length} kayıt · ${span} s · ${DEVICE_TICK_MS} ms tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);

  const collected = files.map((file) => collectAnalysisPasses(file, roles, { seconds: span }));
  for (const rec of collected) {
    if (rec.error) console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
    else console.log(`${rec.name} · ${rec.rows} satır · ${rec.passes.length} analiz turu`);
  }
  const measurable = collected.filter((rec) => !rec.error);
  if (!measurable.length) return { files: files.length, error: "hiçbir kayıt ölçülemedi", reportPath: null };

  const policies = (Array.isArray(candidates) && candidates.length ? candidates : segmentCandidates());
  const rows = policies.map((policy) => {
    const perFile = measurable.map((rec) => {
      const result = simulateSegments(rec.passes, policy);
      return { name: rec.name, result, summary: summariseSegments(result) };
    });
    // HAVUZ: aynı politikanın tüm kayıtlardaki bölüt/tetikleri tek özette
    // (süreler kayıt bazında taşınır; kayıtlar karışmaz).
    const pooled = {
      segments: perFile.flatMap((f) => f.result.segments),
      triggers: perFile.flatMap((f) => f.result.triggers),
      blockedByMin: perFile.reduce((s, f) => s + f.result.blockedByMin, 0),
      suppressed: perFile.reduce((s, f) => s + f.result.suppressed, 0),
      maxSegmentCloses: perFile.reduce((s, f) => s + f.result.maxSegmentCloses, 0),
      spanMs: perFile.reduce((s, f) => s + f.result.spanMs, 0),
    };
    return { policy, perFile, summary: summariseSegments(pooled, { files: measurable.length }) };
  });

  for (const row of rows) {
    const s = row.summary;
    console.log(
      `${row.policy.key} · ${s.segments} bölüt · ${s.triggers} tetik (${s.perMinute}/dk)`
      + ` · süre medyan ${s.durationMedianS} s (${s.durationMinS}–${s.durationMaxS})`
      + ` · metal ${s.kinds.metal} · oda ${s.kinds.chamber} · tünel ${s.kinds.tunnel} · boşluk ${s.kinds.void}`
      + ` · min-süre ile bloke ${s.blockedByMin} · kimlik kaybı ${s.suppressed}`,
    );
  }

  const lines = [
    "# Periyotlu kayıt — bölütleme kuralının ölçümü",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Ölçüm: ${measurable.length} kayıt × ${span} s · cihaz turu ${DEVICE_TICK_MS} ms · analiz ritmi ${SEGMENT_INTERVAL_MS} ms`,
    `- Zincir: üretim (\`stepGridPoints\` → \`planLiveGrid\` → \`buildDataGrid\` → \`shouldAutoAnalyze\` → \`analyzeLiveCells\` + defter)`,
    `- Kural: \`segmentSignificance\` — düşük aile açıklığı ≥ ${VOID_MIN_SPAN_M} m; oda/tünel için \`detectionClaim.isStructure\`; metal için kompakt/değerli sınıf (yayılım ≤ ${SPREAD_SHARP})`,
    `- Zaman: ${new Date().toISOString()}`,
    "",
    "## Aday politikalar (havuz)",
    "",
    "| politika | bölüt | tetik | tetik/dk | süre medyan | süre min–max | metal | oda | tünel | boşluk | min-süre bloke | kimlik kaybı (bastırılan) |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const row of rows) {
    const s = row.summary;
    lines.push(
      `| ${row.policy.key} | ${s.segments} | ${s.triggers} | ${s.perMinute ?? "—"}`
      + ` | ${s.durationMedianS ?? "—"} s | ${s.durationMinS ?? "—"}–${s.durationMaxS ?? "—"} s`
      + ` | ${s.kinds.metal} | ${s.kinds.chamber} | ${s.kinds.tunnel} | ${s.kinds.void}`
      + ` | ${s.blockedByMin} | ${s.suppressed} |`,
    );
  }
  lines.push(
    "",
    "## Kayıt bazında (onay 3 · min 20 s)",
    "",
    "| kayıt | ölçüm penceresi | bölüt | tetik | süre medyan | tetik türleri |",
    "|---|---|---|---|---|---|",
  );
  const focus = rows.find((row) => row.policy.confirmPasses === 3 && row.policy.minSegmentMs === 20_000) || rows[0];
  // GERÇEK DOSYA DÖNÜŞÜ: tetik anları gerçek kaydın baytlarına oturtulur.
  const pathByName = new Map(files.map((f) => [path.basename(f), f]));
  const rotateChecks = focus.perFile.map((file) => {
    const rec = measurable.find((r) => r.name === file.name);
    const target = pathByName.get(file.name);
    if (!rec || !target) return { file: file.name, ok: false, error: "kayıt eşlenemedi" };
    try {
      return verifyRotateOnRealFile(target, rec, focus.policy);
    } catch (e) {
      return { file: file.name, ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  for (const check of rotateChecks) {
    console.log(
      check.ok
        ? `dosya dönüşü · ${check.file} · ${check.cuts.length} kesim → ${check.parts} parça · ${check.rows} satır / ${check.bytes} bayt korundu (${check.partBytes.join(" + ")})`
        : `dosya dönüşü · ${check.file} · DOĞRULANAMADI${check.error ? `: ${check.error}` : ""}`,
    );
  }
  for (const file of focus.perFile) {
    const s = file.summary;
    const kinds = Object.entries(s.kinds).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(" · ") || "—";
    lines.push(
      `| ${file.name} | ${s.spanSeconds} s | ${s.segments} | ${s.triggers} | ${s.durationMedianS ?? "—"} s | ${kinds} |`,
    );
  }
  lines.push(
    "",
    "## Gerçek dosya dönüşü (tetik → bayt kesimi)",
    "",
    "Aynı tetikler GERÇEK `.bin` üzerinde kesilir: kesim son `\\n` sınırına oturtulur,\n"
      + "parçalar birleşince dosya birebir aynı olmalı ve satır toplamı korunmalıdır.\n"
      + "(Rust `session_record::rotate` aynı kuralı yazar: `set_len` ile son satır sonuna kadar,\n"
      + "kalan bayt `carry` olarak yeni dosyanın başına.)",
    "",
    "| kayıt | kesim | parça | satır (parça) | satır toplamı | bayt (parça) | bayt toplamı | carry | sonuç |",
    "|---|---|---|---|---|---|---|---|---|",
  );
  for (const check of rotateChecks) {
    lines.push(
      `| ${check.file} | ${check.cuts?.length ?? "—"} | ${check.parts ?? "—"}`
      + ` | ${check.rowCounts ? check.rowCounts.join(" + ") : "—"} | ${check.rows ?? "—"}`
      + ` | ${check.partBytes ? check.partBytes.join(" + ") : "—"} | ${check.bytes ?? "—"}`
      + ` | ${check.carryBytes ?? "—"} | ${check.ok ? "✓ bayt+satır bütünlüğü korundu" : `✗ ${check.error || "bütünlük bozuldu"}`} |`,
    );
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- SİMÜLASYON: kayıt 250 ms'lik turlara bölünür; gerçek BLE paket zamanlaması, bağlantı kopması ve operatör etkileşimi yoktur.",
    "- Bölütleme KARARI simülasyonda analiz turunda verilir (üretim modülü `ui/live/segmentTrigger.js`); dosya dönüşünü Rust `session_record::rotate` `link_record_rotate` komutuyla yapar.",
    "- Gerçek dosya dönüşü SİMÜLE EDİLMİŞ tetik anlarında sınanır (yukarıdaki tablo): canlı cihazla uçtan uca koşu bu sondanın kapsamı DEĞİLDİR.",
    "- Tespitler nesne kanıtı değildir: \"önemli bulgu\" burada ÖLÇÜLMÜŞ bir kural (açıklık + simetri iddiası + metal sınıfı), teşhis değil.",
    "- `kimlik kaybı (bastırılan)` sayısı defterin aynı cismi yeni kimlikle yazdığı durumları gösterir (kutu örtüşmesi); 0 olması kimlik kaybı olmadığını KANITLAMAZ, yalnız bu pencerede bastırma tetiklenmedi demektir.",
    "- Kayıt başına düşen bölüt sayısı veri yoğunluğuna bağlıdır; bu ölçüm 1 dakikalık pencerelerdir, saatlik saha kullanımına ölçeklenmez.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "periyotlu-kayit-olcum.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);
  return { files: measurable.length, seconds: span, roles: roles?.key || null, rows, rotateChecks, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/kayit/periyotlu-kayit-olcum.md",
];
