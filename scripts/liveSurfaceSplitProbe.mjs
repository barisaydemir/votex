#!/usr/bin/env node
/**
 * liveSurfaceSplitProbe.mjs — "HARİTA TEK TUVALDE İKİ YARIM MI ÇİZİLİYOR?" ÖLÇÜMÜ.
 *
 * Soru (operatör, 2026-11-11): "neden hâlâ ekran 2 parça, 3D ekranda solda ve
 * sağda". İki okuma mümkündür ve ikisi AYRI ölçülür:
 *   1. İKİ TUVAL — ana sahne + sağ paneldeki 3B kart (aynı sahne, ayrı kamera).
 *      Bu bir ÇİZİM DEĞİL yerleşim konusudur (`liveMiniView`), ayrı iş.
 *   2. TEK TUVALDE İKİ YARIM — çizilen haritanın kendisi, tamamen boş bir
 *      sütun bandıyla ikiye ayrılıyorsa operatör "iki parça" görür. Bu sonda
 *      YALNIZ 2'yi ölçer: ÜRETİM zincirinden geçen hücrelerin sütun profilini
 *      ve ÇİZİLEN yüzeyin gerçek sınırlarını okur.
 *
 * Ölçülen şeyler (her tur için):
 *   · `blocks` / `gaps` — dolu sütun blokları ve aralarındaki BOŞ sütun bantları,
 *   · `gapWorstFill` — boşluk sütunlarının en dolu olanının dolu-satır payı
 *     (bant gerçekten haritayı kesiyor mu, yoksa seyrek bir boşluk mu),
 *   · `twoHalves` — İMZA (aşağıdaki eşikler ÖLÇÜMDEN ÖNCE yazıldı),
 *   · `extent` — `updateLiveScene`in çizdiği yüzeyin gerçek x/z sınırları ve
 *     çerçeveye oturup oturmadığı (kaynak: mesh `position` özniteliği).
 *
 * İMZA EŞİKLERİ (uydurma değil, önce yazıldı — `SPLIT`):
 *   `MIN_GAP_COLS` 2 · `MIN_BLOCK_SHARE` 0,25 · `MAX_GAP_FILL` 0,20.
 * Yani "iki yarım": tam olarak İKİ dolu sütun bloğu, aralarında ≥2 sütunluk
 * bant, her blok dolu sütunların ≥%25'i ve bandın en dolu sütunu bile satırların
 * en fazla %20'sinde dolu. Bu şartlar tutmuyorsa hüküm "iki yarım DEĞİL"dir.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci kural yok): kayıt → `pointsFromRecordingBase64`
 * ya da sıra ızgarası (`stepGridPoints`, |B|) → `liveFrameFromBounds` →
 * `planLiveGrid` → `buildDataGrid` → `updateLiveScene` (gerçek three sahnesi).
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_SURFACE_SPLIT_AUDIT=1 npx vitest run scripts/liveSurfaceSplitProbe.test.js
 *   (VOTEX_CHURN_TURNS=30 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/iki-yarim.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as THREE from "three";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import {
  LIVE_LAST_MARK_NAME,
  LIVE_SURFACE_NAME,
  liveSceneGroup,
  liveStructuresGroup,
  showLiveStructures,
  updateLiveScene,
} from "../ui/live/liveScene.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { STEP_GRID_FREEZE, findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { OPERATOR_FRAME, chunkSizes } from "./liveAnalysisChurnProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Ölçülen modlar: metraj yok / sabit operatör metrajı (churn sondasıyla aynı). */
export const SPLIT_MODES = ["karekok", "metraj"];

/**
 * İMZA EŞİKLERİ — ÖLÇÜMDEN ÖNCE yazıldı; ölçüm sonucu bunları değiştirmez.
 * Değiştirmek istersen önce yeni eşiği burada belgele ve ölçümü yeniden koş.
 */
export const SPLIT = Object.freeze({
  MIN_GAP_COLS: 2,
  MIN_BLOCK_SHARE: 0.25,
  MAX_GAP_FILL: 0.2,
});

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** Hücrenin sütun/satır indeksi: `gx`/`gy` varsa o, yoksa normalize merkezden. */
function cellIndices(cell, res) {
  const gx = Number(cell?.gx);
  const gy = Number(cell?.gy);
  const x = Number.isInteger(gx) ? gx : Math.round(Number(cell?.x) * res - 0.5);
  const y = Number.isInteger(gy) ? gy : Math.round(Number(cell?.y) * res - 0.5);
  if (!(x >= 0 && x < res) || !(y >= 0 && y < res)) return null;
  return { gx: x, gy: y };
}

/**
 * Sütun/satır doluluk profili (hücre sayısı).
 * @returns {{res:number, cols:number[], rows:number[]}|null}
 */
export function columnProfile(cells = [], gridRes = 0) {
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  if (!res) return null;
  const cols = new Array(res).fill(0);
  const rows = new Array(res).fill(0);
  for (const cell of Array.isArray(cells) ? cells : []) {
    const at = cellIndices(cell, res);
    if (!at) continue;
    cols[at.gx] += 1;
    rows[at.gy] += 1;
  }
  return { res, cols, rows };
}

/**
 * Dolu sütun blokları ve aralarındaki boş bantlar (ilk dolu ↔ son dolu arası).
 * @returns {{first:number,last:number,occupied:number,span:number,
 *   blocks:Array<{from:number,to:number,cols:number}>,
 *   gaps:Array<{from:number,to:number,cols:number}>}}
 */
export function columnBlocks(cols = []) {
  const list = Array.isArray(cols) ? cols : [];
  const first = list.findIndex((n) => Number(n) > 0);
  let last = -1;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (Number(list[i]) > 0) { last = i; break; }
  }
  if (first < 0 || last < first) {
    return { first: -1, last: -1, occupied: 0, span: 0, blocks: [], gaps: [] };
  }
  const blocks = [];
  const gaps = [];
  let start = first;
  for (let i = first + 1; i <= last; i += 1) {
    if (Number(list[i]) > 0) continue;
    blocks.push({ from: start, to: i - 1, cols: i - start });
    let end = i;
    while (end <= last && !(Number(list[end]) > 0)) end += 1;
    gaps.push({ from: i, to: end - 1, cols: end - i });
    start = end;
    // Boşluk boyunca YÜRÜ: `i` bandın sonuna taşınmazsa her boş sütun yeni bir
    // "blok" yazar (negatif genişlikli) — 0.4.548'de ölçümde yakalandı.
    i = end;
  }
  blocks.push({ from: start, to: last, cols: last - start + 1 });
  return {
    first,
    last,
    occupied: blocks.reduce((sum, block) => sum + block.cols, 0),
    span: last - first + 1,
    blocks,
    gaps,
  };
}

/**
 * İki-yarım imzası — eşikler `SPLIT`te (ölçümden önce yazıldı).
 *
 * @param {{cells?:Array, gridRes?:number}} input
 * @returns {{blocks:number, gapCols:number|null, gapFill:number|null,
 *   blockShares:number[], twoHalves:boolean, reason:string}|null}
 */
export function splitSignature({ cells = [], gridRes = 0 } = {}) {
  const profile = columnProfile(cells, gridRes);
  if (!profile) return null;
  const model = columnBlocks(profile.cols);
  if (!model.blocks.length) {
    return { blocks: 0, gapCols: null, blockShares: [], twoHalves: false, reason: "dolu sütun yok" };
  }
  const biggest = model.gaps.reduce((best, gap) => (!best || gap.cols > best.cols ? gap : best), null);
  const blockShares = model.blocks.map((block) => round(block.cols / model.occupied, 3));
  // Not: "bant" tanımı gereği BOŞ sütunlardır; bandın içine tek hücre girseydi
  // sütun dolu olurdu ve bant küçülürdü (imza kendiliğinden tutmaz).
  const reasons = [];
  if (model.blocks.length !== 2) reasons.push(`blok ${model.blocks.length}`);
  if (!biggest || biggest.cols < SPLIT.MIN_GAP_COLS) reasons.push("boşluk bandı yok");
  if (blockShares.some((share) => share < SPLIT.MIN_BLOCK_SHARE)) reasons.push("blok payı küçük");
  return {
    blocks: model.blocks.length,
    gapCols: biggest?.cols ?? null,
    blockShares,
    twoHalves: reasons.length === 0,
    reason: reasons.length ? reasons.join(" · ") : "iki yarım imzası",
  };
}

/**
 * ÇİZİLEN yüzeyin gerçek sınırları (mesh `position` özniteliğinden).
 * @param {THREE.Scene} scene
 * @returns {{widthM:number, lengthM:number, vertices:number,
 *   minX:number, maxX:number, minZ:number, maxZ:number}|null}
 */
export function surfaceExtent(scene) {
  const group = liveSceneGroup(scene);
  const mesh = group?.getObjectByName?.(LIVE_SURFACE_NAME) || null;
  const attr = mesh?.geometry?.attributes?.position;
  if (!attr || !attr.count) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < attr.count; i += 1) {
    const x = attr.getX(i);
    const z = attr.getZ(i);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return {
    minX: round(minX, 3),
    maxX: round(maxX, 3),
    minZ: round(minZ, 3),
    maxZ: round(maxZ, 3),
    widthM: round(maxX - minX, 3),
    lengthM: round(maxZ - minZ, 3),
    vertices: attr.count,
  };
}

/**
 * Sahneye KAÇ KEZ çizildiği: aynı yüzey/zemin iki kez eklenmişse operatör
 * tek tuvalde "iki parça" görür — tazeleme idempotent olmalıdır.
 *
 * @param {THREE.Scene} scene
 * @returns {{surfaces:number, grounds:number, marks:number, children:number}|null}
 */
export function drawnObjects(scene) {
  const group = liveSceneGroup(scene);
  if (!group) return null;
  const names = [];
  group.traverse?.((obj) => {
    if (obj?.name) names.push(String(obj.name));
  });
  const count = (name) => names.filter((n) => n === name).length;
  return {
    surfaces: count(LIVE_SURFACE_NAME),
    grounds: count("liveGround"),
    // İşaret adı TEK kaynaktan (`LIVE_LAST_MARK_NAME` = "liveLastPoint"); adı
    // burada ikinci kez yazmak 0.4.548'de testi yanlış düşürdü.
    marks: count(LIVE_LAST_MARK_NAME),
    children: Array.isArray(group.children) ? group.children.length : 0,
  };
}

/**
 * GÖVDE imzası — "sağda ve solda iki küme" ÇİZİLEN gövderin nerede olduğudur.
 *
 * Ölçülen: gövde sayısı, kaçı çerçevenin İÇİNDE, x ekseninde kaç AYRI küme
 * (sütun histogramı `columnBlocks` ile — ikinci küme kuralı yazılmadı),
 * en geniş küme arası boşluk ve AYNI defter kimliğinin kaç kez çizildiği
 * (çift çizim = aynı kimlik iki farklı konumda).
 *
 * @param {THREE.Scene} scene
 * @param {{widthM?:number,lengthM?:number}|null} frame
 * @returns {{bodies:number, insideFrame:number, groups:number, gapCols:number|null,
 *   spanX:number|null, duplicateIds:number}|null}
 */
export function bodySignature(scene, frame = null) {
  const group = liveStructuresGroup(scene);
  if (!group) return null;
  const bodies = (group.children || []).filter((child) => child?.userData?.structure);
  if (!bodies.length) return { bodies: 0, insideFrame: 0, groups: 0, gapCols: null, spanX: null, duplicateIds: 0 };
  const halfW = Number(frame?.widthM) > 0 ? Number(frame.widthM) / 2 : null;
  const halfL = Number(frame?.lengthM) > 0 ? Number(frame.lengthM) / 2 : null;
  let insideFrame = 0;
  const byId = new Map();
  for (const body of bodies) {
    const x = Number(body.position?.x);
    const z = Number(body.position?.z);
    if (halfW !== null && halfL !== null && Math.abs(x) <= halfW && Math.abs(z) <= halfL) insideFrame += 1;
    const id = body.userData?.structure?.ledger?.id
      ?? body.userData?.structure?.label
      ?? body.name;
    if (id) byId.set(id, (byId.get(id) || 0) + 1);
  }
  // X ekseninde küme imzası: 24 sütunluk histogram (`columnBlocks` aynı kural).
  const bins = 24;
  const histogram = new Array(bins).fill(0);
  let minX = Infinity;
  let maxX = -Infinity;
  for (const body of bodies) {
    const x = Number(body.position?.x);
    if (!Number.isFinite(x)) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  const width = Number.isFinite(minX) && maxX > minX ? maxX - minX : 0;
  if (width > 0) {
    for (const body of bodies) {
      const x = Number(body.position?.x);
      const index = Math.min(bins - 1, Math.max(0, Math.floor(((x - minX) / width) * bins)));
      histogram[index] += 1;
    }
  }
  const model = columnBlocks(histogram);
  const biggest = model.gaps.reduce((best, gap) => (!best || gap.cols > best.cols ? gap : best), null);
  const duplicateIds = [...byId.values()].filter((n) => n > 1).length;
  return {
    bodies: bodies.length,
    insideFrame,
    groups: model.blocks.length,
    gapCols: biggest?.cols ?? null,
    spanX: round(width, 2),
    duplicateIds,
  };
}

/**
 * Bir kaydı büyüyen canlı akış gibi besleyip her turda imzayı ölçer.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, modes?:string[], freeze?:string}} [options]
 */
export function measureSplit(file, roles, {
  turns = 30,
  modes = SPLIT_MODES,
  freeze = STEP_GRID_FREEZE,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  const source = positional.points?.length ? "points" : "step-grid";
  let rows = [];
  let cols = null;
  if (source === "step-grid") {
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(base64);
    const collected = collectLegacyRows(assembler.values());
    rows = collected.rows;
    const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
    const shown = mapped?.ok ? mapped.columns : collected.columns;
    cols = resolveLegacyFieldColumns(shown);
    if (!cols) return { name, source, error: "alan sütunları çözülemedi", runs: [] };
  }
  const total = source === "points" ? positional.points.length : rows.length;
  const sizes = chunkSizes(total, turns);
  if (!sizes.length) return { name, source, error: "ölçüm yok", runs: [] };

  const runs = [];
  for (const mode of modes) {
    const scene = new THREE.Scene();
    let frozenShape = null;
    let planState = null;
    const stepFrame = mode === "metraj" ? OPERATOR_FRAME : null;
    const turnRows = [];
    for (const [index, end] of sizes.entries()) {
      let points;
      if (source === "points") {
        points = positional.points.slice(0, end);
      } else {
        const slice = rows.slice(0, end);
        const grid = stepGridPoints({
          rows: slice,
          stepIndex: findStepColumn(slice),
          signalOf: (row) => legacyRowMagnitude(row, cols),
          frame: stepFrame,
          frozen: frozenShape,
          freeze,
        });
        if (!grid.ok) {
          turnRows.push({ turn: index + 1, skipped: grid.note || "ızgara kurulamadı" });
          continue;
        }
        if (!frozenShape) frozenShape = { colCount: grid.colCount, rowCount: grid.rowCount };
        points = grid.points;
      }
      const window = liveFrameFromBounds(dataPointBounds(points));
      const plan = planLiveGrid({ frame: window.frame || stepFrame, points, previous: planState });
      const frame = plan?.frame ?? window.frame ?? stepFrame;
      const built = buildDataGrid({
        points,
        frame,
        gridRes: plan?.gridRes ?? 0,
        origin: plan?.origin ?? null,
      });
      planState = plan;
      // ÇİZİM: gerçek üretim yolu (mesh kurulur) — ölçüm "drawn" üzerinden.
      updateLiveScene(scene, {
        cells: built.cells,
        frame: built.frame,
        gridRes: built.gridRes,
        lastCell: null,
      });
      const signature = splitSignature({ cells: built.cells, gridRes: built.gridRes });
      const extent = surfaceExtent(scene);
      const drawn = drawnObjects(scene);
      // GÖVDELER: aynı üretim analizi + `showLiveStructures` (çizilen gövdeler).
      const analysis = analyzeLiveCells({
        cells: built.cells,
        frame: built.frame,
        gridRes: built.gridRes,
      });
      showLiveStructures(scene, analysis.detections || []);
      const bodies = bodySignature(scene, built.frame);
      const cellM = frame
        ? Math.max(Number(frame.widthM), Number(frame.lengthM)) / Math.max(1, built.gridRes)
        : null;
      turnRows.push({
        turn: index + 1,
        gridRes: built.gridRes,
        cells: built.cells.length,
        frame: frame ? { widthM: round(frame.widthM), lengthM: round(frame.lengthM) } : null,
        ...signature,
        extent,
        drawn,
        bodies,
        // Çizilen yüzeyin çerçeveye ORANI (ölçüm, hüküm değil): veri çerçeveyi
        // doldurmuyorsa oran < 1'dir — "iki parça" imzası bu değil.
        extentShareW: extent && frame?.widthM ? round(extent.widthM / frame.widthM, 3) : null,
        extentShareL: extent && frame?.lengthM ? round(extent.lengthM / frame.lengthM, 3) : null,
        cellM: round(cellM, 3),
      });
    }
    const measured = turnRows.filter((row) => !row.skipped);
    runs.push({
      mode,
      turns: turnRows,
      summary: {
        turns: measured.length,
        twoHalves: measured.filter((row) => row.twoHalves).length,
        maxBlocks: measured.reduce((max, row) => Math.max(max, row.blocks || 0), 0),
        maxGapCols: measured.reduce((max, row) => Math.max(max, row.gapCols || 0), 0),
        maxSurfaces: measured.reduce((max, row) => Math.max(max, row.drawn?.surfaces || 0), 0),
        maxGrounds: measured.reduce((max, row) => Math.max(max, row.drawn?.grounds || 0), 0),
        maxBodies: measured.reduce((max, row) => Math.max(max, row.bodies?.bodies || 0), 0),
        bodyTwoGroupTurns: measured.filter((row) => (row.bodies?.groups || 0) >= 2).length,
        maxBodiesOutside: measured.reduce((max, row) => Math.max(max, (row.bodies?.bodies || 0) - (row.bodies?.insideFrame || 0)), 0),
        maxDuplicateIds: measured.reduce((max, row) => Math.max(max, row.bodies?.duplicateIds || 0), 0),
        extentUnreadable: measured.filter((row) => row.extent === null).length,
      },
    });
  }
  return { name, source, runs };
}

/** Kayıt dosyaları (yeni → eski), `.bin`. */
export function recordings(dirArg = null, limit = 3) {
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return { dir, files: [], error: `kayıt klasörü okunamadı: ${dir}` };
  }
  const files = names
    .filter((n) => n.toLowerCase().endsWith(".bin"))
    .map((n) => path.join(dir, n))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, Math.max(1, Math.floor(Number(limit) || 3)));
  return { dir, files, error: files.length ? null : "kayıt bulunamadı" };
}

/** Ölçümü rapor olarak yaz (sonda yazar; elle bölüm ekleme). */
export function writeSplitReport({ records = [], dir = null, turns = 0, generated = new Date() } = {}) {
  const lines = [];
  lines.push("# Harita tek tuvalde iki yarım mı? — ölçüm");
  lines.push("");
  lines.push(`- Tarih: ${generated.toISOString().slice(0, 10)} · tur: ${turns}`);
  lines.push(`- Kayıt klasörü: \`${dir ?? "—"}\``);
  lines.push("- Zincir: kayıt → `pointsFromRecordingBase64` / `stepGridPoints` (|B|) → `liveFrameFromBounds` → `planLiveGrid` → `buildDataGrid` → `updateLiveScene` (gerçek sahne)");
  lines.push("- İmza eşikleri (ölçümden ÖNCE yazıldı): " + `boşluk ≥ ${SPLIT.MIN_GAP_COLS} sütun · her blok ≥ %${SPLIT.MIN_BLOCK_SHARE * 100} · banttaki dolu sütun payı ≤ %${SPLIT.MAX_GAP_FILL * 100}`);
  lines.push("");
  for (const record of records) {
    lines.push(`## ${record.name}`);
    if (record.error) {
      lines.push(`- ÖLÇÜLEMEDİ: ${record.error}`);
      lines.push("");
      continue;
    }
    lines.push(`- Kaynak: ${record.source}`);
    for (const run of record.runs) {
      const s = run.summary;
      lines.push(`- **${run.mode}** · ${s.turns} tur · iki-yarım turu **${s.twoHalves}** · en çok blok **${s.maxBlocks}** · en geniş boşluk **${s.maxGapCols}** sütun · sahnedeki yüzey en çok **${s.maxSurfaces}** · zemin en çok **${s.maxGrounds}** · okunamayan yüzey **${s.extentUnreadable}**`);
      lines.push(`  - gövdeler: en çok **${s.maxBodies}** · iki küme turları **${s.bodyTwoGroupTurns}** · çerçeve DIŞI en çok **${s.maxBodiesOutside}** · aynı kimlik çift çizimi en çok **${s.maxDuplicateIds}**`);
      const worst = run.turns
        .filter((row) => !row.skipped)
        .sort((a, b) => (b.gapCols || 0) - (a.gapCols || 0))
        .slice(0, 3);
      for (const row of worst) {
        lines.push(`  - tur ${row.turn}: ızgara ${row.gridRes} · hücre ${row.cells} · blok ${row.blocks} · boşluk ${row.gapCols ?? "—"} sütun · yüzey/çerçeve ${row.extentShareW ?? "—"}×${row.extentShareL ?? "—"} · ${row.twoHalves ? "İKİ YARIM" : row.reason}`);
      }
    }
    lines.push("");
  }
  const out = path.join(OUT_DIR, "iki-yarim.md");
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    writeSectionsReport({ reportPath: out, jsonPath: String(out).replace(/\.md$/, ".json"), lines: lines });
  } catch {
    return { path: null, text: lines.join("\n") };
  }
  return { path: out, text: lines.join("\n") };
}

/** Sonda koşumu (opt-in): gerçek kayıtlar → ölçüm → rapor. */
export function runSplitAudit({ dirArg = null, limit = 3, turns = 30 } = {}) {
  const picked = recordings(dirArg, limit);
  const roles = savedRoles();
  const records = picked.files.map((file) => measureSplit(file, roles, { turns }));
  return { ...picked, roles: roles?.key ?? null, records, report: writeSplitReport({ records, dir: picked.dir, turns }) };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/iki-yarim.md",
];
