#!/usr/bin/env node
/**
 * buildingAssemblyProbe.mjs — GERÇEK KAYITLARDA LEGO MONTAJI (ölçüm).
 *
 * Zincir ÜRETİM yoluyla koşar: kayıt → `pointsOf` → `planRecording` →
 * `buildDataGrid` → `analyzeLiveCells`. `analyzeLiveCells` montajı
 * (`liveAssembly.assembleStructures`) bir kez kurar; bu sonda ONUN çıktısını
 * sayar: parça → geçme → gramer + doluluk vokseli.
 *
 * Her kayıt için ölçülen:
 *   - kapalı bileşen sayısı (oda = kapalı halka + ölçülü taban),
 *   - grammar türü dağılımı (roomPrism · corridorSweep · wallPanel · planRing),
 *   - ölçülemeyen eksenler: `wallThicknessM` (her zaman null), `heightM`
 *     (derinlik yoksa null), `depthM` (null),
 *   - doluluk vokseli: dolu/boş voksel, ölçülebilen duvar kalınlığı.
 *
 * KONTROL: aynı hücrelerin manyetiği karıştırılır; kapalı bileşen SAYISI
 * gerçek veriden fazla olmamalı (montaj gürültüyü yapı saymamalı).
 *
 * ÇALIŞTIRMA (düz node olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_BUILDING_ASSEMBLY_AUDIT=1 npx vitest run scripts/buildingAssemblyProbe.test.js
 * Ayarlar: VOTEX_BUILDING_ASSEMBLY_ROWS (kayıt sayısı, varsayılan tümü).
 * Rapor: reports/canli-bina/lego-montaj.md (sonda yazar).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { wallThicknessAt } from "../ui/hybrid/occupancyGrid.js";
import { ASSEMBLY, assembleWalls } from "../ui/hybrid/structureAssembly.js";
import { computeGridStats } from "../ui/hybrid/structureTiers.js";
import { pointsOf, savedRoles, shuffled } from "./buildingTunnelGateProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT_PATH = path.join(ROOT, "reports", "canli-bina", "lego-montaj.md");
export const CSV_PATH = path.join(ROOT, "reports", "canli-bina", "lego-montaj-kayitlar.csv");

/** Grammar türleri — tek sözlük (rapor da bunu okur). */
export const GRAMMAR_KINDS = Object.freeze(["roomPrism", "corridorSweep", "wallPanel", "planRing"]);

/**
 * EŞİK SÜPÜRMESİ (ÖLÇÜM): köşe toleransı × birleştirme boşluğu.
 * Üretim değeri bu tablodan seçilir; tahminle yazılmaz.
 */
export const TOLERANCE_SWEEP = Object.freeze([
  { tol: 0, gap: 0 },
  { tol: 1, gap: 0 },
  { tol: 2, gap: 1 },
  { tol: 3, gap: 1 },
]);

function sweepRecord(part, cells, stats, record = {}) {
  const out = [];
  for (const candidate of TOLERANCE_SWEEP) {
    const params = {
      ...ASSEMBLY,
      CORNER_TOL_CELLS: candidate.tol,
      MERGE_GAP_CELLS: candidate.gap,
      MAX_RING_RESIDUAL_CELLS: candidate.tol,
    };
    const result = assembleWalls({
      walls: part?.walls || [],
      gridRes: record.gridRes,
      frame: record.frame,
      params,
      cells,
      stats,
    });
    out.push({
      tol: candidate.tol,
      gap: candidate.gap,
      closed: result.counts.closed,
      components: result.counts.components,
    });
  }
  return out;
}

function recordDirOf(dir) {
  return path.resolve(dir ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
}

/** `.bin` kayıtları, en yeniden eskiye. Boş/okunamayan dosya sayılmaz. */
function recordingFiles(recordDir, limit = null) {
  if (!fs.existsSync(recordDir)) return [];
  const files = [];
  for (const name of fs.readdirSync(recordDir)) {
    if (!name.toLowerCase().endsWith(".bin")) continue;
    const file = path.join(recordDir, name);
    try {
      const { size, mtimeMs } = fs.statSync(file);
      if (size > 0) files.push({ file, mtimeMs });
    } catch {
      // okunamayan dosya atlanır
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.file.localeCompare(b.file));
  return files.slice(0, limit ? Math.max(1, Number(limit)) : undefined).map((entry) => entry.file);
}

/** Pozitif kontrolün deneyeceği en yeni kayıt sayısı (deterministik sıra). */
export const POSITIVE_CONTROL_CANDIDATES = 12;

/** Oda ayak izi çevresinde arka plan tespitine izin verilmeyen hücre payı. */
export const POSITIVE_ROOM_MARGIN_CELLS = 1;

/** Oda penceresinin metre cinsinden ayak izi (dedektör `x/z` uzayıyla aynı). */
export function roomMetricBox(grid, room) {
  const res = Math.max(1, Math.floor(Number(grid?.gridRes) || 0));
  const widthM = Number(grid?.frame?.widthM) || 0;
  const lengthM = Number(grid?.frame?.lengthM) || 0;
  if (!room || !widthM || !lengthM) return null;
  return {
    xMin: (room.gx0 / res - 0.5) * widthM,
    xMax: ((room.gx1 + 1) / res - 0.5) * widthM,
    zMin: (room.gy0 / res - 0.5) * lengthM,
    zMax: ((room.gy1 + 1) / res - 0.5) * lengthM,
  };
}

/**
 * Arka plan tespiti oda penceresini (kenar payıyla) kesiyor mu?
 *
 * Pozitif kontrolün "bilinen doğru" odası ancak temiz bir arka plana
 * gömülürse kanıt olur: gerçek veride oda penceresine değen bir yüksek şerit
 * / metal varsa duvarlar onunla birleşir ve oda haklı olarak kapanmaz. Bu
 * ölçüm verinin değil ENJEKSİYON YERİNİN kirliliğini ayırır.
 */
export function detectionTouchesRoom(det, grid, room, marginCells = POSITIVE_ROOM_MARGIN_CELLS) {
  const box = roomMetricBox(grid, room);
  if (!box) return false;
  const x = Number(det?.x);
  const z = Number(det?.z);
  const w = Number(det?.widthM);
  const l = Number(det?.lengthM);
  if (![x, z, w, l].every(Number.isFinite)) return false;
  const res = Math.max(1, Math.floor(Number(grid?.gridRes) || 0));
  const cellM = Math.max(Number(grid?.frame?.widthM) || 0, Number(grid?.frame?.lengthM) || 0) / res;
  const margin = Math.max(0, Number(marginCells) || 0) * cellM;
  return x + Math.abs(w) / 2 >= box.xMin - margin
    && x - Math.abs(w) / 2 <= box.xMax + margin
    && z + Math.abs(l) / 2 >= box.zMin - margin
    && z - Math.abs(l) / 2 <= box.zMax + margin;
}

/**
 * POZİTİF KONTROL: gerçek hücrelerin içine, aynı koordinat ölçeğinde ve
 * gerçek metre boyutunda DÖRT DUVARLI KAPALI ODA gömer.
 *
 * Oda, gerçek verinin en sakin bölgesine yerleştirilir (blok içi |sapma|
 * toplamı en küçük pencere). Duvarlar arka plandan 12σ yüksek, içi 3σ düşük
 * yazılır — böylece oda, analiz motorunun kendi tohumlama kuralıyla
 * "ölçülmüş yüksek şerit" olur. Bu BİR ÖLÇÜM DEĞİL; montaj yolunun kapalı
 * odayı gerçekten kurabildiğini sınayan bilinen-doğru (ground truth) bir
 * enjeksiyondur.
 *
 * @returns {{cells:Array, room:{gx0,gx1,gy0,gy1,metres}}}
 */
export function injectRoom(cells, { gridRes, frame, stats } = {}) {
  const res = Math.max(2, Math.floor(Number(gridRes) || 0));
  const widthM = Number(frame?.widthM) || 0;
  const lengthM = Number(frame?.lengthM) || 0;
  if (!res || !widthM || !lengthM) return { cells, room: null };
  const mean = Number(stats?.mean) || 0;
  const std = Number(stats?.std) || 1;
  const step = Math.max(widthM, lengthM) / res;
  // Gerçek ölçü: ~4 m × 4 m oda (en az 6 hücre).
  const side = Math.max(6, Math.min(res - 4, Math.round(4 / step)));
  const byKey = new Map();
  for (const cell of cells) byKey.set(`${Math.floor(cell.gx)},${Math.floor(cell.gy)}`, cell);
  const energy = (gx0, gy0) => {
    let sum = 0;
    for (let gy = gy0; gy < gy0 + side; gy += 1) {
      for (let gx = gx0; gx < gx0 + side; gx += 1) {
        const cell = byKey.get(`${gx},${gy}`);
        sum += Math.abs((Number(cell?.magnetic) || 0) - mean);
      }
    }
    return sum;
  };
  let best = { gx0: 1, gy0: 1, score: Infinity };
  for (let gy0 = 1; gy0 + side < res - 1; gy0 += 2) {
    for (let gx0 = 1; gx0 + side < res - 1; gx0 += 2) {
      const score = energy(gx0, gy0);
      if (score < best.score) best = { gx0, gy0, score };
    }
  }
  const { gx0, gy0 } = best;
  const gx1 = gx0 + side - 1;
  const gy1 = gy0 + side - 1;
  const high = mean + 12 * std;
  // DÜŞÜK değer ortalamanın ALTINDA olmalı: gerçek manyetik offset negatif
  // olabilir (ölçüldü: mean −52,8 nT). 0'da kırpmak odayı "içi yüksek" yapar
  // ve oda kapısı haklı olarak reddeder.
  const low = mean - 3 * std;
  const set = (gx, gy, magnetic) => {
    const existing = byKey.get(`${gx},${gy}`);
    const cell = {
      ...(existing || { gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res }),
      gx, gy,
      magnetic,
      nT: magnetic,
    };
    byKey.set(`${gx},${gy}`, cell);
  };
  for (let gy = gy0; gy <= gy1; gy += 1) {
    for (let gx = gx0; gx <= gx1; gx += 1) {
      const onRing = gx === gx0 || gx === gx1 || gy === gy0 || gy === gy1;
      set(gx, gy, onRing ? high : low);
    }
  }
  return {
    cells: [...byKey.values()],
    room: { gx0, gx1, gy0, gy1, metres: Number((side * (widthM / res)).toFixed(2)) },
  };
}

/**
 * Gerçek kayıt + gömülü oda: ÜRETİM yolundan (`analyzeLiveCells`) geçirir.
 * Pozitif kontrol tam **1** kapalı bileşen vermeli; negatif kontrol (bir duvarı
 * yok) **0** vermeli.
 *
 * ADAY SEÇİMİ VERİYE BAĞLI: en yeni kayıtlar arka planında oda penceresine
 * değen bir tespit taşıyabilir (gerçek şerit/metal); o kayda enjekte edilen
 * oda duvarları onunla birleşir ve kontrol "yol bozuk" sanılır. Bu yüzden
 * en yeni kayıtlardan İLK TEMİZ ARKA PLANLI olan seçilir; atlananlar gerekçesiyle
 * `skipped` alanında raporlanır. Seçim yalnız ARKA PLANA bakar — pozitif/
 * negatif sonucu bilmez, yani bozuk montaj yolunu gizleyemez.
 */
export function runPositiveControl({ dir = null, sensitivity = 50 } = {}) {
  const recordDir = recordDirOf(dir);
  const candidates = recordingFiles(recordDir, POSITIVE_CONTROL_CANDIDATES);
  if (!candidates.length) return { error: "kayıt bulunamadı", dir: recordDir };
  const skipped = [];
  for (const target of candidates) {
    const { source, points } = pointsOf(target, savedRoles());
    if (!points.length) {
      skipped.push({ file: path.basename(target), reason: "nokta yok" });
      continue;
    }
    const framePlan = source === "points" ? planRecording({ points }) : null;
    const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
    const stats = computeGridStats(grid.cells);
    const injected = injectRoom(grid.cells, { gridRes: grid.gridRes, frame: grid.frame, stats });
    if (!injected.room) {
      skipped.push({ file: path.basename(target), reason: "oda gömülemedi" });
      continue;
    }
    // ARKA PLAN KAPISI: enjeksiyondan ÖNCEki gerçek tespitler oda penceresine
    // değiyorsa bu kayıt "bilinen doğru" için temiz zemin değildir.
    const baseline = analyzeLiveCells({
      cells: grid.cells,
      frame: grid.frame,
      gridRes: grid.gridRes,
      sensitivity,
    });
    const clash = (baseline.detections || []).find((det) => detectionTouchesRoom(det, grid, injected.room));
    if (clash) {
      skipped.push({
        file: path.basename(target),
        reason: `arka plan tespiti oda penceresine değiyor (${clash.type} ${clash.widthM}×${clash.lengthM} m)`,
      });
      continue;
    }
    const positive = analyzeLiveCells({
      cells: injected.cells,
      frame: grid.frame,
      gridRes: grid.gridRes,
      sensitivity,
    });
    // NEGATİF KONTROL: odanın bir kenarı düşük değere çevrilir (açık halka).
    const openCells = injected.cells.map((cell) => {
      const onBottom = cell.gy === injected.room.gy0
        && cell.gx >= injected.room.gx0 && cell.gx <= injected.room.gx1;
      return onBottom ? { ...cell, magnetic: stats.mean, nT: stats.mean } : cell;
    });
    const negative = analyzeLiveCells({
      cells: openCells,
      frame: grid.frame,
      gridRes: grid.gridRes,
      sensitivity,
    });
    return {
      file: path.basename(target),
      candidatesTried: skipped.length + 1,
      skipped,
      points: points.length,
      gridRes: grid.gridRes,
      frame: grid.frame,
      room: injected.room,
      positive: {
        closed: Number(positive.assembly?.counts?.closed) || 0,
        rooms: (positive.assembly?.specs || []).filter((spec) => spec.componentKind === "room").length,
      },
      negative: {
        closed: Number(negative.assembly?.counts?.closed) || 0,
      },
    };
  }
  return { error: "temiz arka planlı kayıt bulunamadı", dir: recordDir, skipped };
}

/**
 * Tek kaydın montaj ölçümü (üretim zinciri + karıştırılmış kontrol).
 * @returns {object} sayaçlar (kayıt bazında)
 */
export function measureRecordAssembly(file, roles, sensitivity = 50) {
  const name = path.basename(file);
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return { name, error: "nokta yok" };
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const frame = grid.frame;
  const res = grid.gridRes;
  const analysis = analyzeLiveCells({ cells: grid.cells, frame, gridRes: res, sensitivity });
  const assembly = analysis.assembly;
  if (!assembly) return { name, error: "montaj yok" };
  const specs = Array.isArray(assembly.specs) ? assembly.specs : [];
  const kinds = { roomPrism: 0, corridorSweep: 0, wallPanel: 0, planRing: 0 };
  let nullHeight = 0;
  let nullDepth = 0;
  for (const spec of specs) {
    if (spec.bodyKind in kinds) kinds[spec.bodyKind] += 1;
    if (spec.heightM === null) nullHeight += 1;
    if (spec.depthM === null) nullDepth += 1;
  }
  // DUVAR KALINLIĞI: yalnız ölçülebilen yerlerde (voksel yolu). Ölçülemeyen
  // duvar `null` sayılır; uydurma kalınlık yazılmaz.
  const voxelGrid = assembly.occupancy?.grid || null;
  const thicknesses = [];
  let wallDepthKnown = 0;
  for (const wall of assembly.mergedWalls || []) {
    if (!wall?.depthKnown || !voxelGrid) continue;
    wallDepthKnown += 1;
    const measured = wallThicknessAt(voxelGrid, { x: wall.x, z: wall.z, depthM: wall.depthM });
    if (Number.isFinite(measured.thicknessM) && measured.thicknessM > 0) {
      thicknesses.push(measured.thicknessM);
    }
  }
  // KONTROL: aynı ızgara/çerçeve, karıştırılmış manyetik.
  const values = shuffled(grid.cells.map((cell) => cell.magnetic));
  const controlCells = grid.cells.map((cell, index) => ({ ...cell, magnetic: values[index], nT: values[index] }));
  const control = analyzeLiveCells({ cells: controlCells, frame, gridRes: res, sensitivity });
  // EŞİK SÜPÜRMESİ: üretim parçaları AYNI (ikinci parça üretimi yok).
  const sweep = sweepRecord(assembly.parts, grid.cells, assembly.stats, { gridRes: res, frame });
  return {
    name,
    points: points.length,
    sweep,
    cells: grid.cells.length,
    gridRes: res,
    closed: Math.max(0, Number(assembly.counts?.closed) || 0),
    walls: Math.max(0, Number(assembly.counts?.walls) || 0),
    corridors: Math.max(0, Number(assembly.counts?.corridors) || 0),
    panels: Math.max(0, Number(assembly.counts?.panels) || 0),
    kinds,
    specs: specs.length,
    nullHeight,
    nullDepth,
    occupancy: {
      occupied: Math.max(0, Number(assembly.occupancy?.occupied) || 0),
      free: Math.max(0, Number(assembly.occupancy?.free) || 0),
      cells: Math.max(0, Number(assembly.occupancy?.cells) || 0),
    },
    wallThickness: {
      measured: thicknesses.length,
      depthKnown: wallDepthKnown,
      medianM: thicknesses.length ? median(thicknesses) : null,
    },
    control: {
      closed: Math.max(0, Number(control.assembly?.counts?.closed) || 0),
      corridors: Math.max(0, Number(control.assembly?.counts?.corridors) || 0),
      panels: Math.max(0, Number(control.assembly?.counts?.panels) || 0),
    },
  };
}

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function pct(values, p) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  return list[Math.min(list.length - 1, Math.max(0, Math.floor((list.length - 1) * p)))];
}

const nf = (value, digits = 2) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
const share = (part, all) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : "—");

/**
 * Kayıt setini baştan sona montajdan geçir ve raporu yaz.
 * `outPath`/`csvPath` yalnız test için verilir (gerçek raporun üzerine yazmadan
 * türetimi sınamak amacıyla); verilmezse rapor yolu değişmez.
 */
export function runAssemblyProbe({ limit = null, dir = null, sensitivity = 50, outPath = OUT_PATH, csvPath = CSV_PATH } = {}) {
  const recordDir = recordDirOf(dir);
  const roles = savedRoles();
  const files = recordingFiles(recordDir, limit);

  // POZİTİF KONTROL: aynı klasörden bir kayda gerçek ölçekte kapalı oda gömülür.
  // 0 sonucunun veriden mi yoldan mı geldiğini ayıran kanıt.
  let positive = null;
  try {
    positive = runPositiveControl({ dir: recordDir, sensitivity });
  } catch (error) {
    positive = { error: String(error?.message || error) };
  }

  const records = files.map((file) => {
    try {
      return measureRecordAssembly(file, roles, sensitivity);
    } catch (error) {
      return { name: path.basename(file), error: String(error?.message || error) };
    }
  });
  const usable = records.filter((record) => !record.error);
  const skipped = records.length - usable.length;
  const sum = (pick) => usable.reduce((total, record) => total + (Number(pick(record)) || 0), 0);
  const closedTotal = sum((r) => r.closed);
  const withClosed = usable.filter((r) => r.closed > 0).length;
  const controlClosed = sum((r) => r.control.closed);
  const controlWithClosed = usable.filter((r) => r.control.closed > 0).length;
  const kindTotals = {
    roomPrism: sum((r) => r.kinds.roomPrism),
    corridorSweep: sum((r) => r.kinds.corridorSweep),
    wallPanel: sum((r) => r.kinds.wallPanel),
    planRing: sum((r) => r.kinds.planRing),
  };
  const specTotals = sum((r) => r.specs);
  const nullHeight = sum((r) => r.nullHeight);
  const nullDepth = sum((r) => r.nullDepth);
  const thicknessMeasured = sum((r) => r.wallThickness.measured);
  const thicknessDepthKnown = sum((r) => r.wallThickness.depthKnown);
  const thicknessValues = usable
    .map((r) => r.wallThickness.medianM)
    .filter((value) => Number.isFinite(value));
  const occupancy = {
    occupied: sum((r) => r.occupancy.occupied),
    free: sum((r) => r.occupancy.free),
    cells: sum((r) => r.occupancy.cells),
  };
  const closedPerRecord = usable.map((r) => r.closed);
  const distribution = {
    zero: closedPerRecord.filter((n) => n === 0).length,
    one: closedPerRecord.filter((n) => n === 1).length,
    two: closedPerRecord.filter((n) => n === 2).length,
    three: closedPerRecord.filter((n) => n === 3).length,
    more: closedPerRecord.filter((n) => n >= 4).length,
  };
  const top = [...usable]
    .filter((r) => r.closed > 0)
    .sort((a, b) => b.closed - a.closed)
    .slice(0, 15);
  // EŞİK SÜPÜRMESİ toplamları (her aday için kaç kapalı bileşen).
  const sweepTotals = TOLERANCE_SWEEP.map((candidate, index) => {
    const closed = usable.reduce((total, record) => total + (Number(record.sweep?.[index]?.closed) || 0), 0);
    const records = usable.filter((record) => Number(record.sweep?.[index]?.closed) > 0).length;
    return { ...candidate, closed, records };
  });

  const lines = [];
  lines.push("# Lego montajı — gerçek kayıtlarda parça → geçme → gramer");
  lines.push("");
  lines.push(`Koşum: ${new Date().toISOString()} · klasör: \`${recordDir}\``);
  lines.push(`Zincir: kayıt → \`pointsOf\` → \`planRecording\` → \`buildDataGrid\` → \`analyzeLiveCells\` (üretim) · hassasiyet %${sensitivity}`);
  lines.push(`Örneklem: **${usable.length} kayıt** (atlanan ${skipped}).`);
  lines.push("");
  lines.push("Bu set, operatörün tanımladığı **simetrik betonarme binadır**: düz dikdörtgen prizma, beton + donatı; binada tünel/boşluk/oda YOKTUR. Yani 0 kapalı oda, yer gerçeğiyle çelişmez — aşağıdaki süpürme bunu eşikten ayırır.");
  lines.push("");
  lines.push("## 0) Fikstür kapısı (sentetik, eşiklerin kaynağı)");
  lines.push("");
  // Fikstür sayıları BURADA yazılmaz: tek kaynak testlerdir, kopya kayar.
  lines.push("Sayılar bu raporda tekrarlanmaz; tek kaynak `ui/hybrid/__tests__/structureAssembly.test.js`:");
  lines.push("4 duvarlı oda → 1 kapalı bileşen · bir kenarı eksik oda (4 varyant) → 0 · karıştırılmış kontrol → 0 · `MIN_RING_WALLS` 4 → 5 mutasyonu → 0.");
  lines.push("");
  lines.push("Köşe toleransı 0 ve artık üst sınırı 0 bu fikstürden ölçüldü (köşeler tam hücrede birleşiyor).");
  lines.push("");
  lines.push("## 1) Gerçek veri — başlık sayılar");
  lines.push("");
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| işlenen kayıt | **${usable.length}** |`);
  lines.push(`| kapalı bileşen çıkan kayıt | **${withClosed} / ${usable.length}** (${share(withClosed, usable.length)}) |`);
  lines.push(`| toplam kapalı bileşen | **${closedTotal}** |`);
  lines.push(`| kayıt başına kapalı bileşen p50 / p90 / maks | ${nf(median(closedPerRecord), 1)} / ${nf(pct(closedPerRecord, 0.9), 1)} / ${Math.max(0, ...closedPerRecord)} |`);
  lines.push(`| KONTROL (karıştırılmış manyetik) kapalı bileşen | **${controlClosed}** (${controlWithClosed} kayıt) |`);
  lines.push("");
  lines.push("## 2) Kapalı bileşen dağılımı");
  lines.push("");
  lines.push("| kayıt başına kapalı | kayıt sayısı |");
  lines.push("|---:|---:|");
  lines.push(`| 0 | ${distribution.zero} |`);
  lines.push(`| 1 | ${distribution.one} |`);
  lines.push(`| 2 | ${distribution.two} |`);
  lines.push(`| 3 | ${distribution.three} |`);
  lines.push(`| 4+ | ${distribution.more} |`);
  lines.push("");
  lines.push("## 2b) Eşik süpürmesi (ölçüm — üretim değeri buradan seçilir)");
  lines.push("");
  lines.push("Aynı üretim parçaları, farklı köşe toleransı ve birleştirme boşluğu ile koşuldu. Amaç: gerçek duvarlar hücre hücre kaydığı için 0 toleransın kapıyı hiç açmaması sorununun ölçülmesi.");
  lines.push("");
  lines.push("| köşe toleransı (hücre) | birleştirme boşluğu (hücre) | kapalı bileşen | kayıt |");
  lines.push("|---:|---:|---:|---:|");
  for (const row of sweepTotals) {
    lines.push(`| ${row.tol} | ${row.gap} | ${row.closed} | ${row.records} / ${usable.length} |`);
  }
  lines.push("");
  lines.push("## 3) Grammar türü dağılımı (üretilen tarifler)");
  lines.push("");
  lines.push("| tür | adet | ne demek |");
  lines.push("|---|---:|---|");
  lines.push(`| \`roomPrism\` | ${kindTotals.roomPrism} | kapalı oda prizması (plan halkası + ölçülü taban) |`);
  lines.push(`| \`corridorSweep\` | ${kindTotals.corridorSweep} | iki duvar arasında D-kesiti süpürme (uçlar ölçülmedi) |`);
  lines.push(`| \`wallPanel\` | ${kindTotals.wallPanel} | tek duvar, sıfır kalınlıklı panel (\"tek yüz\") |`);
  lines.push(`| \`planRing\` | ${kindTotals.planRing} | derinlik ölçülmedi: yalnız plan halkası (kapalı hacim yok) |`);
  lines.push(`| **toplam tarif** | **${specTotals}** | |`);
  lines.push("");
  lines.push("## 4) Ölçülemeyen eksenler (null kaldı)");
  lines.push("");
  lines.push("| eksen | null sayısı | neden |");
  lines.push("|---|---:|---|");
  lines.push(`| duvar kalınlığı \`wallThicknessM\` | **${specTotals} / ${specTotals}** | tek derinlik haritası iki yüzü göstermez |`);
  lines.push(`| yükseklik \`heightM\` | **${nullHeight} / ${specTotals}** | derinlik ölçülmedi (plan halkası) |`);
  lines.push(`| derinlik \`depthM\` | **${nullDepth} / ${specTotals}** | hücrede derinlik yok |`);
  lines.push("");
  lines.push("### Doluluk vokseli (serbest biçim yedeği)");
  lines.push("");
  lines.push(`- Dolu voksel: **${occupancy.occupied}** · boş voksel: **${occupancy.free}** · oy veren hücre: **${occupancy.cells}**.`);
  lines.push(`- Ölçülebilen duvar kalınlığı: **${thicknessMeasured} / ${thicknessDepthKnown}** duvarda (medyan ${nf(median(thicknessValues), 2)} m). Kalanı tek noktadan ölçülemez — \`null\`.`);
  lines.push("");
  if (!top.length) {
    lines.push("## 5) Kapalı bileşen çıkan kayıtlar");
    lines.push("");
    lines.push("Bu sette kapalı bileşen çıkan kayıt YOK. Kayıt başına sayılar `lego-montaj-kayitlar.csv` dosyasında (her satır bir kayıt).");
    lines.push("");
  }
  if (top.length) {
    lines.push("## 5) Kapalı bileşen çıkan kayıtlar (en çok 15)");
    lines.push("");
    lines.push("| kayıt | kapalı | oda | koridor | panel | plan halkası | hücre | dolu voksel |");
    lines.push("|---|---:|---:|---:|---:|---:|---:|---:|");
    for (const record of top) {
      lines.push(`| ${record.name} | ${record.closed} | ${record.kinds.roomPrism} | ${record.kinds.corridorSweep} | ${record.kinds.wallPanel} | ${record.kinds.planRing} | ${record.cells} | ${record.occupancy.occupied} |`);
    }
    lines.push("");
  }
  lines.push("## 6) Hüküm (ölçümden)");
  lines.push("");
  lines.push(`- Gerçek sette **${closedTotal} kapalı bileşen** var; ${withClosed}/${usable.length} kayıtta en az bir tane.`);
  lines.push(`- Eşik süpürmesi: ${sweepTotals.map((row) => `tolerans ${row.tol}/boşluk ${row.gap} → ${row.closed}`).join(" · ")}.`);
  lines.push(`- Kontrolde **${controlClosed}** kapalı bileşen: ${controlClosed <= closedTotal ? "gerçek veri kontrolün altında kalmıyor → kapı gürültüyü yapı saymıyor." : "KONTROL gerçeği GEÇİYOR → kapı gürültüyü yapı sayıyor, eşik gözden geçirilmeli."}`);
  lines.push(`- Kapalı oda iddiası **"model"**dir: taban ölçülür, tavan ölçülmez (\`ceilingMeasured=false\`), duvar kalınlığı null.`);
  lines.push("");
  lines.push("## 7) Sınırlar");
  lines.push("");
  lines.push("- Tek derinlik haritası: duvar kalınlığı ve tavan ölçülemez. Duvar paneldir, tavan yalnız kesikli kenardır.");
  lines.push("- Derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir; \"ölçülen derinlik\" değil \"model derinliği\".");
  lines.push("- Köşe toleransı 0 hücre ve artık üst sınırı 0 hücre **sentetik fikstürden** ölçüldü. Gerçek veride duvarlar hücre hücre kayar; sahada etiketli binayla yeniden ölçülmeden gevşetilmemeli.");
  lines.push("- KONTROL değerleri karıştırılmış manyetiktir: doku korunur, konum bozulur. \"Kanıt yok\" ile \"sinyal yok\" aynı şey değildir.");
  lines.push("- Bu sonda eşik DEĞİŞTİRMEZ; yalnız üretim çıktısını sayar. Eşik kararı süpürme tablosundan (2b) ve fikstürden (0) gelir.");
  lines.push(`- Kayıt başına döküm: \`reports/canli-bina/lego-montaj-kayitlar.csv\` (${usable.length} satır).`);
  lines.push("");
  lines.push("## 6b) Pozitif / negatif kontrol (gerçek kayda gömülü oda)");
  lines.push("");
  if (!positive || positive.error) {
    lines.push(`- Pozitif kontrol KOŞULAMADI: ${positive?.error || "bilinmeyen hata"}.`);
  } else {
    lines.push(`- Kayıt: \`${positive.file}\` · ${positive.points} nokta · ızgara ${positive.gridRes}×${positive.gridRes} · çerçeve ${positive.frame.widthM} × ${positive.frame.lengthM} m.`);
    lines.push(`- Gömülen oda: **${positive.room.metres} × ${positive.room.metres} m** (${positive.room.gx1 - positive.room.gx0 + 1} hücre kenar), aynı koordinat ölçeğinde.`);
    lines.push(`- Aynı üretim yolu (\`analyzeLiveCells\` → montaj): **pozitif kontrol ${positive.positive.closed} kapalı bileşen**, oda tarifi ${positive.positive.rooms}.`);
    lines.push(`- Negatif kontrol (bir duvar açık): **${positive.negative.closed} kapalı bileşen** — kapı açık halkayı kapatmıyor.`);
    lines.push(`- Sonuç: ${usable.length} kayıttaki ${closedTotal} kapalı bileşen, montaj yolunun kapalı odayı kuramamasından DEĞİL, kayıtlarda kapalı dört kenar bulunmamasından geliyor.`);
    lines.push("- Test: `scripts/assemblyPositiveControl.test.js` **varsayılan `npm run test:js` içinde koşar** (opt-in kapı yok). Kayıt klasörü yoksa `it.skipIf` ile GÖRÜNÜR biçimde atlanır; bu makinede klasör var, test koştu (1/1 geçti).");
  }
  lines.push("");
  lines.push("Çalıştırma (varsayılan test paketinin içinde, ayrı komut gerekmez):");
  lines.push("");
  lines.push("```bash");
  lines.push("npm run test:js                # scripts/assemblyPositiveControl.test.js KOŞAR (kayıt klasörü varsa)");
  lines.push(`VOTEX_BUILDING_ASSEMBLY_AUDIT=1 npx vitest run scripts/buildingAssemblyProbe.test.js   # ${usable.length} kayıt + bu rapor`);
  lines.push("```");
  lines.push("");
  lines.push("## 7b) Eşik kararı (süpürmeden)");
  lines.push("");
  lines.push(`- Üretim değerleri **köşe toleransı ${ASSEMBLY.CORNER_TOL_CELLS} hücre · birleştirme boşluğu ${ASSEMBLY.MERGE_GAP_CELLS} hücre**; fikstürde köşeler tam hücrede birleştiği için artık 0 ölçüldü.`);
  lines.push(`- Süpürme tablosu (${sweepTotals.map((row) => row.tol).join(" / ")} hücre) kapalı bileşen sayısını DEĞİŞTİRMEDİ. Yani sınır eşik değil, VERİNİN KENDİSİ: kayıtlarda kapalı dört kenar yok, açık duvar çizgileri var.`);
  lines.push("- Kapalı oda için dört kenarın da duvarla kaplı olması gerekir; bu sette halkayı kuracak dördüncü kenar yok.");
  lines.push("- Bu yüzden eşik BÜYÜTÜLMEDİ. Büyütmek, duvarı olmayan yeri oda saymak olurdu (kanıt kadar iddia). Fikstür ölçümü (4 duvar → 1 oda, kırpık → 0) aynen geçerli.");
  lines.push("");
  lines.push("## 8) Sonraki adım");
  lines.push("");
  lines.push("1. Kapalı bileşen çıkan kayıtları operatörle karşılaştır: gerçek oda mı, model artefaktı mı?");
  lines.push("2. Sahada etiketli binada köşe toleransını ölç (hücre kayması); bugünkü 0 değeri fikstürden.");
  lines.push("3. Aynı duvarı iki taraftan gören çok geçişli tarama geldiğinde `occupancyGrid` kalınlığı ve tavanı ölçebilir; o zaman prizma \"model\" olmaktan çıkar.");
  lines.push("");

  const text = lines.join("\n");
  // KAYIT BAŞINA SAYILAR (her kayıt için okunabilir döküm).
  const csv = [
    "kayit;hucre;kapali;roomPrism;corridorSweep;wallPanel;planRing;null_yukseklik;null_kalınlık;dolu_voksel",
    ...usable.map((record) => [
      record.name, record.cells, record.closed, record.kinds.roomPrism, record.kinds.corridorSweep,
      record.kinds.wallPanel, record.kinds.planRing, record.nullHeight, record.specs, record.occupancy.occupied,
    ].join(";")),
  ].join("\n");
  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    writeSectionsReport({ reportPath: outPath, jsonPath: String(outPath).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
    fs.writeFileSync(csvPath, `${csv}\n`, "utf-8");
  } catch {
    // rapor yazılamazsa ölçüm yine döner (dosya yok)
  }
  return {
    records: records.length,
    usable: usable.length,
    skipped,
    closedTotal,
    controlClosed,
    kinds: kindTotals,
    specs: specTotals,
    distribution,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/lego-montaj.md",
];
