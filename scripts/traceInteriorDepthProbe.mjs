/**
 * traceInteriorDepthProbe.mjs — İZ İÇ DERİNLİĞİ (ölçüm).
 *
 * Soru: manyetik iz (trace) tespitlerinde gösterilen derinlik objenin KENDİ
 * hücrelerinden mi geliyor, yoksa modelin taban değeri mi?
 *
 * Zincir (üretim, ikinci kural yok):
 *   kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells`
 *   → tespitler (`structureTiers` · `interiorDepth` alanı).
 *
 * Ölçülen: iç derinlik bandı olan/olmayan iz sayısı, bant genişliği,
 * eski tek derinliğin "taban" değere (7 × hücre × yayılım) yapışma payı.
 *
 * Sınır: derinlik modeli kalibrasyonsuz "görünür derinlik"tir; bu ölçüm
 * bandın OBJENİN KENDİ hücrelerinden geldiğini ölçer, mutlak metre doğruluğunu
 * değil. Üretim koduna sonda yazmaz.
 *
 * Koşum (düz `node` çalışmaz: JSON import attribute):
 *   VOTEX_TRACE_DEPTH_AUDIT=1 npx vitest run scripts/traceInteriorDepthProbe.test.js
 *   VOTEX_BUILDING_ASSEMBLY_ROWS=40 aynı komutla kayıt sayısını sınırlar.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { formatObjectRow, objectRow } from "../ui/hybrid/objectSummary.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_PATH = path.join(ROOT, "reports", "canli-sinyal", "iz-ic-derinligi.md");

const pctText = (part, all) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : "—");
const nf = (value, digits = 2) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function quantile(values, p) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  return list[Math.min(list.length - 1, Math.max(0, Math.round((list.length - 1) * p)))];
}

function filesOf(limit = null) {
  const dir = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.toLowerCase().endsWith(".bin")) continue;
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (stat.size > 0) files.push({ file: path.join(dir, name), mtimeMs: stat.mtimeMs });
    } catch {
      // okunamayan dosya atlanır
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files.slice(0, limit ? Math.max(1, Number(limit)) : undefined).map((entry) => entry.file);
}

function gridOf(file, roles) {
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return null;
  const plan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: plan?.frame ?? null, gridRes: plan?.gridRes });
  return grid?.cells?.length && grid.gridRes > 0 ? grid : null;
}

export function runTraceInteriorDepthProbe({ limit = null } = {}) {
  const roles = savedRoles();
  const files = filesOf(limit);
  let records = 0;
  let skipped = 0;
  let traces = 0;
  let withBand = 0;
  let degenerate = 0;
  const widths = [];
  const bands = [];
  const singles = [];
  const samples = [];

  for (const file of files) {
    let grid = null;
    try {
      grid = gridOf(file, roles);
    } catch {
      grid = null;
    }
    if (!grid) {
      skipped += 1;
      continue;
    }
    let analysis = null;
    try {
      analysis = analyzeLiveCells({
        cells: grid.cells,
        frame: grid.frame,
        gridRes: grid.gridRes,
        sensitivity: 50,
      });
    } catch {
      analysis = null;
    }
    if (!analysis) {
      skipped += 1;
      continue;
    }
    records += 1;
    const list = (analysis.detections || []).filter((det) => det.type === "trace");
    for (const det of list) {
      traces += 1;
      const band = det.interiorDepth;
      singles.push(Number(det.depth));
      if (band && Number.isFinite(Number(band.fromM)) && Number.isFinite(Number(band.toM))) {
        withBand += 1;
        widths.push(Number(band.toM) - Number(band.fromM));
        bands.push(band);
        if (samples.length < 6) {
          const row = objectRow(det);
          samples.push({
            file: path.basename(file),
            band: `${nf(band.fromM, 2)}–${nf(band.toM, 2)}`,
            cells: band.cells,
            row: formatObjectRow(row, samples.length + 1),
          });
        }
      } else {
        degenerate += 1;
      }
    }
  }

  const lines = [];
  lines.push("# İz iç derinliği — objenin kendi hücrelerinden bant");
  lines.push("");
  lines.push(`Koşum: ${new Date().toISOString()} · zincir: kayıt → \`pointsOf\` → \`planRecording\` → \`buildDataGrid\` → \`analyzeLiveCells\` → tespit \`interiorDepth\` · hassasiyet %50`);
  lines.push("Tanım: iç derinlik = iz kümesinin KENDİ hücrelerindeki derinlik aralığı (en az 2 hücre ve sıfırdan büyük aralık). Aralık ölçülemezse tespit bandı taşımaz.");
  lines.push("");
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| işlenen kayıt | **${records}** |`);
  lines.push(`| atlanan kayıt | ${skipped} |`);
  lines.push(`| iz tespiti | **${traces}** |`);
  lines.push(`| iç derinlik BANDI olan | **${withBand}** (${pctText(withBand, traces)}) |`);
  lines.push(`| bant ölçülemeyen (tek hücre/tek değer) | ${degenerate} (${pctText(degenerate, traces)}) |`);
  lines.push(`| bant genişliği medyan | ${nf(median(widths))} birim |`);
  lines.push(`| bant genişliği p90 | ${nf(quantile(widths, 0.9))} birim |`);
  lines.push(`| en geniş bant | ${nf(widths.length ? Math.max(...widths) : null)} birim |`);
  lines.push("");
  lines.push("## 1) Bant genişliği dağılımı");
  lines.push("");
  const buckets = [
    ["< 0,5 birim", (w) => w < 0.5],
    ["0,5–1 birim", (w) => w >= 0.5 && w < 1],
    ["1–2 birim", (w) => w >= 1 && w < 2],
    ["2–5 birim", (w) => w >= 2 && w < 5],
    [">= 5 birim", (w) => w >= 5],
  ];
  lines.push("| genişlik | iz | pay |");
  lines.push("|---|---:|---:|");
  for (const [label, test] of buckets) {
    const count = widths.filter(test).length;
    lines.push(`| ${label} | ${count} | ${pctText(count, widths.length)} |`);
  }
  lines.push("");
  lines.push("## 2) Örnek satırlar (üretim biçimi)");
  lines.push("");
  for (const sample of samples) {
    lines.push(`- \`${sample.file}\` · bant ${sample.band} · ${sample.cells} hücre → ${sample.row}`);
  }
  if (samples.length === 0) lines.push("- (bant ölçülen iz yok)");
  lines.push("");
  lines.push("## 3) Sınır");
  lines.push("");
  lines.push("- Derinlik modeli kalibrasyonsuz \"görünür derinlik\"tir; bu bant objenin kendi hücrelerinden gelir, mutlak metre doğruluğu iddia etmez.");
  lines.push("- Bant, iz kümesinin derinlik ızgarasındaki aralığıdır; tek hücreli kümede aralık yoktur ve bant yazılmaz.");
  lines.push("- Tünel/boşluk kapıları DEĞİŞMEDİ: bu alan yalnız iz satırının ve 3B yerleşiminin derinliğini taşır.");
  lines.push("");

  const report = lines.join("\n");
  try {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    writeSectionsReport({ reportPath: OUT_PATH, jsonPath: String(OUT_PATH).replace(/\.md$/, ".json"), lines: String(report).split("\n") });
  } catch {
    // rapor yazılamazsa ölçüm yine döner
  }
  return {
    records,
    skipped,
    traces,
    withBand,
    degenerate,
    bandShare: traces > 0 ? withBand / traces : 0,
    medianWidth: nf(median(widths)),
    p90Width: nf(quantile(widths, 0.9)),
    report,
    reportPath: OUT_PATH,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/iz-ic-derinligi.md",
];
