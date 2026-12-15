/**
 * metalRepeatProbe.mjs — METAL tespitleri yeniden ölçülüyor mu? (ÖLÇÜM; üretim
 * hükmü `recordingVerdict` DEĞİŞMEZ)
 *
 * İKİ YÖN, iki soru:
 *
 *   İLERİ (revisits) — "dönüş noktalarında metal var mı?": göreli yürüyüş izi
 *     (`magneticTrack.localization.framePoints`) kendi içinde tekrar etmeyen
 *     geçişlere bölünür; iz daha önce geçtiği bir noktaya 1 hücre yarıçapında
 *     dönerse geçiş kapanır, yenisi orada açılır. Her dönüş noktası için ÜRETİM
 *     metal tespitlerine en yakın mesafe ölçülür.
 *
 *   TERS (visits) — "metal tespitlerinin hücreleri izde kaç kez ziyaret
 *     edilmiş?": izin hücre dizisinde her hücrenin kaç AYRI ziyareti olduğu
 *     sayılır (ardışık aynı hücre = tek ziyaret); metal tespitlerinin düştüğü
 *     hücrelerin ziyaret sayıları bu dağılımdan okunur.
 *
 * ŞANS TABANI her iki yönde de aynı raporun içinde: ileri yönde metal
 * merkezleri çerçevede karıştırılır; ters yönde ziyaret dağılımından AYNI
 * SAYIDA hücre deterministik olarak çekilir (`mulberry32`).
 *
 * SINIR: iz görelidir (adım × varsayım), hücre = tarama sırası/ızgara hücresi
 * (metre iddiası yok). Yakınlık/ziyaret "aynı hedef" kanıtı değildir. Eşik
 * UYDURULMAZ: 1/2/3/5 hücre kesitleri aynı tabloda verilir.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { radarDepthFromPoints } from "../ui/radar/radarReplay.js";
import { recordingTrackOf } from "../ui/recording/recordingRange.js";
import { sliceIntoWindows } from "../ui/recording/timeWindows.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

/** Tespit türü sözcüğü (tek kaynak: tespit nesnesinin kendi `type`ı). */
export const METAL_TYPE = "metal";
/** Ziyaret geçişi: en kısa geçiş (adım) ve kayıt başına en çok geçiş (sınır). */
export const PASS_MIN_STEPS = 6;
export const PASS_MAX = 32;
/** Uzaklık kesitleri (hücre) — tabloda HEPSİ yazılır, biri "doğru" seçilmez. */
export const CELL_THRESHOLDS = Object.freeze([1, 2, 3, 5]);
/** Eski ölçüm (eşit satır pencereleri) varsayılanları. */
export const DEFAULT_WINDOWS = 8;
export const DEFAULT_OVERLAP = 0.5;
/** Ters yön şans tabanı çekiliş sayısı. */
export const BASELINE_DRAWS = 200;

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const fmt = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits).replace(".", ",") : "—");
const fmtInt = (value) => (Number.isFinite(value) ? String(Math.round(value)) : "—");
function median(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/** Deterministik PRNG (şans tabanı aynı girdide aynı sonucu verir). */
export function mulberry32(seed = 1) {
  let a = (Number(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Yalnız metal tespitleri (tür karşılaştırması büyük/küçük harf duyarsız). */
export function metalOnly(list = []) {
  return (Array.isArray(list) ? list : [])
    .filter((detection) => detection && typeof detection === "object")
    .filter((detection) => String(detection.type || "").toLowerCase() === METAL_TYPE);
}

/** Hücre boyu (çerçeve birimi): çerçeve ortalaması / ızgara çözünürlüğü. */
export function cellStepOf(frame, gridRes) {
  const res = num(gridRes);
  const width = num(frame?.widthM);
  const length = num(frame?.lengthM);
  if (res === null || res <= 0 || width === null || length === null) return null;
  return ((width + length) / 2) / res;
}

/** Izgara bölmesi — iz hücreleri ve tespit hücreleri AYNI bölmeden okunur. */
export function cellGridOf(frame, gridRes) {
  const res = num(gridRes);
  const width = num(frame?.widthM);
  const length = num(frame?.lengthM);
  if (res === null || res <= 0 || width === null || length === null || width <= 0 || length <= 0) return null;
  const cellW = width / res;
  const cellL = length / res;
  return {
    cellW,
    cellL,
    keyOf: (x, z) => {
      const px = num(x);
      const pz = num(z);
      if (px === null || pz === null) return null;
      return `${Math.floor(px / cellW)}:${Math.floor(pz / cellL)}`;
    },
  };
}

/** İz noktaları → hücre dizisi (nokta başına bir hücre). */
export function trackCellsOf(points = [], { frame = null, gridRes = 0 } = {}) {
  const grid = cellGridOf(frame, gridRes);
  if (!grid) return [];
  const out = [];
  for (const point of Array.isArray(points) ? points : []) {
    const x = num(point?.x);
    const y = num(point?.y) ?? num(point?.z);
    if (x === null || y === null) continue;
    const key = grid.keyOf(x, y);
    const [i, j] = key.split(":").map(Number);
    out.push({ cell: key, i, j, x, y });
  }
  return out;
}

/**
 * Hücre başına AYRI ZİYARET sayısı (ardışık aynı hücre tek ziyarettir).
 *
 * SINIR: iz titremesi aynı hücreye A-B-A deseniyle dönerse iki ziyaret sayılır;
 * yarıçap birleştirmesi yapılmaz (ikinci bir kural yazmamak için).
 */
export function visitCountsOf(cells = []) {
  const counts = new Map();
  let previous = null;
  for (const cell of Array.isArray(cells) ? cells : []) {
    if (cell.cell === previous) continue;
    counts.set(cell.cell, (counts.get(cell.cell) || 0) + 1);
    previous = cell.cell;
  }
  return counts;
}

/**
 * GEÇİŞLERİ GÖRELİ İZİN AYNI NOKTAYA DÖNÜŞÜNE BAĞLA.
 *
 * Geçiş kendi içinde tekrar etmeyen segmenttir; iz `radiusM` yarıçapı içinde
 * daha önce geçtiği bir noktaya dönerse geçiş kapanır, yenisi orada açılır
 * (dönüş noktası iki geçişte de bulunur). Birebir hücre eşitliği kullanılmaz:
 * hücre sınırı ızgara FAZINA bağlıdır ve faz kayınca ziyaret kaybolur.
 */
export function revisitPasses(cells = [], {
  minSteps = PASS_MIN_STEPS, maxPasses = PASS_MAX, radiusM = null,
} = {}) {
  const list = Array.isArray(cells) ? cells : [];
  const min = Number.isFinite(Number(minSteps)) && Number(minSteps) >= 1 ? Math.floor(Number(minSteps)) : PASS_MIN_STEPS;
  const cap = Number.isFinite(Number(maxPasses)) && Number(maxPasses) >= 2 ? Math.floor(Number(maxPasses)) : PASS_MAX;
  const radius = num(radiusM);
  const useRadius = radius !== null && radius > 0;
  const passes = [];
  const revisits = [];
  let start = 0;
  let seen = new Map();
  const remember = (index) => {
    const key = `${list[index].i}:${list[index].j}`;
    if (!seen.has(key)) seen.set(key, index);
  };
  for (let i = 0; i < list.length; i += 1) {
    const cell = list[i];
    let firstAt;
    if (useRadius) {
      for (let di = -1; di <= 1; di += 1) {
        for (let dj = -1; dj <= 1; dj += 1) {
          const other = seen.get(`${cell.i + di}:${cell.j + dj}`);
          if (other === undefined) continue;
          if (Math.hypot(list[other].x - cell.x, list[other].y - cell.y) > radius) continue;
          if (firstAt === undefined || other < firstAt) firstAt = other;
        }
      }
    } else {
      firstAt = seen.get(`${cell.i}:${cell.j}`);
    }
    if (firstAt !== undefined && i - start >= min && passes.length < cap) {
      revisits.push({ cell: cell.cell, pass: passes.length, at: i, firstAt, x: cell.x, y: cell.y });
      passes.push({ start, end: i });
      start = i;
      seen = new Map();
      remember(i);
      continue;
    }
    remember(i);
  }
  if (start < list.length) passes.push({ start, end: list.length - 1 });
  return { passes, revisits };
}

/* ─────────────────────────── İLERİ YÖN ─────────────────────────── */

/**
 * Dönüş noktalarında metal var mı?
 *
 * Geçiş başına AYRI ANALİZ yapılmaz: üretim ızgarası (`trackGridPoints`)
 * hücreleri birleştirir (hücre başına tek medyan + `samples`), yani "2.
 * ziyarette ölçüldü mü" bilgisi ızgarada yok — birleşik değeri iki geçişe
 * yazmak tekrarı ÜRETİRDİ.
 */
export function revisitMetalStats(metalDetections = [], revisits = [], {
  cellStepM = null, thresholds = CELL_THRESHOLDS, control = true, frame = null, seed = 1,
} = {}) {
  const step = num(cellStepM);
  const limits = (Array.isArray(thresholds) ? thresholds : CELL_THRESHOLDS)
    .map((k) => num(k))
    .filter((k) => k !== null && k > 0);
  const metals = metalOnly(metalDetections);
  const events = (Array.isArray(revisits) ? revisits : [])
    .filter((r) => r && Number.isFinite(Number(r.x)) && Number.isFinite(Number(r.y)));
  const nearest = (list, x, z) => list.reduce((best, detection) => {
    const dx = num(detection?.x);
    const dz = num(detection?.z);
    if (dx === null || dz === null) return best;
    return Math.min(best, Math.hypot(dx - x, dz - z));
  }, Infinity);
  const nearestAll = (list) => events.map((event) => nearest(list, event.x, event.y));
  const asCells = (distances) => (step !== null && step > 0
    ? distances.filter((d) => Number.isFinite(d)).map((d) => d / step)
    : []);
  const cells = asCells(nearestAll(metals));
  const width = num(frame?.widthM);
  const length = num(frame?.lengthM);
  const shuffled = width > 0 && length > 0
    ? metals.map((detection, index) => {
      const random = mulberry32(Number(seed) + index * 131);
      return { ...detection, x: random() * width, z: random() * length };
    })
    : [];
  const controlCells = shuffled.length === metals.length && metals.length > 0
    ? asCells(nearestAll(shuffled))
    : [];
  return {
    revisits: events.length,
    metalTotal: metals.length,
    repeatAt: limits.map((k) => cells.filter((c) => c <= k).length),
    controlRepeatAt: control ? limits.map((k) => controlCells.filter((c) => c <= k).length) : null,
    nearestMedianCells: median(cells),
    cellStepM: step !== null && step > 0 ? step : null,
  };
}

/* ──────────────────────────── TERS YÖN ──────────────────────────── */

/**
 * Metal tespitlerinin hücreleri izde kaç kez ziyaret edilmiş?
 *
 * @param {Array} metalDetections — üretim tespitleri (x/z ızgara uzayında)
 * @param {Array} cells — izin hücre dizisi (`trackCellsOf` çıktısı)
 * @param {{frame?:object|null, gridRes?:number, control?:boolean,
 *   draws?:number, seed?:number}} [options]
 * @returns {{
 *   metals:number, visitedCells:number,
 *   visitMean:number|null, visitOne:number, visitTwo:number, visitThree:number,
 *   allVisitMean:number|null,
 *   baselineMean:number|null, baselineTwo:number|null, unvisited:number,
 * }}
 */
export function metalVisitStats(metalDetections = [], cells = [], {
  frame = null, gridRes = 0, control = true, draws = BASELINE_DRAWS, seed = 1,
} = {}) {
  const grid = cellGridOf(frame, gridRes);
  const counts = visitCountsOf(cells);
  const metals = metalOnly(metalDetections);
  if (!grid || metals.length === 0 || counts.size === 0) {
    return {
      metals: metals.length,
      unvisited: metals.length,
      visitedCells: counts.size,
      visitMean: null,
      visitOne: 0,
      visitTwo: 0,
      visitThree: 0,
      allVisitMean: null,
      baselineMean: null,
      baselineTwo: null,
    };
  }
  const observed = metals
    .map((detection) => counts.get(grid.keyOf(detection.x, detection.z)) || 0);
  const visitsOf = (values) => values.filter((v) => v > 0);
  const meanOf = (values) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
  const observedVisits = visitsOf(observed);
  const visitMean = meanOf(observedVisits);
  const unvisited = observed.filter((v) => v === 0).length;
  const two = observedVisits.filter((v) => v >= 2).length;
  const three = observedVisits.filter((v) => v >= 3).length;

  // ŞANS TABANI: izin GÖRDÜĞÜ hücrelerden aynı sayıda çekiliş (deterministik).
  const pool = [...counts.values()];
  const allMean = meanOf(pool);
  const sampleSize = observedVisits.length;
  const random = mulberry32(Number(seed));
  const means = [];
  const twos = [];
  if (control && sampleSize > 0 && pool.length > 0) {
    for (let draw = 0; draw < Math.max(1, Number(draws) || BASELINE_DRAWS); draw += 1) {
      let sum = 0;
      let hits = 0;
      for (let n = 0; n < sampleSize; n += 1) {
        const value = pool[Math.floor(random() * pool.length)];
        sum += value;
        if (value >= 2) hits += 1;
      }
      means.push(sum / sampleSize);
      twos.push(hits);
    }
  }
  return {
    metals: metals.length,
    unvisited,
    visitedCells: counts.size,
    visitMean,
    visitOne: observedVisits.filter((v) => v === 1).length,
    visitTwo: two,
    visitThree: three,
    allVisitMean: allMean,
    baselineMean: means.length ? meanOf(means) : null,
    baselineTwo: twos.length ? meanOf(twos) : null,
  };
}

/* ─────────────────────────── Eski ölçüm ─────────────────────────── */

/** Eşit satır pencereleri — 0.4.651 ölçümü (korunur, varsayılan değil). */
export function windowMetalStats(perWindow = [], { cellStepM = null, thresholds = CELL_THRESHOLDS, control = true, seed = 1 } = {}) {
  const windows = (Array.isArray(perWindow) ? perWindow : []).map(metalOnly);
  const step = num(cellStepM);
  const limits = (Array.isArray(thresholds) ? thresholds : CELL_THRESHOLDS)
    .map((k) => num(k))
    .filter((k) => k !== null && k > 0);
  const points = [];
  windows.forEach((list, windowIndex) => {
    for (const detection of list) points.push({ windowIndex, detection });
  });
  const pairStats = (source) => {
    const distances = [];
    const nearest = source.map(() => Infinity);
    for (let i = 0; i < source.length; i += 1) {
      for (let j = i + 1; j < source.length; j += 1) {
        if (source[i].windowIndex === source[j].windowIndex) continue;
        const ax = num(source[i].detection.x);
        const az = num(source[i].detection.z);
        const bx = num(source[j].detection.x);
        const bz = num(source[j].detection.z);
        if (ax === null || az === null || bx === null || bz === null) continue;
        const distance = Math.hypot(ax - bx, az - bz);
        distances.push(distance);
        if (distance < nearest[i]) nearest[i] = distance;
        if (distance < nearest[j]) nearest[j] = distance;
      }
    }
    const cells = step !== null && step > 0 ? distances.map((d) => d / step) : [];
    const nearestCells = step !== null && step > 0
      ? nearest.filter((d) => Number.isFinite(d)).map((d) => d / step)
      : [];
    return {
      pairs: distances.length,
      pairsAt: limits.map((k) => cells.filter((c) => c <= k).length),
      repeatedAt: limits.map((k) => nearestCells.filter((c) => c <= k).length),
      nearestMedianCells: median(nearestCells),
    };
  };
  const base = pairStats(points);
  const coords = points.map(({ detection }) => ({ x: num(detection.x), z: num(detection.z) }));
  const random = mulberry32(seed);
  for (let i = coords.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const swap = coords[i];
    coords[i] = coords[j];
    coords[j] = swap;
  }
  const controlStats = control
    ? pairStats(points.map((point, index) => ({ windowIndex: point.windowIndex, detection: { ...point.detection, ...coords[index] } })))
    : null;
  return {
    windows: windows.length,
    metalTotal: points.length,
    windowsWithMetal: windows.filter((list) => list.length > 0).length,
    ...base,
    control: controlStats,
    cellStepM: step !== null && step > 0 ? step : null,
  };
}

/* ─────────────────────────── Toplamlar ─────────────────────────── */

export function totalsOf(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const sum = (pick) => list.reduce((acc, row) => acc + (Number(pick(row)) || 0), 0);
  return {
    recordings: list.length,
    windows: sum((r) => r.stats.windows),
    metalTotal: sum((r) => r.stats.metalTotal),
    windowsWithMetal: sum((r) => r.stats.windowsWithMetal),
    pairs: sum((r) => r.stats.pairs),
    pairsAt: CELL_THRESHOLDS.map((_, index) => sum((r) => r.stats.pairsAt[index])),
    repeatedAt: CELL_THRESHOLDS.map((_, index) => sum((r) => r.stats.repeatedAt[index])),
    controlRepeatedAt: CELL_THRESHOLDS.map((_, index) => sum((r) => r.stats.control?.repeatedAt[index])),
    recordingsWithRepeat: CELL_THRESHOLDS.map((_, index) => (
      list.filter((row) => (row.stats.repeatedAt[index] || 0) > 0).length
    )),
  };
}

export function revisitTotalsOf(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const sum = (pick) => list.reduce((acc, row) => acc + (Number(pick(row)) || 0), 0);
  // Şans tabanı metal SAYISINA göre ağırlıklı (koruma kaydı başına tek oran).
  const weighted = (pick) => {
    const metals = sum((r) => r.stats.forward.metalTotal || 0);
    if (metals <= 0) return null;
    return sum((r) => (Number(pick(r)) || 0) * (Number(r.stats.forward.metalTotal) || 0)) / metals;
  };
  const visitOne = sum((r) => r.stats.visits.visitOne);
  const visitTwo = sum((r) => r.stats.visits.visitTwo);
  const visitThree = sum((r) => r.stats.visits.visitThree);
  const visitedMetals = visitOne + visitTwo + visitThree;
  const visitTotal = list.reduce((acc, r) => acc + ((r.stats.visits.visitMean || 0) * (
    r.stats.visits.visitOne + r.stats.visits.visitTwo + r.stats.visits.visitThree)), 0);
  return {
    recordings: list.length,
    passes: sum((r) => r.stats.passes),
    revisits: sum((r) => r.stats.forward.revisits),
    metalTotal: sum((r) => r.stats.forward.metalTotal),
    repeatAt: CELL_THRESHOLDS.map((_, index) => sum((r) => r.stats.forward.repeatAt[index])),
    controlRepeatAt: CELL_THRESHOLDS.map((_, index) => sum((r) => r.stats.forward.controlRepeatAt?.[index])),
    recordingsWithRepeat: CELL_THRESHOLDS.map((_, index) => (
      list.filter((row) => (row.stats.forward.repeatAt[index] || 0) > 0).length
    )),
    visitedCells: sum((r) => r.stats.visits.visitedCells),
    visitOne,
    visitTwo,
    visitThree,
    unvisited: sum((r) => r.stats.visits.unvisited),
    visitMean: visitedMetals > 0 ? visitTotal / visitedMetals : null,
    baselineTwo: weighted((r) => r.stats.visits.baselineTwo),
    baselineMean: weighted((r) => r.stats.visits.baselineMean),
  };
}

/* ─────────────────────────── Raporlar ─────────────────────────── */

const table = (headers, rows) => [
  `| ${headers.join(" | ")} |`,
  `| ${headers.map(() => "---").join(" | ")} |`,
  ...rows.map((row) => `| ${row.join(" | ")} |`),
];

export function metalRepeatMarkdown(rows = [], totals = null, { windows = DEFAULT_WINDOWS, overlap = DEFAULT_OVERLAP } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const total = totals || totalsOf(list);
  return [
    "# Metal tespitleri — farklı tarama geçişlerinde yeniden ölçüm (eşit satır pencereleri)",
    "",
    `Ölçüm: ${new Date().toISOString().slice(0, 10)} · ${total.recordings} kayıt`,
    "",
    `Kayıt eşit satır sayılı **${windows}** pencereye bölündü (örtüşme ${overlap}); her pencere`,
    "AYNI çerçeve/ızgara ile ayrı analiz edildi; yalnız metal tespitleri pencereler",
    "ARASINDA merkez uzaklığına göre eşleştirildi. Ölçü bandı şartı yok.",
    "",
    ...table(
      ["kesit", "pencere arası çift", "yeniden ölçülen tespit", "şans tabanı", "tekrar çıkan kayıt"],
      CELL_THRESHOLDS.map((k, index) => [
        `≤ ${k} hücre`,
        `${fmtInt(total.pairsAt[index])} / ${fmtInt(total.pairs)}`,
        `${fmtInt(total.repeatedAt[index])} / ${fmtInt(total.metalTotal)}`,
        fmtInt(total.controlRepeatedAt[index]),
        `${total.recordingsWithRepeat[index]} / ${total.recordings}`,
      ]),
    ),
    "",
    `- Pencere: **${total.windows}** · metal: **${total.metalTotal}** · metal görülen pencere: **${total.windowsWithMetal}**`,
    "",
    "## Kayıt bazında",
    "",
    ...table(
      ["kayıt", "pencere", "metal", "çift", "≤1", "≤2", "≤3", "≤5", "şans ≤2"],
      list.map((row) => {
        const s = row.stats;
        return [row.name, s.windows, s.metalTotal, s.pairs,
          ...s.pairsAt.map(fmtInt), fmtInt(s.control?.repeatedAt?.[1])];
      }),
    ),
    "",
    "SINIR: pencere sınırı sayı iledir, gerçek zaman damgası yok; hücre = tarama sırası.",
    "ÜRETİM KURALI DEĞİŞMEDİ.",
    "",
  ].join("\n");
}

export function revisitMarkdown(rows = [], totals = null, { minSteps = PASS_MIN_STEPS } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const total = totals || revisitTotalsOf(list);
  const visited = total.visitOne + total.visitTwo + total.visitThree;
  return [
    "# Metal tekrarı — göreli izin yeniden ziyaretleri (iki yön)",
    "",
    `Ölçüm: ${new Date().toISOString().slice(0, 10)} · ${total.recordings} kayıt`,
    "",
    "Pencere EŞİT SATIR SAYISINA BÖLÜNMEDİ. Geçiş, göreli yürüyüş izinin",
    "(`magneticTrack.localization.framePoints`) kendi içinde tekrar etmeyen segmentidir;",
    `iz daha önce geçtiği bir noktaya **1 hücre yarıçapında** dönerse geçiş kapanır,`,
    `yenisi orada açılır (en kısa geçiş ${minSteps} adım). İz, üretimin KENDİ dönüşümüyle`,
    "(`recordingTrackOf`) ızgara uzayına taşınır.",
    "",
    "## 1) İleri yön — dönüş noktalarında metal var mı?",
    "",
    "Her dönüş noktası için ÜRETİM metal tespitlerine en yakın mesafe ölçülür.",
    "Geçiş başına ayrı analiz YAPILMAZ: üretim ızgarası (`trackGridPoints`) hücreleri",
    "birleştirir (hücre başına tek medyan + `samples`); birleşik değeri iki geçişe yazmak",
    "tekrarı ÜRETİRDİ.",
    "",
    ...table(
      ["kesit", "dönüş", "dönüşte metal", "şans tabanı", "tekrar çıkan kayıt"],
      CELL_THRESHOLDS.map((k, index) => [
        `≤ ${k} hücre`,
        fmtInt(total.revisits),
        fmtInt(total.repeatAt[index]),
        fmtInt(total.controlRepeatAt[index]),
        `${total.recordingsWithRepeat[index]} / ${total.recordings}`,
      ]),
    ),
    "",
    `- Geçiş: **${total.passes}** · dönüş: **${total.revisits}** · kayıtlardaki metal: **${total.metalTotal}**`,
    "",
    "## 2) Ters yön — metal tespitlerinin hücreleri kaç kez ziyaret edilmiş?",
    "",
    "İz hücre dizisinde her hücrenin kaç AYRI ziyareti olduğu sayılır (ardışık aynı hücre",
    "tek ziyaret); metal tespitlerinin düştüğü hücrelerin ziyaret sayısı bu dağılımdan okunur.",
    "Şans tabanı: izin gördüğü hücrelerden AYNI SAYIDA deterministik çekiliş",
    `(\`${BASELINE_DRAWS}\` çekiliş); oran/ortalama bu çekilişlerin ortalamasıdır.`,
    "",
    ...table(
      ["metal (ziyaretli hücrede)", "1 ziyaret", "≥2 ziyaret", "≥3 ziyaret", "ortalama ziyaret", "şans ≥2", "şans ortalama"],
      [[fmtInt(visited), fmtInt(total.visitOne), fmtInt(total.visitTwo), fmtInt(total.visitThree),
        fmt(total.visitMean), fmt(total.baselineTwo), fmt(total.baselineMean)]],
    ),
    "",
    `- Metal tespiti: **${total.metalTotal}** · izin HİÇ uğramadığı hücrede: **${total.unvisited}**`,
    `- Ziyaret edilen hücre: **${total.visitedCells}** · metal düşen hücre: **${visited}**`,
    "- \"1 ziyaret\" = metal hücresi izde yalnız bir kez geçilmiş; \"≥2\" = iz oraya geri dönmüş.",
    "- Metal hücresi azsa (burada 2) oran kırılgan: sayı \"tekrar yok\" değil \"ölçülecek kadar örnek yok\" demektir.",
    "",
    "## Kayıt bazında",
    "",
    ...table(
      ["kayıt", "geçiş", "dönüş", "metal", "dönüşte metal ≤1", "≤2", "≤5", "1 ziyaret", "≥2", "≥3", "şans ≥2"],
      list.map((row) => {
        const s = row.stats;
        const f = s.forward;
        const v = s.visits;
        return [row.name, s.passes, f.revisits, f.metalTotal,
          f.repeatAt[0], f.repeatAt[1], f.repeatAt[3],
          v.visitOne, v.visitTwo, v.visitThree, fmtInt(v.baselineTwo)];
      }),
    ),
    "",
    "SINIR: iz göreli (adım × varsayım), hücre = tarama sırası/ızgara hücresi (metre iddiası",
    "yok); yakınlık ve ziyaret sayısı \"aynı hedef\" kanıtı değildir. ÜRETİM KURALI DEĞİŞMEDİ.",
    "",
  ].join("\n");
}

/* ─────────────────────────── Koşum ─────────────────────────── */

function sidecarMeta(path) {
  const metaPath = path.replace(/\.bin$/i, ".meta.json");
  if (!existsSync(metaPath)) return {};
  try {
    const raw = JSON.parse(readFileSync(metaPath, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function readFileAsSupplied(file) {
  const bytes = readFileSync(file.path);
  return {
    fileName: file.name,
    base64: bytes.toString("base64"),
    bytes: bytes.length,
    totalBytes: bytes.length,
    truncated: false,
    ...sidecarMeta(file.path),
  };
}

/** Arşivi koş, raporu yaz. `mode: "revisits"` (varsayılan) | `"windows"` (eski). */
export async function runMetalRepeatProbe({
  dir = join(process.env.APPDATA || "", "Votex", "recordings"),
  limit = 40,
  windows = DEFAULT_WINDOWS,
  overlap = DEFAULT_OVERLAP,
  mode = "revisits",
  reportPath = null,
} = {}) {
  if (!existsSync(dir)) return { ok: false, reason: `kayıt klasörü yok: ${dir}`, rows: [], totals: null };
  const files = readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => {
      const path = join(dir, name);
      return { name, path, mtimeMs: statSync(path).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, Math.max(1, Number(limit) || 40));

  const revisits = mode === "revisits";
  const rows = [];
  let skipped = 0;
  let skippedTrack = 0;
  for (const file of files) {
    const result = await analyzeRecording({ path: file.path, file: readFileAsSupplied(file) });
    if (!result?.ok) { skipped += 1; continue; }
    const frame = result.built?.frame || null;
    const gridRes = result.built?.gridRes || 0;
    const metals = metalOnly(result.analysis?.detections || []);

    if (!revisits) {
      const rec = result.recording;
      const geometry = rec?.points?.length ? rec.points : (rec?.radarPoints || []);
      const chunks = sliceIntoWindows(geometry, windows, { overlap });
      const perWindow = chunks.map((chunk) => (
        radarDepthFromPoints({ points: chunk, frame, gridRes }).analysis?.detections || []
      ));
      rows.push({ name: file.name, stats: windowMetalStats(perWindow, { cellStepM: cellStepOf(frame, gridRes) }) });
      continue;
    }

    const track = result.recording?.magneticTrack || null;
    const framePoints = Array.isArray(track?.localization?.framePoints) ? track.localization.framePoints : [];
    if (track?.ok !== true || framePoints.length < PASS_MIN_STEPS * 2) { skippedTrack += 1; continue; }
    // İz → IZGARA UZAYI: üretimin kendi dönüşümü (ikinci bir formül yok).
    const placed = recordingTrackOf(
      { points: framePoints.map((p) => ({ x: p.x, y: p.y ?? p.z })) },
      result.built,
    );
    const cellStepM = cellStepOf(frame, gridRes);
    const cells = trackCellsOf(placed, { frame, gridRes });
    const { passes, revisits: events } = revisitPasses(cells, { radiusM: cellStepM });
    rows.push({
      name: file.name,
      steps: framePoints.length,
      stats: {
        passes: passes.length,
        forward: revisitMetalStats(metals, events, { cellStepM, frame }),
        visits: metalVisitStats(metals, cells, { frame, gridRes }),
      },
    });
  }

  const totals = revisits ? revisitTotalsOf(rows) : totalsOf(rows);
  const target = reportPath || join(
    process.cwd(), "reports", "kayit-analizi",
    revisits ? "metal-tekrar-ziyaret.md" : "metal-tekrar.md",
  );
  mkdirSync(join(process.cwd(), "reports", "kayit-analizi"), { recursive: true });
  const markdown = revisits
    ? revisitMarkdown(rows, totals)
    : metalRepeatMarkdown(rows, totals, { windows, overlap });
  writeSectionsReport({ reportPath: target, jsonPath: String(target).replace(/\.md$/, ".json"), lines: String(markdown).split("\n") });;
  return { ok: true, mode, rows, totals, skipped, skippedTrack, reportPath: target };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/kayit-analizi/metal-tekrar.md",
  "reports/kayit-analizi/metal-tekrar-ziyaret.md",
];
