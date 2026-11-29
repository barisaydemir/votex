/**
 * recordingSensitivityProbe.test.js — GERÇEK kayıtlarda "kayıt analizi hangi
 * hassasiyette canlı 3D'nin gösterdiği yapıları da bulur?" sorusunu ölçer
 * (opt-in).
 *
 * Koşum:
 *   VOTEX_RECORDING_AUDIT=1 VOTEX_RECORDING_LIMIT=10 \
 *     npx vitest run scripts/recordingSensitivityProbe.test.js
 *
 * ÜRETİM zinciri kullanılır — burada ikinci bir çözücü/ızgara/tespit kuralı
 * YOKTUR: `analyzeRecording({ file, sensitivity })` → `radarDepthFromRecording`
 * → `buildDataGrid` → `analyzeLiveCells`. Yalnız HASSASİYET yüzdesi değişir;
 * `shared/sensitivity.json` eşikleri (min güven / min alan / tohum z) aynen
 * okunur, bu dosya hiçbir eşiği üretime yazmaz.
 *
 * Ölçülen: her kayıtta tespit sayısı, kademe dağılımı, güven aralığı ve
 * kayıtların kaçının hiç yapı vermediği — yani "eşiği düşürmek listeyi
 * gerçekten dolduruyor mu?".
 *
 * Rapor: `reports/kayit-analizi/kayit-hassasiyet.md`
 */

import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { calculateSensitivityParameters } from "../ui/hybrid/sensitivity.js";

const AUDIT = process.env.VOTEX_RECORDING_AUDIT === "1";
const LIMIT = Math.max(1, Number(process.env.VOTEX_RECORDING_LIMIT) || 10);
const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const REPORT_DIR = join(process.cwd(), "reports", "kayit-analizi");
const REPORT_PATH = join(REPORT_DIR, "kayit-hassasiyet.md");

/** Ölçülen adaylar: üretim varsayılanı + daha hassas kademeler. */
export const CANDIDATE_SENSITIVITIES = Object.freeze([50, 60, 65, 75, 85, 100]);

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

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

function median(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

const fmt = (value, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

/**
 * Koşum satırlarını aday başına özetler — iki liste yazma, tek katlama.
 *
 * @param {Array<{sensitivity:number, detections:number, confirmed:number,
 *   candidate:number, confidences:number[], failed:boolean}>} runs
 * @returns {Array<{sensitivity:number, recordings:number, failed:number,
 *   detections:number, confirmed:number, candidate:number, empty:number,
 *   confMin:number|null, confMedian:number|null, confMax:number|null,
 *   minConfidence:number}>}
 */
export function summariseRuns(runs = []) {
  const list = Array.isArray(runs) ? runs : [];
  const bySensitivity = new Map();
  for (const run of list) {
    const key = Number(run?.sensitivity);
    if (!Number.isFinite(key)) continue;
    if (!bySensitivity.has(key)) bySensitivity.set(key, []);
    bySensitivity.get(key).push(run);
  }
  return [...bySensitivity.keys()].sort((a, b) => a - b).map((sensitivity) => {
    const group = bySensitivity.get(sensitivity);
    const confidences = group.flatMap((run) => (Array.isArray(run.confidences) ? run.confidences : []));
    const detections = group.reduce((sum, run) => sum + (num(run.detections) || 0), 0);
    return {
      sensitivity,
      recordings: group.length,
      failed: group.filter((run) => run.failed === true).length,
      detections,
      confirmed: group.reduce((sum, run) => sum + (num(run.confirmed) || 0), 0),
      candidate: group.reduce((sum, run) => sum + (num(run.candidate) || 0), 0),
      empty: group.filter((run) => run.failed !== true && (num(run.detections) || 0) === 0).length,
      confMin: confidences.length ? Math.min(...confidences) : null,
      confMedian: median(confidences),
      confMax: confidences.length ? Math.max(...confidences) : null,
      minConfidence: calculateSensitivityParameters(sensitivity).minConfidence,
    };
  });
}

function report(summary, { limit, dir }) {
  const base = summary.find((row) => row.sensitivity === 50) || null;
  const lines = [
    "# Kayıt analizi — hassasiyet ölçümü",
    "",
    `Gerçek kayıtlar: ${summary[0]?.recordings ?? 0} (en yeni ${limit}) · klasör \`${dir}\``,
    "Zincir: `analyzeRecording` → `radarDepthFromRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim, kopyasız).",
    "Sınır: tespitler nesne kanıtı değildir; bu tablo yalnız eşiğin listeyi nasıl doldurduğunu ölçer.",
    "",
    "| hassasiyet | min güven | tespit | onaylı | aday | yapısız kayıt | güven min/medyan/max |",
    "| ---: | ---: | ---: | ---: | ---: | ---: | --- |",
  ];
  for (const row of summary) {
    lines.push(
      `| %${row.sensitivity} | ${fmt(row.minConfidence, 3)} | ${row.detections} | ${row.confirmed} | `
      + `${row.candidate} | ${row.empty}/${row.recordings} | `
      + `${fmt(row.confMin)} / ${fmt(row.confMedian)} / ${fmt(row.confMax)} |`,
    );
  }
  if (base) {
    lines.push("");
    lines.push("## %50'ye göre kazanç");
    lines.push("");
    for (const row of summary) {
      if (row.sensitivity === 50) continue;
      const delta = row.detections - base.detections;
      const pct = base.detections > 0 ? ((delta / base.detections) * 100).toFixed(0) : "—";
      lines.push(`- %${row.sensitivity}: ${delta >= 0 ? "+" : ""}${delta} tespit (${pct}%) · yapısız kayıt ${row.empty} (taban ${base.empty})`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

describe("recordingSensitivityProbe — özet katlaması", () => {
  it("adayları duyarlılığa göre katlar, güven aralığını ve yapısız sayısını verir", () => {
    const summary = summariseRuns([
      { sensitivity: 50, detections: 2, confirmed: 1, candidate: 1, confidences: [0.5, 0.6] },
      { sensitivity: 50, detections: 0, confirmed: 0, candidate: 0, confidences: [] },
      { sensitivity: 75, detections: 5, confirmed: 2, candidate: 3, confidences: [0.3, 0.4, 0.9] },
      { sensitivity: 75, detections: 0, confirmed: 0, candidate: 0, confidences: [], failed: true },
    ]);
    expect(summary.map((row) => row.sensitivity)).toEqual([50, 75]);
    const base = summary[0];
    expect(base.detections).toBe(2);
    expect(base.empty).toBe(1);
    expect(base.confMin).toBe(0.5);
    expect(base.confMax).toBe(0.6);
    const higher = summary[1];
    // Başarısız koşum "yapısız" sayılmaz (ölçüm yok ≠ yapı yok).
    expect(higher.failed).toBe(1);
    expect(higher.empty).toBe(0);
    expect(higher.confMedian).toBe(0.4);
  });
});

(AUDIT ? describe : describe.skip)("recordingSensitivityProbe — gerçek kayıtlar (opt-in)", () => {
  it("her aday hassasiyette tespit/kademe/güven dağılımını ölçer ve raporu yazar", async () => {
    const files = newestRecordings(RECORDINGS_DIR, LIMIT);
    expect(files.length).toBeGreaterThan(0);
    const runs = [];
    for (const file of files) {
      const supplied = await readFileAsSupplied(file);
      for (const sensitivity of CANDIDATE_SENSITIVITIES) {
        const result = await analyzeRecording({ path: file.path, file: supplied, sensitivity });
        const detections = result?.ok && Array.isArray(result.analysis?.detections)
          ? result.analysis.detections
          : [];
        runs.push({
          file: file.name,
          sensitivity,
          failed: !result?.ok,
          detections: detections.length,
          confirmed: detections.filter((det) => det?.tier === "confirmed").length,
          candidate: detections.filter((det) => det?.tier === "candidate").length,
          // HÜKÜM: 3B sahnede yalnız "çiz" satırları çizilir (`drawnDetectionsOf`);
          // tablo ise hepsini basar — "listede var, 3B'de yok" farkı buradan okunur.
          draw: Number(result?.verdict?.counts?.draw) || 0,
          repeated: Number(result?.verdict?.counts?.repeated) || 0,
          cells: Number(result?.analysis?.cells) || 0,
          gridRes: Number(result?.analysis?.gridRes) || 0,
          confidences: detections.map((det) => num(det?.confidence)).filter((v) => v !== null),
        });
      }
    }
    const summary = summariseRuns(runs);
    const atBase = runs.filter((run) => run.sensitivity === 50);
    console.info("\n[kayit] %50 · dosya · hücre/ızgara · tespit · çiz · tekrar");
    for (const run of atBase) {
      console.info(`[kayit] ${run.file} · ${run.cells}/${run.gridRes} · tespit ${run.detections} · çiz ${run.draw} · tekrar ${run.repeated}`);
    }
    expect(summary.length).toBe(CANDIDATE_SENSITIVITIES.length);
    mkdirSync(REPORT_DIR, { recursive: true });
    writeFileSync(REPORT_PATH, report(summary, { limit: LIMIT, dir: RECORDINGS_DIR }), "utf8");
    console.info(`\n${report(summary, { limit: LIMIT, dir: RECORDINGS_DIR })}`);
  }, 600000);
});
