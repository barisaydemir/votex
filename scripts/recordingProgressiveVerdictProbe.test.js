/**
 * recordingProgressiveVerdictProbe.test.js — "kayıt analizi canlı 3D'de
 * gördüğümüzü veriyor mu?" sorusunu HÜKÜM düzeyinde ölçer (opt-in).
 *
 * Koşum:
 *   VOTEX_RECORDING_AUDIT=1 VOTEX_RECORDING_LIMIT=10 \
 *     npx vitest run scripts/recordingProgressiveVerdictProbe.test.js
 *
 * Neden ayrı sonda: `recordingLiveGapProbe` HAM tespit sayısını ölçüyor; panel
 * ise `recordingVerdict` hükmünü basıyor ve 3B'ye yalnız çiz/aday satırlarını
 * veriyor. Ayrıca ilerlemeli koşunun kaç TUR koştuğu görünür yapıyı doğrudan
 * belirliyor (ölçüldü: 4 tur 3 yapı · 12 tur 10 yapı — aynı kayıt). Bu sonda
 * AYNI üretim zincirini (`radarDepthFromRecording` / `radarDepthFromPoints`)
 * koşar; yeni eşik/kural yazmaz.
 *
 * CANLI VEKİLİ: canlı oturum veri BÜYÜRKEN analiz eder; aynı kaydın önekleri
 * (nokta dilimleri) o anların vekilidir. Önek TEPESİ = canlı 3D'de görülmüş
 * en dolu yapı kümesi. İyi tur sayısı, tepeyi KARŞILAYAN en küçük turdur.
 *
 * Rapor: `reports/kayit-analizi/ilerlemeli-hukum.md`
 */

import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { radarDepthFromPoints, radarDepthFromPointsProgressive, radarDepthFromRecording } from "../ui/radar/radarReplay.js";
import { recordingVerdict } from "../ui/recording/recordingVerdict.js";

const AUDIT = process.env.VOTEX_RECORDING_AUDIT === "1";
const LIMIT = Math.max(1, Number(process.env.VOTEX_RECORDING_LIMIT) || 10);
const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const REPORT_DIR = join(process.cwd(), "reports", "kayit-analizi");
const REPORT_PATH = join(REPORT_DIR, "ilerlemeli-hukum.md");

/** Aday tur sayıları — üretim varsayılanı da bu listede olmalı. */
export const PASS_SWEEP = Object.freeze([4, 8, 12, 16, 24, 32, 48]);

/** Canlı oturumun ara anları (nokta dilimi kesirleri) — vekil. */
export const PREFIX_FRACTIONS = Object.freeze([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);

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

function suppliedOf(file) {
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

/** Hüküm sayaçları — panelin bastığı sayıların TA KENDİSİ. */
export function verdictCountsOf(detections = []) {
  const { counts } = recordingVerdict({ detections });
  return {
    total: Number(counts.total) || 0,
    draw: Number(counts.draw) || 0,
    candidate: Number(counts.candidate) || 0,
    drop: Number(counts.drop) || 0,
    visible: (Number(counts.draw) || 0) + (Number(counts.candidate) || 0),
  };
}

function visibleOf(replay) {
  const detections = Array.isArray(replay?.analysis?.detections) ? replay.analysis.detections : [];
  return { ...verdictCountsOf(detections), detections: detections.length };
}

function report(rows) {
  const lines = [
    "# İlerlemeli kayıt analizi — hüküm düzeyi",
    "",
    `Klasör \`${RECORDINGS_DIR}\` · zincir: \`radarDepthFromRecording\` / \`radarDepthFromPoints\` (üretim).`,
    "Görünür = çiz + aday (3B'ye ve tabloya giden satırlar).",
    "Canlı vekili = önek tepesi (aynı kaydın nokta dilimleri; canlı oturumun ara anları).",
    "",
    "| kayıt | nokta | önek tepesi | tek geçiş | "
      + `${PASS_SWEEP.map((n) => `${n} tur`).join(" | ")} |`,
    `| --- | ---: | ---: | ---: | ${PASS_SWEEP.map(() => "---:").join(" | ")} |`,
  ];
  for (const row of rows) {
    lines.push(
      `| ${row.file} | ${row.radarPoints} | ${row.prefixPeak} | ${row.single.visible} | `
      + `${PASS_SWEEP.map((n) => (row.sweep[n] ? String(row.sweep[n].visible) : "—")).join(" | ")} |`,
    );
  }
  const total = (pick) => rows.reduce((sum, row) => sum + (pick(row) || 0), 0);
  lines.push("");
  lines.push("## Toplam");
  lines.push("");
  lines.push(`- Önek tepesi (canlı vekili): ${total((r) => r.prefixPeak)} görünür yapı`);
  lines.push(`- Tek geçiş: ${total((r) => r.single.visible)} görünür yapı`);
  for (const n of PASS_SWEEP) {
    const covered = rows.filter((row) => row.sweep[n] && row.sweep[n].visible >= row.prefixPeak).length;
    const slowest = Math.max(0, ...rows.map((row) => row.sweep[n]?.ms || 0));
    lines.push(
      `- ${n} tur: ${total((r) => r.sweep[n]?.visible)} görünür yapı · `
      + `tepeyi karşılayan kayıt ${covered}/${rows.length} · en yavaş ${slowest} ms`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

describe("recordingProgressiveVerdictProbe — hüküm sayacı", () => {
  it("çiz/aday/ele sayaçlarını tespit listesinden ayırır", () => {
    const counts = verdictCountsOf([
      { type: "void", tier: "confirmed", widthM: 1, lengthM: 1, x: 0, z: 0 },
      { type: "void", tier: "confirmed", widthM: 1, lengthM: 1, x: 3, z: 0 },
      { type: "tunnel", tier: "noise", widthM: 40, lengthM: 9, x: 0, z: 5 },
    ]);
    expect(counts.total).toBe(3);
    // İki aynı ölçü bandı + onaylı → çiz; onaysız tek → ele.
    expect(counts.draw).toBe(2);
    expect(counts.drop).toBe(1);
    expect(counts.candidate).toBe(0);
    expect(counts.visible).toBe(2);
  });
});

(AUDIT ? describe : describe.skip)("recordingProgressiveVerdictProbe — gerçek kayıtlar (opt-in)", () => {
  it("önek tepesini ve tur sayısını hüküm düzeyinde ölçer, raporu yazar", async () => {
    const files = newestRecordings(RECORDINGS_DIR, LIMIT);
    expect(files.length).toBeGreaterThan(0);
    const rows = [];
    for (const file of files) {
      const supplied = suppliedOf(file);
      const single = await radarDepthFromRecording({ path: file.path, file: supplied });
      if (!single?.ok) continue;
      const geometry = single.recording?.points?.length
        ? single.recording.points
        : single.recording?.radarPoints || [];
      if (geometry.length < 4) continue;
      const frame = single.recording?.plan?.frame ?? null;
      const gridRes = single.recording?.plan?.gridRes ?? 0;
      // CANLI VEKİLİ: veri büyürken yapılan analizlerin en dolu anı.
      let prefixPeak = 0;
      for (const fraction of PREFIX_FRACTIONS) {
        const count = Math.max(4, Math.ceil(geometry.length * fraction));
        const replay = radarDepthFromPoints({ points: geometry.slice(0, count), frame, gridRes });
        prefixPeak = Math.max(prefixPeak, visibleOf(replay).visible);
      }
      const sweep = {};
      for (const passes of PASS_SWEEP) {
        const t0 = Date.now();
        const replay = radarDepthFromPointsProgressive({ points: geometry, frame, gridRes, passes });
        const ms = Date.now() - t0;
        sweep[passes] = { ...visibleOf(replay), ms };
      }
      rows.push({
        file: file.name,
        radarPoints: Number(single.radarPoints) || 0,
        prefixPeak,
        single: visibleOf(single),
        sweep,
      });
    }
    expect(rows.length).toBeGreaterThan(0);
    mkdirSync(REPORT_DIR, { recursive: true });
    const text = report(rows);
    writeFileSync(REPORT_PATH, text, "utf8");
    console.info(`\n${text}`);
  }, 600000);
});
