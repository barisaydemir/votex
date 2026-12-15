/**
 * shaftTypeProbe.mjs — DİKEY YAPI (KUYU) SINIFININ ÖLÇÜMÜ.
 *
 * Soru: HİBRİT sınıflarına eklenen `shaft` (kuyu) gerçek kayıtlarda ne kadar
 * üretiliyor ve kapı NEDEN açılıyor/kapanıyor?
 *
 * Zincir ÜRETİMİN kendisidir: kayıt → `pointsOf` → `planRecording` →
 * `buildDataGrid` → `analyzeLiveCells`. Sonda kendi sınıflandırmasını yazmaz;
 * tespitlerin `shaft` kanıt alanlarını (band · halka · derinlik) sayar.
 *
 * Üç ölçüm:
 *   1. GERÇEK: kayıtların bitmiş turunda kaç `shaft` tespiti var.
 *   2. KARIŞTIRILMIŞ KONTROL: aynı hücrelerin manyetiği deterministik
 *      karıştırılır; sınıf gürültüde de çıkıyorsa kapı ayrışmıyor demektir.
 *   3. POZİTİF KONTROL: gerçek kayda yapay kuyu (3×3 düşük ağız + yüksek halka)
 *      gömülür; üretim yolu `shaft` yazıyor mu?
 *
 * Koşum (düz `node` çalışmaz — vitest gerekir):
 *   VOTEX_SHAFT_TYPE_AUDIT=1 npx vitest run scripts/shaftTypeProbe.test.js
 *   VOTEX_BUILDING_ASSEMBLY_ROWS=40 aynı komutla kayıt sayısını sınırlar.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_PATH = path.join(ROOT, "reports", "canli-bina", "dikey-yapi.md");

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
  return analysis ? { grid, analysis } : null;
}

/** Deterministik karıştırma: aynı değerler, farklı yer (kontrol). */
function shuffledCells(cells = []) {
  const list = Array.isArray(cells) ? [...cells] : [];
  const values = list.map((cell) => Number(cell?.magnetic ?? cell?.nT) || 0);
  let seed = 20261212;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const tmp = values[i];
    values[i] = values[j];
    values[j] = tmp;
  }
  return list.map((cell, index) => ({ ...cell, magnetic: values[index], nT: values[index] }));
}

/** Tespitlerden kuyu sayaçları (üretim çıktısı okunur, kural yazılmaz). */
function countsOf(detections = []) {
  const list = (Array.isArray(detections) ? detections : []).filter(Boolean);
  const low = list.filter((det) => Number(det.sign) < 0);
  const shafts = list.filter((det) => String(det.type) === "shaft");
  const traces = list.filter((det) => String(det.type) === "trace");
  const band = low.filter((det) => det.shaft?.band === true).length;
  const ring = low.filter((det) => det.shaft?.ringOk === true).length;
  const deep = low.filter((det) => det.shaft?.depthGate?.ok === true).length;
  return {
    detections: list.length,
    low: low.length,
    shafts: shafts.length,
    traces: traces.length,
    band,
    ring,
    deep,
  };
}

/**
 * POZİTİF KONTROL: kayda yapay KUYU göm.
 *
 * En sakin 3×3 bloğa `mean − 3σ` düşük ağız, çevresine 1 hücrelik
 * `mean + 12σ` halka yazılır (oda fikstürüyle aynı ölçek). Gömme sonrası
 * ÜRETİM analizi koşar; `shaft` yazıp yazmadığı sayılır.
 */
function injectShaft(cells = [], { gridRes = 0, frame = null, stats = null } = {}) {
  const res = Math.max(4, Math.floor(Number(gridRes) || 0));
  const widthM = Number(frame?.widthM) || 0;
  if (widthM <= 0) return { cells, shaft: null };
  const mean = Number(stats?.mean) || 0;
  const std = Number(stats?.std) || 1;
  const byKey = new Map();
  for (const cell of cells) byKey.set(`${Math.floor(cell.gx)},${Math.floor(cell.gy)}`, cell);
  // 2 × 2 hücre: kayıtların hücre adımı ~1 m olduğu için ağız ~2 m çıkar ve
  // kuyu ölçü bandının (0,45–2,5 m) içinde kalır. 3 × 3 ağız 3 m'ye çıkıp
  // bandı aşıyordu (ölçüldü: pozitif koşumda sınıf 0/12).
  const side = 2;
  const energy = (gx0, gy0) => {
    let sum = 0;
    for (let gy = gy0 - 1; gy <= gy0 + side; gy += 1) {
      for (let gx = gx0 - 1; gx <= gx0 + side; gx += 1) {
        const cell = byKey.get(`${gx},${gy}`);
        if (!cell) return Infinity;
        sum += Math.abs((Number(cell.magnetic) || 0) - mean);
      }
    }
    return sum;
  };
  let best = null;
  for (let gy0 = 1; gy0 + side < res - 1; gy0 += 1) {
    for (let gx0 = 1; gx0 + side < res - 1; gx0 += 1) {
      const score = energy(gx0, gy0);
      if (!best || score < best.score) best = { gx0, gy0, score };
    }
  }
  if (!best || !Number.isFinite(best.score)) return { cells, shaft: null };
  const { gx0, gy0 } = best;
  const gx1 = gx0 + side - 1;
  const gy1 = gy0 + side - 1;
  const high = mean + 12 * std;
  const low = mean - 3 * std;
  const set = (gx, gy, magnetic) => {
    const existing = byKey.get(`${gx},${gy}`);
    const cell = {
      ...(existing || { gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res }),
      gx,
      gy,
      magnetic,
      nT: magnetic,
    };
    byKey.set(`${gx},${gy}`, cell);
  };
  for (let gy = gy0 - 1; gy <= gy1 + 1; gy += 1) {
    for (let gx = gx0 - 1; gx <= gx1 + 1; gx += 1) {
      const inMouth = gx >= gx0 && gx <= gx1 && gy >= gy0 && gy <= gy1;
      set(gx, gy, inMouth ? low : high);
    }
  }
  const step = widthM / res;
  return {
    cells: [...byKey.values()],
    shaft: { gx0, gx1, gy0, gy1, metres: Number((side * step).toFixed(2)) },
  };
}

export function runShaftTypeProbe({ limit = null, sensitivity = 50 } = {}) {
  const roles = savedRoles();
  const files = filesOf(limit);
  const real = [];
  const control = [];
  const positive = [];
  files.forEach((file) => {
    try {
      const built = analysisOf(file, roles, sensitivity);
      if (!built) return;
      const detections = built.analysis.detections || [];
      real.push({ file: path.basename(file), ...countsOf(detections) });
      // KARIŞTIRILMIŞ KONTROL: aynı hücreler, aynı üretim yolu.
      const mixed = analyzeLiveCells({
        cells: shuffledCells(built.grid.cells),
        frame: built.grid.frame,
        gridRes: built.grid.gridRes,
        sensitivity,
      });
      control.push({ file: path.basename(file), ...countsOf(mixed?.detections || []) });
      // POZİTİF KONTROL (ilk 40 kayıt): yapay kuyu.
      if (positive.length < 40) {
        const stats = built.analysis.assembly?.stats;
        const injected = injectShaft(built.grid.cells, {
          gridRes: built.grid.gridRes,
          frame: built.grid.frame,
          stats,
        });
        if (injected.shaft) {
          const after = analyzeLiveCells({
            cells: injected.cells,
            frame: built.grid.frame,
            gridRes: built.grid.gridRes,
            sensitivity,
          });
          const counted = countsOf(after?.detections || []);
          positive.push({
            file: path.basename(file),
            metres: injected.shaft.metres,
            shafts: counted.shafts,
            traces: counted.traces,
            band: counted.band,
            ring: counted.ring,
            deep: counted.deep,
          });
        }
      }
    } catch {
      // bozuk kayıt atlanır
    }
  });

  const sum = (rows, key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const shaftRows = real.filter((row) => row.shafts > 0);
  const controlShaftRows = control.filter((row) => row.shafts > 0);
  const positiveHits = positive.filter((row) => row.shafts > 0);
  const realDetections = sum(real, "detections");
  const controlDetections = sum(control, "detections");
  const result = {
    records: real.length,
    realDetections,
    realShafts: sum(real, "shafts"),
    realShaftRecords: shaftRows.length,
    realTraces: sum(real, "traces"),
    realLow: sum(real, "low"),
    realBand: sum(real, "band"),
    realRing: sum(real, "ring"),
    realDeep: sum(real, "deep"),
    controlDetections,
    controlShafts: sum(control, "shafts"),
    controlShaftRecords: controlShaftRows.length,
    positiveRuns: positive.length,
    positiveShafts: positiveHits.length,
    positiveMetresMedian: median(positive.map((row) => row.metres)),
    positiveBand: sum(positive, "band"),
    positiveRing: sum(positive, "ring"),
  };

  const lines = [];
  lines.push("# Dikey yapı (kuyu) sınıfı — ölçüm");
  lines.push("");
  lines.push(`Koşum: ${new Date().toISOString()} · zincir: kayıt → \`pointsOf\` → \`planRecording\` → \`buildDataGrid\` → \`analyzeLiveCells\` (üretim) · hassasiyet %${sensitivity}`);
  lines.push(`Örneklem: **${real.length} kayıt** · karıştırılmış kontrol aynı ${control.length} kayıt · pozitif kontrol ${positive.length} koşum.`);
  lines.push("");
  lines.push("## 1) Gerçek kayıtlar");
  lines.push("");
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| tespit (tüm sınıflar) | ${realDetections} |`);
  lines.push(`| **kuyu (\`shaft\`) tespiti** | **${result.realShafts}** (${shaftRows.length} kayıt) |`);
  lines.push(`| manyetik iz | ${result.realTraces} |`);
  lines.push(`| düşük (negatif) tespit | ${result.realLow} |`);
  lines.push(`| kuyu ölçü bandında | ${result.realBand} |`);
  lines.push(`| ağız halkası kapalı (4/4 yan, kapsam ≥ eşik) | ${result.realRing} |`);
  lines.push(`| derinlik ölçülen (bilgi, kapı DEĞİL) | ${result.realDeep} |`);
  lines.push("");
  lines.push("Kuyu İKİ kanıtın birlikte geçmesini ister: ağız ölçü bandı (`objectShape.SHAPE_BANDS.shaft`)");
  lines.push("ve dört yanı kapalı halka (`shaftGate.ringCoverage`, eşik `WALL_MIN_COVERAGE`).");
  lines.push("Derinlik ÖLÇÜLÜR ama kapı DEĞİLDİR: derinlik modeli güçlü düşük sinyali sığ gösterir;");
  lines.push("pozitif koşumda ağız 2,8 m, tur medyanı 12,6 m çıktı. Tablo hangi kanıtın kaç tespitte");
  lines.push("geçtiğini ayrı ayrı gösterir — tek başına geçen kanıt sınıf üretmez.");
  lines.push("");
  lines.push("Kanıtı geçen kuyu adayı, komşuluk (cohesion) kapısına TAKILMAZ: kuyu ağzının çevresi");
  lines.push("zorunlu olarak yüksektir ve komşuluk ölçüsü bu biçimde negatife düşer. Sınıfın gürültü");
  lines.push("sınavı karıştırılmış kontroldür (aşağıdaki tablo).");
  lines.push("");
  lines.push("## 2) Karıştırılmış kontrol");
  lines.push("");
  lines.push("| ölçüm | gerçek | kontrol |");
  lines.push("|---|---:|---:|");
  lines.push(`| tespit | ${realDetections} | ${controlDetections} |`);
  lines.push(`| kuyu | **${result.realShafts}** | **${result.controlShafts}** |`);
  lines.push(`| kuyu çıkan kayıt | ${shaftRows.length} | ${controlShaftRows.length} |`);
  lines.push("");
  lines.push(result.controlShafts > result.realShafts
    ? "Kontrol gerçekten FAZLA kuyu üretiyor: kapı gürültüyü ayırmıyor, sınıf güvenilir değil."
    : "Kontrol gerçeği geçmiyor: sınıf gürültüde daha çok üretilmiyor.");
  lines.push("");
  lines.push("## 3) Pozitif kontrol (yapay kuyu gömülü)");
  lines.push("");
  lines.push(`- Gömülen kuyu ağzı: **${nf(result.positiveMetresMedian, 2)} m** (2 × 2 hücre, kaydın kendi hücre adımıyla).`);
  lines.push(`- \`analyzeLiveCells\` **shaft yazan koşum: ${positiveHits.length} / ${positive.length}**.`);
  lines.push(`- Kanıt sayıları: ölçü bandı ${result.positiveBand} · halka ${result.positiveRing}.`);
  lines.push(positiveHits.length === positive.length
    ? "Yapay kuyu her koşumda sınıf üretti: kapı, kuyu biçimini tanıyor."
    : "Yapay kuyu her koşumda sınıf üretmedi: kapı kuyu biçimini tanımıyor ya da başka bir kapı (komşuluk/güven) eliyor.");
  lines.push("");
  lines.push("## 4) Sınırlar");
  lines.push("");
  lines.push("- Gerçek kuyu etiketli kayıt YOK: pozitif kontrol sentetiktir (gerçek zemin değil).");
  lines.push("- Derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir.");
  lines.push("- Ölçüm \"kuyu doğru mu\" sorusunu değil, \"sınıf ne kadar üretiliyor ve kapı neden açılıyor\" sorusunu yanıtlar.");
  lines.push("");
  writeSectionsReport({ reportPath: OUT_PATH, jsonPath: String(OUT_PATH).replace(/\.md$/, ".json"), lines: lines });
  return result;
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/dikey-yapi.md",
];
