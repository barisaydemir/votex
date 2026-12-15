#!/usr/bin/env node
/**
 * liveTargetPositionProbe.mjs — TESPİT KONUMU kestirimini GERÇEK kayıtlarda ölç.
 *
 * Soru: "Elde ölçüm var ama konum yok" — canlı 3D'nin iz katmanından konum
 * kestirimi kaç karede üretilebiliyor, belirsizliği ne kadar ve hangi kareler
 * veri yetersizliğinden `null` kalıyor?
 *
 * Zincir ÜRETİMİN kendisidir (ikinci tespit/kestirim kuralı yok):
 *   kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid`
 *          → `shouldAutoAnalyze` → `analyzeLiveCells` (iz katmanı)
 *          → `livePositionEstimate.updatePositionEstimates`
 *
 * GERÇEK VERİ REFERANSI YOKTUR: kayıtlarda BLE RSSI/çıpa/barometre yok ve
 * `#2/#3` konum kapısından reddediliyor. Bu yüzden rapordaki konumlar
 * ÇERÇEVEYE GÖRELİDİR; doğruluk referansı sentetik testtir (gerçek kayıtta
 * "gerçek konum" etiketi yoktur). Raporda bu açıkça yazılır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_POSITION_AUDIT=1 npx vitest run scripts/liveTargetPositionProbe.test.js
 *   (VOTEX_POSITION_SECONDS=60 · VOTEX_POSITION_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/konum-tahmini.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  POSITION_ASSUMPTIONS,
  POSITION_MIN_OBSERVATIONS,
  createPositionEstimator,
  updatePositionEstimates,
} from "../ui/live/livePositionEstimate.js";
import {
  DEVICE_TICK_MS,
} from "./liveAutoAnalyzeCadenceProbe.mjs";
import { measureTracking, TRACK_INTERVAL_MS } from "./liveTrackProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Konum ölçümünde analiz aralığı üretim varsayılanıdır. */
export const POSITION_INTERVAL_MS = TRACK_INTERVAL_MS;

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

function median(list = []) {
  const sorted = list.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Kare kayıtlarından özet — saf; kare yoksa sayı uydurmaz.
 *
 * @param {Array<{count:number, uncertainties:number[], reason:string,
 *   trackIds:string[]}>} frames
 * @param {Map<string,{first:object|null,last:object|null}>} [tracks]
 */
export function summarisePositionFrames(frames = [], tracks = new Map()) {
  const list = (Array.isArray(frames) ? frames : []).filter(Boolean);
  const frameCount = list.length;
  const estimatedFrames = list.filter((frame) => Number(frame.count) > 0).length;
  const uncertainties = list.flatMap((frame) => (
    Array.isArray(frame.uncertainties) ? frame.uncertainties.map(Number) : []
  )).filter(Number.isFinite);
  const reasons = {};
  for (const frame of list) {
    if (Number(frame.count) > 0) continue;
    const reason = String(frame.reason || "sebep yok");
    reasons[reason] = (reasons[reason] || 0) + 1;
  }
  const ids = new Set();
  for (const frame of list) {
    for (const id of frame.trackIds || []) ids.add(String(id));
  }
  const deltas = [];
  for (const entry of (tracks instanceof Map ? tracks.values() : [])) {
    if (!entry?.first || !entry?.last) continue;
    if (Number(entry.last.observations) <= Number(entry.first.observations)) continue;
    deltas.push(Math.hypot(
      Number(entry.last.x) - Number(entry.first.x),
      Number(entry.last.y) - Number(entry.first.y),
    ));
  }
  return {
    frames: frameCount,
    estimatedFrames,
    noEstimateFrames: frameCount - estimatedFrames,
    estimateCoverage: frameCount > 0 ? round((estimatedFrames / frameCount) * 100, 1) : null,
    estimates: list.reduce((sum, frame) => sum + Math.max(0, Number(frame.count) || 0), 0),
    uniqueTracks: ids.size,
    uncertaintyMin: uncertainties.length ? round(Math.min(...uncertainties), 3) : null,
    uncertaintyMedian: uncertainties.length ? round(median(uncertainties), 3) : null,
    uncertaintyMax: uncertainties.length ? round(Math.max(...uncertainties), 3) : null,
    noEstimateReasons: reasons,
    convergenceMedian: deltas.length ? round(median(deltas), 3) : null,
    convergencePairs: deltas.length,
  };
}

/** Konsol satırı (saf; test aynı biçimi okur). */
export function positionRowText(row) {
  if (!row || row.error) return `${row?.name || "?"} · ÖLÇÜLEMEDİ: ${row?.error || "veri yok"}`;
  const s = row.summary;
  if (!s || !s.frames) return `${row.name} · ÖLÇÜLEMEDİ`;
  const range = s.uncertaintyMin === null
    ? "±—"
    : `±${s.uncertaintyMin}–${s.uncertaintyMax} (medyan ${s.uncertaintyMedian})`;
  return (
    `${row.name} · ${s.frames} kare`
    + ` · ${s.estimatedFrames} karede konum (${s.estimateCoverage}%)`
    + ` · ${s.noEstimateFrames} karede yok`
    + ` · ${s.uniqueTracks} iz · ${s.estimates} kestirim`
    + ` · belirsizlik ${range} çerçeve birimi`
    + (s.convergenceMedian === null ? "" : ` · erken-son medyan ${s.convergenceMedian}`)
  );
}

/**
 * Tek kaydı üretim zincirinden konum kestirimine sok.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object}|null} roles
 * @param {{seconds?:number, tickMs?:number, intervalMs?:number}} [options]
 */
export function measurePosition(file, roles, {
  seconds = 60,
  tickMs = DEVICE_TICK_MS,
  intervalMs = POSITION_INTERVAL_MS,
} = {}) {
  const frames = [];
  const tracks = new Map();
  let state = createPositionEstimator();
  const measured = measureTracking(file, roles, {
    seconds,
    tickMs,
    intervalMs,
    modes: ["track"],
    onFrame: ({ index, detections, stepM }) => {
      const update = updatePositionEstimates(state, detections, {
        pass: index + 1,
        cellSizeM: stepM,
        unit: "frame",
      });
      state = update.state;
      const uncertainties = update.estimates.map((estimate) => Number(estimate.uncertainty));
      const trackIds = update.estimates.map((estimate) => estimate.trackId);
      frames.push({
        count: update.estimates.length,
        uncertainties,
        reason: update.reason,
        trackIds,
        observed: update.observed,
      });
      for (const estimate of update.estimates) {
        const entry = tracks.get(estimate.trackId) || { first: null, last: null };
        if (!entry.first) entry.first = { ...estimate, observations: estimate.observations };
        entry.last = { ...estimate, observations: estimate.observations };
        tracks.set(estimate.trackId, entry);
      }
    },
  });
  if (measured?.error) return { name: measured.name, error: measured.error };
  const summary = summarisePositionFrames(frames, tracks);
  return {
    name: measured.name,
    frames: summary.frames,
    summary,
  };
}

/**
 * Kayıtları bul, konum kestirimini ölç, raporu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number}} [options]
 */
export function runPositionProbe({ limit: limitArg = null, dir: dirArg = null, seconds = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_POSITION_LIMIT ?? 3) || 3);
  const span = Math.max(10, Number(seconds ?? process.env.VOTEX_POSITION_SECONDS ?? 60) || 60);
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

  console.log(`konum kestirimi: ${files.length} kayıt · ${span} s · ${DEVICE_TICK_MS} ms tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  console.log(`varsayımlar: ${POSITION_ASSUMPTIONS.join(" · ")}`);
  const records = files.map((file) => measurePosition(file, roles, { seconds: span }));
  let totalFrames = 0;
  let totalEstimated = 0;
  let totalMissing = 0;
  let totalEstimates = 0;
  const allUncertainties = [];
  const allReasons = {};
  for (const rec of records) {
    if (rec.error) {
      console.log(positionRowText(rec));
      continue;
    }
    console.log(positionRowText(rec));
    totalFrames += rec.summary.frames;
    totalEstimated += rec.summary.estimatedFrames;
    totalMissing += rec.summary.noEstimateFrames;
    totalEstimates += rec.summary.estimates;
    if (rec.summary.uncertaintyMin !== null) allUncertainties.push(rec.summary.uncertaintyMin, rec.summary.uncertaintyMax);
    for (const [reason, count] of Object.entries(rec.summary.noEstimateReasons || {})) {
      allReasons[reason] = (allReasons[reason] || 0) + count;
    }
  }

  const lines = [
    "# Canlı 3D tespit konumu — gerçek kayıtlarda kestirim",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Zincir: kayıt → \`stepGridPoints\` (|B|) → \`planLiveGrid\` → \`buildDataGrid\` → \`shouldAutoAnalyze\` → \`analyzeLiveCells\` (iz) → \`updatePositionEstimates\``,
    `- Mod: iz kimliği/yaşı + analiz çerçevesindeki x/z geçmişi; en az ${POSITION_MIN_OBSERVATIONS} gerçek ölçüm`,
    `- Zaman modeli: cihaz turu ${DEVICE_TICK_MS} ms · analiz aralığı ${POSITION_INTERVAL_MS} ms · pencere ${span} s (SİMÜLASYON)`,
    `- Birim: **çerçeve birimi** (mutlak konum/çıpa yok; metre iddiası yok)`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Varsayımlar (açık)",
    "",
    ...POSITION_ASSUMPTIONS.map((line) => `- ${line}`),
    "",
    "## Havuz",
    "",
    "| kare | konum üretilen | üretilemeyen | kapsam | kestirim | belirsizlik aralığı |",
    "|---|---|---|---|---|---|",
    `| ${totalFrames} | ${totalEstimated} | ${totalMissing} | ${totalFrames ? round((totalEstimated / totalFrames) * 100, 1) : "—"}% | ${totalEstimates} | ${allUncertainties.length ? `±${round(Math.min(...allUncertainties), 3)}–${round(Math.max(...allUncertainties), 3)}` : "—"} |`,
    "",
    "## Kayıt bazında",
    "",
    "| kayıt | kare | konum üretilen | üretilemeyen | iz | kestirim | belirsizlik min–maks (medyan) | erken-son medyan |",
    "|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | — | — | ${rec.error} |`);
      continue;
    }
    const s = rec.summary;
    lines.push(
      `| ${rec.name} | ${s.frames} | ${s.estimatedFrames} (${s.estimateCoverage}%) | ${s.noEstimateFrames}`
      + ` | ${s.uniqueTracks} | ${s.estimates}`
      + ` | ${s.uncertaintyMin === null ? "—" : `±${s.uncertaintyMin}–${s.uncertaintyMax} (${s.uncertaintyMedian})`}`
      + ` | ${s.convergenceMedian === null ? "—" : s.convergenceMedian} |`,
    );
  }
  lines.push(
    "",
    "## Üretilemeyen karelerin sebepleri",
    "",
    ...(Object.keys(allReasons).length
      ? Object.entries(allReasons).map(([reason, count]) => `- ${count} kare · ${reason}`)
      : ["- üretilemeyen kare yok"]),
    "",
    "## Okuma",
    "",
    "- Konum, tespitin **analiz çerçevesindeki x/z** geçmişinin ortalamasıdır; son ölçümün kopyası değildir.",
    "- Belirsizlik standart hata + hücre tabanı + eksik tur payıdır; gürültüyle artar, veri azsa `null` döner.",
    "- `erken-son medyan`, aynı izin ilk kestirimi ile son kestirimi arasındaki mesafedir; referans değil, kendi kendine tutarlılık ölçüsüdür.",
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- **Mutlak konum referansı YOK**: kayıtlarda BLE RSSI/çıpa/barometre bulunmuyor; `#2/#3` konum kapısından reddediliyor. Bu sayılar gerçek dünya koordinatı değildir.",
    "- Konum çerçevesi tarama sırası ızgarasından kurulur (hücre = tarama sırası); metre iddiası yoktur.",
    "- Sentetik geometri testi (`ui/live/__tests__/livePositionEstimate.test.js`) bilinen doğru konuma yakınsamayı ve gürültü-belirsizlik monotonluğunu kilitler; gerçek kayıtta aynı etiket yoktur.",
    "- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması/operatör etkileşimi yoktur.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "konum-tahmini.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);
  return { files: files.length, seconds: span, records, totalFrames, totalEstimated, totalMissing, totalEstimates, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/konum-tahmini.md",
];
