/**
 * imageFrame.js — ELIC ekran görüntüsünün ŞERİT/HARİTA çerçevesi (saf + testli).
 *
 * Proton ELIC ekran görüntüsünün solunda dikey bir renk şeridi (nT skalası),
 * sağında harita alanı olabilir. Bu modül sınırı ÖLÇER:
 *
 *   `stripWidth` — LUT'un okunduğu referans band (renk şeridi ya da baştaki bant)
 *   `mapX0`      — haritanın ilk piksel sütunu
 *   `mapWidth`   — harita alanının genişliği
 *
 * NEDEN: eskiden şerit genişliği SABİT 20 px varsayılıyor, harita da
 * `stripWidth + 4`ten başlıyordu. Tıklama ile hizalama ise tıklamayı TUVALİN
 * TAMAMINDA (şerit dahil) normalize ediyordu; ızgara yalnız harita alanında.
 * Aradaki fark x ekseninde kayma üretiyordu (AGENTS: ölçüldü ≈4.7 m / 150 px).
 * Artık iki taraf da AYNI çerçeveyi okur: `normaliseImagePoint` /
 * `mapPointFromCanvas` (tıklama) ile `extractMagneticGrid` (tarama). İkinci bir
 * normalizasyon yazma.
 *
 * GERÇEK VERİ (24 ELIC çekimi ölçüldü): karelerin çoğunda sol kenarda RENK
 * ŞERİDİ YOKTUR — görüntünün tamamı haritadır (bazı karelerde yalnız ince bir
 * pencere kenarı çizgisi vardır). Bu yüzden "ölçülemedi" ile "şerit yok"
 * AYRIdır: şerit yoksa çerçeve bunu `source: 'no-strip'` ile söyler ve LUT
 * baştaki referans bandından okunur (eski davranış) — uydurma şerit yok.
 * Tek tonlu (çok renkli olmayan) dikey gradyan bantlar şerit SAYILMAZ:
 * gerçek bir çekimde mavi alanın düzgün dikey gradyanı şerit sanılabiliyordu
 * (ölçüldü: `oda metalli` 56 px "şerit" — yanlış).
 */

/** Şerit ölçülemediğinde kullanılan eski genişlik (Proton ELIC varsayılanı). */
export const DEFAULT_STRIP_WIDTH = 20;

/** Eski davranış: harita şeritten bu kadar piksel sonra başlardı. */
export const DEFAULT_STRIP_MARGIN_PX = 4;

/** Kenar/ayırıcı sayılan sütunlar en fazla bu kadar atlanır. */
const MAX_BORDER_SKIP = 8;

/** Şerit ile harita arasındaki renk sıçraması en az bu kadar olmalı (0..1). */
const SEAM_MIN_DIFF = 0.12;

/** Şerit içindeki komşu sütunlar bu kadar farklıdan fazla olamaz (0..1). */
const STRIP_MAX_UNIFORMITY = 0.035;

/**
 * Şeridin AYNI SATIRINDA renk tek olmalı: örnek sütunlar arasındaki farkın
 * %90 dilimi bu değeri aşarsa bant düz bir çubuk değildir. Gerçek çekimde
 * harita alanındaki yerel anomaliler (yan yana mavi alan + kırmızı anomali)
 * ortalama düzlüğü geçiyordu — kapı dilim (p90) ile ölçülür (ölçüldü).
 */
const STRIP_MAX_ROW_SPREAD = 0.05;

/** Şerit boyunca satırdan satıra renk değişimi en az bu kadar olmalı (skala). */
const STRIP_MIN_RAMP = 0.003;

/** Şeridin üstü ile altı arasındaki renk farkı (skalanın varlığı). */
const STRIP_MIN_SPAN = 0.1;

/**
 * Şeridin renk ÇEŞİTLİLİĞİ (ton aralığı, derece): renk skalası çok tonludur.
 * Tek tonlu dikey gradyan (ör. mavi alan) şerit değildir — gerçek çekimde
 * yanlış pozitif ölçüldü, bu yüzden kapı ŞART.
 */
const STRIP_MIN_HUE_SPAN = 100;

/** Harita alanı görüntünün en az bu oranı olmalı; değilse ölçüm reddedilir. */
const MAP_MIN_WIDTH_RATIO = 0.35;

/** Tespit için örneklenen satır sayısı (tam yükseklik taranmaz). */
const ROW_SAMPLES = 200;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);

/**
 * Renk mesafesi (0..1) — üç kanalda Öklid, 255·√3 ile normalize.
 * Tarama bütçesi için HSV yerine bunu kullanır (saf ve ucuz).
 */
function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db) / (255 * Math.sqrt(3));
}

/** Ton (0..360) veya renksizse null (gri pikseller ton aralığına girmez). */
function hueOf(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d <= 0) return null;
  let h;
  if (max === r) h = 60 * (((g - b) / d) % 6);
  else if (max === g) h = 60 * (((b - r) / d) + 2);
  else h = 60 * (((r - g) / d) + 4);
  if (h < 0) h += 360;
  return h;
}

function validFrame(frame) {
  return !!frame && Number.isFinite(frame.mapWidth) && frame.mapWidth > 0 && Number.isFinite(frame.height) && frame.height > 0;
}

/**
 * Sabit referans bandından çerçeve kur (eski davranış / güvenli düşüş).
 *
 * @param {number} stripWidth — LUT'un okunacağı baştaki band (px)
 * @param {number} width
 * @param {number} height
 * @param {Object} [options]
 * @param {string} [options.source='fallback'] 'detected' | 'no-strip' | 'fallback'
 * @param {number} [options.mapX0] — haritanın ilk sütunu (verilmezse band + 4)
 * @param {number} [options.confidence=0]
 * @returns {Object} çerçeve
 */
export function frameFromStrip(stripWidth, width, height, { source = "fallback", mapX0 = null, confidence = 0 } = {}) {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const strip = clamp(Math.round(Number(stripWidth) || DEFAULT_STRIP_WIDTH), 1, Math.max(1, w - 1));
  const start = Number.isFinite(mapX0) ? Math.round(mapX0) : strip + DEFAULT_STRIP_MARGIN_PX;
  const first = clamp(start, 1, w);
  return {
    width: w,
    height: h,
    stripWidth: strip,
    mapX0: first,
    mapWidth: Math.max(1, w - first),
    mapHeight: h,
    source,
    confidence,
    note: frameNote(source, strip, first),
  };
}

function frameNote(source, stripWidth, mapX0) {
  if (source === "detected") return `şerit ${stripWidth} px (ölçüldü)`;
  if (source === "no-strip") return `renk şeridi bulunamadı — harita ${mapX0} px sonrasında`;
  return `şerit ölçülemedi — ${stripWidth} px varsayıldı`;
}

/**
 * Görüntü verisinden şerit/harita çerçevesini ölç.
 *
 * Yöntem (ölçüm, tahmin değil):
 *   1. Komşu sütunlar arasındaki renk farkı satır örnekleri üzerinden çıkarılır.
 *   2. En büyük sıçrama ŞERİT↔HARİTA dikişidir (şerit içinde komşu sütunlar
 *      aynıdır; harita alanında alan değişir).
 *   3. Dikişin solundaki bandın şerit olduğu DOĞRULANIR: komşu sütunlar
 *      birbirine yakın (düz çubuk) + satırdan satıra renk değişimi (dikey
 *      skala) + üst-alt farkı (skala) + ÇOK TONLULUK (renk skalası).
 *   4. Doğrulama geçmezse "renk şeridi yok" denir (`source: 'no-strip'`):
 *      harita baştaki referans bandından sonra başlar — gerçek ELIC karelerinin
 *      çoğu böyledir ve eski 24 px varsayımı tıklama/ızgara uzayını ayırıyordu.
 *
 * @param {ImageData|{data:Uint8ClampedArray|Uint8Array,width:number,height:number}} imageData
 * @param {Object} [options]
 * @param {number} [options.fallbackStripWidth=DEFAULT_STRIP_WIDTH]
 * @param {number} [options.maxStripWidth] — aranacak en geniş şerit (px)
 * @returns {Object} çerçeve
 */
export function detectImageFrame(imageData, options = {}) {
  const width = Math.max(0, Math.round(Number(imageData?.width) || 0));
  const height = Math.max(0, Math.round(Number(imageData?.height) || 0));
  const fallbackStrip = Number.isFinite(options.fallbackStripWidth)
    ? options.fallbackStripWidth
    : DEFAULT_STRIP_WIDTH;
  const fallback = frameFromStrip(fallbackStrip, width || 1, height || 1);

  const data = imageData?.data;
  if (!data || width < 24 || height < 24) return fallback;

  const limit = clamp(
    Math.round(Number(options.maxStripWidth) || Math.min(240, Math.floor(width * 0.2))),
    8,
    Math.min(240, width - 8),
  );
  const rowStep = Math.max(1, Math.floor(height / ROW_SAMPLES));
  const rows = [];
  for (let y = 0; y < height; y += rowStep) rows.push(y);
  if (rows.length < 8) return fallback;

  const at = (x, y) => (y * width + x) * 4;
  const rowAt = (x, r) => {
    const i = at(x, rows[r]);
    return [data[i], data[i + 1], data[i + 2]];
  };

  const columnStats = (x) => {
    let sSum = 0;
    let vSum = 0;
    for (const y of rows) {
      const i = at(x, y);
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b) / 255;
      const min = Math.min(r, g, b) / 255;
      sSum += max <= 1e-6 ? 0 : (max - min) / max;
      vSum += max;
    }
    return { s: sSum / rows.length, v: vSum / rows.length };
  };
  const isBorder = ({ s, v }) => s < 0.1 || (v < 0.35 && s < 0.45);
  const firstMapColumn = (start) => {
    let x = start;
    for (let skipped = 0; skipped < MAX_BORDER_SKIP && x < width - 1; skipped += 1) {
      if (!isBorder(columnStats(x))) break;
      x += 1;
    }
    return x;
  };

  // 1) Komşu sütun farkı (x ile x+1 arasında)
  const colDiff = new Float64Array(limit + 1);
  for (let x = 0; x < limit; x += 1) {
    let sum = 0;
    for (const y of rows) {
      const i = at(x, y);
      const j = at(x + 1, y);
      sum += colorDist(data[i], data[i + 1], data[i + 2], data[j], data[j + 1], data[j + 2]);
    }
    colDiff[x] = sum / rows.length;
  }

  // 2) 3 komşulu yumuşatma → dikiş adayı + bandın ŞERİT olduğunun doğrulaması
  const smooth = new Float64Array(limit + 1);
  for (let x = 0; x < limit; x += 1) {
    const lo = Math.max(0, x - 1);
    const hi = Math.min(limit - 1, x + 1);
    let sum = 0;
    let n = 0;
    for (let k = lo; k <= hi; k += 1) { sum += colDiff[k]; n += 1; }
    smooth[x] = sum / n;
  }
  let seamX = -1;
  let peakDiff = 0;
  for (let x = 3; x < limit - 1; x += 1) {
    if (colDiff[x] > peakDiff) { peakDiff = colDiff[x]; seamX = x; }
  }

  const strip = (() => {
    if (seamX < 0 || smooth[seamX] < SEAM_MIN_DIFF) return null;
    // Kenar/antialias birden çok sütuna yayılabilir: dikişin SON sütununa ilerle
    // (şerit sanılan bandın içine kenar çizgisi sızmasın).
    while (seamX + 1 < limit - 1 && colDiff[seamX + 1] >= peakDiff * 0.7) seamX += 1;

    const stripEnd = seamX + 1; // dikiş sütunu şeridin SON sütunudur
    if (stripEnd < 6) return null;

    let innerSum = 0;
    let innerCount = 0;
    for (let x = 1; x < stripEnd - 2; x += 1) { innerSum += colDiff[x]; innerCount += 1; }
    if (innerCount === 0) return null;
    const innerUniformity = innerSum / innerCount;
    if (innerUniformity > STRIP_MAX_UNIFORMITY) return null;
    if (peakDiff < innerUniformity * 4) return null;

    // Aynı satırda renk TEK olmalı (düz çubuk): örnek sütunların ilkine göre
    // en büyük farkın %90 dilimi. Harita alanındaki anomaliler bu kapıyı geçemez.
    const bandCols = [];
    const bandStep = Math.max(1, Math.floor(stripEnd / 12));
    for (let x = 1; x < stripEnd - 1; x += bandStep) bandCols.push(x);
    const spreads = [];
    for (const y of rows) {
      const first = at(bandCols[0], y);
      const r0 = data[first], g0 = data[first + 1], b0 = data[first + 2];
      let maxSpread = 0;
      for (const x of bandCols) {
        const i = at(x, y);
        maxSpread = Math.max(maxSpread, colorDist(r0, g0, b0, data[i], data[i + 1], data[i + 2]));
      }
      spreads.push(maxSpread);
    }
    spreads.sort((a, b) => a - b);
    const rowSpread90 = spreads[Math.min(spreads.length - 1, Math.floor(spreads.length * 0.9))];
    if (rowSpread90 > STRIP_MAX_ROW_SPREAD) return null;

    const innerCol = Math.max(0, Math.floor(stripEnd / 2));
    let rampSum = 0;
    const hues = [];
    for (let r = 1; r < rows.length; r += 1) {
      const a = at(innerCol, rows[r - 1]);
      const b = at(innerCol, rows[r]);
      rampSum += colorDist(data[a], data[a + 1], data[a + 2], data[b], data[b + 1], data[b + 2]);
    }
    for (const y of rows) {
      const i = at(innerCol, y);
      const h = hueOf(data[i], data[i + 1], data[i + 2]);
      if (h !== null) hues.push(h);
    }
    const ramp = rampSum / (rows.length - 1);
    if (ramp < STRIP_MIN_RAMP) return null;

    const [tr, tg, tb] = rowAt(innerCol, 0);
    const [br, bg, bb] = rowAt(innerCol, rows.length - 1);
    if (colorDist(tr, tg, tb, br, bg, bb) < STRIP_MIN_SPAN) return null;

    // Renk skalası ÇOK TONLUDUR: tek tonlu dikey gradyan (ör. mavi alan) şerit
    // değildir — bu kapı olmadan gerçek çekimde yanlış pozitif ölçüldü.
    if (hues.length < rows.length * 0.3) return null;
    if (hueSpan(hues) < STRIP_MIN_HUE_SPAN) return null;

    const mapX0 = firstMapColumn(stripEnd);
    if (mapX0 - stripEnd >= MAX_BORDER_SKIP) return null;
    if (width - mapX0 < width * MAP_MIN_WIDTH_RATIO) return null;

    return {
      stripWidth: stripEnd,
      mapX0,
      confidence: clamp(Math.min(1, peakDiff / (SEAM_MIN_DIFF * 3)), 0, 1),
    };
  })();

  if (strip) {
    return frameFromStrip(strip.stripWidth, width, height, {
      source: "detected",
      mapX0: strip.mapX0,
      confidence: strip.confidence,
    });
  }

  // 3) RENK ŞERİDİ YOK (ölçülmüş sonuç): harita, LUT'un okunduğu baştaki
  // referans bandından sonra başlar; kenar/ayırıcı sütunlar atlanır. Eski sabit
  // `+4` payı yok: band zaten taranmıyor, iki taraf aynı çerçeveyi okuyor.
  const leading = clamp(Math.round(fallbackStrip), 1, Math.max(1, width - 1));
  const mapX0 = firstMapColumn(leading);
  if (width - mapX0 < width * MAP_MIN_WIDTH_RATIO) return fallback;
  return {
    width,
    height,
    stripWidth: leading,
    mapX0,
    mapWidth: Math.max(1, width - mapX0),
    mapHeight: height,
    source: "no-strip",
    confidence: 0,
    note: frameNote("no-strip", leading, mapX0),
  };
}

/**
 * Ton dizisinin ÇEVRESEL aralığı (derece): en büyük boşluk düşülür.
 * @param {number[]} hues
 * @returns {number} 0..360
 */
export function hueSpan(hues) {
  const list = (Array.isArray(hues) ? hues : [])
    .map(Number)
    .filter((h) => Number.isFinite(h))
    .map((h) => ((h % 360) + 360) % 360)
    .sort((a, b) => a - b);
  if (list.length === 0) return 0;
  if (list.length === 1) return 0;
  let largestGap = 360 - list[list.length - 1] + list[0];
  for (let i = 1; i < list.length; i += 1) {
    largestGap = Math.max(largestGap, list[i] - list[i - 1]);
  }
  return Math.max(0, 360 - largestGap);
}

/**
 * Piksel konumunu HARİTA çerçevesinde 0..1'e çevir.
 *
 * `u` şeritten SONRAKİ harita alanında, `v` görüntünün tamamında normalize
 * edilir — ızgara da `x = (gx + 0.5) / gridRes` ile aynı uzayı kullanır.
 * Tıklama yolu (clickToAlign) bu fonksiyonu okur; tuvalin tamamına göre
 * normalize ETME (şerit kadar kayma üretir).
 *
 * @param {Object} frame
 * @param {number} imageX — görüntü piksel X
 * @param {number} imageY — görüntü piksel Y
 * @returns {{u:number, v:number}}
 */
export function normaliseImagePoint(frame, imageX, imageY) {
  const f = validFrame(frame) ? frame : frameFromStrip(DEFAULT_STRIP_WIDTH, 1, 1);
  const u = (Number(imageX) - f.mapX0) / Math.max(1, f.mapWidth);
  const v = Number(imageY) / Math.max(1, f.height);
  return { u: clamp01(u), v: clamp01(v) };
}

/**
 * Harita çerçevesindeki 0..1 konumu görüntü pikseline çevir (ters yön).
 *
 * KIRPMA YOK: CSV ızgarası haritanın dışına taşabilir ve çizimde bu çizgilerin
 * tuval dışına düşmesi gerekir (kırpılırsa kenara yığılır). Tıklama yönü
 * (`normaliseImagePoint`) kendi kırpmasını yapar.
 *
 * @param {Object} frame
 * @param {number} u
 * @param {number} v
 * @returns {{x:number, y:number}} görüntü pikseli
 */
export function imagePointFromMap(frame, u, v) {
  const f = validFrame(frame) ? frame : frameFromStrip(DEFAULT_STRIP_WIDTH, 1, 1);
  const uu = Number.isFinite(u) ? u : 0;
  const vv = Number.isFinite(v) ? v : 0;
  return {
    x: f.mapX0 + uu * f.mapWidth,
    y: vv * f.height,
  };
}

/**
 * Tuval tıklamasını HARİTA çerçevesinde 0..1'e çevir.
 *
 * Tuval görüntünün küçültülmüş bir çizimidir: önce görüntü pikseli, sonra
 * harita normalizasyonu. Şeridin üstüne tıklanırsa `u = 0`'a kırpılır
 * (harita dışı nokta hizalama için anlamsızdır).
 *
 * @param {Object} options
 * @param {Object} options.frame
 * @param {number} options.canvasW
 * @param {number} options.canvasH
 * @param {number} options.x — tuval piksel X
 * @param {number} options.y — tuval piksel Y
 * @returns {{u:number, v:number, imageX:number, imageY:number}}
 */
export function mapPointFromCanvas({ frame, canvasW, canvasH, x, y }) {
  const f = validFrame(frame) ? frame : frameFromStrip(DEFAULT_STRIP_WIDTH, 1, 1);
  const cw = Number(canvasW) > 0 ? Number(canvasW) : 1;
  const ch = Number(canvasH) > 0 ? Number(canvasH) : 1;
  const imageX = (Number(x) || 0) / cw * f.width;
  const imageY = (Number(y) || 0) / ch * f.height;
  const { u, v } = normaliseImagePoint(f, imageX, imageY);
  return { u, v, imageX, imageY };
}

/**
 * Harita çerçevesindeki 0..1 konumu TUVAL pikseline çevir (çizim yönü).
 * @param {Object} options
 * @param {Object} options.frame
 * @param {number} options.canvasW
 * @param {number} options.canvasH
 * @param {number} options.u
 * @param {number} options.v
 * @returns {{x:number, y:number}} tuval pikseli
 */
export function canvasPointFromMap({ frame, canvasW, canvasH, u, v }) {
  const f = validFrame(frame) ? frame : frameFromStrip(DEFAULT_STRIP_WIDTH, 1, 1);
  const cw = Number(canvasW) > 0 ? Number(canvasW) : 1;
  const ch = Number(canvasH) > 0 ? Number(canvasH) : 1;
  const { x, y } = imagePointFromMap(f, u, v);
  return { x: x / f.width * cw, y: y / f.height * ch };
}

/**
 * Çizim tuvallerinde harita alanının kapladığı piksel boyutu (vurgu/ızgara).
 * @param {Object} frame
 * @param {number} canvasW
 * @param {number} canvasH
 * @returns {{width:number, height:number}}
 */
export function mapSizeOnCanvas(frame, canvasW, canvasH) {
  const f = validFrame(frame) ? frame : frameFromStrip(DEFAULT_STRIP_WIDTH, 1, 1);
  const cw = Number(canvasW) > 0 ? Number(canvasW) : 1;
  const ch = Number(canvasH) > 0 ? Number(canvasH) : 1;
  return { width: (f.mapWidth / f.width) * cw, height: ch };
}

/**
 * Görüntü elemanından çerçeve ölç (DOM yolu; sonuç elemana göre önbelleklenir).
 *
 * Aynı görüntü için ikinci kez piksel okunmaz (panel + clickToAlign aynı
 * çerçeveyi paylaşır). Ölçüm başarısız olursa eski varsayılana düşülür ve bu
 * çerçevede `source: 'fallback'` olarak görünür.
 *
 * @param {HTMLImageElement|HTMLCanvasElement} image
 * @returns {Object} çerçeve
 */
const frameCache = new WeakMap();
export function frameForImage(image) {
  const width = Math.max(1, Math.round(Number(image?.naturalWidth || image?.width) || 1));
  const height = Math.max(1, Math.round(Number(image?.naturalHeight || image?.height) || 1));
  if (!image || typeof document === "undefined") return frameFromStrip(DEFAULT_STRIP_WIDTH, width, height);
  const cached = frameCache.get(image);
  if (cached) return cached;

  let frame = frameFromStrip(DEFAULT_STRIP_WIDTH, width, height);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, width, height);
    frame = detectImageFrame(ctx.getImageData(0, 0, width, height));
  } catch (err) {
    console.warn("[ImageFrame] Çerçeve ölçülemedi:", err);
  }
  frameCache.set(image, frame);
  return frame;
}
