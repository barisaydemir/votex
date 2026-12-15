#!/usr/bin/env node
/**
 * liveIntegralProbe.mjs — "İNTEGRAL FORMÜLÜ CANLI OBJE TESPİTİNDE İŞE YARAR MI?"
 *
 * Soru (operatör, 2026-12-03): "integral formülü canlı obje tespitinde işimize
 * yarar mı?" Tahminle cevap verilmez: üretim zinciri her turda koşar ve her
 * tespitin ÜSTÜNDE üç ayrı güç/size ölçüsü karşılaştırılır.
 *
 * Ölçülen üçlü (aynı tespit, aynı hücreler):
 *   `tepe`     — en güçlü hücrenin |B|'si (tek hücre — gürültüye açık).
 *   `alan`     — tespitin kapladığı alan (hücre × hücre boyu) — ızgara
 *                çözünürlüğüne bağlı (hücre sayısı çözünürlükle ölçeklenir).
 *   `mutlak`   — İNTEGRAL: Σ|B|·hücre alanı (mT·m²) — ızgaradan bağımsız
 *                olması BEKLENİR; sürekli integralin ızgara toplamı.
 *   `isaretli` — ΣB·hücre alanı (işaretli kütle) — metal (+) / boşluk (−)
 *                ayrımı işaret taşır mı diye ölçülür.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci kural yok):
 *   noktalar (kümülatif) → `liveFrameFromBounds` → `planLiveGrid` (donmuş hücre
 *   boyu) → `buildDataGrid` → `analyzeLiveCells` (+ defter kimliği).
 *
 * Izgara çözünürlüğü turlar arasında değiştiğinde (`resChanged`) hücre sayısı
 * sıçrar; integralin bu sıçramada daha kararlı olup olmadığı ÖLÇÜLÜR. Sayı
 * uydurulmaz: hücre alanı okunamazsa integral `null` kalır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_INTEGRAL_AUDIT=1 npx vitest run scripts/liveIntegralProbe.test.js
 *   (VOTEX_INTEGRAL_LIMIT=3 · VOTEX_INTEGRAL_TURNS=30 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/integral.md · integral.json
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
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { detectionBox } from "../ui/live/structureMerge.js";
import { movementStats } from "./liveAnalysisChurnProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Sabit operatör metrajı (adım ızgarası yolu) — hücre boyu bundan türetilir. */
export const OPERATOR_FRAME = Object.freeze({ widthM: 11, lengthM: 6.3 });

/** Karşılaştırılan ölçüler — TEK liste (rapor/satırlar buradan okur). */
export const INTEGRAL_METRICS = Object.freeze(["mutlak", "isaretli", "alan", "tepe"]);

/** Ölçü → tespit kaydındaki değer (ikinci eşleme yazma). */
export const METRIC_VALUES = Object.freeze({
  mutlak: (m) => m.absMass,
  isaretli: (m) => m.mass,
  alan: (m) => m.area,
  tepe: (m) => m.peak,
});

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/**
 * Hücre alanı (m²) — ızgara istatistiklerinden; okunamazsa `null`.
 *
 * `buildDataGrid` çıktısındaki `stats.cellWidthM` × `cellLengthM` (çizilen
 * ızgaranın GERÇEK hücre boyu). Uydurma yok: biri okunamazsa integral yok.
 *
 * @param {{cellWidthM?:number, cellLengthM?:number}} stats
 * @returns {number|null}
 */
export function cellAreaOf(stats = {}) {
  const w = Number(stats?.cellWidthM);
  const l = Number(stats?.cellLengthM);
  if (!(w > 0) || !(l > 0)) return null;
  return w * l;
}

/**
 * Bir tespitin güç/size ölçüleri (aynı hücre kümesi).
 *
 * @param {{cells?:Array, x?:number, z?:number, widthM?:number, lengthM?:number}} detection
 *   `cells` verilmezse tespit KUTUSU içindeki ızgara hücreleri (`gridCells`) okunur.
 * @param {number|null} cellArea — hücre alanı (m²); yoksa integral `null`.
 * @param {Array|null} [gridCells] — turun tüm hücreleri (`{x,y,magnetic}`).
 * @param {{widthM:number,lengthM:number}|null} [frame] — hücre x/y'si NORMALIZE
 *   (0..1); tespit x/z'si metre ve çerçeve MERKEZLİ (`(cx−0,5)·span`), bu
 *   yüzden hücre önce metreye çevrilir — aksi hâlde kutu boş kalır.
 * @returns {{cells:number, mass:number|null, absMass:number|null,
 *   area:number|null, peak:number}}
 */
export function detectionMass(detection = {}, cellArea = null, gridCells = null, frame = null) {
  const box = detectionBox(detection);
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  let cells = null;
  if (box && Array.isArray(gridCells) && widthM > 0 && lengthM > 0) {
    cells = gridCells.filter((cell) => {
      const x = (Number(cell?.x) - 0.5) * widthM;
      const z = (Number(cell?.y) - 0.5) * lengthM;
      return Number.isFinite(x) && Number.isFinite(z)
        && x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1;
    });
  }
  if (!cells || !cells.length) {
    return {
      cells: 0,
      mass: null,
      absMass: null,
      area: null,
      peak: Number(detection?.magnetic) || 0,
    };
  }
  let mass = 0;
  let absMass = 0;
  let peak = 0;
  for (const cell of cells) {
    const value = Number(cell?.magnetic);
    if (!Number.isFinite(value)) continue;
    mass += value;
    absMass += Math.abs(value);
    if (Math.abs(value) > peak) peak = Math.abs(value);
  }
  const area = cellArea !== null && Number.isFinite(cellArea) ? cellArea * cells.length : null;
  return {
    cells: cells.length,
    mass: area === null ? null : mass * cellArea,
    absMass: area === null ? null : absMass * cellArea,
    area,
    peak,
  };
}

/**
 * Göreli değişim (boyutsuz): |b−a| / ortalama(|a|,|b|) — okunamazsa `null`.
 *
 * @param {number} before
 * @param {number} after
 * @returns {number|null}
 */
export function relativeChange(before, after) {
  // `Number(null) === 0` TUZAĞI: okunamayan değer "0" (değişmedi) diye
  // sayılırsa ölçüm olduğundan iyi görünür. Önce yokluk, sonra sayı.
  if (before === null || before === undefined || before === "") return null;
  if (after === null || after === undefined || after === "") return null;
  const a = Number(before);
  const b = Number(after);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const scale = (Math.abs(a) + Math.abs(b)) / 2;
  if (!(scale > 0)) return 0;
  return Math.abs(b - a) / scale;
}

/**
 * Kümülatif dilim uçları: adım en az 1, son dilim TAM boy.
 * @param {number} total
 * @param {number} requestedTurns
 * @returns {number[]}
 */
export function turnEnds(total, requestedTurns) {
  const size = Math.max(0, Math.floor(Number(total) || 0));
  if (size === 0) return [];
  const want = Math.max(1, Math.floor(Number(requestedTurns) || 1));
  const step = Math.max(1, Math.ceil(size / want));
  const out = [];
  for (let end = step; end < size; end += step) out.push(end);
  out.push(size);
  return out;
}

/**
 * Tur satırlarını ölçü bazında özetle (aynı ölçü, üç küme: tümü / aynı / değişti).
 * @param {Array} rows
 */
export function summarizeRows(rows = []) {
  const pick = (set, metric) =>
    movementStats(set.flatMap((row) => row.changes?.[metric] || []));
  const same = rows.filter((row) => !row.resChanged);
  const changed = rows.filter((row) => row.resChanged);
  const summary = {
    turns: rows.length,
    matched: rows.reduce((sum, row) => sum + (row.matched || 0), 0),
    resChangedTurns: changed.length,
    signFlips: rows.reduce((sum, row) => sum + (row.signFlips || 0), 0),
    signKnown: rows.reduce((sum, row) => sum + (row.signKnown || 0), 0),
    all: {},
    same: {},
    changed: {},
  };
  for (const metric of INTEGRAL_METRICS) {
    summary.all[metric] = pick(rows, metric);
    summary.same[metric] = pick(same, metric);
    summary.changed[metric] = pick(changed, metric);
  }
  return summary;
}

/**
 * Bir kaydı büyüyen canlı akış gibi besleyip integral/alan/tepe kararlılığını ölçer.
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, sensitivity?:number}} [options]
 */
export function measureIntegral(file, roles, { turns = 30, sensitivity = 50 } = {}) {
  const name = path.basename(file);
  let base64;
  try {
    base64 = fs.readFileSync(file).toString("base64");
  } catch {
    return { name, error: "kayıt okunamadı", rows: [] };
  }
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  const all = positional?.points || [];
  // İKİ OKUMA YOLU (üretimdeki iki kaynak): pozisyon noktaları varsa onlar;
  // yoksa 4/3 sütunlu ham satırlardan ÜRETİM adım ızgarası (`stepGridPoints`).
  const source = all.length ? "points" : "step-grid";
  let legacy = null;
  if (source === "step-grid") {
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(base64);
    const collected = collectLegacyRows(assembler.values());
    const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
    const shown = mapped?.ok ? mapped.columns : collected.columns;
    const cols = resolveLegacyFieldColumns(shown);
    if (!cols) return { name, source, error: "alan sütunları çözülemedi", rows: [] };
    legacy = { rows: collected.rows, cols };
  }
  const total = source === "points" ? all.length : legacy.rows.length;
  const sizes = turnEnds(total, turns);
  if (!sizes.length) return { name, source, error: "ölçüm yok", rows: [] };
  const ledger = createDetectionLedger();
  let planState = null;
  let frozenShape = null;
  let previous = new Map();
  const rows = [];
  for (const [index, end] of sizes.entries()) {
    let points;
    let shape = null;
    if (source === "points") {
      points = all.slice(0, end);
    } else {
      const slice = legacy.rows.slice(0, end);
      const grid = stepGridPoints({
        rows: slice,
        stepIndex: findStepColumn(slice),
        signalOf: (row) => legacyRowMagnitude(row, legacy.cols),
        frame: OPERATOR_FRAME,
        frozen: frozenShape,
      });
      if (!grid.ok) {
        rows.push({ turn: index + 1, skipped: grid.note || "ızgara kurulamadı" });
        continue;
      }
      if (!frozenShape) frozenShape = { colCount: grid.colCount, rowCount: grid.rowCount };
      points = grid.points;
      shape = `${grid.colCount}×${grid.rowCount}`;
    }
    const window = liveFrameFromBounds(dataPointBounds(points));
    const plan = planLiveGrid({ frame: window.frame, points, previous: planState });
    planState = plan;
    const built = buildDataGrid({
      points,
      frame: plan.frame,
      gridRes: plan.gridRes,
      origin: plan.origin,
    });
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
      ledger,
    });
    const cellArea = cellAreaOf(built.stats);
    const current = new Map();
    for (const detection of analysis.detections) {
      const id = detection?.ledger?.id;
      if (!id) continue;
      current.set(id, {
        ...detectionMass(detection, cellArea, built.cells, built.frame),
        res: built.gridRes,
      });
    }
    const changes = {};
    for (const metric of INTEGRAL_METRICS) changes[metric] = [];
    let signFlips = 0;
    let signKnown = 0;
    let resChanged = false;
    for (const [id, now] of current) {
      const before = previous.get(id);
      if (!before) continue;
      if (before.res !== now.res) resChanged = true;
      for (const metric of INTEGRAL_METRICS) {
        const value = relativeChange(METRIC_VALUES[metric](before), METRIC_VALUES[metric](now));
        if (value !== null) changes[metric].push(value);
      }
      if (Math.abs(before.mass || 0) > 0 && Math.abs(now.mass || 0) > 0) {
        signKnown += 1;
        if (Math.sign(before.mass) !== Math.sign(now.mass)) signFlips += 1;
      }
    }
    rows.push({
      turn: index + 1,
      shape,
      detections: analysis.detections.length,
      matched: changes.mutlak.length,
      res: built.gridRes,
      resChanged,
      cellArea,
      signFlips,
      signKnown,
      changes,
    });
    previous = current;
  }
  return { name, source, total, turns: rows.length, rows, summary: summarizeRows(rows) };
}

/**
 * Ölçümü koş, raporu yaz. Dönüş ÖZET ÖLÇÜMDÜR (hüküm değil).
 * @param {{limit?:number, dir?:string, turns?:number}} [options]
 */
export function runIntegralProbe({ limit: limitArg = null, dir: dirArg = null, turns: turnsArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_INTEGRAL_LIMIT ?? 3) || 3);
  const turnCount = Math.max(4, Number(turnsArg ?? process.env.VOTEX_INTEGRAL_TURNS ?? 30) || 30);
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
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`integral sondası: ${files.length} kayıt · ${turnCount} tur · ${dir}`);
  // EN YENİDEN GERİYE: konum çerçevesi olmayan kayıt ATLANIR, sıradaki denenir
  // (canlı BLE kayıtları 4 sütunlu; konum yoksa integral ölçülemez — bu sayı
  // raporda "ölçülemedi" olarak yazılır, "dolu" diye sunulmaz).
  const skipped = [];
  const measured = [];
  for (const file of files) {
    if (measured.length >= limit) break;
    const rec = measureIntegral(file, roles, { turns: turnCount });
    if (rec.error) {
      skipped.push({ name: rec.name, reason: rec.error });
      console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
      continue;
    }
    measured.push(rec);
    const s = rec.summary;
    console.log(
      `${rec.name} · ${s.turns} tur · eşleşen ${s.matched} (ışgara değişen ${s.resChangedTurns} tur)`
      + ` · değişim medyan: mutlak ${round(s.all.mutlak.median, 3)}`
      + ` · alan ${round(s.all.alan.median, 3)}`
      + ` · tepe ${round(s.all.tepe.median, 3)}`
      + ` · ıgara değişende mutlak ${round(s.changed.mutlak.median, 3)} · alan ${round(s.changed.alan.median, 3)}`
      + ` · işaret kayması ${s.signFlips}/${s.signKnown}`,
    );
  }
  if (!measured.length) {
    return { files: files.length, error: "hiçbir kayıtta konum çerçevesi yok", reportPath: null };
  }

  const lines = [
    "# İntegral — canlı obje tespitinde işe yarar mı",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Tur sayısı: ${turnCount} · hassasiyet: %50 · integral: Σ|B|·hücre alanı`,
    `- Ölçüm: ${new Date().toISOString()}`,
    `- Ölçülen: ${measured.length} kayıt · atlanan: ${skipped.length} (konum çerçevesi yok)`,
    "",
    "## Kayıt özeti",
    "",
    "| kayıt | tur | eşleşen | ızgara değişen | mutlak (medyan/p90) | işaretli (medyan) | alan (medyan/p90) | tepe (medyan/p90) | işaret kayması |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of measured) {
    const s = rec.summary;
    lines.push(
      `| ${rec.name} | ${s.turns} | ${s.matched} | ${s.resChangedTurns} | ${round(s.all.mutlak.median, 3)} / ${round(s.all.mutlak.p90, 3)}`
      + ` | ${round(s.all.isaretli.median, 3)} | ${round(s.all.alan.median, 3)} / ${round(s.all.alan.p90, 3)}`
      + ` | ${round(s.all.tepe.median, 3)} / ${round(s.all.tepe.p90, 3)} | ${s.signFlips}/${s.signKnown} |`,
    );
  }
  lines.push(
    "",
    "## Izgara çözünürlüğü DEĞİŞTİĞİNDE (hücre sayısı sıçrar) — medyan |göreli değişim|",
    "",
    "| kayıt | mutlak | işaretli | alan | tepe |",
    "|---|---|---|---|---|",
  );
  for (const rec of measured) {
    const c = rec.summary.changed;
    lines.push(
      `| ${rec.name} | ${round(c.mutlak.median, 3)} (${c.mutlak.count}) | ${round(c.isaretli.median, 3)}`
      + ` | ${round(c.alan.median, 3)} (${c.alan.count}) | ${round(c.tepe.median, 3)} (${c.tepe.count}) |`,
    );
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Bu ölçüm bir SİMÜLASYONDUR: kayıt kümülatif beslenir; cihazın canlı tur ritmi ve BLE zamanlaması burada yok.",
    "- `tepe` tek hücrenin |B|'sidir (gürültüye açık); `alan` hücre sayısı × hücre boyu (ızgara çözünürlüğüne bağlı); `mutlak` sürekli integralin ızgara toplamıdır — manyetik birim varsayımı `Σ|B|·m²`.",
    "- Ölçü birimleri ham (mT·m²) — kalibrasyonsuz; `alan` mutlak metrekare değil, çizilen ızgaranın hücre boyundan türetilir.",
    "- Tespitler nesne kanıtı değildir; defter kimliği değişen tespitleri ayrı satır sayar (eşleşmeyen çift ölçüme girmez).",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "integral.md");
  const jsonPath = path.join(OUT_DIR, "integral.json");
  // Ölçüm alanları bölüm JSON'una YAZILIR; ayrıca ham JSON üzerine yazılmaz
  // (üzerine yazım bölüm yapısını siliyordu — ölçüldü 2026-12-13).
  writeSectionsReport({
    reportPath,
    jsonPath,
    measurement: { measuredAt: new Date().toISOString(), dir, turns: turnCount, records: measured, skipped },
    lines,
  });
  console.log(`\nrapor: ${reportPath}`);
  return { files: files.length, measured: measured.length, skipped, turns: turnCount, records: measured, reportPath, jsonPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/integral.md",
];
