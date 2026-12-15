#!/usr/bin/env node
/**
 * buildUpProbe.mjs — GERÇEK kayıtlarda "üç köşeden dördüncü köşe" önerisi
 * çıkıyor mu? Üretim zincirini çağırır; ikinci bir tespit/geometri kuralı
 * yazmaz:
 *
 *   kayıt → `pointsOf` (konum varsa metrelik, yoksa canlı adım ızgarası)
 *         → `buildDataGrid`
 *         → `analyzeLiveCells`
 *         → `buildUpProposals` (panelin çağırdığı aynı fonksiyon)
 *
 * Ölçüm yalnız ÖNERİ sayısını ve hangi kayıtta çıktığını raporlar. Öneri
 * `measured:false` olduğu için burada da "ölçüm" diye yazılmaz; "boşluk"
 * sayısı üretim tespitinden gelir, öneri sayısı ayrı sütundadır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır, Vite gerekir):
 *   VOTEX_BUILD_UP_AUDIT=1 npx vitest run scripts/buildUpProbe.test.js
 *   (isteğe bağlı: VOTEX_BUILD_UP_LIMIT=12 · VOTEX_RECORD_DIR=…)
 *   Varsayılan: kayıt klasöründeki TÜM `.bin` dosyaları.
 * Çıktı: reports/canli-insa/latest.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { BUILD_UP, buildUpProposals } from "../ui/live/buildUp.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { VOID_MIN_CELLS } from "../ui/hybrid/structureTiers.js";
import { pointsOf, savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "canli-insa", "latest.md");

const round = (value, digits = 2) => (
  Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : null
);
const fmt = (value) => (value === null || value === undefined ? "—" : String(value));

/** Kayıt dosyaları: yeni → eski; `limit=0` tümü. */
export function recordingFiles(dir, limit = 0) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir)
    .filter((name) => name.endsWith(".bin"))
    .map((name) => path.join(dir, name))
    .filter((file) => fs.statSync(file).size > 0)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return limit > 0 ? files.slice(0, limit) : files;
}

/**
 * @param {{dir?:string, limit?:number}} [options]
 * @returns {{reportPath:string, files:number, measured:number, voids:number,
 *   proposals:number, results:Array}}
 */
export function runBuildUpProbe({ dir = path.join(APPDATA, "Votex", "recordings"), limit = 0 } = {}) {
  const allFiles = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((name) => name.endsWith(".bin")).length
    : 0;
  const files = recordingFiles(dir, limit);
  const roles = savedRoles();
  const lines = [];
  lines.push("# CANLI \"ÜZERİNE İNŞA\" — gerçek kayıtlarda dördüncü köşe önerisi");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()} · kayıt klasörü: \`${dir}\``);
  lines.push(`Dolu kayıt: **${files.length}/${allFiles}** \`.bin\` (boş dosyalar ölçüme alınmaz).`);
  lines.push(`Eşleme: ${roles ? `\`${roles.key}\` → ${JSON.stringify(roles.fieldRoles)} (birim ${roles.unit})` : "YOK — ölçüm yapılamaz"}`);
  lines.push("Zincir: `pointsOf` → `buildDataGrid` → `analyzeLiveCells` → `buildUpProposals` (panel ile aynı).");
  lines.push("Öneri `measured:false` ve `status:\"proposal\"`; bu tabloda ölçüm olarak sayılmaz.");
  lines.push("");

  if (!files.length || !roles) {
    lines.push(`**Ölçülemedi:** ${files.length ? "kayıtlı alan eşlemesi yok" : "kayıt dosyası yok"}.`);
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, `${lines.join("\n")}\n`);
    for (const line of lines) console.log(line);
    return { reportPath: REPORT_PATH, files: files.length, measured: 0, voids: 0, proposals: 0, results: [] };
  }

  const results = [];
  for (const file of files) {
    const name = path.basename(file);
    try {
      const decoded = pointsOf(file, roles);
      if (!decoded.points?.length) {
        results.push({ file: name, error: decoded.positionNote || "nokta yok" });
        continue;
      }
      const grid = buildDataGrid({ points: decoded.points, frame: null });
      const analysis = analyzeLiveCells({
        cells: grid.cells,
        frame: grid.frame,
        gridRes: grid.gridRes,
        origin: grid.stats?.origin ?? null,
      });
      const detections = analysis.detections || [];
      const voids = detections.filter((det) => det.type === "void");
      const buildUp = buildUpProposals({
        detections,
        cells: grid.cells,
        frame: grid.frame,
        gridRes: grid.gridRes,
        diagnostics: true,
      });
      results.push({
        file: name,
        source: decoded.path,
        points: decoded.points.length,
        cells: grid.cells.length,
        gridRes: grid.gridRes,
        voids: voids.length,
        checked: buildUp.checked,
        proposals: buildUp.proposals.length,
        lowMeasured: buildUp.low?.measured === true,
        threshold: round(buildUp.low?.threshold),
        dimensions: buildUp.proposals.map((proposal) => `${round(proposal.widthM)} × ${round(proposal.lengthM)} m`),
        diagnostics: buildUp.diagnostics || [],
        notes: buildUp.proposals.length ? buildUp.note : "",
      });
    } catch (error) {
      results.push({ file: name, error: error?.message || String(error) });
    }
  }

  const measured = results.filter((result) => !result.error);
  const voids = measured.reduce((sum, result) => sum + result.voids, 0);
  const proposals = measured.reduce((sum, result) => sum + result.proposals, 0);
  const checked = measured.reduce((sum, result) => sum + result.checked, 0);
  const withProposal = measured.filter((result) => result.proposals > 0).length;

  lines.push("## Kayıt başına");
  lines.push("");
  lines.push("| kayıt | kaynak | nokta | hücre | ızgara | boşluk | taranan boşluk | öneri | eşik (nT) | öneri boyutu |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|");
  for (const result of results) {
    if (result.error) {
      lines.push(`| ${result.file} | — | — | — | — | — | — | — | — | ölçülemedi: ${result.error} |`);
      continue;
    }
    lines.push(`| ${result.file} | ${result.source} | ${result.points} | ${result.cells} | ${result.gridRes}² | ${result.voids} | ${result.checked} | ${result.proposals} | ${fmt(result.threshold)} | ${result.dimensions.length ? result.dimensions.join(" · ") : "—"} |`);
  }
  lines.push("");
  lines.push("## Boşluk kapıları (neden öneri var/yok)");
  lines.push("");
  lines.push("| kayıt | boşluk # | tespit hücresi | kutuda hücre | düşük hücre | bileşen | kutu min/med/max (nT) | eşik (nT) | zarf | dışbükey/içe | köşe desteği | doluluk | kenar desteği | sonuç |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  let diagnosticRows = 0;
  for (const result of measured) {
    for (const entry of result.diagnostics || []) {
      diagnosticRows += 1;
      const values = [entry.boxValueMin, entry.boxValueMedian, entry.boxValueMax].map(fmt).join(" / ");
      const turns = `${fmt(entry.convexCorners)} / ${fmt(entry.concaveCorners)}`;
      lines.push(`| ${result.file} | ${entry.index + 1} | ${fmt(entry.detectionArea)} | ${fmt(entry.boxCells)} | ${fmt(entry.lowCells)} | ${fmt(entry.componentCells)} | ${values} | ${fmt(entry.threshold)} | ${fmt(entry.hullCorners)} | ${turns} | ${fmt(entry.supported)} | ${fmt(entry.fillRatio)} | ${fmt(entry.edgeCoverage)} | ${entry.reason || "—"} |`);
    }
  }
  if (!diagnosticRows) lines.push("| — | — | — | — | — | — | — | — | — | — | — | — | — | boşluk yok / düşük eşik ölçülmedi |");
  const shaped = measured.flatMap((result) => (result.diagnostics || [])
    .filter((entry) => entry.maskRows)
    .map((entry) => ({ file: result.file, entry })));
  if (shaped.length) {
    lines.push("");
    lines.push("### Maskeye giren boşlukların hücre deseni");
    lines.push("");
    lines.push("`#` = düşük hücre, `.` = boş; satırlar tespit kutusunun yerel maskesidir.");
    lines.push("");
    lines.push("| kayıt | boşluk # | desen | zarf | dışbükey/içe |");
    lines.push("|---|---|---|---|---|");
    for (const { file, entry } of shaped) {
      lines.push(`| ${file} | ${entry.index + 1} | \`${entry.maskRows}\` | ${fmt(entry.hullCorners)} | ${fmt(entry.convexCorners)} / ${fmt(entry.concaveCorners)} |`);
    }
  }
  lines.push("");
  lines.push("## Hüküm");
  lines.push("");
  lines.push(`- Ölçülen kayıt: **${measured.length}/${files.length}**${results.length > measured.length ? ` · ölçülemeyen: **${results.length - measured.length}**` : ""}`);
  lines.push(`- Üretim boşluk tespiti: **${voids}** · \`buildUpProposals\` tarafından taranan boşluk: **${checked}**`);
  lines.push(`- Dördüncü köşe önerisi: **${proposals}** · öneri çıkan kayıt: **${withProposal}**`);
  lines.push(`- Eşik farkı: boşluk tespiti \`VOID_MIN_CELLS = ${VOID_MIN_CELLS}\` · buildUp maskesi \`BUILD_UP.MIN_CELLS = ${BUILD_UP.MIN_CELLS}\``);
  const gateEntries = measured.flatMap((result) => result.diagnostics || []);
  const lowGate = gateEntries.filter((entry) => String(entry.reason || "").startsWith("düşük hücre"));
  const hullGate = gateEntries.filter((entry) => String(entry.reason || "").startsWith("dışbükey zarf"));
  if (lowGate.length) {
    const lows = lowGate.map((entry) => entry.lowCells).filter((value) => Number.isFinite(value));
    lines.push(`- Düşük-maske kapısı: **${lowGate.length}** boşlukta düşük hücre **${Math.min(...lows)}–${Math.max(...lows)}** (< BUILD_UP.MIN_CELLS = ${BUILD_UP.MIN_CELLS}).`);
  }
  if (hullGate.length) {
    const detail = hullGate.map((entry) => `boşluk ${entry.index + 1}: ${entry.lowCells} hücre, zarf ${entry.hullCorners} (dışbükey ${fmt(entry.convexCorners)} / içe ${fmt(entry.concaveCorners)})`).join(" · ");
    lines.push(`- Zarf kapısı: **${hullGate.length}** boşlukta üç köşe yok — ${detail}.`);
  }
  lines.push(`- Sonuç: ${proposals > 0 ? "**VAR** — aşağıdaki kayıtlarda hayalet öneri üretildi." : "**YOK** — mevcut kayıtlarda üç köşe kapısını geçen boşluk bulunmadı."}`);
  lines.push("");

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${lines.join("\n")}\n`);
  for (const line of lines) console.log(line);
  return { reportPath: REPORT_PATH, files: files.length, measured: measured.length, voids, proposals, results };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-insa/latest.md",
];
