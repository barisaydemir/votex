import { describe, it, expect } from 'vitest';
import {
  arbitrateSuspects,
  scoreTransformAgainstCsv,
  estimateSampleRadius,
  predictCsvForPoint,
  predictPixelForPoint,
  ARBITRATION_MARGIN,
  ARBITRATION_RADIUS_MAX_M,
  PIXEL_FIX_MAX_SHIFT,
} from '../suspectArbitration.js';
import { fitTransform, CoordinateAligner } from '../coordinateAlignment.js';

/**
 * Sentetik manyetik alan (nT): havuz merkezli 30 m'lik sahada ÇOK ANOMALİLİ
 * desen (gerçek harita gibi). Image grid'i de CSV ölçümleri de AYNI alandan
 * örneklenir; doğru dönüşüm yüksek uyum verir, yanlış dönüşüm alanı kaydırır.
 */
function field(csvX, csvY) {
  return 300
    * Math.sin((2 * Math.PI * (csvX + 15)) / 12)
    * Math.sin((2 * Math.PI * (csvY + 15)) / 9);
}

/** 30 m'lik havuzun true dönüşümü: image (0..1) → CSV (-15..15 m). */
const trueTransform = { scaleX: 30, scaleY: 30, offsetX: -15, offsetY: -15 };

/** Image grid: normalize 0..1 konumlarda alan örnekleri. */
function imageGrid(res = 32, f = field) {
  const cells = [];
  for (let gy = 0; gy < res; gy++) {
    for (let gx = 0; gx < res; gx++) {
      const x = (gx + 0.5) / res;
      const y = (gy + 0.5) / res;
      cells.push({
        x,
        y,
        nT: f(trueTransform.scaleX * x + trueTransform.offsetX, trueTransform.scaleY * y + trueTransform.offsetY),
      });
    }
  }
  return cells;
}

/** CSV ölçümleri: havuz üzerinde 9×9 sensör ızgarası (≈3.5 m aralık). */
function csvMeasurements(res = 9, f = field) {
  const points = [];
  for (let iy = 0; iy < res; iy++) {
    for (let ix = 0; ix < res; ix++) {
      const x = -14 + (28 * ix) / (res - 1);
      const y = -14 + (28 * iy) / (res - 1);
      points.push({ x, y, magnetic: f(x, y) });
    }
  }
  return points;
}

/** Tam eşleşen dört köşe referans noktası. */
function perfectCorners() {
  return [
    { imageX: 0, imageY: 0, csvX: -15, csvY: -15 },
    { imageX: 1, imageY: 0, csvX: 15, csvY: -15 },
    { imageX: 1, imageY: 1, csvX: 15, csvY: 15 },
    { imageX: 0, imageY: 1, csvX: -15, csvY: 15 },
  ];
}

/** Deterministik doğrusal eşlemeli sözde rastgele dizi. */
function seededNoise(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe('estimateSampleRadius', () => {
  it('sensör ızgarasının en yakın komşu medyanını verir', () => {
    const grid = [];
    for (let iy = 0; iy < 5; iy++) {
      for (let ix = 0; ix < 5; ix++) grid.push({ x: ix * 2, y: iy * 2 });
    }
    expect(estimateSampleRadius(grid)).toBeCloseTo(2, 3);
  });

  it('tek noktada üst sınıra düşer (ölçek bilgisi yok)', () => {
    expect(estimateSampleRadius([{ x: 0, y: 0 }])).toBe(ARBITRATION_RADIUS_MAX_M);
    expect(estimateSampleRadius([])).toBe(ARBITRATION_RADIUS_MAX_M);
  });
});

describe('scoreTransformAgainstCsv', () => {
  it('doğru dönüşüm ölçülen alanla yüksek uyum verir', () => {
    const scored = scoreTransformAgainstCsv({
      transform: trueTransform,
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });

    expect(scored.matched).toBe(81);
    expect(scored.correlation).toBeGreaterThan(0.95);
    expect(scored.nrmse).toBeLessThan(0.3);
    expect(scored.score).toBeGreaterThan(0.8);
  });

  it('kaymış dönüşüm uyumu çökertir', () => {
    const wrong = { ...trueTransform, scaleY: 12.5, offsetY: -7.5 };
    const good = scoreTransformAgainstCsv({ transform: trueTransform, imagePoints: imageGrid(), csvPoints: csvMeasurements() });
    const bad = scoreTransformAgainstCsv({ transform: wrong, imagePoints: imageGrid(), csvPoints: csvMeasurements() });

    expect(bad.score).toBeLessThan(good.score - ARBITRATION_MARGIN);
  });

  it('YUMUŞAK tek modlu sahada da ayrışır (korelasyon tek başına yetmez)', () => {
    // Korelasyon monoton yeniden ölçeklemeye duyarsızdır: yalnız korelasyona
    // bakan bir ölçüt bu sahada yanlış hipotezi kazandırırdı. Genlik terimi
    // (nrmse) kaymayı yakalar — bu test o tuzağı kilitler.
    const smooth = (x, y) => 300
      * Math.sin((Math.PI * (x + 15)) / 30)
      * Math.cos((Math.PI * (y + 15)) / 30);

    const opts = { imagePoints: imageGrid(32, smooth), csvPoints: csvMeasurements(9, smooth) };
    const good = scoreTransformAgainstCsv({ transform: trueTransform, ...opts });
    const bad = scoreTransformAgainstCsv({ transform: { ...trueTransform, scaleY: 12.5, offsetY: -7.5 }, ...opts });

    // Korelasyonlar yakın (monoton kayma) ama uyum puanı ayrışıyor:
    expect(good.correlation).toBeGreaterThan(0.9);
    expect(bad.correlation).toBeGreaterThan(0.9);
    expect(Math.abs(good.correlation - bad.correlation)).toBeLessThan(ARBITRATION_MARGIN);
    expect(bad.score).toBeLessThan(good.score - ARBITRATION_MARGIN);
  });

  it('veri yoksa veya alan sabitse puan üretmez', () => {
    expect(scoreTransformAgainstCsv({ transform: trueTransform, imagePoints: [], csvPoints: [] }).score).toBeNull();

    const flatCells = imageGrid().map(c => ({ ...c, nT: 120 }));
    const flatCsv = csvMeasurements().map(p => ({ ...p, magnetic: 120 }));
    const flat = scoreTransformAgainstCsv({ transform: trueTransform, imagePoints: flatCells, csvPoints: flatCsv });
    expect(flat.matched).toBe(81);
    expect(flat.correlation).toBeNull();
    expect(flat.score).toBeNull();
  });
});

describe('arbitrateSuspects', () => {
  it('4 noktada yanlış girilen P4\'ü CSV alanıyla tek isim olarak seçer', () => {
    const points = perfectCorners();
    points[3].csvY = 5; // P4 hatalı (15 yerine 5)

    // Şüpheliler hizalamadan gelir: iki aday eşit artık verir
    const aligner = new CoordinateAligner();
    aligner.controlPoints = points.map(p => ({ ...p }));
    aligner.computeManualTransform();
    const suspects = aligner.suspectPoints();
    expect(suspects.map(s => s.label)).toEqual(['P3', 'P4']);

    const result = arbitrateSuspects({
      controlPoints: points,
      suspects,
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });

    expect(result.decisive).toBe(true);
    expect(result.reason).toBe('csv-dogruladi');
    expect(result.winner.index).toBe(3);
    expect(result.winner.label).toBe('P4');
    expect(result.winner.score).toBeGreaterThan(0.8);
    expect(result.margin).toBeGreaterThan(ARBITRATION_MARGIN);
  });

  it('aynı belirsizliği ters tarafta da çözer (P3 hatalı)', () => {
    const points = perfectCorners();
    points[2].csvY = 5; // P3 hatalı

    const result = arbitrateSuspects({
      controlPoints: points,
      suspects: [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }],
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });

    expect(result.decisive).toBe(true);
    expect(result.winner.index).toBe(2);
    expect(result.winner.label).toBe('P3');
  });

  it('seçilen hipotez gerçekten doğru dönüşümü kurar', () => {
    const points = perfectCorners();
    points[3].csvY = 5;
    const result = arbitrateSuspects({
      controlPoints: points,
      suspects: [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }],
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });

    const kept = points.filter((_, i) => i !== result.winner.index);
    const fit = fitTransform(kept);
    expect(fit.scaleY).toBeCloseTo(30, 6);
    expect(fit.offsetY).toBeCloseTo(-15, 6);
  });

  it('CSV ölçümü azsa karar vermez (uydurmaz)', () => {
    const points = perfectCorners();
    points[3].csvY = 5;
    const result = arbitrateSuspects({
      controlPoints: points,
      suspects: [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }],
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements().slice(0, 4),
    });

    expect(result.decisive).toBe(false);
    expect(result.winner).toBeNull();
    expect(result.reason).toBe('csv-yetersiz');
  });

  it('CSV veya image verisi yoksa karar vermez', () => {
    const points = perfectCorners();
    const suspects = [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }];

    expect(arbitrateSuspects({ controlPoints: points, suspects, imagePoints: imageGrid(), csvPoints: [] }).reason).toBe('veri-yok');
    expect(arbitrateSuspects({ controlPoints: points, suspects, imagePoints: [], csvPoints: csvMeasurements() }).reason).toBe('veri-yok');
  });

  it('tek aday varsa çözümlemeye girmez', () => {
    const result = arbitrateSuspects({
      controlPoints: perfectCorners(),
      suspects: [{ index: 3, label: 'P4' }],
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });
    expect(result.reason).toBe('tek-aday');
    expect(result.decisive).toBe(false);
  });

  it('image alanı CSV alanıyla ilgisizse berabere der', () => {
    const points = perfectCorners();
    points[3].csvY = 5;

    // Image grid'i alanla ilgisiz gürültüyle doldur → hiçbir hipotez uyuşmaz
    const rnd = seededNoise(11);
    const noisyCells = imageGrid().map(c => ({ ...c, nT: (rnd() - 0.5) * 600 }));

    const result = arbitrateSuspects({
      controlPoints: points,
      suspects: [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }],
      imagePoints: noisyCells,
      csvPoints: csvMeasurements(),
    });

    expect(result.decisive).toBe(false);
    expect(result.reason).toBe('berabere');
    expect(result.winner).toBeNull();
    expect(result.scores.length).toBe(2);
  });

  it('kazanan hipotez noktanın olması gereken değerini de önerir', () => {
    const points = perfectCorners();
    points[3].csvY = 5;
    const result = arbitrateSuspects({
      controlPoints: points,
      suspects: [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }],
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });

    expect(result.winner.label).toBe('P4');
    expect(result.winner.suggested.csvX).toBeCloseTo(-15, 6);
    expect(result.winner.suggested.csvY).toBeCloseTo(15, 6);
    expect(result.winner.suggested.deltaM).toBeCloseTo(10, 6);

    // Öneriyi uygulamak (silmek yerine düzeltmek) çelişkiyi bitirir:
    points[3].csvY = result.winner.suggested.csvY;
    const aligner = new CoordinateAligner();
    aligner.controlPoints = points.map(p => ({ ...p }));
    aligner.computeManualTransform();
    expect(aligner.suspectPoints()).toEqual([]);
    expect(aligner.rmse).toBeCloseTo(0, 6);
  });

  it('tıklama hatasında kazanan, makul piksel düzeltmesini de verir', () => {
    const points = perfectCorners();
    points[3].imageY = 0.90; // yanlış yere tıklandı, CSV doğru

    const result = arbitrateSuspects({
      controlPoints: points,
      suspects: [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }],
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });

    expect(result.decisive).toBe(true);
    expect(result.winner.label).toBe('P4');
    expect(result.winner.suggestedPixel.imageY).toBeCloseTo(1, 6);
    expect(result.winner.suggestedPixel.plausibleClickError).toBe(true);

    // Aynı sapma iki izdüşüm: 0.10 görüntü birimi = 3 m (30 m havuz)
    expect(result.winner.suggested.deltaM).toBeCloseTo(3, 6);
    expect(result.winner.suggestedPixel.shift).toBeCloseTo(0.1, 6);
  });

  it('değer hatasında kazanan piksel düzeltmesini MAKUL saymaz', () => {
    const points = perfectCorners();
    points[3].csvY = 5;
    const result = arbitrateSuspects({
      controlPoints: points,
      suspects: [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }],
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });

    expect(result.winner.label).toBe('P4');
    expect(result.winner.suggested.deltaM).toBeCloseTo(10, 6);
    expect(result.winner.suggestedPixel.plausibleClickError).toBe(false);
  });

  it('skorlar iki hipotez için de raporlanır (arayüz karşılaştırmayı gösterebilsin)', () => {
    const points = perfectCorners();
    points[3].csvY = 5;
    const result = arbitrateSuspects({
      controlPoints: points,
      suspects: [{ index: 2, label: 'P3' }, { index: 3, label: 'P4' }],
      imagePoints: imageGrid(),
      csvPoints: csvMeasurements(),
    });

    expect(result.scores.map(s => s.label)).toEqual(['P4', 'P3']);
    expect(result.scores[0].matched).toBeGreaterThanOrEqual(8);
    expect(result.scores.every(s => typeof s.score === 'number')).toBe(true);
    expect(typeof result.radiusM).toBe('number');
  });
});

describe('predictPixelForPoint (değer doğru, tıklama yanlış)', () => {
  it('değer doğruysa noktanın taşınması gereken pikseli öngörür', () => {
    const points = perfectCorners();
    points[3].imageY = 0.90; // 1.0 olmalıydı — yanlış yere tıklandı, CSV doğru

    const px = predictPixelForPoint({ controlPoints: points, index: 3 });
    expect(px.imageX).toBeCloseTo(0, 6);
    expect(px.imageY).toBeCloseTo(1, 6);
    expect(px.shift).toBeCloseTo(0.10, 6);
    expect(px.inBounds).toBe(true);
    expect(px.plausibleClickError).toBe(true);
  });

  it('büyük sapmada tıklama hatası MAKUL sayılmaz (değer yanlış olmalı)', () => {
    const points = perfectCorners();
    points[3].csvY = 5; // değer hatalı: 15 olmalıydı

    const px = predictPixelForPoint({ controlPoints: points, index: 3 });
    expect(px.inBounds).toBe(true);
    // Noktanın görüntünün üçte biri kadar taşınması gerekirdi → tıklama olamaz
    expect(px.shift).toBeCloseTo(1 / 3, 6);
    expect(px.shift).toBeGreaterThan(PIXEL_FIX_MAX_SHIFT);
    expect(px.plausibleClickError).toBe(false);
  });

  it('öngörülen piksel görüntünün dışına düşerse inBounds false olur', () => {
    const points = perfectCorners();
    points[3].csvY = 45; // (45+15)/30 = 2.0 → görüntü dışı

    const px = predictPixelForPoint({ controlPoints: points, index: 3 });
    expect(px.imageY).toBeCloseTo(2, 6);
    expect(px.inBounds).toBe(false);
  });

  it('ölçek sıfırsa (ters çevrilemez) öneri üretmez', () => {
    const flat = [
      { imageX: 0.2, imageY: 0.5, csvX: -9, csvY: 0 },
      { imageX: 0.8, imageY: 0.5, csvX: 9, csvY: 0 },
      { imageX: 0.5, imageY: 0.5, csvX: 0, csvY: 0 },
      { imageX: 0.3, imageY: 0.5, csvX: 0, csvY: 5 },
    ];
    expect(predictPixelForPoint({ controlPoints: flat, index: 3 })).toBeNull();
  });

  it('geçersiz indeks veya yetersiz nokta için öneri üretmez', () => {
    const points = perfectCorners();
    expect(predictPixelForPoint({ controlPoints: points, index: 7 })).toBeNull();
    expect(predictPixelForPoint({ controlPoints: points.slice(0, 2), index: 0 })).toBeNull();
  });

  it('önerilen pikseli uygulamak şüpheyi ve artığı sıfırlar', () => {
    const points = perfectCorners();
    points[3].imageY = 0.90;

    const aligner = new CoordinateAligner();
    aligner.controlPoints = points.map(p => ({ ...p }));
    aligner.computeManualTransform();
    expect(aligner.suspectPoints().length).toBeGreaterThan(0);

    const px = predictPixelForPoint({ controlPoints: points, index: 3 });
    points[3].imageY = px.imageY;
    aligner.controlPoints = points.map(p => ({ ...p }));
    aligner.computeManualTransform();

    expect(aligner.suspectPoints()).toEqual([]);
    expect(aligner.rmse).toBeCloseTo(0, 6);
  });
});

describe('predictCsvForPoint (sil yerine düzelt)', () => {
  it('yanlış girilen nokta için olması gereken değeri öngörür', () => {
    const points = perfectCorners();
    points[3].csvY = 5; // P4: 15 olmalıydı

    const s = predictCsvForPoint({ controlPoints: points, index: 3 });
    expect(s.csvX).toBeCloseTo(-15, 6);
    expect(s.csvY).toBeCloseTo(15, 6);
    expect(s.deltaM).toBeCloseTo(10, 6);
  });

  it('doğru girilmiş noktada öneri girdiye yakın çıkar (sapma ~0)', () => {
    const points = perfectCorners();
    const s = predictCsvForPoint({ controlPoints: points, index: 0 });
    expect(s.csvX).toBeCloseTo(-15, 6);
    expect(s.csvY).toBeCloseTo(-15, 6);
    expect(s.deltaM).toBeLessThan(0.01);
  });

  it('geçersiz indeks veya yetersiz nokta için öneri üretmez', () => {
    const points = perfectCorners();
    expect(predictCsvForPoint({ controlPoints: points, index: 9 })).toBeNull();
    expect(predictCsvForPoint({ controlPoints: points, index: -1 })).toBeNull();
    expect(predictCsvForPoint({ controlPoints: points.slice(0, 2), index: 0 })).toBeNull();
    expect(predictCsvForPoint({ controlPoints: [], index: 0 })).toBeNull();
  });

  it('öneriyi uygulamak şüpheyi ve artığı sıfırlar', () => {
    const points = perfectCorners();
    points[3].csvY = 5;

    const aligner = new CoordinateAligner();
    aligner.controlPoints = points.map(p => ({ ...p }));
    aligner.computeManualTransform();
    expect(aligner.suspectPoints().length).toBe(2);
    expect(aligner.rmse).toBeGreaterThan(1);

    const s = predictCsvForPoint({ controlPoints: points, index: 3 });
    points[3].csvY = s.csvY;
    aligner.controlPoints = points.map(p => ({ ...p }));
    aligner.computeManualTransform();

    expect(aligner.suspectPoints()).toEqual([]);
    expect(aligner.rmse).toBeCloseTo(0, 6);
  });
});
