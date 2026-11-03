/**
 * Dilim bazlı yapı analizi — saf hesap modülü (THREE bağımlılığı yok).
 *
 * Her derinlik dilimi için:
 *   1) Yeraltı filtresi + Y bandı bölme (sliceDepths)
 *   2) 2D manyetik/derinlik grid üretimi (IDW + yumuşatma)
 *   3) Connected-component yapı tespiti (oda / tünel / metal)
 */
import { computeBounds, sliceDepths, filterUnderground } from "./csvFilter.js";
import { sphereDirections, radiusSpread, DIRECTION_MAX_RADIUS_SPREAD } from "../hybrid/directionFinding.js";

/**
 * Veri KONUM mu, YÖN mü? (küre kabuğu denetimi — kural ikinci kez yazılmaz)
 *
 * Proton ELIC ihracı |XYZ| sabit bir yön küresidir (`targetRange.js` de aynı
 * şeyi yazar). Böyle bir dosyada yeraltı filtresi (`x<0 && y<0 && z<0`) anlamlı
 * değildir: 16 386 noktalı gerçek geometride yalnız **2 037'si (%12,4)** o
 * oktanta düşüyor, yani dilim analizi verinin sekizde birini görüyor ve kürenin
 * başka yönündeki metaller raporda hiç görünmüyordu (3B motoru bu kapıyı
 * kullanmaz — "3B'de var, raporda yok" farkının kaynağı budur).
 *
 * Eşik `directionFinding.DIRECTION_MAX_RADIUS_SPREAD` — yeni bir sabit yok.
 *
 * @param {Array<{x:number,y:number,z:number}>} points
 * @returns {{shell:boolean, spread:number|null, reason:string}}
 */
export function directionGeometry(points) {
  const samples = sphereDirections(points);
  const spread = radiusSpread(samples);
  if (samples.length < 8 || spread === null) {
    return { shell: false, spread, reason: `yön küresi denetlenemedi (${samples.length} nokta)` };
  }
  const shell = spread <= DIRECTION_MAX_RADIUS_SPREAD;
  return {
    shell,
    spread,
    reason: shell
      ? `yön küresi (yarıçap yayılımı %${(spread * 100).toFixed(1)})`
      : `konum verisi (yarıçap yayılımı %${(spread * 100).toFixed(1)})`,
  };
}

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
  // depthWeight: anomali haritasında derinlik sapmasının ağırlığı.
  //
  // Tüm hacimde derinlik ikinci kanıttır (0,5). DİLİM analizinde ise derinlik
  // zaten bandın içinde sabittir: `yAnomaly` dilimin KENDİ y yayılımıyla
  // normalize edildiği için ±1'lik gürültü üretir ve haritanın yarısını
  // manyetikten değil derinlikten yapar — komşu manyetik bölgeler birleşir ve
  // bölge ortalaması medyana yaklaşır. Bu yüzden dilim çağrısı 0 geçer.
  // ÖLÇÜLDÜ (16 386 nokta, küre geometrisi — |XYZ| = 300, işaretli `Data`,
  // 8 dilim · 64 ızgara): dilim toplamı 3 oda/1 tünel/4 metal → 21/2/13;
  // birleşik 1/1/4 → 7/2/4. Izgara düzlemi (26 676 nokta): birleşik oda
  // 66 → 58, metal 52 → 54. Yani değişim YENİ metal uydurmuyor, dilim
  // başına tespiti derinlik gürültüsünden kurtarıyor.
  const DEPTH_WEIGHT = clamp(thresholds.depthWeight ?? 0.5, 0, 1);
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
      const yAnomaly = DEPTH_WEIGHT > 0
        ? ((yGrid[idx] - yMid) / ((yP90 - yP10) / 2 || 1))
        : 0;
      anomalyMap[idx] = Math.abs(mAnomaly) + Math.abs(yAnomaly) * DEPTH_WEIGHT;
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

/**
 * BANT listesi — `sliceDepths` tek kaynak (dilim sınırları ikinci kez yazılmaz).
 * Yeraltı kapısı KAPALI: yapı derinliği konum/metre verisidir, oktant kapısı
 * burada anlamsız olur.
 */
function sliceBands(points, sliceCount) {
  const bands = [];
  for (let s = 1; s <= sliceCount; s++) {
    const sd = sliceDepths(points, s, sliceCount, { undergroundOnly: false });
    bands.push({ slice: s, count: sd.points.length, yMin: sd.yMin, yMax: sd.yMax });
  }
  return bands;
}

/**
 * 3B/2B taramasının bulduğu YAPILARI derinlik dilimlerine böler.
 *
 * Operatör bulgusu: "3B 2D veriyor burada yok" — haritalarda oda/boşluk/metal
 * görünürken dilim raporu yalnız tünel listeliyordu. Ölçülen neden: rapor İKİNCİ
 * bir sınıflandırıcı koşuyordu (bağlı-bileşen + şekil kuralı); seyrek/serpantin
 * taramada anomali, ölçüm hattı boyunca ince bir sırt kalıp `aspect > 2.2`
 * kuralına düşüyor ve "tünel" oluyordu. Aynı dosyada 3B taraması oda/metal
 * bulduğu için iki yüzey çelişiyordu.
 *
 * Kural: sahnenin KENDİ yapıları raporlanır — her yapı derinliğinin düştüğü
 * banda yazılır. Yapı UYDURULMAZ, elenmez ve yeri tahmin edilmez: derinliği
 * okunamayan kayıt `unplaced` sayılır (rapor bunu yazar).
 *
 * @param {{chambers?:Array,tunnels?:Array,metals?:Array}|null} structures
 * @param {Array<{x:number,y:number,z:number,magnetic:number}>} points — bant sınırları
 * @param {{sliceCount?:number}} [opts]
 * @returns {{slices:Array, totals:object, sliceTotals:object, merged:object,
 *   sliceCount:number, source:"scene"|"empty", unplaced:number, reason:string}}
 */
export function slicesFromStructures(structures, points, opts = {}) {
  const sliceCount = Math.max(1, Math.min(16, Number(opts.sliceCount) || 8));
  const list = (Array.isArray(points) ? points : []).filter((p) => Number.isFinite(Number(p?.y)));
  const empty = (reason) => ({
    slices: [],
    totals: { chambers: 0, tunnels: 0, metals: 0 },
    sliceTotals: { chambers: 0, tunnels: 0, metals: 0 },
    merged: { chambers: [], tunnels: [], metals: [] },
    sliceCount,
    source: "empty",
    unplaced: 0,
    reason,
  });
  const has = structures && ["chambers", "tunnels", "metals"].some((k) => (structures[k] || []).length > 0);
  if (!has) return empty("3B taramasının yapısı yok — dilim motoru kullanılır");
  if (list.length === 0) return empty("bant sınırı için nokta yok");

  const bands = sliceBands(list, sliceCount);
  const yLo = Math.min(...bands.map((b) => b.yMin));
  const yHi = Math.max(...bands.map((b) => b.yMax));
  // Bantlar negatif (derinlik aşağı) ise yapının POZİTİF metre derinliği
  // negatife çevrilir — işaret tahmin edilmez, bantların kendisinden okunur.
  const sign = yHi <= 0 ? -1 : 1;
  const bandsOut = bands.map((b) => ({ ...b, chambers: [], tunnels: [], metals: [] }));
  const bandFor = (depth) => {
    const d = sign * depth;
    let best = null;
    let bestDist = Infinity;
    for (const b of bandsOut) {
      if (d >= b.yMin && d <= b.yMax) return b;
      const dist = d < b.yMin ? b.yMin - d : d - b.yMax;
      if (dist < bestDist) { bestDist = dist; best = b; }
    }
    return best;
  };

  let unplaced = 0;
  const place = (kind, det, depth) => {
    const d = Number(depth);
    if (!Number.isFinite(d)) { unplaced += 1; return; }
    const band = bandFor(d);
    if (!band) { unplaced += 1; return; }
    band[STRUCT_FIELD[kind]].push(det);
  };

  for (const ch of structures.chambers || []) {
    const top = Number(ch?.topFromSurfaceM ?? ch?.top_from_surface_m);
    const bot = Number(ch?.bottomFromSurfaceM ?? ch?.bottom_from_surface_m);
    const depth = Number.isFinite(top) && Number.isFinite(bot) ? (top + bot) / 2 : (Number.isFinite(top) ? top : bot);
    place("chamber", ch, depth);
  }
  for (const tu of structures.tunnels || []) {
    place("tunnel", tu, Number(tu?.floorFromSurfaceM ?? tu?.floor_from_surface_m));
  }
  for (const me of structures.metals || []) {
    place("metal", me, Number(me?.depthFromSurfaceM ?? me?.depth_from_surface_m));
  }

  const totals = { chambers: 0, tunnels: 0, metals: 0 };
  const merged = { chambers: [], tunnels: [], metals: [] };
  for (const band of bandsOut) {
    for (const kind of Object.keys(STRUCT_FIELD)) {
      const field = STRUCT_FIELD[kind];
      band[field].forEach((det, idx) => {
        totals[field] += 1;
        // Sahne yapısı TEK bantta görünür: tekrar rozeti (×N) yok.
        merged[field].push({ ...det, slice: band.slice, slices: [band.slice], members: [{ slice: band.slice, idx }], occurrences: 1, merged: false });
      });
    }
  }

  return {
    slices: bandsOut,
    totals,
    sliceTotals: { ...totals },
    merged,
    sliceCount,
    source: "scene",
    unplaced,
    reason: unplaced > 0
      ? `${unplaced} yapının derinliği okunamadı — yeri tahmin edilmedi`
      : "yapılar 3B taramasından, derinliğe göre dilimlendi",
  };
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

  // Yön küresinde yeraltı kapısı kapanır: aksi hâlde verinin sekizde biri
  // analiz edilir ve kürenin başka yönündeki metaller raporda görünmez.
  const geom = directionGeometry(points);
  const undergroundOnly = !geom.shell;
  const ug = undergroundOnly ? filterUnderground(points).points : (Array.isArray(points) ? points : []);
  if (ug.length === 0) {
    return { slices: [], totals: { chambers: 0, tunnels: 0, metals: 0 }, sliceCount, geometry: "none", undergroundOnly };
  }

  const b = computeBounds(ug);

  const slices = [];
  const totals = { chambers: 0, tunnels: 0, metals: 0 };

  for (let s = 1; s <= sliceCount; s++) {
    const sd = sliceDepths(points, s, sliceCount, { undergroundOnly });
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
      // Dilim içinde derinlik sabittir — anomali haritası SAF manyetik olsun
      // (gerekçe `detectStructuresFromTerrain.depthWeight`).
      depthWeight: opts.depthWeight ?? 0,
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

  // Ham toplam = dilim başına TEKRAR sayısı (dilim sayısıyla büyür). Operatöre
  // gösterilen sayı ise birleşik olandır: aynı ayak izi komşu bantlarda tek
  // nesnedir. İkisi de döner — ham sayı "kaç dilimde görüldü" sorusunun cevabı.
  const merged = mergeSliceOccurrences(slices);
  const sliceTotals = { ...totals };
  const mergedTotals = {
    chambers: merged.chambers.length,
    tunnels: merged.tunnels.length,
    metals: merged.metals.length,
  };

  console.log(
    `[CSV] Dilim analizi: ${sliceCount} dilim → ` +
      `${sliceTotals.chambers} oda, ${sliceTotals.tunnels} tünel, ${sliceTotals.metals} metal ` +
      `→ birleşik ${mergedTotals.chambers} oda, ${mergedTotals.tunnels} tünel, ${mergedTotals.metals} metal`
  );
  return {
    slices,
    totals: mergedTotals,
    sliceTotals,
    merged,
    sliceCount,
    // Hangi geometri okundu (rapor notu bunu yazar; ikinci bir denetim yok).
    geometry: geom.shell ? "shell" : "grid",
    geometryReason: geom.reason,
    undergroundOnly,
  };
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

/* ── Dilimler arası birleştirme ──────────────────────────────────────
 *
 * Neden: her dilim KENDİ 2B ızgarasında bağımsız koşuyor, aynı yapı her bantta
 * yeniden bulunuyor. Ölçüldü (tek koridor konmuş sentetik bulut, aynı noktalar):
 * N=4 → 4 tünel · N=8 → 8 · N=16 → 16. Yani ham toplam SİNYALİN değil dilim
 * sayısının fonksiyonuydu (operatör: "her dilimde farklı çıkarıyor").
 *
 * Kural: aynı türdeki iki tespit, ayak izleri örtüşüyor VE bantları KOMŞU ise
 * tek nesnedir. İki şart da gerekli: komşuluk olmasa dikeyde ayrı iki yapı,
 * ayak izi olmasa aynı bantta yan yana iki yapı birleşirdi.
 *
 * Ölçü EN GÜÇLÜ üyeden gelir: birleştirme yeni derinlik/ayak izi UYDURMAZ,
 * yalnız kaç dilimde görüldüğünü (`occurrences`, `slices`) sayar.
 */
export const MERGE_SLICE_WINDOW = 1;

/** İki kutuyu kapsayan en küçük kutu (yalnız kümeleme için; çıktıya yazılmaz). */
const unionBox = (a, b) => ({
  x0: Math.min(a.x0, b.x0),
  x1: Math.max(a.x1, b.x1),
  z0: Math.min(a.z0, b.z0),
  z1: Math.max(a.z1, b.z1),
});

/**
 * Dilim tespitlerini tek nesnede birleştirir.
 *
 * @param {Array} slices - `analyzeDepthSlices` dilimleri ({slice, chambers, tunnels, metals})
 * @param {{sliceWindow?:number}} [opts] - kaç komşu bant birleşebilir (varsayılan 1)
 * @returns {{chambers:Array, tunnels:Array, metals:Array}} birleşik tespitler;
 *   her kayıt `{...det, slice, slices[], occurrences, merged}` taşır
 */
export function mergeSliceOccurrences(slices, opts = {}) {
  const window = Number.isFinite(Number(opts.sliceWindow))
    ? Math.max(0, Math.floor(Number(opts.sliceWindow)))
    : MERGE_SLICE_WINDOW;
  const out = { chambers: [], tunnels: [], metals: [] };
  const list = (Array.isArray(slices) ? slices : []).filter(Boolean);

  for (const kind of Object.keys(STRUCT_FIELD)) {
    const field = STRUCT_FIELD[kind];
    const clusters = [];
    for (const s of list) {
      const ord = Number(s.slice) || 0;
      const items = s[field] || [];
      // idx = tespitin kendi dilimindeki çip sırası; arayüz "hangi çip aynı
      // nesne" sorusunu bu kaynakla cevaplar (ikinci bir eşleme yazılmaz).
      for (let idx = 0; idx < items.length; idx++) {
        const det = items[idx];
        if (!det) continue;
        const box = detectionBox(kind, det);
        // Ölçüsü okunamayan tespit birleştirilmez (kanıt yok → tekrar iddiası yok).
        if (!box) {
          clusters.push({ members: [{ det, ord, idx }], slices: [ord], last: ord, box: null });
          continue;
        }
        let hit = null;
        for (const c of clusters) {
          if (!c.box) continue;
          if (ord - c.last > window) continue;
          const margin = MATCH_MARGIN_RATIO * (boxDiag(c.box) + boxDiag(box));
          if (boxesOverlap(c.box, box, margin)) {
            hit = c;
            break;
          }
        }
        if (!hit) {
          clusters.push({ members: [{ det, ord, idx }], slices: [ord], last: ord, box });
          continue;
        }
        hit.members.push({ det, ord, idx });
        if (!hit.slices.includes(ord)) hit.slices.push(ord);
        hit.last = ord;
        hit.box = unionBox(hit.box, box);
      }
    }

    out[field] = clusters.map((c) => {
      // En güçlü üye temsilcidir: ölçü ve dilim ondan gelir.
      let best = c.members[0];
      for (const m of c.members) {
        if ((Number(m.det.strength) || 0) > (Number(best.det.strength) || 0)) best = m;
      }
      const ords = [...c.slices].sort((a, b) => a - b);
      return {
        ...best.det,
        slice: best.ord,
        slices: ords,
        // Üye kaynakları: dilim + o dilimdeki çip sırası (arayüz rozeti buradan).
        members: c.members.map((m) => ({ slice: m.ord, idx: m.idx })),
        occurrences: c.members.length,
        merged: c.members.length > 1,
      };
    });
  }

  return out;
}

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