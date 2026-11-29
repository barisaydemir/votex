/**
 * recordingLiveGapProbe.test.js — "canlı 3D'de aldığımız yapılar kayıt
 * analizinde yok" farkını ÖLÇER (opt-in).
 *
 * Koşum:
 *   VOTEX_RECORDING_AUDIT=1 VOTEX_RECORDING_LIMIT=10 \
 *     npx vitest run scripts/recordingLiveGapProbe.test.js
 *
 * Neden bu ölçüm: canlı oturumda analiz veri BÜYÜRKEN koşar (kayıt oynatması
 * kaydın kendi planını kullanır — `liveSurface` başlığı), kayıt analizi ise TEK
 * seferde TÜM veriyi analiz eder. Aynı kaydın %25/%50/%75 önekleri o oturumun
 * ara anlarıdır; fark eşik değil VERİ BÜYÜKLÜĞÜ ise öneklerde görünen yapılar
 * tam analizde kaybolur.
 *
 * Zincir ÜRETİMİN kendisidir: `radarDepthFromRecording` (çözüm + plan) →
 * `radarDepthFromPoints` (aynı `frame`/`gridRes`, `buildDataGrid` →
 * `analyzeLiveCells`). Yeni ızgara/tespit kuralı YOK; yalnız nokta dilimi
 * değişir.
 *
 * Rapor: `reports/kayit-analizi/canli-kayit-farki.md`
 */

import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { radarDepthFromPoints, radarDepthFromPointsProgressive, radarDepthFromRecording } from "../ui/radar/radarReplay.js";

const AUDIT = process.env.VOTEX_RECORDING_AUDIT === "1";
const LIMIT = Math.max(1, Number(process.env.VOTEX_RECORDING_LIMIT) || 10);
const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const REPORT_DIR = join(process.cwd(), "reports", "kayit-analizi");
const REPORT_PATH = join(REPORT_DIR, "canli-kayit-farki.md");

/** Canlı oturumun ara anları: veri büyümesinin kesirleri (tam = kayıt analizi). */
export const PREFIX_FRACTIONS = Object.freeze([0.25, 0.5, 0.75, 1]);

/** İlerlemeli yolun aday tur sayıları — üretim varsayılanı da bu listede. */
export const PROGRESSIVE_PASSES = Object.freeze([2, 3, 4, 6]);

function newestRecordings(dir, limit) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => {
      const path = join(dir, name);
      return { name, path, mtimeMs: statSync(path).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit);
}

function sidecarMeta(path) {
  const metaPath = path.replace(/\.bin$/i, ".meta.json");
  if (!existsSync(metaPath)) return {};
  try {
    const raw = JSON.parse(readFileSync(metaPath, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

async function readFileAsSupplied(file) {
  const bytes = readFileSync(file.path);
  return {
    fileName: file.name,
    base64: bytes.toString("base64"),
    bytes: bytes.length,
    totalBytes: bytes.length,
    truncated: false,
    ...sidecarMeta(file.path),
  };
}

const fmt = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

/**
 * Önek ölçümlerini tek satıra indirger — ikinci bir istatistik yolu yazma.
 *
 * @param {Array<{fraction:number, points:number, detections:number, draw:number,
 *   cells:number, gridRes:number, confidenceMax:number|null}>} runs
 * @returns {{rows:Array, peak:object|null, full:object|null, lostFromPeak:number}}
 */
export function summarisePrefixes(runs = []) {
  const rows = (Array.isArray(runs) ? runs : [])
    .filter((run) => Number.isFinite(Number(run?.fraction)))
    .sort((a, b) => Number(a.fraction) - Number(b.fraction));
  if (!rows.length) return { rows: [], peak: null, full: null, lostFromPeak: 0 };
  // TEPE: en çok tespit veren önek (canlı oturumun "en dolu" anı).
  const peak = rows.reduce((best, row) => (row.detections > best.detections ? row : best), rows[0]);
  const full = rows[rows.length - 1];
  return { rows, peak, full, lostFromPeak: Math.max(0, peak.detections - full.detections) };
}

function report(summary, { dir }) {
  const lines = [
    "# Canlı 3D ↔ kayıt analizi farkı",
    "",
    `Klasör \`${dir}\` · zincir: \`radarDepthFromRecording\` → \`radarDepthFromPoints\` (üretim, kopyasız).`,
    "Önek = canlı oturumun ara anı (veri büyümesi), tam = kayıt analizi.",
    "Sınır: tespitler nesne kanıtı değildir; sayılar yalnız eşik/veri etkisini ayırır.",
    "",
    "| kayıt | %25 | %50 | %75 | tam | hücre/ızgara | tepe→tam kayıp | "
      + `${PROGRESSIVE_PASSES.map((n) => `${n} tur`).join(" | ")} |`,
    `| --- | ---: | ---: | ---: | ---: | --- | ---: | ${PROGRESSIVE_PASSES.map(() => "---:").join(" | ")} |`,
  ];
  for (const entry of summary) {
    const byFraction = new Map(entry.runs.map((run) => [run.fraction, run]));
    const cell = (fraction) => {
      const run = byFraction.get(fraction);
      return run ? String(run.detections) : "—";
    };
    const agg = summarisePrefixes(entry.runs);
    const full = agg.full;
    lines.push(
      `| ${entry.file} | ${cell(0.25)} | ${cell(0.5)} | ${cell(0.75)} | ${cell(1)} | `
      + `${full ? `${full.cells}/${full.gridRes}` : "—"} | ${agg.lostFromPeak} | `
      + `${PROGRESSIVE_PASSES.map((n) => entry.progressive?.[n]?.detections ?? "—").join(" | ")} |`,
    );
  }
  const totals = summary.reduce((acc, entry) => {
    const agg = summarisePrefixes(entry.runs);
    if (agg.full) {
      acc.full += agg.full.detections;
      acc.fullDraw += agg.full.draw;
      acc.fullEmpty += agg.full.detections === 0 ? 1 : 0;
    }
    if (agg.peak) {
      acc.peak += agg.peak.detections;
      acc.peakEmpty += agg.peak.detections === 0 ? 1 : 0;
    }
    acc.lost += agg.lostFromPeak;
    for (const n of PROGRESSIVE_PASSES) {
      if (entry.progressive?.[n]) acc.byPasses[n] = (acc.byPasses[n] || 0) + entry.progressive[n].detections;
    }
    return acc;
  }, { full: 0, fullDraw: 0, fullEmpty: 0, peak: 0, peakEmpty: 0, lost: 0, byPasses: {} });
  lines.push("");
  lines.push("## Toplam");
  lines.push("");
  lines.push(`- En dolu önekler: ${totals.peak} tespit · yapısız ${totals.peakEmpty}/${summary.length}`);
  lines.push(`- Tam analiz (kayıt): ${totals.full} tespit · çizilen ${totals.fullDraw} · yapısız ${totals.fullEmpty}/${summary.length}`);
  lines.push(`- Önek tepesine göre kaybolan: ${totals.lost} tespit`);
  for (const n of PROGRESSIVE_PASSES) {
    lines.push(`- Tam ilerlemeli · ${n} tur: ${totals.byPasses[n] ?? 0} tespit`);
  }
  lines.push("");
  return lines.join("\n");
}

describe("recordingLiveGapProbe — önek katlaması", () => {
  it("tepeyi ve tam analizi ayırır, kaybı sayar", () => {
    const agg = summarisePrefixes([
      { fraction: 0.25, detections: 1, draw: 1 },
      { fraction: 0.5, detections: 4, draw: 3 },
      { fraction: 1, detections: 2, draw: 2 },
    ]);
    expect(agg.peak.detections).toBe(4);
    expect(agg.full.detections).toBe(2);
    expect(agg.lostFromPeak).toBe(2);
    expect(summarisePrefixes([]).peak).toBeNull();
  });
});

(AUDIT ? describe : describe.skip)("recordingLiveGapProbe — gerçek kayıtlar (opt-in)", () => {
  it("her kaydın öneklerini ve tamamını aynı planla analiz eder, raporu yazar", async () => {
    const files = newestRecordings(RECORDINGS_DIR, LIMIT);
    expect(files.length).toBeGreaterThan(0);
    const summary = [];
    for (const file of files) {
      const supplied = await readFileAsSupplied(file);
      const decoded = await radarDepthFromRecording({ path: file.path, file: supplied });
      if (!decoded?.ok) continue;
      const geometry = decoded.recording?.points?.length
        ? decoded.recording.points
        : decoded.recording?.radarPoints || [];
      if (geometry.length < 4) continue;
      const frame = decoded.recording?.plan?.frame ?? null;
      const gridRes = decoded.recording?.plan?.gridRes ?? 0;
      const runs = [];
      for (const fraction of PREFIX_FRACTIONS) {
        const count = Math.max(4, Math.ceil(geometry.length * fraction));
        const points = geometry.slice(0, count);
        const replay = radarDepthFromPoints({ points, frame, gridRes });
        const detections = Array.isArray(replay.analysis?.detections) ? replay.analysis.detections : [];
        const rows = Array.isArray(replay.analysis?.rows) ? replay.analysis.rows : [];
        runs.push({
          fraction,
          points: points.length,
          cells: replay.built?.cells?.length ?? 0,
          gridRes: replay.built?.gridRes ?? 0,
          detections: detections.length,
          draw: rows.filter((row) => row?.verdict === "draw").length,
          confidenceMax: detections.length
            ? Math.max(...detections.map((det) => Number(det?.confidence) || 0))
            : null,
        });
      }
      // YENİ YOL: aynı noktalar ilerlemeli koşturulur (defter paylaşılır) —
      // "kayıp" kapanıyor mu, tek geçişle yan yana okunur.
      const progressive = {};
      for (const passes of PROGRESSIVE_PASSES) {
        const replay = radarDepthFromPointsProgressive({ points: geometry, frame, gridRes, passes });
        const detections = Array.isArray(replay.analysis?.detections) ? replay.analysis.detections : [];
        progressive[passes] = { detections: detections.length };
      }
      summary.push({ file: file.name, runs, progressive });
    }
    expect(summary.length).toBeGreaterThan(0);
    mkdirSync(REPORT_DIR, { recursive: true });
    writeFileSync(REPORT_PATH, report(summary, { dir: RECORDINGS_DIR }), "utf8");
    console.info(`\n${report(summary, { dir: RECORDINGS_DIR })}`);
  }, 600000);
});
