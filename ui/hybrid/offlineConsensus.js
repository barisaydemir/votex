/**
 * offlineConsensus.js — İKİ DEDEKTÖR UZLAŞMASININ ÇEVRİMDIŞI DOĞRULAMASI (Fikir 12).
 *
 * `crossValidation` iki kaynağın (image + CSV/dedektör) eşleşmelerinden
 * konsensüs üretir. Bu modül o üretimi CANLI yola ikinci kez bağlamaz:
 * Hungarian/2-opt maliyeti canlı turun CPU bütçesine sığmaz. Bunun yerine
 * kayıtlı/verilmiş çiftleri ÇEVRİMDIŞI doğrular:
 *
 *   1. Her durumun iki dedektör listesi birlikte `crossValidate`ye girer.
 *   2. Uyumlu eşleşmelerden `findConsensusDetections` ile konsensüs çıkar.
 *   3. Konsensüs BEKLENEN tespitlerle bire bir eşleştirilir (tip + yarıçap).
 *   4. TP/FP/FN, precision/recall/F1 ve geçti/kaldı yazılır.
 *   5. Toplam çift sayısı `maxPairs`i aşarsa doğrulama ÇALIŞMAZ.
 *
 * CPU bütçesi: süre ölçülür (`budgetMs`) ve aşılırsa `overBudget` raporlanır;
 * ölçüm canlı kod yolunda DEĞİL, çevrimdışı koşumda yapılır. `maxPairs` sınırı
 * büyük girdide O(n³) maliyetini önceden keser; canlı `hybridEngine` bu modülü
 * import ETMEZ.
 *
 * SINIR: beklenen tespitler (ground truth) bu doğrulama tasarımının elle
 * kurduğu bilinen çiftlerdir; gerçek saha dedektör çıktısı değildir. Saha
 * doğruluğu bu modülle ölçülmüş sayılmaz.
 */

import { crossValidate, findConsensusDetections } from "./crossValidation.js";

/** Çevrimdışı doğrulamanın toplam dedektör çifti üst sınırı. */
export const OFFLINE_CONSENSUS_MAX_PAIRS = 20_000;

/** Çevrimdışı doğrulama CPU bütçesi (ms) — canlı tur bütçesi değildir. */
export const OFFLINE_CONSENSUS_BUDGET_MS = 50;

/** Beklenen ve üretilen konsensüs tespitlerinin eşleşme yarıçapı (m). */
export const OFFLINE_CONSENSUS_MATCH_RADIUS_M = 1.5;

/** Konsensüse girecek eşleşmelerin en düşük güveni. */
export const OFFLINE_CONSENSUS_MIN_CONFIDENCE = 0.4;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const positive = (value, fallback) => {
  const n = num(value);
  return n !== null && n > 0 ? n : fallback;
};

const validDetections = (list) => {
  if (!Array.isArray(list)) return null;
  const valid = [];
  for (const det of list) {
    if (!det || typeof det !== "object") return null;
    if (num(det.x) === null || num(det.y) === null) return null;
    valid.push({
      ...det,
      x: Number(det.x),
      y: Number(det.y),
      type: String(det.type || "unknown"),
    });
  }
  return valid;
};

const calcF1 = (tp, fp, fn) => {
  if (tp === 0 && fp === 0 && fn === 0) return 1;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0
    ? (2 * precision * recall) / (precision + recall)
    : 0;
  return { precision, recall, f1 };
};

const round = (value, digits = 3) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);

const scoreCase = (predicted, expected, radiusM) => {
  const usedPredicted = new Set();
  const usedExpected = new Set();
  let tp = 0;

  for (let e = 0; e < expected.length; e += 1) {
    const want = expected[e];
    let best = null;
    for (let p = 0; p < predicted.length; p += 1) {
      if (usedPredicted.has(p)) continue;
      const got = predicted[p];
      if (got.type !== want.type) continue;
      const distance = Math.hypot(got.x - want.x, got.y - want.y);
      if (distance > radiusM) continue;
      if (!best || distance < best.distance) best = { p, distance };
    }
    if (best) {
      usedPredicted.add(best.p);
      usedExpected.add(e);
      tp += 1;
    }
  }

  const fp = predicted.length - usedPredicted.size;
  const fn = expected.length - usedExpected.size;
  const { precision, recall, f1 } = calcF1(tp, fp, fn);
  const empty = predicted.length === 0 && expected.length === 0;
  return {
    tp,
    fp,
    fn,
    precision: round(precision),
    recall: round(recall),
    f1: round(f1),
    empty,
    passed: !empty && fp === 0 && fn === 0,
  };
};

/**
 * Kayıtlı/verilmiş iki dedektör çiftlerini çevrimdışı doğrula.
 *
 * @param {Object} [input]
 * @param {Array<{id?:string, imageDetections?:Array, csvDetections?:Array,
 *   expected?:Array}>} [input.cases] — her durum: iki dedektör + beklenen
 *   konsensüs. Beklenen, bu doğrulama tasarımının bilinen çiftleridir.
 * @param {number} [input.maxPairs] — toplam `image × csv` üst sınırı.
 * @param {number} [input.budgetMs] — çevrimdışı CPU bütçesi (ms).
 * @param {number} [input.radiusM] — konsensüs eşleşme yarıçapı (m).
 * @param {number} [input.minConfidence] — konsensüse girecek en düşük güven.
 * @param {Function} [input.clock] — süre okuyucu (test/ölçüm için).
 * @returns {Object} { ok, reason, cases, summary, skipped, totalPairs,
 *   maxPairs, budgetMs, elapsedMs, overBudget }
 */
export function runOfflineConsensus({
  cases = [],
  maxPairs = OFFLINE_CONSENSUS_MAX_PAIRS,
  budgetMs = OFFLINE_CONSENSUS_BUDGET_MS,
  radiusM = OFFLINE_CONSENSUS_MATCH_RADIUS_M,
  minConfidence = OFFLINE_CONSENSUS_MIN_CONFIDENCE,
  clock = () => performance.now(),
} = {}) {
  const cap = positive(maxPairs, OFFLINE_CONSENSUS_MAX_PAIRS);
  const budget = positive(budgetMs, OFFLINE_CONSENSUS_BUDGET_MS);
  const radius = positive(radiusM, OFFLINE_CONSENSUS_MATCH_RADIUS_M);
  const minConf = num(minConfidence);
  const min = minConf !== null && minConf >= 0 && minConf <= 1
    ? minConf
    : OFFLINE_CONSENSUS_MIN_CONFIDENCE;

  const validCases = [];
  const skipped = [];
  let totalPairs = 0;
  for (let i = 0; i < (Array.isArray(cases) ? cases.length : 0); i += 1) {
    const item = cases[i] || {};
    const id = String(item.id || `durum-${i + 1}`);
    const image = validDetections(item.imageDetections);
    const csv = validDetections(item.csvDetections);
    const expected = validDetections(item.expected ?? []);
    if (!image || !csv || !expected) {
      skipped.push({ id, reason: "geçersiz tespit (x/y sayı değil)" });
      continue;
    }
    const pairs = image.length * csv.length;
    totalPairs += pairs;
    validCases.push({ id, image, csv, expected, pairs });
  }

  if (totalPairs > cap) {
    return {
      ok: false,
      reason: `çift sınırı aşıldı (${totalPairs} > ${cap})`,
      cases: [],
      summary: null,
      skipped,
      totalPairs,
      maxPairs: cap,
      budgetMs: budget,
      elapsedMs: null,
      overBudget: null,
    };
  }

  if (validCases.length === 0) {
    return {
      ok: false,
      reason: skipped.length > 0
        ? "doğrulanabilir durum yok — tüm girdiler geçersiz"
        : "doğrulanacak durum yok",
      cases: [],
      summary: null,
      skipped,
      totalPairs,
      maxPairs: cap,
      budgetMs: budget,
      elapsedMs: null,
      overBudget: null,
    };
  }

  const started = num(clock());
  const results = [];
  for (const item of validCases) {
    const validation = crossValidate({
      imageDetections: item.image,
      csvDetections: item.csv,
    });
    const predicted = findConsensusDetections(validation.matches, min);
    const score = scoreCase(predicted, item.expected, radius);
    results.push({
      id: item.id,
      pairs: item.pairs,
      predicted,
      expected: item.expected,
      ...score,
    });
  }
  const ended = num(clock());
  const elapsedMs = started !== null && ended !== null
    ? round(Math.max(0, ended - started), 2)
    : null;
  const overBudget = elapsedMs === null ? null : elapsedMs > budget;

  const tp = results.reduce((s, r) => s + r.tp, 0);
  const fp = results.reduce((s, r) => s + r.fp, 0);
  const fn = results.reduce((s, r) => s + r.fn, 0);
  const { precision, recall, f1 } = calcF1(tp, fp, fn);
  const allPassed = results.every((r) => r.passed);
  const ok = allPassed && !overBudget && skipped.length === 0;

  return {
    ok,
    reason: ok
      ? "çevrimdışı konsensüs doğrulaması geçti"
      : overBudget
        ? `CPU bütçesi aşıldı (${elapsedMs} > ${budget} ms)`
        : skipped.length > 0
          ? `${skipped.length} durum geçersiz`
          : "beklenen ve üretilen konsensüs birebir değil",
    cases: results,
    summary: {
      cases: results.length,
      pairs: totalPairs,
      tp,
      fp,
      fn,
      precision: round(precision),
      recall: round(recall),
      f1: round(f1),
      allPassed,
    },
    skipped,
    totalPairs,
    maxPairs: cap,
    budgetMs: budget,
    elapsedMs,
    overBudget,
  };
}
