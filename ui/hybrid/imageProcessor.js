/**
 * imageProcessor.js — Proton ELIC Ekran Görüntüsü İşleyici
 *
 * PNG/JPG ekran görüntüsünü alır, sol renk şeridinden LUT oluşturur,
 * harita alanını manyetik nT değerlerine çevirir ve grid olarak döndürür.
 *
 * Proton ELIC renk paleti:
 *   Üst (sıcak) → +500 nT (beyaz/kırmızı)
 *   Orta         → 0 nT   (yeşil/sarı)
 *   Alt (soğuk)  → -500 nT (lacivert/mavi)
 */

import { DEFAULT_STRIP_WIDTH, detectImageFrame } from "./imageFrame.js";
import {
  MASK_MATCHED,
  MASK_REJECTED,
  MASK_STRIP,
  addRejectedPixel,
  createRejectedProfile,
  maskClassCounts,
} from "./sourceMask.js";

// ── Yardımcı fonksiyonlar ──

/** RGB → HSV (0-360, 0-1, 0-1) */
export function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const v = max;
  const s = max < 1e-6 ? 0 : d / max;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * (((bn - rn) / d) + 2);
    else h = 60 * (((rn - gn) / d) + 4);
  }
  if (h < 0) h += 360;
  return { h, s, v };
}

/**
 * Kabul metriğinin ağırlıkları — TEK KAYNAK: hem kabul metriği (`hsvDist`) hem
 * "neden takıldı" gerekçesi (`hsvDistParts`) bunu okur. İkisi arasındaki eşitlik
 * testle kilitlidir (`imageProcessor.test.js`), böylece formül sapamaz.
 */
export const HSV_DIST_WEIGHTS = Object.freeze({ hueSpan: 180, sat: 0.5, val: 0.35 });

/**
 * HSV mesafesinin BİLEŞENLERİ — "neden takıldı" gerekçesinin girdisi.
 *
 * `hue`/`sat`/`val` katkılardır (toplamları `hsvDist`, bkz. eşitlik testi);
 * `dh` derece, `ds`/`dv` işaretli HSV sapmalarıdır (gerekçe metni bunları sayı
 * olarak yazar). Yalnız EŞİK DIŞI pikseller için çağrılır — sıcak yol değil,
 * nesne tahsisi bu yüzden sorun değildir.
 * @returns {{dh:number,ds:number,dv:number,hue:number,sat:number,val:number}}
 */
export function hsvDistParts(a, b) {
  let dh = Math.abs((Number(a?.h) || 0) - (Number(b?.h) || 0));
  if (dh > HSV_DIST_WEIGHTS.hueSpan) dh = 360 - dh;
  const ds = (Number(a?.s) || 0) - (Number(b?.s) || 0);
  const dv = (Number(a?.v) || 0) - (Number(b?.v) || 0);
  const hueNorm = dh / HSV_DIST_WEIGHTS.hueSpan;
  return {
    dh,
    ds,
    dv,
    hue: hueNorm * hueNorm,
    sat: ds * ds * HSV_DIST_WEIGHTS.sat,
    val: dv * dv * HSV_DIST_WEIGHTS.val,
  };
}

/**
 * HSV mesafesi (ELIC paleti için optimize).
 *
 * SICAK YOL: piksel başına her LUT girdisi için çağrılır. ÖLÇÜLDÜ: gövdeye
 * nesne döndüren bir sarmalayıcı ya da `Number` coercion eklemek 3M çağrıyı
 * ~19 ms'den ~58 ms'ye çıkarıyor (3×) — bu yüzden biçim GÖMÜLÜDÜR; yalnız
 * AĞIRLIKLAR tek kaynaktan (`HSV_DIST_WEIGHTS`) okunur ve `hsvDistParts` ile
 * eşitliği testle kilitlidir.
 */
export function hsvDist(a, b) {
  let dh = a.h - b.h;
  if (dh < 0) dh = -dh;
  if (dh > HSV_DIST_WEIGHTS.hueSpan) dh = 360 - dh;
  const ds = a.s - b.s;
  const dv = a.v - b.v;
  const hueNorm = dh / HSV_DIST_WEIGHTS.hueSpan;
  return hueNorm * hueNorm + ds * ds * HSV_DIST_WEIGHTS.sat + dv * dv * HSV_DIST_WEIGHTS.val;
}

/** Yeşil zemin maskesi (ELIC arka plan) */
function isGreenish(h, s, v) {
  return s > 0.15 && v > 0.15 && h >= 70 && h <= 170;
}

/** HSV → +/-1.0 imzalı değer (LUT indeksinden) */
function lutIndexToSigned(idx, len) {
  if (len <= 1) return 0;
  return 1.0 - 2.0 * (idx / (len - 1));
}

/**
 * LUT'u SICAK YOL için düz tipli dizilere açar (hue/sat/val ayrı).
 *
 * Nedeni ölçüldü: piksel başına `lut[i]` nesne erişimi taramayı ~2× yavaşlatıyor
 * (gerçek 3840×1080 ELIC karesinde 4M piksel × 1080 LUT girdisi). Değerler
 * `rgbToHsv` çıktısının AYNISI (Float64) — yuvarlama kaybı yok, sonuç değişmez.
 *
 * @param {Array<{h:number,s:number,v:number}>} lut
 * @returns {{length:number, hue:Float64Array, sat:Float64Array, val:Float64Array}}
 */
export function lutChannels(lut) {
  const n = Array.isArray(lut) ? lut.length : 0;
  const hue = new Float64Array(n);
  const sat = new Float64Array(n);
  const val = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const c = lut[i] || {};
    hue[i] = Number(c.h) || 0;
    sat[i] = Number(c.s) || 0;
    val[i] = Number(c.v) || 0;
  }
  return { length: n, hue, sat, val };
}

/**
 * En yakın LUT eşleşmesi — `hsvDist` ile AYNI mesafe (aynı ağırlık kaynağı)
 * ama düz diziler üzerinde. Eşitlik testle kilitlidir (`imageProcessor.test.js`).
 *
 * @param {{h:number,s:number,v:number}} px
 * @param {{length:number, hue:Float64Array, sat:Float64Array, val:Float64Array}} channels
 * @returns {{index:number, dist:number}}
 */
export function nearestLutMatch(px, channels) {
  const n = Number(channels?.length) || 0;
  const ph = Number(px?.h) || 0;
  const ps = Number(px?.s) || 0;
  const pv = Number(px?.v) || 0;
  const hue = channels?.hue;
  const sat = channels?.sat;
  const val = channels?.val;
  let bestI = 0, bestD = Infinity;
  for (let i = 0; i < n; i++) {
    let dh = ph - hue[i];
    if (dh < 0) dh = -dh;
    if (dh > HSV_DIST_WEIGHTS.hueSpan) dh = 360 - dh;
    const ds = ps - sat[i];
    const dv = pv - val[i];
    const hueNorm = dh / HSV_DIST_WEIGHTS.hueSpan;
    const d = hueNorm * hueNorm + ds * ds * HSV_DIST_WEIGHTS.sat + dv * dv * HSV_DIST_WEIGHTS.val;
    if (d < bestD) { bestD = d; bestI = i; }
  }
  return { index: bestI, dist: bestD };
}

// ── LUT Oluşturma ──

/**
 * Sol dikey renk şeridinden LUT oluştur.
 * Üst = +pozitif, alt = -negatif.
 *
 * @param {ImageData} imageData - Canvas image data
 * @param {number} stripWidth - Şerit genişliği (piksel, varsayılan 20)
 * @returns {Array<{h,s,v}>} LUT dizisi
 */
export function buildLut(imageData, stripWidth = 20) {
  const { data, width, height } = imageData;
  const strip = Math.max(1, Math.min(stripWidth, 40));
  const lut = [];

  for (let y = 0; y < height; y++) {
    let rSum = 0, gSum = 0, bSum = 0;
    for (let x = 0; x < strip; x++) {
      const i = (y * width + x) * 4;
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
    }
    const n = strip;
    lut.push(rgbToHsv(Math.round(rSum / n), Math.round(gSum / n), Math.round(bSum / n)));
  }

  return lut;
}

// ── Manyetik Grid Çıkarma ──

/**
 * Proton ELIC ekran görüntüsünden manyetik grid çıkar.
 *
 * @param {HTMLImageElement|HTMLCanvasElement} source - Görüntü kaynağı
 * @param {Object} options
 * @param {Object} [options.frame] - Önceden ölçülmüş şerit/harita çerçevesi
 *   (`imageFrame.detectImageFrame`); verilmezse görüntüden ÖLÇÜLÜR
 * @param {number} [options.stripWidth=20] - Yalnız ölçüm başarısızsa kullanılan
 *   yedek şerit genişliği (piksel); sabit varsayım DEĞİL
 * @param {number} [options.gridRes=64] - Çıktı grid çözünürlüğü
 * @param {number} [options.ntRange=500] - nT aralığı (+/-500 varsayılan)
 * @param {number} [options.matchThreshold=0.35] - LUT eşik mesafesi
 * @param {number} [options.minArea=20] - Minimum anomali alanı (piksel)
 * @param {{data:Uint8ClampedArray,width:number,height:number}} [options.imageData]
 *   Hazır piksel verisi. VERİLİRSE tuval/DOM KULLANILMAZ — worker yolu bunu
 *   geçer (aynı fonksiyon, aynı sonuç; ikinci bir çıkarım yolu yok).
 * @param {(fraction:number, note:string) => void} [options.onProgress]
 *   Aşama içi ilerleme (0..1). Worker bunu ana iş parçacığına iletir; analiz
 *   sonucunu ETKİLEMEZ (yalnız rapor).
 * @returns {Object} { grid, lut, stats, canvas, frame, sourceMask, gradient }
 */
export function extractMagneticGrid(source, options = {}) {
  const {
    frame = null,
    stripWidth = DEFAULT_STRIP_WIDTH,
    gridRes = 64,
    ntRange = 500,
    matchThreshold = 0.35,
    minArea = 20,
    imageData: providedPixels = null,
    onProgress = null,
  } = options;

  /** İlerleme raporu — dinleyici hatası analizi DÜŞÜRMEZ. */
  const report = (fraction, note = '') => {
    if (typeof onProgress !== 'function') return;
    const value = Math.max(0, Math.min(1, Number(fraction) || 0));
    try { onProgress(value, note); } catch { /* yalnız rapor */ }
  };

  // 1) Pikseller: hazır veri verildiyse (worker) tuval gerekmez; yoksa çiz/oku.
  let canvas = null;
  let imageData = providedPixels;
  if (!imageData || !(Number(imageData.width) > 0) || !(Number(imageData.height) > 0)) {
    canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    canvas.width = source.naturalWidth || source.width;
    canvas.height = source.naturalHeight || source.height;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  }
  report(0.03, 'pikseller hazır');

  // 2) Şerit/harita çerçevesi — TEK kaynak `imageFrame` (sabit 20 px varsayımı
  // yok): şerit genişliği ve haritanın ilk sütunu ölçülür. Tıklama hizalaması
  // da aynı çerçeveyi okur, böylece ızgara ile tıklama aynı x uzayındadır.
  const imageFrame = frame && Number(frame.mapWidth) > 0
    ? frame
    : detectImageFrame(imageData, { fallbackStripWidth: stripWidth });

  // 3) LUT oluştur (ölçülen şeritten)
  const lut = buildLut(imageData, imageFrame.stripWidth);
  console.log(`[ImageProc] LUT oluşturuldu: ${lut.length} renk, ${imageFrame.note}`);
  report(0.06, 'renk şeridi okundu');

  // 4) Harita alanını imzalı değere çevir (ölçülen harita başlangıcı)
  const { data, width, height } = imageData;
  const mapX0 = imageFrame.mapX0;
  const signedMap = new Float32Array(width * height);
  // KAYNAK MASKESİ: her piksel TEK kez sınıflanır (`sourceMask.js` sabitleri).
  // Baştan 0 = zemin (yeşil arka plan). Taranan harita sütunları eşleşen/eşik
  // dışı olarak yazılır; haritanın SOLUNDAKİ şerit/harita dışı sütunlar `şerit`
  // olarak işaretlenir — onları "zemin" saymak yanlış bilgi olurdu (görüntüde
  // yeşil değiller). Panel sayıları ve önizleme bu diziden okur; ikinci bir
  // sınıflama yapılmaz.
  const classMask = new Uint8Array(width * height);
  // Eşik dışı piksellerin KÜME profili: hangi ton, kaç piksel ve neden takıldı.
  // Gerekçe en yakın LUT rengine göre ölçülür (kabul metriğinin bileşenleri).
  const rejectedProfile = createRejectedProfile();
  const stripX = Math.max(0, Math.min(width, Math.floor(mapX0)));
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < stripX; x++) classMask[row + x] = MASK_STRIP;
  }

  // RENK ÖNBELLEĞİ — sınıflama yalnız (r,g,b) ve LUT'a bağlıdır: aynı renk
  // ikinci kez dönüştürülmez/aranmaz. ÖLÇÜLDÜ (gerçek ELIC kareleri): 0.7M–4M
  // harita pikseli aslında 26k–55k ayrık renkten oluşuyor; LUT taraması
  // piksel başına değil RENK başına koşunca çıkarım 2.7 s → 0.15 s
  // (3840×1080 karede 16 s → 0.25 s). Sonuç bit-bit aynıdır: aynı giriş için
  // aynı `rgbToHsv` + `nearestLutMatch` + eşik kararı.
  const lutCh = lutChannels(lut);
  const colorCache = new Map();
  let lastKey = -1;
  let lastEntry = null;

  /** Bir rengin sınıfı (yeşil zemin / eşleşen / eşik dışı) — renk başına BİR kez. */
  const classifyColor = (r, g, b) => {
    const hsv = rgbToHsv(r, g, b);
    // Yeşil zemin → atla
    if (isGreenish(hsv.h, hsv.s, hsv.v)) {
      return { green: true, signed: 0, dist: Infinity, h: hsv.h, s: hsv.s, v: hsv.v, parts: null };
    }
    const { index, dist } = nearestLutMatch(hsv, lutCh);
    const signed = lutIndexToSigned(index, lut.length);
    if (dist < matchThreshold) {
      return { green: false, signed, dist, h: hsv.h, s: hsv.s, v: hsv.v, parts: null };
    }
    // Eşik dışı: değer üretmez ama GÖRÜNÜR — "neden bu piksel sayılmadı"
    // sorusunun yanıtı maskedir; GEREKÇESİ de aynı renk için bir kez kümelenir.
    const nearest = lut[index] || null;
    const parts = nearest ? hsvDistParts(hsv, nearest) : null;
    return { green: false, signed, dist, h: hsv.h, s: hsv.s, v: hsv.v, parts };
  };

  let matchCount = 0, skipCount = 0;
  // İlerleme: satır taraması bu aşamanın ~%80'i. ~50 satırda bir rapor — piksel
  // döngüsüne ek maliyet yok, kare boyunca gerçek bir yüzde üretir.
  const progressEvery = Math.max(1, Math.ceil(height / 50));

  for (let y = 0; y < height; y++) {
    const row = y * width;
    if (y % progressEvery === 0) report(0.06 + 0.79 * (y / height), 'renkler sınıflanıyor');
    for (let x = mapX0; x < width; x++) {
      const idx = row + x;
      const i = idx * 4;
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];

      let entry;
      if (key === lastKey) {
        entry = lastEntry;   // yatay/koyu düz alanlarda tek kare önbellek
      } else {
        entry = colorCache.get(key);
        if (entry === undefined) {
          entry = classifyColor(data[i], data[i + 1], data[i + 2]);
          colorCache.set(key, entry);
        }
        lastKey = key;
        lastEntry = entry;
      }

      if (entry.green) continue;

      if (entry.dist < matchThreshold) {
        signedMap[idx] = entry.signed;
        classMask[idx] = MASK_MATCHED;
        matchCount++;
      } else {
        classMask[idx] = MASK_REJECTED;
        // Gerekçe: en yakın şerit rengine göre metrik bileşenleri (renk başına
        // bir kez hesaplandı — sıcak döngüde allocation yok).
        addRejectedPixel(rejectedProfile, entry);
        skipCount++;
      }
    }
  }

  console.log(`[ImageProc] Piksel eşleşme: ${matchCount} eşleşti, ${skipCount} atlandı`);

  // 5) Grid'e indirge (ortalama)
  const cellW = (width - mapX0) / gridRes;
  const cellH = height / gridRes;
  const grid = [];
  let nTMin = Infinity, nTMax = -Infinity;
  let posCount = 0, negCount = 0;

  for (let gy = 0; gy < gridRes; gy++) {
    if (gy % 8 === 0) report(0.85 + 0.13 * (gy / gridRes), 'grid indirgeniyor');
    for (let gx = 0; gx < gridRes; gx++) {
      const x0 = Math.floor(mapX0 + gx * cellW);
      const y0 = Math.floor(gy * cellH);
      const x1 = Math.floor(mapX0 + (gx + 1) * cellW);
      const y1 = Math.floor((gy + 1) * cellH);

      let sum = 0, count = 0;
      for (let y = y0; y < y1 && y < height; y++) {
        for (let x = x0; x < x1 && x < width; x++) {
          const v = signedMap[y * width + x];
          if (v !== 0) {
            sum += v;
            count++;
          }
        }
      }

      if (count > 0) {
        const avgSigned = sum / count;
        const nT = avgSigned * ntRange; // -1..+1 → -ntRange..+ntRange
        grid.push({
          gx, gy,
          x: (gx + 0.5) / gridRes, // Normalize 0-1
          y: (gy + 0.5) / gridRes,
          signed: avgSigned,
          nT,
          source: 'image',
          pixelCount: count,
        });

        if (nT < nTMin) nTMin = nT;
        if (nT > nTMax) nTMax = nT;
        if (nT > 0) posCount++;
        else if (nT < 0) negCount++;
      }
    }
  }

  // 6) İstatistikler — şerit/harita çerçevesi de rapor edilir (panel ve obje
  // kartı "hangi şeritten okundu" sorusunu uydurmadan yanıtlar).
  const stats = {
    gridRes,
    stripWidth: imageFrame.stripWidth,
    mapX0,
    frame: { ...imageFrame },
    totalCells: gridRes * gridRes,
    filledCells: grid.length,
    nTMin: nTMin === Infinity ? 0 : nTMin,
    nTMax: nTMax === -Infinity ? 0 : nTMax,
    posCount,
    negCount,
    matchRate: matchCount / (matchCount + skipCount + 1),
    lutColors: lut.length,
    // Eşleşen / eşik dışı / zemin sayıları — tek kaynak `sourceMask`
    // (`maskClassCounts`). Panel satırı ve sahne ölçümleri buradan okur.
    maskCounts: maskClassCounts(classMask),
    // Eşik dışı kümeleri (ton bandı + palet dışı eksen): kartın ikinci satırı
    // (`sourceMask.rejectedReasonText`) bu nesneden yazılır.
    rejectedProfile,
  };

  console.log(`[ImageProc] Grid: ${gridRes}×${gridRes}, ${grid.length} hücre, nT: ${stats.nTMin.toFixed(0)}..${stats.nTMax.toFixed(0)}`);
  report(1, 'grid hazır');

  return {
    grid,
    lut,
    stats,
    canvas,
    frame: imageFrame,
    // Piksel sınıfları (görüntü kartı önizlemesi): `sourceMask.maskPreviewBuffer`
    // bu diziyi kart boyutuna indirir. Görüntüyle AYNI boyutta tutulur ki
    // önizleme ızgarayla hizalansın.
    sourceMask: { data: classMask, width, height },
    gradient: computeImageGradientField(grid, gridRes),
  };
}

/**
 * Görsel manyetik gridinden fiziksel olmayan ama yönü korunmuş sonlu fark
 * gradyanı çıkarır. Boş hücreler çizgi üretmez; sınırlar tek taraflı farktır.
 * @returns {{gradientX: Float32Array, gradientY: Float32Array, magnitude: Float32Array, maxMagnitude:number, meanMagnitude:number}}
 */
export function computeImageGradientField(grid, gridRes) {
  const n = Math.max(0, gridRes * gridRes);
  const values = new Float32Array(n);
  values.fill(NaN);
  for (const cell of grid || []) {
    const gx = Number(cell.gx), gy = Number(cell.gy);
    if (gx >= 0 && gy >= 0 && gx < gridRes && gy < gridRes) {
      values[gy * gridRes + gx] = Number(cell.nT);
    }
  }
  const gradientX = new Float32Array(n);
  const gradientY = new Float32Array(n);
  const magnitude = new Float32Array(n);
  gradientX.fill(NaN); gradientY.fill(NaN); magnitude.fill(NaN);
  let maxMagnitude = 0, sum = 0, count = 0;
  const sample = (x, y) => x < 0 || y < 0 || x >= gridRes || y >= gridRes ? NaN : values[y * gridRes + x];
  const derivative = (x, y, axis) => {
    const current = sample(x, y);
    const before = axis === 'x' ? sample(x - 1, y) : sample(x, y - 1);
    const after = axis === 'x' ? sample(x + 1, y) : sample(x, y + 1);
    if (Number.isFinite(before) && Number.isFinite(after)) return (after - before) / 2;
    if (Number.isFinite(after) && Number.isFinite(current)) return after - current;
    if (Number.isFinite(before) && Number.isFinite(current)) return current - before;
    return 0;
  };
  for (let y = 0; y < gridRes; y++) for (let x = 0; x < gridRes; x++) {
    const i = y * gridRes + x;
    if (!Number.isFinite(values[i])) continue;
    const dx = derivative(x, y, 'x');
    const dy = derivative(x, y, 'y');
    const mag = Math.hypot(dx, dy);
    gradientX[i] = dx; gradientY[i] = dy; magnitude[i] = mag;
    maxMagnitude = Math.max(maxMagnitude, mag); sum += mag; count++;
  }
  return { gradientX, gradientY, magnitude, maxMagnitude, meanMagnitude: count ? sum / count : 0 };
}

function contourPoint(edge, values, level, x, y) {
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0]];
  const points = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
  const [a, b] = edges[edge];
  const d = values[b] - values[a];
  const t = Math.abs(d) > Number.EPSILON ? Math.max(0, Math.min(1, (level - values[a]) / d)) : 0.5;
  return [points[a][0] + (points[b][0] - points[a][0]) * t, points[a][1] + (points[b][1] - points[a][1]) * t];
}

const IMAGE_CONTOUR_PAIRS = [
  [], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]],
  [[2, 3]], [[0, 2]], [[0, 1], [2, 3]], [[1, 2]], [[1, 3]], [[0, 1]], [[3, 0]], [],
];

/** Görsel manyetik alan için normalize grid koordinatlarında iso-nT segmentleri. */
export function computeImageContourSegments(grid, gridRes, contourCount = 8) {
  const values = new Float32Array(gridRes * gridRes); values.fill(NaN);
  let min = Infinity, max = -Infinity;
  for (const cell of grid || []) {
    const i = Number(cell.gy) * gridRes + Number(cell.gx);
    if (i < 0 || i >= values.length || !Number.isFinite(cell.nT)) continue;
    values[i] = Number(cell.nT); min = Math.min(min, values[i]); max = Math.max(max, values[i]);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return { levels: [], segments: [] };
  const count = Math.max(1, Math.floor(contourCount));
  const levels = Array.from({ length: count }, (_, i) => min + ((max - min) * (i + 1)) / (count + 1));
  const segments = [];
  for (let y = 0; y < gridRes - 1; y++) for (let x = 0; x < gridRes - 1; x++) {
    const ids = [y * gridRes + x, y * gridRes + x + 1, (y + 1) * gridRes + x + 1, (y + 1) * gridRes + x];
    if (ids.some(i => !Number.isFinite(values[i]))) continue;
    const cell = ids.map(i => values[i]);
    for (const level of levels) {
      let mask = 0; for (let i = 0; i < 4; i++) if (cell[i] >= level) mask |= 1 << i;
      for (const [a, b] of IMAGE_CONTOUR_PAIRS[mask]) segments.push([contourPoint(a, cell, level, x, y), contourPoint(b, cell, level, x, y), level]);
    }
  }
  return { levels, segments };
}

/** Gradient ve kontur bulgularını Türkçe rapor/UI için özetler. */
export function summarizeImageEdges(grid, gridRes, contourCount = 8) {
  const gradient = computeImageGradientField(grid, gridRes);
  const contours = computeImageContourSegments(grid, gridRes, contourCount);
  const edgeThreshold = gradient.maxMagnitude * 0.35;
  let edgeCellCount = 0;
  for (const v of gradient.magnitude) if (Number.isFinite(v) && v >= edgeThreshold && edgeThreshold > 0) edgeCellCount++;
  return { gradient, contours, edgeCellCount, edgeThreshold };
}



// ── Görüntü Yükleme ──

/**
 * Base64 data URL'den görüntü yükle (yerel dosya diyalogu yolu).
 *
 * Tek doğrulama yeri burasıdır: `loadImageFromFile` da aynı yolu kullanır,
 * böylece iki yükleme biçimi ayrışmaz.
 *
 * @param {string} dataUrl - `data:image/png;base64,...`
 * @param {string} [name] - günlük/etiket için dosya adı
 * @returns {Promise<HTMLImageElement>}
 */
export function loadImageFromDataUrl(dataUrl, name = 'image') {
  return new Promise((resolve, reject) => {
    if (!/^data:image\/(png|jpe?g|gif|webp)/i.test(String(dataUrl || ''))) {
      reject(new Error('Desteklenmeyen görüntü verisi. Sadece PNG/JPG.'));
      return;
    }
    const img = new Image();
    img.onload = () => {
      // Dosya adı görüntünün KİMLİĞİDİR: HİBRİT, ölçülü ELIC yapılarının bu
      // kareye ait olup olmadığını bu adla karşılar (`elicScope.js`). Adı
      // yükleme dışında türetmeye çalışma — her yol (dosya/seçici/arşiv) buradan geçer.
      img.votexName = String(name || '').trim();
      console.log(`[ImageProc] Görüntü yüklendi: ${img.width}×${img.height}, ${name}`);
      resolve(img);
    };
    img.onerror = () => reject(new Error('Görüntü yüklenemedi'));
    img.src = dataUrl;
  });
}

/**
 * Dosyadan görüntü yükle.
 *
 * @param {File} file - PNG/JPG dosyası
 * @returns {Promise<HTMLImageElement>}
 */
export function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.match(/^image\/(png|jpe?g|gif|webp)$/)) {
      reject(new Error(`Desteklenmeyen dosya tipi: ${file.type}. Sadece PNG/JPG.`));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      loadImageFromDataUrl(String(reader.result), file.name).then(resolve, reject);
    };
    reader.onerror = () => reject(new Error('Dosya okunamadı'));
    reader.readAsDataURL(file);
  });
}

// ── LUT Önizleme Çizimi ──

/**
 * LUT'u canvas üzerine dikey şerit olarak çiz (kalibrasyon kontrolü için).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array} lut
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 */
export function drawLutPreview(ctx, lut, x, y, w, h) {
  const step = Math.max(1, Math.floor(lut.length / h));
  for (let py = 0; py < h; py++) {
    const idx = Math.min(Math.floor(py * lut.length / h), lut.length - 1);
    const { h: hue, s, v } = lut[idx];
    // HSV → RGB (basit dönüşüm)
    const c = v * s;
    const xc = c * (1 - Math.abs((hue / 60) % 2 - 1));
    const m = v - c;
    let r, g, b;
    if (hue < 60) { r = c; g = xc; b = 0; }
    else if (hue < 120) { r = xc; g = c; b = 0; }
    else if (hue < 180) { r = 0; g = c; b = xc; }
    else if (hue < 240) { r = 0; g = xc; b = c; }
    else if (hue < 300) { r = xc; g = 0; b = c; }
    else { r = c; g = 0; b = xc; }

    ctx.fillStyle = `rgb(${Math.round((r + m) * 255)},${Math.round((g + m) * 255)},${Math.round((b + m) * 255)})`;
    ctx.fillRect(x, y + py, w, 1);
  }

  // Etiketler
  ctx.fillStyle = '#fff';
  ctx.font = '10px monospace';
  ctx.fillText('+nT', x + w + 4, y + 12);
  ctx.fillText('0', x + w + 4, y + h / 2 + 4);
  ctx.fillText('-nT', x + w + 4, y + h - 4);
}

// ── nT Renk Haritası (Grid → Canvas) ──

/**
 * Manyetik grid'i renkli canvas olarak çiz.
 * Kırmızı = pozitif, Mavi = negatif, Yeşil = nötr.
 *
 * @param {Array} grid - extractMagneticGrid çıktısı
 * @param {number} canvasWidth
 * @param {number} canvasHeight
 * @param {number} [ntRange=500]
 * @returns {HTMLCanvasElement}
 */
export function renderGridToCanvas(grid, canvasWidth, canvasHeight, ntRange = 500) {
  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d');

  // Siyah zemin
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const gridRes = Math.max(...grid.map(g => Math.max(g.gx, g.gy))) + 1;
  const cellW = canvasWidth / gridRes;
  const cellH = canvasHeight / gridRes;

  for (const cell of grid) {
    const normalized = cell.nT / ntRange; // -1..+1
    let r, g, b;

    if (normalized > 0) {
      // Pozitif → kırmızı/beyaz
      r = Math.round(128 + 127 * normalized);
      g = Math.round(50 * normalized);
      b = Math.round(50 * normalized);
    } else {
      // Negatif → mavi/lacivert
      const abs = Math.abs(normalized);
      r = Math.round(30 * abs);
      g = Math.round(50 * abs);
      b = Math.round(128 + 127 * abs);
    }

    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(cell.gx * cellW, cell.gy * cellH, cellW + 1, cellH + 1);
  }

  return canvas;
}
