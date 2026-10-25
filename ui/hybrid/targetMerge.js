/**
 * targetMerge.js — ELIC ölçümü ile füzyon tespiti AYNI cismi gösterdiğinde TEK bulgu.
 *
 * Neden: HİBRİT listesi üç modeli yan yana ekliyordu (ELIC ölçülü yapı motoru ·
 * CSV dilim analizi · füzyon z-skor zinciri). Aynı tünel/metal hem ölçülü
 * yapıda hem füzyon kümesinde çıkınca operatör aynı cismi iki satır ve iki
 * gövde olarak görüyordu (ölçüldü: arşiv vakasında ELIC metal 2,1 × 3,1 m ·
 * 2,1 m derinlik ↔ füzyon metal 3,0 × 2,2 m · 3,2 m).
 *
 * Kural TEK yerde (burası): iki tespit aynı TÜR AİLESİNDE, ayak izleri
 * ÖRTÜŞÜYOR ve derinlikleri uyumluysa aynı hedeftir. Füzyon kopyası sahneye
 * ÇİZİLMEZ; ölçülü yapı kalır ve kaynaklar kanıt olarak yazılır
 * (`evidence` → `objectSummary` satır/kart).
 *
 * UYDURMA YOK:
 *   • Anomali ALANI (`region`: BÖLGE 100 m) obje değildir — hiç eşleşmez,
 *     çizilmeye devam eder.
 *   • Ölçüsü/konumu okunamayan tespit eşleşmez (kutu üretilemez).
 *   • İki tarafın derinliği de ölçülmüşse 2,5 m'den fazla fark ayrı hedeftir;
 *     biri ölçülmemişse yalnız ayak izi karar verir ve kanıt bunu söyler.
 *   • Eşleşme "en iyi örtüşme"dir: aynı ölçülü yapıya iki füzyon kümesi
 *     düşebilir (ikisi de aynı cismin parçası) — kanıt sayısı yazılır.
 *
 * GÜVEN de burada birleşir (`mergedTargetEvidence`): tek kaynaklı bulgu kendi
 * güvenini taşır, iki bağımsız ölçüm aynı hedefi gösteriyorsa güven yeniden
 * türetilir (`combinedConfidence`) — "aynı yer, iki ölçüm" ile "tek ölçüm"
 * aynı yüzdeyi almaz. Eşik/kademe kararı YİNE `sensitivity`tir; burası yalnız
 * girdiyi (güveni) günceller.
 *
 * ÇELİŞKİ de burada ölçülür (`targetConflict`): birleşme kapısı aynı cismin iki
 * ölçümünü kabul ederken derinlik/konum farkı büyük olabilir (aynı sahadaki
 * gerçek çift: ELIC 2,1 m ↔ füzyon 3,2 m). Çelişki birleşmeyi İPTAL ETMEZ,
 * güven birleşirken ölçülen değerlerle birlikte satıra/karta UYARI olarak
 * yazılır — "güven %84" tek başına "iki ölçüm aynı şeyi mi gösteriyor?"
 * sorusunu yanıtlamaz.
 */

import { measuredTierEvidence } from "./sensitivity.js";

/** Ayak izlerinin (küçük olanın alanına göre) en az örtüşmesi. */
export const TARGET_MERGE_MIN_OVERLAP = 0.3;
/** İki tarafın derinliği de ölçülmüşse izin verilen en büyük fark (m). */
export const TARGET_MERGE_MAX_DEPTH_GAP_M = 2.5;

/** Birleşik güvenin kaynak kanalları (etiket TÜKETİCİDE: `OBJECT_SOURCES`). */
export const TARGET_CONFIDENCE_SOURCES = Object.freeze({ measured: "elic", fusion: "fusion" });

const MIN_HALF_M = 0.05;

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Güveni 0–1'e normalize eder (0–100 ölçeğinde gelmiş olabilir); okunamayan
 * değer `null` kalır — ölçülmemiş kanal ortalamaya 0 diye GİRMEZ.
 */
export function unitConfidence(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  const v = n > 1 ? n / 100 : n;
  return Math.max(0, Math.min(1, v));
}

/**
 * Bağımsız kanıtların birleşik güveni: `1 − Π(1 − pᵢ)`.
 *
 * Neden bu kural: iki AYRI ölçüm zinciri aynı hedefi gösteriyorsa "en az biri
 * doğru" olasılığı her birinin tek başına verdiğinden yüksektir; kural
 * monoton arttıran, 1'i aşmayan ve tek kanalda kanalın KENDİSİNİ veren tek
 * formüldür (çarpmayla 1'den büyütme, ortalama ile düşürme yok). Eksik kanal
 * listeye girmez (0 sayılmaz) — ölçülmemiş veri ceza değildir.
 *
 * @param {number[]} values — 0–1 (ya da 0–100) güvenler
 * @returns {number|null} birleşik güven; hiç okunabilir değer yoksa `null`
 */
export function combinedConfidence(values = []) {
  const list = (Array.isArray(values) ? values : [values]).map(unitConfidence).filter((v) => v !== null);
  if (list.length === 0) return null;
  let survive = 1;
  for (const p of list) survive *= (1 - p);
  return 1 - survive;
}

/**
 * Tür ailesi: aynı ailedeki tespitler aynı cismin ölçümü olabilir.
 * Oda/boşluk/şaft aynı "kapalı hacim" ailesidir (füzyon sınıflaması boyuta
 * göre oda/boşluk ayırır); tünel ve metal ayrı ailelerdir.
 */
export function targetFamily(type) {
  const t = String(type ?? "").toLowerCase();
  if (t === "metal") return "metal";
  if (t === "tunnel") return "tunnel";
  if (t === "chamber" || t === "void" || t === "shaft" || t === "room" || t === "tomb") {
    return "cavity";
  }
  return t || "unknown";
}

function detectionBox(det) {
  if (!det || typeof det !== "object") return null;
  const x0 = num(det.x0);
  const z0 = num(det.z0);
  const x1 = num(det.x1);
  const z1 = num(det.z1);
  const width = num(det.widthM);
  const length = num(det.lengthM);
  if (x0 !== null && z0 !== null && x1 !== null && z1 !== null) {
    // Ölçülü hat (tünel): uçlar + koridor genişliği. Dönüşü bilinmediği için
    // genişlik her iki eksende pay olarak eklenir (muhafazakâr kutu; uydurma
    // uzunluk yok).
    const half = Math.max((width ?? 0) / 2, MIN_HALF_M);
    return {
      x0: Math.min(x0, x1) - half,
      x1: Math.max(x0, x1) + half,
      z0: Math.min(z0, z1) - half,
      z1: Math.max(z0, z1) + half,
    };
  }
  const cx = num(det.x);
  const cz = num(det.z);
  if (cx === null || cz === null) return null;
  const hw = Math.max((width ?? 0) / 2, MIN_HALF_M);
  const hl = Math.max((length ?? 0) / 2, MIN_HALF_M);
  return { x0: cx - hw, x1: cx + hw, z0: cz - hl, z1: cz + hl };
}

function boxArea(box) {
  return Math.max(0, box.x1 - box.x0) * Math.max(0, box.z1 - box.z0);
}

function overlapRatio(a, b) {
  const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const iz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  if (ix <= 0 || iz <= 0) return 0;
  const inter = ix * iz;
  const smaller = Math.min(boxArea(a), boxArea(b));
  return smaller > 0 ? inter / smaller : 0;
}

function centreDistance(a, b) {
  const ax = (a.x0 + a.x1) / 2;
  const az = (a.z0 + a.z1) / 2;
  const bx = (b.x0 + b.x1) / 2;
  const bz = (b.z0 + b.z1) / 2;
  return Math.hypot(ax - bx, az - bz);
}

function depthCompatible(a, b) {
  if (a?.depthKnown !== true || b?.depthKnown !== true) return { ok: true, compared: false };
  const da = num(a.depth);
  const db = num(b.depth);
  if (da === null || db === null) return { ok: true, compared: false };
  return { ok: Math.abs(da - db) <= TARGET_MERGE_MAX_DEPTH_GAP_M, compared: true };
}

/**
 * Çelişki eşikleri — birleşen iki ölçüm "aynı cisim" dese de birbirini
 * tutmayabilir (derinlik/konum). Eşikler UYDURMA DEĞİL, birleşme kapısından
 * türetilir: derinlikte kapının YARISI (2,5 m / 2 = 1,25 m) ya da derinliğin
 * YARISI kadar fark; konumda ise iki kutunun küçüğünün YARI KÖŞEGENİ (kendi
 * boyuna göre ölçekli — mutlak metre uydurulmaz).
 */
export const TARGET_CONFLICT_DEPTH_M = TARGET_MERGE_MAX_DEPTH_GAP_M / 2;
export const TARGET_CONFLICT_DEPTH_SHARE = 0.5;

/**
 * Eşleşen iki ölçümün ÇELİŞKİSİNİ ölç (yalnız ölçülebilen eksenler).
 *
 * Neden gerekli: birleşme kapısı (≥ %30 örtüşme, ≤ 2,5 m derinlik farkı) aynı
 * cismin iki ölçümünü tek bulguda topluyor; ama 2,1 m ↔ 3,2 m derinlik veya
 * kaymış merkez operatör için çelişkidir ve güven birleşirken GİZLENMEMELİ.
 * Burada yalnız ölçülen farklar raporlanır: bir tarafın derinliği okunamıyorsa
 * derinlik çelişkisi YOKTUR (uydurma fark yok), konum ise iki tarafta da ölçülü
 * kutudan gelir.
 *
 * @param {Object} measured — ölçülü (ELIC) tespit
 * @param {Object} fusion — füzyon tespiti
 * @returns {{conflict:boolean, depthConflict:boolean, shiftConflict:boolean,
 *   depthGapM:number|null, measuredDepth:number|null, fusionDepth:number|null,
 *   shiftM:number, shiftLimitM:number, severity:number}}
 */
export function targetConflict(measured = null, fusion = null) {
  const a = detectionBox(measured);
  const b = detectionBox(fusion);
  const shiftM = a && b ? centreDistance(a, b) : 0;
  // Küçük kutunun yarı köşegeni: "merkezler kendi boyundan fazla ayrı mı?".
  const width = a && b ? Math.min(a.x1 - a.x0, b.x1 - b.x0) : 0;
  const length = a && b ? Math.min(a.z1 - a.z0, b.z1 - b.z0) : 0;
  const shiftLimitM = Math.max(Math.hypot(width, length) / 2, MIN_HALF_M);
  // ÖLÇÜSÜ OKUNAMAYAN taraf nokta kutusudur (0,1 m): merkez karşılaştırması
  // yanıltıcı olurdu (bir noktanın "kayması" diye bir şey yok) — çelişki
  // yalnız iki tarafın da ölçülü ayak izi varsa ölçülür.
  const sized = width > 2 * MIN_HALF_M + 1e-9 && length > 2 * MIN_HALF_M + 1e-9;
  const shiftConflict = sized && shiftM >= shiftLimitM;

  let measuredDepth = null;
  let fusionDepth = null;
  let depthGapM = null;
  let depthConflict = false;
  if (measured?.depthKnown === true && fusion?.depthKnown === true) {
    measuredDepth = num(measured.depth);
    fusionDepth = num(fusion.depth);
    if (measuredDepth !== null && fusionDepth !== null) {
      depthGapM = Math.abs(measuredDepth - fusionDepth);
      const relativeLimit = TARGET_CONFLICT_DEPTH_SHARE * Math.min(measuredDepth, fusionDepth);
      depthConflict = depthGapM >= TARGET_CONFLICT_DEPTH_M || depthGapM >= relativeLimit;
    }
  }

  const severity = Math.max(
    depthConflict && depthGapM !== null ? depthGapM / TARGET_CONFLICT_DEPTH_M : 0,
    shiftConflict ? shiftM / shiftLimitM : 0,
  );
  return {
    conflict: depthConflict || shiftConflict,
    depthConflict,
    shiftConflict,
    depthGapM,
    measuredDepth,
    fusionDepth,
    shiftM,
    shiftLimitM,
    severity,
  };
}

/**
 * Bir füzyon tespitine en iyi uyan ölçülü hedefi bul (eşleşme yoksa `null`).
 *
 * @param {Object} fusion — füzyon tespiti (x/z, widthM/lengthM, depth, depthKnown)
 * @param {Array<{det:Object, box:Object}>} measured — kutulanmış ölçülü tespitler
 * @returns {{det:Object, ratio:number, depthCompared:boolean}|null}
 */
export function bestMeasuredTarget(fusion, measured = []) {
  const fBox = detectionBox(fusion);
  if (!fBox) return null;
  const family = targetFamily(fusion.type);
  let best = null;
  for (const entry of measured) {
    if (!entry?.det || !entry.box) continue;
    if (targetFamily(entry.det.type) !== family) continue;
    const depth = depthCompatible(fusion, entry.det);
    if (!depth.ok) continue;
    const ratio = overlapRatio(fBox, entry.box);
    if (ratio < TARGET_MERGE_MIN_OVERLAP) continue;
    if (
      !best
      || ratio > best.ratio
      || (ratio === best.ratio && centreDistance(fBox, entry.box) < centreDistance(fBox, best.box))
    ) {
      best = { det: entry.det, box: entry.box, ratio, depthCompared: depth.compared };
    }
  }
  return best;
}

/**
 * ELIC ölçümleri ile füzyon tespitlerini aynı hedefte birleştir.
 *
 * @param {Object} input
 * @param {Array} [input.elicDetections] — çerçeveye taşınmış ölçülü tespitler
 *   (`elicitFrameDetections().detections`; `ref` = kaynak yapı)
 * @param {Array} [input.fusionDetections] — sahneye çizilen füzyon tespitleri
 * @returns {{fusionDrawn:Array, evidence:Map, matched:number, fusionTotal:number,
 *   note:string, groups:Array}}
 *   `fusionDrawn` = kopyası çizilecek füzyon tespitleri (eşleşmeyenler + alanlar),
 *   `evidence` = ölçülü yapının `ref`i → {sources, fusionCount, fusionTypes,
 *   depthCompared, fusionConfidences, conflictCount, conflict} (satır/kart bunları
 *   kanıt olarak yazar: birleşik güven + ölçüm çelişkisi uyarısı).
 */
export function consolidateTargets({ elicDetections = [], fusionDetections = [] } = {}) {
  const measured = (Array.isArray(elicDetections) ? elicDetections : [])
    .filter((d) => d && typeof d === "object" && d.ref)
    .map((det) => ({ det, box: detectionBox(det) }))
    .filter((entry) => entry.box);

  const fusion = Array.isArray(fusionDetections) ? fusionDetections.filter(Boolean) : [];
  const fusionDrawn = [];
  const evidence = new Map();
  const groups = [];
  let matched = 0;

  for (const f of fusion) {
    // Anomali ALANI obje değildir: ölçülü bir yapıyla "aynı cisim" sayılmaz.
    if (f.region === true) {
      fusionDrawn.push(f);
      continue;
    }
    const hit = bestMeasuredTarget(f, measured);
    if (!hit) {
      fusionDrawn.push(f);
      continue;
    }
    matched += 1;
    const entry = evidence.get(hit.det.ref) || {
      sources: ["elic", "fusion"],
      fusionCount: 0,
      fusionTypes: [],
      depthCompared: false,
      // Füzyon tarafının ÖLÇÜLEN güven(ler)i: birleşik güven bunlardan türetilir
      // (`mergedTargetEvidence`) — ikinci bir ölçüm kaynağı yok.
      fusionConfidences: [],
      // Çelişki: güven birleşirken ölçümlerin ayrıştığı gizlenmez. En AĞIR
      // çelişki saklanır (kaç eşleşmenin çeliştiği `conflictCount`ta sayılır).
      conflictCount: 0,
      conflict: null,
    };
    entry.fusionCount += 1;
    const fusionConfidence = unitConfidence(f.confidence);
    if (fusionConfidence !== null) entry.fusionConfidences.push(fusionConfidence);
    const conflict = targetConflict(hit.det, f);
    if (conflict.conflict) {
      entry.conflictCount += 1;
      if (!entry.conflict || conflict.severity > entry.conflict.severity) entry.conflict = conflict;
    }
    const type = typeof f.type === "string" ? f.type : "";
    if (type && !entry.fusionTypes.includes(type)) entry.fusionTypes.push(type);
    entry.depthCompared = entry.depthCompared || hit.depthCompared;
    evidence.set(hit.det.ref, entry);
    groups.push({ measured: hit.det, fusion: f, ratio: hit.ratio });
  }

  return {
    fusionDrawn,
    evidence,
    groups,
    matched,
    fusionTotal: fusion.length,
    note: matched > 0
      ? `${matched} füzyon tespiti ölçülen yapıyla aynı hedefe düştü — sahne ve listede tek bulgu.`
      : "",
  };
}

/**
 * Ölçülü bir hedefin GÜVENİ — iki kaynak aynı cismi gösteriyorsa YENİDEN türetilir.
 *
 * TEK karar yeri (burası): tek kaynaklı bulgunun güveni kaynağın kendi güvenidir
 * (değişmez); ELIC ölçümü ile füzyon tespiti aynı hedefe düştüyse iki bağımsız
 * ölçümün kanıtı birleşir (`combinedConfidence`). Böylece "aynı yer, iki ayrı
 * ölçüm" ile "tek ölçüm" aynı yüzdeyi ALMAZ — birleşik güven hiçbir zaman tek
 * kanalın altına düşmez ve 1'e ulaşmaz.
 *
 * Aynı kaynağın iki tespiti (iki füzyon kümesi) BAĞIMSIZ sayılmaz: füzyon tarafı
 * tek kanal olarak ORTALAMASIYLA girer; birleşim ELIC ↔ füzyon arasındadır.
 *
 * @param {Object} input
 * @param {number|null} [input.measured] — ELIC kaydının kendi güveni
 * @param {Object|null} [input.evidence] — `consolidateTargets().evidence` değeri
 * @returns {{value:number|null, measured:number|null, fusion:number[],
 *   fusionCount:number, fusionMean:number|null, combined:boolean,
 *   parts:Array<{key:'elic'|'fusion', value:number, count?:number}>}}
 */
export function mergedTargetEvidence({ measured = null, evidence = null } = {}) {
  const measuredValue = unitConfidence(measured);
  const fusion = (Array.isArray(evidence?.fusionConfidences) ? evidence.fusionConfidences : [])
    .map(unitConfidence)
    .filter((v) => v !== null);
  const fusionMean = fusion.length > 0
    ? fusion.reduce((sum, v) => sum + v, 0) / fusion.length
    : null;
  const fusionCount = Math.max(Number(evidence?.fusionCount) || 0, fusion.length);
  const combined = measuredValue !== null && fusionMean !== null;

  const parts = [];
  if (measuredValue !== null) parts.push({ key: TARGET_CONFIDENCE_SOURCES.measured, value: measuredValue });
  if (fusionMean !== null) {
    parts.push({
      key: TARGET_CONFIDENCE_SOURCES.fusion,
      value: fusionMean,
      ...(fusion.length > 1 ? { count: fusion.length } : {}),
    });
  }

  // Birleşik güven yalnız İKİ kaynak da okunabildiğinde hesaplanır; tek kanal
  // varsa değer odur (uydurma ikinci kanal yok).
  const value = combined
    ? combinedConfidence([measuredValue, fusionMean])
    : (measuredValue ?? fusionMean);

  return { value, measured: measuredValue, fusion, fusionCount, fusionMean, combined, parts };
}

/**
 * Ölçülü tespitlerin güvenini birleşik güvene çevir ve kademesini AYNI kararla
 * yeniden yaz (`sensitivity.measuredTierEvidence`).
 *
 * Neden gerekli: sahnedeki ELIC gövdesi kendi kovasına `tier` ile girer; liste
 * satırı ise güveni/kademeyi `objectSummary` içinde türetir. Birleşme sahne
 * kurulmadan önce bilinmediği için (eşleşme çerçeveye taşınmış tespitlerle
 * yapılır) güven burada güncellenir; eşik/kural YENİ DEĞİL, girdi güncellenmiş
 * olur — sahne kovası ile liste kademesi böylece aynı sayıyı okur.
 *
 * @param {Array} detections — çerçeveye taşınmış ELIC tespitleri (`ref` taşır)
 * @param {Map|Object|null} evidence — `consolidateTargets().evidence`
 * @param {Object|null} params — `calculateSensitivityParameters` çıktısı
 * @param {(det:Object)=>number|null} [signalOf] — ELIC anomali genliği okuyucusu
 *   (alan adı zinciri `objectSummary.measuredSignalOf`; ikinci kez yazılmaz)
 * @returns {number} güncellenen tespit sayısı
 */
export function applyMergedConfidence(detections = [], evidence = null, params = null, signalOf = null) {
  const list = Array.isArray(detections) ? detections : [];
  let updated = 0;
  for (const det of list) {
    if (!det || typeof det !== "object" || !det.ref) continue;
    const ev = typeof evidence?.get === "function" ? evidence.get(det.ref) : null;
    if (!ev || !(Number(ev.fusionCount) > 0)) continue;
    const merged = mergedTargetEvidence({ measured: det.confidence, evidence: ev });
    if (merged.value === null) continue;
    det.confidence = merged.value;
    const signal = typeof signalOf === "function" ? signalOf(det) : null;
    const why = measuredTierEvidence({ confidence: merged.value, signal }, params);
    det.tier = why.tier;
    det.tierWhy = why;
    updated += 1;
  }
  return updated;
}
