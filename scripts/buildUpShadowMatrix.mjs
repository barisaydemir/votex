/**
 * buildUpShadowMatrix.mjs — "üzerine inşa" için GÖLGE aday matrisi.
 *
 * Hiçbir varyant canlı panele bağlanmaz; `liveBuildUp` çizilmez. Amaç, gerçek
 * kayıtlarda hangi kapının ne kadar öneri ürettiğini ve bunun gürültüye ne
 * kadar bağlı olduğunu AYNI üretim zinciriyle ölçmektir:
 *
 *   kayıt → `pointsOf` → `buildDataGrid` → `analyzeLiveCells`
 *         → `buildUpProposals({ options })`
 *
 * Varyantlar:
 *   - mevcut kural: 6 hücre, köşe yarıçapı 1,5, katı zarf (tam 3 köşe)
 *   - 3/4 hücre kapısı
 *   - 0,75 / 1,0 / 1,5 / 2,0 hücre köşe yarıçapı
 *   - 5 köşeli zarfı sınırlı alan kaybıyla üçgene indirme
 *
 * Üç ölçüm:
 *   1. tam kayıt: öneri sayısı + boyut
 *   2. ardışık dilimler: aynı önerinin komşu dilimde tekrarı (nokta sırasına
 *      göre; bu bir ZAMAN iddiası değildir)
 *   3. karıştırılmış kontrol: aynı tespit kutuları, hücre manyetik değerleri
 *      deterministik karıştırılmış; öneri geometriden mi doğuyor?
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_BUILD_UP_SHADOW_AUDIT=1 npx vitest run scripts/buildUpShadowMatrix.test.js
 *   (isteğe bağlı: VOTEX_BUILD_UP_LIMIT, VOTEX_RECORD_DIR)
 * Çıktı: reports/canli-insa/golge-matris.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { buildUpProposals } from "../ui/live/buildUp.js";
import { createBuildUpStabilityGate } from "../ui/live/buildUpStability.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { recordingFiles } from "./buildUpProbe.mjs";
import { pointsOf, savedRoles, shuffled } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "canli-insa", "golge-matris.md");
export const SEGMENTS = 6;

/** Gölge varyantları — hepsi yalnız bu sonda tarafından kullanılır. */
export const VARIANTS = Object.freeze([
  { id: "mevcut · 6h · r1,5", minCells: 6, cornerRadiusCells: 1.5, hullMode: "strict" },
  { id: "3h · r1,5", minCells: 3, cornerRadiusCells: 1.5, hullMode: "strict" },
  { id: "4h · r1,5", minCells: 4, cornerRadiusCells: 1.5, hullMode: "strict" },
  { id: "3h · r0,75", minCells: 3, cornerRadiusCells: 0.75, hullMode: "strict" },
  { id: "3h · r1,0", minCells: 3, cornerRadiusCells: 1.0, hullMode: "strict" },
  { id: "3h · r1,25", minCells: 3, cornerRadiusCells: 1.25, hullMode: "strict" },
  { id: "3h · r2,0", minCells: 3, cornerRadiusCells: 2.0, hullMode: "strict" },
  { id: "6h · r0,75", minCells: 6, cornerRadiusCells: 0.75, hullMode: "strict" },
  { id: "6h · r2,0", minCells: 6, cornerRadiusCells: 2.0, hullMode: "strict" },
  { id: "3h · r1,5 · 5köşe %20", minCells: 3, cornerRadiusCells: 1.5, hullMode: "simplify", maxHullLoss: 0.2 },
  { id: "4h · r1,5 · 5köşe %20", minCells: 4, cornerRadiusCells: 1.5, hullMode: "simplify", maxHullLoss: 0.2 },
  { id: "6h · r1,5 · 5köşe %20", minCells: 6, cornerRadiusCells: 1.5, hullMode: "simplify", maxHullLoss: 0.2 },
  { id: "3h · r1,0 · 5köşe %20", minCells: 3, cornerRadiusCells: 1.0, hullMode: "simplify", maxHullLoss: 0.2 },
  { id: "3h · r1,5 · 5köşe %35", minCells: 3, cornerRadiusCells: 1.5, hullMode: "simplify", maxHullLoss: 0.35 },
  { id: "3h · r1,5 · 8komşu", minCells: 3, cornerRadiusCells: 1.5, hullMode: "strict", connectivity: 8 },
  { id: "4h · r1,5 · 8komşu", minCells: 4, cornerRadiusCells: 1.5, hullMode: "strict", connectivity: 8 },
  { id: "3h · r1,0 · 8komşu", minCells: 3, cornerRadiusCells: 1.0, hullMode: "strict", connectivity: 8 },
  { id: "3h · r1,25 · 8komşu", minCells: 3, cornerRadiusCells: 1.25, hullMode: "strict", connectivity: 8 },
  { id: "4h · r1,25 · 8komşu", minCells: 4, cornerRadiusCells: 1.25, hullMode: "strict", connectivity: 8 },
  { id: "3h · r1,5 · 5köşe %20 · 8komşu", minCells: 3, cornerRadiusCells: 1.5, hullMode: "simplify", maxHullLoss: 0.2, connectivity: 8 },
  { id: "tespit kümesi · 8komşu · r1,5", minCells: 6, maskFromDetection: true, cornerRadiusCells: 1.5, hullMode: "strict", connectivity: 8 },
  { id: "tespit kümesi · 8komşu · r1,25", minCells: 6, maskFromDetection: true, cornerRadiusCells: 1.25, hullMode: "strict", connectivity: 8 },
  { id: "tespit kümesi · 8komşu · r1,0", minCells: 6, maskFromDetection: true, cornerRadiusCells: 1.0, hullMode: "strict", connectivity: 8 },
]);

const round = (value, digits = 2) => (
  Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : null
);
const fmt = (value) => (value === null || value === undefined ? "—" : String(value));
const median = (values) => {
  const list = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};

function analyzePoints(points) {
  const grid = buildDataGrid({ points, frame: null });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    origin: grid.stats?.origin ?? null,
  });
  return { grid, detections: analysis.detections || [] };
}

function runVariant(variant, run, diagnostics = false) {
  return buildUpProposals({
    detections: run.detections,
    cells: run.grid.cells,
    frame: run.grid.frame,
    gridRes: run.grid.gridRes,
    options: variant,
    diagnostics,
  });
}

function controlCells(grid, seed) {
  const values = shuffled(
    grid.cells.map((cell) => Number(cell?.magnetic ?? cell?.nT)),
    seed,
  );
  return grid.cells.map((cell, index) => ({
    ...cell,
    magnetic: values[index],
    nT: values[index],
  }));
}

function stepMOf(run) {
  return ((run.grid.frame.widthM + run.grid.frame.lengthM) / 2) / Math.max(1, run.grid.gridRes);
}

function matchProposal(a, b, stepM) {
  if (!a || !b) return false;
  const distance = Math.hypot(a.x - b.x, a.z - b.z);
  const widthRatio = Math.abs(a.widthM - b.widthM) / Math.max(1e-6, a.widthM, b.widthM);
  const lengthRatio = Math.abs(a.lengthM - b.lengthM) / Math.max(1e-6, a.lengthM, b.lengthM);
  return distance <= stepM * 1.5 && widthRatio <= 0.5 && lengthRatio <= 0.5;
}

function segmentOf(points, segments = SEGMENTS) {
  const list = [];
  const per = Math.max(1, Math.ceil(points.length / segments));
  for (let index = 0; index < segments; index += 1) {
    const slice = points.slice(index * per, (index + 1) * per);
    if (slice.length >= 4) list.push({ index: index + 1, points: slice });
  }
  return list;
}

/**
 * @param {{dir?:string, limit?:number, variants?:Array}} [options]
 * @returns {{reportPath:string, files:number, measured:number,
 *   variants:Array, records:Array}}
 */
export function runBuildUpShadowMatrix({
  dir = path.join(APPDATA, "Votex", "recordings"),
  limit = 0,
  variants = VARIANTS,
} = {}) {
  const files = recordingFiles(dir, limit);
  const roles = savedRoles();
  const lines = [];
  lines.push("# CANLI \"ÜZERİNE İNŞA\" — gölge aday matrisi");
  lines.push("");
  lines.push("Tarih: " + new Date().toISOString() + " · kayıt klasörü: `" + dir + "`");
  lines.push(`Dolu kayıt: **${files.length}** · ardışık dilim: **${SEGMENTS}** · varyantlar canlıya bağlama: **YOK** · kararlılık kapısı: **canlı, 2 ardışık**`);
  lines.push("Eşleme: " + (roles ? "`" + roles.key + "` → " + JSON.stringify(roles.fieldRoles) + " (birim " + roles.unit + ")" : "YOK — ölçüm yapılamaz"));
  lines.push("Zincir: `pointsOf` → `buildDataGrid` → `analyzeLiveCells` → `buildUpProposals({ options })`.");
  lines.push("`options` yalnız bu gölge matriste verilir; panel varsayılanları değişmez.");
  lines.push("Kararlılık kapısı (`confirmations = 2`) bir öneriyi ancak aynı geometriyle iki ardışık dilimde gösterir; ilk görülen aday gizlenir.");
  lines.push("");

  if (!files.length || !roles) {
    lines.push(`**Ölçülemedi:** ${files.length ? "kayıtlı alan eşlemesi yok" : "kayıt dosyası yok"}.`);
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    writeSectionsReport({ reportPath: REPORT_PATH, jsonPath: String(REPORT_PATH).replace(/\.md$/, ".json"), lines: lines });
    for (const line of lines) console.log(line);
    return { reportPath: REPORT_PATH, files: files.length, measured: 0, variants: [], records: [] };
  }

  const records = [];
  const variantRows = variants.map((variant) => ({
    variant,
    recordsWithProposals: [],
    proposals: 0,
    controlProposals: 0,
    controlRecords: 0,
    segmentRecords: 0,
    segmentObservations: 0,
    adjacentPairs: 0,
    repeated: 0,
    widths: [],
    lengths: [],
    areas: [],
    segmentWidths: [],
    segmentLengths: [],
    segmentAreas: [],
    segmentRecordsWithProposals: new Set(),
    gateVisible: 0,
    gateFiltered: 0,
    gateRecords: new Set(),
    controlWidths: [],
    reasons: new Map(),
    hullLosses: [],
  }));

  for (const file of files) {
    const name = path.basename(file);
    let decoded;
    let full = null;
    let control = null;
    let segments = [];
    try {
      decoded = pointsOf(file, roles);
      if (!decoded.points?.length) {
        records.push({ file: name, error: decoded.positionNote || "nokta yok" });
        continue;
      }
      full = analyzePoints(decoded.points);
      control = controlCells(full.grid, 20261113 + records.length);
      segments = segmentOf(decoded.points).map((segment) => {
        const run = analyzePoints(segment.points);
        return { index: segment.index, run };
      });
      records.push({ file: name, points: decoded.points.length, full, segments, control });
    } catch (error) {
      records.push({ file: name, error: error?.message || String(error) });
      continue;
    }

    for (const row of variantRows) {
      const detail = runVariant(row.variant, full, true);
      const fullProposals = detail.proposals;
      for (const entry of detail.diagnostics || []) {
        const key = entry.reason || "—";
        row.reasons.set(key, (row.reasons.get(key) || 0) + 1);
        if (entry.hullCorners === 5 && Number.isFinite(entry.hullLoss)) row.hullLosses.push(entry.hullLoss);
      }
      const controlProposals = runVariant(
        row.variant,
        { grid: { ...full.grid, cells: control }, detections: full.detections },
      ).proposals;
      row.proposals += fullProposals.length;
      if (fullProposals.length) row.recordsWithProposals.push(name);
      row.controlProposals += controlProposals.length;
      if (controlProposals.length) row.controlRecords += 1;
      for (const proposal of fullProposals) {
        row.widths.push(Number(proposal.widthM));
        row.lengths.push(Number(proposal.lengthM));
        row.areas.push(Number(proposal.widthM) * Number(proposal.lengthM));
      }
      for (const proposal of controlProposals) row.controlWidths.push(Number(proposal.widthM));

      const perSegment = [];
      for (const segment of segments) {
        const proposals = runVariant(row.variant, segment.run).proposals;
        perSegment.push({ index: segment.index, proposals, stepM: stepMOf(segment.run) });
        row.segmentRecords += 1;
        row.segmentObservations += proposals.length;
        if (proposals.length) row.segmentRecordsWithProposals.add(name);
        for (const proposal of proposals) {
          row.segmentWidths.push(Number(proposal.widthM));
          row.segmentLengths.push(Number(proposal.lengthM));
          row.segmentAreas.push(Number(proposal.widthM) * Number(proposal.lengthM));
        }
      }
      for (let i = 1; i < perSegment.length; i += 1) {
        const previous = perSegment[i - 1];
        const current = perSegment[i];
        if (!previous.proposals.length && !current.proposals.length) continue;
        row.adjacentPairs += 1;
        for (const proposal of current.proposals) {
          if (previous.proposals.some((old) => matchProposal(old, proposal, current.stepM))) {
            row.repeated += 1;
          }
        }
      }
      // Otomatik kapı: dilimleri ardışık analiz gibi besle; ilk görülen
      // öneri gizlenir, yalnız aynı geometri bir sonraki dilimde tekrar ederse
      // gösterilir. Kapı kayıt başına sıfırdan kurulur.
      const gate = createBuildUpStabilityGate();
      for (const entry of perSegment) {
        const gated = gate.update(entry.proposals, { stepM: entry.stepM });
        row.gateVisible += gated.visible.length;
        row.gateFiltered += entry.proposals.length - gated.visible.length;
        if (gated.visible.length) row.gateRecords.add(name);
      }
    }
  }

  const measured = records.filter((record) => !record.error);
  lines.push("## Varyant özeti");
  lines.push("");
  lines.push("| varyant | tam öneri | tam kayıt | tam boyut (m) | tam alan (m²) | segment öneri | segment kararlı | segment süzülen | segment kayıt | segment boyut (m) | ardışık tekrar | kontrol önerisi | kontrol kaydı | kapı nedenleri (ilk 2) |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const row of variantRows) {
    const width = median(row.widths);
    const length = median(row.lengths);
    const segmentWidth = median(row.segmentWidths);
    const segmentLength = median(row.segmentLengths);
    const repeatRate = row.segmentObservations > 0
      ? `${row.repeated} / ${row.segmentObservations}`
      : "0 / 0";
    const topReasons = [...row.reasons.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([reason, count]) => `${count}× ${reason}`)
      .join(" · ") || "—";
    lines.push(`| ${row.variant.id} | ${row.proposals} | ${row.recordsWithProposals.length} | ${width === null ? "—" : `${round(width)} × ${round(length)}`} | ${row.areas.length ? round(median(row.areas)) : "—"} | ${row.segmentObservations} | ${row.gateVisible} | ${row.gateFiltered} | ${row.segmentRecordsWithProposals.size} | ${segmentWidth === null ? "—" : `${round(segmentWidth)} × ${round(segmentLength)}`} | ${repeatRate} | ${row.controlProposals} | ${row.controlRecords} | ${topReasons} |`);
  }
  lines.push("");
  lines.push("## Otomatik kararlılık kapısı — ardışık dilimler");
  lines.push("");
  lines.push("Her kayıt için 6 dilim sırayla beslenir; kapı kayıt başına sıfırdan kurulur. `süzülen` ilk görülen veya tekrar etmeyen adaylardır.");
  lines.push("");
  lines.push("| varyant | dilim öneri | kararlı gösterilen | süzülen | geçiş | kararlı kayıt |");
  lines.push("|---|---:|---:|---:|---:|---:|");
  for (const row of variantRows) {
    const pass = row.segmentObservations > 0
      ? `${round((row.gateVisible / row.segmentObservations) * 100)}%`
      : "—";
    lines.push(`| ${row.variant.id} | ${row.segmentObservations} | ${row.gateVisible} | ${row.gateFiltered} | ${pass} | ${row.gateRecords.size} |`);
  }
  lines.push("");
  lines.push("### Tam kayıt kapı nedenleri — tüm dağılım");
  lines.push("");
  lines.push("| varyant | neden dağılımı |");
  lines.push("|---|---|");
  for (const row of variantRows) {
    const reasons = [...row.reasons.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => `${count}× ${reason}`)
      .join(" · ") || "—";
    lines.push(`| ${row.variant.id} | ${reasons} |`);
  }
  lines.push("");
  lines.push("## Tam kayıtta öneri çıkan kayıtlar");
  lines.push("");
  let anyRecords = false;
  for (const row of variantRows) {
    if (!row.recordsWithProposals.length) continue;
    anyRecords = true;
    lines.push(`- **${row.variant.id}**: ${row.recordsWithProposals.join(", ")}`);
  }
  if (!anyRecords) lines.push("- Tam kayıtta hiçbir varyantta öneri çıkmadı; dilim önerileri aşağıdaki özet tabloda ayrı sütundadır.");
  lines.push("");
  lines.push("## Ölçüm sınırları");
  lines.push("");
  lines.push("- Ardışık tekrar, kayıttaki **nokta sırasına** göre 6 dilimdir; gerçek zaman/BLE ritmi değildir.");
  lines.push("- Karıştırılmış kontrol, tespit kutularını korur ve yalnız hücre manyetik değerlerini deterministik karıştırır; bu, önerinin sinyalden mi geometriden mi doğduğunu ayırmak içindir.");
  lines.push("- Öneri sayısı tespit sayısı değildir; bu tablo canlıya hiçbir kural bağlamaz.");
  lines.push("");
  lines.push("## Hüküm");
  lines.push("");
  const baseline = variantRows[0];
  lines.push(`- Ölçülen kayıt: **${measured.length}/${files.length}**`);
  lines.push(`- Mevcut kural: **${baseline.proposals}** öneri · **${baseline.recordsWithProposals.length}** kayıt · kontrol **${baseline.controlProposals}**`);
  const nonZero = variantRows.filter((row) => row.proposals > 0);
  const segmentNonZero = variantRows.filter((row) => row.segmentObservations > 0);
  const repeatTotal = variantRows.reduce((sum, row) => sum + row.repeated, 0);
  const segmentTotal = variantRows.reduce((sum, row) => sum + row.segmentObservations, 0);
  lines.push(`- Tam kayıtta öneri üreten varyant: **${nonZero.length}/${variantRows.length}**`);
  const gateVisibleTotal = variantRows.reduce((sum, row) => sum + row.gateVisible, 0);
  const gateFilteredTotal = variantRows.reduce((sum, row) => sum + row.gateFiltered, 0);
  const gateRecordsTotal = variantRows.reduce((sum, row) => sum + row.gateRecords.size, 0);
  lines.push(`- Yalnız dilimde öneri üreten varyant: **${segmentNonZero.length}/${variantRows.length}** · dilim önerileri: **${segmentTotal}** · komşu tekrar: **${repeatTotal}**`);
  lines.push(`- Kararlılık kapısı (2 ardışık dilim): gösterilen **${gateVisibleTotal}**, süzülen **${gateFilteredTotal}**, kararlı kayıt **${gateRecordsTotal}**`);
  const fiveLosses = [...new Set(variantRows.flatMap((row) => row.hullLosses))].sort((a, b) => a - b);
  if (fiveLosses.length) {
    lines.push(`- 5 köşeli zarfın üçgene indirgeme kaybı: ${fiveLosses.map((loss) => `%${round(loss * 100)}`).join(" · ")}; %20 ve %35 sadeleştirme bu yüzden kabul etmedi.`);
  }
  lines.push("- Bu matris bir ürün kararı değildir; hiçbir gölge varyantı `livePanel`/`liveScene` yoluna bağlanmadı. Kararlılık kapısı ayrı bir üretim kuralıdır ve panelde otomatik çalışır.");

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeSectionsReport({ reportPath: REPORT_PATH, jsonPath: String(REPORT_PATH).replace(/\.md$/, ".json"), lines: lines });
  for (const line of lines) console.log(line);
  return { reportPath: REPORT_PATH, files: files.length, measured: measured.length, variants: variantRows, records };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-insa/golge-matris.md",
];
