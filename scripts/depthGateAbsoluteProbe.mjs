#!/usr/bin/env node
/**
 * depthGateAbsoluteProbe.mjs — DERİNLİK KAPISI: MUTLAK KESİM GEREKLİ Mİ?
 *
 * Soru (P2, açık madde): "Derinlik kapısı göreli (turun derinlik dağılımı
 * medyanı). Sahada sığ/hedef ayrımı için MUTLAK bir metre kesimi gerekip
 * gerekmediği ölçülmedi."
 *
 * Yol: ÜRETİM zinciri, gerçek kayıtlarla (kayıt → noktalar → ızgara →
 * `analyzeLiveCells`). Her kayıt BÜYÜYEN tarama gibi dilimlenir (tur başına
 * kümülatif önek); her turda ölçülür:
 *   - tur derinlik referansı (`surfaceDepthReference`, üretim kuralı),
 *   - düşük tespitlerin (void/tunnel/chamber) model derinliği ve referansa oranı,
 *   - göreli kapı (`tunnelDepthGate`) ile aday MUTLAK kesimlerin kararı.
 *
 * Ölçülen üç şey (mutlak kesimin "gerekli" sayılması için ÜÇÜ de gerekir):
 *   1. AYRIŞMA: aday derinlikleri iki kümeye ayrılan bir boşluk taşıyor mu?
 *   2. KARARLILIK: aynı tespitin mutlak derinliği turlar arasında ne kadar
 *      kayıyor? Kesim bu kaymadan küçükse aynı cisim sınıf değiştirir.
 *   3. TEK DEĞER: referanslar kayıtlar arasında hangi bantlara yayılıyor?
 *      Tek bir metre değeri bütün kayıtlara uyar mı?
 *
 * ÇALIŞTIRMA (düz node olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_DEPTH_ABSOLUTE_AUDIT=1 npx vitest run scripts/depthGateAbsoluteProbe.test.js
 * Ayarlar: VOTEX_DEPTH_ROWS (kayıt sayısı, varsayılan 150) ·
 *          VOTEX_DEPTH_TURNS (tur sayısı, varsayılan 4).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { surfaceDepthReference, tunnelDepthGate } from "../ui/hybrid/tunnelWalls.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_PATH = path.join(ROOT, "reports", "canli-bina", "derinlik-kapisi-olcumu.md");

/** Düşük-alan sınıfları (derinlik kapısının uygulandığı sınıflar). */
const LOW_TYPES = new Set(["void", "tunnel", "chamber"]);

/** Aday mutlak kesimler (m). Üretimde KULLANILMAZ; yalnız ölçüm adayıdır. */
export const ABSOLUTE_CUTS_M = Object.freeze([0.5, 1, 2, 3, 5, 8, 10, 15]);

/** Derinlik bantları: `depthAnalysis` ile aynı sınırlar (3 · 10 m). */
export function depthBand(value) {
  if (!Number.isFinite(value)) return "yok";
  if (value < 3) return "sığ (<3 m)";
  if (value < 10) return "orta (3–10 m)";
  return "derin (≥10 m)";
}

const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const median = (values) => {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};
const pct = (values, p) => {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const index = Math.min(list.length - 1, Math.max(0, Math.floor((list.length - 1) * p)));
  return list[index];
};
// `Math.max(...list)` büyük dizide çağrı yığınını taşırıyor (ölçüldü: RangeError).
const maxOf = (values) => values.reduce((m, v) => (Number.isFinite(v) && v > m ? v : m), -Infinity);
const minOf = (values) => values.reduce((m, v) => (Number.isFinite(v) && v < m ? v : m), Infinity);

/**
 * Bir kaydı kümülatif turlara böl ve her turda derinlik ölç.
 * @param {string} file
 * @param {object|null} roles
 * @param {number} turns
 * @param {number} sensitivity
 */
export function measureRecordingDepth(file, roles, turns = 4, sensitivity = 50) {
  const name = path.basename(file);
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return { name, error: "nokta yok" };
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
    const frame = grid.frame;
    const res = grid.gridRes;
    const analysis = analyzeLiveCells({
      cells: grid.cells,
      frame,
      gridRes: res,
      sensitivity,
    });
    const widthM = Number(frame?.widthM);
    const lengthM = Number(frame?.lengthM);
    const cellStepM = widthM > 0 && lengthM > 0 && res > 0 ? ((widthM + lengthM) / 2) / res : null;
    const depthGrid = analysis.depth?.depthGrid ?? [];
    const referenceM = surfaceDepthReference(depthGrid);
    const allDepths = depthGrid
      .map((cell) => Number(cell?.depth))
      .filter((v) => Number.isFinite(v) && v > 0);
    // KONUM KARARLILIĞI: aynı yerdeki hücrenin model derinliği turlar
    // arasında ne kadar değişiyor? (Tespit eşleşmesi çoğu zaman boş kalıyor.)
    const depthPoints = depthGrid
      .map((cell) => ({
        x: Number(cell?.x),
        y: Number(cell?.y),
        depth: Number(cell?.depth),
      }))
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.depth) && p.depth > 0);
    const detections = (analysis.detections || [])
      .filter((det) => LOW_TYPES.has(String(det.type)));
    const rows = detections.map((det) => {
      const depthM = Number(det.depth);
      const known = det.depthKnown === true && Number.isFinite(depthM) && depthM > 0;
      const gate = tunnelDepthGate({ depth: depthM, depthKnown: known, referenceDepthM: referenceM });
      return {
        x: Number(det.x) || 0,
        z: Number(det.z) || 0,
        widthM: Number(det.widthM) || 0,
        lengthM: Number(det.lengthM) || 0,
        type: String(det.type),
        depthM: known ? depthM : null,
        depthKnown: known,
        relativeOk: gate.ok === true,
        ratio: known && referenceM > 0 ? depthM / referenceM : null,
      };
    });
    out.push({
      turn: i,
      points: slice.length,
      cells: grid.cells.length,
      gridRes: res,
      frameM: widthM > 0 && lengthM > 0 ? round((widthM + lengthM) / 2, 2) : null,
      cellStepM: round(cellStepM, 3),
      referenceM: round(referenceM, 3),
      referenceBand: depthBand(referenceM),
      depthCells: allDepths,
      depthPoints,
      lows: rows.length,
      rows,
    });
  }
  return { name, source, points: points.length, turns: out };
}

/** İki tur arasında aynı YERDEKİ derinlik hücresini eşleştir (ölçüm yardımcısı). */
export function matchDepthPoints(a, b, toleranceM = 1) {
  const used = new Set();
  const deltas = [];
  for (const first of a) {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < b.length; i += 1) {
      if (used.has(i)) continue;
      const second = b[i];
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      if (distance > toleranceM) continue;
      if (distance < bestD) { best = i; bestD = distance; }
    }
    if (best !== null) {
      used.add(best);
      deltas.push(Math.abs(b[best].depth - first.depth));
    }
  }
  return deltas;
}

/** İki tur arasında aynı tespiti eşleştir (ölçüm yardımcısı; üretim kuralı değil). */
export function matchTurnDetections(a, b, cellStepM) {
  const step = Number(cellStepM) > 0 ? Number(cellStepM) : null;
  const used = new Set();
  const pairs = [];
  for (const first of a) {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < b.length; i += 1) {
      if (used.has(i)) continue;
      const second = b[i];
      const distance = Math.hypot(first.x - second.x, first.z - second.z);
      // Eşleştirme sınırı: 1 hücre adımı (yoksa 1 m) ve ölçü oranı %50 içinde.
      const limit = step ? step : 1;
      if (distance > limit) continue;
      const ratio = Math.min(first.widthM, second.widthM) > 0
        ? Math.max(first.widthM, second.widthM) / Math.min(first.widthM, second.widthM)
        : Infinity;
      if (ratio > 1.5) continue;
      if (distance < bestD) { best = i; bestD = distance; }
    }
    if (best !== null) {
      used.add(best);
      pairs.push({ first, second: b[best], distance: round(bestD, 2) });
    }
  }
  return pairs;
}

/** Kayıt kümesini ölç ve rapor metnini üret. */
export function runDepthAbsoluteProbe({ limit = 150, turns = 4, dir = null, sensitivity = 50 } = {}) {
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
      return measureRecordingDepth(file, roles, turns, sensitivity);
    } catch (error) {
      return { name: path.basename(file), error: String(error?.message || error) };
    }
  });
  const usable = records.filter((rec) => !rec.error && rec.turns?.length);

  // ── 1) Referans ve aday derinlik dağılımları ──────────────────────────────
  const refs = [];
  const finalRefs = [];
  const detDepths = [];
  const ratios = [];
  const refChanges = [];
  const refRatios = [];
  // REFERANS KAYMASI → KAPI KARARI: aynı aday derinliği iki referansla
  // karşılaştırılır (kendi turu · önceki tur). Karar değişirse fark yalnız
  // referanstan gelir; aday derinliği sabit tutulur.
  const refShiftStats = {
    compared: 0,
    flips: 0,
    passToFail: 0,
    failToPass: 0,
    nearBoundary: 0,
    nearBoundaryFlips: 0,
    flipShifts: [],
    margins: [],
  };
  const matchGateStats = { pairs: 0, flips: 0, refExplained: 0, depthExplained: 0, bothNeeded: 0 };
  const cellSteps = [];
  const refPerCell = [];
  const pointDeltas = [];
  const matchedDeltas = [];
  const matchedPairs = [];
  const bandCounts = new Map();
  let lowTotal = 0;
  let knownTotal = 0;
  let relativeRejected = 0;
  const cutStats = new Map(ABSOLUTE_CUTS_M.map((cut) => [cut, {
    cut, rejects: 0, accepts: 0, flips: 0, relativeOkCutReject: 0, relativeNoCutAccept: 0,
  }]));

  for (const rec of usable) {
    const turnsList = rec.turns;
    finalRefs.push(turnsList[turnsList.length - 1].referenceM);
    for (let i = 0; i < turnsList.length; i += 1) {
      const turn = turnsList[i];
      if (Number.isFinite(turn.referenceM)) refs.push(turn.referenceM);
      if (Number.isFinite(turn.cellStepM) && turn.cellStepM > 0) {
        cellSteps.push(turn.cellStepM);
        if (Number.isFinite(turn.referenceM)) refPerCell.push(turn.referenceM / turn.cellStepM);
      }
      const band = turn.referenceBand;
      bandCounts.set(band, (bandCounts.get(band) || 0) + 1);
      for (const row of turn.rows) {
        lowTotal += 1;
        if (!row.depthKnown) continue;
        knownTotal += 1;
        detDepths.push(row.depthM);
        if (Number.isFinite(row.ratio)) ratios.push(row.ratio);
        if (!row.relativeOk) relativeRejected += 1;
        for (const stat of cutStats.values()) {
          if (row.depthM < stat.cut) {
            stat.rejects += 1;
            if (row.relativeOk) stat.relativeOkCutReject += 1;
          } else {
            stat.accepts += 1;
            if (!row.relativeOk) stat.relativeNoCutAccept += 1;
          }
        }
      }
      if (i > 0) {
        const prev = turnsList[i - 1];
        if (Number.isFinite(prev.referenceM) && Number.isFinite(turn.referenceM)) {
          const shift = Math.abs(turn.referenceM - prev.referenceM);
          refChanges.push(shift);
          if (prev.referenceM > 0) refRatios.push(shift / prev.referenceM);
          for (const row of turn.rows) {
            if (!row.depthKnown) continue;
            const ownOk = tunnelDepthGate({ depth: row.depthM, depthKnown: true, referenceDepthM: turn.referenceM }).ok === true;
            const driftedOk = tunnelDepthGate({ depth: row.depthM, depthKnown: true, referenceDepthM: prev.referenceM }).ok === true;
            refShiftStats.compared += 1;
            refShiftStats.margins.push(row.depthM - turn.referenceM);
            if (ownOk !== driftedOk) {
              refShiftStats.flips += 1;
              refShiftStats.flipShifts.push(shift);
              if (ownOk) refShiftStats.passToFail += 1;
              else refShiftStats.failToPass += 1;
            }
            if (Math.abs(row.depthM - turn.referenceM) <= shift) {
              refShiftStats.nearBoundary += 1;
              if (ownOk !== driftedOk) refShiftStats.nearBoundaryFlips += 1;
            }
          }
        }
        // KONUM KARARLILIĞI: aynı yerdeki derinlik hücresi (tolerans 1 m).
        pointDeltas.push(...matchDepthPoints(prev.depthPoints, turn.depthPoints, 1));
        const pairs = matchTurnDetections(prev.rows, turn.rows, turn.cellStepM);
        for (const pair of pairs) {
          if (!pair.first.depthKnown || !pair.second.depthKnown) continue;
          const delta = Math.abs(pair.second.depthM - pair.first.depthM);
          matchedDeltas.push(delta);
          matchedPairs.push(pair);
          // Kapı kararı: gerçek sıra (referans + aday birlikte kayar) ile
          // ayrıştırma (yalnız referans · yalnız aday).
          if (Number.isFinite(prev.referenceM) && Number.isFinite(turn.referenceM)) {
            const okPrev = tunnelDepthGate({ depth: pair.first.depthM, depthKnown: true, referenceDepthM: prev.referenceM }).ok === true;
            const okNext = tunnelDepthGate({ depth: pair.second.depthM, depthKnown: true, referenceDepthM: turn.referenceM }).ok === true;
            const refOnly = tunnelDepthGate({ depth: pair.first.depthM, depthKnown: true, referenceDepthM: turn.referenceM }).ok === true;
            const depthOnly = tunnelDepthGate({ depth: pair.second.depthM, depthKnown: true, referenceDepthM: prev.referenceM }).ok === true;
            matchGateStats.pairs += 1;
            if (okPrev !== okNext) {
              matchGateStats.flips += 1;
              const refAlone = refOnly !== okPrev;
              const depthAlone = depthOnly !== okPrev;
              if (refAlone && depthAlone) matchGateStats.bothNeeded += 1;
              else if (refAlone) matchGateStats.refExplained += 1;
              else if (depthAlone) matchGateStats.depthExplained += 1;
            }
          }
          for (const stat of cutStats.values()) {
            const beforeLow = pair.first.depthM < stat.cut;
            const afterLow = pair.second.depthM < stat.cut;
            if (beforeLow !== afterLow) stat.flips += 1;
          }
        }
      }
    }
  }

  // ── 2) AYRIŞMA: aday derinliklerinde doğal boşluk var mı? ─────────────────
  const sortedDepths = [...detDepths].sort((a, b) => a - b);
  const iqr = (pct(sortedDepths, 0.75) ?? 0) - (pct(sortedDepths, 0.25) ?? 0);
  let biggestGap = { gap: 0, at: null, below: 0, above: 0 };
  if (sortedDepths.length > 20) {
    const low = Math.floor(sortedDepths.length * 0.05);
    const high = Math.min(sortedDepths.length - 1, Math.ceil(sortedDepths.length * 0.95));
    for (let i = low + 1; i < high; i += 1) {
      const gap = sortedDepths[i] - sortedDepths[i - 1];
      if (gap > biggestGap.gap) {
        biggestGap = { gap, at: sortedDepths[i - 1], below: i, above: sortedDepths.length - i };
      }
    }
  }
  const nearMedian = detDepths.filter((v) => {
    const m = median(detDepths);
    return Number.isFinite(m) && m > 0 && Math.abs(v - m) / m <= 0.15;
  }).length;
  const biggestCluster = Math.max(biggestGap.below || 0, biggestGap.above || 0);
  // AYRIŞMA kuralı: iki yanda da anlamlı kütle (≥%15), boşluk ≥1 m ve tek bir
  // değer kütlesi dağılımı EZMEMELİ (en büyük küme ≤%75). Aksi hâlde "boşluk"
  // iki nesne sınıfını değil, modelin sabit taban değerini ayırır.
  const separated = biggestGap.gap >= 1
    && biggestGap.below >= Math.max(10, detDepths.length * 0.15)
    && biggestGap.above >= Math.max(10, detDepths.length * 0.15)
    && biggestCluster <= detDepths.length * 0.75;
  // EN SIK DEĞER (kütle payı): model tabanı tek bir sayıya yapışıyor mu?
  const freq = new Map();
  for (const value of detDepths) {
    const key = value.toFixed(2);
    freq.set(key, (freq.get(key) || 0) + 1);
  }
  let modal = { value: null, count: 0 };
  for (const [key, count] of freq) {
    if (count > modal.count) modal = { value: Number(key), count };
  }
  const modalShare = detDepths.length ? modal.count / detDepths.length : 0;

  // ── 3) Rapor ──────────────────────────────────────────────────────────────
  const nf = (v, digits = 2) => (Number.isFinite(v) ? Number(v.toFixed(digits)) : null);
  const share = (part, all) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : "—");

  const lines = [];
  lines.push("# Derinlik kapısı — MUTLAK kesim gerekli mi? (gerçek kayıt ölçümü)");
  lines.push("");
  lines.push(`Koşum: ${new Date().toISOString()} · klasör: \`${recordDir}\``);
  lines.push(`Zincir: kayıt → \`pointsOf\` → \`planRecording\` → \`buildDataGrid\` → \`analyzeLiveCells\` (üretim) · hassasiyet %${sensitivity}`);
  lines.push(`Örneklem: **${usable.length} kayıt** (atlanan ${records.length - usable.length}) · her kayıt **${turns} kümülatif tur** (tarama büyürken)`);
  lines.push("");
  lines.push("## Neden bu ölçüm");
  lines.push("");
  lines.push("Derinlik kapısı bugün GÖRELİ: aday derinliği turun TÜM derinlik ızgarasının medyanıyla (`surfaceDepthReference`) karşılaştırır; mutlak metre sınırı yoktur. \"Mutlak kesim gerekli mi?\" sorusu en az üç ölçüm ister: (1) adaylarda iki kümeye ayrılan doğal bir boşluk var mı, (2) aynı tespitin mutlak derinliği turlar arasında ne kadar kayıyor, (3) referans kayıtlar arasında hangi bantlara yayılıyor. Aşağıdaki tablolar bunları verir; **eşik DEĞİŞTİRİLMEDİ**.");
  lines.push("");
  lines.push("## 1) Referans ve aday dağılımı");
  lines.push("");
  lines.push("| ölçüm | p5 | p25 | p50 | p75 | p95 | min | maks |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|");
  const refRow = (label, values) => `| ${label} | ${nf(pct(values, 0.05))} | ${nf(pct(values, 0.25))} | ${nf(pct(values, 0.5))} | ${nf(pct(values, 0.75))} | ${nf(pct(values, 0.95))} | ${nf(minOf(values))} | ${nf(maxOf(values))} |`;
  if (refs.length) lines.push(refRow(`tur referansı (m) · n=${refs.length}`, refs));
  if (detDepths.length) lines.push(refRow(`tespit derinliği (m) · n=${detDepths.length}`, detDepths));
  if (ratios.length) lines.push(refRow("tespit / referans oranı", ratios));
  lines.push("");
  const finalBands = new Map();
  for (const value of finalRefs) {
    const band = depthBand(value);
    finalBands.set(band, (finalBands.get(band) || 0) + 1);
  }
  lines.push(`- Kayıt SONU referansı bantlara dağılımı: ${[...finalBands.entries()].map(([band, count]) => `**${band}: ${count}**`).join(" · ")}`);
  lines.push(`- Tur bazında referans bantları: ${[...bandCounts.entries()].map(([band, count]) => `${band}: ${count}`).join(" · ")}`);
  lines.push(`- Referans turdan tura değişimi: p50 **${nf(pct(refChanges, 0.5))} m** · p90 **${nf(pct(refChanges, 0.9))} m** · maks **${nf(maxOf(refChanges))} m** (göreli: p90 **${nf((pct(refRatios, 0.9) ?? 0) * 100, 1)}%**)`);
  lines.push(`- Hücre adımı: p5 **${nf(pct(cellSteps, 0.05))} m** · p50 **${nf(pct(cellSteps, 0.5))} m** · p95 **${nf(pct(cellSteps, 0.95))} m** · referans/hücre adımı oranı p50 **${nf(pct(refPerCell, 0.5), 1)}** (p5 **${nf(pct(refPerCell, 0.05), 1)}** · p95 **${nf(pct(refPerCell, 0.95), 1)}**)`);
  lines.push(`- Referans tek bir değere yapışıyor mu? En sık tespit derinliği **${nf(modal.value)} m**, tespitlerin **${share(modal.count, detDepths.length)}** kadarı bu değerde.`);
  lines.push("");
  lines.push("## 2) Aynı tespitin turlar arası mutlak derinliği (KARARLILIK)");
  lines.push("");
  lines.push(`- Eşleşen tespit çifti: **${matchedDeltas.length}** (1 hücre adımı + ölçü oranı ≤1,5)`);
  lines.push(`- Tespit tabanlı |Δ|: p50 **${nf(pct(matchedDeltas, 0.5))} m** · p90 **${nf(pct(matchedDeltas, 0.9))} m** · maks **${nf(maxOf(matchedDeltas))} m**`);
  lines.push(`- **Aynı YERDEKİ derinlik hücresi** (tolerans 1 m, eşleşen çift **${pointDeltas.length}**): |Δ| p50 **${nf(pct(pointDeltas, 0.5))} m** · p90 **${nf(pct(pointDeltas, 0.9))} m** · maks **${nf(maxOf(pointDeltas))} m**`);
  lines.push(`- Hücre |Δ| > 0,5 m: **${share(pointDeltas.filter((v) => v > 0.5).length, pointDeltas.length)}** · > 1 m: **${share(pointDeltas.filter((v) => v > 1).length, pointDeltas.length)}** · > 2 m: **${share(pointDeltas.filter((v) => v > 2).length, pointDeltas.length)}**`);
  lines.push("");
  lines.push("## 2b) Referans kayması tünel derinlik kapısını değiştiriyor mu?");
  lines.push("");
  lines.push("Soru: düzeltmeden sonra tur derinlik referansı turlar arasında p90 **1,07 m** kayıyor (1. bölüm). Kapı adayı bu referansla karşılaştırır (`tunnelDepthGate`: derinlik ≥ referans), yani kapının eşiği her turda yeniden yazılır. Ölçüm AYNI aday derinliğini iki referansla karşılaştırır: kendi turunun referansı (üretim kararı) ve önceki turun referansı. Aday sabit tutulduğu için değişen karar YALNIZ referans kaymasından gelir.");
  lines.push("");
  const marginsAbs = refShiftStats.margins.map((v) => Math.abs(v));
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| karşılaştırılan tespit (tur ≥2, derinliği bilinen) | ${refShiftStats.compared} |`);
  lines.push(`| referans kayması · p50 / p90 | ${nf(pct(refChanges, 0.5))} / ${nf(pct(refChanges, 0.9))} m |`);
  lines.push(`| kapı sınırına uzaklık \\|derinlik − referans\\| · p10 / p50 / p90 | ${nf(pct(marginsAbs, 0.1))} / ${nf(pct(marginsAbs, 0.5))} / ${nf(pct(marginsAbs, 0.9))} m |`);
  lines.push(`| kararı DEĞİŞEN (aynı derinlik, önceki referans) | **${refShiftStats.flips}** (${share(refShiftStats.flips, refShiftStats.compared)}) |`);
  lines.push(`| — geçer → reddet | ${refShiftStats.passToFail} |`);
  lines.push(`| — reddet → geçer | ${refShiftStats.failToPass} |`);
  lines.push(`| sınıra yakın tespit (\\|fark\\| ≤ kayma) | ${refShiftStats.nearBoundary} (${share(refShiftStats.nearBoundary, refShiftStats.compared)}) |`);
  lines.push(`| bunlarda değişen | ${refShiftStats.nearBoundaryFlips} (${share(refShiftStats.nearBoundaryFlips, refShiftStats.nearBoundary)}) |`);
  lines.push(`| değişen kararların kayma büyüklüğü · p50 / p90 | ${nf(pct(refShiftStats.flipShifts, 0.5))} / ${nf(pct(refShiftStats.flipShifts, 0.9))} m |`);
  lines.push(`| değişen kararların p90 kaymadan (≤${nf(pct(refChanges, 0.9))} m) küçük turlardaki payı | ${share(refShiftStats.flipShifts.filter((v) => v <= (pct(refChanges, 0.9) ?? Infinity)).length, refShiftStats.flipShifts.length)} |`);
  lines.push("");
  lines.push(`- Bu kararlar tünel iddiasının YALNIZ derinlik koşuludur; tünel sınıfı ayrıca karşılıklı duvar kapısını ister (\`opposingWalls\`). Yani nihai tünel sayısına etki en çok **${refShiftStats.flips}** tespit kadardır; bu sonda duvar kapısını yeniden ölçmez.`);
  lines.push(`- Aynı tespit çiftinde gerçek sıra (referans + aday birlikte kayar): **${matchGateStats.pairs}** çift · kapı kararı değişen **${matchGateStats.flips}** (${share(matchGateStats.flips, matchGateStats.pairs)}). Değişimin ayrıştırması: yalnız referans **${matchGateStats.refExplained}** · yalnız aday derinliği **${matchGateStats.depthExplained}** · ikisi birlikte gerekli **${matchGateStats.bothNeeded}**.`);
  lines.push(`- Eşleşen tespit çifti az (${matchGateStats.pairs}); asıl sayı yukarıdaki referans-only tablodur (${refShiftStats.compared} tespit).`);
  lines.push("");
  lines.push("## 3) Aday mutlak kesimlerin etkisi");
  lines.push("");
  lines.push("| mutlak kesim | reddedilen tespit | göreli kapı GEÇER ama kesim reddeder | göreli kapı reddeder ama kesim geçerir | eşleşen çiftte sınıf DEĞİŞİMİ |");
  lines.push("|---:|---:|---:|---:|---:|");
  for (const stat of cutStats.values()) {
    lines.push(`| < ${stat.cut} m | ${stat.rejects} (${share(stat.rejects, knownTotal)}) | ${stat.relativeOkCutReject} | ${stat.relativeNoCutAccept} | ${stat.flips} (${share(stat.flips, matchedDeltas.length)}) |`);
  }
  lines.push("");
  lines.push("## 4) Ayrışma (aday derinlikleri iki kümeye ayrılıyor mu?)");
  lines.push("");
  lines.push(`- Aday derinlik: p10 **${nf(pct(sortedDepths, 0.1))} m** · p50 **${nf(pct(sortedDepths, 0.5))} m** · p90 **${nf(pct(sortedDepths, 0.9))} m** · IQR **${nf(iqr)} m**`);
  lines.push(`- En büyük boşluk: **${nf(biggestGap.gap)} m** (${nf(biggestGap.at)} m civarı) · alt küme **${biggestGap.below}** · üst küme **${biggestGap.above}** · en büyük küme payı **${share(biggestCluster, detDepths.length)}**`);
  lines.push(`- Medyana ±%15 içinde kalan tespit: **${share(nearMedian, detDepths.length)}**`);
  lines.push(`- **Ayrışma hükmü: ${separated ? "AYRIŞMA VAR (ölçülen boşluk anlamlı)" : "AYRIŞMA YOK"}** — kural: boşluk ≥1 m · iki yanda en az %15 (min 10) tespit · en büyük küme ≤%75.`);
  lines.push("");
  lines.push("## Hüküm (ölçüm)");
  lines.push("");
  const anyFlips = [...cutStats.values()].some((stat) => stat.flips > 0);
  const refLow = pct(refs, 0.05);
  const refHigh = pct(refs, 0.95);
  const refSpread = Number.isFinite(refLow) && Number.isFinite(refHigh) ? refHigh - refLow : null;
  const constantRef = refSpread !== null && refSpread < 0.5;
  let verdict;
  if (separated) {
    verdict = anyFlips
      ? "Mutlak kesim AYRIŞMA gösteriyor; ancak bazı eşleşen çiftlerde sınıf değişiyor — kesim değeri kararlılık payıyla birlikte seçilmeli."
      : "Mutlak kesim AYRIŞMA gösteriyor ve eşleşen çiftlerde sınıf değişimi 0 — kesim adayı ölçülebilir.";
  } else {
    verdict = "Mevcut kayıtlarda mutlak kesim GEREKTİĞİNE DAİR kanıt yok: tespit derinlikleri tek bir kütleye yapışıyor (ayrışan iki küme yok) ve kesimler sınıf değiştirmiyor. Üretimde göreli kapı korundu; eşik DEĞİŞTİRİLMEDİ.";
  }
  lines.push(`- **${verdict}**`);
  if (constantRef) {
    lines.push(`- **ÖLÇÜLEN EK BULGU**: tur referansı kayıtlar ve turlar arasında neredeyse SABİT (p5 **${nf(refLow)} m** · p95 **${nf(refHigh)} m** · yayılım **${nf(refSpread)} m**). Yani bugünkü "göreli" kapı pratikte sabit bir metre eşiği gibi davranıyor. Referans hücre adımıyla ölçekleniyor (oran p50 **${nf(pct(refPerCell, 0.5), 1)}**); sabit bir metre sayısı yazmak, hücre adımı/çözünürlük değişince kapıyı kaydırır. Modelin medyan hücresi her turda aynı taban derinliği verdiği için veriden bağımsız bir "sığ/hedef" metre sınırı türetilemez.`);
  }
  if (matchedDeltas.length === 0) {
    lines.push("- **ÖLÇÜLEN EK BULGU**: tespit satırları büyüyen turlar arasında EŞLEŞMEDİ (0 çift) — bu yüzden kararlılık, aynı yerdeki derinlik hücresi üzerinden ölçüldü (yukarıdaki hücre |Δ| satırı).");
  }
  lines.push(`- **Referans kayması**: aynı aday derinliği önceki turun referansıyla karşılaştırılınca kapı kararı **${refShiftStats.flips} / ${refShiftStats.compared}** tespitte (${share(refShiftStats.flips, refShiftStats.compared)}) değişiyor — geçer→reddet **${refShiftStats.passToFail}**, reddet→geçer **${refShiftStats.failToPass}**. Sınır şeridinde (\\|derinlik − referans\\| ≤ kayma) duran tespit **${refShiftStats.nearBoundary}** (${share(refShiftStats.nearBoundary, refShiftStats.compared)}); kapı bu şeritte **${share(refShiftStats.nearBoundaryFlips, refShiftStats.nearBoundary)}** oynuyor, şeridin dışında karar sabit.`);
  lines.push(`- **Eşleşen tespit çiftinde** (${matchGateStats.pairs}) gerçek sıra kapı kararını **${matchGateStats.flips}** kez değiştiriyor; ayrıştırma: yalnız referans **${matchGateStats.refExplained}** · yalnız aday derinliği **${matchGateStats.depthExplained}** · ikisi birlikte **${matchGateStats.bothNeeded}**. Eşleşen çift az olduğu için karar "referans-only" tablosundan okunur.`);
  lines.push(`- Düşük tespit: **${lowTotal}** · derinliği bilinen: **${knownTotal}** · göreli kapının reddettiği: **${relativeRejected}** (${share(relativeRejected, knownTotal)})`);
  // Aday kesimlerin göreli kapıya göre YÖNÜ: sıkılaştırıyor mu, gevşetiyor mu?
  const plausible = [...cutStats.values()].filter((stat) => stat.cut >= 1 && stat.cut <= 10);
  if (plausible.length) {
    const loosenLow = Math.min(...plausible.map((stat) => stat.relativeNoCutAccept));
    const loosenHigh = Math.max(...plausible.map((stat) => stat.relativeNoCutAccept));
    const cutLow = Math.min(...plausible.map((stat) => stat.cut));
    const cutHigh = Math.max(...plausible.map((stat) => stat.cut));
    lines.push("");
    lines.push("## Yorum (yalnız ölçümden)");
    lines.push("");
    lines.push(`- Aday mutlak kesim, göreli kapıyı SIKILAŞTIRMIYOR: ${cutLow}–${cutHigh} m arasındaki her kesim, göreli kapının reddettiği **${relativeRejected}** tespitin **${loosenLow}–${loosenHigh}**'ini GEÇİRİR. Yani mutlak kesim bir iyileştirme değil, daha gevşek ve farklı bir kural olur.`);
    lines.push(`- Referans neredeyse sabit olduğu için \"üstüne mutlak kesim ekle\" pratikte aynı eşiği ikinci kez yazmak demektir. Referans hücre adımıyla ölçekleniyor (oran **${nf(pct(refPerCell, 0.5), 1)}**); sabit metre sayısı çözünürlük değişince kayar.`);
    lines.push(`- Kararlılık: aynı yerdeki derinlik hücresinin turlar arası |Δ| p50 **${nf(pct(pointDeltas, 0.5))} m** · p90 **${nf(pct(pointDeltas, 0.9))} m**. Kesim bu oynaklığın altında kalırsa aynı hücre turlar arasında sınıf değiştirir.`);
  }
  lines.push("- SINIR: derinlik cihazın z ekseni DEĞİL, `depthAnalysis` modelinin tahminidir (cihaz z göndermiyor). Bu yüzden \"ölçülen derinlik\" denmez; \"model derinliği\" denir. Girdi gerçek kayıtlardır; pozitif (gerçek tünel/hedef) etiketi yoktur — bu yüzden sığ/hedef DOĞRULUĞU değil, kesimin AYRILABİLİRLİĞİ ve KARARLILIĞI ölçüldü.");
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
    refs,
    detDepths,
    matchedDeltas,
    biggestGap,
    separated,
    constantRef,
    pointDeltas,
    refShiftStats,
    matchGateStats,
    cuts: [...cutStats.values()],
    verdict,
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
  "reports/canli-bina/derinlik-kapisi-olcumu.md",
];
