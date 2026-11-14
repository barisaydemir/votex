/**
 * cellPattern.js — TEK KAYNAK: tespitin YEREL hücre deseni (komşuluk imzası).
 *
 * Neden: aynı cisim iki turda aynı yerel deseni verir (çukur/tepe hangi
 * hücrelerde, çevreye göre ne kadar güçlü). Ölçü ve tepe genliği tek sayıdır;
 * desen iki turun ŞEKLİNİ karşılaştırır. Ölçüt burada yaşar: sonda
 * (`scripts/liveLedgerIdentityProbe.mjs`) ve canlı panel göstergesi AYNI
 * modülden okur — ikinci bir desen/korelasyon formülü yazma.
 *
 * SINIR (ölçüldü, `reports/canli-sinyal/kurtarilan-ciftler.md`): desen payı
 * 3 kayıtta GENELLENMEDİ (404 +40 · 037 +5 · 336 −14 puan) — bu yüzden desen
 * üretim defteri eşleştirmesine girmez; yalnız teşhis/ölçüm göstergesidir.
 */

import { computeGridStats, zScoreOf } from "../hybrid/structureTiers.js";
import { detectionBox } from "./structureMerge.js";

const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** Medyan (saf; boş liste `null`). */
const medianOf = (values) => {
  const list = (Array.isArray(values) ? values : []).filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};

/**
 * Desen ölçütü ADAYLARI. Üretimde yalnız `PATTERN_METRIC` kullanılır; liste
 * ölçüm süpürmesi (hangi ölçüt aynı-cismi şanstan ayırıyor?) içindir.
 *
 *  - `mevcut`   : 3×3 kutu ortalamalarının ortalama |Δz|'si (0.4.523 ölçütü),
 *  - `agirlik`  : aynı fark, hücre sayısıyla ağırlıklı (tek hücreli kutu baskın olmaz),
 *  - `duz`      : her profilden KENDİ medyanı çıkarılıp |Δ| (alan seviyesi farkı elenir),
 *  - `sekil`    : medyan çıkarılıp medyan |değer|'e bölünür → ölçek bağımsız ŞEKLİ farkı,
 *  - `korelasyon`: profillerin Pearson r'ı; fark = 1 − r (şekil benzerliği),
 *  - `ince`     : 5×5 çözünürlükte ortalama |Δz|,
 *  - `ince-sekil`: 5×5 + ölçek normalize şekil farkı.
 */
export const PATTERN_METRICS = Object.freeze([
  { id: "mevcut", label: "3×3 ortalama |Δz|", bins: 3, normalise: "none" },
  { id: "agirlik", label: "3×3 hücre sayısı ağırlıklı |Δz|", bins: 3, normalise: "none", weighted: true },
  { id: "duz", label: "3×3 seviye çıkarılmış |Δz|", bins: 3, normalise: "level" },
  { id: "sekil", label: "3×3 ölçek normalize şekil farkı", bins: 3, normalise: "shape" },
  { id: "korelasyon", label: "3×3 profil korelasyonu (1−r)", bins: 3, normalise: "corr" },
  { id: "ince", label: "5×5 ortalama |Δz|", bins: 5, normalise: "none" },
  { id: "ince-sekil", label: "5×5 ölçek normalize şekil farkı", bins: 5, normalise: "shape" },
]);

/**
 * Üretim desen ölçütü — seçim ÖLÇÜMLE yapıldı (`patternMetricSweep`, 404 kaydı):
 * ölçülebilirlik kontrollü ayrım (korunan − şans) korelasyon 40 puan · ince 34 ·
 * mevcut 32 · sekil 32 · duz 31 · ince-sekil 31. Aday listesi ölçüm için kalır.
 */
export const PATTERN_METRIC_ID = "korelasyon";
export const PATTERN_METRIC = PATTERN_METRICS.find((metric) => metric.id === PATTERN_METRIC_ID) ?? PATTERN_METRICS[0];

/**
 * Hücre deseni: tespitin kutusu İÇİNDEKİ hücrelerin z-skor profilini
 * `bins × bins` kutu ortalamasına indirger (kutu boyu ızgaradan bağımsız).
 *
 * @returns {{bins:number, z:Array<number|null>, counts:Array<number>}|null}
 */
export function cellPattern(cells, frame, detection, { bins = 3 } = {}) {
  const list = Array.isArray(cells) ? cells : [];
  const box = detectionBox(detection);
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  const n = Math.max(1, Math.floor(Number(bins) || 3));
  if (!box || !(width > 0) || !(length > 0) || !list.length) return null;
  const stats = computeGridStats(list);
  const sums = new Array(n * n).fill(0);
  const counts = new Array(n * n).fill(0);
  for (const cell of list) {
    const nx = Number(cell?.x);
    const ny = Number(cell?.y);
    const magnetic = Number(cell?.magnetic ?? cell?.nT);
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(magnetic)) continue;
    const cx = (nx - 0.5) * width;
    const cz = (ny - 0.5) * length;
    if (cx < box.x0 || cx > box.x1 || cz < box.z0 || cz > box.z1) continue;
    const bx = Math.min(n - 1, Math.max(0, Math.floor(((cx - box.x0) / Math.max(box.widthM, 1e-9)) * n)));
    const bz = Math.min(n - 1, Math.max(0, Math.floor(((cz - box.z0) / Math.max(box.lengthM, 1e-9)) * n)));
    const idx = bz * n + bx;
    sums[idx] += zScoreOf(magnetic, stats);
    counts[idx] += 1;
  }
  return {
    bins: n,
    z: sums.map((sum, index) => (counts[index] ? round(sum / counts[index], 3) : null)),
    counts,
  };
}

/**
 * İki hücre desenini seçilen ölçütle karşılaştırır: yalnız İKİSİNDE DE dolu
 * kutular kullanılır (ölçülmeyen kutu 0 sayılmaz).
 *
 * @param {object|null} prevPattern — `cellPattern` çıktısı (bins anahtarlı harita)
 * @param {object|null} nextPattern
 * @param {object} [metric] — `PATTERN_METRICS` girdisi
 * @returns {{meanDiff:number, maxDiff:number, bins:number}|null}
 */
export function patternDiffMetric(prevPattern, nextPattern, metric = PATTERN_METRIC) {
  const m = metric || PATTERN_METRIC;
  const a = prevPattern?.[m.bins];
  const b = nextPattern?.[m.bins];
  if (!a || !b || !Array.isArray(a.z) || !Array.isArray(b.z) || a.z.length !== b.z.length) return null;
  const common = [];
  for (let i = 0; i < a.z.length; i += 1) {
    if (!Number.isFinite(a.z[i]) || !Number.isFinite(b.z[i])) continue;
    // Ağırlık: iki turda da ölçülen hücre sayısının küçüğü (tek hücreli kutu zayıf kanıt).
    common.push({ a: a.z[i], b: b.z[i], w: Math.max(1, Math.min(a.counts?.[i] || 0, b.counts?.[i] || 0)) });
  }
  if (!common.length) return null;
  const mode = m.normalise || "none";
  let pairsList = common;
  if (mode === "level" || mode === "shape" || mode === "corr") {
    // ALAN SEVİYESİ elenir: iki turun genel parlaklık farkı şekil değildir.
    const ma = medianOf(common.map((entry) => entry.a));
    const mb = medianOf(common.map((entry) => entry.b));
    pairsList = common.map((entry) => ({ a: entry.a - ma, b: entry.b - mb, w: entry.w }));
  }
  if (mode === "shape") {
    // ÖLÇEK elenir: profilin kendi medyan |değer|'i 1 yapılır → yalnız desen kalır.
    const spreadA = medianOf(pairsList.map((entry) => Math.abs(entry.a))) || 0;
    const spreadB = medianOf(pairsList.map((entry) => Math.abs(entry.b))) || 0;
    const sa = spreadA > 0 ? spreadA : 1;
    const sb = spreadB > 0 ? spreadB : 1;
    pairsList = pairsList.map((entry) => ({ a: entry.a / sa, b: entry.b / sb, w: entry.w }));
  }
  if (mode === "corr") {
    if (pairsList.length < 3) return null;
    const sumA = pairsList.reduce((sum, entry) => sum + entry.a * entry.a, 0);
    const sumB = pairsList.reduce((sum, entry) => sum + entry.b * entry.b, 0);
    if (!(sumA > 0) || !(sumB > 0)) return null;
    const r = pairsList.reduce((sum, entry) => sum + entry.a * entry.b, 0) / Math.sqrt(sumA * sumB);
    return { meanDiff: round(1 - r, 3), maxDiff: round(1 - r, 3), bins: pairsList.length };
  }
  const weightOf = (entry) => (m.weighted ? entry.w : 1);
  const weightSum = pairsList.reduce((sum, entry) => sum + weightOf(entry), 0);
  const meanDiff = pairsList.reduce((sum, entry) => sum + weightOf(entry) * Math.abs(entry.a - entry.b), 0) / weightSum;
  return {
    meanDiff: round(meanDiff, 3),
    maxDiff: round(Math.max(...pairsList.map((entry) => Math.abs(entry.a - entry.b))), 3),
    bins: pairsList.length,
  };
}

/** Üretim desen farkı (seçilen ölçüt). */
export function patternDiff(prevPattern, nextPattern) {
  return patternDiffMetric(prevPattern, nextPattern, PATTERN_METRIC);
}

/** Bir çift için TÜM aday ölçütlerin farkı (ölçüm süpürmesi için). */
export function patternSweepValues(prevPattern, nextPattern) {
  const out = {};
  for (const metric of PATTERN_METRICS) {
    const diff = patternDiffMetric(prevPattern, nextPattern, metric);
    out[metric.id] = diff ? diff.meanDiff : null;
  }
  return out;
}

/** Göstergenin sözcüğü TEK kaynak: panel kendi etiketini yazmaz. */
export const PATTERN_CONSISTENCY_NOTE = "desen tutarlılığı";
/** Uzun açıklama (satır `title`ı): gösterge nesne kanıtı değildir. */
export const PATTERN_CONSISTENCY_TITLE =
  "Aynı satırın iki turdaki yerel hücre deseninin benzerliği (korelasyon) — teşhis göstergesi, nesne kanıtı değil";

/**
 * Desen farkını 0..1 TUTARLILIĞA çevirir (`korelasyon`: fark = 1 − r).
 * Ölçüm yoksa `null` — "%0" yazılmaz.
 */
export function patternConsistency(diff) {
  const value = typeof diff === "number" ? diff : diff?.meanDiff;
  if (!Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, 1 - Number(value) / 2));
}

/** Gösterge metni: "desen tutarlılığı %81" (ölçüm yoksa boş dize). */
export function patternConsistencyText(consistency) {
  if (!Number.isFinite(consistency)) return "";
  return `${PATTERN_CONSISTENCY_NOTE} %${Math.round(consistency * 100)}`;
}

/* ── ROZET KARTI: iki turun 3×3 deseni ────────────────────────────────────────
 * Operatör rozete basınca küçük kart açılır ve İKİ TURUN desenini yan yana
görür. Kart kendi hesabını YAPMAZ: profiller ve tutarlılık `patternFollow`
 * çiftlerinden gelir (`patternCardModel` yalnız biçimlendirir).
 */

/** Kart başlığı — sözcük tek kaynak. */
export const PATTERN_CARD_TITLE = "iki turun yerel deseni";
/** Kart dipnotu: bu bir kanıt değil, teşhis göstergesidir. */
export const PATTERN_CARD_NOTE = "teşhis göstergesi — nesne kanıtı değil";

/**
 * z-skorunu renk tonuna çevirir (kutu arka planı). Pozitif = sıcak (turuncu),
 * negatif = soğuk (mavi), 0 = nötr. Ölçü yoksa `null` (renk uydurulmaz).
 *
 * @param {number|null} z
 * @returns {string|null} CSS rengi
 */
export function patternTone(z) {
  if (!Number.isFinite(z)) return null;
  const strength = Math.min(1, Math.abs(Number(z)) / 2.5);
  const alpha = round(0.12 + 0.68 * strength, 2);
  return Number(z) >= 0
    ? `rgba(224, 138, 60, ${alpha})`
    : `rgba(84, 148, 232, ${alpha})`;
}

/**
 * Kart modeli: iki profili 3×3 ızgaraya açar ve özet satırını yazar.
 *
 * `cells` sırası `cellPattern`in `z` dizisiyle AYNIdır (satır satır, sol üstten).
 * `null` kutu = o kutuda hücre yoktu (0 sayılmaz).
 *
 * @param {{before?:object, after?:object, diff?:object, text?:string}|null} pair
 * @returns {{bins:number, title:string, text:string, summary:string, note:string,
 *   before:Array<{index:number, z:number|null, tone:string|null, label:string}>,
 *   after:Array<{index:number, z:number|null, tone:string|null, label:string}>}|null}
 */
export function patternCardModel(pair) {
  const bins = Number(pair?.after?.[PATTERN_METRIC.bins]?.bins
    ?? pair?.before?.[PATTERN_METRIC.bins]?.bins
    ?? PATTERN_METRIC.bins) || PATTERN_METRIC.bins;
  const beforeZ = pair?.before?.[bins]?.z;
  const afterZ = pair?.after?.[bins]?.z;
  if (!Array.isArray(beforeZ) && !Array.isArray(afterZ)) return null;
  const n = bins * bins;
  const cellOf = (values, index) => {
    const value = Array.isArray(values) ? values[index] : undefined;
    const z = Number.isFinite(value) ? Number(value) : null;
    return {
      index,
      z,
      tone: patternTone(z),
      // Metin ÖLÇÜYÜ söyler; ölçü yoksa "—" (0 yazılmaz).
      label: z === null ? "—" : (z > 0 ? `+${z.toFixed(2)}` : z.toFixed(2)),
    };
  };
  const diff = Number.isFinite(pair?.diff?.meanDiff) ? Number(pair.diff.meanDiff) : null;
  const common = Number(pair?.diff?.bins) || 0;
  return {
    bins,
    title: PATTERN_CARD_TITLE,
    text: String(pair?.text || ""),
    // Fark alt sınırı yoktur (`1 − r` ∈ [0, 2]); "ortak kutu" ölçülebilirliği söyler.
    summary: diff === null
      ? "fark ölçülemedi"
      : `fark ${diff.toFixed(2)} · ortak kutu ${common}/${n}`,
    note: PATTERN_CARD_NOTE,
    before: Array.from({ length: n }, (_, index) => cellOf(beforeZ, index)),
    after: Array.from({ length: n }, (_, index) => cellOf(afterZ, index)),
  };
}
