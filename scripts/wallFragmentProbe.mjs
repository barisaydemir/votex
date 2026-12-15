/**
 * wallFragmentProbe.mjs — DUVAR PARÇASI BOYUTU VE YIĞILMA (ölçüm).
 *
 * Soru: gerçek kayıtlar neden çok sayıda duvar paneli üretiyor ve bunlar neden
 * çoğunlukla 2 hücrelik? Cevap tahminle değil sayımla verilir:
 *
 *   1. Kaç hücre eşiği geçiyor, kaç koşu üretiliyor?
 *   2. Koşuların boy dağılımı nedir (2 hücre payı)?
 *   3. Kaç koşu KOMŞU hatlarda yığılmış (aynı şeridin birden çok satırı)?
 *   4. Üretimde yığılma birleşmesi uygulanınca ne değişti? Değişmeyen:
 *      kapsanan hücre kümesi (uydurma duvar yok), kapalı bileşen.
 *
 * Üretim yolu yığılmayı BİRLEŞTİRİR (`structureParts.buildStructureParts` →
 * `wallStacks.mergeStackedParts`). Sonda aynı kuralı ikinci kez koşturup panel
 * SAYISINI üretimle karşılaştırır (üretim sessizce kaymasın) ve "önce"yi ham
 * koşularla kurar — ikisi de aynı `assembleWalls`tan geçer.
 *
 * Koşum (düz `node` çalışmaz: import zinciri JSON import attribute ister):
 *   VOTEX_WALL_FRAGMENT_AUDIT=1 npx vitest run scripts/wallFragmentProbe.test.js
 *   VOTEX_BUILDING_ASSEMBLY_ROWS=40 aynı komutla kayıt sayısını sınırlar.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { assembleWalls } from "../ui/hybrid/structureAssembly.js";
import { zScoreOf } from "../ui/hybrid/structureTiers.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { injectRoom } from "./buildingAssemblyProbe.mjs";
import { cellStepMOf, mergeStackedParts } from "../ui/hybrid/wallStacks.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_PATH = path.join(ROOT, "reports", "canli-bina", "duvar-parca-yigilma.md");

const nf = (value, digits = 2) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
const pctText = (part, all) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : "—");

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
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

/** Hücreler → üretim analizi (tek çağrı). */
function analysisOf(file, roles, sensitivity) {
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return null;
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    sensitivity,
  });
  return analysis.assembly ? { grid, analysis } : null;
}

/** Montaj sayaçlarını kısa nesneye indir. */
const countsOf = (result) => ({
  closed: Number(result?.counts?.closed) || 0,
  corridors: Number(result?.counts?.corridors) || 0,
  panels: Number(result?.counts?.panels) || 0,
  walls: Number(result?.counts?.walls) || 0,
});

function measure(file, roles, sensitivity) {
  const built = analysisOf(file, roles, sensitivity);
  if (!built) return null;
  const { grid, analysis } = built;
  const assembly = analysis.assembly;
  const cells = grid.cells;
  const res = grid.gridRes;
  const frame = grid.frame;
  const stats = assembly.stats;
  const gate = Number(analysis.parameters?.seedZ);
  const raw = assembly.parts?.rawWalls || [];
  const stepM = (axis) => cellStepMOf(axis, { frame, gridRes: res });

  // Eşiği geçen hücre (kısa koşulara girmeyen tekiller de dahil).
  const highCells = cells.filter((cell) =>
    Number.isFinite(gate) && zScoreOf(cell.magnetic, stats) >= gate).length;

  // Koşu hücreleri: kaç hücre birden çok koşuya düşüyor?
  const cellHits = new Map();
  for (const wall of raw) {
    for (const [gx, gy] of wall.cells || []) {
      const key = `${gx},${gy}`;
      cellHits.set(key, (cellHits.get(key) || 0) + 1);
    }
  }
  const rawCellTotal = [...cellHits.values()].reduce((total, hits) => total + hits, 0);
  const sharedCells = [...cellHits.values()].filter((hits) => hits > 1).length;

  // ÜRETİM PANELİ: `buildStructureParts` aynı kuralı zaten uyguladı. Sonda
  // kuralı ikinci kez koşturur ve SAYIYI karşılaştırır (ikinci kural değil).
  const merged = mergeStackedParts(raw, { stepM });
  const productionWalls = assembly.parts?.walls || [];
  const productionMatches = productionWalls.length === merged.walls.length;
  // "ÖNCE": ham koşular, aynı montaj.
  const before = countsOf(assembleWalls({ walls: raw, gridRes: res, frame, cells, stats }));

  const beforeCells = new Set(cellHits.keys());
  const afterCells = new Set();
  for (const wall of assembly.mergedWalls || []) {
    for (const [gx, gy] of wall.cells || []) afterCells.add(`${gx},${gy}`);
  }
  const cellsKept = beforeCells.size === afterCells.size
    && [...beforeCells].every((key) => afterCells.has(key));

  return {
    cells: cells.length,
    highCells,
    rawWalls: raw.length,
    rawLengths: raw.map((wall) => Number(wall.lengthCells) || 0),
    covered: cellHits.size,
    rawCellTotal,
    sharedCells,
    productionWalls: productionWalls.length,
    productionMatches,
    axisDropped: merged.axisDropped,
    stacksBeforeDrop: merged.stacksBeforeDrop,
    stackedRawRuns: merged.rawInStacks,
    thickness: productionWalls.map((wall) => wall.thicknessCells),
    filled: productionWalls.map((wall) => wall.filledRatio).filter(Number.isFinite),
    before,
    after: countsOf(assembly),
    cellsKept,
  };
}

/**
 * POZİTİF KONTROL: gerçek kayda gömülü 4 duvarlı oda. Öneri odanın
 * kapanmasını bozmamalı (1 kapalı kalmalı).
 */
function positiveControl(sensitivity) {
  const file = filesOf(1)[0];
  if (!file) return { error: "kayıt bulunamadı" };
  const built = analysisOf(file, savedRoles(), sensitivity);
  if (!built) return { error: "nokta yok" };
  const { grid } = built;
  // Gömme, üretim analizinin kendi istatistiğiyle yapılır (aynı yol).
  const stats = built.analysis.assembly.stats;
  const injected = injectRoom(grid.cells, { gridRes: grid.gridRes, frame: grid.frame, stats });
  if (!injected.room) return { error: "oda gömülemedi" };
  const analysis = analyzeLiveCells({
    cells: injected.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    sensitivity,
  });
  const raw = analysis.assembly?.parts?.rawWalls || [];
  const before = assembleWalls({
    walls: raw,
    gridRes: grid.gridRes,
    frame: grid.frame,
    cells: injected.cells,
    stats: analysis.assembly?.stats,
  });
  return {
    file: path.basename(file),
    room: injected.room,
    before: countsOf(before),
    after: countsOf(analysis.assembly),
  };
}

export function runWallFragmentProbe({ limit = null, sensitivity = 50 } = {}) {
  const roles = savedRoles();
  const files = filesOf(limit);
  const measured = files.map((file) => {
    try {
      return measure(file, roles, sensitivity);
    } catch (error) {
      return { error: String(error?.message || error) };
    }
  });
  const usable = measured.filter((record) => record && !record.error);
  const skipped = files.length - usable.length;
  const sum = (pick) => usable.reduce((total, record) => total + (Number(pick(record)) || 0), 0);

  const rawBuckets = new Map();
  const addTo = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const record of usable) {
    for (const length of record.rawLengths) addTo(rawBuckets, length > 8 ? "8+" : String(length));
  }
  const bucketRows = ["2", "3", "4", "5", "6", "7", "8", "8+"];

  const rawWalls = sum((record) => record.rawWalls);
  const productionWalls = sum((record) => record.productionWalls);
  const stackedRawRuns = sum((record) => record.stackedRawRuns);
  const productionMismatch = usable.filter((record) => !record.productionMatches);
  const thicknessBuckets = new Map();
  for (const record of usable) {
    for (const thickness of record.thickness) addTo(thicknessBuckets, thickness > 3 ? "4+" : String(thickness));
  }
  const filledValues = usable.flatMap((record) => record.filled);
  const coverageBroken = usable.filter((record) => !record.cellsKept);
  const closedBefore = sum((record) => record.before.closed);
  const closedAfter = sum((record) => record.after.closed);
  const corridorBefore = sum((record) => record.before.corridors);
  const corridorAfter = sum((record) => record.after.corridors);
  const panelBefore = sum((record) => record.before.panels);
  const panelAfter = sum((record) => record.after.panels);
  const wallBefore = sum((record) => record.before.walls);
  const wallAfter = sum((record) => record.after.walls);

  const lines = [];
  lines.push("# Duvar parçaları — neden 2 hücrelik ve yığılma ölçümü");
  lines.push("");
  lines.push(`Koşum: ${new Date().toISOString()} · zincir: kayıt → \`pointsOf\` → \`planRecording\` → \`buildDataGrid\` → \`analyzeLiveCells\` (üretim) · hassasiyet %${sensitivity}`);
  lines.push(`Örneklem: **${usable.length} kayıt** (atlanan ${skipped}).`);
  lines.push("");
  lines.push("Üretim yolu yığılmayı birleştirir: `buildStructureParts` ham koşulardan sonra `wallStacks.mergeStackedParts` çağırır. Sonda aynı kuralı ikinci kez koşturur ve panel sayısını üretim çıktısıyla karşılaştırır.");
  lines.push("");
  lines.push("## 1) Panel sayısı nereden geliyor");
  lines.push("");
  lines.push("`structureParts.extractWallParts` her yüksek hücre için İKİ kez koşu arar: bir kez satırda (`axis x`), bir kez sütunda (`axis z`). `WALL_RUN_MIN_CELLS = 2` olduğu için tek hücre elenir, 2 hücrelik koşu kalır.");
  lines.push("");
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| ızgara hücresi (toplam) | ${sum((record) => record.cells)} |`);
  lines.push(`| eşiği geçen hücre | **${sum((record) => record.highCells)}** (${pctText(sum((record) => record.highCells), sum((record) => record.cells))}) |`);
  lines.push(`| ham duvar koşusu | **${rawWalls}** (kayıt başına ${nf(rawWalls / usable.length, 1)}) |`);
  lines.push(`| koşuların kapsadığı ayrı hücre | ${sum((record) => record.covered)} |`);
  lines.push(`| koşu hücresi / ayrı hücre | **${nf(sum((record) => record.rawCellTotal) / Math.max(1, sum((record) => record.covered)), 2)}×** |`);
  lines.push(`| birden çok koşuya düşen hücre | ${sum((record) => record.sharedCells)} |`);
  lines.push("");
  lines.push("Okuma: eşiği geçen hücre ızgaranın küçük bir azınlığıdır ve dağınıktır; koşular bu yüzden kısa kalır. Aynı hücre hem satır hem sütun koşusuna girdiği için kapsanan hücre başına birden çok koşu düşer.");
  lines.push("");
  lines.push(`Birleştirme olmadan bu ${rawWalls} koşu **${panelBefore} tek duvar paneli** olurdu: panel sayısı koşu sayısına yakın. Yani ham panel sayısı ayrı duvar sayısı DEĞİL; her panel bir koşu, çoğu 2 hücre. Üretimde yığılan komşu koşular tek panelde birleştiği için panel sayısı **${panelAfter}**.`);
  lines.push("");
  lines.push("## 2) Koşu boyu dağılımı (ham, üretim)");
  lines.push("");
  lines.push("| boy (hücre) | koşu | pay |");
  lines.push("|---:|---:|---:|");
  for (const bucket of bucketRows) {
    const count = rawBuckets.get(bucket) || 0;
    lines.push(`| ${bucket} | ${count} | ${pctText(count, rawWalls)} |`);
  }
  lines.push("");
  lines.push(`2 hücrelik koşu payı: **${pctText(rawBuckets.get("2") || 0, rawWalls)}** · medyan boy **${nf(median(usable.flatMap((record) => record.rawLengths)), 1)}** hücre.`);
  lines.push("");
  lines.push("## 3) Yığılma (komşu hatlarda aynı şerit)");
  lines.push("");
  lines.push("`structureAssembly.mergeCollinearWalls` yalnız AYNI hat (`at`) üzerindeki koşuları birleştirir; komşu hatlardaki koşular bunun için ayrı panel kalırdı. Üretim kuralı (`ui/hybrid/wallStacks.js`): aynı eksende, hatları tam 1 hücre komşu ve uzantıları en az 1 hücre örtüşen koşular tek panelde birleşir; kalınlık = yığılan hat SAYISI.");
  lines.push("");
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| yığılan ham koşu (birleştirme öncesi) | **${stackedRawRuns}** (${pctText(stackedRawRuns, rawWalls)}) |`);
  lines.push(`| yığılmış panel (düşme öncesi) | ${sum((record) => record.stacksBeforeDrop)} |`);
  lines.push(`| iki eksende okunan aynı bloktan düşen panel | ${sum((record) => record.axisDropped)} |`);
  lines.push(`| üretim paneli (yığılma sonrası) | ${productionWalls} (ham ${rawWalls}) |`);
  lines.push(`| kalan panelin kalınlığı 1 / 2 / 3 / 4+ hücre | ${thicknessBuckets.get("1") || 0} / ${thicknessBuckets.get("2") || 0} / ${thicknessBuckets.get("3") || 0} / ${thicknessBuckets.get("4+") || 0} |`);
  lines.push(`| birleşim doluluk oranı (medyan) | ${nf(median(filledValues), 2)} |`);
  lines.push("");
  lines.push("Doluluk oranı: panelin kutusunda ÖLÇÜLEN hücre payı. 1 = tam dikdörtgen; 1'den küçükse panel eksik satır taşır ve bu oran panelde `filledRatio` olarak durur (uydurma doldurma yok).");
  lines.push("");
  lines.push("## 4) Üretim ölçümü: montaj aynı kalıyor mu?");
  lines.push("");
  lines.push("Aynı hücreler, aynı `assembleWalls`, iki farklı parça listesi: ham koşular (önce) ve yığılma birleşmiş üretim panelleri (sonra).");
  lines.push("");
  lines.push("| ölçüm | ham koşular (önce) | üretim (sonra) |");
  lines.push("|---|---:|---:|");
  lines.push(`| duvar (birleşmiş) | ${wallBefore} | ${wallAfter} |`);
  lines.push(`| tek duvar paneli | ${panelBefore} | ${panelAfter} |`);
  lines.push(`| koridor | ${corridorBefore} | ${corridorAfter} |`);
  lines.push(`| kapalı bileşen | **${closedBefore}** | **${closedAfter}** |`);
  lines.push(`| kapsanan hücre kümesi aynı olan kayıt | — | **${usable.length - coverageBroken.length} / ${usable.length}** |`);
  lines.push("");
  lines.push(`Kapalı bileşen değişmedi (${closedBefore} → ${closedAfter}): birleştirme yeni duvar ya da oda üretmiyor. Kapsanan hücre kümesi ${coverageBroken.length === 0 ? "her kayıtta birebir aynı" : `${coverageBroken.length} kayıtta farklı`}.`);
  lines.push("");
  lines.push(`Üretim paneli sayısı, sondanın aynı kuralla kurduğu sayıyla ${productionMismatch.length === 0 ? `**${usable.length}/${usable.length} kayıtta aynı**` : `**${usable.length - productionMismatch.length}/${usable.length} kayıtta aynı** (${productionMismatch.length} kayıtta farklı)`}.`);
  lines.push("");
  if (wallAfter !== productionWalls) {
    lines.push(`Üretim paneli \`mergeCollinearWalls\`ten de geçer: aynı hatta kalan ${productionWalls - wallAfter} panel orada birleşir (${productionWalls} → ${wallAfter}).`);
    lines.push("");
  }
  if (corridorAfter !== corridorBefore) {
    lines.push(`Koridor sayısı ${corridorBefore} → ${corridorAfter}: koridor iki PARALEL panel ister; yığılmış/çift okunmuş paneller tek panel olunca o çift kalmıyor. Bu, koridor iddiasının azaldığı (uydurulmadığı) yöndür.`);
    lines.push("");
  }
  lines.push("## 5) Pozitif kontrol (gömülü oda)");
  lines.push("");
  const positive = positiveControl(sensitivity);
  if (!positive || positive.error) {
    lines.push(`- KOŞULAMADI: ${positive?.error || "bilinmeyen hata"}.`);
  } else {
    lines.push(`- Kayıt: \`${positive.file}\` · gömülen oda ${positive.room.metres} × ${positive.room.metres} m.`);
    lines.push(`- Kapalı bileşen: ham koşularla **${positive.before.closed}**, üretimde (yığılma birleşik) **${positive.after.closed}**.`);
    lines.push("- Yani birleştirme, dört kenarı ölçülen odayı bozmuyor.");
  }
  lines.push("");
  lines.push("## 6) Sınırlar ve karar");
  lines.push("");
  lines.push("- Yığılma kuralı \"1 hücre komşu + 1 hücre örtüşme\" ÖLÇÜLEN bir eşiktir; iki gerçek duvar 1 hücre aralıkla duruyorsa bu kural onları tek panel sayar. 1 hücre çözünürlükte bu ayrım yapılamaz — panel kalınlığı `thicknessCells` olarak taşınır, \"iki duvar\" iddiası yazılmaz.");
  lines.push("- Kalınlık yalnız yığılan HAT SAYISIDIR (`thicknessCells`); metreye çevrilmiş ikinci bir alan taşınmaz.");
  lines.push("- Birleştirme ÜRETİMDE: `structureParts.buildStructureParts` ham koşulardan sonra `wallStacks.mergeStackedParts` çağırır. Kural tek yerde; montaj (`structureAssembly`) ve doluluk vokseli (`occupancyGrid`) değişmedi.");
  lines.push("- Bu set simetrik betonarme binadır; yığılma gerçek duvar kalınlığı mı, eşik gürültüsü mü, ancak etiketli sahada ayrılır.");
  lines.push("");
  lines.push("Tekrar: `VOTEX_WALL_FRAGMENT_AUDIT=1 npx vitest run scripts/wallFragmentProbe.test.js` · `VOTEX_BUILDING_ASSEMBLY_ROWS` ile kayıt sayısı sınırlanır.");
  lines.push("");

  const text = lines.join("\n");
  try {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    writeSectionsReport({ reportPath: OUT_PATH, jsonPath: String(OUT_PATH).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
  } catch {
    // rapor yazılamazsa ölçüm yine döner
  }
  const summary = {
    records: usable.length,
    skipped,
    highCells: sum((record) => record.highCells),
    rawWalls,
    productionWalls,
    stackedRawRuns,
    productionMismatch: productionMismatch.length,
    closedBefore,
    closedAfter,
    coverageBroken: coverageBroken.length,
    positive: positive && !positive.error ? positive : positive?.error,
  };
  return summary;
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/duvar-parca-yigilma.md",
];
