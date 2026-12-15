#!/usr/bin/env node
/**
 * metalMergeCalibration.mjs — metal öbeği boşluk eşiğini GERÇEK kayıtlarda
 * donatı ağına göre ölçer.
 *
 * Soru: "1 hücre (0,5 m) metal boşluk eşiği donatı ağına dar mı?" Ölçüm
 * tahminle değil, kayıtların kendi metal tespit kutuları arasındaki ÖLÇÜLEN
 * boşluklarla yapılır. Zincir ÜRETİMİN kendisidir:
 *   kayıt → |B| sinyali → sıra ızgarası → canlı ızgara → `analyzeLiveCells`
 *         → `mergeMetalDetections` (aday eşiklerle)
 *
 * ÖLÇÜLEN:
 *   • hücre adımı (m) ve metal sayısı,
 *   • aynı kutuplu/derinlik uyumlu metal çiftleri arasındaki kutu boşluğu
 *     dağılımı (0 = değiyor),
 *   • aday eşiklerde (0,5 · 1 · 1,5 · 2 · 3 hücre) öbek sayısı, öbeğe giren
 *     tespit ve EN BÜYÜK öbeğin üye sayısı.
 *
 * KALİBRASYON KURALI (tek yerde, `calibrateMetalGap`):
 *   donatı ağı = kayıtta EN BÜYÜK metal öbeği (en geniş adayda). Eşik, bu
 *   öbeğin İÇ boşluklarını kapsayacak kadar geniş, öbek DIŞINDAKİ en yakın
 *   metale atlamayacak kadar dar olmalıdır. Adaylar bu iki sınırın arasından
 *   seçilir; veri izin vermiyorsa eşik DEĞİŞTİRİLMEZ (uydurma yok).
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır):
 *   VOTEX_METAL_MERGE_AUDIT=1 npx vitest run scripts/metalMergeCalibration.test.js
 *   (isteğe bağlı: VOTEX_METAL_MERGE_LIMIT=20 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/metal-birlestirme/esik-olcumu.md · esik-olcumu.json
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
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import {
  METAL_MERGE,
  mergeMetalDetections,
} from "../ui/live/metalInVoid.js";
import { boxGapM, detectionBox } from "../ui/live/structureMerge.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT_DIR = path.join(ROOT, "reports", "metal-birlestirme");

/** Ölçüm duyarlılığı (bina kapısı ölçümüyle aynı). */
export const METAL_MERGE_SENSITIVITY = 50;

/** Aday eşikler (hücre). Hiçbiri "doğru" varsayılmaz. */
export const METAL_MERGE_CANDIDATES = Object.freeze([0.5, 1, 1.5, 2, 3]);
/** Ölçüm ÖNCESİ üretim eşiği (karşılaştırma tabanı). */
export const BASELINE_GAP_CELLS = 1;

/** Donatı ağını tanımlayan en geniş aday (iç boşlukları toplar). */
export const MESH_CANDIDATE_CELLS = 3;
/** Ağ sayılmak için en az üye: iki metal bir ağ değil, komşu çifttir. */
export const MESH_MIN_MEMBERS = 3;

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const round = (value, digits = 2) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

function quantile(sorted, p) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[i];
}

/** Sayı dizisi → dağılım (boş → n:0). */
export function describe(values = []) {
  const list = (Array.isArray(values) ? values : []).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return { n: 0 };
  return {
    n: list.length,
    min: round(list[0]),
    p50: round(quantile(list, 0.5)),
    p75: round(quantile(list, 0.75)),
    p90: round(quantile(list, 0.9)),
    max: round(list[list.length - 1]),
  };
}

/** Aynı kutup + derinlik uyumlu metal çifti mi? (`mergeMetalDetections` kuralı). */
export function pairCompatible(a, b) {
  const sign = (d) => (num(d?.sign) !== null ? Math.sign(Number(d.sign)) || 1 : 1);
  if (sign(a) !== sign(b)) return false;
  if (a?.depthKnown === true && b?.depthKnown === true) {
    const da = num(a.depth);
    const db = num(b.depth);
    if (da !== null && db !== null && Math.abs(da - db) > METAL_MERGE.DEPTH_TOLERANCE_M) return false;
  }
  return true;
}

/** Metal çiftleri arasındaki kutu boşlukları (m) — hücreye bölünmüş sayımla. */
export function metalPairGaps(metals = []) {
  const list = (Array.isArray(metals) ? metals : []).filter(Boolean);
  const gaps = [];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (!pairCompatible(list[i], list[j])) continue;
      const gap = boxGapM(detectionBox(list[i]), detectionBox(list[j]));
      if (gap !== null) gaps.push(gap);
    }
  }
  return gaps;
}

/**
 * Öbeği TEK parça yapan en büyük bağ boşluğu (minimum yayılan ağacın en uzun
 * kenarı). Bitişik olmayan çiftlerin toplam açıklığı eşik değildir; eşik
 * yalnız komşu bağları kapsamak zorundadır.
 */
export function maxSpanningGap(metals = []) {
  const list = (Array.isArray(metals) ? metals : []).filter(Boolean);
  if (list.length < 2) return null;
  const inTree = new Set([0]);
  let longest = 0;
  while (inTree.size < list.length) {
    let best = null;
    let bestGap = Infinity;
    for (const i of inTree) {
      for (let j = 0; j < list.length; j += 1) {
        if (inTree.has(j) || !pairCompatible(list[i], list[j])) continue;
        const gap = boxGapM(detectionBox(list[i]), detectionBox(list[j]));
        if (gap === null) continue;
        if (gap < bestGap) {
          bestGap = gap;
          best = j;
        }
      }
    }
    if (best === null) return null;
    inTree.add(best);
    longest = Math.max(longest, bestGap);
  }
  return longest;
}

/** Boşluk dağılımı: değme, hücre bantları (eşik adaylarıyla aynı sınırlar). */
export function gapBands(gaps = []) {
  const edges = [0, 0.5, 1, 1.5, 2, 3, Infinity];
  const counts = new Array(edges.length - 1).fill(0);
  for (const gap of Array.isArray(gaps) ? gaps : []) {
    if (!Number.isFinite(gap)) continue;
    for (let i = 0; i < counts.length; i += 1) {
      if (gap <= edges[i + 1]) {
        counts[i] += 1;
        break;
      }
    }
  }
  return edges.slice(0, -1).map((from, i) => ({ from, to: edges[i + 1], count: counts[i] }));
}

/** Aday eşik tablosu: öbek sayısı, öbeğe giren tespit, en büyük öbek. */
export function candidateTable(metals = [], { frame = null, gridRes = 0 } = {}) {
  return METAL_MERGE_CANDIDATES.map((cells) => {
    const result = mergeMetalDetections(metals, { frame, gridRes, gapCells: cells });
    const largest = result.bodies.reduce((max, body) => Math.max(max, Number(body.memberCount) || 0), 0);
    return {
      cells,
      gapLimitM: result.gapLimitM,
      bodies: result.bodies.length,
      grouped: result.grouped.size,
      largest,
    };
  });
}

/**
 * Bir kaydı ÜRETİM zincirinden geçir; metal tespitlerini ve ızgarayı döndür.
 * İkinci bir tespit/ölçü kuralı yok (rapor için özet `measureMetalMerge`te).
 */
export function buildMetalRun(file, roles, { sensitivity = METAL_MERGE_SENSITIVITY } = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, sensitivity, error: "alan sütunları çözülemedi" };
  if (!rows.length) return { name, sensitivity, error: "satır yok" };
  const grid = stepGridPoints({
    rows,
    stepIndex: findStepColumn(rows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
  });
  if (!grid.ok) return { name, sensitivity, error: "sıra ızgarası kurulamadı" };
  const window = liveFrameFromBounds(dataPointBounds(grid.points));
  const plan = planLiveGrid({ frame: window.frame, points: grid.points, previous: null });
  const built = buildDataGrid({
    points: grid.points,
    frame: plan?.frame ?? window.frame,
    gridRes: plan?.gridRes ?? 0,
    origin: plan?.origin ?? null,
  });
  const analysis = analyzeLiveCells({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    sensitivity,
    // METAL KAPISI AÇIK: birleşik metal öbekleri ölçülür (ürün varsayılanı).
    mergeClasses: { metal: true },
  });
  const metals = analysis.detections.filter((det) => String(det?.type) === "metal");
  const stepM = built.gridRes > 0 ? (Number(built.frame?.widthM) + Number(built.frame?.lengthM)) / 2 / built.gridRes : null;
  return { name, sensitivity, metals, frame: built.frame, gridRes: built.gridRes, cells: built.cells.length, stepM };
}

/** Bir kaydın metal kutularını ve aday eşik tablosunu ölç (rapor satırı). */
export function measureMetalMerge(file, roles, options = {}) {
  const built = buildMetalRun(file, roles, options);
  return built.error ? built : measureMetalMergeSummary(built);
}

/**
 * Kalibrasyon: donatı ağının iç boşlukları ile ayrı metaller arasındaki sınır.
 *
 * Kural (veriden, uydurma yok):
 *   1. Koşumda en büyük metal öbeği donatı ağıdır (en geniş adayda).
 *   2. Ağın İÇİNDEKİ en büyük boşluk (`maxIntra`) eşiğin alt sınırıdır.
 *   3. Ağ üyesi olmayan en yakın metale boşluk (`minInter`) üst sınırdır.
 *   4. Aday eşik `maxIntra ≤ eşik < minInter` aralığında olmalıdır; aralıkta
 *      aday varsa EN KÜÇÜĞÜ seçilir (gereksiz genişletme yok).
 *   5. Hiçbir koşumda aralık yoksa eşik DEĞİŞMEZ (`chosen: null`).
 */
export function calibrateMetalGap(runs = []) {
  const rows = [];
  for (const run of Array.isArray(runs) ? runs : []) {
    if (!run || run.error || !Array.isArray(run.metals) || run.metals.length < 2) continue;
    const metals = run.metals;
    const widest = mergeMetalDetections(metals, { frame: run.frame, gridRes: run.gridRes, gapCells: MESH_CANDIDATE_CELLS });
    const mesh = widest.bodies.slice().sort((a, b) => b.memberCount - a.memberCount)[0];
    if (!mesh) continue;
    const members = new Set(mesh.members);
    const memberList = [...members].map((i) => metals[i]).filter(Boolean);
    const otherList = metals.filter((_, i) => !members.has(i));
    const maxIntra = maxSpanningGap(memberList);
    // Ağ üyesi OLMAYAN en yakın metal: kutu boşluğu (kutup/derinlik uyumlu).
    let minInter = null;
    for (const member of memberList) {
      for (const other of otherList) {
        if (!pairCompatible(member, other)) continue;
        const gap = boxGapM(detectionBox(member), detectionBox(other));
        if (gap === null) continue;
        if (minInter === null || gap < minInter) minInter = gap;
      }
    }
    const chosen = METAL_MERGE_CANDIDATES.find((cells) => {
      const limit = cells * (Number(run.stepM) || 0);
      return maxIntra !== null && minInter !== null && maxIntra <= limit + 1e-9 && limit < minInter;
    });
    if (process.env.VOTEX_METAL_MERGE_DEBUG === "1") {
      console.log({ name: run.name, stepM: run.stepM, meshMembers: mesh.memberCount, maxIntra, minInter, chosen });
    }
    rows.push({
      name: run.name,
      metals: run.metals.length,
      stepM: round(run.stepM, 3),
      meshMembers: mesh.memberCount,
      maxIntra: round(maxIntra),
      minInter: round(minInter),
      chosen: chosen ?? null,
    });
  }
  // OY: yalnız GERÇEK ağ koşumları (≥3 üye) ve iki sınır da ölçülmüşse.
  // İki metallik komşu çift ağ değildir; eşiği genişletmeye oy veremez.
  const bounded = rows.filter((row) => row.maxIntra !== null && row.minInter !== null);
  const meshRows = bounded.filter((row) => Number(row.meshMembers) >= MESH_MIN_MEMBERS);
  const votes = meshRows.filter((row) => Number.isFinite(row.chosen)).map((row) => row.chosen);
  const chosen = votes.length
    ? votes.slice().sort((a, b) => a - b)[Math.floor((votes.length - 1) / 2)]
    : null;
  const chosenM = chosen !== null
    ? round(chosen * (describe(bounded.map((row) => row.stepM)).p50 ?? 0), 3)
    : null;
  return {
    runs: rows.length,
    bounded: bounded.length,
    meshBounded: meshRows.length,
    noInter: rows.filter((row) => row.minInter === null).length,
    votes,
    chosen,
    chosenM,
    rows,
  };
}

/** Kayıt seçimi (en yeni → eski, dolu dosyalar). */
export function pickRecordings({ dir = null, limit = 12 } = {}) {
  const root = path.resolve(dir ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  if (!fs.existsSync(root)) return { root, files: [] };
  const files = fs.readdirSync(root)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => path.join(root, name))
    .filter((file) => {
      try { return fs.statSync(file).size > 0; } catch { return false; }
    })
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, Math.max(1, Number(limit) || 12));
  return { root, files };
}

/** Rapor metni — sayılar yalnız yukarıdaki ölçümlerden gelir. */
export function metalMergeReport({ picked = {}, runs = [], calibration = null } = {}) {
  const cal = calibration || { rows: [], chosen: null, bounded: 0, noInter: 0 };
  const ok = (runs || []).filter((row) => !row.error);
  const detail = ok.filter((row) => Number(row.metals) >= 2);
  const totalMetals = ok.reduce((sum, row) => sum + (Number(row.metals) || 0), 0);
  const meshRuns = cal.rows.filter((row) => Number(row.meshMembers) >= 3).length;
  const current = METAL_MERGE.GAP_CELLS;
  const lines = [
    "# Metal birleştirme — boşluk eşiği ölçümü (gerçek kayıtlar)",
    "",
    `Koşum: ${new Date().toISOString()} · klasör: \`${picked.root ?? "—"}\``,
    `Kayıt: ${ok.length} · metal tespiti: ${totalMetals} · en az iki metal: ${detail.length} · duyarlılık %${METAL_MERGE_SENSITIVITY}`,
    "",
    "## Yöntem",
    "",
    "- Zincir üretimin kendisidir: kayıt → |B| → sıra ızgarası → canlı ızgara → `analyzeLiveCells` → `mergeMetalDetections`.",
    "- Donatı ağı = kayıttaki EN BÜYÜK metal öbeği (3 hücre adayında).",
    "- Eşik alt sınırı: ağı tek parça yapan en büyük bağ boşluğu (`maxIntra`).",
    "- Eşik üst sınırı: ağ dışındaki en yakın metale boşluk (`minInter`).",
    "- Aday (0,5 · 1 · 1,5 · 2 · 3 hücre) bu aralıkta olmalı; aralıktaki EN KÜÇÜK aday seçilir.",
    "- Aralık ölçülemeyen koşum oy vermez; hiçbir koşum vermezse eşik DEĞİŞMEZ.",
    "",
    "## Eşik adayları",
    "",
    "| Kayıt | Metal | Adım m | Boşluk p50 | 0,5 h: öbek/giren/en büyük | 1 h | 1,5 h | 2 h | 3 h |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const row of detail) {
    const cell = (cells) => {
      const cand = (row.candidates || []).find((c) => c.cells === cells);
      return cand ? `${cand.bodies}/${cand.grouped}/${cand.largest}` : "—";
    };
    lines.push(`| ${row.name} | ${row.metals} | ${row.stepM ?? "—"} | ${row.gapStats?.p50 ?? "—"} | ${cell(0.5)} | ${cell(1)} | ${cell(1.5)} | ${cell(2)} | ${cell(3)} |`);
  }
  const totals = METAL_MERGE_CANDIDATES.map((cells) => {
    const rows = detail.map((row) => (row.candidates || []).find((c) => c.cells === cells)).filter(Boolean);
    return {
      cells,
      bodies: rows.reduce((sum, c) => sum + c.bodies, 0),
      grouped: rows.reduce((sum, c) => sum + c.grouped, 0),
      largest: rows.reduce((max, c) => Math.max(max, c.largest), 0),
    };
  });
  lines.push("", "## Aday toplamları (en az iki metalli koşumlar)", "");
  lines.push("| Eşik | Öbek | Öbeğe giren metal | En büyük öbek |");
  lines.push("| --- | --- | --- | --- |");
  for (const row of totals) {
    lines.push(`| ${row.cells} hücre | ${row.bodies} | ${row.grouped} | ${row.largest} |`);
  }
  lines.push(
    "",
    "## Donatı ağı sınırı",
    "",
    "| Kayıt | Ağ üyesi | maxIntra (m) | minInter (m) | Seçilen (hücre) |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const row of cal.rows) {
    lines.push(`| ${row.name} | ${row.meshMembers} | ${row.maxIntra ?? "—"} | ${row.minInter ?? "—"} | ${row.chosen ?? "—"} |`);
  }
  lines.push("");
  if (cal.chosen !== null) {
    lines.push(
      `**Karar: eşik ${cal.chosen} hücre (≈ ${cal.chosenM ?? "—"} m).** `
      + `Ağ koşumu (≥${MESH_MIN_MEMBERS} üye) ve iki sınırı ölçülen: ${cal.meshBounded ?? 0} · oy: ${cal.votes.join(" · ")} · ağ koşumu: ${meshRuns}`,
    );
    lines.push("");
    lines.push(
      `Önceki üretim eşiği ${BASELINE_GAP_CELLS} hücreydi. Ölçüm ${cal.chosen} hücreyi seçti; üretim eşiği ${current} hücre.`
      + (cal.chosen === current
        ? " Veri, üretimdeki sayıyı doğruladı."
        : ` DİKKAT: üretim (${current}) ile ölçüm (${cal.chosen}) ayrışıyor.`),
    );
  } else {
    lines.push(
      `**Karar: eşik DEĞİŞMEDİ (${current} hücre).** En az iki metal taşıyan kayıt: ${ok.filter((row) => row.metals >= 2).length}`
      + ` · sınırı ölçülebilen: ${cal.bounded} · ağ dışı metal yok: ${cal.noInter} — veri eşik değişikliğini desteklemiyor.`,
    );
  }
  lines.push(
    "",
    "## Sınırlar",
    "",
    "- Donatı ağı ÖLÇÜLEN metal tespitlerinden tanımlanır; kayıtta bilinen bir donatı ağı etiketi yoktur.",
    "- Hücre adımı kaydın çerçevesinden gelir; kayıtlar arasında değişir (0,9–1,1 m ölçüldü).",
    "- Eşik yalnız komşu metal öbeklerini birleştirir; metal sınıfı/parlaklık hükmü vermez.",
    "",
  );
  return lines.join("\n");
}

/** Koşum + kalibrasyon + rapor. */
export function runMetalMergeAudit({ dir = null, limit = 12 } = {}) {
  const picked = pickRecordings({ dir, limit });
  const roles = savedRoles();
  const built = picked.files.map((file) => buildMetalRun(file, roles));
  const runs = built.map((run) => (run.error
    ? run
    : measureMetalMergeSummary(run)));
  // Kalibrasyon aynı üretim nesnelerini okur (yeniden tespit YOK).
  const calibration = calibrateMetalGap(built);
  return { picked, runs, calibration };
}

/** Raporu yaz (md + json). */
export function writeMetalMergeReport(result, { dir = OUT_DIR } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const mdPath = path.join(dir, "esik-olcumu.md");
  const jsonPath = path.join(dir, "esik-olcumu.json");
  // Ölçüm alanları bölüm JSON'una yazılır; ham JSON üzerine yazım KALDIRILDI
  // (bölüm yapısını siliyordu — ölçüldü 2026-12-13).
  writeSectionsReport({
    reportPath: mdPath,
    jsonPath: String(mdPath).replace(/\.md$/, ".json"),
    measurement: {
      generatedAt: new Date().toISOString(),
      root: result.picked?.root ?? null,
      sensitivity: METAL_MERGE_SENSITIVITY,
      currentCells: METAL_MERGE.GAP_CELLS,
      calibration: result.calibration,
      runs: result.runs,
    },
    lines: String(metalMergeReport(result)).split("\n"),
  });
  return { mdPath, jsonPath };
}

/** `buildMetalRun` çıktısını rapor satırına çevir (tespit listesi taşınmaz). */
function measureMetalMergeSummary(built) {
  const gaps = metalPairGaps(built.metals);
  return {
    name: built.name,
    sensitivity: built.sensitivity,
    metals: built.metals.length,
    cells: built.cells,
    gridRes: built.gridRes,
    stepM: round(built.stepM, 3),
    gapLimitM: round(METAL_MERGE.GAP_CELLS * (built.stepM ?? 0), 3),
    pairGaps: gaps.map((gap) => round(gap, 3)),
    gapStats: describe(gaps),
    bands: gapBands(gaps),
    candidates: candidateTable(built.metals, { frame: built.frame, gridRes: built.gridRes }),
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/birlesik-bosluk/esik-olcumu.md",
  "reports/metal-birlestirme/esik-olcumu.md",
];
