/**
 * MEKÂNSAL KAPI — kural adaylarının gerçek/kontrol sayımı (teşhis probu).
 *
 * Soru: kaba hücre boyunda (0,25 / 0,5 m) karıştırılmış kontrol gerçeği neden
 * GEÇİYOR ve hangi ölçülebilir kural bunu kapatıyor?
 *
 * Ölçülen yapı: kaba ızgarada gerçek anomali BİRLEŞİR (az sayıda büyük küme),
 * karıştırılmış değerler ise serpiştirilir (çok sayıda küçük küme). Bu yüzden
 * "tespit sayısı" kaba ızgarada yanlı bir ölçüdür. Aday kural: aralarında ≤1
 * hücre boşluk olan AYNI İŞARETLİ kümeler TEK iddia sayılır (bölge
 * birleştirme) — serpişmiş kontrol parçaları birleşip sayı düşer, gerçek
 * objeler zaten ayrık olduğu için sayı değişmez.
 *
 * Bu prob ÜRETİM fonksiyonlarını kullanır (`stepGridPoints`, `buildDataGrid`,
 * `clusterSeeds`, `clusterCohesion`) ve aday kuralların sayımını basar; kural
 * SEÇMEZ (karar tek yerde, `structureTiers`).
 *
 * Koşum opt-in:
 *   VOTEX_SPATIAL_GATE_AUDIT=1 npx vitest run scripts/spatialGateProbe.test.js
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseRecording } from "../ui/device/fieldSignatures.js";
import { stepGridPoints } from "../ui/live/stepGrid.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import {
  MIN_CLUSTER_COHESION,
  clusterCohesion,
  clusterSeeds,
  computeGridStats,
  robustGridStats,
} from "../ui/hybrid/structureTiers.js";
import { LOW_FIELD_K } from "../ui/hybrid/lowField.js";
import { calculateSensitivityParameters } from "../ui/hybrid/sensitivity.js";

const RUN = process.env.VOTEX_SPATIAL_GATE_AUDIT === "1";
const RECORDINGS = path.join(os.homedir(), "AppData", "Roaming", "Votex", "recordings");
const FRAME = { widthM: 11, lengthM: 6.3 };
const CASES = [
  ["cihaz-ble-20261105-151510-481.bin", "151510"],
  ["cihaz-ble-20261105-143212-892.bin", "143212"],
  ["cihaz-ble-20261105-093154-591.bin", "093154"],
  ["cihaz-ble-20261104-161306-264.bin", "161306"],
];
const RES_LIST = [96, 44, 22, 12];
const RATIOS = [0.2, 0.35, 0.5];

const r2 = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : "—");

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

function valueMapFor(cells) {
  const map = new Map();
  for (const c of cells) map.set(`${c.gx},${c.gy}`, c.magnetic);
  return map;
}

/** ÖLÇEK-BAĞIMSIZ KOMŞULUK ORANI: komşuların ortalama z'si / üyenin z'si. */
function cohesionRatio(cluster, { valueMap, mean, sigma, gridRes }) {
  const cells = Array.isArray(cluster?.cells) ? cluster.cells : [];
  if (!valueMap || !cells.length || !(sigma > 0)) return null;
  const sign = cluster.sign < 0 ? -1 : 1;
  let sum = 0;
  let used = 0;
  for (const cell of cells) {
    const gx = Number.isFinite(cell.gx) ? cell.gx : Math.round((cell.x ?? 0) * gridRes);
    const gy = Number.isFinite(cell.gy) ? cell.gy : Math.round((cell.y ?? 0) * gridRes);
    const u = (sign * ((cell.magnetic || 0) - mean)) / sigma;
    if (!(u > 0)) continue;
    let nsum = 0;
    let n = 0;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        if (!dx && !dy) continue;
        const v = valueMap.get(`${gx + dx},${gy + dy}`);
        if (v === undefined) continue;
        nsum += (sign * (v - mean)) / sigma;
        n += 1;
      }
    }
    if (!n) continue;
    sum += (nsum / n) / u;
    used += 1;
  }
  return used ? sum / used : null;
}

/**
 * BÖLGE BİRLEŞTİRME: aynı işaretli kümeler, aralarında ≤ `gap` hücre boşluk
 * kalacak şekilde tek bölge sayılır. `gap=1` → hücreler 1 komşuya kadar
 * genişletilir, sonra 8-komşu bileşenleri sayılır.
 */
function mergedRegions(clusters, gap = 1) {
  const bySign = new Map();
  for (const cl of clusters) {
    const sign = cl.sign < 0 ? -1 : 1;
    if (!bySign.has(sign)) bySign.set(sign, new Set());
    const set = bySign.get(sign);
    for (const c of cl.cells) set.add(`${c.gx},${c.gy}`);
  }
  let regions = 0;
  let cellsTotal = 0;
  for (const set of bySign.values()) {
    const grown = new Set();
    for (const key of set) {
      const [gx, gy] = key.split(",").map(Number);
      for (let dx = -gap; dx <= gap; dx += 1) {
        for (let dy = -gap; dy <= gap; dy += 1) grown.add(`${gx + dx},${gy + dy}`);
      }
    }
    const seen = new Set();
    for (const key of grown) {
      if (seen.has(key)) continue;
      regions += 1;
      const stack = [key];
      seen.add(key);
      while (stack.length) {
        const [gx, gy] = stack.pop().split(",").map(Number);
        if (set.has(`${gx},${gy}`)) cellsTotal += 0; // yalnız bileşen sayımı
        for (let dx = -1; dx <= 1; dx += 1) {
          for (let dy = -1; dy <= 1; dy += 1) {
            const nk = `${gx + dx},${gy + dy}`;
            if (!grown.has(nk) || seen.has(nk)) continue;
            seen.add(nk);
            stack.push(nk);
          }
        }
      }
    }
  }
  return regions;
}

function runCase(file, tag, res, out) {
  const text = fs.readFileSync(path.join(RECORDINGS, file), "utf8");
  const rows = parseRecording(text).rows;
  if (rows.length < 200) return;
  const framed = stepGridPoints({ rows, frame: FRAME, valueIndex: 3 });
  const grid = buildDataGrid({ points: framed.points, frame: FRAME, gridRes: res });
  const cells = grid.cells;
  const params = calculateSensitivityParameters(50);
  const sh = shuffled(cells.map((c) => Number(c.magnetic)));
  const row = { tag, res: grid.gridRes, cellM: Math.round((FRAME.widthM / grid.gridRes) * 1000) / 1000 };
  for (const kind of ["R", "C"]) {
    const use = kind === "R" ? cells : cells.map((c, i) => ({ ...c, magnetic: sh[i] }));
    const stats = computeGridStats(use);
    const lowStats = robustGridStats(use);
    const clusters = clusterSeeds(use, stats, params.seedZ, grid.gridRes, lowStats, LOW_FIELD_K);
    const valueMap = valueMapFor(use);
    const feats = clusters.map((cl) => {
      const useLow = cl.sign < 0;
      const mean = useLow ? lowStats.center ?? lowStats.median ?? 0 : stats.mean ?? 0;
      const sigma = useLow ? lowStats.sigma : stats.std;
      const coh = clusterCohesion(cl, { valueMap, mean, sigma, gridRes: grid.gridRes });
      const ratio = cohesionRatio(cl, { valueMap, mean, sigma, gridRes: grid.gridRes });
      return { cluster: cl, area: cl.cells.length, coh, ratio };
    });
    const gated = feats.filter((f) => Number.isFinite(f.coh) && f.coh >= MIN_CLUSTER_COHESION);
    row[`aday${kind}`] = clusters.length;
    row[`kapi${kind}`] = gated.length;
    row[`alanToplam${kind}`] = gated.reduce((a, f) => a + f.area, 0);
    row[`buyuk${kind}`] = gated.filter((f) => f.area >= 2).length;
    // Bölge birleştirme (≤1 hücre boşluk) — kapı sonrası sayı.
    row[`birlesik${kind}`] = mergedRegions(gated.map((f) => f.cluster), 1);
    for (const t of RATIOS) {
      row[`kapiOran${t}_${kind}`] = gated.filter((f) => Number.isFinite(f.ratio) && f.ratio >= t).length;
      row[`birlesikOran${t}_${kind}`] = mergedRegions(
        gated.filter((f) => Number.isFinite(f.ratio) && f.ratio >= t).map((f) => f.cluster),
        1,
      );
    }
  }
  out.push(row);
}

describe.skipIf(!RUN)("mekânsal kapı — kural adayları", () => {
  it(
    "4 kayıt × 4 hücre boyu · gerçek vs karıştırılmış kontrol sayımı",
    () => {
      const rows = [];
      for (const [file, tag] of CASES) {
        for (const res of RES_LIST) runCase(file, tag, res, rows);
      }
      const head = [
        "kayıt | res | hücre m | aday R/C | kapı0,5 R/C | birleşik R/C | alan R/C | alan>=2 R/C",
        ...RATIOS.map((t) => `kapı+oran${t} R/C`),
        ...RATIOS.map((t) => `birleşik+oran${t} R/C`),
      ];
      const lines = [head.join(" | ")];
      for (const r of rows) {
        lines.push(
          [
            r.tag,
            r.res,
            r2(r.cellM),
            `${r.adayR}/${r.adayC}`,
            `${r.kapiR}/${r.kapiC}`,
            `${r.birlesikR}/${r.birlesikC}`,
            `${r.alanToplamR}/${r.alanToplamC}`,
            `${r.buyukR}/${r.buyukC}`,
            ...RATIOS.map((t) => `${r[`kapiOran${t}_R`]}/${r[`kapiOran${t}_C`]}`),
            ...RATIOS.map((t) => `${r[`birlesikOran${t}_R`]}/${r[`birlesikOran${t}_C`]}`),
          ].join(" | "),
        );
      }
      // eslint-disable-next-line no-console
      console.log(lines.join("\n"));
      expect(rows.length).toBeGreaterThan(0);
    },
    240000,
  );
});
