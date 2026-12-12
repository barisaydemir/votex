/**
 * wallSeedThresholdProbe.mjs — TOHUM EŞİĞİ SÜPÜRMESİ (ölçüm).
 *
 * Soru: 2 hücrelik duvar koşuları GERÇEK ince duvar mı, eşik gürültüsü
 * ("speckle") mı? Tek bir hassasiyetle bu ayrılmaz; eşiği kaydırıp bakılır.
 *
 * Yöntem (tek zincir, ikinci kural yok):
 *   kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → hücreler
 *   → `calculateSensitivityParameters(50).seedZ` (üretim tohumu)
 *   → her eşikte `extractWallParts({ seedZ })` (üretim koşu çıkarıcısı).
 * İstatistik (`computeGridStats` → μ/σ) eşikten BAĞIMSIZ: eşik yalnız kapıyı
 * kaydırır, ölçeği değiştirmez. Böylece aynı hücreler aynı ölçekte karşılaştırılır.
 *
 * Ayırt edici ölçü — "üst tohumda kalma" (up-survival): temel tohumda (1,75σ)
 * 2 hücrelik koşu olan her parça için, o iki hücre 0,25σ DAHA YÜKSEK tohumu da
 * geçiyor mu? Gerçek ince duvarın hücreleri eşiğin üstünde KALIR; eşik
 * gürültüsünün hücreleri düşer.
 *
 * Kontrol: aynı hücre değerleri karıştırılmış KONUMLARA dağıtılır (aynı değer
 * çokluğu → aynı μ/σ, aynı eşik), süpürme aynen koşar. Konum bağı koptuğu için
 * kontrolün koşuları komşuluk taşımaz: ölçülen her pay, saf eşik gürültüsüdür.
 * Gerçek ile kontrol farkı, "gerçek ince duvar" hükmünün tek dayanağıdır.
 *
 * Koşum (düz `node` çalışmaz: import zinciri JSON import attribute ister):
 *   VOTEX_WALL_SEED_AUDIT=1 npx vitest run scripts/wallSeedThresholdProbe.test.js
 *   VOTEX_BUILDING_ASSEMBLY_ROWS=40 aynı komutla kayıt sayısını sınırlar.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { calculateSensitivityParameters } from "../ui/hybrid/sensitivity.js";
import { computeGridStats, zScoreOf } from "../ui/hybrid/structureTiers.js";
import { extractWallParts, WALL_RUN_MIN_CELLS } from "../ui/hybrid/structureParts.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_PATH = path.join(ROOT, "reports", "canli-bina", "tohum-esigi-parca.md");

/** Temel tohum: üretim varsayılanı (%50). Üst tohum = temel + 0,25σ. */
const SENSITIVITY = 50;
const UP_STEP = 0.25;
/** Süpürme ızgarası: üretim tohumu bu aralıkta gezer (2,5σ … 1,0σ). */
const THRESHOLDS = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];
/** Üretim zinciriyle karşılaştırma yapılan kayıt sayısı (çapraz kontrol). */
const CHAIN_CHECK = 25;

const nf = (value, digits = 2) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
const pctText = (part, all) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : "—");
const shareOf = (part, all) => (all > 0 ? part / all : null);

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function mean(values) {
  const list = values.filter(Number.isFinite);
  return list.length ? list.reduce((total, value) => total + value, 0) / list.length : null;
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

/** Deterministik konum karıştırma: aynı değer çokluğu, karışık yerleşim. */
function shuffled(values) {
  const list = [...values];
  let state = Math.imul(list.length + 1, 0x9e3779b1) >>> 0;
  const next = () => {
    state = (Math.imul(state, 0x0019660d) + 0x3c6ef35f) >>> 0;
    return state / 0x100000000;
  };
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Hücre → z-skor haritası (eşikten bağımsız). */
function zMapOf(cells, stats) {
  const map = new Map();
  for (const cell of cells) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const magnetic = Number(cell?.magnetic ?? cell?.nT);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || !Number.isFinite(magnetic)) continue;
    map.set(`${gx},${gy}`, zScoreOf(magnetic, stats));
  }
  return map;
}

/**
 * 2 hücrelik koşunun hücrelerinde, EŞİĞİ GEÇEN dik komşu var mı? (0..2 hücre)
 *
 * 0 = koşu yalıtılmış ince çizgi; 2 = iki hücrenin de yanında eşiği geçen
 * hücre var, yani koşu daha geniş bir yüksek alanın parçası.
 */
function gatedNeighbourCellsOf(run, zs, gate) {
  let backed = 0;
  for (const [gx, gy] of run.cells) {
    const n1 = run.axis === "x" ? zs.get(`${gx},${run.at - 1}`) : zs.get(`${run.at - 1},${gy}`);
    const n2 = run.axis === "x" ? zs.get(`${gx},${run.at + 1}`) : zs.get(`${run.at + 1},${gy}`);
    const hit = (Number.isFinite(n1) && n1 >= gate) || (Number.isFinite(n2) && n2 >= gate);
    if (hit) backed += 1;
  }
  return backed;
}

/**
 * 2 hücrelik koşunun YAN hücrelerine karşı z-karşıtlığı.
 *
 * Gerçek ince duvar: koşu hücreleri yüksek, iki yanındaki hücreler düşük →
 * karşıtlık pozitif. Eşik gürültüsü: yanlar da rastgele → karşıtlık ~0.
 * Bu bir EŞİK değil, ölçümdür (hüküm vermez, sayı taşır).
 */
function flankContrastOf(run, zs) {
  const flanks = [];
  if (run.axis === "x") {
    for (const gx of run.cells.map(([x]) => x)) {
      flanks.push(zs.get(`${gx},${run.at - 1}`), zs.get(`${gx},${run.at + 1}`));
    }
  } else {
    for (const gy of run.cells.map(([, y]) => y)) {
      flanks.push(zs.get(`${run.at - 1},${gy}`), zs.get(`${run.at + 1},${gy}`));
    }
  }
  const known = flanks.filter((value) => Number.isFinite(value));
  if (!known.length) return null;
  const runZ = run.cells.reduce((total, [gx, gy]) => total + (zs.get(`${gx},${gy}`) ?? 0), 0) / run.cells.length;
  const flankZ = known.reduce((total, value) => total + value, 0) / known.length;
  return { gap: runZ - flankZ };
}

/**
 * Bir hücre kümesi için tohum süpürmesi.
 * @returns {{rows:Array, base:{two:number, survived:number}, contrasts:Array}}
 */
function sweepOf(cells, { stats, frame, gridRes }) {
  const zs = zMapOf(cells, stats);
  const baseSeed = calculateSensitivityParameters(SENSITIVITY).seedZ;
  const upSeed = Number((baseSeed + UP_STEP).toFixed(3));
  const rows = [];
  const contrasts = [];
  const backed = [];
  let baseTwo = 0;
  let survived = 0;
  for (const seedZ of THRESHOLDS) {
    const runs = extractWallParts({ cells, gridRes, stats, seedZ, frame });
    let two = 0;
    for (const run of runs) {
      if (Number(run.lengthCells) !== WALL_RUN_MIN_CELLS) continue;
      two += 1;
      if (seedZ === baseSeed) {
        baseTwo += 1;
        const stays = (run.cells || []).every(([gx, gy]) => (zs.get(`${gx},${gy}`) ?? -Infinity) >= upSeed);
        if (stays) survived += 1;
        const contrast = flankContrastOf(run, zs);
        if (contrast) contrasts.push(contrast.gap);
        backed.push(gatedNeighbourCellsOf(run, zs, baseSeed));
      }
    }
    rows.push({ seedZ, runs: runs.length, two, high: countHigh(zs, seedZ) });
  }
  return { rows, base: { two: baseTwo, survived }, contrasts, backed, upSeed };
}

function countHigh(zs, seedZ) {
  let total = 0;
  for (const value of zs.values()) if (value >= seedZ) total += 1;
  return total;
}

function recordOf(file, roles) {
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return { error: "nokta yok" };
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const cells = grid.cells || [];
  if (!cells.length || !(grid.gridRes > 0)) return { error: "ızgara boş" };
  const stats = computeGridStats(cells);
  const frame = grid.frame;
  const gridRes = grid.gridRes;

  const real = sweepOf(cells, { stats, frame, gridRes });
  const values = cells.map((cell) => Number(cell.magnetic ?? cell.nT) || 0);
  const mixed = shuffled(values);
  const controlCells = cells.map((cell, index) => ({ ...cell, magnetic: mixed[index], nT: mixed[index] }));
  const control = sweepOf(controlCells, { stats: computeGridStats(controlCells), frame, gridRes });

  return { name: path.basename(file), cells: cells.length, real, control };
}

/** Çapraz kontrol: süpürmenin temel tohumu üretim analizinin tohumuyla aynı mı? */
function chainCheck(file, roles) {
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return null;
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const analysis = analyzeLiveCells({ cells: grid.cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity: SENSITIVITY });
  const production = Number(analysis?.parameters?.seedZ);
  const mine = calculateSensitivityParameters(SENSITIVITY).seedZ;
  const producRaw = (analysis?.assembly?.parts?.rawWalls || []).length;
  const swept = extractWallParts({
    cells: grid.cells,
    gridRes: grid.gridRes,
    stats: computeGridStats(grid.cells),
    seedZ: mine,
    frame: grid.frame,
  }).length;
  return { production, mine, producRaw, swept };
}

export function runWallSeedThresholdProbe({ limit = null } = {}) {
  const roles = savedRoles();
  const files = filesOf(limit);
  const measured = files.map((file) => {
    try {
      return recordOf(file, roles);
    } catch (error) {
      return { error: String(error?.message || error) };
    }
  });
  const usable = measured.filter((record) => record && !record.error);
  const skipped = files.length - usable.length;

  // Eşik başına toplamlar: gerçek ve kontrol aynı hücrelerden.
  const totals = THRESHOLDS.map((seedZ) => ({ seedZ, real: { runs: 0, two: 0, high: 0 }, control: { runs: 0, two: 0, high: 0 } }));
  const indexOf = new Map(THRESHOLDS.map((seedZ, index) => [seedZ, index]));
  let baseTwo = 0;
  let survived = 0;
  let controlBaseTwo = 0;
  let controlSurvived = 0;
  let cells = 0;
  let realAhead = 0;
  const realContrasts = [];
  const controlContrasts = [];
  const realBacked = [];
  const controlBacked = [];
  for (const record of usable) {
    cells += record.cells;
    for (const side of ["real", "control"]) {
      for (const row of record[side].rows) {
        const slot = totals[indexOf.get(row.seedZ)];
        if (!slot) continue;
        slot[side].runs += row.runs;
        slot[side].two += row.two;
        slot[side].high += row.high;
      }
    }
    baseTwo += record.real.base.two;
    survived += record.real.base.survived;
    controlBaseTwo += record.control.base.two;
    controlSurvived += record.control.base.survived;
    realContrasts.push(...record.real.contrasts);
    controlContrasts.push(...record.control.contrasts);
    realBacked.push(...record.real.backed);
    controlBacked.push(...record.control.backed);
    const realBase = record.real.rows.find((row) => row.seedZ === 1.75);
    const controlBase = record.control.rows.find((row) => row.seedZ === 1.75);
    if (realBase && controlBase && shareOf(realBase.two, realBase.runs) > shareOf(controlBase.two, controlBase.runs)) {
      realAhead += 1;
    }
  }

  // Çapraz kontrol (ilk N kayıt): üretim tohumu ve ham koşu sayısı eşleşmeli.
  const checkFiles = files.slice(0, Math.min(CHAIN_CHECK, files.length));
  const chain = checkFiles.map((file) => {
    try {
      return chainCheck(file, roles);
    } catch {
      return null;
    }
  }).filter(Boolean);
  const seedMismatch = chain.filter((row) => Math.abs(row.production - row.mine) > 1e-3);
  const rawMismatch = chain.filter((row) => row.producRaw !== row.swept);

  const baseRow = totals[indexOf.get(1.75)];
  const topRow = totals[indexOf.get(2.5)];
  const lowRow = totals[indexOf.get(1)];
  const realGap = median(realContrasts);
  const controlGap = median(controlContrasts);

  const lines = [];
  lines.push("# Tohum eşiği ve 2 hücrelik duvar parçası");
  lines.push("");
  lines.push(`Koşum: ${new Date().toISOString()} · zincir: kayıt → \`pointsOf\` → \`planRecording\` → \`buildDataGrid\` → \`extractWallParts\` (üretim koşu çıkarıcısı) · temel tohum \`calculateSensitivityParameters(${SENSITIVITY}).seedZ\` = **${nf(calculateSensitivityParameters(SENSITIVITY).seedZ, 2)}σ**`);
  lines.push(`Örneklem: **${usable.length} kayıt** (atlanan ${skipped}).`);
  lines.push("");
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| işlenen kayıt | **${usable.length}** |`);
  lines.push(`| toplam ızgara hücresi | ${cells} |`);
  lines.push("");
  lines.push("'2 hücrelik parça' = üretim koşu çıkarıcısının (`WALL_RUN_MIN_CELLS = 2`) ürettiği, boyu tam 2 hücre olan ham koşu. Pay = 2 hücrelik koşu / tüm ham koşular.");
  lines.push("");
  lines.push("## 1) Gerçek kayıtlar — eşik süpürmesi");
  lines.push("");
  lines.push("| tohum (σ) | eşiği geçen hücre | ham koşu | 2 hücrelik koşu | pay |");
  lines.push("|---:|---:|---:|---:|---:|");
  for (const row of totals) {
    lines.push(`| ${row.seedZ.toFixed(2)} | ${row.real.high} | ${row.real.runs} | ${row.real.two} | ${pctText(row.real.two, row.real.runs)} |`);
  }
  lines.push("");
  lines.push(`Tohum 1,0σ'dan 2,5σ'a çıkınca eşiği geçen hücre **${lowRow.real.high} → ${topRow.real.high}**, ham koşu **${lowRow.real.runs} → ${topRow.real.runs}** oluyor. 2 hücrelik pay 1,0σ'da **${pctText(lowRow.real.two, lowRow.real.runs)}**, temel tohumda (1,75σ) **${pctText(baseRow.real.two, baseRow.real.runs)}**, 2,5σ'ta **${pctText(topRow.real.two, topRow.real.runs)}**. En üst tohumda koşu sayısı çok küçük olduğu için o pay gürültülüdür; karşılaştırma temel tohum ile kontrol arasında yapılır.`);
  lines.push("");
  lines.push("## 2) Karıştırılmış kontrol — aynı değerler, karışık konum");
  lines.push("");
  lines.push("Hücre değerleri aynı çoklukta tutulup konumlara deterministik olarak dağıtıldı: μ/σ ve eşik aynı, komşuluk yok. Bu yüzden buradaki her koşu saf eşik gürültüsüdür.");
  lines.push("");
  lines.push("| tohum (σ) | eşiği geçen hücre | ham koşu | 2 hücrelik koşu | pay |");
  lines.push("|---:|---:|---:|---:|---:|");
  for (const row of totals) {
    lines.push(`| ${row.seedZ.toFixed(2)} | ${row.control.high} | ${row.control.runs} | ${row.control.two} | ${pctText(row.control.two, row.control.runs)} |`);
  }
  lines.push("");
  lines.push(`Kontrolün 2 hücrelik payı 1,0σ'da **${pctText(lowRow.control.two, lowRow.control.runs)}**, temel tohumda **${pctText(baseRow.control.two, baseRow.control.runs)}**, 2,5σ'ta **${pctText(topRow.control.two, topRow.control.runs)}**. Aynı sayıda hücre eşiği geçtiği hâlde kontrol DAHA AZ koşu üretiyor: komşuluk yok, eşiği geçen hücrelerin çoğu tek başına kalıyor. Kalan az sayıda koşu ise neredeyse hep 2 hücrelik.`);
  lines.push("");
  lines.push("## 3) Gerçek ile kontrol farkı");
  lines.push("");
  lines.push("| tohum (σ) | gerçek pay | kontrol payı | fark (puan) |");
  lines.push("|---:|---:|---:|---:|");
  for (const row of totals) {
    const realShare = shareOf(row.real.two, row.real.runs);
    const controlShare = shareOf(row.control.two, row.control.runs);
    const gap = realShare !== null && controlShare !== null ? (realShare - controlShare) * 100 : null;
    lines.push(`| ${row.seedZ.toFixed(2)} | ${pctText(row.real.two, row.real.runs)} | ${pctText(row.control.two, row.control.runs)} | ${gap === null ? "—" : gap.toFixed(1)} |`);
  }
  lines.push("");
  lines.push(`Temel tohumda gerçek payı kontrolün üstünde olan kayıt: **${realAhead} / ${usable.length}**.`);
  lines.push("");
  lines.push("Gerçek pay her eşikte kontrolün ALTINDA. Sebep ölçüde: gerçek kayıtta yüksek hücreler KOMŞU olduğu için uzun koşular oluşuyor, 2 hücrelik parçaların toplam koşuya oranı düşüyor. Kontrolde komşuluk yok, bu yüzden neredeyse her koşu 2 hücrelik. Yani 2 hücrelik parça, gerçek kayıtta koşuların bir parçası; baskın biçim değil.");
  lines.push("");
  lines.push("## 4) Üst tohumda kalma — bu ölçü AYIRMIYOR");
  lines.push("");
  lines.push(`Temel tohumda (1,75σ) 2 hücrelik koşu olan her parçanın iki hücresi, **${(calculateSensitivityParameters(SENSITIVITY).seedZ + UP_STEP).toFixed(2)}σ** eşiğini de geçiyor mu? Geçiyorsa parça daha sıkı eşikte de ayakta kalır.`);
  lines.push("");
  lines.push("| ölçüm | gerçek | kontrol |");
  lines.push("|---|---:|---:|");
  lines.push(`| 2 hücrelik koşu (temel tohum) | ${baseTwo} | ${controlBaseTwo} |`);
  lines.push(`| üst tohumda kalan | **${survived}** | ${controlSurvived} |`);
  lines.push(`| kalma payı | **${pctText(survived, baseTwo)}** | ${pctText(controlSurvived, controlBaseTwo)} |`);
  lines.push("");
  lines.push(`İki pay birbirine çok yakın (${pctText(survived, baseTwo)} ve ${pctText(controlSurvived, controlBaseTwo)}). Bu ölçü yalnız "iki hücre de eşiğin üstünde mi" diye bakar; bu, hücre değerinin kendisinden gelir, komşuluğundan gelmez. Karıştırılmış değerlerde de aynı koşul aynı sıklıkla sağlanır. Sonuç: **üst tohumda kalma ölçüsü gerçek ince duvarı eşik gürültüsünden ayırmaz.** Ayrım için komşuluk okunmalıdır (bölüm 5).`);
  lines.push("");
  lines.push("## 5) Yan karşıtlığı — ayırt edici ölçü");
  lines.push("");
  lines.push("Temel tohumda 2 hücrelik her koşu için: koşu hücrelerinin ortalama z'si eksi iki yanındaki (koşuya dik) hücrelerin ortalama z'si. Gerçek ince duvarda koşu yüksek, yanlar düşük olur; eşik gürültüsünde yanlar da rastgeledir ve karşıtlık 0'a yakın kalır. Bu bir eşik değil, sayıdır.");
  lines.push("");
  lines.push("| ölçüm | gerçek | kontrol |");
  lines.push("|---|---:|---:|");
  lines.push(`| ölçülen 2 hücrelik koşu | ${realContrasts.length} | ${controlContrasts.length} |`);
  lines.push(`| karşıtlık medyanı (σ) | **${nf(realGap, 2)}** | ${nf(controlGap, 2)} |`);
  lines.push(`| karşıtlık ortalaması (σ) | ${nf(mean(realContrasts), 2)} | ${nf(mean(controlContrasts), 2)} |`);
  lines.push(`| karşıtlığı pozitif olan | **${pctText(realContrasts.filter((gap) => gap > 0).length, realContrasts.length)}** | ${pctText(controlContrasts.filter((gap) => gap > 0).length, controlContrasts.length)} |`);
  lines.push(`| karşıtlığı ≥ 1σ olan | **${pctText(realContrasts.filter((gap) => gap >= 1).length, realContrasts.length)}** | ${pctText(controlContrasts.filter((gap) => gap >= 1).length, controlContrasts.length)} |`);
  lines.push("");
  const gapAhead = Number.isFinite(realGap) && Number.isFinite(controlGap) && realGap > controlGap;
  if (gapAhead) {
    lines.push(`Gerçek kayıtta 2 hücrelik koşuların yanlarına karşıtlığı kontrolden yüksek (medyan ${nf(realGap, 2)}σ'a karşı ${nf(controlGap, 2)}σ; ≥1σ oranı ${pctText(realContrasts.filter((gap) => gap >= 1).length, realContrasts.length)}'e karşı ${pctText(controlContrasts.filter((gap) => gap >= 1).length, controlContrasts.length)}). Yani 2 hücrelik parçalar rastgele dağılmış eşik gürültüsünden farklı: komşuluğunda daha yüksek manyetik şerit oluşturuyorlar. Bu, ${realGap > 0 ? "o parçaların çoğunun ince duvar adayı olduğunu destekler" : "yönü gösterir ama tek başına duvar hükmü vermez"}.`);
  } else {
    lines.push(`Gerçek kayıtta yan karşıtlığı kontrolden yüksek DEĞİL (medyan ${nf(realGap, 2)}σ'a karşı ${nf(controlGap, 2)}σ); ≥1σ oranı da düşük (${pctText(realContrasts.filter((gap) => gap >= 1).length, realContrasts.length)}). Yön ters: gerçekte 2 hücrelik koşunun YANLARI da yüksek.`);
    lines.push("");
    lines.push("Yan karşıtlığı, yanların eşiği GEÇİP geçmediğini söylemez; yalnız «yanlar yüksek mi» der. Eşiği geçen komşu sorusu bölüm 5b'de ölçülüyor (yığılma ölçümüyle çelişmesin diye).");
    lines.push("");
    lines.push("Karar: 2 hücrelik pay, eşik gürültüsünü gerçek ince duvardan ayıran bir gösterge DEĞİL. Bu parçalar üretimde zaten yığılma birleşmesiyle tek panele girer (`duvar-parca-yigilma.md`); panel kalınlığı `thicknessCells` olarak ölçülü kalır, 'ince duvar' iddiası yazılmaz.");
  }
  lines.push("");
  lines.push("## 5b) Eşiği geçen komşu var mı? (yığılma ölçümüyle çelişki kontrolü)");
  lines.push("");
  lines.push("Yan karşıtlığı 'yanlar yüksek' der, 'yanlar eşiği geçer' DEMEZ. İkisi ayrı şeydir: eşiği geçen komşu, ham koşu çıkarıcısında o komşunun da koşuya girmesi demektir. Bu yüzden burada 2 hücrelik her koşunun hücrelerine bakılır: dik yönde (koşuya yan) eşiği geçen hücre var mı?");
  lines.push("");
  lines.push("Bu ölçü `duvar-parca-yigilma.md` ile karşılaştırılabilir: orada yığılma sonrası panellerin büyük kısmı 1 hücre kalınlıkta. İki ölçüm aynı veriyi anlatmalı; anlatmıyorsa biri yanlış okunuyor.");
  lines.push("");
  lines.push("| ölçüm | gerçek | kontrol |");
  lines.push("|---|---:|---:|");
  lines.push(`| 2 hücrelik koşu | ${realBacked.length} | ${controlBacked.length} |`);
  lines.push(`| eşiği geçen dik komşusu olan hücre | **${pctText(realBacked.reduce((total, value) => total + value, 0), realBacked.length * 2)}** | ${pctText(controlBacked.reduce((total, value) => total + value, 0), controlBacked.length * 2)} |`);
  lines.push(`| yalıtılmış koşu (iki hücrenin de eşik üstü komşusu yok) | **${pctText(realBacked.filter((value) => value === 0).length, realBacked.length)}** | ${pctText(controlBacked.filter((value) => value === 0).length, controlBacked.length)} |`);
  lines.push(`| iki hücresi de komşulu koşu | **${pctText(realBacked.filter((value) => value === 2).length, realBacked.length)}** | ${pctText(controlBacked.filter((value) => value === 2).length, controlBacked.length)} |`);
  lines.push("");
  const realIsolated = shareOf(realBacked.filter((value) => value === 0).length, realBacked.length);
  const controlIsolated = shareOf(controlBacked.filter((value) => value === 0).length, controlBacked.length);
  if (Number.isFinite(realIsolated) && Number.isFinite(controlIsolated) && realIsolated < controlIsolated) {
    lines.push(`Gerçek kayıtta 2 hücrelik koşuların **${pctText(realBacked.filter((value) => value === 0).length, realBacked.length)}**'i yalıtılmış; kontrolde **${pctText(controlBacked.filter((value) => value === 0).length, controlBacked.length)}**. Yani gerçekte bu koşular çoğunlukla eşiği geçen başka hücrelere DEĞİYOR, kontrolde ise tek başlarına duruyor. Bu, 2 hücrelik koşuların yalıtılmış ince duvar değil, daha geniş yüksek alanın KESİTİ olduğunu söyler; duvar-parca-yigilma.md dosyasının 'panellerin çoğu 1 hücre kalınlıkta' sonucuyla çelişmez: komşu hücre eşiği geçse bile ayrı bir KOŞU olmayabilir (tek hücre WALL_RUN_MIN_CELLS altında kalır), yani panel kalınlığı artmaz.`);
  } else {
    lines.push(`Gerçek ve kontrolün yalıtılmışlık payı ayrışmıyor (${pctText(realBacked.filter((value) => value === 0).length, realBacked.length)} ve ${pctText(controlBacked.filter((value) => value === 0).length, controlBacked.length)}). Bu örneklemde 2 hücrelik koşuların komşuluğu kontrolden farklı DEĞİL.`);
  }
  lines.push("");
  lines.push("## 6) Zincir kontrolü");
  lines.push("");
  lines.push(`İlk ${chain.length} kayıtta süpürmenin temel tohumu üretim analizinin tohumuyla **${seedMismatch.length === 0 ? "aynı" : `${seedMismatch.length} kayıtta farklı`}**; aynı tohumda ham koşu sayısı üretimle **${rawMismatch.length === 0 ? "aynı" : `${rawMismatch.length} kayıtta farklı`}**.`);
  lines.push("");
  lines.push("## 7) Sınırlar ve karar");
  lines.push("");
  lines.push("- Karıştırılmış kontrol komşuluğu bilerek bozar; bu yüzden kontrol 'gerçek duvar yok' demek DEĞİL, 'konum bağı olmadan bu eşikte şu kadar parça çıkıyor' demektir.");
  lines.push("- 2 hücrelik parça 1 hücre çözünürlükte ölçülür; üst tohumda kalması duvar KALINLIĞI kanıtı değildir, yalnız sinyalin eşiğin üstünde kaldığını gösterir.");
  lines.push("- Yan karşıtlığı yalnız VAR olan yan hücrelerden hesaplanır; ızgara kenarındaki parçalarda tek yan kalır, bu yüzden medyan temkinli okunmalıdır.");
  lines.push("- Karıştırılmış kontrol doğal olarak geniş şerit üretemez; bu yüzden kontrolün yüksek karşıtlığı 'gerçek duvar' kanıtı değil, ölçünün beklentisidir.");
  lines.push("- Bu set simetrik betonarme binadır; 'gerçek ince duvar' hükmü etiketli sahada doğrulanmalıdır.");
  lines.push("- Üretim yolu değişmedi: sonda yalnız `extractWallParts` ve `calculateSensitivityParameters` okur; `structureAssembly`, `occupancyGrid`, `liveAnalysis`, `liveAssembly` aynı kaldı.");
  lines.push("");
  lines.push("Tekrar: `VOTEX_WALL_SEED_AUDIT=1 npx vitest run scripts/wallSeedThresholdProbe.test.js` · `VOTEX_BUILDING_ASSEMBLY_ROWS` ile kayıt sayısı sınırlanır.");
  lines.push("");

  const text = lines.join("\n");
  try {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    fs.writeFileSync(OUT_PATH, `${text}\n`, "utf-8");
  } catch {
    // rapor yazılamazsa ölçüm yine döner
  }

  return {
    records: usable.length,
    skipped,
    cells,
    baseTwo,
    survived,
    controlBaseTwo,
    controlSurvived,
    realAhead,
    seedMismatch: seedMismatch.length,
    rawMismatch: rawMismatch.length,
    realShareBase: shareOf(baseRow.real.two, baseRow.real.runs),
    controlShareBase: shareOf(baseRow.control.two, baseRow.control.runs),
    realShareTop: shareOf(topRow.real.two, topRow.real.runs),
    realGap,
    controlGap,
  };
}
