/**
 * suspectArbitration.js — Çelişen referans noktalarını CSV alanıyla çöz
 *
 * 4 referans noktasında TEK bir yanlış giriş, en küçük kareler dönüşümünü ikiye
 * böler: iki aday EŞİT artık verir ve hangisinin yanlış olduğu yalnız referans
 * noktalarından çıkarılamaz (bkz. `coordinateAlignment.suspectPoints`).
 *
 * Ama elde dışarıdan bir ölçüm var: CSV manyetik alanı. Çözümleme her aday için
 * "bu nokta yanlış" hipotezini kurar:
 *   1. Adayı dışla, dönüşümü kalan noktalarla yeniden kur (`fitTransform`),
 *   2. Image grid'ini o dönüşümle CSV metre çerçevesine taşı,
 *   3. Her CSV ölçümünün çevresindeki image değerlerini topla ve ölçülen alanla
 *      hem KORELASYONUNU hem GENLİK yakınlığını ölç.
 *
 * Uyum puanı = korelasyon / (1 + normalize RMSE). Yalnız korelasyon kullanmak
 * yetmez: korelasyon MONOTON yeniden ölçeklemeye duyarsızdır, yani yumuşak tek
 * modlu bir sahada yanlış dönüşüm de yüksek korelasyon verir (ölçüldü: 0.97) ve
 * kullanıcıya yanlış nokta söylenir. Genlik terimi (nrmse) tam bu kaymayı
 * cezalandırır; ölçülen sahalarda ayrışma korunur (0.98'e karşı 0.64).
 * CSV alanıyla uyuşan hipotezin dışladığı nokta yanlış olandır → kullanıcıya
 * TEK isim söylenir.
 *
 * Uydurma yok: veri yetmezse (CSV yok / image grid yok / örtüşen ölçüm az),
 * alan sabitse (korelasyon tanımsız), iki hipotez ayrışmıyorsa ya da en iyi
 * hipotez bile alanla uyuşmuyorsa `decisive: false` döner ve arayüz "çelişki
 * çözülemedi" der — tek nokta seçilmez.
 *
 * Saf ve DOM'suzdur: kararın matematiği burada, gösterimi panelde.
 */

import { fitTransform } from './coordinateAlignment.js';

// ── Eşikler ──

/** Karşılaştırmanın anlamlı olması için gereken en az örtüşen CSV ölçümü. */
export const ARBITRATION_MIN_MATCHES = 8;

/** Kazanan hipotezin ölçülen alanla en az korelasyonu (0..1). */
export const ARBITRATION_MIN_SCORE = 0.35;

/** İki hipotez arasında gereken en az korelasyon farkı (ayrışma). */
export const ARBITRATION_MARGIN = 0.15;

/** Örnekleme yarıçapı sınırları (metre). */
export const ARBITRATION_RADIUS_MIN_M = 0.5;
export const ARBITRATION_RADIUS_MAX_M = 5;

// ── Yardımcılar ──

function mean(values) {
  if (values.length === 0) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function std(values) {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / values.length);
}

/** Pearson korelasyonu — sabit seride tanımsızdır, null döner. */
function pearson(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 2) return null;
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    const dx = a[i] - ma;
    const dy = b[i] - mb;
    num += dx * dy;
    da += dx * dx;
    db += dy * dy;
  }
  if (da <= 1e-12 || db <= 1e-12) return null;
  return num / Math.sqrt(da * db);
}

/**
 * CSV örnekleme yarıçapı: noktaların en yakın komşu mesafesinin medyanı.
 * Sensör ızgarası sık veya seyrek olsa da ölçek kendiliğinden uyar; böylece iki
 * hipotez AYNI yarıçapla karşılaştırılır.
 *
 * @param {Array<{x:number,y:number}>} csvPoints
 * @returns {number} metre
 */
export function estimateSampleRadius(csvPoints = []) {
  if (csvPoints.length < 2) return ARBITRATION_RADIUS_MAX_M;

  // O(n²) kaçınmak için en çok 200 nokta örnekle
  const step = Math.max(1, Math.ceil(csvPoints.length / 200));
  const sampled = csvPoints.filter((_, i) => i % step === 0);

  const nn = [];
  for (const p of sampled) {
    let best = Infinity;
    for (const q of sampled) {
      if (q === p) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < best) best = d;
    }
    if (Number.isFinite(best) && best > 0) nn.push(best);
  }
  if (nn.length === 0) return ARBITRATION_RADIUS_MAX_M;

  nn.sort((a, b) => a - b);
  const median = nn[Math.floor(nn.length / 2)];
  return Math.min(ARBITRATION_RADIUS_MAX_M, Math.max(ARBITRATION_RADIUS_MIN_M, median));
}

// ── Puanlama ──

/**
 * Bir dönüşümün CSV ölçüm alanıyla uyumunu ölç.
 *
 * @param {Object} options
 * @param {{scaleX,scaleY,offsetX,offsetY}} options.transform - image→CSV metre
 * @param {Array<{x:number,y:number,nT:number}>} options.imagePoints - normalize image grid
 * @param {Array<{x:number,y:number,magnetic:number}>} options.csvPoints - metre ölçümler
 * @param {number} [options.radiusM] - arama yarıçapı (verilmezse örneklemeden)
 * @param {number} [options.maxNeighbors=8]
 * @returns {{matched:number,coverage:number,correlation:number|null,nrmse:number|null,score:number|null,radiusM:number}}
 *   `score` = korelasyon / (1 + nrmse) — tek modlu sahalarda monoton kaymayı da
 *   yakalayabilmek için iki bileşen birlikte kullanılır.
 */
export function scoreTransformAgainstCsv(options) {
  const {
    transform,
    imagePoints = [],
    csvPoints = [],
    radiusM,
    maxNeighbors = 8,
  } = options;

  const radius = Number.isFinite(radiusM) ? radiusM : estimateSampleRadius(csvPoints);
  const empty = { matched: 0, coverage: 0, correlation: null, nrmse: null, score: null, radiusM: radius };

  if (!transform || imagePoints.length === 0 || csvPoints.length === 0) return empty;

  // Image hücrelerini CSV çerçevesine taşı, yarıçap büyüklüğünde kovalara koy
  const buckets = new Map();
  const bucketKey = (bx, by) => `${bx}|${by}`;
  for (const cell of imagePoints) {
    if (!Number.isFinite(cell.nT)) continue;
    const tx = transform.scaleX * cell.x + transform.offsetX;
    const ty = transform.scaleY * cell.y + transform.offsetY;
    const k = bucketKey(Math.floor(tx / radius), Math.floor(ty / radius));
    let arr = buckets.get(k);
    if (!arr) { arr = []; buckets.set(k, arr); }
    arr.push({ x: tx, y: ty, nT: cell.nT });
  }
  if (buckets.size === 0) return empty;

  const predicted = [];
  const measured = [];
  for (const p of csvPoints) {
    const bx = Math.floor(p.x / radius);
    const by = Math.floor(p.y / radius);
    const near = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const arr = buckets.get(bucketKey(bx + dx, by + dy));
        if (!arr) continue;
        for (const c of arr) {
          const d = Math.hypot(c.x - p.x, c.y - p.y);
          if (d <= radius) near.push({ d, nT: c.nT });
        }
      }
    }
    if (near.length === 0) continue;

    near.sort((a, b) => a.d - b.d);
    let wSum = 0, vSum = 0;
    for (const c of near.slice(0, maxNeighbors)) {
      const w = 1 / (c.d + 0.01);
      wSum += w;
      vSum += c.nT * w;
    }
    predicted.push(wSum > 0 ? vSum / wSum : 0);
    measured.push(Number(p.magnetic) || 0);
  }

  const matched = predicted.length;
  const correlation = pearson(predicted, measured);
  const sd = std(measured);

  let nrmse = null;
  if (matched > 0 && sd > 1e-9) {
    let se = 0;
    for (let i = 0; i < matched; i++) se += (predicted[i] - measured[i]) ** 2;
    nrmse = Math.sqrt(se / matched) / sd;
  }

  // Uyum puanı: negatif korelasyon "uyuşmuyor" demektir (0'da kesilir) ve
  // genlik hatası (nrmse) monoton yeniden ölçekleme hilesini cezalandırır.
  const score = correlation === null || nrmse === null
    ? null
    : Math.max(0, correlation) / (1 + nrmse);

  return {
    matched,
    coverage: csvPoints.length > 0 ? matched / csvPoints.length : 0,
    correlation,
    nrmse,
    score,
    radiusM: radius,
  };
}

// ── Öngörü: hatalı tarafın düzeltilmiş hali (iki yön) ──

/**
 * Bir nokta iki şekilde hatalı olabilir ve dönüşüm ikisinin de düzeltmesini
 * söyler:
 *   - DEĞER yanlış (klavye hatası): noktanın pikseli doğru → olması gereken CSV,
 *   - PİKSEL yanlış (yanlış yere tıklama): CSV doğru → olması gereken piksel.
 * İkisi aynı sapmanın iki izdüşümüdür (dönüşümün tersi), yani büyüklükleri
 * eşittir; hangisinin hatalı olduğunu büyüklük ayırt EDEMEZ.
 *
 * Ayrım şurada anlamlıdır: bir tıklama hatası görüntünün küçük bir kısmıdır.
 * Gereken piksel kayması `PIXEL_FIX_MAX_SHIFT`i aşıyorsa "yanlış tıklama"
 * hipotezi makul değildir (o kadar uzağa yanlışlıkla tıklanmaz) ve öneri
 * gösterilmez — değer düzeltmesi tek seçenek olarak kalır.
 */
export const PIXEL_FIX_MAX_SHIFT = 0.12;

/** Noktayı dışlayan dönüşümün o nokta için öngördüğü CSV değeri. */
function csvFixFor(transform, point, index) {
  const csvX = transform.scaleX * point.imageX + transform.offsetX;
  const csvY = transform.scaleY * point.imageY + transform.offsetY;
  return {
    index,
    csvX,
    csvY,
    deltaM: Math.hypot(csvX - point.csvX, csvY - point.csvY),
  };
}

/**
 * Noktayı dışlayan dönüşümün tersi: girilen CSV değeri doğruysa noktanın
 * görüntüde nerede olması gerektiği.
 */
function pixelFixFor(transform, point, index, maxShift = PIXEL_FIX_MAX_SHIFT) {
  const { scaleX, scaleY, offsetX, offsetY } = transform;
  if (Math.abs(scaleX) < 1e-9 || Math.abs(scaleY) < 1e-9) return null;

  const imageX = (point.csvX - offsetX) / scaleX;
  const imageY = (point.csvY - offsetY) / scaleY;
  const shift = Math.hypot(imageX - point.imageX, imageY - point.imageY);

  return {
    index,
    imageX,
    imageY,
    shift,
    // Görüntü dışına taşımak anlamsız olurdu
    inBounds: imageX >= 0 && imageX <= 1 && imageY >= 0 && imageY <= 1,
    plausibleClickError: shift <= maxShift,
  };
}

/**
 * Bir referans noktasını DIŞLAYARAK kurulan dönüşümün o nokta için öngördüğü
 * CSV koordinatı. "Sil" yerine "düzelt" yolu budur: kazanan hipotez zaten
 * noktanın hangi değerde olması gerektiğini söyler.
 *
 * Uydurma yok: kalan nokta sayısı dönüşüm kurmaya yetmiyorsa (2'den az) null
 * döner ve arayüz yalnız silmeyi önerir.
 *
 * @param {Object} options
 * @param {Array<{imageX,imageY,csvX,csvY}>} options.controlPoints
 * @param {number} options.index - Nokta indeksi (0 tabanlı)
 * @returns {{index:number,csvX:number,csvY:number,deltaM:number}|null}
 *   `deltaM` = önerilen değerin kullanıcının girdiğinden kaç metre saptığı
 */
export function predictCsvForPoint(options) {
  const { controlPoints = [], index } = options;
  if (!Number.isInteger(index) || index < 0 || index >= controlPoints.length) return null;

  const kept = controlPoints.filter((_, i) => i !== index);
  if (kept.length < 2) return null;

  return csvFixFor(fitTransform(kept), controlPoints[index], index);
}

/**
 * Değer doğru kabul edilirse noktanın taşınması gereken piksel koordinatı.
 *
 * @param {Object} options
 * @param {Array<{imageX,imageY,csvX,csvY}>} options.controlPoints
 * @param {number} options.index - Nokta indeksi (0 tabanlı)
 * @param {number} [options.maxShift=PIXEL_FIX_MAX_SHIFT] - Makul tıklama hatası sınırı
 * @returns {{index:number,imageX:number,imageY:number,shift:number,
 *   inBounds:boolean,plausibleClickError:boolean}|null}
 *   `shift` = noktanın görüntü biriminde (0..1) taşınması gereken mesafe
 */
export function predictPixelForPoint(options) {
  const { controlPoints = [], index, maxShift } = options;
  if (!Number.isInteger(index) || index < 0 || index >= controlPoints.length) return null;

  const kept = controlPoints.filter((_, i) => i !== index);
  if (kept.length < 2) return null;

  return pixelFixFor(fitTransform(kept), controlPoints[index], index, maxShift);
}

// ── Çözümleme ──

/**
 * Şüpheli adayları CSV ölçüm alanıyla karşılaştırıp tek bir kazanan seç.
 *
 * Kazanan = "bu nokta yanlış" hipotezi, yani SİLİNMESİ önerilen nokta.
 *
 * @param {Object} options
 * @param {Array<{imageX,imageY,csvX,csvY}>} options.controlPoints
 * @param {Array<{index:number,label:string,residual?:number}>} options.suspects
 * @param {Array<{x:number,y:number,nT:number}>} options.imagePoints
 * @param {Array<{x:number,y:number,magnetic:number}>} options.csvPoints
 * @param {number} [options.minMatches]
 * @param {number} [options.minScore]
 * @param {number} [options.margin]
 * @returns {{decisive:boolean, winner:Object|null, scores:Array, margin:number|null,
 *   reason:'csv-dogruladi'|'berabere'|'csv-yetersiz'|'veri-yok'|'tek-aday', radiusM:number|null}}
 *   Her skor `transform`, `suggested` ({csvX,csvY,deltaM}) ve `suggestedPixel`
 *   ({imageX,imageY,shift,inBounds,plausibleClickError}) taşır: kazananın
 *   önerileri "noktayı sil yerine değerini ya da pikselini düzelt" demektir.
 */
export function arbitrateSuspects(options) {
  const {
    controlPoints = [],
    suspects = [],
    imagePoints = [],
    csvPoints = [],
    minMatches = ARBITRATION_MIN_MATCHES,
    minScore = ARBITRATION_MIN_SCORE,
    margin = ARBITRATION_MARGIN,
  } = options;

  if (suspects.length < 2) {
    return { decisive: false, winner: null, scores: [], margin: null, reason: 'tek-aday', radiusM: null };
  }
  if (csvPoints.length === 0 || imagePoints.length === 0) {
    return { decisive: false, winner: null, scores: [], margin: null, reason: 'veri-yok', radiusM: null };
  }

  const radiusM = estimateSampleRadius(csvPoints);
  const scores = suspects
    .map(s => {
      const kept = controlPoints.filter((_, i) => i !== s.index);
      const transform = fitTransform(kept);
      const scored = scoreTransformAgainstCsv({ transform, imagePoints, csvPoints, radiusM });

      // Kazanan hipotezin dönüşümü her iki düzeltmeyi de verir: değer yanlışsa
      // olması gereken CSV (`suggested`), tıklama yanlışsa olması gereken
      // piksel (`suggestedPixel`) — arayüz ikisini de tek tıkla sunar.
      const p = controlPoints[s.index];
      const suggested = p ? csvFixFor(transform, p, s.index) : null;
      const suggestedPixel = p ? pixelFixFor(transform, p, s.index) : null;

      return {
        index: s.index,
        label: s.label,
        residual: s.residual ?? null,
        transform,
        suggested,
        suggestedPixel,
        ...scored,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  const best = scores[0];
  const second = scores[1];
  const usable = scores.length >= 2
    && best.score !== null && second.score !== null
    && best.matched >= minMatches && second.matched >= minMatches;

  if (!usable) {
    return { decisive: false, winner: null, scores, margin: null, reason: 'csv-yetersiz', radiusM };
  }

  const diff = best.score - second.score;
  if (best.score < minScore || diff < margin) {
    return { decisive: false, winner: null, scores, margin: diff, reason: 'berabere', radiusM };
  }

  return { decisive: true, winner: best, scores, margin: diff, reason: 'csv-dogruladi', radiusM };
}
