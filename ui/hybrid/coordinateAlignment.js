/**
 * coordinateAlignment.js — Koordinat Hizalama Modülü
 *
 * Proton ELIC ekran görüntüsü (piksel koordinatları) ile
 * CSV sensör verisi (X,Y,Z metre/piksel) arasında koordinat dönüşümü yapar.
 *
 * İki hizalama modu:
 *   1. Otomatik: Sınır kutularından (bounds) otomatik eşleme
 *   2. Manuel: en az `MIN_CONTROL_POINTS` (4) referans noktası ile doğrusal
 *      dönüşüm — altındaki hizalamalar REDDEDİLİR (bkz. sabit açıklaması)
 *      ve artığı diğerlerinden ayrışan nokta `suspectPoint()` ile işaretlenir
 */

// ── Yardımcılar ──

/** Noktadan dikdörtgene uzaklık */
function pointToRectDist(px, py, rx, ry, rw, rh) {
  const dx = Math.max(rx - px, 0, px - (rx + rw));
  const dy = Math.max(ry - py, 0, py - (ry + rh));
  return Math.hypot(dx, dy);
}

/** Doğrusal regresyon: y = a*x + b */
function linearRegression(points) {
  const n = points.length;
  if (n < 2) return { a: 0, b: 0, r2: 0 };
  let sx = 0, sy = 0, sxy = 0, sx2 = 0, sy2 = 0;
  for (const { x, y } of points) {
    sx += x; sy += y; sxy += x * y; sx2 += x * x; sy2 += y * y;
  }
  const denom = n * sx2 - sx * sx;
  if (Math.abs(denom) < 1e-10) return { a: 0, b: sy / n, r2: 0 };
  const a = (n * sxy - sx * sy) / denom;
  const b = (sy - a * sx) / n;
  const ssRes = points.reduce((s, { x, y }) => s + (y - (a * x + b)) ** 2, 0);
  const ssTot = sy2 - sy * sy / n;
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
  return { a, b, r2 };
}

// ── Asgari Nokta Sayısı ──

/**
 * Manuel hizalama için gereken EN AZ referans noktası.
 *
 * 2 nokta doğrusal bir dönüşümü TAM çözer: artık (residual) tanım gereği sıfır
 * çıkar, yani RMSE yanlış eşleştirilmiş noktaları da "mükemmel" gösterir.
 * 3 nokta da ölçek/eksen hatasını göremez. 4 noktada denklem sistemi fazla
 * belirlenmiş olur ve RMSE gerçek bir hata ölçüsüne dönüşür; bu yüzden bu
 * sayının altındaki hizalamalar UYGULANMAZ ve kullanıcı kalite uyarısı görür.
 */
export const MIN_CONTROL_POINTS = 4;

/**
 * Referans noktalarından image→CSV doğrusal dönüşümünü kur (saf).
 *
 * `computeManualTransform` ve şüpheli çözümlemesi (`suspectArbitration.js`)
 * AYNI matematiği kullanmak zorundadır. Çözümlemede hipotez dönüşümleri asgari
 * nokta sayısının ALTINDA olabilir (4 noktada bir aday dışlannca 3 nokta kalır),
 * bu yüzden bu fonksiyon kapı UYGULAMAZ: `MIN_CONTROL_POINTS` kapısı kullanıcıya
 * dönük kalite iddialarını korur, dış veriyle (CSV alanı) puanlanan hipotezleri
 * değil.
 *
 * @param {Array<{imageX,imageY,csvX,csvY}>} controlPoints
 * @returns {{scaleX,scaleY,offsetX,offsetY,rmse,r2X,r2Y}}
 */
export function fitTransform(controlPoints = []) {
  if (controlPoints.length < 2) {
    return { scaleX: 0, scaleY: 0, offsetX: 0, offsetY: 0, rmse: 0, r2X: 0, r2Y: 0 };
  }

  const xReg = linearRegression(controlPoints.map(p => ({ x: p.imageX, y: p.csvX })));
  const yReg = linearRegression(controlPoints.map(p => ({ x: p.imageY, y: p.csvY })));

  let sumSqErr = 0;
  for (const p of controlPoints) {
    const predX = xReg.a * p.imageX + xReg.b;
    const predY = yReg.a * p.imageY + yReg.b;
    sumSqErr += (predX - p.csvX) ** 2 + (predY - p.csvY) ** 2;
  }

  return {
    scaleX: xReg.a,
    scaleY: yReg.a,
    offsetX: xReg.b,
    offsetY: yReg.b,
    rmse: Math.sqrt(sumSqErr / controlPoints.length),
    r2X: xReg.r2,
    r2Y: yReg.r2,
  };
}

// ── Şüpheli Nokta Eşikleri ──

/**
 * Bir noktanın "şüpheli" sayılması için gereken EN AZ artık (metre).
 * Bunun altındaki sapmalar ölçüm/enterpolasyon gürültüsüdür; kullanıcıyı
 * gereksiz yere nokta silmeye itmemek için uyarı gösterilmez.
 */
export const SUSPECT_RESIDUAL_M = 1.0;

/**
 * En kötü noktanın artığı, diğer noktaların ORTALAMA artığının en az bu katı
 * olmalıdır. Tek başına büyük artık, diğerleri de kötüyken "aykırı" demek
 * değildir: o durumda sorun tek noktada değil, hizalamanın bütünündedir.
 */
export const SUSPECT_RATIO = 2.5;

// ── Ana Sınıf ──

/**
 * Koordinat hizalama motoru.
 *
 * İki veri kümesi arasındaki dönüşümü hesaplar:
 *   - Image grid: { x: 0..1, y: 0..1 } (normalize piksel)
 *   - CSV verisi: { x: metre, y: metre } (havuz-relative)
 */
export class CoordinateAligner {
  constructor() {
    /** @type {{ xMin,xMax,yMin,yMax }} Image sınırları (normalize) */
    this.imageBounds = null;
    /** @type {{ xMin,xMax,yMin,yMax }} CSV sınırları (metre) */
    this.csvBounds = null;
    /** @type {{ scaleX,scaleY,offsetX,offsetY }|null} Otomatik dönüşüm */
    this.transform = null;
    /** @type {Array<{imageX,imageY,csvX,csvY}>} Manuel referans noktaları */
    this.controlPoints = [];
    /** @type {'auto'|'manual'|null} Aktif mod */
    this.mode = null;
    /** @type {number} Hata (RMSE) */
    this.rmse = 0;
  }

  // ── 1. Otomatik Hizalama ──

  /**
   * Sınır kutularından otomatik hizalama.
   *
   * Image grid koordinatları (0-1 arası normalize) ile
   * CSV metre koordinatları arasında doğrusal dönüşüm kurar.
   *
   * @param {{ xMin,xMax,yMin,yMax }} imgBounds - Image grid sınırları
   * @param {{ xMin,xMax,yMin,yMax }} csvBounds - CSV metre sınırları
   * @returns {{ scaleX,scaleY,offsetX,offsetY,r2X,r2Y }}
   */
  autoAlign(imgBounds, csvBounds) {
    this.imageBounds = imgBounds;
    this.csvBounds = csvBounds;
    this.mode = 'auto';

    const imgW = imgBounds.xMax - imgBounds.xMin || 1;
    const imgH = imgBounds.yMax - imgBounds.yMin || 1;
    const csvW = csvBounds.xMax - csvBounds.xMin || 1;
    const csvH = csvBounds.yMax - csvBounds.yMin || 1;

    // Ölçek: 1 image birimi = ? metre
    const scaleX = csvW / imgW;
    const scaleY = csvH / imgH;

    // Ofset: image sol-üstü → CSV sol-üstü
    const offsetX = csvBounds.xMin - imgBounds.xMin * scaleX;
    const offsetY = csvBounds.yMin - imgBounds.yMin * scaleY;

    this.transform = { scaleX, scaleY, offsetX, offsetY };
    this.rmse = 0; // Otomatik modda hata tahmini yok

    console.log(`[CoordAlign] Otomatik: scaleX=${scaleX.toFixed(4)}, scaleY=${scaleY.toFixed(4)}`);
    console.log(`[CoordAlign] offsetX=${offsetX.toFixed(2)}, offsetY=${offsetY.toFixed(2)}`);

    return { ...this.transform, r2X: 1, r2Y: 1 };
  }

  // ── 2. Manuel Hizalama (3 Nokta) ──

  /**
   * Manuel referans noktaları ekle.
   * En az 2, en iyi 3-4 nokta ile projektif hizalama.
   *
   * @param {number} imageX - Image koordinatı X (piksel veya normalize)
   * @param {number} imageY - Image koordinatı Y
   * @param {number} csvX - CSV koordinatı X (metre)
   * @param {number} csvY - CSV koordinatı Y (metre)
   */
  addControlPoint(imageX, imageY, csvX, csvY) {
    // Mükerrer nokta kontrolü
    const existing = this.controlPoints.find(
      p => Math.abs(p.imageX - imageX) < 0.001 && Math.abs(p.imageY - imageY) < 0.001
    );
    if (existing) {
      existing.csvX = csvX;
      existing.csvY = csvY;
      console.log(`[CoordAlign] Referans güncellendi: (${imageX.toFixed(2)}, ${imageY.toFixed(2)}) → (${csvX.toFixed(1)}, ${csvY.toFixed(1)})`);
    } else {
      this.controlPoints.push({ imageX, imageY, csvX, csvY });
      console.log(`[CoordAlign] Referans eklendi: (${imageX.toFixed(2)}, ${imageY.toFixed(2)}) → (${csvX.toFixed(1)}, ${csvY.toFixed(1)})`);
    }

    // Dönüşüm yalnız asgari nokta sayısına ulaşınca hesaplanır.
    if (this.controlPoints.length >= MIN_CONTROL_POINTS) {
      return this.computeManualTransform();
    }
    return null;
  }

  /**
   * Manuel referans noktalarını kaldır.
   */
  clearControlPoints() {
    this.controlPoints = [];
    this.transform = null;
    this.mode = null;
    this.rmse = 0;
  }

  /**
   * Referans noktalarından doğrusal dönüşüm hesapla.
   * xCSV = scaleX * xImg + offsetX
   * yCSV = scaleY * yImg + offsetY
   *
   * @returns {{ scaleX,scaleY,offsetX,offsetY,rmse,r2X,r2Y }}
   */
  computeManualTransform() {
    if (this.controlPoints.length < MIN_CONTROL_POINTS) {
      // Yetersiz referans: dönüşüm ÜRETİLMEZ. 2-3 noktanın artığı sıfır
      // olacağı için hesaplanan "mükemmel" dönüşüm hatalı eşleştirmeyi doğru
      // sanmaya yol açardı; çağıran taraf bunun yerine uyarı gösterir.
      if (this.mode === 'manual') {
        this.transform = null;
        this.mode = null;
        this.rmse = 0;
      }
      return null;
    }

    this.mode = 'manual';

    // Dönüşümün TEK kaynağı `fitTransform` — çözümleme de aynı fonksiyonu okur.
    const fit = fitTransform(this.controlPoints);
    this.transform = {
      scaleX: fit.scaleX,
      scaleY: fit.scaleY,
      offsetX: fit.offsetX,
      offsetY: fit.offsetY,
    };
    this.rmse = fit.rmse;

    console.log(`[CoordAlign] Manuel: scaleX=${fit.scaleX.toFixed(4)}, scaleY=${fit.scaleY.toFixed(4)}`);
    console.log(`[CoordAlign] RMSE=${this.rmse.toFixed(3)}m, R²x=${fit.r2X.toFixed(4)}, R²y=${fit.r2Y.toFixed(4)}`);

    return { ...this.transform, rmse: this.rmse, r2X: fit.r2X, r2Y: fit.r2Y };
  }

  // ── 2b. Artık (Residual) Analizi — şüpheli referans noktası ──

  /**
   * Her referans noktasının artığı: kullanıcının girdiği CSV koordinatı ile
   * dönüşümün o nokta için ürettiği koordinat arasındaki mesafe (metre).
   *
   * Dönüşüm `computeManualTransform` içinde en küçük kareler ile kurulduğu
   * için her nokta sonuca biraz çekilir; bu yüzden artık tek tek okunur ve
   * en büyüğü diğerleriyle karşılaştırılır (bkz. `suspectPoint`).
   *
   * @returns {Array<{index:number,residual:number,dx:number,dy:number,
   *   csvX:number,csvY:number,predictedX:number,predictedY:number}>}
   */
  pointResiduals() {
    if (this.mode !== 'manual' || !this.transform) return [];
    if (this.controlPoints.length < MIN_CONTROL_POINTS) return [];

    const { scaleX, scaleY, offsetX, offsetY } = this.transform;
    return this.controlPoints.map((p, index) => {
      const predictedX = scaleX * p.imageX + offsetX;
      const predictedY = scaleY * p.imageY + offsetY;
      const dx = predictedX - p.csvX;
      const dy = predictedY - p.csvY;
      return {
        index,
        residual: Math.hypot(dx, dy),
        dx,
        dy,
        csvX: p.csvX,
        csvY: p.csvY,
        predictedX,
        predictedY,
      };
    });
  }

  /**
   * Şüpheli referans noktaları: artığı diğerlerinden belirgin şekilde ayrışan
   * noktalar, en büyük artıktan küçüğe sıralı. Hiçbiri ayrışmıyorsa boş dizi.
   *
   * Ölçüt iki kapıdan geçer (bkz. `SUSPECT_RESIDUAL_M`, `SUSPECT_RATIO`):
   *   - artık en az 1 m olmalı (altı tıklama/ölçüm gürültüsüdür), ve
   *   - diğer noktaların ortalama artığının en az 2.5 katı olmalı.
   * Böylece dört nokta da aynı yönde kaymışsa (hizalama bütün olarak kötü)
   * kullanıcıya yanlışlıkla "şu noktayı sil" denmez.
   *
   * DİKKAT: 4 noktada tek bir yanlış nokta, en küçük kareler dönüşümünü ikiye
   * böler; iki nokta EŞİT artık verebilir (hangisinin yanlış olduğu veriden
   * çıkarılamaz). Bu yüzden dönüş tekil değil KÜME'dir ve arayüz "P3 ve P4
   * çelişiyor" diyebilir.
   *
   * @returns {Array<{index:number,residual:number,dx:number,dy:number,
   *   othersMean:number,threshold:number,ratio:number,label:string}>}
   */
  suspectPoints() {
    const residuals = this.pointResiduals();
    if (residuals.length === 0) return [];

    const sorted = [...residuals].sort((a, b) => b.residual - a.residual);
    const worst = sorted[0];
    const others = sorted.slice(1);
    const othersMean = others.reduce((s, r) => s + r.residual, 0) / (others.length || 1);
    const threshold = Math.max(SUSPECT_RESIDUAL_M, othersMean * SUSPECT_RATIO);

    if (!(worst.residual > threshold)) return [];

    return sorted
      .filter(r => r.residual > threshold)
      .map(r => ({
        ...r,
        othersMean,
        threshold,
        ratio: othersMean > 0 ? r.residual / othersMean : Infinity,
        label: `P${r.index + 1}`,
      }));
  }

  /**
   * Silinmesi önerilecek nokta: şüphelilerin en büyük artıklısı, yoksa null.
   *
   * @returns {{index:number,residual:number,othersMean:number,threshold:number,
   *   ratio:number,label:string}|null}
   */
  suspectPoint() {
    return this.suspectPoints()[0] || null;
  }

  // ── 3. Dönüşüm Fonksiyonları ──

  /**
   * Image koordinatını CSV (metre) koordinatına çevir.
   *
   * @param {number} imgX - Image X (0-1 normalize veya piksel)
   * @param {number} imgY - Image Y
   * @returns {{ x: number, y: number }} Metre koordinatı
   */
  imageToCsv(imgX, imgY) {
    if (!this.transform) {
      console.warn('[CoordAlign] Dönüşüm henüz hesaplanmadı');
      return { x: imgX, y: imgY };
    }
    return {
      x: this.transform.scaleX * imgX + this.transform.offsetX,
      y: this.transform.scaleY * imgY + this.transform.offsetY,
    };
  }

  /**
   * CSV (metre) koordinatını image koordinatına çevir.
   *
   * @param {number} csvX - Metre X
   * @param {number} csvY - Metre Y
   * @returns {{ x: number, y: number }} Image koordinatı
   */
  csvToImage(csvX, csvY) {
    if (!this.transform) {
      console.warn('[CoordAlign] Dönüşüm henüz hesaplanmadı');
      return { x: csvX, y: csvY };
    }
    const { scaleX, scaleY, offsetX, offsetY } = this.transform;
    return {
      x: (csvX - offsetX) / (scaleX || 1),
      y: (csvY - offsetY) / (scaleY || 1),
    };
  }

  // ── 4. Toplu Dönüşüm ──

  /**
   * Tüm image grid noktalarını CSV koordinatına çevir.
   *
   * @param {Array<{x,y,...}>} imageGrid - Image grid noktaları
   * @returns {Array<{csvX,csvY,...}>} CSV koordinatlı noktalar
   */
  transformImageGrid(imageGrid) {
    return imageGrid.map(p => {
      const csv = this.imageToCsv(p.x, p.y);
      return { ...p, csvX: csv.x, csvY: csv.y };
    });
  }

  /**
   * Tüm CSV noktalarını image koordinatına çevir.
   *
   * @param {Array<{x,y,...}>} csvPoints - CSV noktaları
   * @returns {Array<{imgX,imgY,...}>} Image koordinatlı noktalar
   */
  transformCsvPoints(csvPoints) {
    return csvPoints.map(p => {
      const img = this.csvToImage(p.x, p.y);
      return { ...p, imgX: img.x, imgY: img.y };
    });
  }

  // ── 5. Kalite Metrikleri ──

  /**
   * Hizalama kalitesini değerlendir.
   *
   * @returns {{ quality: 'iyi'|'orta'|'kötü', score: number, details: string }}
   */
  qualityCheck() {
    if (!this.transform) {
      const have = this.controlPoints.length;
      return {
        quality: 'kötü',
        score: 0,
        details: have > 0
          ? `Yetersiz referans: ${have}/${MIN_CONTROL_POINTS} nokta — en az ${MIN_CONTROL_POINTS} nokta gerekli, hizalama uygulanmaz`
          : 'Dönüşüm hesaplanmadı',
        providedPoints: have,
        requiredPoints: MIN_CONTROL_POINTS,
        suspect: null,
        suspects: [],
      };
    }

    let score = 0;
    const details = [];

    // 1. Referans nokta sayısı
    const cpCount = this.controlPoints.length;
    if (this.mode === 'auto') {
      score += 60; // Otomatik mod varsayılan güvenilir
      details.push('Otomatik mod (sınır bazlı)');
    } else if (cpCount >= 5) {
      score += 40;
      details.push(`${cpCount} referans noktası (yeterli)`);
    } else if (cpCount >= MIN_CONTROL_POINTS) {
      score += 30;
      details.push(`${cpCount} referans noktası (asgari)`);
    } else {
      details.push(`${cpCount} referans noktası (yetersiz — en az ${MIN_CONTROL_POINTS})`);
    }

    // 2. RMSE (manuel modda). Ölçülmüş bir değerdir: 0 = kusursuz eşleşme,
    // bu yüzden sıfırı "ölçüm yok" sayan `> 0` koşulu kullanılmaz.
    if (this.mode === 'manual' && Number.isFinite(this.rmse)) {
      if (this.rmse < 0.5) { score += 40; details.push(`RMSE=${this.rmse.toFixed(2)} m (mükemmel)`); }
      else if (this.rmse < 2) { score += 25; details.push(`RMSE=${this.rmse.toFixed(2)} m (iyi)`); }
      else if (this.rmse < 5) { score += 10; details.push(`RMSE=${this.rmse.toFixed(2)} m (orta)`); }
      else { details.push(`RMSE=${this.rmse.toFixed(2)} m (kötü)`); }
    } else if (this.mode === 'auto') {
      score += 40; // Otomatik modda RMSE yok
    }

    // 3. Ölçek tutarlılığı
    if (this.transform) {
      const ratio = this.transform.scaleX / (this.transform.scaleY || 1);
      if (ratio > 0.8 && ratio < 1.2) {
        score += 20;
        details.push(`Ölçek oranı=${ratio.toFixed(2)} (tutarlı)`);
      } else {
        details.push(`Ölçek oranı=${ratio.toFixed(2)} (tutarlı değil)`);
      }
    }

    // 4. Şüpheli referans noktaları (artığı diğerlerinden ayrışanlar)
    const suspects = this.suspectPoints();
    if (suspects.length > 0) {
      score = Math.max(0, score - (suspects.length === 1 ? 25 : 35));
      const worst = suspects[0];
      const names = suspects.map(s => s.label).join(' ve ');
      details.push(
        `⚠ ${names} şüpheli: ${worst.label} ${worst.residual.toFixed(1)} m sapıyor, ` +
        `diğer ${cpCount - suspects.length} nokta ortalama ${worst.othersMean.toFixed(1)} m — ` +
        `muhtemelen yanlış eşleşti, silmeyi deneyin`
      );
    }

    // 100'yi aşmaması için sınırla
    score = Math.min(score, 100);

    const quality = score >= 70 ? 'iyi' : score >= 40 ? 'orta' : 'kötü';

    console.log(`[CoordAlign] Kalite: ${quality} (${score}/100) — ${details.join(', ')}`);

    return { quality, score, details: details.join(' · '), suspect: this.suspectPoint(), suspects };
  }

  // ── 6. JSON Serileştirme ──

  toJSON() {
    return {
      mode: this.mode,
      transform: this.transform,
      imageBounds: this.imageBounds,
      csvBounds: this.csvBounds,
      controlPoints: this.controlPoints,
      rmse: this.rmse,
    };
  }

  static fromJSON(data) {
    const aligner = new CoordinateAligner();
    aligner.mode = data.mode;
    aligner.transform = data.transform;
    aligner.imageBounds = data.imageBounds;
    aligner.csvBounds = data.csvBounds;
    aligner.controlPoints = data.controlPoints || [];
    aligner.rmse = data.rmse || 0;
    return aligner;
  }
}

// ── Kolaylık Fonksiyonları ──

/**
 * Image grid ve CSV verisinden otomatik hizalama oluştur.
 *
 * @param {Array} imageGrid - extractMagneticGrid çıktısı
 * @param {Array} csvPoints - CSV noktaları [{x,y,magnetic}]
 * @returns {CoordinateAligner}
 */
export function autoAlignFromData(imageGrid, csvPoints) {
  const aligner = new CoordinateAligner();

  // Image sınırları
  const imgBounds = {
    xMin: Math.min(...imageGrid.map(p => p.x)),
    xMax: Math.max(...imageGrid.map(p => p.x)),
    yMin: Math.min(...imageGrid.map(p => p.y)),
    yMax: Math.max(...imageGrid.map(p => p.y)),
  };

  // CSV sınırları
  const csvBounds = {
    xMin: Math.min(...csvPoints.map(p => p.x)),
    xMax: Math.max(...csvPoints.map(p => p.x)),
    yMin: Math.min(...csvPoints.map(p => p.y)),
    yMax: Math.max(...csvPoints.map(p => p.y)),
  };

  aligner.autoAlign(imgBounds, csvBounds);
  return aligner;
}

/**
 * Image canvas üzerinde referans noktalarını göster.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{imageX,imageY,csvX,csvY}>} points
 * @param {number} canvasW
 * @param {number} canvasH
 */
export function drawControlPoints(ctx, points, canvasW, canvasH) {
  ctx.save();

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const px = p.imageX * canvasW;
    const py = p.imageY * canvasH;

    // Nokta
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(62, 220, 140, 0.8)';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Etiket
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`P${i + 1}`, px + 10, py - 4);
    ctx.font = '9px monospace';
    ctx.fillStyle = '#3edc8c';
    ctx.fillText(`→ ${p.csvX.toFixed(1)}, ${p.csvY.toFixed(1)} m`, px + 10, py + 8);
  }

  // Çizgiler (noktalar arası)
  if (points.length >= 2) {
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(62, 220, 140, 0.4)';
    ctx.lineWidth = 1;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const px = p.imageX * canvasW;
      const py = p.imageY * canvasH;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  ctx.restore();
}
