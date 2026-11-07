/**
 * imageQuality.js — Çekim kalitesi hükmü (saf + testli).
 *
 * Operatör görüntüyü yükledikten SONRA, analizi koşturmadan önce tek satırda
 * "bu çekim analizi taşır mı, taşımıyorsa ne düzeltilmeli?" yanıtını okur.
 * Hüküm GÖRÜNTÜDEN ölçülür; hiçbir sayı uydurulmaz ve ölçülemeyen metrik metne
 * girmez.
 *
 * Neden ayrı bir modül: ölçümler dağınıktı (şerit notu, eşleşme yüzdesi, eşik
 * dışı kümeleri) ve hiçbiri tek başına "bu çekim işe yarar mı?" demiyordu.
 * Panel yalnız basar; eşikler, sözcükler ve renkler BURADADIR (ikinci bir kural
 * yazma).
 *
 * TEK KAYNAK kuralı: şerit/harita sınırı `imageFrame.detectImageFrame`, palet
 * `imageProcessor.buildLut` ile ölçülür — bu modül kendi şerit/palet kuralını
 * kurmaz. Piksel sınıflandırması da YAPMAZ: eşleşme kanıtı analizden
 * (`sourceMask.maskClassCounts`) gelir; burada ikinci bir sınıflama yok.
 *
 * İKİ AŞAMA: yüklemede yapısal ölçümler (şerit, palet, çözünürlük, kırpma)
 * hüküm verir; analizden sonra AYNI satır içerik kanıtıyla (eşleşme oranı, eşik
 * dışı yığılması) tazelenir. Tazeleme yalnız KÖTÜLEŞTİREBİLİR — "uygun değil"
 * hiçbir zaman "uygun"a yükselmez.
 *
 * Hüküm analizi ENGELLEMEZ: operatörün bildiği bir sebebi olabilir; satır
 * uyarır ve ne yapılacağını söyler.
 */

import { DEFAULT_STRIP_WIDTH, detectImageFrame } from "./imageFrame.js";
import { MAG_UNIT_LABEL } from "../device/magUnit.js";
import { buildLut } from "./imageProcessor.js";
import { rejectedClusters } from "./sourceMask.js";

// ── Hükümler ──

/** Hüküm anahtarları. `unknown`: ölçüm yok — satır YAZILMAZ. */
export const CAPTURE_VERDICTS = Object.freeze({
  OK: "ok",
  LIMITED: "limited",
  UNUSABLE: "unusable",
  UNKNOWN: "unknown",
});

/** Hüküm → panel rengi (tek kaynak; panel kendi renk tablosunu yazmaz). */
export const CAPTURE_VERDICT_COLORS = Object.freeze({
  [CAPTURE_VERDICTS.OK]: "#3edc8c",
  [CAPTURE_VERDICTS.LIMITED]: "#eab308",
  [CAPTURE_VERDICTS.UNUSABLE]: "#ff6a4a",
});

/** Hüküm → satır başlığı (sözcükler tek yer). */
export const CAPTURE_VERDICT_LABELS = Object.freeze({
  [CAPTURE_VERDICTS.OK]: "çekim uygun",
  [CAPTURE_VERDICTS.LIMITED]: "çekim sınırlı",
  [CAPTURE_VERDICTS.UNUSABLE]: "çekim uygun değil",
});

/** Hüküm → emoji (satır başı). */
const VERDICT_ICONS = Object.freeze({
  [CAPTURE_VERDICTS.OK]: "🟢",
  [CAPTURE_VERDICTS.LIMITED]: "🟠",
  [CAPTURE_VERDICTS.UNUSABLE]: "🔴",
});

/** Ağırlık sırası: tazeleme yalnız yukarı çeker (asla iyileştirmez). */
const SEVERITY = Object.freeze({
  [CAPTURE_VERDICTS.OK]: 0,
  [CAPTURE_VERDICTS.LIMITED]: 1,
  [CAPTURE_VERDICTS.UNUSABLE]: 2,
});

// ── Eşikler ──
//
// ÖLÇÜLDÜ — depodaki 3 gerçek ELIC karesi (`.live-artifacts/elic-color-audit`,
// grid 64, ±500 nT) piksel piksel çözülüp bu modülün kendisiyle ölçüldü; eşleşme
// sütunu aynı karede `extractMagneticGrid` koşturularak (hassasiyet %0 / %50 /
// %100) alındı:
//
//   kare         boyut       şerit        palet  basamak  düz koşu   px/hücre  kırpık  eşleşme
//   muammer2     1872×1093   yok (20 px)  1093   380      34 (%3,1)  28,9      %0,6    71 / 98 / 100
//   oda-guney    1872×1093   yok (20 px)  1093   475      40 (%3,7)  28,9      %0,3    90 / 96 / 100
//   oda22        1869×1028   yok (20 px)  1028   350      40 (%3,9)  28,9      %0,7    72 / 100 / 100
//
// Yani sağlıklı çekimlerde düz koşu ≤ %3,9, kırpma ≤ %0,7, eşleşme ≥ %71.
// Eşikler bu gözlemin üstünde ve bozulma mekanizmasının altında seçildi
// (2,5× … 28× pay); hiçbir gerçek kare bu eşiklerle uyarı üretmedi.
//
// AYIRT EDİCİLİK ÖLÇÜLDÜ (aynı 3 kareye bilinen bozulmalar uygulanıp yeniden
// ölçüldü; her satır 3 karenin aralığıdır):
//
//   varyant              düz%        kırp%          px/hücre  eşleşme%   sonuç
//   sağlıklı             3,1–3,9     0,3–0,7        28,9      96–99,8    ok
//   parlaklık ×1,35      3,3–3,6     6,3–32,4       28,9      96–99      ÇIKARIM BOZULMUYOR*)
//   parlaklık ×1,7       3,3–4,0     16,0–55,4      28,9      96–99      ÇIKARIM BOZULMUYOR*)
//   soluk (kontrast .45) 3,8–4,0     0              28,9      96–100     ok
//   kırpma 200 px        3,1–3,9     ≤1,1           2,8       82,8–99,9  kullanılabilir*)
//   ton kayması +60°     3,1–3,9     0,3–0,7        28,9      97–99      KAÇIRILIR
//   gri harita           3,1–3,9     0              28,8      0 / 100    kısmen kaçar
//
//   *) kırpma hüküm ÜRETMEZ (yukarıdaki sabit notu) · px/hücre sınırı 3'ten
//      2'ye indirildi; 2,8 px/hücre yanlış alarmdı.
//   · `eşleşme` yalnız DOYGUNLUK kaybını yakalar (gri harita → %0); ton kayması
//     paletin başka bir geçerli rengine düştüğü için %97–99 "eşleşir". Bu
//     yüzden eşleşme oranı tek başına palet kayması kanıtı SAYILMAZ.
//   · Düz palet eşiği 24 koşumda HİÇ tetiklenmedi (en yüksek %4,0): gerçek
//     bozulmalarda palet düzleşmiyor. Nöbetçi eşik olarak kalır, kanıtı yok.
//
// Örneklem dar (3 kare): haklı çıkarılmayan bir metrik derecelendirilmez.
// Sentetik karşı kontroller `__tests__/imageQuality.test.js`te kilitli.

/** Paletin en uzun tek renk koşusu / satır sayısı → sınırlı. */
export const FLAT_RATIO_LIMITED = 0.1;
/** Aynı oran → uygun değil (ölçeğin üçte biri okunamıyor). */
export const FLAT_RATIO_UNUSABLE = 0.3;

/**
 * Hücre başına piksel (genişlik yönü) → sınırlı.
 *
 * ÖLÇÜLDÜ: 200 px'e kırpılmış gerçek kare 2,8 px/hücre ile 336–1444 hücre ve
 * %83–99 eşleşme üretiyor — kullanılabilir. 3 px sınırı bunu yanlışlıkla
 * "sınırlı" diye işaretliyordu (yanlış alarm). Sınır 2'ye indirildi.
 */
export const PX_PER_CELL_LIMITED = 2;
/** Hücre başına piksel → uygun değil (hücre bir pikselden ince). */
export const PX_PER_CELL_UNUSABLE = 1.5;

/**
 * Kırpma HÜKÜM ÜRETMEZ — yalnız ölçülüp `title`da raporlanır.
 *
 * ÖLÇÜLDÜ (gerçek kareler, parlaklık ×1,35 ve ×1,7): harita piksellerinin
 * %16–55'i beyaz kırpıldığı hâlde eşleşme %96–99 KALDI ve dolu hücre sayısı
 * ARTTI (1213 → 1277 / 1612) — yani çıkarım bozulmuyor. Ayrıca aynı bozulma bir
 * karede %16'da kalıp hiç tetiklenmiyordu: %20 eşiği kareler arası doğal
 * varyasyonun içine düşüyordu. Parlaklık önerisi bu yüzden KALDIRILDI; kırpma
 * hâlâ ölçülür ve başlıkta yazar, hüküm vermez.
 */

/**
 * Analiz sonrası eşleşme oranı → sınırlı.
 *
 * SINIRI BİLİNEREK: yalnız doygunluk kaybını yakalar (gri harita → %0).
 * Ton kayması (+60°) paletin başka geçerli rengine düştüğü için %97–99
 * "eşleşir" (ölçüldü) — bu oran tek başına palet kayması kanıtı değildir.
 */
export const MATCH_RATIO_LIMITED = 0.2;
/** Eşleşme oranı → uygun değil (palet haritayla uyuşmuyor). */
export const MATCH_RATIO_UNUSABLE = 0.05;

/** Tek ton bandında toplanan eşik dışı piksel payı — YALNIZ gerekçe metni. */
export const REJECT_BAND_SHARE_LIMITED = 0.6;

/** İki palet satırı "aynı renk" sayılır (HSV, 0..1 normalize Öklid). */
export const PALETTE_SAME_EPS = 0.01;

/** Kırpma örneklemesi: harita alanında bu kadar satır/sütun taranır. */
const CLIP_SAMPLE = 200;

/** Kırpılmış sayılan üst/alt uç (0..255). */
const CLIP_HIGH = 252;
const CLIP_LOW = 3;

/** Sayıyı satırda okunur biçimde yaz (10 üstü tam, altı bir ondalık). */
function formatPx(value) {
  const n = Number(value) || 0;
  return n >= 10 ? String(Math.round(n)) : n.toFixed(1);
}

/**
 * Gerçek ölçümü elde tutup sayı olmadan yazmamak için.
 *
 * `Number(null)` ve `Number("")` 0'dır: ölçülmemiş bir alanı "%0 eşleşme"
 * diye yazmak uydurma sayı olurdu — bu yüzden boş değerler ÖNCE elenir.
 */
function finiteOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * İki palet satırı aynı renk mi? (HSV farkı normalize Öklid, `PALETTE_SAME_EPS`)
 * @param {{h:number,s:number,v:number}} a
 * @param {{h:number,s:number,v:number}} b
 * @returns {boolean}
 */
export function samePaletteColor(a, b) {
  let dh = Math.abs((Number(a?.h) || 0) - (Number(b?.h) || 0));
  if (dh > 180) dh = 360 - dh;
  const ds = (Number(a?.s) || 0) - (Number(b?.s) || 0);
  const dv = (Number(a?.v) || 0) - (Number(b?.v) || 0);
  const dist = Math.hypot(dh / 180, ds, dv);
  return dist < PALETTE_SAME_EPS;
}

/**
 * Paletin çözünürlüğünü ölç: kaç satır, kaç BASAMAK (komşusundan farklı satır),
 * en uzun düz koşu ve bunun nT karşılığı.
 *
 * Neden: `buildLut` görüntünün her satırı için bir renk üretir; doygun beyazda
 * ardışık yüzlerce satır AYNI renge düşer. O bölgede nT çözülemez ve eşitlik
 * yarışını ilk satır kazandığı için ölçüm sistematik olarak pozitif uca kayar
 * (bu modül kaymayı DÜZELTMEZ, ölçer ve söyler).
 *
 * @param {Array<{h:number,s:number,v:number}>} lut
 * @param {Object} [options]
 * @param {number} [options.ntRange=500] — ölçeğin yarısı (±nT)
 * @returns {{rows:number,steps:number,duplicateRows:number,maxFlatRun:number,flatRatio:number,flatSpanNT:number}}
 */
export function analysePalette(lut, { ntRange = 500 } = {}) {
  const rows = Array.isArray(lut) ? lut.length : 0;
  if (rows === 0) {
    return { rows: 0, steps: 0, duplicateRows: 0, maxFlatRun: 0, flatRatio: 0, flatSpanNT: 0 };
  }
  let steps = 1;
  let maxFlatRun = 1;
  let run = 1;
  for (let i = 1; i < rows; i += 1) {
    if (samePaletteColor(lut[i - 1], lut[i])) {
      run += 1;
      if (run > maxFlatRun) maxFlatRun = run;
    } else {
      steps += 1;
      run = 1;
    }
  }
  const span = Math.max(1, rows - 1);
  const perRow = (2 * (Number(ntRange) || 500)) / span;
  return {
    rows,
    steps,
    duplicateRows: rows - steps,
    maxFlatRun,
    flatRatio: maxFlatRun / rows,
    // Düz koşunun nT karşılığı: o aralıkta hangi değerin okunacağı belirsiz.
    flatSpanNT: maxFlatRun * perRow,
  };
}

/**
 * Görüntü verisinden çekim ölçümü (SAF — DOM yok, testte doğrudan koşar).
 *
 * Şerit/harita çerçevesi verilmişse kullanılır (`extractMagneticGrid` ile AYNI
 * kural), yoksa `detectImageFrame` ile ÖLÇÜLÜR. Palet aynı şeritten
 * `buildLut` ile kurulur.
 *
 * @param {{data:Uint8ClampedArray|Uint8Array,width:number,height:number}} imageData
 * @param {Object} [options]
 * @param {Object} [options.frame] — önceden ölçülmüş çerçeve (`frameForImage`)
 * @param {number} [options.gridRes=64] — analizin kullanacağı grid çözünürlüğü
 * @param {number} [options.ntRange=500] — ölçeğin yarısı (±nT)
 * @returns {Object|null} ölçüm (geçersiz piksel verisinde `null`)
 */
export function measureCapturePixels(imageData, options = {}) {
  const width = Math.max(0, Math.round(Number(imageData?.width) || 0));
  const height = Math.max(0, Math.round(Number(imageData?.height) || 0));
  const data = imageData?.data;
  if (!data || width < 1 || height < 1) return null;

  const gridRes = Math.max(1, Math.round(Number(options.gridRes) || 64));
  const ntRange = Number(options.ntRange) || 500;

  const provided = options.frame;
  const frame = provided && Number(provided.mapWidth) > 0
    ? provided
    : detectImageFrame(imageData, { fallbackStripWidth: DEFAULT_STRIP_WIDTH });

  const lut = buildLut(imageData, frame.stripWidth);
  const palette = analysePalette(lut, { ntRange });

  // Çözünürlük: hücrenin kaç pikselden ortalandığı (genişlik yönü belirleyici).
  const pxPerCell = frame.mapWidth / gridRes;
  const pxPerCellY = height / gridRes;

  // Kırpma: harita alanında üst/alt uca dayanmış piksel payı. ÖRNEKLEME ile
  // ölçülür (tam tarama yükleme anını yavaşlatırdı; oran için 200×200 yeter).
  const mapX0 = Math.max(0, Math.min(width - 1, Math.round(Number(frame.mapX0) || 0)));
  const stepY = Math.max(1, Math.floor(height / CLIP_SAMPLE));
  const stepX = Math.max(1, Math.floor((width - mapX0) / CLIP_SAMPLE));
  let sampled = 0;
  let clipped = 0;
  for (let y = 0; y < height; y += stepY) {
    const row = y * width;
    for (let x = mapX0; x < width; x += stepX) {
      const i = (row + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b);
      if (max >= CLIP_HIGH || max <= CLIP_LOW) clipped += 1;
      sampled += 1;
    }
  }
  const clippedRatio = sampled > 0 ? clipped / sampled : 0;

  return {
    width,
    height,
    gridRes,
    ntRange,
    frame,
    lut,
    palette,
    resolution: {
      mapWidth: frame.mapWidth,
      pxPerCell,
      pxPerCellY,
    },
    clipping: { sampled, clipped, clippedRatio },
  };
}

/**
 * Görüntü elemanından ölçüm (DOM yolu: TEK canvas çizimi + tek piksel okuması).
 *
 * Çerçeve çağıranda varsa geçirilir (`frameForImage` önbelleği) — böylece şerit
 * ölçümü ikinci kez koşmaz; yoksa burada ölçülür.
 *
 * @param {HTMLImageElement|HTMLCanvasElement} image
 * @param {Object} [options] — `measureCapturePixels` seçenekleri
 * @returns {Object|null}
 */
export function measureCapture(image, options = {}) {
  if (!image || typeof document === "undefined") return null;
  const width = Math.max(1, Math.round(Number(image.naturalWidth || image.width) || 0));
  const height = Math.max(1, Math.round(Number(image.naturalHeight || image.height) || 0));
  if (width < 1 || height < 1) return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, width, height);
    return measureCapturePixels(ctx.getImageData(0, 0, width, height), options);
  } catch (err) {
    console.warn("[ImageQuality] Ölçüm yapılamadı:", err);
    return null;
  }
}

// ── Hüküm ──

/** Bir sorun adayı: `{ key, verdict, reason, fix, order }`. */
function problem(key, verdict, reason, fix, order) {
  return { key, verdict, reason, fix, order };
}

/**
 * Ölçümden sorunları çıkar (en temelden en yüzeysel; aynı ağırlıkta ilk kazanır).
 * @param {Object} m — `measureCapturePixels` çıktısı
 * @param {Object|null} content — analiz kanıtı (varsa)
 * @returns {Array<Object>}
 */
function captureProblems(m, content) {
  const out = [];
  const f = m.frame || {};
  const p = m.palette || {};
  const r = m.resolution || {};

  if (f.source === "fallback") {
    out.push(problem(
      "frame",
      CAPTURE_VERDICTS.UNUSABLE,
      "şerit/harita sınırı bulunamadı (LUT 20 px varsayımıyla okunuyor)",
      "görüntüyü kırpmadan, tam ekran çek",
      0,
    ));
  }

  if ((Number(p.flatRatio) || 0) >= FLAT_RATIO_UNUSABLE) {
    out.push(problem(
      "palette-flat",
      CAPTURE_VERDICTS.UNUSABLE,
      `palet düz bölümü ${p.maxFlatRun} satır (%${Math.round(p.flatRatio * 100)}, ~${Math.round(p.flatSpanNT)} ${MAG_UNIT_LABEL} okunamıyor)`,
      "parlaklığı kısıp (doygunluğu önleyip) tekrar çek",
      1,
    ));
  } else if ((Number(p.flatRatio) || 0) >= FLAT_RATIO_LIMITED) {
    out.push(problem(
      "palette-flat",
      CAPTURE_VERDICTS.LIMITED,
      `palet düz bölümü ${p.maxFlatRun} satır (%${Math.round(p.flatRatio * 100)}, ~${Math.round(p.flatSpanNT)} ${MAG_UNIT_LABEL} okunamıyor)`,
      "parlaklığı kısıp (doygunluğu önleyip) tekrar çek",
      4,
    ));
  }

  if ((Number(r.pxPerCell) || 0) < PX_PER_CELL_UNUSABLE) {
    out.push(problem(
      "resolution",
      CAPTURE_VERDICTS.UNUSABLE,
      `hücre başına ${formatPx(r.pxPerCell)} px (grid ${m.gridRes})`,
      "daha büyük çekim al (harita alanını yakınlaştır)",
      2,
    ));
  } else if ((Number(r.pxPerCell) || 0) < PX_PER_CELL_LIMITED) {
    out.push(problem(
      "resolution",
      CAPTURE_VERDICTS.LIMITED,
      `hücre başına ${formatPx(r.pxPerCell)} px (grid ${m.gridRes})`,
      "daha büyük çekim al (harita alanını yakınlaştır)",
      5,
    ));
  }

  // Kırpma (`c.clippedRatio`) BİLEREK sorun üretmez: ölçüldü, çıkarımla
  // ilişkisi yok (bkz. yukarıdaki not). Yalnız `captureQualityDetailText`te
  // raporlanır — "parlaklığı düşür" gibi yanlış bir düzeltme önerilmez.

  const match = finiteOrNull(content?.matchPercent);
  if (match !== null) {
    if (match < MATCH_RATIO_UNUSABLE) {
      const band = content?.dominantBand;
      out.push(problem(
        "palette-mismatch",
        CAPTURE_VERDICTS.UNUSABLE,
        `eşleşme %${Math.round(match * 100)}${band ? ` (eşik dışı çoğu ${band})` : ""} — palet haritayla uyuşmuyor`,
        "renk şeridi de görünen tam kare çek",
        3,
      ));
    } else if (match < MATCH_RATIO_LIMITED) {
      const band = content?.dominantBand;
      out.push(problem(
        "palette-mismatch",
        CAPTURE_VERDICTS.LIMITED,
        `eşleşme %${Math.round(match * 100)}${band ? ` (eşik dışı çoğu ${band})` : ""}`,
        "renk şeridi de görünen tam kare çek",
        7,
      ));
    }
  }

  const share = finiteOrNull(content?.rejectedShare);
  // Ton yığılması TEK BAŞINA sorun değildir: eşik dışı piksel sayısı azken
  // kalanların hepsi zaten tek bantta olur (gerçek karelerde ölçüldü: eşleşme
  // %71–100 iken "en sık bant" payı %95–100). Bu yüzden yığılma ayrı bir hüküm
  // ÜRETMEZ; yalnız eşleşme sorununun gerekçesine ton adı olarak girer.

  out.sort((a, b) => SEVERITY[b.verdict] - SEVERITY[a.verdict] || a.order - b.order);
  return out;
}

/**
 * Ölçümü hükme çevir. Ölçüm yoksa `unknown` döner ve satır yazılmaz.
 *
 * @param {Object|null} measurement — `measureCapturePixels` / `measureCapture`
 * @returns {{verdict:string, facts:Object|null, problem:Object|null, problems:Array<Object>, measurement:Object|null}}
 */
export function assessCapture(measurement) {
  const empty = {
    verdict: CAPTURE_VERDICTS.UNKNOWN,
    facts: null,
    problem: null,
    problems: [],
    measurement: null,
  };
  if (!measurement || !measurement.frame) return empty;

  const problems = captureProblems(measurement, null);
  const verdict = problems.length ? problems[0].verdict : CAPTURE_VERDICTS.OK;
  return {
    verdict,
    facts: {
      frameSource: measurement.frame.source,
      stripWidth: measurement.frame.stripWidth,
      mapWidth: measurement.frame.mapWidth,
      paletteRows: measurement.palette?.rows ?? 0,
      paletteSteps: measurement.palette?.steps ?? 0,
      maxFlatRun: measurement.palette?.maxFlatRun ?? 0,
      flatRatio: measurement.palette?.flatRatio ?? 0,
      flatSpanNT: measurement.palette?.flatSpanNT ?? 0,
      pxPerCell: measurement.resolution?.pxPerCell ?? 0,
      clippedRatio: measurement.clipping?.clippedRatio ?? 0,
      gridRes: measurement.gridRes,
      matchPercent: null,
      rejectedShare: null,
      dominantBand: null,
    },
    problem: problems[0] || null,
    problems,
    measurement,
  };
}

/**
 * Analiz kanıtıyla AYNI hükmü tazele (içerik: eşleşme oranı + eşik dışı
 * yığılması). Yalnız KÖTÜLEŞTİRİR; kanıt yoksa yükleme hükmü korunur.
 *
 * @param {Object} assessment — `assessCapture` çıktısı
 * @param {Object} evidence
 * @param {Object|null} [evidence.maskCounts] — `sourceMask.maskClassCounts` çıktısı
 * @param {Object|null} [evidence.rejectedProfile] — `createRejectedProfile` çıktısı
 * @returns {Object} yeni değerlendirme (girdi değişmez)
 */
export function refineCapture(assessment, evidence = {}) {
  if (!assessment || assessment.verdict === CAPTURE_VERDICTS.UNKNOWN || !assessment.measurement) {
    return assessment || { verdict: CAPTURE_VERDICTS.UNKNOWN, facts: null, problem: null, problems: [], measurement: null };
  }

  const match = finiteOrNull(evidence?.maskCounts?.matchPercent);
  const clusters = rejectedClusters(evidence?.rejectedProfile, { limit: 1 });
  const dominant = clusters[0] || null;
  const rejectedShare = dominant ? Number(dominant.share) : null;

  const content = {
    matchPercent: match,
    rejectedCount: finiteOrNull(evidence?.maskCounts?.rejected),
    rejectedShare: Number.isFinite(rejectedShare) ? rejectedShare : null,
    dominantBand: dominant?.name ?? null,
  };

  const problems = captureProblems(assessment.measurement, content);
  const fromContent = problems.length ? problems[0].verdict : CAPTURE_VERDICTS.OK;
  // İyileştirme yok: iki hükmün AĞIR olanı kazanır.
  const verdict = SEVERITY[fromContent] > SEVERITY[assessment.verdict] ? fromContent : assessment.verdict;

  const facts = {
    ...assessment.facts,
    matchPercent: match,
    rejectedCount: content.rejectedCount,
    rejectedShare: content.rejectedShare,
    dominantBand: content.dominantBand,
  };

  // Satırda en ağır sorun görünür; hüküm değişmediyse yükleme sorunu korunur.
  const problem = problems[0] || assessment.problem;
  return { ...assessment, verdict, facts, problem, problems };
}

/**
 * Satırdaki ölçülen gerçekler (kısa). Ölçülemeyen metrik YAZILMAZ.
 * @param {Object} assessment
 * @returns {string[]}
 */
function factParts(assessment) {
  const f = assessment?.facts;
  if (!f) return [];
  const parts = [];
  // Sorun metni bir sayıyı zaten taşıyorsa gerçeklerde TEKRAR EDİLMEZ
  // (satır dar kartta iki kez aynı ölçüyü yazıp dört satıra sarıyordu).
  const repeatsResolution = assessment?.problem?.key === "resolution";
  if (f.frameSource === "detected") parts.push(`şerit ${f.stripWidth} px`);
  else if (f.frameSource === "no-strip") parts.push(`şerit yok (${f.stripWidth} px bant)`);
  // `fallback` zaten sorun metninde söyleniyor — burada tekrar edilmez.

  if (f.paletteRows > 0) {
    // Yinelenen satır sayısı TEK BAŞINA bilgi değildir: gerçek karelerde
    // satırların %60-65'i komşusuyla aynı renktir (JPEG/skala düzleşmesi).
    // Bu yüzden yalnız düz koşu eşiği aştığında (sorun metninde) söylenir.
    parts.push(`palet ${f.paletteRows} satır`);
  }
  if (f.pxPerCell > 0 && !repeatsResolution) parts.push(`${formatPx(f.pxPerCell)} px/hücre`);
  if (finiteOrNull(f.matchPercent) !== null) parts.push(`eşleşme %${Math.round(f.matchPercent * 100)}`);
  return parts;
}

/**
 * Panel satırı — TEK metin yolu. Ölçüm yoksa `""` (satır yazılmaz).
 * @param {Object} assessment
 * @returns {string}
 */
export function captureQualityText(assessment) {
  if (!assessment || assessment.verdict === CAPTURE_VERDICTS.UNKNOWN || !assessment.facts) return "";
  const icon = VERDICT_ICONS[assessment.verdict] || "";
  const label = CAPTURE_VERDICT_LABELS[assessment.verdict] || "";
  const parts = [`${icon} ${label}`, ...factParts(assessment)];
  if (assessment.problem) {
    parts.push(assessment.problem.reason);
    if (assessment.problem.fix) parts.push(`→ ${assessment.problem.fix}`);
  }
  return parts.join(" · ");
}

/**
 * `title` için ham ölçüm dökümü (satır tek satır kalır, ayrıntı burada).
 * @param {Object} assessment
 * @returns {string}
 */
export function captureQualityDetailText(assessment) {
  const m = assessment?.measurement;
  if (!m) return "";
  const f = assessment.facts || {};
  const lines = [];
  lines.push(`çerçeve: ${m.frame?.source || "?"} · şerit ${m.frame?.stripWidth ?? "?"} px · harita ${m.frame?.mapWidth ?? "?"} px`);
  lines.push(`palet: ${f.paletteRows} satır · ${f.paletteSteps} basamak · en uzun düz ${f.maxFlatRun} satır (~${Math.round(f.flatSpanNT)} ${MAG_UNIT_LABEL})`);
  lines.push(`çözünürlük: ${formatPx(f.pxPerCell)} px/hücre (grid ${f.gridRes}) · kırpılmış %${((f.clippedRatio || 0) * 100).toFixed(1)}`);
  if (finiteOrNull(f.matchPercent) !== null) {
    const rejected = finiteOrNull(f.rejectedCount);
    const band = f.dominantBand
      ? ` · eşik dışı ${rejected === null ? "" : `${rejected} px `}en sık ${f.dominantBand} %${Math.round((f.rejectedShare || 0) * 100)}`
      : "";
    lines.push(`içerik: eşleşme %${Math.round(f.matchPercent * 100)}${band}`);
  } else {
    lines.push("içerik: analizden sonra ölçülür");
  }
  return lines.join("\n");
}

/**
 * Hükmü tek satırda özetleyen kısa etiket (test/başlık için).
 * @param {Object} assessment
 * @returns {string}
 */
export function captureVerdictLabel(assessment) {
  return CAPTURE_VERDICT_LABELS[assessment?.verdict] || "";
}

/**
 * Ölçümün kaynak maskesi sayılarından içerik kanıtı üret (panel bunu geçirir).
 * @param {Object} result — `runUnifiedAnalysis` çıktısı
 * @returns {{maskCounts:Object|null, rejectedProfile:Object|null}}
 */
export function captureEvidenceFrom(result) {
  return {
    maskCounts: result?.maskCounts || result?.imageStats?.maskCounts || null,
    rejectedProfile: result?.rejectedProfile || null,
  };
}

