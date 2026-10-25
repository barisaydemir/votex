/**
 * Dilim bazlı yapı analizi — saf hesap modülü (THREE bağımlılığı yok).
 *
 * Her derinlik dilimi için:
 *   1) Yeraltı filtresi + Y bandı bölme (sliceDepths)
 *   2) 2D manyetik/derinlik grid üretimi (IDW + yumuşatma)
 *   3) Connected-component yapı tespiti (oda / tünel / metal)
 */
import { computeBounds, sliceDepths, filterUnderground } from "./csvFilter.js";

/**
 * Manyetik + derinlik 2D grid üretir (XZ düzlemi).
 * Boş hücreler IDW ile doldurulur, opsiyonel Gaussian yumuşatma.
 *
 * @param {Array<{x,y,z,magnetic}>} points - zaten yer altı filtrelenmiş noktalar
 * @param {number} res - grid çözünürlüğü
 * @param {Object} bounds - { xMin, xMax, zMin, zMax }
 * @param {boolean} smooth - Gaussian yumuşatma uygula
 * @returns {{mGrid: Float32Array, yGrid: Float32Array, counts: Uint32Array, gridRes: number}}
 */
export function build2DGrid(points, res, boundsOpts = {}, smooth = false) {
  const resN = Math.max(8, Math.floor(res) || 64);
  const { xMin = -1, xMax = 1, zMin = -1, zMax = 1 } = boundsOpts;
  const xRange = Math.max(xMax - xMin, 1e-9);
  const zRange = Math.max(zMax - zMin, 1e-9);

  const mGrid = new Float32Array(resN * resN);
  const yGrid = new Float32Array(resN * resN);
  const counts = new Uint32Array(resN * resN);

  for (const p of points) {
    const gx = Math.floor(((p.x - xMin) / xRange) * resN);
    const gz = Math.floor(((p.z - zMin) / zRange) * resN);
    if (gx < 0 || gx >= resN || gz < 0 || gz >= resN) continue;
    const idx = gz * resN + gx;
    mGrid[idx] += p.magnetic;
    if (Number.isFinite(p.y)) yGrid[idx] += p.y;
    counts[idx]++;
  }
  for (let i = 0; i < resN * resN; i++) {
    if (counts[i] > 0) {
      mGrid[i] /= counts[i];
      if (yGrid[i] !== 0) yGrid[i] /= counts[i];
    }
  }

  // IDW ile boş hücreleri doldur
  const occCells = [];
  for (let i = 0; i < resN * resN; i++) {
    if (counts[i] > 0) {
      occCells.push({ gx: i % resN, gz: Math.floor(i / resN), m: mGrid[i], y: yGrid[i] });
    }
  }
  for (let gz = 0; gz < resN; gz++) {
    for (let gx = 0; gx < resN; gx++) {
      const idx = gz * resN + gx;
      if (counts[idx] > 0) continue;
      let wSum = 0, mSum = 0, ySum = 0;
      for (const c of occCells) {
        const dx = gx - c.gx, dz = gz - c.gz;
        const w = 1 / (dx * dx + dz * dz + 2);
        wSum += w; mSum += w * c.m; ySum += w * c.y;
      }
      if (wSum > 0) {
        mGrid[idx] = mSum / wSum;
        yGrid[idx] = ySum / wSum;
      }
      counts[idx] = 1;
    }
  }

  // Gaussian yumuşatma (sadece manyetik)
  if (smooth) {
    const kernel = [1, 2, 1, 2, 4, 2, 1, 2, 1];
    const kSum = 16;
    const out = new Float32Array(resN * resN);
    for (let gz = 1; gz < resN - 1; gz++) {
      for (let gx = 1; gx < resN - 1; gx++) {
        let acc = 0, ki = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            acc += mGrid[(gz + dz) * resN + (gx + dx)] * kernel[ki];
            ki++;
          }
        }
        out[gz * resN + gx] = acc / kSum;
      }
    }
    for (let i = 0; i < resN * resN; i++) {
      if (out[i] !== 0) mGrid[i] = out[i];
    }
  }

  return { mGrid, yGrid, counts, gridRes: resN };
}

/**
 * Grid'den yapı tespiti — anomali bölgelerini connected-component ile bulur.
 * (csvOverlay.js'den taşındı — saf hesap, THREE yok.)
 *
 * @param {Float32Array} yGrid - derinlik gridi
 * @param {Float32Array} mGrid - manyetik gridi
 * @param {Uint32Array} counts - nokta sayıları
 * @param {number} gridRes - grid çözünürlüğü
 * @param {number} poolSizeM - havuz boyutu
 * @param {Object} mStats - manyetik istatistikler ({mean, stddev})
 * @param {Object} thresholds - { threshold, minStrength } (opsiyonel)
 * @returns {{chambers: Array, tunnels: Array, metals: Array}}
 */
export function detectStructuresFromTerrain(yGrid, mGrid, counts, gridRes, poolSizeM, mStats, thresholds = {}) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
  // threshold: anomali haritası eşiği (büyürse daha az bölge bulunur)
  const THRESHOLD = clamp(thresholds.threshold ?? 0.9, 0.3, 2.0);
  // minStrength: bir bölgenin yapı sayılması için gereken min |z-skor|
  const MIN_STRENGTH = clamp(thresholds.minStrength ?? 0.45, 0.05, 1.0);
  const halfPool = poolSizeM / 2;
  const cellSize = poolSizeM / gridRes;

  // Bounds: build2DGrid'in kullandığı nokta sınırları
  // Yoksa grid→koordinat dönüşümü havuz-relative olur
  const b = thresholds.bounds || null;
  const xMin = b?.xMin ?? -halfPool, xMax = b?.xMax ?? halfPool;
  const zMin = b?.zMin ?? -halfPool, zMax = b?.zMax ?? halfPool;
  const xRange = (xMax - xMin) || 1;
  const zRange = (zMax - zMin) || 1;

  // 1) Manyetik istatistikler — medyan merkezli persentiller (outlier'a dayanıklı)
  //    (p10+p90)/2 yerine medyan kullan: verideki güçlü tepe/çukur dağılımı
  //    kaydırırsa taban hücreleri yanlışlıkla 'anomali' sayılmasın.
  const filledM = [];
  for (let i = 0; i < gridRes * gridRes; i++) {
    if (counts[i] > 0) filledM.push(mGrid[i]);
  }
  if (filledM.length === 0) return { chambers: [], tunnels: [], metals: [] };
  filledM.sort((a, b) => a - b);
  const p10 = filledM[Math.floor(filledM.length * 0.1)];
  const p50 = filledM[Math.floor(filledM.length * 0.5)];
  const p90 = filledM[Math.floor(filledM.length * 0.9)];
  const mMid = p50; // medyan — arka plan seviyesi
  const mSpread = Math.max(p90 - p50, p50 - p10, 1);

  // 2) Derinlik istatistikleri
  const filledY = [];
  for (let i = 0; i < gridRes * gridRes; i++) {
    if (counts[i] > 0) filledY.push(yGrid[i]);
  }
  filledY.sort((a, b) => a - b);
  const yP10 = filledY[Math.floor(filledY.length * 0.1)] || 0;
  const yP90 = filledY[Math.floor(filledY.length * 0.9)] || 1;
  const yMid = (yP90 + yP10) / 2;

  // 3) Anomali haritası (manyetik + derinlik sapması)
  const anomalyMap = new Float32Array(gridRes * gridRes);
  for (let gz = 0; gz < gridRes; gz++) {
    for (let gx = 0; gx < gridRes; gx++) {
      const idx = gz * gridRes + gx;
      if (counts[idx] === 0) continue;
      const mAnomaly = (mGrid[idx] - mMid) / mSpread;
      const yAnomaly = (yGrid[idx] - yMid) / ((yP90 - yP10) / 2 || 1);
      anomalyMap[idx] = Math.abs(mAnomaly) + Math.abs(yAnomaly) * 0.5;
    }
  }

  // 4) Connected component labeling — anomali bölgeleri
  // (düşük = zayıf anomaliyi de yakala, yüksek = sadece güçlü)
  const labelThreshold = THRESHOLD;
  const labels = new Int32Array(gridRes * gridRes);
  let nextLabel = 1;
  const labelAreas = new Map();

  for (let gz = 0; gz < gridRes; gz++) {
    for (let gx = 0; gx < gridRes; gx++) {
      const idx = gz * gridRes + gx;
      if (anomalyMap[idx] < labelThreshold || labels[idx] > 0) continue;

      const queue = [idx];
      labels[idx] = nextLabel;
      const cells = [];
      let ySum = 0, mSum = 0;

      while (queue.length > 0) {
        const ci = queue.shift();
        const cgx = ci % gridRes;
        const cgz = Math.floor(ci / gridRes);
        cells.push({ gx: cgx, gz: cgz });
        ySum += yGrid[ci];
        mSum += mGrid[ci];

        for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx = cgx + dx, nz = cgz + dz;
          if (nx < 0 || nz < 0 || nx >= gridRes || nz >= gridRes) continue;
          const ni = nz * gridRes + nx;
          if (anomalyMap[ni] >= labelThreshold && labels[ni] === 0) {
            labels[ni] = nextLabel;
            queue.push(ni);
          }
        }
      }

      if (cells.length >= 4) {
        labelAreas.set(nextLabel, {
          cells,
          avgY: ySum / cells.length,
          avgM: mSum / cells.length,
          area: cells.length,
          minX: Math.min(...cells.map(c => c.gx)),
          maxX: Math.max(...cells.map(c => c.gx)),
          minZ: Math.min(...cells.map(c => c.gz)),
          maxZ: Math.max(...cells.map(c => c.gz)),
        });
      }
      nextLabel++;
    }
  }

  // 5) Bölgeleri türe dönüştür — manyetik İŞARET + şekil analizi:
  //    * Pozitif güçlü anomali → METAL (yoğun/iletken cisim, alan artırır)
  //    * Negatif güçlü anomali → ODA (boşluk/mağara, alanı zayıflatır)
  //    * Uzun-dar bölge       → TÜNEL (işaret farketmez)
  //    * Zayıf sinyal          → gürültü, rapora girmez
  const chambers = [];
  const tunnels = [];
  const metals = [];
  // MIN_STRENGTH yukarıda tanımlandı — |işaretli z-skor| altı gürültü sayılır

  for (const [label, region] of labelAreas) {
    // Grid hücresinden nokta koordinatına geri dönüşüm
    // build2DGrid: gx = ((p.x - xMin) / xRange) * gridRes
    // Tersi: pointX = xMin + (gx / gridRes) * xRange
    const cxVal = xMin + (((region.minX + region.maxX) / 2) / gridRes) * xRange;
    const czVal = zMin + (((region.minZ + region.maxZ) / 2) / gridRes) * zRange;
    const wM = ((region.maxX - region.minX + 1) / gridRes) * xRange;
    const dM = ((region.maxZ - region.minZ + 1) / gridRes) * zRange;
    const aspect = Math.max(wM, dM) / (Math.min(wM, dM) || 1e-9);

    // Bölgenin işaretli anomali şiddeti (persentil ortasına göre)
    const regionM = (region.avgM - mMid) / mSpread;
    const strength = Math.abs(regionM);
    if (strength < MIN_STRENGTH) continue; // zayıf — gürültü

    // Derinlik: yGrid ortalamasını derinlik olarak kullan
    const depthM = Math.abs(region.avgY);

    if (aspect > 2.2) {
      // Tünel: uzun ve dar
      const hw = wM / 2, hd = dM / 2;
      tunnels.push({
        coordinateSpace: "meters",
        x0: cxVal - hw, y0: czVal,
        x1: cxVal + hw, y1: czVal,
        floorFromSurfaceM: depthM,
        widthM: dM,
        heightM: 1.5,
        strength,
      });
    } else if (regionM > 0) {
      // Metal: güçlü pozitif anomali
      metals.push({
        coordinateSpace: "meters",
        cx: cxVal, cy: czVal,
        depthFromSurfaceM: depthM,
        widthM: wM,
        lengthM: dM,
        fieldStrength: Math.abs(region.avgM) / (p90 || 1),
        strength,
      });
    } else {
      // Oda: güçlü negatif anomali (manyetik zayıflama = boşluk)
      chambers.push({
        coordinateSpace: "meters",
        cx: cxVal, cy: czVal,
        topFromSurfaceM: depthM - 1,
        bottomFromSurfaceM: depthM + 1,
        widthM: wM,
        lengthM: dM,
        kind: 'chamber',
        strength,
      });
    }
  }

  // Güçlüden zayıfa sırala — rapor ve 3D rozet numaraları en güçlüden başlasın
  const byStrength = (a, b) => (b.strength || 0) - (a.strength || 0);
  chambers.sort(byStrength);
  tunnels.sort(byStrength);
  metals.sort(byStrength);

  console.log(`[CSV] Dilim yapı tespiti: ${chambers.length} oda, ${tunnels.length} tünel, ${metals.length} metal (${labelAreas.size} bölge)`);
  return { chambers, tunnels, metals };
}

function quickStats(values) {
  const n = values.length;
  if (n === 0) return { mean: 0, stddev: 1 };
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / n;
  let v = 0;
  for (const x of values) v += (x - mean) ** 2;
  return { mean, stddev: Math.sqrt(v / n) };
}

/**
 * Tüm derinlik dilimlerini analiz edip dilim bazında yapı raporu üretir.
 *
 * @param {Array} points - ham CSV noktaları
 * @param {Object} opts - { sliceCount, poolSizeM, gridRes }
 * @returns {{slices: Array, totals: {chambers, tunnels, metals}, sliceCount}}
 */
export function analyzeDepthSlices(points, opts = {}) {
  const sliceCount = Math.max(1, Math.min(16, opts.sliceCount || 8));
  const gridRes = opts.gridRes || 64;
  const poolSizeM = opts.poolSizeM || 30;

  const ug = filterUnderground(points).points;
  if (ug.length === 0) {
    return { slices: [], totals: { chambers: 0, tunnels: 0, metals: 0 }, sliceCount };
  }

  const b = computeBounds(ug);

  const slices = [];
  const totals = { chambers: 0, tunnels: 0, metals: 0 };

  for (let s = 1; s <= sliceCount; s++) {
    const sd = sliceDepths(points, s, sliceCount);
    if (sd.points.length === 0) {
      slices.push({ slice: s, count: 0, yMin: sd.yMin, yMax: sd.yMax, chambers: [], tunnels: [], metals: [] });
      continue;
    }
    const gd = build2DGrid(sd.points, gridRes, {
      xMin: b.xMin, xMax: b.xMax, zMin: b.zMin, zMax: b.zMax,
    }, false);
    const mStats = quickStats(sd.points.map(p => p.magnetic));
    const found = detectStructuresFromTerrain(gd.yGrid, gd.mGrid, gd.counts, gd.gridRes, poolSizeM, mStats, {
      threshold: opts.threshold,
      minStrength: opts.minStrength,
      bounds: { xMin: b.xMin, xMax: b.xMax, zMin: b.zMin, zMax: b.zMax },
    });

    slices.push({
      slice: s,
      count: sd.points.length,
      yMin: sd.yMin,
      yMax: sd.yMax,
      chambers: found.chambers,
      tunnels: found.tunnels,
      metals: found.metals,
    });
    totals.chambers += found.chambers.length;
    totals.tunnels += found.tunnels.length;
    totals.metals += found.metals.length;
  }

  console.log(`[CSV] Dilim analizi: ${sliceCount} dilim → ${totals.chambers} oda, ${totals.tunnels} tünel, ${totals.metals} metal`);
  return { slices, totals, sliceCount };
}

/* ── Tespit geometrisi: kutu, örtüşme, "yeni" damgası ──────────────
 *
 * Hem 2D rapor çipi (hızlı eşik denemesi) hem 3B sahne AYNI kutu mantığını
 * kullanır; tür → koleksiyon alan adı çevirisi burada TEK yerde durur. Ölçüsü
 * okunamayan tespit kutulanmaz — "yeni" damgası da almaz (uydurma yok).
 */

/** Tür → dilim/koleksiyon alan adı (çoğul). */
export const STRUCT_FIELD = { chamber: "chambers", tunnel: "tunnels", metal: "metals" };

/**
 * Eşleştirme payı — kutunun köşegenine göre ORAN (koordinat biriminden
 * bağımsız): ızgara kaymasından doğan küçük oynamalar eşleşme sayılır.
 */
export const MATCH_MARGIN_RATIO = 0.1;

/**
 * Boyut denetimi: "yeni" damgası için kayıt ve işaret benzer büyüklükte
 * olmalı. Farklı koordinat uzayından gelen kayıt (ör. sahne ölçeği) mm↔m gibi
 * 1000× sapmalarda yanlış eşleşmesin diye kutu örtüşmesi tek başına yetmez.
 */
export const SIZE_TOLERANCE = 3;

const asNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Tespitin ham koordinat düzlemindeki eksen-hizalı kutusu (XZ).
 *
 * @param {string} kind - chamber | tunnel | metal
 * @param {Object} det - tespit (oda/metal: cx,cy,widthM,lengthM; tünel: x0,y0,x1,y1,widthM)
 * @returns {{x0:number,x1:number,z0:number,z1:number}|null} ölçüsüz tespitte null
 */
export function detectionBox(kind, det) {
  if (!det) return null;
  if (kind === "tunnel") {
    const x0 = asNum(det.x0);
    const y0 = asNum(det.y0);
    const x1 = asNum(det.x1);
    const y1 = asNum(det.y1);
    if (x0 == null || y0 == null || x1 == null || y1 == null) return null;
    const half = (asNum(det.widthM) ?? 0) / 2;
    return {
      x0: Math.min(x0, x1),
      x1: Math.max(x0, x1),
      z0: Math.min(y0, y1) - half,
      z1: Math.max(y0, y1) + half,
    };
  }
  const cx = asNum(det.cx);
  const cy = asNum(det.cy);
  if (cx == null || cy == null) return null;
  const w = asNum(det.widthM) ?? 0;
  const l = asNum(det.lengthM) ?? w;
  return { x0: cx - w / 2, x1: cx + w / 2, z0: cy - l / 2, z1: cy + l / 2 };
}

/** Kutunun köşegeni (pay hesabı için). */
export const boxDiag = (b) => Math.hypot(b.x1 - b.x0, b.z1 - b.z0);

/** Eksen-hizalı iki kutu pay kadar toleransla örtüşüyor mu? */
export const boxesOverlap = (a, b, margin = 0) =>
  a.x0 - margin <= b.x1 && b.x0 - margin <= a.x1 &&
  a.z0 - margin <= b.z1 && b.z0 - margin <= a.z1;

/**
 * Sayısal kutu denetimi — işaretler zaten kutu taşır (tespit değil).
 * Koordinatlar sıralanır: yansıtma/döndürme sonrası x0 > x1 olabilir.
 */
const asBox = (b) => {
  if (!b) return null;
  const x0 = asNum(b.x0);
  const x1 = asNum(b.x1);
  const z0 = asNum(b.z0);
  const z1 = asNum(b.z1);
  if (x0 == null || x1 == null || z0 == null || z1 == null) return null;
  return {
    x0: Math.min(x0, x1),
    x1: Math.max(x0, x1),
    z0: Math.min(z0, z1),
    z1: Math.max(z0, z1),
  };
};

const extentRatio = (a, b) => {
  const hi = Math.max(a, b);
  const lo = Math.max(Math.min(a, b), 1e-9);
  return hi / lo;
};

/** İki kutu aynı yapıyı mı gösteriyor? (örtüşme + benzer boyut) */
function sameStructure(box, mark, tolerance = SIZE_TOLERANCE) {
  const margin = MATCH_MARGIN_RATIO * (boxDiag(box) + boxDiag(mark));
  if (!boxesOverlap(box, mark, margin)) return false;
  const rx = extentRatio(Math.abs(box.x1 - box.x0), Math.abs(mark.x1 - mark.x0));
  const rz = extentRatio(Math.abs(box.z1 - box.z0), Math.abs(mark.z1 - mark.z0));
  return rx <= tolerance && rz <= tolerance;
}

/**
 * Sahnede gösterilen yapı kayıtlarını, işaretli (yeni bulunan) tespitlerle
 * örtüşenlere `isNew` damgası vurur — 3B'de ayrı renk/rozet için. Damga her
 * koşuda yeniden yazılır, eskisi temizlenir (bayat işaret kalmaz).
 *
 * @param {Object|null} structures - { chambers, tunnels, metals } (sahne kayıtları)
 * @param {Array<{kind:string,x0:number,x1:number,z0:number,z1:number}>} marks
 *   işaretler SAHNE uzayında olmalı (ham CSV uzayındaki kutu, çağıran tarafta
 *   sahne dönüşümünden geçirilir — `csvOverlay` noktalarla aynı zinciri uygular)
 * @returns {{flagged:number,total:number}} eşleşen ve bakılan kayıt sayısı
 */
export function markStructuresNew(structures, marks, opts = {}) {
  const tolerance = Number(opts.sizeTolerance) || SIZE_TOLERANCE;
  const list = (Array.isArray(marks) ? marks : []).filter(Boolean);
  const out = { flagged: 0, total: 0 };
  if (!structures) return out;

  for (const kind of Object.keys(STRUCT_FIELD)) {
    const field = STRUCT_FIELD[kind];
    const kindMarks = list
      .filter((m) => m && m.kind === kind)
      .map((m) => asBox(m))
      .filter(Boolean);
    for (const rec of structures[field] || []) {
      if (!rec) continue;
      out.total++;
      const box = detectionBox(kind, rec);
      const hit = !box ? null : kindMarks.find((m) => sameStructure(box, m, tolerance));
      rec.isNew = !!hit;
      if (hit) out.flagged++;
    }
  }
  return out;
}