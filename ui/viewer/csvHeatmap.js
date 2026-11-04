/**
 * CSV Heatmap — 16K+ satır veriyi grid'e binning + 2D manyetik harita canvas.
 *
 * Ham CSV noktaları belirli bir grid boyutuna dağıtılır,
 * hücre başına ortalama manyetik değer hesaplanır.
 * Sonuç: hem 2D canvas önizleme hem de 3D overlay için binned grid.
 */

import { formatDepthUnit } from "./depthDisplay.js";
import { structureBadgeText } from "./structureLabel.js";
import { MAG_UNIT_LABEL } from "../device/magUnit.js";

const DEFAULT_GRID_SIZE = 128;

/**
 * Ham CSV noktalarını grid'e binning yapar.
 * Hücre başına ortalama manyetik değer ve nokta sayısı döner.
 *
 * @param {Array} points - CsvDataPoint[] (x, y, magnetic)
 * @param {Object} bounds - { xMin, xMax, yMin, yMax }
 * @param {number} gridW - Grid genişliği (piksel/sütun)
 * @param {number} gridH - Grid yüksekliği (piksel/satır)
 * @returns {{ grid: Float32Array, counts: Uint32Array, gridW: number, gridH: number }}
 */
export function binCsvToGrid(points, bounds, gridW, gridH) {
  gridW = gridW || DEFAULT_GRID_SIZE;
  gridH = gridH || DEFAULT_GRID_SIZE;

  const { xMin, xMax, yMin, yMax } = bounds;
  const xRange = (xMax - xMin) || 1;
  const yRange = (yMax - yMin) || 1;

  const n = gridW * gridH;
  const grid = new Float32Array(n);      // ortalama manyetik
  const sums = new Float64Array(n);       // toplam (ortalama için)
  const counts = new Uint32Array(n);      // hücre başına nokta sayısı

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const gx = Math.round(((p.x - xMin) / xRange) * (gridW - 1));
    const gy = Math.round(((p.y - yMin) / yRange) * (gridH - 1));

    if (gx < 0 || gy < 0 || gx >= gridW || gy >= gridH) continue;

    const idx = gy * gridW + gx;
    sums[idx] += (p.anomaly ?? p.magnetic);
    counts[idx]++;
  }

  // Ortalama hesapla
  for (let i = 0; i < n; i++) {
    grid[i] = counts[i] > 0 ? sums[i] / counts[i] : 0;
  }

  return { grid, counts, gridW, gridH };
}

/**
 * Binned grid'i manyetik harita canvas'a çizer.
 * Renk şeması: mavi (negatif) → yeşil (nötr) → kırmızı (pozitif)
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Float32Array} grid
 * @param {Uint32Array} counts
 * @param {number} gridW
 * @param {number} gridH
 * @param {Object} opts - { magneticMin, magneticMax, low, high, scaleUp }
 */
/**
 * Piksel → ızgara hücresi eşlemesi (TEK kaynak: çizim ve ipucu aynı kuralı okur).
 *
 * `viewFrac` yakınlaştırma penceresidir (`{x0,x1,y0,y1}` 0..1 oranı,
 * `heatmapZoom.heatmapViewFractions`); verilmezse tüm ızgara okunur. Tuvalin
 * kendisi büyümez — yakınlaştırma gördüğümüz hücre aralığını daraltır.
 *
 * @param {number} x çizim x'i (CSS px, 0..displayW)
 * @param {number} y çizim y'i (CSS px, 0..displayH)
 * @param {number} displayW
 * @param {number} displayH
 * @param {{x0:number,x1:number,y0:number,y1:number}|null} viewFrac
 * @param {number} gridW
 * @param {number} gridH
 * @returns {{gx:number, gy:number, fx:number, fy:number}} hücre + veri oranı
 */
/**
 * Piksel → hücre, KIRPILMADAN. Küçültmede (pencere çerçeveden geniş) kenar
 * pikselleri ızgara DIŞINA düşer; çizim bu değerleri "boş" sayar, ipucu ise
 * kırpılmış `heatmapPixelToGrid`i kullanır.
 */
export function heatmapPixelToGridRaw(x, y, displayW, displayH, viewFrac, gridW, gridH) {
  const vf = viewFrac || { x0: 0, x1: 1, y0: 0, y1: 1 };
  const fx = vf.x0 + (x / Math.max(1, displayW)) * (vf.x1 - vf.x0);
  const fy = vf.y0 + (y / Math.max(1, displayH)) * (vf.y1 - vf.y0);
  return { gx: Math.floor(fx * gridW), gy: Math.floor(fy * gridH), fx, fy };
}

export function heatmapPixelToGrid(x, y, displayW, displayH, viewFrac, gridW, gridH) {
  const raw = heatmapPixelToGridRaw(x, y, displayW, displayH, viewFrac, gridW, gridH);
  return {
    gx: Math.min(gridW - 1, Math.max(0, raw.gx)),
    gy: Math.min(gridH - 1, Math.max(0, raw.gy)),
    fx: raw.fx,
    fy: raw.fy,
  };
}

export function renderHeatmapCanvas(canvas, grid, counts, gridW, gridH, opts = {}) {
  if (!canvas || !grid) return null;

  // Çizim uzayı = canvas'ın EKRANDAKİ CSS kutusu.
  // Önce 300×195 çizip CSS ile %100'e germek etiketleri de büyütüyordu
  // (14 px yazı ~23 px görünüyor, kutular üst üste biniyordu).
  // Bitmap dpr ile ölçeklenir, yazı/çizgi kalınlıkları CSS px kalır.
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const displayW = Math.max(1, Math.round(opts.displayWidth || canvas.clientWidth || Math.max(gridW, 300)));
  const displayH = Math.max(1, Math.round(opts.displayHeight || Math.round(displayW * 0.65)));
  canvas.width = Math.round(displayW * dpr);
  canvas.height = Math.round(displayH * dpr);
  canvas.style.width = `${displayW}px`;
  canvas.style.height = `${displayH}px`;
  canvas.style.imageRendering = 'auto';

  const ctx = canvas.getContext('2d');
  const imageData = ctx.createImageData(displayW, displayH);
  const pixels = imageData.data;

  // Manyetik aralık
  let mMin = opts.magneticMin;
  let mMax = opts.magneticMax;
  if (mMin === undefined || mMax === undefined) {
    mMin = Infinity; mMax = -Infinity;
    for (let i = 0; i < grid.length; i++) {
      if (counts[i] > 0) {
        if (grid[i] < mMin) mMin = grid[i];
        if (grid[i] > mMax) mMax = grid[i];
      }
    }
    if (mMin === Infinity) { mMin = -100; mMax = 100; }
  }


  // Yakınlaştırma penceresi (0..1 oranı). Sütun/satır eşlemesi döngüden ÖNCE
  // bir kez hesaplanır — piksel başına yeniden hesap yok.
  const viewFrac = opts.view || null;
  const cols = new Int32Array(displayW);
  for (let x = 0; x < displayW; x++) {
    cols[x] = heatmapPixelToGridRaw(x, 0, displayW, displayH, viewFrac, gridW, gridH).gx;
  }
  const rows = new Int32Array(displayH);
  for (let y = 0; y < displayH; y++) {
    rows[y] = heatmapPixelToGridRaw(0, y, displayW, displayH, viewFrac, gridW, gridH).gy;
  }

  for (let y = 0; y < displayH; y++) {
    const gy = rows[y];
    for (let x = 0; x < displayW; x++) {
      const gx = cols[x];
      const pixIdx = (y * displayW + x) * 4;

      // KÜÇÜLTMEDE (pencere < 1×) ızgara tuvalin ORTASINA çizilir; kenarda
      // gx/gy ızgara dışına düşer. Sınır kontrolü olmadan `gy * gridW + gx`
      // komşu SATIRIN hücresini okur ve marjlara yanlış renk şeritleri basardı.
      if (gx < 0 || gy < 0 || gx >= gridW || gy >= gridH) {
        pixels[pixIdx] = 8;
        pixels[pixIdx + 1] = 12;
        pixels[pixIdx + 2] = 18;
        pixels[pixIdx + 3] = 255;
        continue;
      }

      const idx = gy * gridW + gx;
      if (counts[idx] === 0) {
        // Boş hücre: koyu arka plan
        pixels[pixIdx] = 8;
        pixels[pixIdx + 1] = 12;
        pixels[pixIdx + 2] = 18;
        pixels[pixIdx + 3] = 255;
        continue;
      }

      const val = grid[idx];
      const color = valueToPaletteColor(val, mMin, mMax, opts.palette);
      pixels[pixIdx] = color[0];
      pixels[pixIdx + 1] = color[1];
      pixels[pixIdx + 2] = color[2];
      pixels[pixIdx + 3] = 255;
    }
  }

  // Bitmap'i ayrı tuvalde kur, dpr ile ölçekleyerek bas — sonrasında tüm
  // üst katmanlar (kontur, yapılar, etiketler) CSS px uzayında çizilir.
  const bitmap = makeBitmapCanvas(displayW, displayH);
  bitmap.getContext('2d').putImageData(imageData, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, displayW, displayH);
  ctx.drawImage(bitmap, 0, 0, displayW, displayH);
  ctx.imageSmoothingEnabled = true;

  // Eşik konturu — yalnızca istenirse (cihaz eşik görünümü)
  if (opts.thresholdContour && opts.high !== undefined) {
    drawThresholdOverlay(ctx, grid, counts, gridW, gridH, displayW, displayH, opts.high);
  }

  return { displayW, displayH, dpr, viewFrac };
}

/** Bitmap için çevrimdışı tuval (OffscreenCanvas varsa onu kullan). */
function makeBitmapCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Eşik üstü bölgelerin hücre kenarı konturlarını hesaplar (saf, canvas'sız).
 * `mask[i]` dolu hücrelerin, maskesiz komşuya (veya ızgara kenarına) bakan
 * kenarları segment olarak döner. Uydurma kontur üretilmez: yalnızca gerçekten
 * eşiği aşan hücrelerin çevresi çizilir.
 *
 * @param {Uint8Array|boolean[]} mask gridW * gridH boyutunda bölge maskesi
 * @returns {Array<[number, number, number, number]>} [x0, y0, x1, y1] — ızgara birimi
 */
export function computeContourSegments(mask, gridW, gridH) {
  const segments = [];
  const on = (x, y) => x >= 0 && y >= 0 && x < gridW && y < gridH && !!mask[y * gridW + x];
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) segments.push([x, y, x + 1, y]);
      if (!on(x, y + 1)) segments.push([x, y + 1, x + 1, y + 1]);
      if (!on(x - 1, y)) segments.push([x, y, x, y + 1]);
      if (!on(x + 1, y)) segments.push([x + 1, y, x + 1, y + 1]);
    }
  }
  return segments;
}

/**
 * Cihaz eşik görünümü: eşik üstü bölgenin çevresine net kontur çizer.
 * İki geçiş — koyu gölge + beyaz çekirdek — her zemin renginde okunur.
 */
function drawThresholdOverlay(ctx, grid, counts, gridW, gridH, displayW, displayH, high) {
  const mask = new Uint8Array(gridW * gridH);
  for (let i = 0; i < mask.length; i++) {
    mask[i] = counts[i] > 0 && grid[i] > high ? 1 : 0;
  }
  const segments = computeContourSegments(mask, gridW, gridH);
  if (!segments.length) return;
  const sx = displayW / gridW;
  const sy = displayH / gridH;
  const stroke = (color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash([]);
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of segments) {
      ctx.moveTo(x0 * sx, y0 * sy);
      ctx.lineTo(x1 * sx, y1 * sy);
    }
    ctx.stroke();
  };
  stroke('rgba(10, 14, 20, 0.85)', 3);
  stroke('rgba(255, 255, 255, 0.95)', 1.5);
}

// Jet colormap durakları — Proton ELIC uyumlu: Mavi → Cyan → Yeşil → Sarı → Kırmızı
const JET_STOPS = [
  { t: 0.00, r: 0, g: 0, b: 128 },
  { t: 0.15, r: 0, g: 0, b: 255 },
  { t: 0.30, r: 0, g: 255, b: 255 },
  { t: 0.45, r: 0, g: 255, b: 0 },
  { t: 0.55, r: 255, g: 255, b: 0 },
  { t: 0.75, r: 255, g: 128, b: 0 },
  { t: 1.00, r: 255, g: 0, b: 0 },
];

/** Jet renk haritası — n: 0..1 → [r, g, b]. */
export function jetColor(n) {
  const t = Math.max(0, Math.min(1, n));
  let lo = JET_STOPS[0], hi = JET_STOPS[JET_STOPS.length - 1];
  for (let i = 0; i < JET_STOPS.length - 1; i++) {
    if (t >= JET_STOPS[i].t && t <= JET_STOPS[i + 1].t) {
      lo = JET_STOPS[i]; hi = JET_STOPS[i + 1]; break;
    }
  }
  const f = (hi.t - lo.t) > 0 ? (t - lo.t) / (hi.t - lo.t) : 0;
  return [
    Math.round(lo.r + (hi.r - lo.r) * f),
    Math.round(lo.g + (hi.g - lo.g) * f),
    Math.round(lo.b + (hi.b - lo.b) * f),
  ];
}

/**
 * Manyetik değeri RGB renge dönüştürür.
 * - "device": cihazın kendi programı gibi doğrusal gökkuşağı — min mavi →
 *   yeşil → sarı → max kırmızı (cihaz ekranıyla yan yana karşılaştırma için).
 * - "votex" (varsayılan): simetrik — orta değer yeşil, iki uç mavi/kırmızı.
 */
export function valueToPaletteColor(value, mMin, mMax, palette = 'votex') {
  const mRange = (mMax - mMin) || 1;
  if (palette === 'device') {
    return jetColor((value - mMin) / mRange);
  }
  const mMid = (mMax + mMin) / 2;
  const mHalf = Math.max(Math.abs(mMax - mMid), Math.abs(mMid - mMin), 1);
  return magneticToRgb(value, mMid, mHalf);
}

/** Simetrik manyetik eşleme (yeşil zeminli Votex görünümü). */
function magneticToRgb(value, mid, half) {
  const t = Math.max(-1, Math.min(1, (value - mid) / (half || 1)));
  return jetColor((t + 1) / 2);
}

/**
 * Binned grid'den istatistik hesapla.
 */
export function computeGridStats(grid, counts, gridW, gridH) {
  let totalPoints = 0;
  let filledCells = 0;
  let magneticSum = 0;
  let magneticMin = Infinity;
  let magneticMax = -Infinity;

  for (let i = 0; i < gridW * gridH; i++) {
    if (counts[i] > 0) {
      totalPoints += counts[i];
      filledCells++;
      magneticSum += grid[i];
      if (grid[i] < magneticMin) magneticMin = grid[i];
      if (grid[i] > magneticMax) magneticMax = grid[i];
    }
  }

  const avg = filledCells > 0 ? magneticSum / filledCells : 0;
  let variance = 0;
  for (let i = 0; i < gridW * gridH; i++) {
    if (counts[i] > 0) {
      variance += (grid[i] - avg) ** 2;
    }
  }
  const stddev = filledCells > 1 ? Math.sqrt(variance / filledCells) : 1;

  if (magneticMin === Infinity) magneticMin = 0;
  if (magneticMax === -Infinity) magneticMax = 0;

  return {
    totalPoints,
    filledCells,
    emptyCells: gridW * gridH - filledCells,
    magneticMin,
    magneticMax,
    mean: avg,
    stddev,
  };
}

/**
 * Heatmap canvas üzerine tıklama/basma pick modu bağla.
 * Tıklanan pikselin en yakın ham CSV noktasını bulur ve tooltip gösterir.
 *
 * @param {HTMLCanvasElement} canvas - Heatmap canvas
 * @param {Array} points - Ham CSV noktaları (x, y, z, magnetic)
 * @param {Object} bounds - { xMin, xMax, yMin, yMax }
 * @param {HTMLDivElement} tooltip - Tooltip div elemanı
 * @param {Object} opts - { gridW, gridH }
 * @returns {Function} Cleanup fonksiyonu
 */
export function bindHeatmapPick(canvas, points, bounds, tooltip, opts = {}) {
  if (!canvas || !points?.length || !tooltip) return () => {};

  const { xMin, xMax, yMin, yMax } = bounds;
  const gridW = opts.gridW || 128;
  const gridH = opts.gridH || 128;
  const xRange = (xMax - xMin) || 1;
  const yRange = (yMax - yMin) || 1;
  const structures = opts.structures || null;
  // Yakınlaştırma penceresi: ipucu da EKRANDAKİ hücreyi okur, ızgaranın
  // kaydırılmamış köşesini değil (yakınlaşınca yanlış nokta gösterilmez).
  const vf = opts.view || { x0: 0, x1: 1, y0: 0, y1: 1 };
  const structureFilter = opts.structureFilter || null;
  const onStructureClick = opts.onStructureClick || null;
  const normParams = opts.normParams || null; // { scale: {xz, y, z}, center: {x, y, z} }

  // KDS: grid koordinatından en yakın 3-5 noktayı bulmak için noktaları grid hücresine göre grupla
  // Basit yaklaşım: her tıklamada en yakın 5 komşu noktayı bul
  let lastHoverIdx = -1;

  function onMove(e) {
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;   // 0..1
    const py = (e.clientY - rect.top) / rect.height;    // 0..1

    // Canvas pikselinden veri oranına, oradan ızgara hücresine
    const gx = Math.floor((vf.x0 + px * (vf.x1 - vf.x0)) * gridW);
    const gy = Math.floor((vf.y0 + py * (vf.y1 - vf.y0)) * gridH);
    if (gx < 0 || gy < 0 || gx >= gridW || gy >= gridH) {
      tooltip.style.display = 'none';
      return;
    }

    // Grid hücresinden dünya koordinatı
    const cx = xMin + (gx + 0.5) / gridW * xRange;
    const cy = yMin + (gy + 0.5) / gridH * yRange;

    // En yakın 5 noktayı bul (brute-force ama hız yeterli)
    const k = 5;
    const dists = new Float32Array(k);
    const idxs = new Int32Array(k);
    dists.fill(Infinity);

    for (let i = 0; i < points.length; i++) {
      const dx = points[i].x - cx;
      const dy = points[i].y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < dists[k - 1]) {
        dists[k - 1] = d2;
        idxs[k - 1] = i;
        // Basit insert-sort
        for (let j = k - 2; j >= 0; j--) {
          if (dists[j] <= dists[j + 1]) break;
          let tmp = dists[j]; dists[j] = dists[j + 1]; dists[j + 1] = tmp;
          let ti = idxs[j]; idxs[j] = idxs[j + 1]; idxs[j + 1] = ti;
        }
      }
    }

    // En yakın noktayı al
    const nearest = idxs[0];
    if (nearest === lastHoverIdx) return; // Hala aynı nokta, güncelleme yok
    lastHoverIdx = nearest;

    const p = points[nearest];
    const rawX = p.x;
    const rawY = p.y;
    const rawZ = p.z;
    const mag = p.magnetic?.toFixed(1) ?? '—';

    // Piksel → metre dönüşümü: ilk 2 hane metre, sonrası ondalık (÷10⁷)
    const toM = (v) => (v / 1e7).toFixed(2);
    const meterInfo = `<span style="color:#88c8a8">  → ${toM(rawX)} × ${toM(rawY)} × ${toM(rawZ)} m</span>`;

    // Diğer komşu noktaları da göster
    let neighborInfo = '';
    for (let j = 1; j < k && idxs[j] >= 0; j++) {
      const q = points[idxs[j]];
      const d = Math.sqrt(dists[j]);
      neighborInfo += `  #${j + 1}  ${d.toFixed(1)} m uzaq · ${q.magnetic?.toFixed(1)} ${MAG_UNIT_LABEL}\n`;
    }

    tooltip.innerHTML = [
      `<strong style="color:#6aee88">◉ #${nearest + 1}</strong>`,
      `<span style="color:#aaa">X: ${rawX.toFixed(0)}  Y: ${rawY.toFixed(0)}  Z: ${rawZ.toFixed(0)}</span> <span style="color:#6aee88;font-size:0.65rem">(piksel)</span>`,
      meterInfo,
      `Manyetik: <span style="color:${p.magnetic > 0 ? '#e85858' : '#5888e8'}">${mag} ${MAG_UNIT_LABEL}</span>`,
      neighborInfo ? `<span style="color:#888">${neighborInfo.trim()}</span>` : '',
    ].filter(Boolean).join('\n');

    // Tooltip pozisyonu
    const tipW = tooltip.offsetWidth || 180;
    const tipH = tooltip.offsetHeight || 80;
    let tx = e.clientX + 12;
    let ty = e.clientY - tipH - 8;
    if (tx + tipW > window.innerWidth - 10) tx = e.clientX - tipW - 12;
    if (ty < 10) ty = e.clientY + 16;
    tooltip.style.left = tx + 'px';
    tooltip.style.top = ty + 'px';
    tooltip.style.display = '';
  }

  function onLeave() {
    tooltip.style.display = 'none';
    lastHoverIdx = -1;
  }

  /**
   * Tıklama: yakındaki en yakın yapıyı bul (oda/tünel/metal)
   */
  function onClick(e) {
    if (!structures || !onStructureClick) return;
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const clickX = xMin + (vf.x0 + px * (vf.x1 - vf.x0)) * xRange;
    const clickZ = yMin + (vf.y0 + py * (vf.y1 - vf.y0)) * yRange;

    let best = null, bestDist = Infinity;

    // Oda
    if (!structureFilter || structureFilter.chamber !== false) {
      for (const ch of (structures.chambers || [])) {
        const cx = Number(ch.cx) || 0, cz = Number(ch.cy) || 0;
        const d = Math.hypot(cx - clickX, cz - clickZ);
        if (d < bestDist) { bestDist = d; best = { type: 'oda', data: ch, dist: d }; }
      }
    }
    // Tünel
    if (!structureFilter || structureFilter.tunnel !== false) {
      for (const t of (structures.tunnels || [])) {
        const x0 = Number(t.x0) || 0, z0 = Number(t.y0) || 0;
        const x1 = Number(t.x1) || 0, z1 = Number(t.y1) || 0;
        // Nokta → doğru aralıksal mesafe
        const dx = x1 - x0, dz = z1 - z0;
        const lenSq = dx * dx + dz * dz;
        let frac = lenSq > 0 ? Math.max(0, Math.min(1, ((clickX - x0) * dx + (clickZ - z0) * dz) / lenSq)) : 0;
        const projX = x0 + frac * dx, projZ = z0 + frac * dz;
        const d = Math.hypot(clickX - projX, clickZ - projZ);
        if (d < bestDist) { bestDist = d; best = { type: 'tünel', data: t, dist: d }; }
      }
    }
    // Metal
    if (!structureFilter || structureFilter.metal !== false) {
      for (const m of (structures.metals || [])) {
        const mx = Number(m.cx) || 0, mz = Number(m.cy) || 0;
        const d = Math.hypot(mx - clickX, mz - clickZ);
        if (d < bestDist) { bestDist = d; best = { type: 'metal', data: m, dist: d }; }
      }
    }

    // Eşik: görünen alanın %15'inden yakınsa kabul et
    const vxRange = xRange * (vf.x1 - vf.x0) || xRange;
    const vyRange = yRange * (vf.y1 - vf.y0) || yRange;
    const thresholdM = Math.max(vxRange, vyRange) * 0.15;
    if (best && bestDist < thresholdM) {
      onStructureClick(best);
    } else {
      onStructureClick(null); // Boş alana tıklandı — paneli temizle
    }
  }

  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('mouseleave', onLeave);
  canvas.addEventListener('click', onClick);
  canvas.style.cursor = 'crosshair';

  return () => {
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('mouseleave', onLeave);
    canvas.removeEventListener('click', onClick);
    canvas.style.cursor = '';
    tooltip.style.display = 'none';
  };
}

/**
 * Binned grid'i canvas'a legend (renk çubuğu) çizer.
 */
export function renderLegend(canvas, mMin, mMax, width, height, palette = 'votex') {
  if (!canvas) return;
  canvas.width = width || 20;
  canvas.height = height || 200;
  const ctx = canvas.getContext('2d');
  const h = canvas.height;

  for (let y = 0; y < h; y++) {
    const t = 1 - y / h;
    const val = mMin + t * (mMax - mMin);
    const color = valueToPaletteColor(val, mMin, mMax, palette);
    ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
    ctx.fillRect(0, y, canvas.width, 1);
  }
}

/**
 * Heatmap canvas üzerine yapı tespitlerini sembol + etiket olarak çiz.
 *
 * @param {CanvasRenderingContext2D} ctx - Canvas 2D bağlamı (renderHeatmapCanvas sonrası)
 * @param {Object} structures - { chambers: [], tunnels: [], metals: [] }
 * @param {Object} bounds - { xMin, xMax, zMin, zMax } — harita sınırları
 * @param {number} displayW - Canvas genişliği (piksel)
 * @param {number} displayH - Canvas yüksekliği (piksel)
 * @param {Object} opts - { filter: { chamber, tunnel, metal } }
 */
export function drawStructuresOnHeatmap(ctx, structures, bounds, displayW, displayH, opts = {}) {
  if (!ctx || !structures || !bounds) return [];
  const filter = opts.filter;
  const hl = opts.highlight || null;

  // Yapılar normalize uzayda (gBounds), heatmap CSV uzayında.
  // Ters dönüşüm: csvX = normX / scale.xz + center.x
  const np = opts.normParams || null; // { scale: {xz}, center: {x, z} }
  const xRange = (bounds.xMax - bounds.xMin) || 1;
  const zRange = (bounds.zMax - bounds.zMin) || 1;

  const toPixel = (cx, cz) => {
    // Normalize → CSV dönüşümü
    let csvX = cx, csvZ = cz;
    if (np && np.scale && np.center) {
      csvX = cx / (np.scale.xz || 1) + (np.center.x || 0);
      csvZ = cz / (np.scale.z || np.scale.xz || 1) + (np.center.z || 0);
    }
    const px = ((csvX - bounds.xMin) / xRange) * displayW;
    const py = ((csvZ - bounds.zMin) / zRange) * displayH;
    return { px, py };
  };

  // Boyutları da normalize → metre çevir
  const toMeters = (v) => np?.scale?.xz ? v / np.scale.xz : v;

  let num = 1;
  // Etiketler gövde çizildikten SONRA yerleştirilir (çakışma çözümü + lider çizgi).
  const labels = [];
  // Haritanın yanındaki numara listesi — harita üstünde sığmayan tespitler burada okunur.
  const entries = [];

  // ── ODA (mavi kare) ──
  if (!filter || filter.chamber !== false) {
    for (const ch of (structures.chambers || [])) {
      if (ch.kind === 'cavity') continue;
      const cx = Number(ch.cx) || 0;
      const cz = Number(ch.cy) || 0;
      const wM = toMeters(Number(ch.widthM) || 2);
      const lM = toMeters(Number(ch.lengthM) || wM);
      const topM = Number(ch.topFromSurfaceM) || 0.4;
      const botM = Number(ch.bottomFromSurfaceM) || topM + 2.5;
      const { px, py } = toPixel(cx, cz);

      // Boyutu piksele çevir
      const sw = Math.max(10, (wM / xRange) * displayW);
      const sh = Math.max(10, (lM / zRange) * displayH);

      // Doldurulmuş kare
      ctx.fillStyle = 'rgba(100, 160, 255, 0.55)';
      ctx.fillRect(px - sw / 2, py - sh / 2, sw, sh);

      // Kenar
      ctx.strokeStyle = '#7eb6ff';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(px - sw / 2, py - sh / 2, sw, sh);

      // Vurgu halkası
      if (hl && hl.type === 'chamber' && hl.idx === num - 1) {
        drawHighlightRing(ctx, px, py, Math.max(sw, sh) * 0.8, '#7eb6ff');
      }

      // Etiket — kutunun ÜSTÜ (tek satır numara çipi; derinlik listede)
      const label = structureBadgeText('chamber', num);
      const depthLabel = `${formatDepthUnit(topM, ch.depthDisplaySource === "scene" ? {} : opts.depthContext)}–${formatDepthUnit(botM, ch.depthDisplaySource === "scene" ? {} : opts.depthContext)}`;
      const entry = { type: 'chamber', label, text: depthLabel, color: '#7eb6ff', onMap: false };
      labels.push({ anchorX: px, anchorY: py - sh / 2, title: label, color: '#7eb6ff', entry });
      entries.push(entry);
      num++;
    }
  }

  // ── TÜNEL (camgöbeği çizgi) ──
  if (!filter || filter.tunnel !== false) {
    for (const t of (structures.tunnels || [])) {
      const x0 = Number(t.x0) || 0, z0 = Number(t.y0) || 0;
      const x1 = Number(t.x1) || 0, z1 = Number(t.y1) || 0;
      const depth = Number(t.floorFromSurfaceM) || 2;
      const wM = toMeters(Number(t.widthM) || 1.2);
      const p0 = toPixel(x0, z0);
      const p1 = toPixel(x1, z1);

      // Kalın çizgi
      ctx.beginPath();
      ctx.moveTo(p0.px, p0.py);
      ctx.lineTo(p1.px, p1.py);
      ctx.strokeStyle = '#4ec0d4';
      ctx.lineWidth = Math.max(4, (wM / xRange) * displayW);
      ctx.stroke();

      // Uç noktaları daire
      for (const p of [p0, p1]) {
        ctx.beginPath();
        ctx.arc(p.px, p.py, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#4ec0d4';
        ctx.fill();
      }

      // Vurgu halkası
      if (hl && hl.type === 'tunnel' && hl.idx === num - 1) {
        const mx = (p0.px + p1.px) / 2;
        const my = (p0.py + p1.py) / 2;
        drawHighlightRing(ctx, mx, my, 16, '#4ec0d4');
      }

      // Etiket — çizginin ÜSTÜ (orta nokta)
      const mx = (p0.px + p1.px) / 2;
      const my = (p0.py + p1.py) / 2;
      const len = Math.hypot(x1 - x0, z1 - z0);
      const label = structureBadgeText('tunnel', num);
      const depthLabel = `${formatDepthUnit(depth, t.depthDisplaySource === "scene" ? {} : opts.depthContext)} · ${len.toFixed(1)} m`;
      const entry = { type: 'tunnel', label, text: depthLabel, color: '#4ec0d4', onMap: false };
      labels.push({ anchorX: mx, anchorY: my, title: label, color: '#4ec0d4', entry });
      entries.push(entry);
      num++;
    }
  }

  // ── METAL (kırmızı elmas) ──
  if (!filter || filter.metal !== false) {
    for (const m of (structures.metals || [])) {
      const cx = Number(m.cx) || 0;
      const cz = Number(m.cy) || 0;
      const depth = Number(m.depthFromSurfaceM) || 1;
      const wM = toMeters(Number(m.widthM) || 1.2);
      const { px, py } = toPixel(cx, cz);
      const sz = Math.max(8, (wM / xRange) * displayW * 0.8);

      // Elmas (döndürülmüş kare)
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(220, 80, 60, 0.6)';
      ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      ctx.strokeStyle = '#ff6a4a';
      ctx.lineWidth = 2;
      ctx.strokeRect(-sz / 2, -sz / 2, sz, sz);
      ctx.restore();

      // Vurgu halkası
      if (hl && hl.type === 'metal' && hl.idx === num - 1) {
        drawHighlightRing(ctx, px, py, sz * 0.9, '#ff6a4a');
      }

      // Etiket — elmasın ÜSTÜ
      const label = structureBadgeText('metal', num);
      const depthLabel = formatDepthUnit(depth, m.depthDisplaySource === "scene" ? {} : opts.depthContext);
      const entry = { type: 'metal', label, text: depthLabel, color: '#ff6a4a', onMap: false };
      labels.push({ anchorX: px, anchorY: py - sz / 2, title: label, color: '#ff6a4a', entry });
      entries.push(entry);
      num++;
    }
  }

  for (const box of drawHeatmapLabels(ctx, labels, displayW, displayH)) {
    if (box.entry) box.entry.onMap = true;
  }
  return entries;
}

/**
 * Vurgu halkası çiz — seçili yapının etrafında parlayan halka.
 */
function drawHighlightRing(ctx, x, y, radius, color) {
  ctx.save();
  // Dış halo
  ctx.beginPath();
  ctx.arc(x, y, radius + 8, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.25;
  ctx.stroke();
  // İç halka
  ctx.beginPath();
  ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.7;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
}

// Etiket artık TEK SATIR numara çipi (`M14`, 10 px). Derinlik/uzunluk satırı
// haritaya değil, yanındaki listeye yazılır: iki satırlı geniş pill'ler tespit
// sıklaşınca üst üste biniyor ve harita okunmuyordu.
const LABEL_CHIP_SIZE = 10;

/**
 * Etiket kutularını çakışmadan yerleştirir (saf, canvas'sız — test edilebilir).
 *
 * Kural: etiket HER ZAMAN gövdenin üstünde başlar; orada yer yoksa yakın
 * komşulukta (`maxShift`) yukarı/aşağı kayar ve tuvalin içine kırpılır.
 * Temiz yer bulunamazsa `clean: false` döner — çağıran o etiketi ÇİZMEZ
 * (üst üste yazı okunmaz; tespit yandaki listede durur). Uydurma konum yok.
 *
 * @param {Array<{x:number,y:number,w:number,h:number}>} anchors
 * @param {number} displayW
 * @param {number} displayH
 * @returns {Array<{x,y,w,h,anchorX,anchorY,side}>}
 */
export function layoutLabelBoxes(anchors, displayW, displayH, opts = {}) {
  const pad = opts.padding ?? 3;
  const gap = opts.gap ?? 8;
  const placed = [];
  const out = [];

  for (const a of anchors) {
    const w = Math.min(a.w, Math.max(1, displayW - pad * 2));
    const h = a.h;
    const maxX = Math.max(pad, displayW - w - pad);
    const maxY = Math.max(pad, displayH - h - pad);
    const clX = (x) => Math.min(Math.max(x, pad), maxX);
    const clY = (y) => Math.min(Math.max(y, pad), maxY);
    // Adım = yükseklik + 4: komşu adaylar arası boşluk 2 px'lik örtüşme payından
    // büyük olmalı, yoksa yığın hâlindeki adaylar "temiz" sayılırdı.
    const step = h + 4;

    // Aday konumlar YAKIN kalır: etiket kendi gövdesinden uzaklaşıp haritayı
    // lider çizgi spagettisine çevirmesin. `maxShift` ufku içinde temiz yer
    // yoksa etiket ÇİZİLMEZ — numara yandaki listede derinliğiyle durur.
    const maxShift = opts.maxShift ?? 24;
    const candidates = [];
    for (let k = 0; k * step <= maxShift; k++) {
      candidates.push({ x: clX(a.x - w / 2), y: clY(a.y - gap - h - k * step), side: 'above' });
    }
    for (let k = 0; k * step <= maxShift; k++) {
      candidates.push({ x: clX(a.x - w / 2), y: clY(a.y + gap + k * step), side: 'below' });
    }

    // Bir etiket KENDİ gövdesini kapatmamalı: tuval kenarına kırpılan üst aday
    // gövdenin üstüne oturabiliyordu (etiket tespiti gizliyordu).
    const coversAnchor = (box) => a.x >= box.x - 2 && a.x <= box.x + box.w + 2
      && a.y >= box.y - 2 && a.y <= box.y + box.h + 2;

    let best = null;
    let bestScore = Infinity;
    let bestClean = false;
    for (const c of candidates) {
      const box = { x: c.x, y: c.y, w, h };
      const overlap = placed.reduce((sum, p) => sum + overlapArea(p, box), 0);
      const score = overlap + (coversAnchor(box) ? 1e9 : 0);
      if (score === 0) { best = { ...box, side: c.side }; bestClean = true; break; }
      if (score < bestScore) { bestScore = score; best = { ...box, side: c.side }; }
    }

    placed.push(best);
    // `clean`: hiçbir komşuya ve kendi çapasına değmiyor — çizilebilir tek durum.
    out.push({ ...best, anchorX: a.x, anchorY: a.y, clean: bestClean });
  }

  return out;
}

/** İki kutunun örtüşme alanı (2 px pay ile). */
function overlapArea(a, b) {
  const dx = Math.min(a.x + a.w + 2, b.x + b.w + 2) - Math.max(a.x - 2, b.x - 2);
  const dy = Math.min(a.y + a.h + 2, b.y + b.h + 2) - Math.max(a.y - 2, b.y - 2);
  return dx > 0 && dy > 0 ? dx * dy : 0;
}

/**
 * Yapı etiketlerini çiz: gövdenin üstünde pill + alt bilgi, gerekirse lider çizgi.
 */
function drawHeatmapLabels(ctx, labels, displayW, displayH) {
  if (!labels.length) return [];

  const measured = labels.map((l) => {
    ctx.font = `bold ${LABEL_CHIP_SIZE}px monospace`;
    const tw = ctx.measureText(l.title).width;
    return { ...l, x: l.anchorX, y: l.anchorY, w: tw + 7, h: LABEL_CHIP_SIZE + 6 };
  });

  const boxes = layoutLabelBoxes(measured, displayW, displayH, { gap: 4, padding: 2 });
  const drawn = [];

  boxes.forEach((box, i) => {
    const l = measured[i];
    // Üst üste binecek numara haritada ÇİZİLMEZ (üst üste yazı okunmaz);
    // tespit kaybolmaz — yanındaki listede derinliğiyle durur.
    if (!box.clean) return;

    // Lider çizgi — etiket gövdeden ayrı düştüyse bağı göster
    const edgeX = Math.min(Math.max(l.anchorX, box.x), box.x + box.w);
    const edgeY = l.anchorY < box.y ? box.y : box.y + box.h;
    if (Math.hypot(edgeX - l.anchorX, edgeY - l.anchorY) > 5) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(l.anchorX, l.anchorY);
      ctx.lineTo(edgeX, edgeY);
      ctx.strokeStyle = l.color;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.fillStyle = 'rgba(12, 16, 22, 0.9)';
    ctx.roundRect(box.x, box.y, box.w, box.h, 3);
    ctx.fill();
    ctx.strokeStyle = l.color;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.font = `bold ${LABEL_CHIP_SIZE}px monospace`;
    ctx.fillStyle = l.color;
    ctx.fillText(l.title, box.x + box.w / 2, box.y + LABEL_CHIP_SIZE + 1);
    ctx.restore();

    drawn.push({ ...box, entry: l.entry });
  });

  return drawn;
}
