/**
 * dataGrid.js — VERİ-YERLİSİ ızgara (saf + testli).
 *
 * Hibritin 2D haritası ve 3B yüzeyi hücre KİMLİĞİYLE (gx/gy) çizilir; bugüne
 * kadar bu hücreleri yalnız ELIC görüntüsünden `extractMagneticGrid` üretiyordu
 * (bkz. imageProcessor.js). Bu modül AYNI sözleşmeyi ÖLÇÜM NOKTALARINDAN üretir
 * (cihaz akışı ya da CSV), böylece görüntü olmadan da 2D harita + 3B yüzey
 * çizilebilir. İkinci bir eşleme yazılmaz: hücre merkezi `(gx + 0.5) / gridRes`
 * ve `densifyGrid` indeksi `gy * res + gx` — görüntü yoluyla birebir aynı.
 *
 * Kurallar (hepsi testle kilitli):
 *  - Hücreler METRAJ ÇERÇEVESİ üzerinde indekslenir. Veri çerçeveden küçükse
 *    ORTALANIR (gerilmez); çerçeve dışına düşen nokta sayılır ve yazılır.
 *  - Hücre başına birden çok nokta: ORTALAMA, `pointCount` = ölçüm sayısı
 *    (ısı katmanının "destek" girdisi: `sourceMask.supportCount`).
 *  - Ölçüm olmayan hücre diziye GİRMEZ (delik) — enterpolasyon/uydurma yok.
 *  - Manyetik değer ölçülen değerdir (|B|); birimi nT kabul edilir, gösterim
 *    aralığı yine `robustDisplayRange` ile VERİDEN seçilir.
 */

import { normaliseFrame } from "./frameScale.js";

/** Hücre sayısı alt sınırı: daha azında yüzey/derinlik komşuluğu anlamsız. */
export const DATA_GRID_MIN_RES = 12;
/** Hücre sayısı üst sınırı: ölçüm seyrekken delik oranı patlamasın. */
export const DATA_GRID_MAX_RES = 96;
/** Ölçüm sıklığı okunamadığında kullanılan ızgara (uydurma sıklık yok). */
export const DATA_GRID_DEFAULT_RES = 48;

/** Koordinat yuvarlama adımı (m): aynı ölçüm hattı tek değer sayılır. */
const SPACING_ROUND_M = 0.01;

/**
 * Noktaları doğrula/normalize et. Eksik/bozuk nokta SESSİZCE düşmez: çağıran
 * `stats.points` ile `points` farkını görebilir (burada yalnız geçerli liste).
 * @param {Array<{x:number,y:number,magnetic?:number,nT?:number}>} points
 * @returns {Array<{x:number,y:number,magnetic:number}>}
 */
export function normaliseDataPoints(points) {
  return (Array.isArray(points) ? points : [])
    .map((p) => {
      const mag = Array.isArray(p?.mag) && p.mag.length >= 3
        && p.mag.slice(0, 3).every((v) => Number.isFinite(Number(v)))
        ? p.mag.slice(0, 3).map(Number)
        : null;
      return {
        x: Number(p?.x),
        y: Number(p?.y),
        magnetic: Number(p?.magnetic ?? p?.nT),
        // bx/by/bz KORUNUR: boşluk kenarı bu vektörün komşu hücreler arası
        // değişiminden çıkar. Yoksa alan eklenmez (sıfır uydurulmaz).
        ...(mag ? { mag } : {}),
      };
    })
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.magnetic));
}

/**
 * Ölçüm sınırları (metre). Nokta yoksa `null` — sınır uydurulmaz.
 * @param {Array} points
 * @returns {{xMin:number,xMax:number,yMin:number,yMax:number}|null}
 */
export function dataPointBounds(points) {
  // Sınır YALNIZ konumdan ölçülür: manyetik değeri okunamayan nokta da
  // çerçeve önerisinde yer alır (sayı uydurulmaz, konum gerçektir).
  const list = (Array.isArray(points) ? points : [])
    .map((p) => ({ x: Number(p?.x), y: Number(p?.y) }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (list.length === 0) return null;
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const p of list) {
    if (p.x < xMin) xMin = p.x;
    if (p.x > xMax) xMax = p.x;
    if (p.y < yMin) yMin = p.y;
    if (p.y > yMax) yMax = p.y;
  }
  return { xMin, xMax, yMin, yMax };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** Tek eksende ardışık ölçüm aralıklarının medyanı (m). */
function axisSpacing(values) {
  const unique = [...new Set(values.map((v) => Math.round(v / SPACING_ROUND_M) * SPACING_ROUND_M))]
    .sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < unique.length; i += 1) {
    const gap = unique[i] - unique[i - 1];
    if (gap > SPACING_ROUND_M / 2) gaps.push(gap);
  }
  return gaps.length > 0 ? median(gaps) : null;
}

/**
 * Ölçüm sıklığı (m): iki eksenin ardışık aralık medyanlarından KÜÇÜK olanı.
 * Düzenli ızgaranın en sık ekseni hücre boyunu belirler; okunamazsa `null`.
 * @param {Array} points
 * @returns {number|null}
 */
export function estimateSpacingM(points) {
  const list = normaliseDataPoints(points);
  if (list.length < 2) return null;
  const spacings = [axisSpacing(list.map((p) => p.x)), axisSpacing(list.map((p) => p.y))]
    .filter((v) => Number.isFinite(v) && v > 0);
  return spacings.length > 0 ? Math.min(...spacings) : null;
}

/**
 * Ölçüm sıklığından ızgara çözünürlüğü: hücre ≈ bir ölçüm aralığı. Sabit 64
 * kullanmak 1 m'lik saha taramasında hücrelerin %97'sini delik bırakıyordu.
 * Sıklık okunamazsa varsayılan döner (iddia yok).
 * @param {{points?:Array, frame?:Object}} [options]
 * @returns {number}
 */
export function suggestDataGridRes({ points = [], frame = null } = {}) {
  const spacing = estimateSpacingM(points);
  if (!spacing) return DATA_GRID_DEFAULT_RES;
  const { widthM, lengthM } = normaliseFrame(frame, { fallbackM: 30 });
  const res = Math.round(Math.max(widthM, lengthM) / spacing);
  if (!Number.isFinite(res) || res <= 0) return DATA_GRID_DEFAULT_RES;
  return Math.max(DATA_GRID_MIN_RES, Math.min(DATA_GRID_MAX_RES, res));
}

/**
 * Ölçüm noktalarını hibrit hücre ızgarasına indirge.
 *
 * @param {{points?:Array, frame?:Object, gridRes?:number}} [options]
 *   `gridRes` verilmezse ölçüm sıklığından türetilir (`suggestDataGridRes`).
 * @returns {{cells:Array, gridRes:number, frame:{widthM:number,lengthM:number},
 *   stats:{points:number, used:number, outside:number, filled:number, total:number,
 *   fillRatio:number, gridRes:number, cellWidthM:number, cellLengthM:number,
 *   spacingM:number|null, maxSupport:number, bounds:Object|null}}}
 */
export function buildDataGrid({ points = [], frame = null, gridRes = 0, origin = null } = {}) {
  const list = normaliseDataPoints(points);
  const resolvedFrame = normaliseFrame(frame, { fallbackM: 30 });
  const bounds = dataPointBounds(list);
  const wanted = Number(gridRes);
  const res = Number.isFinite(wanted) && wanted > 0
    ? Math.max(1, Math.round(wanted))
    : suggestDataGridRes({ points: list, frame: resolvedFrame });
  const spacingM = estimateSpacingM(list);

  const stats = {
    points: list.length,
    used: 0,
    outside: 0,
    filled: 0,
    total: res * res,
    fillRatio: 0,
    gridRes: res,
    cellWidthM: resolvedFrame.widthM / res,
    cellLengthM: resolvedFrame.lengthM / res,
    spacingM,
    maxSupport: 0,
    bounds,
    // Verinin çerçeveye YERLEŞTİRİLDİĞİ origin (m): 1 m = 1 m, veri gerilmez.
    // Çağıranlar (canlı "güncel konum" işareti) metre → hücre uzayı çevrimini
    // buradan okur; ikinci bir yerleştirme kuralı yazılmaz.
    origin: null,
  };

  if (list.length === 0 || !bounds) {
    return { cells: [], gridRes: res, frame: resolvedFrame, stats };
  }

  // Veri çerçeveye ORTALANIR: sınırların merkezi çerçevenin merkezine oturur,
  // veri gerilmez. (Görüntü grid'inde harita çerçeveyi zaten doldurur.)
  //
  // CANLI KAFES: çağıran `origin` verirse veri ORTALANMAZ — hücre tabanı sabit
  // kalır (`liveGridPlan`). Ortalama her turda veri merkezini izlediği için
  // canlı akışta taban kayıyor, aynı yer başka hücreye düşüyordu (ölçüldü:
  // tespitler turdan tura 1,85–2,11 m kayıyordu). `origin` verilmezse eski
  // davranış AYNEN: HİBRİT/CSV/görüntü yolları değişmez.
  const anchorX = Number(origin?.x);
  const anchorY = Number(origin?.y);
  const anchored = Number.isFinite(anchorX) && Number.isFinite(anchorY);
  const centerX = (bounds.xMin + bounds.xMax) / 2;
  const centerY = (bounds.yMin + bounds.yMax) / 2;
  const originX = anchored ? anchorX : centerX - resolvedFrame.widthM / 2;
  const originY = anchored ? anchorY : centerY - resolvedFrame.lengthM / 2;
  stats.origin = { x: originX, y: originY };

  const sums = new Float64Array(res * res);
  const counts = new Int32Array(res * res);
  // VEKTÖR ORTALAMASI: bx/by/bz aynı hücrede toplanır; kenar tespiti hücre
  // vektörünü okur. Vektörü olmayan noktalar ortalamaya girmez.
  const sumBx = new Float64Array(res * res);
  const sumBy = new Float64Array(res * res);
  const sumBz = new Float64Array(res * res);
  const vectorCounts = new Int32Array(res * res);

  for (const point of list) {
    const fx = (point.x - originX) / resolvedFrame.widthM;
    const fy = (point.y - originY) / resolvedFrame.lengthM;
    if (!(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) {
      stats.outside += 1;
      continue;
    }
    const gx = Math.min(res - 1, Math.max(0, Math.floor(fx * res)));
    const gy = Math.min(res - 1, Math.max(0, Math.floor(fy * res)));
    const index = gy * res + gx;
    sums[index] += point.magnetic;
    counts[index] += 1;
    if (Array.isArray(point.mag)) {
      sumBx[index] += point.mag[0];
      sumBy[index] += point.mag[1];
      sumBz[index] += point.mag[2];
      vectorCounts[index] += 1;
    }
    stats.used += 1;
  }

  const cells = [];
  for (let gy = 0; gy < res; gy += 1) {
    for (let gx = 0; gx < res; gx += 1) {
      const index = gy * res + gx;
      const count = counts[index];
      if (count === 0) continue; // delik: hücre üretilmez
      const value = sums[index] / count;
      const vectorCount = vectorCounts[index];
      cells.push({
        gx,
        gy,
        // Hücre MERKEZİ (görüntü grid'iyle aynı sözleşme; yüzey + yapı aynı yer).
        x: (gx + 0.5) / res,
        y: (gy + 0.5) / res,
        nT: value,
        magnetic: value,
        ...(vectorCount > 0
          ? { mag: [sumBx[index] / vectorCount, sumBy[index] / vectorCount, sumBz[index] / vectorCount] }
          : {}),
        source: "data",
        // Kaynak kimliği: ısı katmanının tarama deseni + kaynak dökümü bunu okur.
        sources: ["data"],
        // Ölçüm sayısı → destek (ısı katmanı). Uydurma ağırlık yok.
        pointCount: count,
      });
      stats.filled += 1;
      if (count > stats.maxSupport) stats.maxSupport = count;
    }
  }

  stats.fillRatio = stats.total > 0 ? stats.filled / stats.total : 0;
  return { cells, gridRes: res, frame: resolvedFrame, stats };
}

/**
 * GÖRÜNTü hücrelerini VERİ ızgarasının çerçevesine birleştir.
 *
 * Veri-yerlisi ızgara METRAJ ÇERÇEVESİ'ne oturur (veri küçükse ortalanır,
 * gerilmez). Görüntü grid'i de aynı hücre uzayına yerleştirilir: hücre
 * ORTASI, veri sınırlarının merkezi çerçevenin merkezine gelecek şekilde
 * hesaplanır (`buildDataGrid` ile AYNI origin) — ikinci bir yerleştirme kuralı
 * yok. Aynı hücreye düşen iki kaynak AĞIRLIKLI ortalamayla birleşir; yalnız
 * bir kaynağın ölçümü varsa o değer korunur (uydurma değer üretilmez).
 *
 * Çıktı hücreleri görüntü grid'iyle AYNI sözleşmeyi taşır (`gx/gy` + merkez
 * `(gx+0.5)/res` + `magnetic/nT`); böylece `densifyGrid`, 2D harita, yüzey,
 * derinlik ve yapı tespiti DEĞİŞMEDEN çalışır. Kaynak kimliği `sources`
 * dizisidir: `['data']`, `['image']` ya da ikisi (füzyon).
 *
 * @param {{dataGrid?:Object, imagePoints?:Array, dataWeight?:number, imageWeight?:number}} input
 *   `imagePoints`: VERİ metre uzayına hizalanmış görüntü hücreleri
 *   `{x,y,magnetic,support}` (support = eşleşen piksel sayısı)
 * @returns {{cells:Array, stats:Object}} — `stats` sayıları ÖLÇÜLEN birleşimdir
 */
export function mergeImageIntoDataGrid({
  dataGrid = null,
  imagePoints = [],
  dataWeight = 0.7,
  imageWeight = 0.3,
} = {}) {
  const base = dataGrid || {};
  const baseCells = Array.isArray(base.cells) ? base.cells : [];
  const frame = normaliseFrame(base.frame, { fallbackM: 30 });
  const res = Math.max(1, Math.round(Number(base.gridRes) || 0));
  const bounds = base.stats?.bounds || null;
  const emptyStats = {
    filledCells: baseCells.length,
    dataOnlyCells: baseCells.length,
    bothCells: 0,
    imageOnlyCells: 0,
    imageCells: 0,
    outside: 0,
    gridRes: res,
  };
  if (!bounds || !Array.isArray(imagePoints) || imagePoints.length === 0) {
    return { cells: baseCells, stats: emptyStats };
  }

  const totalWeight = Number(dataWeight) + Number(imageWeight);
  const dataW = totalWeight > 0 ? Number(dataWeight) / totalWeight : 1;
  const imageW = totalWeight > 0 ? Number(imageWeight) / totalWeight : 0;

  // Veri hücreleri: indeks → hücre (origin `buildDataGrid` ile aynı).
  const originX = (bounds.xMin + bounds.xMax) / 2 - frame.widthM / 2;
  const originY = (bounds.yMin + bounds.yMax) / 2 - frame.lengthM / 2;
  const byIndex = new Map();
  for (const cell of baseCells) byIndex.set(cell.gy * res + cell.gx, cell);

  // Görüntü hücreleri: hedefhücre başına örnek ağırlıklı toplam.
  const imgSum = new Float64Array(res * res);
  const imgWeight = new Float64Array(res * res);
  let outside = 0;
  for (const point of imagePoints) {
    const value = Number(point?.magnetic ?? point?.nT);
    const x = Number(point?.x);
    const y = Number(point?.y);
    if (!Number.isFinite(value) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const fx = (x - originX) / frame.widthM;
    const fy = (y - originY) / frame.lengthM;
    if (!(fx >= 0 && fx < 1 && fy >= 0 && fy < 1)) {
      outside += 1;
      continue;
    }
    const gx = Math.min(res - 1, Math.max(0, Math.floor(fx * res)));
    const gy = Math.min(res - 1, Math.max(0, Math.floor(fy * res)));
    const index = gy * res + gx;
    const support = Math.max(0, Number(point?.support) || 1);
    imgSum[index] += value * support;
    imgWeight[index] += support;
  }

  const cells = [];
  let bothCells = 0;
  let imageOnlyCells = 0;
  let dataOnlyCells = 0;
  for (let gy = 0; gy < res; gy += 1) {
    for (let gx = 0; gx < res; gx += 1) {
      const index = gy * res + gx;
      const dataCell = byIndex.get(index) || null;
      const imgSamples = imgWeight[index];
      const hasImage = imgSamples > 0;
      if (!hasImage) {
        if (dataCell) {
          dataOnlyCells += 1;
          cells.push(dataCell);
        }
        continue;
      }
      const imageValue = imgSum[index] / imgSamples;
      const x = (gx + 0.5) / res;
      const y = (gy + 0.5) / res;
      if (dataCell) {
        bothCells += 1;
        const dataValue = Number(dataCell.magnetic ?? dataCell.nT);
        const fused = Number.isFinite(dataValue)
          ? dataValue * dataW + imageValue * imageW
          : imageValue;
        cells.push({
          ...dataCell,
          gx,
          gy,
          x,
          y,
          nT: fused,
          magnetic: fused,
          // İki kaynak: ısı haritası deseni ve kaynak dökümü bunu okur.
          sources: ['data', 'image'],
          // DESTEK = ÖLÇÜM sayısı (görüntü örnek sayısı ayrı alanda durur):
          // ısı katmanı "kaç nokta bu hücreyi besledi" sorusunu yanıtlar.
          imageSamples: imgSamples,
        });
      } else {
        imageOnlyCells += 1;
        cells.push({
          gx,
          gy,
          x,
          y,
          nT: imageValue,
          magnetic: imageValue,
          source: 'image',
          sources: ['image'],
          pixelCount: imgSamples,
        });
      }
    }
  }

  return {
    cells,
    stats: {
      filledCells: cells.length,
      dataOnlyCells,
      bothCells,
      imageOnlyCells,
      imageCells: bothCells + imageOnlyCells,
      outside,
      gridRes: res,
    },
  };
}

/**
 * Operatöre veri ızgarasının ne olduğunu söyleyen TEK metin (panel kopyası yok).
 * Ölçüm yoksa sayı uydurulmaz.
 * @param {Object} stats — `buildDataGrid` çıktısı
 * @param {{sourceLabel?:string}} [options]
 * @returns {string}
 */
export function dataGridNoteText(stats, { sourceLabel = "veri" } = {}) {
  const points = Number(stats?.points) || 0;
  if (points <= 0) return `${sourceLabel} yok — 2D harita üretilemez`;
  const filled = Number(stats?.filled) || 0;
  const percent = Math.round((Number(stats?.fillRatio) || 0) * 100);
  const cellW = Number(stats?.cellWidthM);
  const cellL = Number(stats?.cellLengthM);
  const cellText = Number.isFinite(cellW) && Number.isFinite(cellL)
    ? `hücre ${cellW.toFixed(2)} × ${cellL.toFixed(2)} m`
    : "";
  const parts = [`${points} nokta → ${filled} dolu hücre (%${percent})`, cellText].filter(Boolean);
  const outside = Number(stats?.outside) || 0;
  if (outside > 0) parts.push(`${outside} nokta çerçeve dışında — çerçeveyi büyütün`);
  if (filled === 1) parts.push("tek hücre — yüzey için en az 2×2 ölçüm gerekir");
  return parts.join(" · ");
}
