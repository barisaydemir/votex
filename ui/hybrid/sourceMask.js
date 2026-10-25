/**
 * sourceMask.js — Görüntü pikselinin KAYNAK SINIFI ve hücre desteği (saf + testli).
 *
 * Operatör "haritanın yarısı neden boş?" sorusunu paneli okumadan yanıtlar:
 * her piksel TEK kez sınıflanır (`extractMagneticGrid` yazıyor, ikinci bir
 * eşleştirme/kural YOK) ve sınıf sayıları burada metne/önizlemeye çevrilir.
 *
 *   `MASK_BACKGROUND` — yeşil zemin (ELIC arka planı): taranmaz
 *   `MASK_MATCHED`    — LUT'a eşleşti: manyetik değer üretir
 *   `MASK_REJECTED`   — eşik dışı (hassasiyet çubuğunun renk toleransı): değer
 *                       üretmez, ama görünür — "neden bu piksel sayılmadı"
 *
 * Ayrıca hücre DESTEĞİ (hücreyi besleyen ölçüm sayısı) tek kaynaktan okunur:
 * görüntü hücresinde eşleşen piksel sayısı (`pixelCount`), füzyon hücresinde
 * komşu ölçüm sayısı (`imageCount + csvCount`). Bu sayı ISI KATMANINI ve
 * künye/lejant metnini besler; taban manyetik harita/yüzey rengi destekten
 * bağımsızdır (solgunlaştırma yok, 0.4.310).
 */

/** Zemin pikseli: ELIC arka planı (yeşil), taranmadı. */
export const MASK_BACKGROUND = 0;
/** LUT'a eşleşen piksel: manyetik değer üretti. */
export const MASK_MATCHED = 1;
/** Eşik dışı piksel: renk toleransı yetmedi, değer üretmedi. */
export const MASK_REJECTED = 2;
/**
 * Renk şeridi / harita dışı sütunlar: LUT'un okunduğu referans bandı, veri
 * değildir ve harita alanına girmez. `zemin` saymak yanlış olurdu (operatör
 * görüntüde şeridin yeşil olmadığını görüyor); ayrı sayılır.
 */
export const MASK_STRIP = 3;

/** Önizleme renkleri (RGB) — yeşil eşleşme, amber eşik dışı. */
export const MASK_COLORS = Object.freeze({
  [MASK_MATCHED]: Object.freeze([62, 220, 140]),
  [MASK_REJECTED]: Object.freeze([234, 179, 8]),
});

/** Önizleme saydamlıkları (0..255): zemin TAM SAYDAM (görüntü altından görünür). */
export const MASK_ALPHAS = Object.freeze({
  [MASK_BACKGROUND]: 0,
  [MASK_MATCHED]: 120,
  [MASK_REJECTED]: 165,
});

/** Hücrenin manyetik değeri (nT) — destek ölçümü için sınıf ayrımı yapılmaz. */
function finiteCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Hücreyi besleyen ölçüm sayısı: görüntü hücresinde eşleşen piksel sayısı,
 * füzyon hücresinde komşu ölçüm sayısı (image + csv). Ölçüm yoksa 0.
 * @param {Object} cell
 * @returns {number}
 */
export function supportCount(cell) {
  const pixels = finiteCount(cell?.pixelCount);
  if (pixels > 0) return pixels;
  const measured = finiteCount(cell?.imageCount) + finiteCount(cell?.csvCount);
  if (measured > 0) return measured;
  // Veri-yerlisi ızgara (cihaz/CSV): hücreyi besleyen ÖLÇÜM sayısı.
  return finiteCount(cell?.pointCount);
}

/**
 * Ölçülen destek aralığını yazar (0 → N ölçüm). Ölçüm yoksa UYDURMA sayı
 * yazılmaz: "destek ölçülemedi" denir.
 *
 * Metin TEK kaynaktır: 2D harita künyesi, panel durum notu ve sahne içi yüzey
 * künyesi aynı cümleyi buradan okur — ikinci bir sözcük kuralı yazma.
 *
 * @param {Object} summary — `supportSummary` çıktısı
 * @returns {string}
 */
export function supportScaleText(summary) {
  const max = Number(summary?.max) || 0;
  if (max <= 0) return 'destek ölçülemedi (ölçüm sayısı yok)';
  const min = Number(summary?.min) || 0;
  const missing = Number(summary?.missing) || 0;
  return `destek ${min}–${max} ölçüm${missing > 0 ? ` · ${missing} hücrede destek yok` : ''}`;
}

/**
 * Çizilen kümenin DESTEK özeti (ölçülen aralık) — lejant ve durum metni bu
 * nesneyi okur, panele sayı kopyalanmaz.
 * @param {Array} cells
 * @returns {{count:number,max:number,min:number,missing:number}} `missing`: desteği
 *   okunamayan (ölçümsüz) hücre sayısı
 */
export function supportSummary(cells) {
  const list = Array.isArray(cells) ? cells : [];
  let count = 0;
  let max = 0;
  let min = Infinity;
  let missing = 0;
  for (const cell of list) {
    const s = supportCount(cell);
    count += 1;
    if (s > 0) {
      max = Math.max(max, s);
      min = Math.min(min, s);
    } else {
      missing += 1;
    }
  }
  return { count, max, min: min === Infinity ? 0 : min, missing };
}

// ── HÜCRE KAYNAĞI ──
//
// Isı görünümünde renk ÖLÇÜLEN desteği kodlar; bu yüzden "bu hücre hot çünkü
// görüntüde yoğun eşleşme var" ile "hot çünkü CSV noktaları buraya düşüyor"
// ayırt edilemiyordu. Kaynak RENK kanalına giremez (orası destek), bu yüzden
// sınıf bit maskesi olarak taşınır ve haritada ÇİZGİ deseniyle okunur.

/** Hücrenin kaynağı okunamadı (ölçümü olmayan hücre ya da kaynak alanı yok). */
export const CELL_SOURCE_UNKNOWN = 0;
/** Hücre yalnız GÖRÜNTÜden beslendi (ELIC piksel eşleşmesi). */
export const CELL_SOURCE_IMAGE = 1;
/** Hücre yalnız CSV ölçümlerinden beslendi. */
export const CELL_SOURCE_CSV = 2;
/** Hücre iki kaynaktan da beslendi (füzyon). */
export const CELL_SOURCE_FUSION = 3;
/** Hücre yalnız ÖLÇÜM VERİSİNDEN beslendi (cihaz akışı / CSV ızgarası). */
export const CELL_SOURCE_DATA = 4;

/**
 * Hücre kaynağını bit maskesine çevir (`CELL_SOURCE_*`).
 *
 * Tek kaynak: füzyon hücrelerinin `sources` dizisi; dizi yoksa ölçüm
 * sayıları (`imageCount`/`csvCount`), o da yoksa görüntü hücresinin
 * `pixelCount`u. Hiçbiri okunamıyorsa `CELL_SOURCE_UNKNOWN` — panel/harita
 * "görüntü" diye uydurmaz.
 * @param {Object} cell
 * @returns {number}
 */
export function cellSourceMask(cell) {
  let mask = 0;
  const list = Array.isArray(cell?.sources) ? cell.sources : null;
  if (list) {
    for (const source of list) {
      if (source === 'image') mask |= CELL_SOURCE_IMAGE;
      else if (source === 'csv') mask |= CELL_SOURCE_CSV;
      else if (source === 'data') mask |= CELL_SOURCE_DATA;
    }
  }
  if (mask === 0) {
    if (finiteCount(cell?.imageCount) > 0) mask |= CELL_SOURCE_IMAGE;
    if (finiteCount(cell?.csvCount) > 0) mask |= CELL_SOURCE_CSV;
  }
  // ELIC görüntü grid'i `sources` taşımaz: hücreyi eşleşen pikseller besler.
  if (mask === 0 && finiteCount(cell?.pixelCount) > 0) mask |= CELL_SOURCE_IMAGE;
  return mask;
}

/**
 * Çizilen kümenin KAYNAK dökümü (lejant/not sayaçları buradan okunur).
 * @param {Array} cells
 * @returns {{count:number,image:number,csv:number,data:number,both:number,bothData:number,unknown:number}}
 *   `both` = görüntü + CSV füzyonu, `bothData` = görüntü + ÖLÇÜM VERİSİ
 *   birleşimi (cihaz akışı ızgarası ile görüntü aynı hücrede).
 */
export function sourceBreakdown(cells) {
  const out = { count: 0, image: 0, csv: 0, data: 0, both: 0, bothData: 0, unknown: 0 };
  for (const cell of Array.isArray(cells) ? cells : []) {
    const mask = cellSourceMask(cell);
    out.count += 1;
    if ((mask & CELL_SOURCE_DATA) && (mask & CELL_SOURCE_IMAGE)) out.bothData += 1;
    else if (mask === CELL_SOURCE_FUSION) out.both += 1;
    else if (mask & CELL_SOURCE_DATA) out.data += 1;
    else if (mask & CELL_SOURCE_CSV) out.csv += 1;
    else if (mask & CELL_SOURCE_IMAGE) out.image += 1;
    else out.unknown += 1;
  }
  return out;
}

/**
 * Çizilen kümenin desteğine göre 0..1 oran üreticisi (en iyi destekli hücre = 1).
 * Destek yoksa oran 1 döner: soluklaştırma YAPILMAZ (haksız siliklik yok).
 * @param {Array} cells
 * @returns {(cell:Object) => number}
 */
export function supportRatioFor(cells) {
  const list = Array.isArray(cells) ? cells : [];
  let max = 0;
  for (const cell of list) max = Math.max(max, supportCount(cell));
  if (max <= 0) return () => 1;
  return (cell) => Math.max(0, Math.min(1, supportCount(cell) / max));
}

/**
 * Maskeden sınıf sayılarını çıkar (tek kaynak: sınıflamayı yapan yer maskeyi
 * yazar, sayaç burada okunur).
 * @param {Uint8Array|ArrayLike<number>} mask
 * @returns {{matched:number, rejected:number, background:number, other:number, total:number, matchPercent:number}}
 */
export function maskClassCounts(mask) {
  // Yalnız gerçek piksel dizileri sayılır (dizi ya da tipli dizi): yanlış tür
  // "sıfır sayım" verir, uydurma sayaç üretmez.
  const list = Array.isArray(mask) || ArrayBuffer.isView(mask) ? mask : [];
  let matched = 0;
  let rejected = 0;
  let background = 0;
  let strip = 0;
  let other = 0;
  for (let i = 0; i < list.length; i += 1) {
    const v = list[i];
    if (v === MASK_MATCHED) matched += 1;
    else if (v === MASK_REJECTED) rejected += 1;
    else if (v === MASK_BACKGROUND) background += 1;
    else if (v === MASK_STRIP) strip += 1;
    else other += 1;
  }
  const total = list.length;
  const scanned = matched + rejected;
  return {
    matched,
    rejected,
    background,
    strip,
    other,
    total,
    // Yüzde TARANAN piksel üzerinden: zemin zaten bilerek taranmıyor, onu
    // "başarısız" saymak oranı yanıltıcı biçimde düşürürdü.
    matchPercent: scanned > 0 ? matched / scanned : 0,
  };
}

/** Binlik ayraçlı sabit biçim (dile bağlı değil — testler birebir kilitler). */
export function groupDigits(value) {
  const n = Math.round(Number(value) || 0);
  const sign = n < 0 ? '-' : '';
  return sign + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Görüntü kartının altındaki KAYNAK satırı: kaç piksel eşleşti, kaçı eşik
 * dışı kaldı, kaçı zemin (harita dışı şerit sütunları ayrıca söylenir). Maskeyi
 * sayı olmadan yorumlamak "gizli veri" olurdu; satır sayıyı da yazar.
 * @param {Object} counts — `maskClassCounts` çıktısı veya `stats.maskCounts`
 * @param {Object} [options]
 * @param {number|null} [options.matchThreshold] — ölçümün renk toleransı
 * @returns {string} boş dize: ölçüm yoksa satır ÜRETİLMEZ
 */
export function maskRowText(counts, { matchThreshold = null } = {}) {
  const matched = Number(counts?.matched);
  if (!Number.isFinite(matched)) return '';
  // Eşik YOKSA (null/undefined/boş) satıra 0.000 yazılmaz: ölçülmemiş bir
  // toleransı "eşik 0" diye bildirmek yanlış bilgi olurdu.
  const known = matchThreshold !== null && matchThreshold !== undefined && matchThreshold !== ''
    && Number.isFinite(Number(matchThreshold));
  const suffix = known ? ` · eşik ${Number(matchThreshold).toFixed(3)}` : '';
  // Şerit yalnız varsa yazılır (haritasız/şeritsiz görüntüde satır şişmesin).
  const strip = Number(counts.strip) > 0 ? ` · şerit ${groupDigits(counts.strip)}` : '';
  return `kaynak maskesi: eşleşen ${groupDigits(matched)} · eşik dışı ${groupDigits(counts.rejected)} · ` +
    `zemin ${groupDigits(counts.background)} (%${Math.round((counts.matchPercent || 0) * 100)} eşleşme)${strip}${suffix}`;
}

/**
 * Maskeyi görüntü kartı boyutunda RGBA önizlemeye indir (blok ÇOĞUNLUK oyu).
 *
 * Kart tuvali görüntüden küçüktür; indirgeme sırasında "ilk pikseli al" gibi bir
 * kısayol ince eşleşmeleri kaybeder. Blok içinde hangi sınıf çoğunluktaysa o
 * renk yazılır; zemin tamamen saydamdır (altındaki görüntü okunur).
 *
 * @param {Uint8Array|ArrayLike<number>} mask — width×height sınıf maskesi
 * @param {Object} options
 * @param {number} options.width — maskenin satır genişliği (görüntü px)
 * @param {number} options.height — maskenin yüksekliği (görüntü px)
 * @param {number} options.outWidth — hedef tuval genişliği (px)
 * @param {number} options.outHeight — hedef tuval yüksekliği (px)
 * @returns {{width:number, height:number, rgba:Uint8ClampedArray}|null}
 */
export function maskPreviewBuffer(mask, { width, height, outWidth, outHeight } = {}) {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  if (!(Array.isArray(mask) || ArrayBuffer.isView(mask)) || mask.length < w * h) return null;
  const ow = Math.max(1, Math.round(Number(outWidth) || 0));
  const oh = Math.max(1, Math.round(Number(outHeight) || 0));

  const rgba = new Uint8ClampedArray(ow * oh * 4);

  for (let oy = 0; oy < oh; oy += 1) {
    const y0 = Math.floor((oy * h) / oh);
    const y1 = Math.max(y0 + 1, Math.floor(((oy + 1) * h) / oh));
    for (let ox = 0; ox < ow; ox += 1) {
      const x0 = Math.floor((ox * w) / ow);
      const x1 = Math.max(x0 + 1, Math.floor(((ox + 1) * w) / ow));

      let matched = 0;
      let rejected = 0;
      let background = 0;
      let other = 0;
      // Blok içinde örnekleme yapılır (pahalı tam tarama yerine): blok başına
      // en çok ~3×3 örnek, çoğunluk kararını taşır.
      const stepY = Math.max(1, Math.floor((y1 - y0) / 3));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 3));
      for (let y = y0; y < y1; y += stepY) {
        const row = y * w;
        for (let x = x0; x < x1; x += stepX) {
          const v = mask[row + x];
          if (v === MASK_MATCHED) matched += 1;
          else if (v === MASK_REJECTED) rejected += 1;
          else if (v === MASK_BACKGROUND) background += 1;
          else other += 1;
        }
      }

      // Çoğunluk oyu: en çok örneklenen sınıf; eşitlikte zemin (yanlış
      // vurgulama yapma — blokta tek tük eşleşme varsa blok boyanmaz).
      let cls = MASK_BACKGROUND;
      if (matched > background && matched > rejected && matched > other) cls = MASK_MATCHED;
      else if (rejected > background && rejected > other) cls = MASK_REJECTED;

      const i = (oy * ow + ox) * 4;
      if (cls === MASK_BACKGROUND) continue; // saydam: görüntü okunur
      const rgb = MASK_COLORS[cls] || [255, 255, 255];
      rgba[i] = rgb[0];
      rgba[i + 1] = rgb[1];
      rgba[i + 2] = rgb[2];
      rgba[i + 3] = MASK_ALPHAS[cls] ?? 130;
    }
  }

  return { width: ow, height: oh, rgba };
}

/** Kaynak maskesi açıklaması (kart notu) — sınıf sözcükleri BURADAN okunur. */
export const MASK_LEGEND = '🟢 LUT eşleşmesi · 🟡 eşik dışı · görünmeyen = zemin';

/** Harita künyesine eklenecek destek notu. */
export const SUPPORT_LEGEND = 'soluk hücre = az ölçüm desteği';

// ── Eşik dışı piksel KÜMELERİ ──
//
// "Bu piksel neden sayılmadı?" sorusunun yanıtı UYDURMA eşikten gelmez: kabul
// metriğinin (`imageProcessor.hsvDist`) kendi bileşenleri kullanılır — ton /
// doygunluk / parlaklık katkılarından hangisi büyükse gerekçe odur ve katkının
// büyüklüğü de sayı olarak yazılır. Küme ekseni ise TON bandıdır (30°/bant):
// operatör "hangi ton, kaç piksel" sorusunu okur.

/** Ton bandı sayısı (her bant 30°). */
export const HUE_BIN_COUNT = 12;

/** Ton adları: yarım açık aralıklar [start, end); kırmızı 345°'den sarar. */
export const HUE_NAMES = Object.freeze([
  Object.freeze([15, 'turuncu']),
  Object.freeze([45, 'sarı']),
  Object.freeze([70, 'yeşil']),
  Object.freeze([160, 'turkuaz']),
  Object.freeze([200, 'mavi']),
  Object.freeze([255, 'mor']),
  Object.freeze([290, 'magenta']),
  Object.freeze([345, 'kırmızı']),
]);

/** Ham HSV tonunu 0..359 aralığına indir (okunamayan ton 0'dır). */
function normaliseHue(hue) {
  const h = Number(hue);
  if (!Number.isFinite(h)) return 0;
  return ((h % 360) + 360) % 360;
}

/**
 * Tonun adı (kaba 8 sektör) — bant etiketleri de BURADAN okur, ikinci bir
 * sözcük listesi yazma.
 * @param {number} hue 0..360
 * @returns {string}
 */
export function hueName(hue) {
  const h = normaliseHue(hue);
  for (let i = 0; i < HUE_NAMES.length - 1; i += 1) {
    const [start, name] = HUE_NAMES[i];
    const next = HUE_NAMES[i + 1][0];
    if (h >= start && h < next) return name;
  }
  return 'kırmızı'; // 345°..360° ya da 0..15°
}

/**
 * Tonun hangi banda düştüğü (0..HUE_BIN_COUNT-1).
 *
 * Bantlar -15°'den başlar (`[−15, +15) → 0. bant`), yani her bandın MERKEZİ 30°
 * katıdır (0°, 30°, …). Merkezler ad sektörlerinin kenarına düşmediği için bant
 * etiketi kararlıdır (255° gibi sınır tonları "mavi/mor" arasında kararsız
 * kalmaz); adı yine tek kaynak `hueName` söyler.
 */
export function hueBinIndex(hue) {
  const h = normaliseHue(hue);
  const bin = Math.floor(((h + 180 / HUE_BIN_COUNT) % 360) / (360 / HUE_BIN_COUNT));
  return Math.max(0, Math.min(HUE_BIN_COUNT - 1, bin));
}

/** Bandın merkez tonu (etiket ve ton adı buradan türetilir; 0° = kırmızı). */
export function hueBinCenter(bin) {
  const b = Math.max(0, Math.min(HUE_BIN_COUNT - 1, Math.round(Number(bin) || 0)));
  return b * (360 / HUE_BIN_COUNT) % 360;
}

/**
 * İki katkının birlikte yazılması için göreli eşik: ikinci eksen birincinin
 * en az üçte biri ise o da söylenir (yalnız METİN uzunluğu kuralı — sınıflama
 * ve sıralama etkilenmez).
 */
export const CAUSE_SECOND_RATIO = 1 / 3;

/**
 * Eşik dışı piksel toplayıcısı — sınıflama TARAMA sırasında bir kez yapılır
 * (`extractMagneticGrid`), yorum burada okunur. Ton bandı dışında taşınan alanlar
 * hep TOPLAM (ortalama küme kurulurken alınır) — piksel başına nesne üretilmez.
 * @returns {Object}
 */
export function createRejectedProfile() {
  const zero = () => new Float64Array(HUE_BIN_COUNT);
  return {
    counts: zero(),
    dist: zero(),
    // Kabul metriğinin bileşenleri (ton/doygunluk/parlaklık) ve işaretli
    // sapmalar — gerekçe buradan, uydurma eşik olmadan çıkar.
    wHue: zero(),
    wSat: zero(),
    wVal: zero(),
    dHue: zero(),
    dSat: zero(),
    dVal: zero(),
    total: 0,
    // En yakın LUT rengi verilmemiş piksel sayısı: gerekçe yazılamayanlar.
    unclassified: 0,
  };
}

/**
 * Bir eşik dışı pikseli TON bandına yaz (gerekçe alanları verilirse toplanır).
 * @param {Object} profile — `createRejectedProfile` çıktısı
 * @param {{h?:number,s?:number,v?:number,dist?:number,parts?:Object}} sample
 *   `parts`: kabul metriğinin bileşenleri ({hue,sat,val} katkı + {dh,ds,dv} sapma)
 * @returns {number} yazıldığı bandın indeksi (−1: profil yok)
 */
export function addRejectedPixel(profile, sample = {}) {
  if (!profile) return -1;
  const bin = hueBinIndex(sample.h);
  profile.counts[bin] += 1;
  profile.total = (Number(profile.total) || 0) + 1;
  const dist = Number(sample.dist);
  if (Number.isFinite(dist)) profile.dist[bin] += dist;
  const parts = sample.parts;
  if (!parts) {
    profile.unclassified += 1;
    return bin;
  }
  profile.wHue[bin] += Math.max(0, Number(parts.hue) || 0);
  profile.wSat[bin] += Math.max(0, Number(parts.sat) || 0);
  profile.wVal[bin] += Math.max(0, Number(parts.val) || 0);
  profile.dHue[bin] += Math.abs(Number(parts.dh) || 0);
  profile.dSat[bin] += Number(parts.ds) || 0;
  profile.dVal[bin] += Number(parts.dv) || 0;
  return bin;
}

/** Katkı → gerekçe sözcüğü (ölçülen sayı da yazılır; sözcük listesi tek yer). */
function causeFor(axis, meanDh, meanDs, meanDv) {
  if (axis === 'val') return `${Math.abs(meanDv).toFixed(2)} ${meanDv < 0 ? 'koyu' : 'parlak'}`;
  if (axis === 'sat') return `${Math.abs(meanDs).toFixed(2)} ${meanDs < 0 ? 'soluk' : 'canlı'}`;
  return `${Math.round(meanDh)}° komşu ton`;
}

/**
 * Kümeleri büyükten küçüğe sırala (en sık neden ilk sıradadır). Her küme ton
 * adını, sayısını, payını ve ÖLÇÜLEN gerekçesini taşır.
 * @param {Object} profile
 * @param {Object} [options]
 * @param {number} [options.limit=3]
 * @returns {Array<{bin:number,name:string,hueCenter:number,count:number,share:number,meanDist:number,causes:Array<{axis:string,weight:number,text:string}>,causeText:string}>}
 */
export function rejectedClusters(profile, { limit = 3 } = {}) {
  const p = profile;
  const total = Number(p?.total) || 0;
  if (!p || total <= 0) return [];
  const out = [];
  for (let bin = 0; bin < HUE_BIN_COUNT; bin += 1) {
    const count = Number(p.counts?.[bin]) || 0;
    if (count <= 0) continue;
    const center = hueBinCenter(bin);
    const mean = (arr, scale = 1) => (Number(arr?.[bin]) || 0) / (count * scale);
    const meanDh = mean(p.dHue);
    const meanDs = mean(p.dSat);
    const meanDv = mean(p.dVal);
    const causes = [
      { axis: 'val', weight: mean(p.wVal), text: causeFor('val', meanDh, meanDs, meanDv) },
      { axis: 'sat', weight: mean(p.wSat), text: causeFor('sat', meanDh, meanDs, meanDv) },
      { axis: 'hue', weight: mean(p.wHue), text: causeFor('hue', meanDh, meanDs, meanDv) },
    ].sort((a, b) => b.weight - a.weight);
    const spoken = causes[0].weight > 0
      ? causes.filter((c, i) => i === 0 || c.weight >= causes[0].weight * CAUSE_SECOND_RATIO)
      : [];
    out.push({
      bin,
      name: hueName(center),
      hueCenter: center,
      count,
      share: count / total,
      meanDist: mean(p.dist),
      causes,
      causeText: spoken.map((c) => c.text).join(' · '),
    });
  }
  out.sort((a, b) => b.count - a.count || a.bin - b.bin);
  const max = Math.max(1, Math.floor(Number(limit)) || 3);
  return out.slice(0, max);
}

/**
 * Kartın ikinci satırı: eşik dışı piksellerin TON kümeleri ve en sık neden.
 * Küme ve gerekçe ölçümden gelir; eşik dışı piksel yoksa satır ÜRETİLMEZ
 * (uydurma gerekçe yazılmaz).
 * @param {Object} profile — `createRejectedProfile` çıktısı
 * @param {Object} [options]
 * @param {number} [options.limit=3]
 * @returns {string}
 */
export function rejectedReasonText(profile, { limit = 3 } = {}) {
  const clusters = rejectedClusters(profile, { limit });
  if (clusters.length === 0) return '';
  const parts = clusters.map((c) => {
    const head = `${c.name} ${groupDigits(c.count)} px (%${Math.round(c.share * 100)})`;
    return c.causeText ? `${head} · ${c.causeText}` : head;
  });
  return `eşik dışı kümeleri (en sık neden →): ${parts.join(' · ')}`;
}
