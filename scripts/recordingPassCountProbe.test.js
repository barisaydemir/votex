/**
 * recordingPassCountProbe.test.js — "KAÇ TUR?" sorusunu kaydın KENDİ
 * verisinden türetmeyi ölçer (opt-in).
 *
 * Koşum:
 *   VOTEX_PASS_COUNT_AUDIT=1 VOTEX_RECORDING_LIMIT=10 \
 *     npx vitest run scripts/recordingPassCountProbe.test.js
 *
 * Neden: `RECORDING_ANALYSIS_PASSES` bugüne kadar SABİT 8. Ama kayıt künyesi
 * `startedAt`/`stoppedAt` taşıyor ve canlı motorun analiz aralığı üretimde
 * `AUTO_ANALYZE_MIN_INTERVAL_MS` = 2 500 ms — yani bir kayıtta canlı oturumun
 * kaç kez analiz koştuğu ÖLÇÜLEBİLİR: `süre / aralık`. Sonda bu sayıyı,
 * canlı vekilini (önek tepesi) ve tur süpürmesini yan yana koyar; hiçbir eşik
 * uydurmaz (aralık üretimden, süre kayıttan).
 *
 * Rapor: `reports/kayit-analizi/tur-sayisi.md`
 */

import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  liveSessionSimulation,
  radarDepthFromPoints,
  radarDepthFromPointsProgressive,
  radarDepthFromRecording,
} from "../ui/radar/radarReplay.js";
import { AUTO_ANALYZE_MIN_INTERVAL_MS } from "../ui/live/liveAnalysis.js";
import { recordingVerdict } from "../ui/recording/recordingVerdict.js";

const AUDIT = process.env.VOTEX_PASS_COUNT_AUDIT === "1";
const LIMIT = Math.max(1, Number(process.env.VOTEX_RECORDING_LIMIT) || 10);
const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const REPORT_DIR = join(process.cwd(), "reports", "kayit-analizi");
const REPORT_PATH = join(REPORT_DIR, "tur-sayisi.md");
const RULES_PATH = join(REPORT_DIR, "tur-kurallari.md");

/** Tur adayları — 2'den 8'e ince süpürme (sabit 8'in altı ölçülüyor), sonra ölçülen tavan. */
export const PASS_CANDIDATES = Object.freeze([2, 3, 4, 5, 6, 7, 8, 12, 16, 24, 32, 48]);
// KARŞILAŞTIRMA kuralı (üretimde yok): 0.4.676–0.678'in önek vekili.
export const PREFIX_FRACTIONS = Object.freeze([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);

/** Canlı oturumun ara anları (önek tepesi = canlı vekili). */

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

function metaOf(path) {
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
    ...metaOf(file.path),
  };
}

/** Çekim süresi (s) — künyeden; okunamazsa `null` (uydurulmaz). */
export function durationSeconds(meta = {}) {
  const start = Date.parse(meta.startedAt);
  const stop = Date.parse(meta.stoppedAt);
  if (!Number.isFinite(start) || !Number.isFinite(stop) || stop <= start) return null;
  return Math.round((stop - start) / 100) / 10;
}

export function visibleOf(detections = []) {
  const { counts } = recordingVerdict({ detections });
  return (Number(counts.draw) || 0) + (Number(counts.candidate) || 0);
}

/** Canlı kadansı turlara çevir: süre / analiz aralığı (en az 2 tur). */
export function livePassesOf(seconds, intervalMs = AUTO_ANALYZE_MIN_INTERVAL_MS) {
  const sec = Number(seconds);
  const ms = Number(intervalMs);
  if (!(sec > 0) || !(ms > 0)) return null;
  return Math.max(2, Math.round((sec * 1000) / ms));
}

function report(rows) {
  const lines = [
    "# Kaç tur? — kaydın kendi verisinden",
    "",
    `Klasör \`${RECORDINGS_DIR}\` · canlı analiz aralığı **${AUTO_ANALYZE_MIN_INTERVAL_MS} ms** (üretim).`,
    "Canlı tur = çekim süresi ÷ aralık (kayıtta canlı oturumun koştuğu analiz sayısı).",
    "Önek tepesi = aynı kaydın 10 nokta diliminin en dolu tespit sayısı (canlı vekili).",
    "Görünür = çiz + aday (defterli üretim ilerlemeli koşusu).",
    "",
    "| kayıt | nokta | süre s | canlı tur | önek tepesi | canlı benzetimi | HEDEF (canlı son) | ÜRETİM: seçilen tur | seçilen görünür | süre ms | kayıt @canlı tur | "
      + `${PASS_CANDIDATES.map((n) => `${n} tur`).join(" | ")} | tepeyi karşılayan en küçük |`,
    `| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ${PASS_CANDIDATES.map(() => "---:").join(" | ")} | ---: |`,
  ];
  for (const row of rows) {
    lines.push(
      `| ${row.file} | ${row.points} | ${row.seconds ?? "—"} | ${row.livePasses ?? "—"} | ${row.peak} | `
      + `${row.live?.visible ?? "—"} | ${row.target ?? "—"} | ${row.auto?.passes ?? "—"} | ${row.auto?.visible ?? "—"} | ${row.auto?.ms ?? "—"} | ${row.atLivePasses ?? "—"} | `
      + `${PASS_CANDIDATES.map((n) => row.visible[n] ?? "—").join(" | ")} | ${row.covering ?? "—"} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

/** Aynı hedefe (canlı son liste) karşı kuralları aynı süpürme tablosunda kıyaslar. */
const RULES = [
  { name: "sabit 2", pick: () => 2 },
  { name: "sabit 5", pick: () => 5 },
  { name: "sabit 8", pick: () => 8 },
  {
    name: "nokta eşiği (<100→2, <500→3, <1000→4, ≥1000→5)",
    pick: (row) => (row.points < 100 ? 2 : (row.points < 500 ? 3 : (row.points < 1000 ? 4 : 5))),
  },
  {
    name: "önek+canlı (0.4.678)",
    pick: (row) => smallestCovering(row, Math.max(row.peak, row.live.visible)),
  },
  {
    name: "canlı son (0.4.679)",
    pick: (row) => smallestCovering(row, row.live.visible),
  },
];

function smallestCovering(row, target) {
  return PASS_CANDIDATES.find((passes) => (row.visible[passes] ?? -1) >= target)
    ?? PASS_CANDIDATES[PASS_CANDIDATES.length - 1];
}

function rulesReport(rows) {
  const measured = rows.filter((row) => Number.isFinite(row.live?.visible));
  const lines = [
    "# Tur kuralı karşılaştırması",
    "",
    `Aynı ${measured.length} kayıt · hedef = canlı benzetiminin SON listesi (operatörün 75 dediği sayı).`,
    `Görünür değerler süpürme tablosundan (${PASS_CANDIDATES.join(", ")} tur); sapma = |seçilen görünür − canlı son liste|.`,
    "Tur toplamı = seçilen koşuların analiz sayısı (maliyet vekili; önek/benzetim koşuları hariç).",
    "",
    "| kural | kapsayan kayıt | toplam görünür | Σ sapma | en büyük sapma | Σ seçilen tur |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const rule of RULES) {
    let covered = 0;
    let totalVisible = 0;
    let deviation = 0;
    let maxDeviation = 0;
    let totalPasses = 0;
    for (const row of measured) {
      const passes = rule.pick(row);
      const shown = row.visible[passes] ?? 0;
      const goal = row.live.visible;
      if (shown >= goal) covered += 1;
      totalVisible += shown;
      const gap = Math.abs(shown - goal);
      deviation += gap;
      maxDeviation = Math.max(maxDeviation, gap);
      totalPasses += passes;
    }
    lines.push(`| ${rule.name} | ${covered}/${measured.length} | ${totalVisible} | ${deviation} | ${maxDeviation} | ${totalPasses} |`);
  }
  lines.push("");
  return lines.join("\n");
}

(AUDIT ? describe : describe.skip)("recordingPassCountProbe — kaç tur (opt-in)", () => {
  it("süreden türeyen canlı turu, önek tepesini ve tur süpürmesini ölçer", async () => {
    const files = newestRecordings(RECORDINGS_DIR, LIMIT);
    expect(files.length).toBeGreaterThan(0);
    const rows = [];
    for (const file of files) {
      const supplied = suppliedOf(file);
      const decoded = await radarDepthFromRecording({ path: file.path, file: supplied });
      if (!decoded?.ok) continue;
      const geometry = decoded.recording?.points?.length
        ? decoded.recording.points
        : decoded.recording?.radarPoints || [];
      if (geometry.length < 8) continue;
      const frame = decoded.recording?.plan?.frame ?? null;
      const gridRes = decoded.recording?.plan?.gridRes ?? 0;
      let peak = 0;
      for (const fraction of PREFIX_FRACTIONS) {
        const count = Math.max(4, Math.ceil(geometry.length * fraction));
        const replay = radarDepthFromPoints({ points: geometry.slice(0, count), frame, gridRes });
        peak = Math.max(peak, visibleOf(replay.analysis?.detections || []));
      }
      const visible = {};
      for (const passes of PASS_CANDIDATES) {
        const replay = radarDepthFromPointsProgressive({ points: geometry, frame, gridRes, passes });
        visible[passes] = visibleOf(replay.analysis?.detections || []);
      }
      const covering = PASS_CANDIDATES.find((n) => visible[n] >= peak) ?? null;
      const seconds = durationSeconds(supplied);
      // ÜRETİM YOLU: tur sayısını kendisi seçer (`autoPasses`).
      const t0 = Date.now();
      const auto = await radarDepthFromRecording({ path: file.path, file: supplied, progressive: true });
      const autoMs = Date.now() - t0;
      const live = liveSessionSimulation({ points: geometry, frame, gridRes, seconds });
      // ÜRETİMLE AYNI: hedef = canlı benzetiminin SON listesi.
      const target = live?.visible ?? null;
      const livePasses = livePassesOf(seconds);
      let atLivePasses = null;
      if (Number.isFinite(livePasses)) {
        const replay = radarDepthFromPointsProgressive({ points: geometry, frame, gridRes, passes: livePasses });
        atLivePasses = visibleOf(replay.analysis?.detections || []);
      }
      rows.push({
        file: file.name,
        points: geometry.length,
        seconds,
        livePasses,
        live,
        target,
        auto: { passes: auto?.analysis?.passes ?? null, visible: visibleOf(auto?.analysis?.detections || []), ms: autoMs },
        atLivePasses,
        peak,
        visible,
        covering,
      });
    }
    expect(rows.length).toBeGreaterThan(0);
    mkdirSync(REPORT_DIR, { recursive: true });
    const text = report(rows);
    writeFileSync(REPORT_PATH, text, "utf8");
    console.info(`\n${text}`);
    const rules = rulesReport(rows);
    writeFileSync(RULES_PATH, rules, "utf8");
    console.info(`\n${rules}`);
  }, 600000);
});
