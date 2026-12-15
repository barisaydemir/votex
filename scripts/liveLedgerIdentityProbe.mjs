#!/usr/bin/env node
/**
 * liveLedgerIdentityProbe.mjs — "AYNI CİSİM KAYINCA YENİ KİMLİK Mİ ALIYOR?"
 *
 * Soru: churn ölçümü (`analiz-churn.md`) analiz başına listenin oynadığını
 * gösterdi; kalan oynama eşleştirme kaynaklı mı? Üretim defteri aynı cismi
 * ancak AYAK İZİ KUTULARI KESİŞİRSE aynı sayar (`liveDetectionLedger`); cisim
 * bir hücre kayınca kutu kesişmez ve satır "yeni" doğar, eskisi 3 tur sonra
 * geri çekilir → eklenen + geri çekilen churn'ü.
 *
 * Bu sonda ÜRETİM zincirini koşar (kayıt → `stepGridPoints` |B| →
 * `planLiveGrid` → `buildDataGrid` → `shouldAutoAnalyze` → `analyzeLiveCells`,
 * defter YOK: turun HAM ölçümü) ve ardışık iki analiz turunun ham listelerini
 * ADAY eşleştirme kurallarıyla karşılaştırır:
 *
 *   `korunan`   — ÜRETİM kuralı: aynı kutup + ayak izi örtüşmesi (açgözlü
 *                 seçim; 0.4.775'te küresel atama üretimdeydi, geri alındı).
 *   `kuresel`   — ADAY: küresel atama (en çok eşleşme + en büyük örtüşme).
 *   `bosluk-1h` — aynı kutup + kutu boşluğu ≤ 1 hücre.
 *   `bosluk-2h` — aynı kutup + kutu boşluğu ≤ 2 hücre.
 *   `merkez-1h` — aynı kutup + merkez mesafesi ≤ 1 hücre + aynı ölçü bandı.
 *   `merkez-2h` — aynı kutup + merkez mesafesi ≤ 2 hücre + aynı ölçü bandı.
 *
 * Kutu `structureMerge.detectionBox`, boşluk `structureMerge.boxGapM`, ölçü
 * bandı `structureMerge.sameSizeBand`, örtüşme `liveDetectionLedger.overlapArea`
 * ve hücre boyu `liveDetectionLedger.cellStepOf`tir — ikinci formül yok.
 *
 * ADAYLAR ÜRETİM KURALI DEĞİLDİR: burada ölçülür, eşik değiştirilmez. Raporda
 * "kurtarılan" = taban kuralın ayırdığı (ekle+geri çek) ama adayın aynı saydığı
 * çift; bunların kutu boşluğu / merkez mesafesi ölçülür — "kaynama" iddiası
 * bu sayılarla kurulur, tahminle değil.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_LEDGER_IDENTITY_AUDIT=1 npx vitest run scripts/liveLedgerIdentityProbe.test.js
 *   (VOTEX_LEDGER_SECONDS=60 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/defter-eslestirme.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import {
  analyzeLiveCells,
  shouldAutoAnalyze,
  AUTO_ANALYZE_MIN_INTERVAL_MS,
} from "../ui/live/liveAnalysis.js";
import { cellStepOf, detectionPolarity, overlapArea } from "../ui/live/liveDetectionLedger.js";
// KÜRESEL VERİ İLİŞKİLENDİRME: üretim modülünün KENDİSİ (ikinci formül yok).
import { assignGlobal } from "../ui/live/globalAssign.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
// DESEN TEK KAYNAK: sonda, üretim paneliyle AYNI modülden okur
// (`ui/live/cellPattern.js`) — ikinci desen/korelasyon formülü yazma.
import {
  PATTERN_METRIC,
  PATTERN_METRIC_ID,
  PATTERN_METRICS,
  cellPattern,
  patternDiff,
  patternDiffMetric,
  patternSweepValues,
} from "../ui/live/cellPattern.js";

// Sonda testleri tek yerden import etsin: desen API'si buradan yeniden açılır.
export {
  PATTERN_METRIC,
  PATTERN_METRIC_ID,
  PATTERN_METRICS,
  cellPattern,
  patternDiff,
  patternDiffMetric,
  patternSweepValues,
};
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { boxGapM, detectionBox, sameSizeBand } from "../ui/live/structureMerge.js";
import { movementStats } from "./liveAnalysisChurnProbe.mjs";
import { DEVICE_TICK_MS, cadenceTicks } from "./liveAutoAnalyzeCadenceProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/**
 * Eşleştirme adayları. İLK kural ÜRETİMİN kendisidir (taban); diğerleri
 * yalnız ölçüm adayıdır — üretim eşiği bu ölçümle değiştirilmez.
 */
export const MATCH_RULES = Object.freeze([
  // ÜRETİM: aynı kapı (aynı kutup + örtüşme > 0), AÇGÖZLÜ seçim.
  { id: "korunan", label: "üretim: açgözlü örtüşme", kind: "overlap" },
  // ADAY (ölçüm): küresel atama — 0.4.775'te üretimdeydi, geri alındı.
  { id: "kuresel", label: "aday: küresel atama (en çok eşleşme)", kind: "global" },
  { id: "bosluk-1h", label: "kutu boşluğu ≤ 1 hücre", kind: "gap", cells: 1 },
  { id: "bosluk-2h", label: "kutu boşluğu ≤ 2 hücre", kind: "gap", cells: 2 },
  { id: "merkez-1h", label: "merkez ≤ 1 hücre + ölçü bandı", kind: "center", cells: 1 },
  { id: "merkez-2h", label: "merkez ≤ 2 hücre + ölçü bandı", kind: "center", cells: 2 },
]);

/** Üretim tabanı (churn ölçümüyle aynı kural). */
export const BASELINE_RULE = MATCH_RULES[0];

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const pct = (v) => (Number.isFinite(v) ? `%${Math.round(v * 100)}` : "—");
/** Kapılı payın ÖLÇÜLEBİLEN çiftler içindeki karşılığı (ölçülebilirlik kontrolü). */
const givenMeasure = (gatedShare, measurableShare) =>
  (gatedShare !== null && Number.isFinite(measurableShare) && measurableShare > 0
    ? round(gatedShare / measurableShare, 3)
    : null);

/**
 * Aday kurala göre iki tespitin eşleşme SKORU (küçük = daha iyi; `null` = eşleşmez).
 * @returns {number|null}
 */
export function matchScore(rule, prevDetection, nextDetection, prevBox, nextBox, cellM) {
  if (!rule || !prevBox || !nextBox) return null;
  if (rule.kind === "overlap") {
    const area = overlapArea(prevBox, nextBox);
    return area > 0 ? -area : null;
  }
  if (rule.kind === "gap") {
    const gap = boxGapM(prevBox, nextBox);
    if (gap === null || !(Number(cellM) > 0)) return null;
    return gap <= Number(rule.cells) * Number(cellM) ? gap : null;
  }
  if (rule.kind === "center") {
    if (!sameSizeBand(prevDetection, nextDetection)) return null;
    const distance = Math.hypot(nextBox.cx - prevBox.cx, nextBox.cz - prevBox.cz);
    return Number(cellM) > 0 && distance <= Number(rule.cells) * Number(cellM) ? distance : null;
  }
  if (rule.kind === "global") {
    // KÜRESEL: kapı AYNI (ayak izi örtüşmesi > 0); puan negatif maliyettir.
    const area = overlapArea(prevBox, nextBox);
    return area > 0 ? -area : null;
  }
  return null;
}

/**
 * İki ham tespit listesini aday kuralla açgözlü eşleştir.
 *
 * @param {Array} prevList — önceki analiz turunun ham tespitleri
 * @param {Array} nextList — bu turun ham tespitleri
 * @param {{rule:object, cellM?:number}} options
 * @returns {{matched:number, added:number, dropped:number, matches:Array, matchNext:Set<number>}}
 */
export function matchDetections(prevList, nextList, { rule = BASELINE_RULE, cellM = 0 } = {}) {
  const prev = (Array.isArray(prevList) ? prevList : []).filter(Boolean);
  const next = (Array.isArray(nextList) ? nextList : []).filter(Boolean);
  const cells = Math.max(0, Number(cellM) || 0);
  const used = new Set();
  const matchNext = new Set();
  const matches = [];
  if (rule.kind === "global") {
    // Küresel atama: aynı kapı, en çok eşleşme + en büyük toplam örtüşme.
    const gains = next.map((detection) => {
      const polarity = detectionPolarity(detection);
      const nextBox = detectionBox(detection);
      return prev.map((candidate) => {
        if (detectionPolarity(candidate) !== polarity) return 0;
        const prevBox = detectionBox(candidate);
        const score = matchScore(rule, candidate, detection, prevBox, nextBox, cells);
        return score === null || !(score < 0) ? 0 : -score;
      });
    });
    for (const pair of assignGlobal(gains)) {
      const detection = next[pair.row];
      const candidate = prev[pair.col];
      const prevBox = detectionBox(candidate);
      const nextBox = detectionBox(detection);
      used.add(pair.col);
      matchNext.add(pair.row);
      matches.push({
        index: pair.row,
        prevIndex: pair.col,
        distanceM: prevBox && nextBox ? Math.hypot(nextBox.cx - prevBox.cx, nextBox.cz - prevBox.cz) : null,
        gapM: prevBox && nextBox ? boxGapM(prevBox, nextBox) : null,
        sizeBand: sameSizeBand(candidate, detection),
      });
    }
    return {
      matched: matches.length,
      added: next.length - matches.length,
      dropped: prev.length - matches.length,
      matches: matches.sort((a, b) => a.index - b.index),
      matchNext,
    };
  }
  next.forEach((detection, index) => {
    const polarity = detectionPolarity(detection);
    const nextBox = detectionBox(detection);
    let best = -1;
    let bestScore = Infinity;
    prev.forEach((candidate, i) => {
      if (used.has(i)) return;
      if (detectionPolarity(candidate) !== polarity) return;
      const prevBox = detectionBox(candidate);
      const score = matchScore(rule, candidate, detection, prevBox, nextBox, cells);
      if (score === null || !(score < bestScore)) return;
      bestScore = score;
      best = i;
    });
    if (best < 0) return;
    used.add(best);
    matchNext.add(index);
    const prevBox = detectionBox(prev[best]);
    matches.push({
      index,
      prevIndex: best,
      distanceM: prevBox && nextBox ? Math.hypot(nextBox.cx - prevBox.cx, nextBox.cz - prevBox.cz) : null,
      gapM: prevBox && nextBox ? boxGapM(prevBox, nextBox) : null,
      sizeBand: sameSizeBand(prev[best], detection),
    });
  });
  return {
    matched: matches.length,
    added: next.length - matches.length,
    dropped: prev.length - matches.length,
    matches,
    matchNext,
  };
}

/**
 * Bir eşleşme çiftinin İMZASI: ölçü bandı + sinyal sürekliliği.
 *
 * "Aynı cisim mi?" sorusu tek bir sayıyla değil, ÖLÇÜLEN üç kanıtla ayrıştırılır:
 *  - ölçü: göreli uzun/kısa kenar farkı (`relLong`/`relShort`) ve bant uyumu,
 *  - sinyal: tespitin kendi ölçtüğü tepe genliği (`magnetic`) ve z-skoru (`zScore`)
 *    arasındaki göreli fark — aynı cisim aynı sinyali sürdürür,
 *  - derinlik: iki taraf da ölçtüyse |Δderinlik| (biri okunamıyorsa `null`).
 * Konum farkı (boşluk/merkez) da taşınır — kaymanın kendisi.
 *
 * @returns {{band:boolean, relLong:number|null, relShort:number|null,
 *   strengthRel:number|null, zRel:number|null, depthM:number|null,
 *   depthKnown:boolean, gapM:number|null, gapCells:number|null, distanceM:number|null}}
 */
export function pairSignature(prevDetection, nextDetection, cellM = 0, { prevPattern = null, nextPattern = null } = {}) {
  const rel = (a, b) => {
    const x = Number(a);
    const y = Number(b);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const denom = Math.max(Math.abs(x), Math.abs(y));
    return denom > 0 ? Math.abs(x - y) / denom : 0;
  };
  const prevBox = detectionBox(prevDetection);
  const nextBox = detectionBox(nextDetection);
  const gapM = prevBox && nextBox ? boxGapM(prevBox, nextBox) : null;
  const cells = Math.max(0, Number(cellM) || 0);
  const depthKnown = prevDetection?.depthKnown === true && nextDetection?.depthKnown === true;
  const longOf = (d) => Math.max(Number(d?.widthM), Number(d?.lengthM));
  const shortOf = (d) => Math.min(Number(d?.widthM), Number(d?.lengthM));
  const pattern = patternDiff(prevPattern, nextPattern);
  return {
    band: sameSizeBand(prevDetection, nextDetection),
    relLong: rel(longOf(prevDetection), longOf(nextDetection)),
    relShort: rel(shortOf(prevDetection), shortOf(nextDetection)),
    strengthRel: rel(prevDetection?.magnetic, nextDetection?.magnetic),
    zRel: rel(prevDetection?.zScore, nextDetection?.zScore),
    depthM: depthKnown ? Math.abs(Number(prevDetection.depth) - Number(nextDetection.depth)) : null,
    depthKnown,
    gapM,
    gapCells: cells > 0 && Number.isFinite(gapM) ? gapM / cells : null,
    distanceM: prevBox && nextBox ? Math.hypot(nextBox.cx - prevBox.cx, nextBox.cz - prevBox.cz) : null,
    // HÜCRE DESENİ farkı: iki turun yerel z-profilinin ortalama |Δ|'si.
    patternDiff: pattern ? pattern.meanDiff : null,
    patternBins: pattern ? pattern.bins : 0,
    // Aday ölçütlerin farkı (yalnız ölçüm süpürmesi: üretim `patternDiff`tir).
    patternSweep: patternSweepValues(prevPattern, nextPattern),
  };
}

/**
 * RASTGELE kontrol çiftleri: aynı kutuplu ama KOŞULSUZ eşleşmeler (şans tabanı).
 *
 * Neden: kurtarılan çiftin imzası "aynı cisim gibi mi" sorusunu ancak iki
 * referansla yanıtlayabilir — tabanın eşleştirdikleri (kesin aynı cisim) ve
 * şans eşleşmesi (kesin farklı). Tohum deterministiktir: aynı girdi aynı çiftler.
 */
export function randomPairs(prevList, nextList, { cellM = 0, seed = 1, prevPatterns = null, nextPatterns = null } = {}) {
  // İndeks KORUNUR: hücre desenleri turun kendi listesiyle aynı sırada gelir.
  const prev = (Array.isArray(prevList) ? prevList : []).map((d, i) => ({ d, i })).filter((e) => e.d);
  const next = (Array.isArray(nextList) ? nextList : []).map((d, i) => ({ d, i })).filter((e) => e.d);
  if (!prev.length || !next.length) return [];
  let state = (Math.floor(Number(seed) || 1) * 2654435761) % 4294967296;
  const rand = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const out = [];
  next.forEach(({ d: detection, i: nextIndex }) => {
    const candidates = prev.filter(({ d }) => detectionPolarity(d) === detectionPolarity(detection));
    if (!candidates.length) return;
    const { d: pick, i: prevIndex } = candidates[Math.min(candidates.length - 1, Math.floor(rand() * candidates.length))];
    // Desen de taşınır — yoksa "şans tabanında desen 0" ölçüm hatası olurdu.
    out.push(pairSignature(pick, detection, cellM, {
      prevPattern: prevPatterns?.[prevIndex] ?? null,
      nextPattern: nextPatterns?.[nextIndex] ?? null,
    }));
  });
  return out;
}

/**
 * Çift gruplarının imza özeti (saf; ölçüm yoksa oranlar `null`).
 * @param {Record<string, Array>} groups
 */
export function summarisePairGroups(groups = {}) {
  const out = {};
  for (const [id, samples] of Object.entries(groups || {})) {
    const list = (Array.isArray(samples) ? samples : []).filter(Boolean);
    const pick = (key) => list.map((s) => s?.[key]).filter((v) => Number.isFinite(v));
    out[id] = {
      count: list.length,
      bandShare: list.length ? round(list.filter((s) => s?.band).length / list.length, 3) : null,
      relLong: movementStats(pick("relLong")),
      relShort: movementStats(pick("relShort")),
      strengthRel: movementStats(pick("strengthRel")),
      zRel: movementStats(pick("zRel")),
      depthM: movementStats(pick("depthM")),
      depthKnown: list.filter((s) => s?.depthKnown === true).length,
      gapCells: movementStats(pick("gapCells")),
      // Hücre deseni farkı (|Δz|): yalnız iki turda da dolu kutular.
      patternDiff: movementStats(pick("patternDiff")),
      patternBins: list.reduce((sum, s) => sum + (Number(s?.patternBins) || 0), 0),
    };
  }
  return out;
}

/**
 * Kurtarılan çiftleri "olası aynı cisim" / "ayrı ölçüm" diye AYIR.
 *
 * Eşik UYDURULMAZ: sınırlar aynı-cisim REFERANS grubundan (`korunan`) okunur —
 * göreli ölçü p90 ve göreli güç p90. Bir çift "olası aynı" sayılır ancak ÜÇÜ
 * birlikte tutarsa: ölçü bandı uyumu + ölçü farkı ≤ referans p90 + güç farkı ≤
 * referans p90. Referans ölçülemiyorsa `plausible` null kalır (hüküm yok).
 *
 * @param {Record<string, Array>} groups
 * @param {string} referenceId
 */
export function splitRescued(groups = {}, referenceId = BASELINE_RULE.id) {
  const ref = (Array.isArray(groups?.[referenceId]) ? groups[referenceId] : []).filter(Boolean);
  const p90 = (key) => {
    const values = ref
      .map((s) => s?.[key])
      .filter((v) => Number.isFinite(v))
      .sort((a, b) => a - b);
    if (!values.length) return null;
    return values[Math.min(values.length - 1, Math.floor(0.9 * values.length))];
  };
  const longLimit = p90("relLong");
  const strengthLimit = p90("strengthRel");
  // Hücre deseni sınırı da referanstan: iki turun yerel profil farkı p90'ı.
  const patternLimit = p90("patternDiff");
  const out = {};
  for (const [id, samples] of Object.entries(groups || {})) {
    const list = (Array.isArray(samples) ? samples : []).filter(Boolean);
    const measurable = longLimit !== null && strengthLimit !== null;
    const base = (s) =>
      s?.band === true
      && Number.isFinite(s?.relLong) && s.relLong <= longLimit
      && Number.isFinite(s?.strengthRel) && s.strengthRel <= strengthLimit;
    const plausible = measurable ? list.filter(base).length : null;
    // DESENLİ hüküm: ölçü + güç + HÜCRE DESENİ üçü de referansın içinde.
    const plausiblePattern = measurable
      ? list.filter((s) =>
        base(s)
        && (patternLimit === null
          || (Number.isFinite(s?.patternDiff) && s.patternDiff <= patternLimit))).length
      : null;
    out[id] = {
      plausible,
      plausibleShare: plausible === null || !list.length ? null : round(plausible / list.length, 3),
      plausiblePattern,
      plausiblePatternShare:
        plausiblePattern === null || !list.length ? null : round(plausiblePattern / list.length, 3),
      longLimit,
      strengthLimit,
      patternLimit,
    };
  }
  return out;
}

/**
 * Desen ölçütü SÜPÜRMESİ: her aday için referans sınırını (aynı-cisim p90'ı)
 * ve grupların o sınırı tutma payını ölçer.
 *
 * Yalnız DESEN ŞARTI ölçülür (bant/ölçü/güç kapısı YOK): soru "hangi ölçüt
 * aynı-cismi şanstan ayırıyor?" — `ayrım` = korunan payı − şans payı. Üretim
 * ölçütü bu tablodan seçilir; adaylar üretimde kullanılmaz.
 */
export function patternMetricSweep(groups = {}, referenceId = BASELINE_RULE.id) {
  const ref = (Array.isArray(groups?.[referenceId]) ? groups[referenceId] : []).filter(Boolean);
  const valuesOf = (list, id) => (Array.isArray(list) ? list : [])
    .filter(Boolean)
    .map((sample) => sample?.patternSweep?.[id])
    .filter((value) => Number.isFinite(value));
  // Diğer üç şartın sınırı da referanstan (aynı-cisim p90'ı) — kapılı ölçüm
  // `splitRescued` ile AYNI sınırları okur, ikinci eşik yazmaz.
  const refLimit = (key) => {
    const values = ref.map((sample) => sample?.[key]).filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
    return values.length ? values[Math.min(values.length - 1, Math.floor(0.9 * values.length))] : null;
  };
  const longLimit = refLimit("relLong");
  const strengthLimit = refLimit("strengthRel");
  const basePass = (sample) =>
    sample?.band === true
    && Number.isFinite(sample?.relLong) && sample.relLong <= longLimit
    && Number.isFinite(sample?.strengthRel) && sample.strengthRel <= strengthLimit;
  return PATTERN_METRICS.map((metric) => {
    const refValues = valuesOf(ref, metric.id).sort((a, b) => a - b);
    const limit = refValues.length
      ? refValues[Math.min(refValues.length - 1, Math.floor(0.9 * refValues.length))]
      : null;
    const share = (id) => {
      const values = valuesOf(groups?.[id], metric.id);
      if (!values.length || limit === null) return null;
      return round(values.filter((value) => value <= limit).length / values.length, 3);
    };
    // KAPILI pay: bant + ölçü + güç zaten tutuyor VE desen sınırın içinde.
    // Karar bu sütundan verilir: şans eşleşmelerini eleyip referansı koruyan ölçüt.
    const gated = (id) => {
      const list = (Array.isArray(groups?.[id]) ? groups[id] : []).filter(Boolean);
      if (!list.length || limit === null || longLimit === null || strengthLimit === null) return null;
      const pass = list.filter((sample) => basePass(sample)
        && Number.isFinite(sample?.patternSweep?.[metric.id])
        && sample.patternSweep[metric.id] <= limit).length;
      return round(pass / list.length, 3);
    };
    // ÖLÇÜLEBİLİRLİK: desen farkı üretilemeyen çift (ör. `korelasyon`da <3
    // ortak kutu) hiçbir paya girmez → pay düşüşü "ayrım" mı "ölçemedim" mi?
    // Bu sütun olmadan ölçüt seçilmez.
    const measurable = (id) => {
      const list = (Array.isArray(groups?.[id]) ? groups[id] : []).filter(Boolean);
      if (!list.length) return null;
      return round(valuesOf(list, metric.id).length / list.length, 3);
    };
    const refShare = share(referenceId);
    const chanceShare = share("rastgele");
    const refGated = gated(referenceId);
    const chanceGated = gated("rastgele");
    return {
      id: metric.id,
      label: metric.label,
      limit,
      refShare,
      oneShare: share("bosluk-1h"),
      twoShare: share("bosluk-2h"),
      chanceShare,
      // Ayrım: aynı-cisim referansı şanstan ne kadar yüksek pay tutuyor.
      separation: refShare !== null && chanceShare !== null ? round(refShare - chanceShare, 3) : null,
      refGated,
      oneGated: gated("bosluk-1h"),
      twoGated: gated("bosluk-2h"),
      chanceGated,
      refMeasurable: measurable(referenceId),
      oneMeasurable: measurable("bosluk-1h"),
      chanceMeasurable: measurable("rastgele"),
      // ÖLÇÜLEBİLİRLİK KONTROLLÜ pay: yalnız deseni ÖLÇÜLEBİLEN çiftler içinde
      // kapıyı geçenler — "pay düşüşü ölçemedim'den mi, şekil farkından mı?"
      // sorusunun cevabı budur ve KARAR bu sütundan verilir.
      refGivenMeasure: givenMeasure(refGated, measurable(referenceId)),
      oneGivenMeasure: givenMeasure(gated("bosluk-1h"), measurable("bosluk-1h")),
      chanceGivenMeasure: givenMeasure(chanceGated, measurable("rastgele")),
      controlledSeparation: (() => {
        const a = givenMeasure(refGated, measurable(referenceId));
        const b = givenMeasure(chanceGated, measurable("rastgele"));
        return a !== null && b !== null ? round(a - b, 3) : null;
      })(),
      // KARAR ÖLÇÜSÜ: kapılı ayrım (referans − şans).
      gatedSeparation: refGated !== null && chanceGated !== null ? round(refGated - chanceGated, 3) : null,
    };
  });
}

/**
 * KAYITLAR ARASI desen payı: aynı ölçüt tek kayıtta ayrışmış olabilir —
 * genelleme ancak kayıt kayıt tabloyla kurulur (saf; eksik alan `null`, 0 uydurulmaz).
 *
 * @param {Array<{name:string, pairs?:object, row?:object}>} entries
 */
export function patternShareByRecord(entries = []) {
  return (Array.isArray(entries) ? entries : []).filter(Boolean).map((entry) => {
    const pairs = entry.pairs || {};
    const row = entry.row || {};
    // DESENSİZ taban pay (bant + ölçü + güç): desen payı ancak taban ayrıştığı
    // kayıtta okunur — taban ters dönmüşse desen sütunu "genelleme" kanıtı değildir.
    const baseShareOf = (summary) => (summary && summary.count > 0 && Number.isFinite(summary.plausible)
      ? round(summary.plausible / summary.count, 3)
      : null);
    const baseReference = baseShareOf(pairs[BASELINE_RULE.id]);
    const baseChance = baseShareOf(pairs.rastgele);
    return {
      name: entry.name || "",
      baseShare: {
        reference: baseReference,
        one: baseShareOf(pairs["bosluk-1h"]),
        two: baseShareOf(pairs["bosluk-2h"]),
        chance: baseChance,
      },
      baseSeparation: baseReference !== null && baseChance !== null ? round(baseReference - baseChance, 3) : null,
      counts: {
        reference: pairs[BASELINE_RULE.id]?.count ?? 0,
        one: pairs["bosluk-1h"]?.count ?? 0,
        two: pairs["bosluk-2h"]?.count ?? 0,
        chance: pairs.rastgele?.count ?? 0,
      },
      patternShare: {
        reference: row.refGated ?? null,
        one: row.oneGated ?? null,
        two: row.twoGated ?? null,
        chance: row.chanceGated ?? null,
      },
      oneMeasurable: row.oneMeasurable ?? null,
      separation: row.controlledSeparation ?? null,
    };
  });
}

/** En yakın (aynı kutuplu) önceki kutunun boşluğu — kimlik kaybının ölçüsü. */
export function nearestPrevGap(prevList, detection) {
  const prev = Array.isArray(prevList) ? prevList : [];
  const polarity = detectionPolarity(detection);
  const nextBox = detectionBox(detection);
  if (!nextBox) return null;
  let best = null;
  for (const candidate of prev) {
    if (!candidate || detectionPolarity(candidate) !== polarity) continue;
    const prevBox = detectionBox(candidate);
    if (!prevBox) continue;
    const gap = boxGapM(prevBox, nextBox);
    if (gap === null) continue;
    if (best === null || gap < best.gapM) {
      best = { gapM: gap, detection: candidate, sizeBand: sameSizeBand(candidate, detection) };
    }
  }
  return best;
}

/**
 * Karşılaştırma satırlarından kural bazlı özet (saf; ölçüm yoksa sayı UYDURMAZ).
 *
 * @param {Array<{rules:Array, lost:Array}>} rows
 */
export function summariseMatching(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const byRule = MATCH_RULES.map((rule) => {
    const found = list.flatMap((row) => (row.rules || []).filter((entry) => entry.id === rule.id));
    const added = found.reduce((sum, entry) => sum + (Number(entry.added) || 0), 0);
    const dropped = found.reduce((sum, entry) => sum + (Number(entry.dropped) || 0), 0);
    const rescued = found.reduce((sum, entry) => sum + (Number(entry.rescued) || 0), 0);
    const rescuedGaps = found.flatMap((entry) => entry.rescuedGaps || []);
    const rescuedCells = found.flatMap((entry) => entry.rescuedCells || []);
    const bandAgree = found.reduce((sum, entry) => sum + (Number(entry.rescuedBandAgree) || 0), 0);
    return {
      id: rule.id,
      label: rule.label,
      comparisons: found.length,
      added,
      dropped,
      churn: added + dropped,
      churnPerComparison: found.length ? round((added + dropped) / found.length, 2) : null,
      rescued,
      rescuedNoBand: rescued - bandAgree,
      rescuedGap: movementStats(rescuedGaps),
      rescuedCell: movementStats(rescuedCells),
      bandAgree: rescued ? round(bandAgree / rescued, 3) : null,
    };
  });
  // Kimlik kaybı: taban kuralın eşleştirmediği YENİ tespitlerin en yakın eski
  // kutuya boşluğu (hücre). "Aynı cisim kaydı" iddiası bu dağılımdan okunur.
  const lost = list.flatMap((row) => row.lost || []);
  const lostCells = lost.map((entry) => entry.gapCells).filter((v) => Number.isFinite(v));
  const lostM = lost.map((entry) => entry.gapM).filter((v) => Number.isFinite(v));
  // Çift imzaları: kural grupları havuza aynen taşınır (kayma/ölçü/güç
  // dağılımı tek yerde özetlenir).
  const groups = {};
  for (const row of list) {
    for (const [id, samples] of Object.entries(row.pairs || {})) {
      if (!groups[id]) groups[id] = [];
      groups[id].push(...(Array.isArray(samples) ? samples : []));
    }
  }
  const pairs = summarisePairGroups(groups);
  // "Olası aynı cisim" ayrımı: sınırlar aynı-cisim referansından (korunan) okunur.
  const splits = splitRescued(groups, BASELINE_RULE.id);
  for (const [id, split] of Object.entries(splits)) {
    if (pairs[id]) pairs[id] = { ...pairs[id], ...split };
  }
  return {
    comparisons: list.length,
    rules: byRule,
    pairs,
    lost: {
      count: lost.length,
      cells: movementStats(lostCells),
      meters: movementStats(lostM),
      withinOneCell: lostCells.filter((v) => v <= 1).length,
      withinTwoCells: lostCells.filter((v) => v <= 2).length,
    },
  };
}

/**
 * Bir kaydı üretim aralığıyla ölç: yalnız kapının koştuğu turlar analiz edilir.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{seconds?:number, tickMs?:number, sensitivity?:number, intervalMs?:number, rules?:Array}} [options]
 */
export function measureLedgerIdentity(file, roles, {
  seconds = 60,
  tickMs = DEVICE_TICK_MS,
  sensitivity = 50,
  intervalMs = AUTO_ANALYZE_MIN_INTERVAL_MS,
  rules = MATCH_RULES,
  // HAM TUR LİSTELERİ: kilit/kayma sondayı aynı üretim zincirinden besler
  // (`liveLockDriftProbe`). Varsayılan KAPALI — rapor yolu değişmez.
  collectPasses = false,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, intervalMs, error: "alan sütunları çözülemedi", comparisons: [] };
  const sizes = cadenceTicks(rows.length, tickMs, seconds);
  if (!sizes.length) return { name, intervalMs, error: "ölçüm yok", comparisons: [] };

  let planState = null;
  let lastMs = null;
  let analyzedCells = null;
  let prevList = null;
  let prevPatterns = null;
  let prevCellM = 0;
  let analyses = 0;
  const comparisons = [];
  const passes = [];

  sizes.forEach((end, index) => {
    const nowMs = (index + 1) * tickMs;
    const slice = rows.slice(0, end);
    const grid = stepGridPoints({
      rows: slice,
      stepIndex: findStepColumn(slice),
      signalOf: (row) => legacyRowMagnitude(row, cols),
    });
    if (!grid.ok) return;
    const window = liveFrameFromBounds(dataPointBounds(grid.points));
    const plan = planLiveGrid({ frame: window.frame, points: grid.points, previous: planState });
    const frame = plan?.frame ?? window.frame;
    const built = buildDataGrid({
      points: grid.points,
      frame,
      gridRes: plan?.gridRes ?? 0,
      origin: plan?.origin ?? null,
    });
    planState = plan;
    const decision = shouldAutoAnalyze({
      cells: built.cells.length,
      analyzedCells,
      lastMs,
      nowMs,
      minIntervalMs: intervalMs,
    });
    if (!decision.run) return;
    // HAM ölçüm: defter YOK — turun kendi tespit listesi (eşleştirme adayları
    // bu iki ham liste arasında ölçülür).
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
    });
    analyses += 1;
    const cellM = cellStepOf({ frame: built.frame, gridRes: built.gridRes }) ?? 0;
    const list = analysis.detections;
    // Her tespitin HÜCRE DESENİ (bu turun hücreleriyle): eşleşme çifti imzası
    // iki turun yerel z-profilini karşılaştırır (`cellPattern`/`patternDiff`).
    const patterns = list.map((detection) => ({
      3: cellPattern(built.cells, built.frame, detection, { bins: 3 }),
      5: cellPattern(built.cells, built.frame, detection, { bins: 5 }),
    }));

    if (prevList) {
      const baseline = matchDetections(prevList, list, { rule: BASELINE_RULE, cellM: prevCellM });
      // İmza grupları: `korunan` (üretim eşleşmeleri = aynı cisim referansı),
      // her adayın KURTARDIKLARI, ve `rastgele` (şans tabanı).
      const pairs = {
        [BASELINE_RULE.id]: baseline.matches.map((entry) =>
          pairSignature(prevList[entry.prevIndex], list[entry.index], prevCellM, {
            prevPattern: prevPatterns?.[entry.prevIndex] ?? null,
            nextPattern: patterns[entry.index] ?? null,
          })),
      };
      const ruleRows = [];
      for (const rule of rules) {
        const result = matchDetections(prevList, list, { rule, cellM: prevCellM });
        const rescuedMatches = result.matches.filter((entry) => !baseline.matchNext.has(entry.index));
        const gaps = rescuedMatches.map((entry) => entry.gapM).filter((v) => Number.isFinite(v));
        const cells = rescuedMatches
          .map((entry) => (prevCellM > 0 && Number.isFinite(entry.gapM) ? entry.gapM / prevCellM : null))
          .filter((v) => Number.isFinite(v));
        ruleRows.push({
          id: rule.id,
          matched: result.matched,
          added: result.added,
          dropped: result.dropped,
          rescued: rescuedMatches.length,
          rescuedGaps: gaps,
          rescuedCells: cells,
          rescuedBandAgree: rescuedMatches.filter((entry) => entry.sizeBand).length,
        });
        if (rule.id !== BASELINE_RULE.id) {
          pairs[rule.id] = rescuedMatches.map((entry) =>
            pairSignature(prevList[entry.prevIndex], list[entry.index], prevCellM, {
              prevPattern: prevPatterns?.[entry.prevIndex] ?? null,
              nextPattern: patterns[entry.index] ?? null,
            }));
        }
      }
      pairs.rastgele = randomPairs(prevList, list, {
        cellM: prevCellM,
        seed: index + 1,
        prevPatterns,
        nextPatterns: patterns,
      });
      // Kimlik kaybı: tabanın eşleştirmediği YENİ tespitlerin en yakın eski kutu boşluğu.
      const lost = [];
      list.forEach((detection, detIndex) => {
        if (baseline.matchNext.has(detIndex)) return;
        const nearest = nearestPrevGap(prevList, detection);
        if (!nearest) return;
        lost.push({
          gapM: nearest.gapM,
          gapCells: prevCellM > 0 ? nearest.gapM / prevCellM : null,
          sizeBand: nearest.sizeBand,
        });
      });
      comparisons.push({
        tick: index + 1,
        nowMs,
        detections: list.length,
        cellM: round(prevCellM, 3),
        rules: ruleRows,
        pairs,
        lost,
      });
    }

    if (collectPasses) passes.push({ tick: index + 1, nowMs, cellM, list });
    prevList = list;
    prevCellM = cellM;
    prevPatterns = patterns;
    analyzedCells = built.cells.length;
    lastMs = nowMs;
  });

  return {
    name,
    intervalMs,
    rows: rows.length,
    ticks: sizes.length,
    analyses,
    comparisons,
    ...(collectPasses ? { passes } : {}),
  };
}

/** Konsol satırı (saf). */
export function identityRowText(row, summary) {
  const baseline = summary.rules.find((entry) => entry.id === BASELINE_RULE.id);
  return (
    `${row.name} · ${row.intervalMs} ms · ${summary.comparisons} karşılaştırma`
    + ` · taban ekle ${baseline?.added ?? 0} / çek ${baseline?.dropped ?? 0}`
    + ` · kimlik kaybı ${summary.lost.count}`
    + ` (≤1 hücre ${summary.lost.withinOneCell} · ≤2 hücre ${summary.lost.withinTwoCells},`
    + ` medyan ${round(summary.lost.cells.median, 2)} hücre)`
  );
}

/**
 * Kayıtları bul, adayları ölç, raporu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number, intervalMs?:number}} [options]
 */
export function runLedgerIdentityProbe({
  limit: limitArg = null,
  dir: dirArg = null,
  seconds = null,
  intervalMs = null,
  match: matchArg = null,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 3) || 3);
  const span = Math.max(10, Number(seconds ?? process.env.VOTEX_LEDGER_SECONDS ?? 60) || 60);
  const interval = Math.max(250, Number(intervalMs ?? AUTO_ANALYZE_MIN_INTERVAL_MS) || AUTO_ANALYZE_MIN_INTERVAL_MS);
  // Odak filtresi: belirli bir kaydı (ör. `155225-404`) tek başına ölçmek için.
  const match = String(matchArg ?? process.env.VOTEX_RECORD_MATCH ?? "").trim().toLowerCase();
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .filter((file) => !match || path.basename(file).toLowerCase().includes(match))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`defter eşleştirme: ${files.length} kayıt · ${span} s · aralık ${interval} ms · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => {
    const rec = measureLedgerIdentity(file, roles, { seconds: span, intervalMs: interval });
    if (rec.error) {
      console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
      return rec;
    }
    const summary = summariseMatching(rec.comparisons);
    console.log(identityRowText(rec, summary));
    const group = (id) => {
      const p = summary.pairs?.[id];
      if (!p || !p.count) return `${id} 0`;
      return `${id} ${p.count} (bant %${Math.round((p.bandShare ?? 0) * 100)}`
        + ` · ölçü ${round(p.relLong.median, 2)} · güç ${round(p.strengthRel.median, 2)}`
        + ` · boşluk ${round(p.gapCells.median, 2)} hücre`
        + ` · olası aynı ${p.plausible ?? "—"})`;
    };
    console.log(`  çiftler: ${[BASELINE_RULE.id, "kuresel", "bosluk-1h", "bosluk-2h", "rastgele"].map(group).join(" · ")}`);
    return { ...rec, summary };
  });

  const measured = records.filter((rec) => (rec.comparisons || []).length);
  const pooled = summariseMatching(measured.flatMap((rec) => rec.comparisons));

  const lines = [
    "# Defter eşleştirmesi — aynı cisim kayınca yeni kimlik mi alıyor?",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Zaman modeli: cihaz turu ${DEVICE_TICK_MS} ms · ölçüm penceresi ${span} s · analiz aralığı ${interval} ms (simülasyon)`,
    "- Ham ölçüm: defter YOK (`analyzeLiveCells` anlık listesi); kurallar ardışık İKİ analiz turunun ham listelerine uygulanır.",
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Havuz (tüm kayıtlar)",
    "",
    "| kural | karşılaştırma | eklenen | geri çekilen | churn | churn/karşılaştırma | kurtarılan | kurtarılan boşluk medyan (hücre) | p90 | ölçü bandı uyumu |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const row of pooled.rules) {
    lines.push(
      `| ${row.id} | ${row.comparisons} | ${row.added} | ${row.dropped} | ${row.churn}`
      + ` | ${row.churnPerComparison ?? "—"} | ${row.rescued}`
      + ` | ${round(row.rescuedCell.median, 2) ?? "—"} | ${round(row.rescuedCell.p90, 2) ?? "—"}`
      + ` | ${row.bandAgree ?? "—"} |`,
    );
  }
  lines.push(
    "",
    "## Kimlik kaybı (taban kuralın eşleştirmediği yeni tespitler)",
    "",
    `- Kayıp sayısı: ${pooled.lost.count}`,
    `- En yakın eski kutuya boşluk — medyan ${round(pooled.lost.cells.median, 2) ?? "—"} hücre`
      + ` · p90 ${round(pooled.lost.cells.p90, 2) ?? "—"} hücre`
      + ` · medyan ${round(pooled.lost.meters.median, 2) ?? "—"} m`,
    `- ≤ 1 hücre: ${pooled.lost.withinOneCell} · ≤ 2 hücre: ${pooled.lost.withinTwoCells}`,
    "",
    "## Kayıt bazında",
    "",
    "| kayıt | aralık | karşılaştırma | taban ekle/çek | kimlik kaybı | ≤1 hücre | ≤2 hücre | kayıp medyan (hücre) |",
    "|---|---|---|---|---|---|---|---|",
  );
  for (const rec of measured) {
    const summary = rec.summary;
    const baseline = summary.rules.find((entry) => entry.id === BASELINE_RULE.id);
    lines.push(
      `| ${rec.name} | ${rec.intervalMs} ms | ${summary.comparisons} | ${baseline?.added ?? 0}/${baseline?.dropped ?? 0}`
      + ` | ${summary.lost.count} | ${summary.lost.withinOneCell} | ${summary.lost.withinTwoCells}`
      + ` | ${round(summary.lost.cells.median, 2) ?? "—"} |`,
    );
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- SİMÜLASYON: kayıt 250 ms'lik turlara eşit bölünür; gerçek BLE paket zamanlaması/operatör etkileşimi yoktur.",
    "- ADAY kurallar ÜRETİMDE KULLANILMAZ: bu tablo yalnız \"kayma eşleştirmeyi kırıyor mu?\" sorusunun ölçüsüdür; eşik bu ölçümle değiştirilmedi.",
    "- `korunan` ÜRETİMDİR: açgözlü örtüşme (aynı kapı) — 0.4.775'te küresel atama üretime alınmıştı; kesişen tespitlerin yoğun olduğu kayıtta churn/kimlik kaybı düşmediği için giriş geri alındı. `kuresel` ADAYDIR (en çok eşleşme + en büyük toplam örtüşme) — yalnız A/B ölçümü; `kurtarılan` = tabanın ayırdığı ama adayın eşleştirdiği çift.",
    "- `kurtarılan` yalnız taban kuralın ayırdığı çiftlerdir; aynı tespit iki farklı adaya düşebilir (kurallar birbirini dışlamaz).",
    "- Tespitler nesne kanıtı değildir; \"kurtarılan çift aynı cisimdir\" hükmü bu ölçümle kurulmaz.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "defter-eslestirme.md");
  writeSectionsReport({ reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines });
  console.log(`\nrapor: ${reportPath}`);

  // ODAK RAPORU: kurtarılan çiftlerin imzası (ölçü bandı + sinyal sürekliliği).
  // "Aynı cisim mi?" sorusu ancak iki referansla yanıtlanır: tabanın
  // eşleştirdikleri (kesin aynı) ve rastgele şans eşleşmesi (kesin farklı).
  const pairLines = [
    "# Kurtarılan eşleşme çiftlerinin imzası — aynı cisim mi?",
    "",
    `- Kayıt filtresi: ${match ? `\`${match}\`` : "(yok — ölçülen tüm kayıtlar)"}`,
    `- Analiz aralığı: ${interval} ms · pencere ${span} s · simülasyon (250 ms tur)`,
    "- Gruplar: `korunan` = üretim defterinin eşleştirdikleri (aynı-cisim referansı) · "
      + "`bosluk-1h`/`bosluk-2h` = yalnız adayın KURTARDIĞI çiftler · `rastgele` = aynı kutuplu şans eşleşmesi.",
    "- `bant` = ölçü bandı uyumu (`sameSizeBand`) · `ölçü` = göreli uzun kenar farkı · "
      + "`güç` = tepe genliği (`magnetic`) göreli farkı · `z` = z-skor göreli farkı · `derinlik` = |Δ| (ölçülen çift sayısı `n`) · `boşluk` = kutu boşluğu/ hücre.",
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
  ];
  const sweepRows = [];
  for (const rec of measured) {
    pairLines.push(
      `## ${rec.name}`,
      "",
      `| grup | çift | olası aynı | olası (desenli) | bant | ölçü medyan | ölçü p90 | güç medyan | güç p90 | z medyan | desen ${PATTERN_METRIC_ID} | derinlik (n) | boşluk (hücre) |`,
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    );
    for (const id of [BASELINE_RULE.id, "kuresel", "bosluk-1h", "bosluk-2h", "merkez-1h", "merkez-2h", "rastgele"]) {
      const p = rec.summary?.pairs?.[id];
      if (!p) continue;
      pairLines.push(
        `| ${id} | ${p.count} | ${p.plausible ?? "—"} | ${p.plausiblePattern ?? "—"}`
        + ` | ${p.bandShare === null ? "—" : `%${Math.round(p.bandShare * 100)}`}`
        + ` | ${round(p.relLong.median, 3) ?? "—"} | ${round(p.relLong.p90, 3) ?? "—"}`
        + ` | ${round(p.strengthRel.median, 3) ?? "—"} | ${round(p.strengthRel.p90, 3) ?? "—"}`
        + ` | ${round(p.zRel.median, 3) ?? "—"}`
        + ` | ${round(p.patternDiff.median, 3) ?? "—"}`
        + ` | ${round(p.depthM.median, 2) ?? "—"} (${p.depthKnown})`
        + ` | ${round(p.gapCells.median, 2) ?? "—"} |`,
      );
    }
    // DESEN ÖLÇÜTÜ ADAYLARI: yalnız desen şartı — hangi ölçüt aynı-cismi
    // şanstan ayırıyor? Seçim bu tablodan (ayrım sütunu) yapılır.
    const groupOf = (id) => (rec.comparisons || []).flatMap((row) => row.pairs?.[id] || []);
    const sweep = patternMetricSweep({
      [BASELINE_RULE.id]: groupOf(BASELINE_RULE.id),
      "bosluk-1h": groupOf("bosluk-1h"),
      "bosluk-2h": groupOf("bosluk-2h"),
      rastgele: groupOf("rastgele"),
    }, BASELINE_RULE.id);
    sweepRows.push({
      name: rec.name,
      pairs: rec.summary?.pairs,
      row: sweep.find((row) => row.id === PATTERN_METRIC_ID) ?? null,
    });
    pairLines.push(
      "### Desen ölçütü adayları (yalnız desen şartı)",
      "",
      `Üretim ölçütü: \`${PATTERN_METRIC_ID}\` — ${PATTERN_METRIC.label}.`,
      "Sınır her adayın KENDİ referans p90'ıdır; `ayrım` = korunan payı − şans payı.",
      "`korelasyon` en az 3 ortak kutu ister: 2 kutulu çift desen ÖLÇÜLEMEDİ sayılır (0 uydurulmaz) — \"ölçülemedi\" hüküm değildir.",
      "",
      "| ölçüt | p90 | korunan | bosluk-1h | rastgele | ayrım | ölçülebilir: korunan | bosluk-1h | rastgele | kapılı: korunan | bosluk-1h | rastgele | ölçülen içinde kapılı: korunan | bosluk-1h | rastgele | KARAR |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    );
    for (const row of sweep) {
      pairLines.push(
        `| ${row.id === PATTERN_METRIC_ID ? `**${row.id}**` : row.id} | ${round(row.limit, 3) ?? "—"}`
        + ` | ${pct(row.refShare)} | ${pct(row.oneShare)} | ${pct(row.chanceShare)}`
        + ` | ${row.separation === null ? "—" : `${Math.round(row.separation * 100)} puan`}`
        + ` | ${pct(row.refMeasurable)} | ${pct(row.oneMeasurable)} | ${pct(row.chanceMeasurable)}`
        + ` | ${pct(row.refGated)} | ${pct(row.oneGated)} | ${pct(row.chanceGated)}`
        + ` | ${pct(row.refGivenMeasure)} | ${pct(row.oneGivenMeasure)} | ${pct(row.chanceGivenMeasure)}`
        + ` | ${row.controlledSeparation === null ? "—" : `${Math.round(row.controlledSeparation * 100)} puan`} |`,
      );
    }
    pairLines.push("");
    // KURTARILAN çiftler TEK TEK: hangisi gerçekten aynı cisim? Her satır dört
    // şartı ayrı yazar (bant · ölçü · güç · HÜCRE DESENİ; sınırlar referanstan).
    const limits = rec.summary?.pairs?.[BASELINE_RULE.id] || {};
    const rescued = (rec.comparisons || []).flatMap((row) =>
      (row.pairs?.["bosluk-1h"] || []).map((sig) => ({ ...sig, tick: row.tick })));
    if (rescued.length) {
      pairLines.push(
        "### Boşluk ≤ 1 hücre ile kurtarılan çiftler (tek tek)",
        "",
        `Aynı-cisim referans sınırları: ölçü ≤ ${round(limits.longLimit, 3) ?? "—"}`
          + ` · güç ≤ ${round(limits.strengthLimit, 3) ?? "—"}`
          + ` · desen (\`${PATTERN_METRIC_ID}\`) ≤ ${round(limits.patternLimit, 3) ?? "—"}`,
        "",
        "| tur | boşluk (hücre) | bant | ölçü farkı | güç farkı | desen farkı | uyan şart |",
        "|---|---|---|---|---|---|---|",
      );
      for (const sig of rescued) {
        const okBand = sig.band === true;
        const okLong = Number.isFinite(sig.relLong) && Number.isFinite(limits.longLimit) && sig.relLong <= limits.longLimit;
        const okStrength = Number.isFinite(sig.strengthRel) && Number.isFinite(limits.strengthLimit) && sig.strengthRel <= limits.strengthLimit;
        const okPattern = Number.isFinite(sig.patternDiff) && Number.isFinite(limits.patternLimit) && sig.patternDiff <= limits.patternLimit;
        const marks = [okBand ? "bant" : null, okLong ? "ölçü" : null, okStrength ? "güç" : null, okPattern ? "desen" : null]
          .filter(Boolean);
        pairLines.push(
          `| ${sig.tick} | ${round(sig.gapCells, 2) ?? "—"} | ${sig.band ? "✓" : "✗"}`
          + ` | ${round(sig.relLong, 3) ?? "—"} | ${round(sig.strengthRel, 3) ?? "—"}`
          + ` | ${round(sig.patternDiff, 3) ?? "—"} | ${marks.length}/4${marks.length ? ` (${marks.join(" · ")})` : ""} |`,
        );
      }
      pairLines.push("");
    }
    pairLines.push("");
  }
  // KAYITLAR ARASI: tek kayıt genelleme değildir — aynı ölçüt üç kayıtta yan yana.
  if (sweepRows.length > 1) {
    const rows = patternShareByRecord(sweepRows);
    pairLines.push(
      "## Kayıtlar arası karşılaştırma (üretim ölçütü)",
      "",
      "| kayıt | korunan çift | kurtarılan ≤1 hücre | ≤2 hücre | şans | taban (desensiz): korunan | ≤1 hücre | ≤2 hücre | şans | taban ayrımı | desenli olası: korunan | ≤1 hücre | ≤2 hücre | şans | ölçülebilir (≤1 hücre) | ölçülen içinde ayrım |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    );
    for (const row of rows) {
      pairLines.push(
        `| ${row.name} | ${row.counts.reference} | ${row.counts.one} | ${row.counts.two} | ${row.counts.chance}`
        + ` | ${pct(row.baseShare.reference)} | ${pct(row.baseShare.one)} | ${pct(row.baseShare.two)} | ${pct(row.baseShare.chance)}`
        + ` | ${row.baseSeparation === null ? "—" : `${Math.round(row.baseSeparation * 100)} puan`}`
        + ` | ${pct(row.patternShare.reference)} | ${pct(row.patternShare.one)} | ${pct(row.patternShare.two)} | ${pct(row.patternShare.chance)}`
        + ` | ${pct(row.oneMeasurable)}`
        + ` | ${row.separation === null ? "—" : `${Math.round(row.separation * 100)} puan`} |`,
      );
    }
    pairLines.push("");
  }
  pairLines.push(
    "## Sınırlar (hüküm değil)",
    "",
    "- SİMÜLASYON (250 ms tur modeli); tespitler nesne kanıtı değildir.",
    "- `korunan` grubu \"aynı cisim\" REFERANSIDIR ama üretim kuralının kendi kararıdır; "
      + "kurtarılan grup imzada referansa yaklaşırsa \"aynı cisim olabilir\", şansa yaklaşırsa \"ayrı ölçüm\" kanıtı zayıf kalır.",
    "- ADAYLAR üretimde kullanılmaz; bu tablo eşiği değiştirmez (ölçülmüş ayrışma olmadan eşik yazılmaz).",
  );
  const pairReportPath = path.join(OUT_DIR, "kurtarilan-ciftler.md");
  writeSectionsReport({ reportPath: pairReportPath, jsonPath: String(pairReportPath).replace(/\.md$/, ".json"), lines: pairLines });
  console.log(`çift raporu: ${pairReportPath}`);
  return { files: files.length, intervalMs: interval, seconds: span, records, pooled, reportPath, pairReportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/defter-eslestirme.md",
  "reports/canli-sinyal/kurtarilan-ciftler.md",
];
