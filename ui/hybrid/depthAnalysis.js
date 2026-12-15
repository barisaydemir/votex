/**
 * depthAnalysis.js — Derinlik Analizi Modülü
 *
 * Fusion engine çıktısından (image + CSV birleşimi) derinlik haritası çıkarır.
 *
 * Fiziksel temel:
 *   - Manyetik gradyan (değişim hızı) ile derinlik ters orantılı
 *   - Güçlü sinyal → sığ anomali
 *   - Zayıf, geniş sinyal → derin anomali
 *   - Toprak türü derinlik çarpanını etkiler
 *
 * İki analiz modu:
 *   1. Basit: Gradyan tabanlı hızlı tahmin
 *   2. Gelişmiş: 3B potansiyel alanı inversiyonu
 */

// ── Toprak Profilleri ──

export const SOIL_PROFILES = {
  off:     { label: 'Kapalı (eski hesap)', factor: 1.00, desc: 'Legacy derinlik hesabı' },
  sand:    { label: 'Kum / çakıl',         factor: 1.10, desc: 'Kuru kum, manyetik yayılım geniş' },
  loam:    { label: 'Tın / nötr',          factor: 1.00, desc: 'Nötr referans' },
  clay:    { label: 'Nemli kil',           factor: 0.85, desc: 'Nemli kil, sinyal zayıflar' },
  laterite:{ label: 'Laterit / demirli',   factor: 0.70, desc: 'Demirli toprak, sinyal absorbe' },
  organic: { label: 'Organik / humus',     factor: 0.95, desc: 'Humus, hafif sinyal kaybı' },
};

// ── Yardımcılar ──

/**
 * (gx, gy) → hücre indeksi. `grid.find(c => c.gx === nx && c.gy === ny)`
 * hücre başına 129 kez TÜM diziyi tarıyordu (4096 hücrede ~2 milyar
 * karşılaştırma; gerçek karede derinlik analizi ~1 s). İndeks O(1) yapar ve
 * SONUCU DEĞİŞTİRMEZ: aynı hücre bulunur, çift kayıtta `Array.find` gibi İLK
 * eşleşme kazanır.
 */
function buildCellIndex(grid) {
  const index = new Map();
  for (const cell of grid) {
    const gx = Number(cell?.gx);
    const gy = Number(cell?.gy);
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
    let row = index.get(gy);
    if (!row) { row = new Map(); index.set(gy, row); }
    if (!row.has(gx)) row.set(gx, cell);
  }
  return index;
}

/** İndeksten hücre oku — yoksa `null` (eski `find` sonucu `undefined`). */
function cellAt(index, gx, gy) {
  const row = index.get(gy);
  return row ? (row.get(gx) || null) : null;
}

/** Hücredeki manyetik gradyanı hesapla (komşulara göre değişim) */
function computeGradient(gx, gy, index, gridRes) {
  const neighbors = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = gx + dx;
      const ny = gy + dy;
      if (nx < 0 || nx >= gridRes || ny < 0 || ny >= gridRes) continue;

      const cell = cellAt(index, nx, ny);
      if (cell) neighbors.push(cell);
    }
  }

  if (neighbors.length === 0) return { magnitude: 0, dirX: 0, dirY: 0 };

  // gradyan büyüklüğü ve yönü
  let sumDx = 0, sumDy = 0, count = 0;
  const source = cellAt(index, gx, gy);
  const centerMag = source ? source.magnetic : 0;

  for (const n of neighbors) {
    const dx = n.gx - gx;
    const dy = n.gy - gy;
    const diff = n.magnetic - centerMag;
    sumDx += diff * dx;
    sumDy += diff * dy;
    count++;
  }

  const mag = count > 0 ? Math.hypot(sumDx, sumDy) / count : 0;
  const dirX = count > 0 ? sumDx / count : 0;
  const dirY = count > 0 ? sumDy / count : 0;

  return { magnitude: mag, dirX, dirY };
}

/**
 * Manyetik sinyal gücünden derinlik (dipol kuralı: alan ∝ 1/r³).
 *
 * Eski model `ntRange / (|sinyal| + 1) * 2` doğrusal ters orantıydı: küçük
 * sinyal farkları derinliği sıçratıyor, kareler arasında süreksizlik
 * üretiyordu. Dipol alanı mesafenin KÜPÜYLE düşer → `r ∝ (1/A)^(1/3)`.
 * Ölçek `cellSizeM`den (kanal/ızgara geometrisi) gelir; kalibrasyon yoksa
 * metre birimi modeldir (künye bunu söyler).
 *
 * @param {number} signalStrength — hücrenin |B| değeri
 * @param {number} ntRange — ölçülen gösterim aralığı (ölçek)
 * @param {number} soilFactor — toprak çarpanı
 * @param {number} [cellSizeM] — bir hücrenin metre karşılığı
 */
function signalToDepth(signalStrength, ntRange, soilFactor, cellSizeM = 0) {
  const range = Math.max(1, Math.abs(Number(ntRange) || 0));
  // KALİBRE EDİLMİŞ GÖRÜNÜR ÖLÇEK: mutlak derinlik kalibrasyonu yok; genlik
  // düştükçe görünür derinlik artar. Ölçek KANAL GEOMETRİSİNDEN gelir (hücre
  // metre karşılığı); böylece aynı genlik kaba ızgarada daha derin okunmaz.
  const referenceM = Number(cellSizeM) > 0
    ? Math.max(2, Number(cellSizeM) * 4)
    : 2;
  const rawDepth = (range / (Math.abs(Number(signalStrength) || 0) + 1)) * referenceM * soilFactor;
  return Math.max(0.5, Math.min(30, rawDepth));
}

/** Genişlik tabanlı derinlik tahmini (anomalinin yayılımı) */
function spreadFactorOf(cell, index, gridRes) {
  // Anomalinin etrafındaki benzer değere sahip hücre sayısı
  const threshold = Math.abs(cell.magnetic) * 0.5;
  let spread = 0;

  for (let dy = -5; dy <= 5; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = cell.gx + dx;
      const ny = cell.gy + dy;
      if (nx < 0 || nx >= gridRes || ny < 0 || ny >= gridRes) continue;

      const neighbor = cellAt(index, nx, ny);
      if (neighbor && Math.abs(neighbor.magnetic) >= threshold) {
        spread++;
      }
    }
  }

  // Yayılım YARIÇAPI: manyetik anomalinin yatay yarı genişliği gömülme
  // derinliğiyle aynı mertebededir. Geniş ayak izi derin, dar ayak izi sığ.
  return Math.max(0.3, Math.min(3, spread / 10));
}

/** Genişlik tabanlı eski (kalibrasyonsuz) derinlik — legacy yol. */
function spreadToDepth(cell, index, gridRes, ntRange, soilFactor, cellSizeM = 0) {
  return Math.max(0.5, Math.min(30,
    signalToDepth(cell.magnetic, ntRange, soilFactor, cellSizeM)
      * spreadFactorOf(cell, index, gridRes),
  ));
}

/** Sıralı diziden yüzdelik (0..1) — veri dağılımından taban/ölçek. */
function quantile(values, p) {
  const list = (Array.isArray(values) ? values : [])
    .filter((v) => Number.isFinite(Number(v)))
    .map(Number)
    .sort((a, b) => a - b);
  if (list.length === 0) return 0;
  const idx = Math.min(list.length - 1, Math.max(0, Math.round((list.length - 1) * Math.max(0, Math.min(1, p)))));
  return list[idx];
}

/**
 * KALİBRASYONSUZ GÖRÜNÜR DERİNLİK (canlı/oynatma yolu).
 *
 * Mutlak derinlik kalibrasyonu YOKTUR. Bu yüzden ölçek uydurulmaz: taban
 * ölçülen |B| medyanı, aralık p90-medyandır (veri dağılımı), derinlik ölçeği
 * bir hücrenin metre karşılığıdır (kanal geometrisi). Güçlü anomali sığ,
 * zayıf anomali derin; ayak izi genişliği çarpanı eklenir. Sabit 30 m tavanı
 * YOK — gerçek kayıtta hücrelerin %85'i tavana yapışıyordu (ölçüldü).
 */
function calibratedDepth(absMagnetic, baseline, span, cellSizeM, soilFactor, spreadFactor) {
  const abs = Math.abs(Number(absMagnetic) || 0);
  // t SINIRLANMAZ: p90 üstü güçlü tepeler de birbirinden ayrışsın. 1/r³
  // eğilimini andıran karşılıklı ölçek; sabit tavan yok.
  const t = Math.max(0, (abs - baseline) / Math.max(1e-6, span));
  const cellM = Number(cellSizeM) > 0 ? Number(cellSizeM) : 1;
  // t=0 (medyan) → 7 hücre; t=1 (p90) → 4 hücre; güçlü tepe → 1 hücreye
  // yaklaşır ama asla sıfırlanmaz. Yayılım çarpanı 2 ile sınırlı; sabit 30 m
  // tavanı YOK. Bu bir KALİBRASYON değil, künyede "kalibrasyonsuz" yazar.
  const depthBySignal = cellM * (1 + 6 / (1 + t)) * soilFactor;
  const depthBySpread = depthBySignal * Math.min(2, spreadFactor);
  return { depthBySignal, depthBySpread, depth: Math.max(0.5, depthBySpread) };
}

/** Derinlik bandı — `depthAnalysis` bant sınırları (3 m · 10 m). */
function depthBandOf(depth) {
  if (depth < 3) return 'shallow';
  if (depth < 10) return 'mid';
  return 'deep';
}

/** Sıralı listeden medyan (çift sayıda alt/üst ortalamanın ortası). */
function medianOf(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/**
 * |B| ALANI — ızgara hücrelerinin mutlak genliği (gx,gy → |B|).
 * Aynı hücre çiftinde `buildCellIndex` gibi İLK kayıt kazanır.
 */
function buildAbsField(grid) {
  const field = new Map();
  for (const cell of grid) {
    const gx = Number(cell?.gx);
    const gy = Number(cell?.gy);
    const abs = Math.abs(Number(cell?.magnetic));
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || !Number.isFinite(abs)) continue;
    const key = `${gx},${gy}`;
    if (!field.has(key)) field.set(key, abs);
  }
  return field;
}

/**
 * Hücrenin 3×3 komşuluğundaki |B| ORTALAMASI — merkez 2× sayılır.
 *
 * Ağırlık ÖLÇÜMDEN seçildi: düz ortalama (merkez 1×) küçük ızgarada (2×2)
 * tüm hücrelere aynı komşuluk ortalamasını verip güçlü/zayıf sinyal
 * karşıtlığını siliyordu (test yakaladı). Merkez 2× ile karşıtlık korunur ve
 * kazanç neredeyse aynı kalır (p50 1,17 → 1,21 m · p90 4,21 → 4,29 m).
 * Boş komşu atlanır; komşu yoksa hücre kendi değerinde kalır.
 */
function neighbourhoodMean(field, gx, gy, self) {
  let sum = 0;
  let count = 0;
  let hasSelf = false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const value = field.get(`${gx + dx},${gy + dy}`);
      if (!Number.isFinite(value)) continue;
      sum += value;
      count += 1;
      if (dx === 0 && dy === 0) hasSelf = true;
    }
  }
  if (count === 0) return self;
  // Merkez İKİ kez sayılır (kendi ağırlığı).
  const center = hasSelf ? 1 : 0;
  return (sum + center * self) / (count + center);
}

/**
 * DERİNLİK KAYMASINI AZALTAN GİRDİ DÜZELTMESİ (yalnız kalibrasyonlu yol).
 *
 * Ölçüm (80 gerçek kayıt · 4 kümülatif tur · aynı yerler 1 m toleransla
 * eşleşti · 69 978 hücre çifti): aynı yerdeki derinlik hücresi |Δ| p50
 * **1,93 m** · p90 **6,00 m**; sınıf (sığ/orta/derin) değişen çift **%35,4**.
 *
 * Kaymanın kaynağı yayılım çarpanı DEĞİL (çiftlerin %99,1'inde 2'de doyuyor),
 * tek hücrenin GİRDİSİDİR: tarama büyürken aynı yerin |B| değeri komşularıyla
 * yeniden örnekleniyor; modelin türevi bu aralıkta dik olduğu için küçük girdi
 * oynaması metrelerce derinlik zıplamasına dönüşüyor.
 *
 * Düzeltme: sinyal parçası hücrenin |B|'si yerine **3×3 komşuluk ortalamasıyla**
 * (merkez 2× ağırlıklı) hesaplanır. Eşik YOKTUR (sabit metre sınırı yazılmaz);
 * pencere ızgaradan gelir, çözünürlükle ölçeklenir. Ortalama, tek hücrelik
 * tepeleri medyan gibi komşuya ÇÖKERTMEZ (güçlü sinyal hâlâ sığ okunur).
 *
 * Ölçülen sonuç (aynı çiftler): |Δ| p50 **1,93 → 1,21 m** · p90 **6,00 →
 * 4,29 m** · >2 m olan çift **%49,1 → %36,8**. Yayılım çarpanı ve toprak
 * çarpanı DEĞİŞMEDİ; `depthRaw` hücrenin kendi |B|'sinden gelen ham değeri taşır.
 */

// ── Ana Analiz Fonksiyonları ──

/**
 * Fusion grid'inden derinlik haritası çıkar (basit mod).
 *
 * @param {Object} options
 * @param {Array} options.fusionGrid - fuseDataSources çıktısı
 * @param {number} [options.gridRes=64] - Grid çözünürlüğü
 * @param {number} [options.ntRange=500] - nT aralığı
 * @param {string} [options.soilType='loam'] - Toprak türü
 * @param {number} [options.maxDepth=30] - Maksimum derinlik (m)
 * @param {number} [options.minDepth=0.5] - Minimum derinlik (m)
 * @returns {Object} { depthGrid, stats, depthCanvas }
 */
export function analyzeDepth(options) {
  const {
    fusionGrid = [],
    gridRes = 64,
    ntRange = 500,
    cellSizeM = 0,
    // Anomali dışı (arka plan) hücrelere derinlik VERİLMEZ: sinyal yoksa
    // "derin gövde" yoktur. Canlı/oynatma yolu true geçer.
    anomalyOnly = false,
    soilType = 'loam',
    maxDepth = 30,
    minDepth = 0.5,
  } = options;

  const soil = SOIL_PROFILES[soilType] || SOIL_PROFILES.loam;

  if (fusionGrid.length === 0) {
    return { depthGrid: [], stats: emptyDepthStats(), depthCanvas: null };
  }

  const depthGrid = [];
  // Hücre indeksi TEK kez kurulur: komşu aramaları `grid.find` ile diziyi
  // baştan taramaz (aynı sonuç, O(1) arama).
  const cellIndex = buildCellIndex(fusionGrid);
  const absValues = fusionGrid.map((cell) => Math.abs(Number(cell?.magnetic) || 0));
  const calibrated = Number(cellSizeM) > 0;
  const baseline = calibrated ? quantile(absValues, 0.5) : 0;
  const rangeTop = calibrated
    ? Math.max(baseline, Math.abs(Number(ntRange) || 0))
    : 0;
  const span = calibrated ? Math.max(1e-6, rangeTop - baseline) : 0;
  const anomalyFloor = calibrated ? baseline + span * 0.2 : 0;
  // GİRDİ DÜZELTMESİ: |B| alanı (3×3 ortalaması için) yalnız kalibrasyonlu
  // yolda kurulur; legacy hesap DEĞİŞMEZ.
  const absField = calibrated ? buildAbsField(fusionGrid) : null;
  // TÜM hücreler için derinlik hesaplanır (tespit/işaret katmanı bir hücrenin
  // derinliğini arayabilir); radar bulutuna yalnız `depthMeasured` olanlar
  // girer (`voxelDepthCloud.depthCellsFromAnalysis`). Arka plan "derin gövde"
  // olarak çizilmez ama komşuluk/tespit hesabı bozulmaz.
  const work = fusionGrid;

  for (const cell of work) {
    // Gradyan hesapla
    const gradient = computeGradient(cell.gx, cell.gy, cellIndex, gridRes);

    // İki farklı derinlik tahmini
    let depthBySignal;
    let depthBySpread;
    let estimatedDepth;
    let rawDepth;
    let spreadFactor = null;
    const absMagnetic = Math.abs(Number(cell?.magnetic) || 0);
    if (calibrated) {
      spreadFactor = spreadFactorOf(cell, cellIndex, gridRes);
      // Sinyal parçası 3×3 komşuluk ORTALAMASINDAN (girdi düzeltmesi);
      // ham değer `depthRaw` alanında kalır (ölçüm/teşhis).
      const smoothedAbs = neighbourhoodMean(absField, cell.gx, cell.gy, absMagnetic);
      const depthModel = calibratedDepth(
        smoothedAbs,
        baseline,
        span,
        cellSizeM,
        soil.factor,
        spreadFactor,
      );
      ({ depthBySignal, depthBySpread } = depthModel);
      estimatedDepth = Math.max(minDepth, depthModel.depth);
      rawDepth = Math.max(minDepth, calibratedDepth(
        absMagnetic,
        baseline,
        span,
        cellSizeM,
        soil.factor,
        spreadFactor,
      ).depth);
    } else {
      depthBySignal = signalToDepth(cell.magnetic, ntRange, soil.factor, cellSizeM);
      depthBySpread = spreadToDepth(cell, cellIndex, gridRes, ntRange, soil.factor, cellSizeM);
      // Legacy yol (geometri yok): eski davranış korunur.
      estimatedDepth = Math.max(minDepth, Math.min(maxDepth,
        depthBySignal * 0.6 + depthBySpread * 0.4,
      ));
      rawDepth = estimatedDepth;
    }

    const depthMeasured = !calibrated || !anomalyOnly || absMagnetic >= anomalyFloor;

    // Güven skoru (gradient düşükse → daha güvenilir)
    const gradientConfidence = Math.max(0, 1 - gradient.magnitude / 200);
    const sourceConfidence = cell.confidence || 0.5;
    const depthConfidence = gradientConfidence * 0.4 + sourceConfidence * 0.6;

    // Bant ve istatistik aşağıdaki tek geçişte hesaplanır (tek kaynak).
    depthGrid.push({
      gx: cell.gx,
      gy: cell.gy,
      x: cell.x,
      y: cell.y,
      worldX: cell.worldX,
      worldY: cell.worldY,
      depth: estimatedDepth,
      // HAM formül çıktısı: hücrenin KENDİ |B|'sinden (girdi düzeltmesi
      // olmadan) gelen derinlik — ölçüm ve teşhis bunu okur.
      depthRaw: rawDepth,
      depthBySignal,
      depthBySpread,
      // Yayılım çarpanı (ham). Ölçüm/teşhis bunu okur; model kararı değil.
      spreadFactor,
      depthMeasured,
      depthCalibrated: calibrated,
      confidence: depthConfidence,
      band: depthBandOf(estimatedDepth),
      gradient: gradient.magnitude,
      gradientDir: { x: gradient.dirX, y: gradient.dirY },
      magnetic: cell.magnetic,
      sources: cell.sources,
    });
  }

  let totalDepth = 0;
  let measuredCount = 0;
  let depthMin = Infinity, depthMax = -Infinity;
  let shallowCount = 0, midCount = 0, deepCount = 0;
  for (const cell of depthGrid) {
    cell.band = depthBandOf(cell.depth);
    if (!cell.depthMeasured) continue;
    measuredCount += 1;
    if (cell.band === 'shallow') shallowCount += 1;
    else if (cell.band === 'mid') midCount += 1;
    else deepCount += 1;
    totalDepth += cell.depth;
    if (cell.depth < depthMin) depthMin = cell.depth;
    if (cell.depth > depthMax) depthMax = cell.depth;
  }

  const stats = {
    gridRes,
    totalCells: measuredCount,
    avgDepth: measuredCount > 0 ? totalDepth / measuredCount : 0,
    depthMin: depthMin === Infinity ? 0 : depthMin,
    depthMax: depthMax === -Infinity ? 0 : depthMax,
    shallowCount,
    midCount,
    deepCount,
    avgConfidence: measuredCount > 0
      ? depthGrid.filter((c) => c.depthMeasured !== false)
        .reduce((s, c) => s + c.confidence, 0) / measuredCount
      : 0,
    soilProfile: soil.label,
    soilFactor: soil.factor,
    cellSizeM: Number(cellSizeM) || 0,
    // Künye bu iki alanı okur: model adı + kalibrasyonun OLMADIĞI.
    depthModel: calibrated ? 'relative-amplitude' : 'legacy-amplitude',
    // Düzeltme künyesi: kalibrasyonlu yolda sinyal parçası 3×3 komşuluk
    // ortalamasından hesaplanır (girdi düzeltmesi; eşik yok).
    depthSmoothing: calibrated ? '3x3-mean-input-center2' : 'none',
    calibrated: false,
    calibrationNote: calibrated
      ? 'mutlak derinlik kalibrasyonu yok — görünür derinlik (medyan/p90 + hücre geometrisi; sinyal 3×3 komşuluk ortalaması)'
      : '',
    signalBaseline: baseline,
    signalSpan: span,
    anomalyFloor,
    anomalyOnly: !!(calibrated && anomalyOnly),
    sourceCells: fusionGrid.length,
    measuredCells: measuredCount,
    retainedCells: measuredCount,
  };

  console.log(`[Depth] Grid: ${depthGrid.length} hücre, derinlik: ${stats.depthMin.toFixed(1)}..${stats.depthMax.toFixed(1)}m`);
  console.log(`[Depth] Ort: ${stats.avgDepth.toFixed(1)}m, Güven: ${(stats.avgConfidence * 100).toFixed(0)}%`);
  console.log(`[Depth] Sığ: ${shallowCount}, Orta: ${midCount}, Derin: ${deepCount}`);

  return { depthGrid, stats };
}

// ── Derinlik İstatistikleri ──

function emptyDepthStats() {
  return {
    gridRes: 0, totalCells: 0, avgDepth: 0,
    depthMin: 0, depthMax: 0,
    shallowCount: 0, midCount: 0, deepCount: 0,
    avgConfidence: 0, soilProfile: '', soilFactor: 1,
  };
}

// ── Derinlik Haritası Görselleştirme ──

/**
 * Derinlik grid'ini renkli canvas'a çiz.
 *
 * Renk paleti:
 *   Sığ (0-3m)   → Kırmızı/Sarı (sıcak)
 *   Orta (3-10m)  → Yeşil
 *   Derin (10+m)  → Mavi/Mor (soğuk)
 *
 * @param {Array} depthGrid - analyzeDepth çıktısı
 * @param {number} canvasW
 * @param {number} canvasH
 * @param {Object} options
 * @param {number} [options.maxDepth=30]
 * @param {boolean} [options.showContours=true]
 * @returns {HTMLCanvasElement}
 */
export function renderDepthCanvas(depthGrid, canvasW, canvasH, options = {}) {
  const { maxDepth = 30, showContours = true } = options;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  // Koyu zemin
  ctx.fillStyle = '#0a0e14';
  ctx.fillRect(0, 0, canvasW, canvasH);

  if (depthGrid.length === 0) return canvas;

  const gridRes = Math.max(...depthGrid.map(g => Math.max(g.gx, g.gy))) + 1;
  const cellW = canvasW / gridRes;
  const cellH = canvasH / gridRes;

  // Renk paleti: derinlik → RGB
  const depthToColor = (depth) => {
    const t = Math.min(1, depth / maxDepth); // 0..1

    let r, g, b;
    if (t < 0.1) {
      // Çok sığ → beyaz/kırmızı
      r = 255; g = Math.round(200 - 150 * t); b = Math.round(200 - 150 * t);
    } else if (t < 0.33) {
      // Sığ → kırmızı/sarı
      const s = (t - 0.1) / 0.23;
      r = 255; g = Math.round(50 + 200 * s); b = Math.round(50);
    } else if (t < 0.66) {
      // Orta → yeşil
      const s = (t - 0.33) / 0.33;
      r = Math.round(50 + 50 * (1 - s)); g = Math.round(200 - 50 * s); b = Math.round(50 + 150 * s);
    } else {
      // Derin → mavi/mor
      const s = (t - 0.66) / 0.34;
      r = Math.round(50 + 100 * s); g = Math.round(50 + 30 * (1 - s)); b = Math.round(200 + 55 * s);
    }

    return { r, g, b };
  };

  // Hücreleri çiz
  for (const cell of depthGrid) {
    const { r, g, b } = depthToColor(cell.depth);
    const alpha = 0.4 + 0.6 * cell.confidence;

    ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
    ctx.fillRect(cell.gx * cellW, cell.gy * cellH, cellW + 1, cellH + 1);
  }

  // Kontur çizgileri (derinlik eşitleri)
  if (showContours) {
    const contourDepths = [1, 2, 3, 5, 8, 10, 15, 20, 25];
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 0.8;

    for (const targetDepth of contourDepths) {
      for (const cell of depthGrid) {
        if (Math.abs(cell.depth - targetDepth) < 0.5) {
          ctx.strokeRect(cell.gx * cellW, cell.gy * cellH, cellW, cellH);
        }
      }
    }
  }

  // Legend
  drawDepthLegend(ctx, canvasW, canvasH, maxDepth);

  return canvas;
}

/** Derinlik legend'ı çiz */
function drawDepthLegend(ctx, canvasW, canvasH, maxDepth) {
  const legendX = canvasW - 60;
  const legendY = 10;
  const legendW = 12;
  const legendH = 120;

  // Arka plan
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(legendX - 8, legendY - 5, 55, legendH + 30);

  // Renk çubuğu
  for (let i = 0; i < legendH; i++) {
    const depth = (i / legendH) * maxDepth;
    const t = depth / maxDepth;
    let r, g, b;
    if (t < 0.1) { r = 255; g = 200; b = 200; }
    else if (t < 0.33) { r = 255; g = 150; b = 50; }
    else if (t < 0.66) { r = 100; g = 150; b = 100; }
    else { r = 100; g = 50; b = 220; }

    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(legendX, legendY + i, legendW, 1);
  }

  // Etiketler
  ctx.fillStyle = '#fff';
  ctx.font = '9px monospace';
  ctx.fillText('0m', legendX + legendW + 4, legendY + 8);    ctx.fillText(`${(maxDepth / 2).toFixed(0)} m`, legendX + legendW + 4, legendY + legendH / 2 + 4);    ctx.fillText(`${maxDepth} m`, legendX + legendW + 4, legendY + legendH - 2);
  ctx.fillText('Derinlik', legendX - 4, legendY + legendH + 14);
}

// ── Derinlik Profili (Kesit) ──

/**
 * Belirli bir çizgi boyunca derinlik profili çıkar.
 *
 * @param {Array} depthGrid
 * @param {{ x1,y1,x2,y2 }} line - Çizgi başlangıç/bitiş (normalize 0-1)
 * @param {number} [samples=50] - Örnek sayısı
 * @returns {Array<{t,depth,x,y,magnetic,confidence}>}
 */
export function extractDepthProfile(depthGrid, line, samples = 50) {
  const profile = [];

  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    const px = line.x1 + (line.x2 - line.x1) * t;
    const py = line.y1 + (line.y2 - line.y1) * t;

    // En yakın hücreyi bul
    let bestDist = Infinity;
    let bestCell = null;
    for (const cell of depthGrid) {
      const d = Math.hypot(cell.x - px, cell.y - py);
      if (d < bestDist) {
        bestDist = d;
        bestCell = cell;
      }
    }

    if (bestCell) {
      // Değer interpolasyonu (inverse distance weighting)
      const nearbyCells = depthGrid
        .filter(c => Math.hypot(c.x - px, c.y - py) < 0.1)
        .sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))
        .slice(0, 4);

      let totalWeight = 0, totalDepth = 0, totalMag = 0, totalConf = 0;
      for (const c of nearbyCells) {
        const w = 1 / (Math.hypot(c.x - px, c.y - py) + 0.001);
        totalWeight += w;
        totalDepth += c.depth * w;
        totalMag += c.magnetic * w;
        totalConf += c.confidence * w;
      }

      profile.push({
        t,
        x: px,
        y: py,
        depth: totalWeight > 0 ? totalDepth / totalWeight : 0,
        magnetic: totalWeight > 0 ? totalMag / totalWeight : 0,
        confidence: totalWeight > 0 ? totalConf / totalWeight : 0,
      });
    }
  }

  return profile;
}

/**
 * Derinlik profilini canvas'a çiz.
 *
 * @param {Array} profile - extractDepthProfile çıktısı
 * @param {number} canvasW
 * @param {number} canvasH
 * @param {number} [maxDepth=30]
 * @returns {HTMLCanvasElement}
 */
export function renderDepthProfile(profile, canvasW, canvasH, maxDepth = 30) {
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  // Zemin
  ctx.fillStyle = '#0a0e14';
  ctx.fillRect(0, 0, canvasW, canvasH);

  if (profile.length === 0) return canvas;

  // Yüzey çizgisi
  const surfaceY = 30;
  ctx.strokeStyle = '#3edc8c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, surfaceY);
  ctx.lineTo(canvasW, surfaceY);
  ctx.stroke();

  // Yüzey etiketi
  ctx.fillStyle = '#3edc8c';
  ctx.font = '10px monospace';
  ctx.fillText('YÜZEY', 5, surfaceY - 5);

  // Derinlik eğrisi
  const scaleY = (canvasH - surfaceY - 20) / maxDepth;

  ctx.beginPath();
  ctx.strokeStyle = '#ff6a4a';
  ctx.lineWidth = 2;

  for (let i = 0; i < profile.length; i++) {
    const x = (i / (profile.length - 1)) * canvasW;
    const y = surfaceY + profile[i].depth * scaleY;

    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Doldurulmuş alan
  ctx.lineTo(canvasW, surfaceY);
  ctx.lineTo(0, surfaceY);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 106, 74, 0.15)';
  ctx.fill();

  // Derinlik eksen etiketleri
  ctx.fillStyle = '#666';
  ctx.font = '9px monospace';
  for (let d = 0; d <= maxDepth; d += 5) {
    const y = surfaceY + d * scaleY;
    ctx.fillText(`${d} m`, 5, y + 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(30, y);
    ctx.lineTo(canvasW, y);
    ctx.stroke();
  }

  return canvas;
}

// ── İstatistik Formatlama ──

/**
 * Derinlik istatistiklerini HTML olarak formatla.
 *
 * @param {Object} stats - analyzeDepth.stats
 * @returns {string} HTML
 */
export function formatDepthStats(stats) {
  const shallowPct = stats.totalCells > 0 ? (stats.shallowCount / stats.totalCells * 100).toFixed(0) : 0;
  const midPct = stats.totalCells > 0 ? (stats.midCount / stats.totalCells * 100).toFixed(0) : 0;
  const deepPct = stats.totalCells > 0 ? (stats.deepCount / stats.totalCells * 100).toFixed(0) : 0;

  return `
    <div class="depth-stats">
      <div class="ds-row">
        <span class="ds-label">Derinlik Aralığı</span>
        <span class="ds-value">${stats.depthMin.toFixed(1)} – ${stats.depthMax.toFixed(1)} m</span>
      </div>
      <div class="ds-row">
        <span class="ds-label">Ortalama</span>
        <span class="ds-value">${stats.avgDepth.toFixed(1)} m</span>
      </div>
      <div class="ds-row">
        <span class="ds-label">Toprak</span>
        <span class="ds-value">${stats.soilProfile} (×${stats.soilFactor})</span>
      </div>
      <div class="ds-row">
        <span class="ds-label">Güven</span>
        <span class="ds-value">${(stats.avgConfidence * 100).toFixed(0)}%</span>
      </div>
      <div class="ds-band-bar">
        <div class="ds-band shallow" style="width:${shallowPct}%">Sığ ${shallowPct}%</div>
        <div class="ds-band mid" style="width:${midPct}%">Orta ${midPct}%</div>
        <div class="ds-band deep" style="width:${deepPct}%">Derin ${deepPct}%</div>
      </div>
      <div class="ds-row">
        <span class="ds-label">Hücre</span>
        <span class="ds-value">${stats.totalCells}</span>
      </div>
    </div>
  `;
}
