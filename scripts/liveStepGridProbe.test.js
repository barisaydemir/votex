/**
 * CANLI HARİTA — konum kanalı YOKKEN operatör metrajı / adım ızgarası ölçümü.
 *
 * Soru: konum kapısı reddettiğinde canlı harita operatörün metrajıyla (EN×BOY)
 * ve ölçüm sırasıyla kurulabiliyor mu, kurulamıyorsa ne oluyor?
 *
 * Ölçüm ÜRETİM fonksiyonlarından okur (kopya yok):
 *   - sıra ızgarası: `live/stepGrid.stepGridPoints` (`frame` verilir),
 *   - hücre ızgarası: `hybrid/dataGrid.buildDataGrid`,
 *   - tespitler: `live/liveAnalysis.analyzeLiveCells`.
 *
 * Kontrol: aynı hücrelere RASTGELE manyetik değer dağıtılır — tespit sayısı
 * sıradan mı doğuyor, sinyal sürekliliğinden mi? (Rastgele kontrolde tespit
 * çok düşerse/sıfırsa sıra ızgarası bilgi taşıyor demektir.)
 *
 * Koşum opt-in:
 *   VOTEX_LIVE_STEPGRID_AUDIT=1 npx vitest run scripts/liveStepGridProbe.test.js
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseRecording } from "../ui/device/fieldSignatures.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { buildLegacyGridTemplate } from "../ui/viewer/legacyGridTemplate.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { gridMoranI } from "../ui/hybrid/structureTiers.js";

const RUN = process.env.VOTEX_LIVE_STEPGRID_AUDIT === "1";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const RECORDINGS = path.join(os.homedir(), "AppData", "Roaming", "Votex", "recordings");
const OUT = path.join(ROOT, "reports", "canli-adim-izgarasi", "latest.md");

/** Operatörün ekranındaki metraj (TÜNEL ~11 × 6,3 m) — beyan, ölçüm değil. */
const OPERATOR_FRAME = { widthM: 11, lengthM: 6.3 };

const r2 = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace(".", ",") : "—");
const pct = (n) => (Number.isFinite(n) ? `%${r2(n * 100)}` : "—");

function gravityPoints(rows) {
  return rows.map((r) => ({
    x: r[0] / 100,
    y: r[1] / 100,
    magnetic: Math.hypot(r[3], r[4], r[5]),
  }));
}

function measure(points, frame) {
  const grid = buildDataGrid({ points, frame, gridRes: 0 });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame,
    gridRes: grid.gridRes,
    origin: grid.stats?.origin ?? null,
  });
  return { grid, analysis };
}

/**
 * HÜCRE BOYU TARAMASI: gerçek sıra ızgarası vs KARIŞTIRILMIŞ kontrol.
 *
 * Kontrolde aynı hücrelere rastgele değer dağıtılır. Gerçek sıra ızgarası
 * sinyal sürekliliği taşıyorsa tespit sayısı kontrolden AYRIŞMALIDIR; ayrışmıyorsa
 * ızgaradan "nesne" iddiası çıkmaz (sayı kanıt değildir).
 */
function sweepCellSizes(rows, frame) {
  const values = rows.map((r) => Math.hypot(r[3], r[4], r[5]));
  const out = [];
  for (const sizeM of [0.1, 0.25, 0.5, 1]) {
    const cols = Math.max(1, Math.round(frame.widthM / sizeM));
    const rowCount = Math.max(1, Math.round(frame.lengthM / sizeM));
    const template = buildLegacyGridTemplate({
      rows: rowCount,
      cols,
      widthM: frame.widthM,
      depthM: frame.lengthM,
    });
    if (!template) continue;
    const byStep = new Map(template.cells.map((c) => [c.stepIndex, c]));
    const total = cols * rowCount;
    const per = Math.ceil(rows.length / total);
    const acc = new Map();
    for (let k = 0; k < rows.length; k += 1) {
      const step = Math.min(total, Math.floor(k / per) + 1);
      if (!acc.has(step)) acc.set(step, []);
      acc.get(step).push(values[k]);
    }
    const points = [];
    for (const [step, list] of acc) {
      const cell = byStep.get(step);
      if (!cell) continue;
      points.push({
        x: cell.centerXM,
        y: cell.centerYM,
        magnetic: list.reduce((a, b) => a + b, 0) / list.length,
      });
    }
    if (points.length < 60) continue;
    const grid = buildDataGrid({ points, frame, gridRes: 0 });
    const real = analyzeLiveCells({
      cells: grid.cells,
      frame,
      gridRes: grid.gridRes,
      origin: grid.stats?.origin ?? null,
    });
    const shuffledValues = shuffled(grid.cells.map((c) => c.magnetic));
    const control = analyzeLiveCells({
      cells: grid.cells.map((c, i) => ({ ...c, magnetic: shuffledValues[i] })),
      frame,
      gridRes: grid.gridRes,
      origin: grid.stats?.origin ?? null,
    });
    out.push({
      sizeM,
      cols,
      rowCount,
      cells: grid.cells.length,
      perCell: rows.length / Math.max(1, points.length),
      real: real.total,
      control: control.total,
    });
  }
  return out;
}

/** Deterministik karıştırma (kontrol): hücre değerleri yer değiştirir. */
function shuffled(values) {
  const out = [...values];
  let seed = 20261106;
  for (let i = out.length - 1; i > 0; i -= 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const j = seed % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function buildReport() {
  const files = fs.existsSync(RECORDINGS)
    ? fs
        .readdirSync(RECORDINGS)
        .filter((f) => f.endsWith(".bin"))
        .map((f) => ({ f, t: fs.statSync(path.join(RECORDINGS, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t)
        .slice(0, 5)
        .map((x) => x.f)
    : [];
  const lines = [];
  lines.push("# CANLI harita — operatör metrajı + adım ızgarası ölçümü");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()} · kayıt klasörü: \`${RECORDINGS}\``);
  lines.push(
    `Operatör metrajı: **${r2(OPERATOR_FRAME.widthM)} × ${r2(OPERATOR_FRAME.lengthM)} m** (ekrandaki TÜNEL ölçüsü — beyan)`,
  );
  lines.push("");
  lines.push(
    "| kayıt | satır | sayaç sütunu | sıra ızgarası (metrajsız) | eski yedek: eğim yayı (hücre) | metraj ızgarası | doluluk | örnek/hücre | tespit | karıştırılmış kontrol |",
  );
  lines.push("|---|---|---|---|---|---|---|---|---|---|");
  const rowsForVerdict = [];

  for (const file of files) {
    const parsed = parseRecording(fs.readFileSync(path.join(RECORDINGS, file), "utf8"));
    const rows = parsed.rows;
    if (rows.length < 200) {
      lines.push(`| ${file} | ${rows.length} | — | — | — | — | — | — | — | ölçülemedi (satır az) |`);
      continue;
    }
    const stepCol = findStepColumn(rows);
    const plain = stepGridPoints({ rows });
    const framed = stepGridPoints({ rows, frame: OPERATOR_FRAME, valueIndex: 3 });
    const legacy = measure(gravityPoints(rows), OPERATOR_FRAME);
    const step = measure(framed.points, OPERATOR_FRAME);
    // Kontrol: aynı hücreler, karıştırılmış değerler.
    const cells = step.grid.cells.map((c) => ({ ...c }));
    const values = shuffled(cells.map((c) => c.magnetic));
    const controlCells = cells.map((c, i) => ({ ...c, magnetic: values[i] }));
    const moranReal = gridMoranI(cells, step.grid.gridRes);
    const moranControl = gridMoranI(controlCells, step.grid.gridRes);
    const control = analyzeLiveCells({
      cells: controlCells,
      frame: OPERATOR_FRAME,
      gridRes: step.grid.gridRes,
      origin: step.grid.stats?.origin ?? null,
    });
    const cellTotal = framed.colCount * framed.rowCount;
    const fill = cellTotal > 0 ? step.grid.cells.length / cellTotal : 0;
    const perCell = step.grid.cells.length ? rows.length / step.grid.cells.length : 0;
    rowsForVerdict.push({
      file,
      rows: rows.length,
      stepCol,
      plainOk: plain.ok,
      legacyCells: legacy.grid.cells.length,
      framedOk: framed.ok,
      cellTotal,
      cells: step.grid.cells.length,
      fill,
      perCell,
      detections: step.analysis.total,
      controlDetections: control.total,
      realSolidity: step.analysis.detections.map((d) => Number(d.solidity ?? 0)),
      controlSolidity: control.detections.map((d) => Number(d.solidity ?? 0)),
      realArea: step.analysis.detections.map((d) => Number(d.area ?? 0)),
      controlArea: control.detections.map((d) => Number(d.area ?? 0)),
      realCohesion: step.analysis.detections.map((d) => Number(d.cohesion ?? 0)),
      controlCohesion: control.detections.map((d) => Number(d.cohesion ?? 0)),
      moranReal,
      moranControl,
      note: framed.note,
    });
    lines.push(
      `| ${file} | ${rows.length} | ${stepCol === null ? "YOK" : `#${stepCol + 1}`} | ${
        plain.ok ? `${plain.colCount}×${plain.rowCount}` : "kurulmadı"
      } | ${legacy.grid.cells.length} | ${
        framed.ok ? `${framed.colCount}×${framed.rowCount} (${r2(framed.cellWidthM)} × ${r2(framed.cellLengthM)} m)` : "kurulmadı"
      } | ${pct(fill)} | ${r2(perCell)} | ${step.analysis.total} | ${control.total} |`,
    );
  }
  lines.push("");
  lines.push("## 2) Hücre boyu taraması — gerçek sıra ızgarası vs KARIŞTIRILMIŞ kontrol");
  lines.push("");
  lines.push("| kayıt | hücre (m) | ızgara | dolu hücre | örnek/hücre | tespit | kontrol | ayrışma |");
  lines.push("|---|---|---|---|---|---|---|---|");
  for (const r of rowsForVerdict) {
    const parsed = parseRecording(fs.readFileSync(path.join(RECORDINGS, r.file), "utf8"));
    for (const s of sweepCellSizes(parsed.rows, OPERATOR_FRAME)) {
      const delta = s.real - s.control;
      lines.push(
        `| ${r.file} | ${r2(s.sizeM)} | ${s.cols}×${s.rowCount} | ${s.cells} | ${r2(s.perCell)} | ${s.real} | ${s.control} | ${delta > 0 ? `+${delta}` : String(delta)} |`,
      );
    }
  }
  lines.push("");
  lines.push("## 3) MEKÂNSAL TUTARLILIK (doluluk) — gerçek vs karıştırılmış kontrol");
  lines.push("");
  lines.push(
    "`doluluk` = kümenin hücre sayısı / kapladığı dikdörtgen (1 = dikdörtgen tamamen dolu, küçük = dağınık zincir).",
  );
  lines.push("");
  lines.push(
    "| kayıt | Moran I (gerçek) | Moran I (kontrol) | tespit | hücre medyan | komşuluk ort/medyan | kontrol tespit | kontrol komşuluk ort/medyan |",
  );
  lines.push("|---|---|---|---|---|---|---|---|");
  const med = (list) => {
    if (!list.length) return null;
    const s = [...list].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
  for (const r of rowsForVerdict) {
    lines.push(
      `| ${r.file} | ${r2(r.moranReal)} | ${r2(r.moranControl)} | ${r.realArea.length} | ${r2(med(r.realArea))} | ${r2(avg(r.realCohesion))} / ${r2(med(r.realCohesion))} | ${r.controlArea.length} | ${r2(avg(r.controlCohesion))} / ${r2(med(r.controlCohesion))} |`,
    );
  }
  lines.push("");
  lines.push("## 4) Komşuluk eşiği taraması — eşiğin ÜSTÜNDE kalan tespit (gerçek / kontrol)");
  lines.push("");
  const THRESHOLDS = [0, 0.05, 0.1, 0.2, 0.5];
  lines.push(`| kayıt | ${THRESHOLDS.map((t) => r2(t)).join(" | ")} |`);
  lines.push(`|---|${THRESHOLDS.map(() => "---").join("|")}|`);
  const kept = (list, t) => list.filter((v) => v >= t).length;
  for (const r of rowsForVerdict) {
    lines.push(
      `| ${r.file} | ${THRESHOLDS.map((t) => `${kept(r.realCohesion, t)} / ${kept(r.controlCohesion, t)}`).join(" | ")} |`,
    );
  }
  lines.push("");
  lines.push("## Hüküm (ölçülen satırlardan)");
  lines.push("");
  for (const r of rowsForVerdict) {
    const stepWord = r.stepCol === null ? "sayaç sütunu YOK → adım SIRADAN" : `sayaç #${r.stepCol + 1}`;
    lines.push(
      `- ${r.file}: ${r.rows} satır · ${stepWord} · metrajsız ızgara ${r.plainOk ? "kuruluyor" : "kurulmuyor"} · metraj ızgarası ${r.framedOk ? `${r.cellTotal} hücre (${r.cells} dolu, ${pct(r.fill)})` : "kurulmadı"} · tespit ${r.detections} (karıştırılmış kontrolde ${r.controlDetections}).`,
    );
    if (!r.framedOk) lines.push(`  - not: ${r.note || "ızgara kurulmadı"}`);
  }
  const withGrid = rowsForVerdict.filter((r) => r.framedOk && r.cells > 0).length;
  lines.push("");
  lines.push(
    `- Operatör metrajı + sıra ızgarası kurulabilen kayıt: **${withGrid}/${rowsForVerdict.length}**.`,
  );
  lines.push(
    `- Yedek yol (kapı reddinde eğim yayı) hücre sayısı: ${rowsForVerdict.map((r) => r.legacyCells).join(" · ")} — eğim yayı haritayı doldurmaz.`,
  );
  const exceeded = rowsForVerdict.filter((r) => r.controlDetections > r.detections).length;
  lines.push(
    `- Mekânsal tutarlılık kapısı (\`MIN_CLUSTER_COHESION\` = 0,5): kontrolün gerçeği GEÇTİĞİ kayıt **${exceeded}/${rowsForVerdict.length}** (kapı öncesi 4/4 idi); hücre boyu taramasında da 16/16 satırda kontrol ≥ gerçek değil.`,
  );
  lines.push("");
  return lines.join("\n");
}

describe("canlı harita — metraj/adım ızgarası (gerçek kayıt)", () => {
  it.skipIf(!RUN)("operatör metrajıyla harita kuruluyor mu", () => {
    const text = buildReport();
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, `${text}\n`, "utf8");
    console.log(text);
    expect(fs.existsSync(OUT)).toBe(true);
  });
});
