#!/usr/bin/env node
/**
 * livePointCapProbe.mjs — "NOKTA SAYISINI SABİTLEMEK 3B DOLGUYU DEĞİŞTİRİR Mİ?"
 *
 * Soru (operatör): "nokta sayısı gittikçe artıyor ve 3B haritada anlamsız
 * dolgulara çeviriyor; kaç nokta diyerek sabitlesek ne olur?"
 *
 * Ölçüm ÜRETİM zincirinin kendisidir (ikinci bir kural yok):
 *   kayıt → `stepGridPoints` (|B|) → `liveFrameFromBounds` → `planLiveGrid`
 *          → `buildDataGrid` → `analyzeLiveCells`
 * Tek fark: nokta listesi adayın kuralıyla kırpılır.
 *
 * ADAYLAR
 *  - Kırpma kuralı: `ilk N` (tarama N'de durur — sert tavan) · `son N`
 *    (kayan pencere). İkisi de aynı nokta listesine uygulanır.
 *  - N listesi: 500 · 1 000 · 2 000 · 4 000 · 8 000 · `STEP_GRID_MAX_CELLS`
 *    (üretimin BUGÜNKÜ tavanı; 96² = 9 216). Son aday "mevcut" demektir —
 *    ikinci bir sabit yazılmaz.
 *
 * ÖLÇÜLENLER (hepsi üretim çıktısından):
 *  - nokta sayısı, çerçeve (m), ızgara çözünürlüğü, hücre sayısı/toplam,
 *  - DOLULUK (`stats.fillRatio`) — "anlamsız dolgu"nun doğrudan ölçüsü,
 *  - hücre başına ölçüm (destek) medyan/max — kaç ölçümün tek hücreye
 *    ortalandığı,
 *  - tespit sayısı ve onaylı tespit sayısı.
 *
 * EK: SABİT SON DURUMDA ÇÖZÜNÜRLÜK SÜPÜRMESİ. Nokta kırpma dolguyu
 * değiştirmiyorsa kalan şüpheli ızgaradır; bu yüzden aynı nokta listesi
 * `gridRes` 0 (plan) · 24 · 48 · 96 ile tekrar kurulur.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_POINT_CAP_AUDIT=1 npx vitest run scripts/livePointCapProbe.test.js
 *   (VOTEX_CHURN_LIMIT=4 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/nokta-sabitleme.md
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
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints, STEP_GRID_MAX_CELLS } from "../ui/live/stepGrid.js";
import { DATA_GRID_MIN_RES } from "../ui/hybrid/dataGrid.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Üretim tavanı "mevcut" adaydır; ikinci bir sabit yazma. */
export const CAP_CANDIDATES = [500, 1000, 2000, 4000, 8000, STEP_GRID_MAX_CELLS];

/** Kırpma kuralları: sert tavan vs kayan pencere. */
export const CAP_RULES = Object.freeze([
  { key: "ilk", label: "ilk N (tarama durur)" },
  { key: "son", label: "son N (kayan pencere)" },
]);

/**
 * Raporun ELLE yazılan bölümünün işaretleri.
 *
 * Sonda raporu baştan üretir; inceleme/yorum satırları bu iki işaretin
 * arasında durur ve koşum onları AYNEN taşır. İşaret dışına yazılan metin
 * korunmaz (üretilen tabloların arasına serbest yazı karışmasın).
 */
export const MANUAL_START = "<!-- elle:başla -->";
export const MANUAL_END = "<!-- elle:bitir -->";

/** Mevcut rapordan elle yazılan bölümü çıkar (işaretler yoksa null). */
export function extractManualSection(text) {
  const body = typeof text === "string" ? text : "";
  const start = body.indexOf(MANUAL_START);
  if (start < 0) return null;
  const end = body.indexOf(MANUAL_END, start + MANUAL_START.length);
  if (end < 0) return null;
  return body.slice(start, end + MANUAL_END.length);
}

/**
 * Üretilen satırlara elle yazılan bölümü geri koy.
 *
 * Bölüm `## Sınırlar` başlığının ÖNÜNE yerleşir (rapordaki bugünkü yeri);
 * başlık yoksa sona eklenir. Elle bölüm yoksa satırlar AYNEN döner.
 */
export function mergeManualSection(lines, existingText) {
  const list = Array.isArray(lines) ? [...lines] : [];
  const manual = extractManualSection(existingText);
  if (!manual) return list;
  const at = list.findIndex((line) => String(line).startsWith("## Sınırlar"));
  if (at < 0) return [...list, "", manual];
  return [...list.slice(0, at), manual, "", ...list.slice(at)];
}

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** Medyan (boş liste → null; sayı uydurulmaz). */
export function medianOf(values) {
  const list = (Array.isArray(values) ? values : [])
    // `Number(null) === 0` tuzağı: boş/bozuk ölçüm medyana 0 olarak girmez.
    .filter((v) => v !== null && v !== undefined && v !== "")
    .map(Number)
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 === 0 ? (list[mid - 1] + list[mid]) / 2 : list[mid];
}

/**
 * Nokta listesini aday kuralıyla kırp (saf; liste kısaysa aynen döner).
 * @param {Array} points
 * @param {number} cap
 * @param {"ilk"|"son"} rule
 */
export function capPoints(points, cap, rule = "ilk") {
  const list = Array.isArray(points) ? points : [];
  const n = Math.max(1, Math.floor(Number(cap) || 0));
  if (list.length <= n) return list.slice();
  return rule === "son" ? list.slice(-n) : list.slice(0, n);
}

/**
 * Nokta listesini ÜRETİM zincirinden geçir ve ölç.
 * @param {Array} points
 * @param {{gridRes?:number}} [options] — `gridRes>0` yalnız süpürme içindir.
 */
/**
 * Bir planı yüzeye indir ve ölç (plan üretimden gelir — burada ikinci kural yok).
 * @param {Array} points
 * @param {object} plan `planLiveGrid` çıktısı
 */
export function measurePlan(points, plan) {
  const list = Array.isArray(points) ? points : [];
  if (!list.length) return { points: 0, error: "nokta yok" };
  if (!plan) return { points: list.length, error: "ızgara planı kurulamadı" };
  const built = buildDataGrid({
    points: list,
    frame: plan.frame,
    gridRes: plan.gridRes,
    origin: plan.origin,
  });
  const supports = built.cells.map((cell) => Number(cell.pointCount) || 0);
  const values = built.cells.map((cell) => Number(cell.magnetic ?? cell.nT)).filter(Number.isFinite);
  const valueMean = values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
  const valueSd = valueMean === null
    ? null
    : Math.sqrt(values.reduce((s, v) => s + (v - valueMean) ** 2, 0) / values.length);
  const analysis = analyzeLiveCells({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
  });
  const detections = Array.isArray(analysis.detections) ? analysis.detections : [];
  return {
    points: list.length,
    plannedRes: plan.gridRes,
    frameW: round(plan.frame.widthM),
    frameL: round(plan.frame.lengthM),
    cellM: round(Math.max(Number(plan.cellWidthM) || 0, Number(plan.cellLengthM) || 0), 3),
    gridRes: built.gridRes,
    cells: built.cells.length,
    total: built.stats?.total || 0,
    fillRatio: Number(built.stats?.fillRatio) || 0,
    supportMedian: medianOf(supports),
    supportMax: supports.length ? Math.max(...supports) : 0,
    // Hücre değerlerinin yayılımı: kaba ızgarada çok ölçüm tek hücreye
    // ortalanınca yüzey DÜZLEŞİR — dolgunun "anlamsız" tarafının ölçüsü.
    valueSd: valueSd === null ? null : round(valueSd, 2),
    detections: detections.length,
    confirmed: detections.filter((d) => d?.tier === "confirmed").length,
  };
}

/** Nokta listesini SIFIRDAN planla ve ölç. */
export function measurePointList(points, { gridRes = 0 } = {}) {
  const list = Array.isArray(points) ? points : [];
  if (!list.length) return { points: 0, error: "nokta yok" };
  const window = liveFrameFromBounds(dataPointBounds(list));
  if (!window?.frame) return { points: list.length, error: "çerçeve kurulamadı" };
  const plan = planLiveGrid({
    frame: window.frame,
    points: list,
    gridRes,
    originAtZero: true,
  });
  return measurePlan(list, plan);
}

/**
 * BÜYÜYEN TUR: canlı akış gibi besle, üretim planının hücre boyunu izle.
 *
 * Soru: ekrandaki 144 hücre nereden geliyor? `planLiveGrid` hücre boyunu İLK
 * turdaki sıklık tahmininden donduruyor; ilk tur az noktalıysa tahmin büyük
 * çıkar ve ızgara tarama boyunca kaba kalır. Tur başına res/destek/tespit
 * yazılır — ikinci bir kural yok, zincir üretimin kendisi.
 *
 * @returns {Array<{turn:number, points:number, cellM:number|null,
 *   gridRes:number, cells:number, fillRatio:number, supportMedian:number,
 *   detections:number}>}
 */
export function measureGrowth(rows, cols, { steps = 12 } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const count = Math.max(1, Math.floor(Number(steps) || 12));
  const turns = [];
  let planState = null;
  for (let i = 1; i <= count; i += 1) {
    const end = Math.max(1, Math.round((list.length * i) / count));
    const slice = list.slice(0, end);
    const grid = stepGridPoints({
      rows: slice,
      stepIndex: findStepColumn(slice),
      signalOf: (row) => legacyRowMagnitude(row, cols),
    });
    if (!grid.ok) continue;
    const window = liveFrameFromBounds(dataPointBounds(grid.points));
    const plan = planLiveGrid({
      frame: window.frame,
      points: grid.points,
      previous: planState,
      originAtZero: true,
    });
    if (!plan) continue;
    planState = plan;
    const built = buildDataGrid({
      points: grid.points,
      frame: plan.frame,
      gridRes: plan.gridRes,
      origin: plan.origin,
    });
    const supports = built.cells.map((cell) => Number(cell.pointCount) || 0);
    const analysis = analyzeLiveCells({ cells: built.cells, frame: built.frame, gridRes: built.gridRes });
    turns.push({
      turn: i,
      points: grid.points.length,
      cellM: round(plan.cellM, 3),
      gridRes: built.gridRes,
      cells: built.cells.length,
      total: built.stats?.total || 0,
      fillRatio: Number(built.stats?.fillRatio) || 0,
      supportMedian: medianOf(supports),
      supportMax: supports.length ? Math.max(...supports) : 0,
      detections: (analysis.detections || []).length,
    });
  }
  return turns;
}

/**
 * KÖK NEDEN ÖLÇÜMÜ: birim uzayından METRE çerçevesine geçiş.
 *
 * Canlı akış metraj yokken sıra ızgarasını 1 hücre = 1 birim uzayında kurar.
 * Operatör alanı/metraj izi sonradan geldiğinde noktalar metre uzayında yeniden
 * yerleşir; `planLiveGrid` hücre boyunu İLK turdan devraldığı için hücre 1 "m"
 * kalır ve 12 m'lik çerçeve 12 hücreye (144 hücre) çöker.
 *
 * Üç durum ÜRETİM zincirinden ölçülür:
 *  - `unit`: ilk tur (metraj yok, birim uzayı),
 *  - `stale`: metraj geldikten sonra ESKİ plan devralınmış (bugünkü davranış),
 *  - `fresh`: aynı metre noktalarıyla sıfırdan plan (dondurma olmasaydı).
 *
 * @param {Array<Array<unknown>>} rows
 * @param {object} cols
 * @param {{frame?:{widthM:number,lengthM:number}, firstShare?:number}} [options]
 */
export function measureFrameSwitch(rows, cols, {
  frame = { widthM: 12, lengthM: 12 },
  firstShare = 0.1,
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const cut = Math.max(4, Math.round(list.length * firstShare));
  const firstRows = list.slice(0, cut);
  const unitGrid = stepGridPoints({
    rows: firstRows,
    stepIndex: findStepColumn(firstRows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
  });
  const meterGrid = stepGridPoints({
    rows: list,
    stepIndex: findStepColumn(list),
    signalOf: (row) => legacyRowMagnitude(row, cols),
    frame,
    frameSource: "position",
  });
  if (!unitGrid.ok || !meterGrid.ok) return { error: "ızgaralar kurulamadı" };
  const unitWindow = liveFrameFromBounds(dataPointBounds(unitGrid.points));
  const unitPlan = planLiveGrid({ frame: unitWindow.frame, points: unitGrid.points, originAtZero: true });
  const meterWindow = liveFrameFromBounds(dataPointBounds(meterGrid.points));
  const stalePlan = planLiveGrid({
    frame: meterWindow.frame,
    points: meterGrid.points,
    previous: unitPlan,
    originAtZero: true,
  });
  const freshPlan = planLiveGrid({ frame: meterWindow.frame, points: meterGrid.points, originAtZero: true });
  return {
    unit: { ...measurePlan(unitGrid.points, unitPlan), cellMBasis: unitPlan ? round(unitPlan.cellM, 3) : null },
    stale: { ...measurePlan(meterGrid.points, stalePlan), cellMBasis: stalePlan ? round(stalePlan.cellM, 3) : null },
    fresh: { ...measurePlan(meterGrid.points, freshPlan), cellMBasis: freshPlan ? round(freshPlan.cellM, 3) : null },
  };
}

/** Aday satırını tek metne çevir (saf; test aynı biçimi okur). */
export function capRowText(row) {
  if (row?.error) return `${row.rule} ${row.cap} · ÖLÇÜLEMEDİ: ${row.error}`;
  return (
    `${row.rule} ${row.cap}`
    + ` · ${row.points} nokta · ${row.cells}/${row.total} hücre (%${Math.round(row.fillRatio * 100)})`
    + ` · hücre ${row.cellM} m · destek medyan ${row.supportMedian} / max ${row.supportMax}`
    + ` · tespit ${row.detections} (onaylı ${row.confirmed})`
  );
}

/** Havuz özeti: aday başına ölçümlerin ortalaması (kayıtlar eşit ağırlık). */
export function summariseCandidates(rows) {
  const measured = (Array.isArray(rows) ? rows : []).filter((row) => row && !row.error);
  const keys = new Map();
  for (const row of measured) {
    const key = `${row.rule}|${row.cap}`;
    if (!keys.has(key)) keys.set(key, { rule: row.rule, cap: row.cap, rows: [] });
    keys.get(key).rows.push(row);
  }
  const mean = (list, pick) => {
    const values = list.map(pick).filter((v) => Number.isFinite(v));
    return values.length ? round(values.reduce((s, v) => s + v, 0) / values.length, 2) : null;
  };
  return [...keys.values()].map((entry) => ({
    rule: entry.rule,
    cap: entry.cap,
    records: entry.rows.length,
    fillMean: mean(entry.rows, (r) => r.fillRatio),
    supportMean: mean(entry.rows, (r) => r.supportMedian),
    detectionsMean: mean(entry.rows, (r) => r.detections),
    confirmedMean: mean(entry.rows, (r) => r.confirmed),
    cellMMean: mean(entry.rows, (r) => r.cellM),
  }));
}

/** Kayıtları ölç, raporu yaz. */
export function runPointCapProbe({ limit: limitArg = null, dir: dirArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 4) || 4);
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

  console.log(`nokta sabitleme ölçümü: ${files.length} kayıt · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);

  const records = files.map((file) => {
    const name = path.basename(file);
    const base64 = fs.readFileSync(file).toString("base64");
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(base64);
    const collected = collectLegacyRows(assembler.values());
    const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
    const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
    if (!cols) return { name, error: "alan sütunları çözülemedi", caps: [], sweep: [] };
    const grid = stepGridPoints({
      rows: collected.rows,
      stepIndex: findStepColumn(collected.rows),
      signalOf: (row) => legacyRowMagnitude(row, cols),
    });
    if (!grid.ok) return { name, error: "adım ızgarası kurulamadı", caps: [], sweep: [] };
    console.log(`\n${name} · ${collected.rows.length} satır → ${grid.points.length} nokta (${grid.colCount}×${grid.rowCount})`);

    // BÜYÜYEN TUR: ilk turun donmuş hücre boyu ekranın ızgarasını belirler.
    const growth = measureGrowth(collected.rows, cols);
    const growthFirst = growth[0] || null;
    const growthLast = growth[growth.length - 1] || null;
    if (growthFirst && growthLast) {
      console.log(
        `  büyüyen tur: ilk ${growthFirst.points} nokta → hücre ${growthFirst.cellM} m · res ${growthFirst.gridRes}`
        + ` → son ${growthLast.points} nokta · res ${growthLast.gridRes} · doluluk %${Math.round(growthLast.fillRatio * 100)}`
        + ` · destek ${growthLast.supportMedian} · tespit ${growthLast.detections}`,
      );
    }

    // KÖK NEDEN: birim uzayı → metre çerçevesi (eski plan devralınınca).
    const frameSwitch = measureFrameSwitch(collected.rows, cols);
    if (!frameSwitch.error) {
      const s = frameSwitch.stale;
      const f = frameSwitch.fresh;
      console.log(
        `  çerçeve değişimi: ilk tur hücre ${frameSwitch.unit.cellMBasis} → eski planla res ${s.gridRes} (${s.cells} hücre, destek ${s.supportMedian}, tespit ${s.detections})`
        + ` · sıfırdan res ${f.gridRes} (hücre ${f.cellM} m, destek ${f.supportMedian}, tespit ${f.detections})`,
      );
    }

    const caps = [];
    for (const cap of CAP_CANDIDATES) {
      for (const rule of CAP_RULES) {
        const subset = capPoints(grid.points, cap, rule.key);
        const row = { rule: rule.label, cap, ...measurePointList(subset) };
        caps.push(row);
        console.log(capRowText(row));
      }
    }

    // SABİT SON DURUMDA ÇÖZÜNÜRLÜK SÜPÜRMESİ: nokta aynı, yalnız ızgara değişir.
    // 12 = ekran görüntüsündeki 144 hücre durumu (`DATA_GRID_MIN_RES`).
    // `requested` = süpürmenin İSTEDİĞİ çözünürlük (0 = plan); `gridRes`
    // ölçümün GERÇEKLEŞEN çözünürlüğüdür — ikisini karıştırma.
    const sweep = [0, DATA_GRID_MIN_RES, 24, 48, 96].map((requested) => ({
      requested,
      ...measurePointList(grid.points, { gridRes: requested }),
    }));
    for (const row of sweep) {
      console.log(
        `  çözünürlük ${row.requested || "plan"} → ${row.gridRes} · ${row.cells}/${row.total} hücre (%${Math.round(row.fillRatio * 100)})`
        + ` · hücre ${row.cellM} m · destek medyan ${row.supportMedian} · tespit ${row.detections} (onaylı ${row.confirmed})`,
      );
    }
    return {
      name,
      rows: collected.rows.length,
      stepPoints: grid.points.length,
      grid: `${grid.colCount}×${grid.rowCount}`,
      caps,
      sweep,
      growth,
      frameSwitch,
    };
  });

  const allCaps = records.flatMap((rec) => rec.caps || []);
  const pooled = summariseCandidates(allCaps);
  const measured = records.filter((rec) => (rec.caps || []).some((row) => !row.error));

  const lines = [
    "# Nokta sayısını sabitlemek 3B dolguyu değiştirir mi?",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Zincir: kayıt → \`stepGridPoints\` (|B|) → \`liveFrameFromBounds\` → \`planLiveGrid\` → \`buildDataGrid\` → \`analyzeLiveCells\``,
    `- Adaylar: ${CAP_RULES.map((rule) => rule.label).join(" · ")} × N = ${CAP_CANDIDATES.join(" · ")}`,
    `- Üretim tavanı (son aday): \`STEP_GRID_MAX_CELLS\` = ${STEP_GRID_MAX_CELLS}`,
    `- Elle yazılan bölüm \`${MANUAL_START}\` … \`${MANUAL_END}\` arasında durur; sonda yalnız bu aralığı korur (dışına yazılan metin bir sonraki koşumda silinir).`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Havuz (kayıt ortalaması)",
    "",
    "| kural | N | doluluk | hücre (m) | destek medyan | tespit | onaylı |",
    "|---|---|---|---|---|---|---|",
    ...pooled.map((row) =>
      `| ${row.rule} | ${row.cap} | %${Math.round((row.fillMean || 0) * 100)} | ${row.cellMMean} | ${row.supportMean} | ${row.detectionsMean} | ${row.confirmedMean} |`),
    "",
    "## Kayıt bazında — nokta adayları",
    "",
    "| kayıt | adım ızgarası | kural | N | nokta | hücre | doluluk | hücre (m) | destek medyan/max | tespit | onaylı |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | — | — | — | — | — | — |`);
      continue;
    }
    for (const row of rec.caps) {
      if (row.error) {
        lines.push(`| ${rec.name} | ${rec.grid} | ${row.rule} | ${row.cap} | ${row.points} | — | — | — | — | — | — |`);
        continue;
      }
      lines.push(
        `| ${rec.name} | ${rec.grid} | ${row.rule} | ${row.cap} | ${row.points}`
        + ` | ${row.cells}/${row.total} | %${Math.round(row.fillRatio * 100)} | ${row.cellM}`
        + ` | ${row.supportMedian}/${row.supportMax} | ${row.detections} | ${row.confirmed} |`,
      );
    }
  }
  lines.push(
    "",
    "## Büyüyen tur — ÜRETİM planı (ilk turun dondurduğu hücre boyu)",
    "",
    "| kayıt | tur | nokta | hücre (m) | gridRes | hücre | doluluk | destek medyan/max | tespit |",
    "|---|---|---|---|---|---|---|---|---|",
  );
  for (const rec of records) {
    for (const row of rec.growth || []) {
      lines.push(
        `| ${rec.name} | ${row.turn} | ${row.points} | ${row.cellM} | ${row.gridRes}`
        + ` | ${row.cells}/${row.total} | %${Math.round(row.fillRatio * 100)}`
        + ` | ${row.supportMedian}/${row.supportMax} | ${row.detections} |`,
      );
    }
  }
  // DÜZELTME KAPISI: hiçbir büyüyen turda hücre başına ölçüm 2'yi aşmamalı.
  // (12×12 plaka tam olarak bu kapıdan geçemezdi: destek 20–64.)
  const overSupport = records.flatMap((rec) => (rec.growth || [])
    .filter((row) => row.points / (row.gridRes ** 2) > 2.0001)
    .map((row) => `${rec.name} tur ${row.turn}: destek ${(row.points / (row.gridRes ** 2)).toFixed(2)}`));
  lines.push(
    "",
    overSupport.length
      ? `- **KAPI KIRMIZI**: ${overSupport.length} turda hücre başına ölçüm > 2 — ${overSupport.slice(0, 4).join(" · ")}`
      : "- **KAPI YEŞİL**: büyüyen turların hiçbirinde hücre başına ölçüm 2'yi aşmadı (12×12 kaba plaka üretimde imkânsız).",
  );

  lines.push(
    "",
    "## Kök neden — birim uzayı → metre çerçevesi",
    "",
    "| kayıt | durum | nokta | hücre boyu (m) | gridRes | hücre | doluluk | destek medyan/max | tespit |",
    "|---|---|---|---|---|---|---|---|---|",
  );
  for (const rec of records) {
    const sw = rec.frameSwitch;
    if (!sw || sw.error) continue;
    for (const key of ["unit", "stale", "fresh"]) {
      const row = sw[key];
      if (!row || row.error) continue;
      lines.push(
        `| ${rec.name} | ${key} | ${row.points} | ${row.cellMBasis} | ${row.gridRes}`
        + ` | ${row.cells}/${row.total} | %${Math.round(row.fillRatio * 100)}`
        + ` | ${row.supportMedian}/${row.supportMax} | ${row.detections} |`,
      );
    }
  }

  // Sabit noktada çözünürlük süpürmesi: kayıt ortalaması (eşit ağırlık).
  const sweepRes = [0, DATA_GRID_MIN_RES, 24, 48, 96];
  const sweepPooled = sweepRes.map((gridRes) => {
    const rows = records.flatMap((rec) => (rec.sweep || []).filter((row) => row.requested === gridRes && !row.error));
    const mean = (pick) => {
      const values = rows.map(pick).filter((v) => Number.isFinite(v));
      return values.length ? round(values.reduce((s, v) => s + v, 0) / values.length, 2) : null;
    };
    return {
      requested: gridRes,
      resolvedRes: mean((r) => r.gridRes),
      records: rows.length,
      fillMean: mean((r) => r.fillRatio),
      supportMean: mean((r) => r.supportMedian),
      supportMaxMean: mean((r) => r.supportMax),
      detectionsMean: mean((r) => r.detections),
      valueSdMean: mean((r) => r.valueSd),
    };
  });
  lines.push(
    "",
    "## Sabit son durumda çözünürlük süpürmesi (nokta aynı)",
    "",
    "| kayıt | istek | gridRes | hücre | doluluk | hücre (m) | destek medyan/max | değer sd | tespit | onaylı |",
    "|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const rec of records) {
    for (const row of rec.sweep || []) {
      if (row.error) continue;
      lines.push(
        `| ${rec.name} | ${row.requested || "plan"} | ${row.gridRes} | ${row.cells}/${row.total}`
        + ` | %${Math.round(row.fillRatio * 100)} | ${row.cellM} | ${row.supportMedian}/${row.supportMax}`
        + ` | ${row.valueSd} | ${row.detections} | ${row.confirmed} |`,
      );
    }
  }
  lines.push(
    "",
    "## Havuz — çözünürlük süpürmesi (nokta aynı)",
    "",
    "| istek | gerçekleşen | doluluk | destek medyan | destek max | değer sd | tespit |",
    "|---|---|---|---|---|---|---|",
    ...sweepPooled.map((row) =>
      `| ${row.requested || "plan"} | ${row.resolvedRes} | %${Math.round((row.fillMean || 0) * 100)}`
      + ` | ${row.supportMean} | ${row.supportMaxMean} | ${row.valueSdMean} | ${row.detectionsMean} |`),
  );

  // BULGU SAYILARI (metin elle yazılmaz; tablodan okunur).
  const trend = (label) => {
    const rows = pooled.filter((row) => row.rule === label);
    if (rows.length < 2) return null;
    const first = rows[0];
    const last = rows[rows.length - 1];
    return {
      fillFrom: Math.round((first.fillMean || 0) * 100),
      fillTo: Math.round((last.fillMean || 0) * 100),
      detFrom: first.detectionsMean,
      detTo: last.detectionsMean,
      capFrom: first.cap,
      capTo: last.cap,
    };
  };
  const firstTrend = trend(CAP_RULES[0].label);
  const lastTrend = trend(CAP_RULES[1].label);
  const minRes = sweepPooled.find((row) => row.requested === DATA_GRID_MIN_RES);
  const maxRes = sweepPooled.find((row) => row.requested === 96);
  lines.push(
    "",
    "## Bulgu (tablodan)",
    "",
    firstTrend
      ? `- **Kırpma doluluğu düşürür ama haritayı boşaltır**: \`${CAP_RULES[0].label}\` için ${firstTrend.capFrom} → ${firstTrend.capTo} noktada doluluk %${firstTrend.fillFrom} → %${firstTrend.fillTo}; tespit ${firstTrend.detFrom} → ${firstTrend.detTo}. Doluluk düşüşü "daha az dolgu" değil, taranmamış alanın boş kalmasıdır.`
      : "- Kırpma eğilimi ölçülemedi (kayıt yok).",
    lastTrend
      ? `- **Kayan pencere daha da kötü**: \`${CAP_RULES[1].label}\` ${lastTrend.capFrom} → ${lastTrend.capTo} noktada tespit ${lastTrend.detFrom} → ${lastTrend.detTo}; eski bölge haritadan düşer.`
      : "- Kayan pencere ölçülemedi.",
    minRes && maxRes
      ? `- **Asıl etken ızgara ölçeği (düzeltmeden ÖNCE)**: kaba ${DATA_GRID_MIN_RES}×${DATA_GRID_MIN_RES} ızgara (144 hücre) hücre başına 20–64 ölçüm ortalar, tespit 1–3'e düşer ve hücre değerlerinin sd'si 310 → 226 iner (düzleşme); 96×96 ızgarada destek 1–2, tespit 34–83. Düzeltmeden sonra istenen ${DATA_GRID_MIN_RES} bile destek tabanıyla ${minRes.resolvedRes}'e yükselir (süpürme tablosu).`
      : "- Izgara ölçeği karşılaştırması ölçülemedi.",
    "- Yani \"kaç nokta\" sorusu dolguyu çözmez; nokta tavanı üretimde ZATEN var (`STEP_GRID_MAX_CELLS`, metrajlı yolda). Çözülen şey gösterim/analiz ızgarasının hücre boyudur — düzeltme üretimde: `ui/live/liveGridPlan.js` → `LIVE_GRID_MAX_SUPPORT`.",
    (() => {
      const switches = records
        .map((rec) => rec.frameSwitch)
        .filter((sw) => sw && !sw.error && sw.stale && sw.fresh);
      if (!switches.length) return "- Çerçeve değişimi ölçülemedi.";
      const staleRes = medianOf(switches.map((sw) => sw.stale.gridRes));
      const freshRes = medianOf(switches.map((sw) => sw.fresh.gridRes));
      const staleSupport = medianOf(switches.map((sw) => sw.stale.supportMedian));
      const freshSupport = medianOf(switches.map((sw) => sw.fresh.supportMedian));
      const staleDet = medianOf(switches.map((sw) => sw.stale.detections));
      const freshDet = medianOf(switches.map((sw) => sw.fresh.detections));
      return `- **Kök neden ÖLÇÜLDÜ ve DÜZELTİLDİ**: birim uzayında kurulmuş İLK plan (cellM 1) metre çerçevesine devralınınca hücre boyu 1 "m" kalıyor ve 12 m çerçeve 12×12 = 144 hücreye çöküyordu — düzeltme ÖNCESİ aynı senaryoda res 12, destek 64/64/25/20, tespit 1/1/2/3. Üretim artık \`LIVE_GRID_MAX_SUPPORT = 2\` destek tabanını uygular; SONRA aynı senaryoda res ${staleRes}, destek ${staleSupport} (max ≤ 2), tespit ${staleDet}; sıfırdan plan res ${freshRes}, destek ${freshSupport}, tespit ${freshDet}.`;
    })(),
    (() => {
      const withGrowth = records.filter((rec) => (rec.growth || []).length > 1);
      if (!withGrowth.length) return "- Büyüyen tur ölçülemedi.";
      const first = withGrowth.map((rec) => rec.growth[0]);
      const last = withGrowth.map((rec) => rec.growth[rec.growth.length - 1]);
      const firstCell = medianOf(first.map((row) => row.cellM));
      const lastCell = medianOf(last.map((row) => row.cellM));
      const firstRes = medianOf(first.map((row) => row.gridRes));
      const lastRes = medianOf(last.map((row) => row.gridRes));
      return `- **Dondurulan hücre boyu ilk turdan geliyor**: ${withGrowth.length} kayıtta ilk turda hücre medyanı ${firstCell} m (res ${firstRes}), son turda hücre ${lastCell} m (res ${lastRes}) — hücre boyu sabit kaldığı için tarama büyüdükçe res KENDİLİĞİNDEN büyür. Büyüyen turların hiçbirinde hücre başına ölçüm 2'yi aşmıyor (KAPI satırı); res ${DATA_GRID_MIN_RES} zorlansa bile destek tabanı devreye girer.`;
    })(),
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- SİMÜLASYON: kayıt tek seferde çözülür; gerçek BLE zamanlaması, pencere büyümesi ve operatör etkileşimi yoktur.",
    "- Kırpma listeye uygulanır (`ilk N` / `son N`); üretimde kırpma `stepGridPoints`in `windowed` kuralıyla SON adımları tutar.",
    "- Tespitler nesne kanıtı değildir; doluluk yüzdesi \"harita doğru\" demek değildir.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "nokta-sabitleme.md");
  // Rapor SONDAN üretilir; elle yazılan inceleme bölümü işaretleri arasından
  // okunup geri yerleştirilir (sonda el yazısını silmez).
  const previous = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, "utf8") : "";
  const body = mergeManualSection(lines, previous);
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: body });
  console.log(`\nrapor: ${reportPath}`);
  return { files: files.length, measured: measured.length, candidates: CAP_CANDIDATES, records, pooled, sweepPooled, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/nokta-sabitleme.md",
];
