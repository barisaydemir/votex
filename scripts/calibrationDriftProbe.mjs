#!/usr/bin/env node
/**
 * calibrationDriftProbe.mjs — kalibrasyon kayması denetiminin ölçümü.
 *
 * Gerçek kimlik pencereleri (`%APPDATA%\Votex\identity\kimlik-pencereleri-*.json`)
 * ÜRETİM `calibratePosition` yoluyla ölçülür; kabul edilen ölçümler referans/artık
 * kaymasına girer. Sentetik bilinen kaydırma + gürültü tekrarı eşiğin altında
 * kalan ölçek sapmasını ölçer; bilinen +%0/+4/+5,1 kayma ve sütun/işaret değişimi
 * kararları ayrı sınanır.
 *
 * Bu bir saha kayma sıklığı ölçümü DEĞİLDİR: gerçek arşivde kabul edilen
 * kalibrasyon yoksa kayma çifti de yoktur; sentetik kayma gerçek ölçüm sayılmaz.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_DRIFT_AUDIT=1 npx vitest run scripts/calibrationDriftProbe.test.js
 *   (isteğe bağlı: VOTEX_DRIFT_TRIALS=200 · VOTEX_DRIFT_LIMIT=12 ·
 *    VOTEX_IDENTITY_DIR=…)
 * Çıktı: reports/canli-sinyal/kalibrasyon-kaymasi.md
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

import {
  POSITION_SLIDE_DISTANCE_M,
  calibratePosition,
} from "../ui/device/positionCalibration.js";
import { calibrationFromMeasurement } from "../ui/device/positionTrack.js";
import {
  CALIBRATION_DRIFT_TOLERANCE,
  auditCalibrationDrift,
  calibrationDriftText,
} from "../ui/live/calibrationDrift.js";
import { readWindowsFile } from "./axisCalibration.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (value, digits = 2) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);
const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const pct = (value) => {
  const n = num(value);
  if (n === null) return "—";
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${String(round(Math.abs(n) * 100, 1)).replace(".", ",")}%`;
};
const stats = (values) => {
  const list = values.filter((v) => num(v) !== null).map(Number).sort((a, b) => a - b);
  if (!list.length) return { count: 0, median: null, p95: null, max: null };
  const at = (q) => list[Math.min(list.length - 1, Math.floor(q * (list.length - 1)))];
  return { count: list.length, median: at(0.5), p95: at(0.95), max: list[list.length - 1] };
};

/** Tohumlu normal dağılım — sentetik gürültü (gerçek ölçüm değil). */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function normal(rng) {
  const u = Math.max(1e-9, rng());
  const v = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Sentetik koşum: bilinen 1 m kaydırma + gürültü. */
function syntheticWindows({ seed = 1, noise = 2, rows = 120, width = 6, x = 1250, y = 1180 } = {}) {
  const rng = seeded(seed);
  const build = (fn) => Array.from({ length: rows }, (_, i) => (
    Array.from({ length: width }, (_, c) => fn(c, i))
  ));
  const progress = (i) => (i < 40 ? 0 : i < 60 ? (i - 39) / 20 : 1);
  const wobble = () => normal(rng) * noise;
  return {
    names: Array.from({ length: width }, (_, i) => `#${i + 1}`),
    windows: {
      stance: build((c, i) => (c === 4 || c === 5 ? wobble() : 0)),
      shift_x: build((c, i) => (c === 4 ? x * progress(i) + wobble() : wobble())),
      shift_y: build((c, i) => (c === 5 ? y * progress(i) + wobble() : wobble())),
    },
  };
}

const contract = ({ x = 1000, y = 1200, roles = ["#2", "#3"], signs = [1, 1] } = {}) => ({
  version: 1,
  distanceM: POSITION_SLIDE_DISTANCE_M,
  roles: { x_pos: roles[0], y_pos: roles[1] },
  unitsPerMetre: { x, y },
  sign: { x: signs[0], y: signs[1] },
});

export function runDriftProbe({
  identityDir = null,
  trials = null,
  limit = null,
} = {}) {
  const dir = path.resolve(identityDir ?? process.env.VOTEX_IDENTITY_DIR ?? path.join(APPDATA, "Votex", "identity"));
  const count = Math.max(20, Number(trials ?? process.env.VOTEX_DRIFT_TRIALS ?? 200) || 200);
  const maxFiles = Math.max(1, Number(limit ?? process.env.VOTEX_DRIFT_LIMIT ?? 12) || 12);
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".json"))
      .map((name) => path.join(dir, name))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, maxFiles)
    : [];
  if (!files.length) return { files: 0, error: `kimlik penceresi yok: ${dir}`, reportPath: null };

  const sessions = files.map((file) => {
    const loaded = readWindowsFile(file);
    const out = calibratePosition(loaded, { distanceM: POSITION_SLIDE_DISTANCE_M });
    return {
      name: path.basename(file),
      ok: out.ok === true,
      reason: out.ok ? out.reason : out.reason,
      calibration: out,
    };
  });
  const accepted = sessions.filter((s) => s.ok && calibrationFromMeasurement(s.calibration));

  const realDrifts = [];
  for (let i = 0; i < accepted.length; i += 1) {
    for (let j = i + 1; j < accepted.length; j += 1) {
      const baseline = calibrationFromMeasurement(accepted[j].calibration);
      const measured = calibrationFromMeasurement(accepted[i].calibration);
      const audit = auditCalibrationDrift({ baseline, measured });
      realDrifts.push({ from: accepted[j].name, to: accepted[i].name, audit });
    }
  }

  // Sentetik eşik ölçümü: bilinen 1250/1180, gürültü SD 2 sayaç.
  const scales = [];
  for (let i = 0; i < count; i += 1) {
    const out = calibratePosition(syntheticWindows({ seed: 1000 + i, noise: 2 }), {
      distanceM: POSITION_SLIDE_DISTANCE_M,
    });
    if (!out.ok) continue;
    scales.push({
      x: (out.x.unitsPerMetre - 1250) / 1250,
      y: (out.y.unitsPerMetre - 1180) / 1180,
    });
  }
  const xNoise = stats(scales.map((s) => Math.abs(s.x)));
  const yNoise = stats(scales.map((s) => Math.abs(s.y)));

  const driftCases = [
    { label: "+0%", baseline: contract({ x: 1250, y: 1180 }), measured: contract({ x: 1250, y: 1180 }) },
    { label: "+4% / +3%", baseline: contract({ x: 1250, y: 1180 }), measured: contract({ x: 1300, y: 1215.4 }) },
    { label: "+5,1%", baseline: contract({ x: 1250, y: 1180 }), measured: contract({ x: 1314, y: 1180 }) },
    { label: "−4% / −3%", baseline: contract({ x: 1250, y: 1180 }), measured: contract({ x: 1200, y: 1144.6 }) },
    { label: "sütun değişti", baseline: contract(), measured: contract({ roles: ["#4", "#5"] }) },
    { label: "işaret döndü", baseline: contract(), measured: contract({ signs: [-1, 1] }) },
  ].map((entry) => ({
    ...entry,
    audit: auditCalibrationDrift({
      baseline: entry.baseline,
      measured: entry.measured,
      tolerance: CALIBRATION_DRIFT_TOLERANCE,
    }),
  }));

  const reasons = new Map();
  for (const session of sessions) {
    if (session.ok) continue;
    const key = String(session.reason || "ölçülemedi")
      .replace(/\s*\([^)]*\)\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
    reasons.set(key, (reasons.get(key) || 0) + 1);
  }

  const lines = [
    "# Canlı sinyal — kalibrasyon kayması denetimi (Fikir 10)",
    "",
    `- Kimlik klasörü: \`${dir}\``,
    `- Denetlenen oturum: ${sessions.length} · kabul edilen kalibrasyon: **${accepted.length}**`,
    `- Kayma eşiği: **%${round(CALIBRATION_DRIFT_TOLERANCE * 100, 1)}** (göreli ölçek)`,
    `- Gürültü tekrarı: ${count} sentetik koşum`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Gerçek kimlik oturumları",
    "",
    "| oturum | kabul | X birim/m | Y birim/m | sütunlar | sonuç |",
    "|---|---|---|---|---|---|",
  ];
  for (const session of sessions) {
    const out = session.calibration;
    lines.push(
      `| ${session.name} | ${session.ok ? "✅" : "⛔"}`
      + ` | ${out.ok ? round(out.x.unitsPerMetre, 1) : "—"}`
      + ` | ${out.ok ? round(out.y.unitsPerMetre, 1) : "—"}`
      + ` | ${out.ok ? `${out.x.column}/${out.y.column}` : "—"}`
      + ` | ${String(out.reason || "").replace(/\|/g, "\\|")} |`,
    );
  }
  lines.push(
    "",
    "### Gerçek kayma — ölçülemedi",
    "",
    accepted.length < 2
      ? `- **Kabul edilen kalibrasyon ${accepted.length}/${sessions.length}**; referans/artık çifti kurulamadı → gerçek saha kayma sıklığı **ölçülmedi** (0 yazmak \"kayma yok\" demek olurdu).`
      : `- **${accepted.length}** kabul edilen ölçümden **${realDrifts.length}** çift karşılaştırıldı; kayma çifti sayısı raporda.`,
    "",
    "### Kabul edilmeyenlerin sebebi",
    "",
  );
  for (const [reason, n] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) {
    lines.push(`- **${n}** × ${reason}`);
  }

  lines.push(
    "",
    "## Sentetik eşik ölçümü (gerçek ölçüm değil)",
    "",
    `- Bilinen kaydırma: X 1250 · Y 1180; gürültü SD 2 sayaç; ${scales.length}/${count} ölçüm kabul edildi`,
    `- X sapması: medyan **${pct(xNoise.median)}** · p95 **${pct(xNoise.p95)}** · en yüksek **${pct(xNoise.max)}**`,
    `- Y sapması: medyan **${pct(yNoise.median)}** · p95 **${pct(yNoise.p95)}** · en yüksek **${pct(yNoise.max)}**`,
    `- Eşik **%${round(CALIBRATION_DRIFT_TOLERANCE * 100, 1)}**: sentetik gürültünün p95'inin üstünde pay bırakır; gerçek saha tekrarıyla DOĞRULANMADI.`,
    "",
    "## Sentetik kayma kararları (kural doğrulaması)",
    "",
    "| durum | kod | satır |",
    "|---|---|---|",
  );
  for (const entry of driftCases) {
    lines.push(
      `| ${entry.label} | ${entry.audit.code} | ${calibrationDriftText(entry.audit)} |`,
    );
  }

  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- **Gerçek saha kayma sıklığı ölçülmedi**: arşivde kabul edilen kalibrasyon yoksa"
    + " referans/artık çifti kurulamaz; \"0 kayma\" yazmak ölçüm değil, yokluk olurdu.",
    "- Sentetik bilinen kaydırma + gürültü gerçek ölçüm DEĞİLDİR: eşik, sentetik"
    + " gürültünün p95'inin üstünde bir tasarım payıdır; sahada doğrulanmadı.",
    "- Ground truth (yer gerçeği) yok: kalibrasyon ölçeği 1 m kaydırmanın kendisine"
    + " bağlıdır; kaydırma 1 m değilse ölçek bozulur ve kayma denetimi de yanıltır.",
    "- Ölçek cihazın kendi sayacındadır (`birim/m`); \"cm/m\" iddiası yoktur.",
    "- Gerçek saha kaydı simüle edilmedi; BLE zamanlaması/operatör etkileşimi yoktur.",
    "",
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "kalibrasyon-kaymasi.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`kimlik oturumu: ${sessions.length} · kabul ${accepted.length}`);
  console.log(`sentetik ölçek: ${scales.length}/${count} kabul · X p95 ${pct(xNoise.p95)} · Y p95 ${pct(yNoise.p95)}`);
  console.log(`rapor: ${reportPath}`);

  return {
    files: files.length,
    sessions,
    accepted: accepted.length,
    realDrifts,
    noise: { trials: count, accepted: scales.length, x: xNoise, y: yNoise },
    driftCases,
    reportPath,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/kalibrasyon-kaymasi.md",
];
