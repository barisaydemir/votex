import { describe, it, expect } from 'vitest';
import {
  HSV_DIST_WEIGHTS,
  rgbToHsv,
  hsvDist,
  hsvDistParts,
  buildLut,
  lutChannels,
  nearestLutMatch,
  extractMagneticGrid,
  renderGridToCanvas,
  computeImageGradientField,
  computeImageContourSegments,
} from '../imageProcessor.js';

describe('imageProcessor', () => {
  describe('rgbToHsv', () => {
    it('kırmızı → HSV', () => {
      const hsv = rgbToHsv(255, 0, 0);
      expect(hsv.h).toBeCloseTo(0, 0);
      expect(hsv.s).toBeCloseTo(1, 1);
      expect(hsv.v).toBeCloseTo(1, 1);
    });

    it('mavi → HSV', () => {
      const hsv = rgbToHsv(0, 0, 255);
      expect(hsv.h).toBeCloseTo(240, 0);
      expect(hsv.s).toBeCloseTo(1, 1);
      expect(hsv.v).toBeCloseTo(1, 1);
    });

    it('yeşil → HSV', () => {
      const hsv = rgbToHsv(0, 128, 0);
      expect(hsv.h).toBeCloseTo(120, 0);
      expect(hsv.s).toBeCloseTo(1, 1);
      expect(hsv.v).toBeCloseTo(0.5, 1);
    });

    it('siyah → HSV', () => {
      expect(rgbToHsv(0, 0, 0).v).toBe(0);
    });

    it('beyaz → HSV', () => {
      const hsv = rgbToHsv(255, 255, 255);
      expect(hsv.s).toBe(0);
      expect(hsv.v).toBeCloseTo(1, 1);
    });
  });

  describe('hsvDist', () => {
    it('aynı renk → mesafe 0', () => {
      const a = { h: 120, s: 0.5, v: 0.8 };
      expect(hsvDist(a, a)).toBe(0);
    });

    it('farklı renkler → pozitif mesafe', () => {
      expect(hsvDist({ h: 0, s: 1, v: 1 }, { h: 240, s: 1, v: 1 })).toBeGreaterThan(0);
    });

    it('hue wrap-around → kısa mesafe', () => {
      expect(hsvDist({ h: 5, s: 0.5, v: 0.8 }, { h: 355, s: 0.5, v: 0.8 })).toBeLessThan(0.1);
    });

    it('SICAK yol ile bileşen toplamı AYNI metriktir (formül sapamaz)', () => {
      // `hsvDist` sıcak döngü için gömülü biçimdir, `hsvDistParts` gerekçe
      // yoludur; ikisi ayrışırsa "neden takıldı" cümlesi kabul kararını
      // yanlış anlatırdı. Ağırlıklar tek kaynaktan okunur ve eşitlik burada
      // ölçülür (örnek: tüm çeyrekler + sarılı tonlar + uçlar).
      const samples = [
        { h: 0, s: 0, v: 0 }, { h: 359, s: 1, v: 1 }, { h: 5, s: 0.5, v: 0.8 },
        { h: 355, s: 0.5, v: 0.8 }, { h: 120, s: 0.42, v: 0.31 }, { h: 240, s: 0.9, v: 0.6 },
        { h: 180, s: 0.05, v: 0.98 }, { h: 62, s: 0.77, v: 0.12 },
      ];
      for (const a of samples) for (const b of samples) {
        const parts = hsvDistParts(a, b);
        expect(hsvDist(a, b)).toBeCloseTo(parts.hue + parts.sat + parts.val, 12);
        expect(parts.dh).toBeLessThanOrEqual(HSV_DIST_WEIGHTS.hueSpan);
      }
      // Ağırlıklar dışa açık tek kaynaktır (iki yerde yazılmaz).
      expect(Object.isFrozen(HSV_DIST_WEIGHTS)).toBe(true);
      expect(HSV_DIST_WEIGHTS).toMatchObject({ hueSpan: 180, sat: 0.5, val: 0.35 });
    });
  });

  describe('buildLut', () => {
    it('LUT oluşturur', () => {
      const width = 20, height = 100;
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = 255;
        data[i + 3] = 255;
      }
      const lut = buildLut({ data, width, height }, 20);
      expect(lut).toHaveLength(height);
      expect(lut[0].h).toBeCloseTo(0, 0);
    });
  });

  describe('image gradient and contour processing', () => {
    const grid = [
      { gx: 0, gy: 0, nT: 0 }, { gx: 1, gy: 0, nT: 10 }, { gx: 2, gy: 0, nT: 20 },
      { gx: 0, gy: 1, nT: 0 }, { gx: 1, gy: 1, nT: 10 }, { gx: 2, gy: 1, nT: 20 },
      { gx: 0, gy: 2, nT: 0 }, { gx: 1, gy: 2, nT: 10 }, { gx: 2, gy: 2, nT: 20 },
    ];

    it('hesaplanan gradient yönü ve büyüklüğü doğru', () => {
      const result = computeImageGradientField(grid, 3);
      expect(result.gradientX[4]).toBeCloseTo(10);
      expect(result.gradientY[4]).toBeCloseTo(0);
      expect(result.magnitude[4]).toBeCloseTo(10);
      expect(result.maxMagnitude).toBeCloseTo(10);
    });

    it('iso-nT konturları eksik hücreler arasında çizgi üretmez', () => {
      const result = computeImageContourSegments(grid, 3, 2);
      expect(result.levels).toHaveLength(2);
      expect(result.segments.length).toBeGreaterThan(0);
      expect(computeImageContourSegments(grid.slice(0, 4), 3, 2).segments).toHaveLength(0);
    });
  });

  describe('render and extraction APIs', () => {
    it('renderGridToCanvas dışa aktarılan fonksiyondur', () => {
      expect(typeof renderGridToCanvas).toBe('function');
    });

    it('extractMagneticGrid dışa aktarılan fonksiyondur', () => {
      expect(typeof extractMagneticGrid).toBe('function');
    });
  });
});

// ── Sıcak yol: LUT araması + renk önbelliği ─────────────────────
//
// Ölçüm: gerçek ELIC karelerinde piksel başına LUT taraması 4M piksel × 1080
// renk tarıyordu (3840×1080 karede ~16 s). Arama artık RENK başına koşuyor.
// Bu blok, hızın sonucu DEĞİŞTİRMEDİĞİNİ kilitler: düz dizi araması
// `hsvDist` taramasıyla aynı indeksi/mesafeyi verir ve önbellek sınıflamayı
// piksel sırasından bağımsız bırakır.

describe('LUT araması ve renk önbelleği', () => {
  /** Deterministik sözde-rastgele (test kararlı olsun). */
  function lcg(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  it('nearestLutMatch, hsvDist taramasıyla AYNI indeks ve mesafeyi verir', () => {
    const rnd = lcg(42);
    const lut = Array.from({ length: 97 }, () => ({
      h: rnd() * 360,
      s: rnd(),
      v: rnd(),
    }));
    const channels = lutChannels(lut);
    expect(channels.length).toBe(lut.length);

    for (let n = 0; n < 400; n += 1) {
      const px = { h: rnd() * 360, s: rnd(), v: rnd() };
      // Yavaş referans: `hsvDist` (kabul metriğinin tek kaynağı).
      let bestI = 0, bestD = Infinity;
      for (let i = 0; i < lut.length; i += 1) {
        const d = hsvDist(px, lut[i]);
        if (d < bestD) { bestD = d; bestI = i; }
      }
      const fast = nearestLutMatch(px, channels);
      expect(fast.index).toBe(bestI);
      expect(fast.dist).toBe(bestD);
    }
  });

  it('boş LUT araması 0 indeks / sonsuz mesafe döner (eşik dışı kalır)', () => {
    expect(nearestLutMatch({ h: 10, s: 0.5, v: 0.5 }, lutChannels([]))).toEqual({ index: 0, dist: Infinity });
  });

  /**
   * Sentetik ELIC karesi: sol renk şeridi + harita alanı. Harita renkleri
   * şeritten seçilir (yeşil HİÇ yok → arka plan kuralı devreye girmez) ve
   * düzenli bir desenle TEKRAR eder: renk önbelleği tam bu durumda devreye girer.
   */
  function syntheticFrame({ width = 96, height = 64, stripWidth = 4 } = {}) {
    const data = new Uint8ClampedArray(width * height * 4);
    const rowColor = (y) => {
      // 200°–350° arası ton (yeşil arka plan bandının dışı), sabit S/V.
      const t = height <= 1 ? 0 : y / (height - 1);
      const h = 200 + t * 150;
      const s = 0.85, v = 0.8;
      const c = v * s;
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      const m = v - c;
      let r, g, b;
      if (h < 240) { r = 0; g = x; b = c; }
      else if (h < 300) { r = x; g = 0; b = c; }
      else { r = c; g = 0; b = x; }
      return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
    };
    const rows = Array.from({ length: height }, (_, y) => rowColor(y));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        let rgb;
        if (x < stripWidth) rgb = rows[y];
        else rgb = rows[(x * 7 + y * 13) % height];   // tekrar eden renkler
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
      }
    }
    return { data, width, height, stripWidth };
  }

  /** `extractMagneticGrid` için en küçük tuval: `getImageData` sabit veriyi verir. */
  function withCanvas(img, run) {
    const base = globalThis.document;
    globalThis.document = {
      ...base,
      createElement: (tag) => {
        if (tag !== 'canvas') return base?.createElement?.(tag);
        return {
          width: 0,
          height: 0,
          getContext: () => ({
            drawImage() {},
            getImageData: () => ({ data: img.data, width: img.width, height: img.height }),
          }),
        };
      },
    };
    try {
      return run();
    } finally {
      globalThis.document = base;
    }
  }

  it('renk önbelleği hücre değerlerini ve maskeyi değiştirmez (piksel piksel referans)', () => {
    const img = syntheticFrame();
    const frame = { mapWidth: img.width - img.stripWidth, stripWidth: img.stripWidth, mapX0: img.stripWidth, source: 'detected', note: 'test' };
    const gridRes = 8;
    const threshold = 0.35;
    const ntRange = 500;

    const result = withCanvas(img, () => extractMagneticGrid(img, {
      frame, gridRes, ntRange, matchThreshold: threshold,
    }));

    // Referans: HER piksel bağımsız sınıflanır (önbellek yok). Yeşil piksel
    // yok; eşleşme kuralı salt `hsvDist` eşiğidir.
    const imageData = { data: img.data, width: img.width, height: img.height };
    const lut = buildLut(imageData, frame.stripWidth);
    const expected = new Map();   // "gx,gy" → { sum, count }
    const cellW = (img.width - frame.mapX0) / gridRes;
    const cellH = img.height / gridRes;
    let matchedPixels = 0;

    // Hücre sınırları üretimdeki gibi `floor(mapX0 + gx * cellW)`; oracle aynı
    // ızgarayı kurar ki sınır pikseli yanlış hücreye yazılmasın.
    for (let gy = 0; gy < gridRes; gy += 1) {
      for (let gx = 0; gx < gridRes; gx += 1) {
        const x0 = Math.floor(frame.mapX0 + gx * cellW);
        const y0 = Math.floor(gy * cellH);
        const x1 = Math.floor(frame.mapX0 + (gx + 1) * cellW);
        const y1 = Math.floor((gy + 1) * cellH);
        let sum = 0, count = 0;
        for (let y = y0; y < y1 && y < img.height; y += 1) {
          for (let x = x0; x < x1 && x < img.width; x += 1) {
            const i = (y * img.width + x) * 4;
            const hsv = rgbToHsv(img.data[i], img.data[i + 1], img.data[i + 2]);
            let bestI = 0, bestD = Infinity;
            for (let k = 0; k < lut.length; k += 1) {
              const d = hsvDist(hsv, lut[k]);
              if (d < bestD) { bestD = d; bestI = k; }
            }
            if (bestD >= threshold) continue;
            // Imzalı değer üretimde `Float32Array`e yazılır — aynı yuvarlama.
            sum += Math.fround(1 - 2 * (bestI / (lut.length - 1)));
            count += 1;
            matchedPixels += 1;
          }
        }
        if (count > 0) expected.set(`${gx},${gy}`, { sum, count });
      }
    }

    expect(result.grid.length).toBe(expected.size);
    for (const cell of result.grid) {
      const acc = expected.get(`${cell.gx},${cell.gy}`);
      expect(acc).toBeTruthy();
      expect(cell.pixelCount).toBe(acc.count);
      expect(cell.signed).toBeCloseTo(acc.sum / acc.count, 12);
      expect(cell.nT).toBeCloseTo((acc.sum / acc.count) * ntRange, 8);
    }
    expect(result.stats.maskCounts.matched).toBe(matchedPixels);
    // Önbellek gerçekten çalıştı: piksel sayısı > ayrık renk sayısı.
    expect(result.stats.maskCounts.matched).toBeGreaterThan(new Set(
      Array.from({ length: img.width * img.height }, (_, p) => {
        const i = p * 4;
        return (img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2];
      }),
    ).size);
  });
});
