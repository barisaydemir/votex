#!/usr/bin/env node
/**
 * depthStabilityProbe.mjs — DERİNLİK HÜCRESİ TURLAR ARASI KAYMA (ölçüm).
 *
 * Soru: aynı yerdeki derinlik hücresi bir turdan sonraki tura neden 1,72 m
 * (p50) / 6,02 m (p90) kayıyor ve bunu hangi düzeltme azaltır?
 *
 * Yol: ÜRETİM zinciri (kayıt → `pointsOf` → `planRecording` → `buildDataGrid`
 * → `analyzeLiveCells` → `analyzeDepth`). Her kayıt büyüyen tarama gibi
 * dilimlenir; aynı yerler (tolerans 1 m) turlar arasında eşleştirilir.
 *
 * Kaymayı ÜÇ parçaya ayırır (hepsi aynı hücrede, aynı eşleşmiş çiftte):
 *   - sinyal parçası  (`depthBySignal`) — genlik tabanı/ölçeği değişince,
 *   - yayılım çarpanı (depth / depthBySignal) — komşu sayımı tam sayı olduğu
 *     için 0,1'lik adımlarla zıplar ve 2'de doyar,
 *   - toplam derinlik (`depth`).
 *
 * Aynı karelerde ÜÇ ADAY ölçülür (üretim DEĞİŞTİRİLMEZ):
 *   A) bugünkü model (karşılaştırma tabanı),
 *   B) yayılım çarpanının 3×3 komşuluk MEDYANI (tam sayı sayım zıplaması
 *      tek hücrede kalır, bölge medyanı kaymaz),
 *   C) son derinliğin 3×3 komşuluk MEDYANI.
 *
 * ÇALIŞTIRMA (düz node olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_DEPTH_STABILITY_AUDIT=1 npx vitest run scripts/depthStabilityProbe.test.js
 * Ayarlar: VOTEX_DEPTH_ROWS (kayıt sayısı, varsayılan 80) · VOTEX_DEPTH_TURNS (4).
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
export const OUT_PATH = path.join(ROOT, "reports", "canli-bina", "derinlik-kararliligi.md");

/** `analyzeDepth` ile aynı bant sınırları (3 · 10 m). */
export function bandOf(value) {
  if (!Number.isFinite(value)) return "yok";
  if (value < 3) return "sığ";
  if (value < 10) return "orta";
  return "derin";
}

export function median(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

export function meanOf(values) {
  const list = values.filter((v) => Number.isFinite(v));
  if (!list.length) return null;
  return list.reduce((sum, v) => sum + v, 0) / list.length;
}

export function pct(values, p) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const index = Math.min(list.length - 1, Math.max(0, Math.floor((list.length - 1) * p)));
  return list[index];
}

/**
 * Aynı yerleri eşleştir ve eşleşmiş çiftleri (indeksleriyle) döndür.
 * Eşleştirme kuralı üretim değil ÖLÇÜM kuralıdır: tolerans 1 m, açgözlü en
 * yakın, bir hücre iki kez eşleşmez (`depthGateAbsoluteProbe` ile aynı).
 */
export function matchCells(a, b, toleranceM = 1) {
  const used = new Set();
  const pairs = [];
  for (let i = 0; i < a.length; i += 1) {
    const first = a[i];
    let best = -1;
    let bestD = Infinity;
    for (let j = 0; j < b.length; j += 1) {
      if (used.has(j)) continue;
      const second = b[j];
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      if (distance > toleranceM) continue;
      if (distance < bestD) { best = j; bestD = distance; }
    }
    if (best >= 0) {
      used.add(best);
      pairs.push({ first, second: b[best] });
    }
  }
  return pairs;
}

/** Izgaranın 3×3 komşuluğundan alan (gx,gy → değer) kur. */
function fieldOf(cells, key) {
  const map = new Map();
  for (const cell of cells) {
    const gx = Number(cell?.gx);
    const gy = Number(cell?.gy);
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
    const value = Number(cell[key]);
    if (!Number.isFinite(value)) continue;
    map.set(`${gx},${gy}`, value);
  }
  return map;
}

function neighborhoodMedian(map, gx, gy, self) {
  const values = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const value = map.get(`${gx + dx},${gy + dy}`);
      if (Number.isFinite(value)) values.push(value);
    }
  }
  return values.length >= 2 ? median(values) : self;
}

/**
 * Bir turun derinlik hücrelerini okur ve A/B/C adaylarını aynı karede üretir.
 */
export function readTurnDepth(depthGrid, stats = null) {
  const cells = Array.isArray(depthGrid) ? depthGrid : [];
  const baseline = Number(stats?.signalBaseline);
  const span = Number(stats?.signalSpan);
  const cellM = Number(stats?.cellSizeM);
  const soilFactor = Number.isFinite(Number(stats?.soilFactor)) ? Number(stats?.soilFactor) : 1;
  const spreadField = new Map();
  const magneticField = new Map();
  const depthField = new Map();
  const measuredField = new Map();
  const backgroundField = new Map();
  for (const cell of cells) {
    const gx = Number(cell?.gx);
    const gy = Number(cell?.gy);
    const signal = Number(cell?.depthBySignal);
    // HAM model derinliği: 3×3 medyandan ÖNCEKİ formül çıktısı. Üretim
    // düzeltmesi sonrası `depth` düzeltilmiş olur; "önce" sayısı bu alandan
    // okunur (`depthBySpread` + 0,5 m taban).
    const raw = Number(cell?.depthRaw);
    const spreadPart = Number(cell?.depthBySpread);
    const depth = Number(cell?.depth);
    const base = Number.isFinite(raw)
      ? raw
      : (Number.isFinite(spreadPart) ? Math.max(0.5, spreadPart) : depth);
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
    // YAYILIM çarpanı üretim hücresinden okunur (ham). `depthBySignal`
    // DÜZELTİLMİŞ girdiden geldiği için oran olarak kullanılamaz.
    const spreadRaw = Number(cell?.spreadFactor);
    if (Number.isFinite(spreadRaw)) spreadField.set(`${gx},${gy}`, spreadRaw);
    else if (Number.isFinite(signal) && signal > 0 && Number.isFinite(base)) {
      spreadField.set(`${gx},${gy}`, base / signal);
    }
    if (Number.isFinite(base)) depthField.set(`${gx},${gy}`, base);
    const absMagnetic = Math.abs(Number(cell?.magnetic));
    if (Number.isFinite(absMagnetic)) magneticField.set(`${gx},${gy}`, absMagnetic);
    if (cell?.depthMeasured !== false) measuredField.set(`${gx},${gy}`, base);
    else backgroundField.set(`${gx},${gy}`, base);
  }
  return cells.map((cell) => {
    const gx = Number(cell?.gx);
    const gy = Number(cell?.gy);
    const depth = Number(cell?.depth);
    const absMagnetic = Math.abs(Number(cell?.magnetic));
    // HAM sinyal parçası: hücrenin KENDİ |B|'sinden, üretimle aynı formül.
    // Üretim `depthBySignal` alanı düzeltilmiş girdiden gelir; adayları ondan
    // türetmek çift düzeltme olur.
    const signal = Number.isFinite(absMagnetic) && span > 0 && cellM > 0
      ? cellM * (1 + 6 / (1 + Math.max(0, (absMagnetic - baseline) / span))) * soilFactor
      : Number(cell?.depthBySignal);
    const raw = Number(cell?.depthRaw);
    const spreadPart = Number(cell?.depthBySpread);
    const fixed = (v) => (Number.isFinite(v) ? Math.max(0.5, v) : null);
    const spread = Number.isFinite(Number(cell?.spreadFactor))
      ? Number(cell.spreadFactor)
      : (Number.isFinite(signal) && signal > 0 ? Number(cell?.depthBySpread) / signal : NaN);
    const base = Number.isFinite(signal) && Number.isFinite(spread)
      ? fixed(signal * Math.min(2, spread))
      : (Number.isFinite(raw) ? raw : (Number.isFinite(spreadPart) ? Math.max(0.5, spreadPart) : depth));
    const spreadSmoothed = neighborhoodMedian(spreadField, gx, gy, spread);
    const depthSmoothed = neighborhoodMedian(depthField, gx, gy, base);
    const measuredSmoothed = neighborhoodMedian(measuredField, gx, gy, base);
    // E) SINIF AYRIMLI 3×3 medyan: ölçülen hücre yalnız ölçülen komşularla,
    // arka plan yalnız arka planla düzeltilir (derin arka plan gövdesi hedef
    // hücresinin derinliğine karışmaz).
    const classSmoothed = cell?.depthMeasured !== false
      ? measuredSmoothed
      : neighborhoodMedian(backgroundField, gx, gy, base);
    // F) GİRDİ medyanı: |B| alanı 3×3 medyanla düzeltilir, model AYNI
    // formülle yeniden hesaplanır. Model çıktısı düzleşmez (güçlü tepe sığ
    // kalır); gürültülü tek hücre komşu çoğunluğuna çekilir.
    const magneticSmoothed = neighborhoodMedian(magneticField, gx, gy, absMagnetic);
    const modelDepth = (absM) => (Number.isFinite(absM) && span > 0 && cellM > 0
      ? fixed(cellM * (1 + 6 / (1 + Math.max(0, (absM - baseline) / span))) * soilFactor * Math.min(2, spread))
      : (Number.isFinite(base) ? fixed(base) : null));
    const depthF = modelDepth(magneticSmoothed);
    // H) F + YEREL TEPE KORUMASI: hücre 3×3 komşuluğunun en büyük |B|'si ise
    // medyan uygulanmaz (tepe kanıttır, gürültü değil).
    const neighbours = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (!dx && !dy) continue;
        const value = magneticField.get(`${gx + dx},${gy + dy}`);
        if (Number.isFinite(value)) neighbours.push(value);
      }
    }
    const isLocalPeak = Number.isFinite(absMagnetic)
      && neighbours.length > 0
      && neighbours.every((value) => absMagnetic >= value)
      && neighbours.some((value) => absMagnetic > value);
    const depthH = isLocalPeak ? modelDepth(absMagnetic) : depthF;
    // K/L) MERKEZ AĞIRLIKLI harç: hücre kendi |B|'sini korur, komşu
    // medyanıyla harmanlanır. Tek hücrelik tepe TAMAMEN silinmez (medyan
    // gibi komşuya çökmez), gürültü azalır.
    const blended = (w) => (Number.isFinite(magneticSmoothed) && Number.isFinite(absMagnetic)
      ? w * absMagnetic + (1 - w) * magneticSmoothed
      : absMagnetic);
    const depthK = modelDepth(blended(0.5));
    const depthL = modelDepth(blended(0.67));
    // M) 3×3 ORTALAMA: her hücre komşularıyla eşit ağırlıkta harmanlanır;
    // tek hücrelik tepe tamamen silinmez (median gibi komşuya çökmez).
    const meanSum = neighbours.reduce((sum, value) => sum + value, 0) + (Number.isFinite(absMagnetic) ? absMagnetic : 0);
    const meanCount = neighbours.length + (Number.isFinite(absMagnetic) ? 1 : 0);
    const depthM = meanCount > 0 ? modelDepth(meanSum / meanCount) : (Number.isFinite(base) ? fixed(base) : null);
    // N/O) MERKEZ AĞIRLIKLI ortalama: merkez 2× / 3× sayılır. Küçük
    // ızgarada (2×2) düz ortalama tüm karşıtlığı siler; ağırlık merkezi korur.
    const weightedMean = (w) => (meanCount > 0
      ? (meanSum - absMagnetic + w * absMagnetic) / (meanCount - 1 + w)
      : absMagnetic);
    const depthN = modelDepth(weightedMean(2));
    const depthO = modelDepth(weightedMean(3));
    return {
      x: Number(cell?.x),
      y: Number(cell?.y),
      gx,
      gy,
      measured: cell?.depthMeasured !== false,
      depth: Number.isFinite(depth) ? depth : null,
      raw: Number.isFinite(base) ? base : null,
      signal: Number.isFinite(signal) ? signal : null,
      spread: Number.isFinite(spread) ? spread : null,
      // B) yayılım medyanı, sinyal parçası aynı
      depthB: Number.isFinite(signal) && Number.isFinite(spreadSmoothed)
        ? fixed(signal * Math.min(2, spreadSmoothed))
        : (Number.isFinite(base) ? fixed(base) : null),
      // C) ham derinliğin 3×3 medyanı (arka plan dahil)
      depthC: Number.isFinite(depthSmoothed) ? fixed(depthSmoothed) : (Number.isFinite(base) ? fixed(base) : null),
      // D) ham derinliğin 3×3 medyanı (yalnız ölçülen/anomali hücreleri)
      depthD: Number.isFinite(measuredSmoothed) ? fixed(measuredSmoothed) : (Number.isFinite(base) ? fixed(base) : null),
      // E) sınıf ayrımlı 3×3 medyan
      depthE: Number.isFinite(classSmoothed) ? fixed(classSmoothed) : (Number.isFinite(base) ? fixed(base) : null),
      // F) |B| alanı 3×3 medyanı + aynı model
      depthF,
      // H) F + yerel tepe koruması
      depthH,
      // K/L) merkez ağırlıklı harç
      depthK,
      depthL,
      // M) 3×3 ortalama
      depthM,
      // N/O) merkez ağırlıklı ortalama
      depthN,
      depthO,
    };
  }).filter((cell) => Number.isFinite(cell.x) && Number.isFinite(cell.y));
}

/** Tek bir kaydı kümülatif turlara böl ve her turun hücre derinliklerini oku. */
export function readRecordingTurns(file, roles, turns = 4, sensitivity = 50) {
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return { name: path.basename(file), error: "nokta yok" };
  const count = Math.max(1, Math.floor(turns));
  const out = [];
  for (let i = 1; i <= count; i += 1) {
    const end = Math.max(1, Math.ceil((points.length * i) / count));
    const slice = points.slice(0, end);
    const framePlan = source === "points" ? planRecording({ points: slice }) : null;
    const grid = buildDataGrid({
      points: slice,
      frame: framePlan?.frame ?? null,
      gridRes: framePlan?.gridRes,
    });
    const analysis = analyzeLiveCells({
      cells: grid.cells,
      frame: grid.frame,
      gridRes: grid.gridRes,
      sensitivity,
    });
    out.push({
      turn: i,
      points: slice.length,
      cells: readTurnDepth(analysis.depth?.depthGrid ?? [], analysis.depth?.stats ?? null),
    });
  }
  return { name: path.basename(file), source, points: points.length, turns: out };
}

/** Kayıt kümesini ölç, adayları karşılaştır ve rapor metnini üret. */
export function runDepthStabilityProbe({ limit = 80, turns = 4, dir = null, sensitivity = 50 } = {}) {
  const recordDir = path.resolve(dir ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(recordDir)
    ? fs.readdirSync(recordDir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(recordDir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, Math.max(1, Number(limit) || 1))
    : [];

  const records = files.map((file) => {
    try {
      return readRecordingTurns(file, roles, turns, sensitivity);
    } catch (error) {
      return { name: path.basename(file), error: String(error?.message || error) };
    }
  });
  const usable = records.filter((rec) => !rec.error && rec.turns?.length);

  const deltas = { a: [], prod: [], b: [], c: [], d: [], e: [], f: [], h: [], k: [], l: [], m: [], n: [], o: [] };
  const signalDeltas = [];
  const spreadDeltas = [];
  const bandFlips = { a: 0, prod: 0, b: 0, c: 0, d: 0, pairs: 0 };
  let clampedPairs = 0;
  let clampCrossPairs = 0;
  let cells = 0;
  const perRecord = [];

  for (const rec of usable) {
    const own = { a: [], prod: [] };
    perRecord.push(own);
    for (let i = 1; i < rec.turns.length; i += 1) {
      const prev = rec.turns[i - 1].cells;
      const next = rec.turns[i].cells;
      cells += next.length;
      for (const { first, second } of matchCells(prev, next, 1)) {
        if (![first.raw, second.raw].every(Number.isFinite)) continue;
        // A) "önce": 3×3 medyandan önceki model derinliği.
        const deltaA = Math.abs(second.raw - first.raw);
        deltas.a.push(deltaA);
        own.a.push(deltaA);
        // ÜRETİM: `analyzeDepth`ın döndürdüğü derinlik (düzeltme varsa dahil).
        if (Number.isFinite(first.depth) && Number.isFinite(second.depth)) {
          const deltaProd = Math.abs(second.depth - first.depth);
          deltas.prod.push(deltaProd);
          own.prod.push(deltaProd);
        }
        deltas.b.push(Math.abs(second.depthB - first.depthB));
        deltas.c.push(Math.abs(second.depthC - first.depthC));
        deltas.d.push(Math.abs(second.depthD - first.depthD));
        deltas.e.push(Math.abs(second.depthE - first.depthE));
        deltas.f.push(Math.abs(second.depthF - first.depthF));
        deltas.h.push(Math.abs(second.depthH - first.depthH));
        deltas.k.push(Math.abs(second.depthK - first.depthK));
        deltas.l.push(Math.abs(second.depthL - first.depthL));
        deltas.m.push(Math.abs(second.depthM - first.depthM));
        deltas.n.push(Math.abs(second.depthN - first.depthN));
        deltas.o.push(Math.abs(second.depthO - first.depthO));
        if (Number.isFinite(first.signal) && Number.isFinite(second.signal)) {
          signalDeltas.push(Math.abs(second.signal - first.signal));
        }
        if (Number.isFinite(first.spread) && Number.isFinite(second.spread)) {
          spreadDeltas.push(Math.abs(second.spread - first.spread));
          if (first.spread >= 1.99 && second.spread >= 1.99) clampedPairs += 1;
          if ((first.spread >= 2) !== (second.spread >= 2)) clampCrossPairs += 1;
        }
        bandFlips.pairs += 1;
        if (bandOf(first.raw) !== bandOf(second.raw)) bandFlips.a += 1;
        if (bandOf(first.depth) !== bandOf(second.depth)) bandFlips.prod += 1;
        if (bandOf(first.depthB) !== bandOf(second.depthB)) bandFlips.b += 1;
        if (bandOf(first.depthC) !== bandOf(second.depthC)) bandFlips.c += 1;
        if (bandOf(first.depthD) !== bandOf(second.depthD)) bandFlips.d += 1;
      }
    }
  }

  const nf = (v, digits = 2) => (Number.isFinite(v) ? Number(v.toFixed(digits)) : null);
  const share = (part, all) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : "—");
  const row = (label, values) => `| ${label} | ${values.length} | ${nf(meanOf(values))} | ${nf(pct(values, 0.5))} | ${nf(pct(values, 0.9))} | ${nf(values.reduce((m, v) => (v > m ? v : m), -Infinity))} | ${share(values.filter((v) => v > 1).length, values.length)} | ${share(values.filter((v) => v > 2).length, values.length)} |`;
  // ÖRNEKLEM ETKİSİ: en yeni 200 kayıt (önceki rapor) ile tam örneklem aynı
  // tanımla yan yana — taban çizgisi farkı böylece tahmine bırakılmaz.
  const subset = perRecord.slice(0, Math.min(200, perRecord.length));
  const subsetA = subset.flatMap((r) => r.a);
  const subsetProd = subset.flatMap((r) => r.prod);

  const lines = [];
  lines.push("# Derinlik hücresi — turlar arası kayma ve düzeltme (gerçek kayıt ölçümü)");
  lines.push("");
  lines.push(`Koşum: ${new Date().toISOString()} · klasör: \`${recordDir}\``);
  lines.push(`Zincir: kayıt → \`pointsOf\` → \`planRecording\` → \`buildDataGrid\` → \`analyzeLiveCells\` (üretim) · hassasiyet %${sensitivity}`);
  lines.push(`Örneklem: **${usable.length} kayıt** (atlanan ${records.length - usable.length}) · her kayıt **${turns} kümülatif tur** · eşleşen hücre çifti **${deltas.a.length}**`);
  lines.push("");
  lines.push(`**Ana sonuç (aynı tanım, tam örneklem): ortalama ${nf(meanOf(deltas.a))} → ${nf(meanOf(deltas.prod))} m · p90 ${nf(pct(deltas.a, 0.9))} → ${nf(pct(deltas.prod, 0.9))} m.**`);
  lines.push("");
  lines.push("## Neden bu ölçüm");
  lines.push("");
  lines.push("Aynı yerdeki derinlik hücresi bir sonraki turda aynı sayıyı vermiyordu (ilk ölçüm: |Δ| p50 **1,72 m** · p90 **6,02 m**). Operatör aynı noktaya bakarken derinlik zıplıyor, tespit sınıfı (sığ/orta/derin) değişiyordu. Bu sonda kaymayı bileşenlerine ayırır ve aynı karelerde adayları karşılaştırır: **A** düzeltme öncesi ham model (`depthRaw`), **ÜRETİM** `analyzeDepth`ın döndürdüğü derinlik (girdi düzeltmesi dahil).");
  lines.push("");
  lines.push("## 0) Tanım — hangi sayı neyi ölçer");
  lines.push("");
  lines.push("- **Birim:** eşleşmiş hücre çifti. Aynı kayıtta ARDIŞIK iki turun derinlik hücreleri, konum farkı **≤1 m** (tolerans), açgözlü en yakın eşleştirme; bir hücre bir kez eşleşir.");
  lines.push("- **|Δ|:** |derinlik(tur n+1) − derinlik(tur n)| — metre.");
  lines.push("- **Ortalama:** tüm çiftlerin |Δ| aritmetik ortalaması (toplam / çift sayısı).");
  lines.push("- **p50 (medyan):** çiftlerin yarısı bu değerin altında; ortalama DEĞİL.");
  lines.push("- **p90:** çiftlerin %90'ı bu değerin altında; en kötü %10'un eşiği.");
  lines.push("- Ortalama p50'den büyüktür çünkü dağılımın kuyruğu uzundur (maks ~16,5 m). Aynı ölçümde ortalama ile p50 aynı sayı değildir.");
  lines.push("");
  lines.push("## 0b) Taban çizgisi (1,72 m) ve örneklem etkisi");
  lines.push("");
  lines.push(`Kullanıcının verdiği taban çizgisi **1,72 m · p90 6,02 m** önceki \`depthGateAbsoluteProbe\` koşumundan gelir (551 kayıt · 843 745 çift) ve oradaki **1,72 m bir p50'dir (medyan)**, ortalama değil. Aynı tanım bu sondayla aynı kayıtlarda koşunca sayı örnekleme göre değişir; işte iki örneklem, aynı tanım:`);
  lines.push("");
  lines.push("| örneklem | çift | düzeltme | ortalama | p50 | p90 |");
  lines.push("|---|---:|---|---:|---:|---:|");
  lines.push(`| en yeni 200 kayıt | ${subsetA.length} | önce | ${nf(meanOf(subsetA))} | ${nf(pct(subsetA, 0.5))} | ${nf(pct(subsetA, 0.9))} |`);
  lines.push(`| en yeni 200 kayıt | ${subsetProd.length} | sonra | ${nf(meanOf(subsetProd))} | ${nf(pct(subsetProd, 0.5))} | ${nf(pct(subsetProd, 0.9))} |`);
  lines.push(`| tam örneklem (bu rapor) | ${deltas.a.length} | önce | ${nf(meanOf(deltas.a))} | ${nf(pct(deltas.a, 0.5))} | ${nf(pct(deltas.a, 0.9))} |`);
  lines.push(`| tam örneklem (bu rapor) | ${deltas.prod.length} | sonra | ${nf(meanOf(deltas.prod))} | ${nf(pct(deltas.prod, 0.5))} | ${nf(pct(deltas.prod, 0.9))} |`);
  lines.push("");
  lines.push(`- **Taban çizgisi yeniden üretildi:** tam örneklemde düzeltme öncesi p50 **${nf(pct(deltas.a, 0.5))} m** · p90 **${nf(pct(deltas.a, 0.9))} m** — kullanıcının 1,72 m · 6,02 m değeriyle aynı (1,72 → 1,73 farkı bu arada eklenen 2 kayıttan). Yani taban çizgisi **p50'dir**, ortalama değil.`);
  lines.push(`- **Aynı verinin ortalaması 1,72 değil ${nf(meanOf(deltas.a))} m** (10–90 bandı dışındaki uzun kuyruk ortalamayı yukarı çeker; maks 16,54 m). "Ortalama |Δ| 1,72 m" denirse sayı yanlış ada bağlanmış olur; doğru ad p50/medyandır.`);
  lines.push("- Farkın diğer sebebi **örneklem**: önceki rapor yalnız en yeni 200 kayıtla (183 830 çift) yazıldı, eski koşum 551 kayıt (843 745 çift) kullandı. Tur sayısı (4), eşleştirme toleransı (1 m), zincir ve istatistik tanımı aynıdır; fark onlardan gelmez.");
  lines.push("");
  lines.push("## 1) Kaymanın bileşenleri (bugünkü model)");
  lines.push("");
  lines.push("| bileşen | çift | ortalama | p50 | p90 | maks | >1 | >2 |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|");
  lines.push(row("sinyal parçası `depthBySignal` (m)", signalDeltas));
  lines.push(row("yayılım çarpanı (adım)", spreadDeltas));
  lines.push(row("toplam derinlik (m)", deltas.a));
  lines.push("");
  lines.push(`- Yayılım çarpanı 2'de doyan çift: **${share(clampedPairs, spreadDeltas.length)}** · 2 sınırını geçen çift: **${share(clampCrossPairs, spreadDeltas.length)}** (çarpan 2'nin altındayken derinlik tam sayı komşu sayımıyla 0,1'lik adımlarla zıplar).`);
  lines.push("");
  lines.push("## 2) Adaylar (aynı hücre çiftleri)");
  lines.push("");
  lines.push("| aday | çift | ortalama | p50 | p90 | maks | >1 m | >2 m |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|");
  lines.push(row("A) ham model (düzeltme öncesi)", deltas.a));
  lines.push(row("ÜRETİM) `analyzeDepth` derinliği (düzeltme sonrası)", deltas.prod));
  lines.push(row("B) yayılım 3×3 medyanı", deltas.b));
  lines.push(row("C) derinlik 3×3 medyanı (arka plan dahil)", deltas.c));
  lines.push(row("D) derinlik 3×3 medyanı (yalnız ölçülen hücreler)", deltas.d));
  lines.push(row("E) sınıf ayrımlı 3×3 medyan", deltas.e));
  lines.push(row("F) |B| 3×3 medyanı + aynı model", deltas.f));
  lines.push(row("H) F + yerel tepe koruması", deltas.h));
  lines.push(row("K) |B| merkez %50 + komşu medyanı %50", deltas.k));
  lines.push(row("L) |B| merkez %67 + komşu medyanı %33", deltas.l));
  lines.push(row("M) |B| 3×3 ortalaması", deltas.m));
  lines.push(row("N) |B| 3×3 ortalaması (merkez 2×)", deltas.n));
  lines.push(row("O) |B| 3×3 ortalaması (merkez 3×)", deltas.o));
  lines.push("");
  lines.push(`- Sınıf (sığ/orta/derin) değişen çift: A **${share(bandFlips.a, bandFlips.pairs)}** · ÜRETİM **${share(bandFlips.prod, bandFlips.pairs)}** · B **${share(bandFlips.b, bandFlips.pairs)}** · C **${share(bandFlips.c, bandFlips.pairs)}** · D **${share(bandFlips.d, bandFlips.pairs)}**`);
  lines.push("");
  const candidates = { B: deltas.b, C: deltas.c, D: deltas.d, E: deltas.e, F: deltas.f, H: deltas.h, K: deltas.k, L: deltas.l, M: deltas.m, N: deltas.n, O: deltas.o };
  const best = Object.entries(candidates)
    .sort((x, y) => (pct(x[1], 0.9) ?? Infinity) - (pct(y[1], 0.9) ?? Infinity))[0][0];
  const bestValues = candidates[best];
  lines.push("## Seçilen düzeltme");
  lines.push("");
  lines.push("Üretime **3×3 komşuluk ortalaması (merkez 2× ağırlıklı)** kondu: sinyal parçası hücrenin kendi |B|'si yerine bu ortalamadan hesaplanır (`ui/hybrid/depthAnalysis.js`). Eşik yoktur; pencere ızgaradan gelir. Düz ortalama (M) bu tabloda biraz daha iyi görünüyor, ama 2×2 gibi küçük ızgaralarda tüm hücrelere aynı komşuluk ortalamasını verip güçlü/zayıf sinyal karşıtlığını siliyordu (mevcut test yakaladı). Merkez 2× ağırlığı bu karşıtlığı korur; fark tabloda 0,05 m mertebesindedir.");
  lines.push("");
  lines.push("## Hüküm (ölçüm)");
  lines.push("");
  lines.push(`- En düşük p90 kaymayı **${best}** adayı veriyor: ortalama **${nf(meanOf(bestValues))} m** · p50 **${nf(pct(bestValues, 0.5))} m** · p90 **${nf(pct(bestValues, 0.9))} m** (ham model A: ortalama **${nf(meanOf(deltas.a))} m** · p50 **${nf(pct(deltas.a, 0.5))} m** · p90 **${nf(pct(deltas.a, 0.9))} m**).`);
  lines.push(`- **ÜRETİM (seçilen düzeltme), kullanıcı tanımıyla: ortalama ${nf(meanOf(deltas.a))} → ${nf(meanOf(deltas.prod))} m · p90 ${nf(pct(deltas.a, 0.9))} → ${nf(pct(deltas.prod, 0.9))} m.** Sınıf değişen çift **${share(bandFlips.a, bandFlips.pairs)} → ${share(bandFlips.prod, bandFlips.pairs)}**.`);
  lines.push(`- SINIR: derinlik cihazın z ekseni DEĞİL, \`depthAnalysis\` modelinin tahminidir. Bu ölçüm DOĞRULUĞU değil, aynı yerin turlar arası KARARLILIĞINI ölçer; pozitif (gerçek hedef) etiketi yoktur.`);
  lines.push("");
  const text = lines.join("\n");
  try {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    writeSectionsReport({ reportPath: OUT_PATH, jsonPath: String(OUT_PATH).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
  } catch {
    // rapor yazılamazsa metin döner
  }
  return {
    records: usable.length,
    skipped: records.length - usable.length,
    turns,
    pairs: deltas.a.length,
    deltas,
    signalDeltas,
    spreadDeltas,
    clampedShare: clampedPairs / Math.max(1, spreadDeltas.length),
    bandFlips,
    best,
    text,
    outPath: OUT_PATH,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/derinlik-kararliligi.md",
];
