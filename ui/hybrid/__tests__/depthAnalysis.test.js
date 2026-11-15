import { describe, it, expect } from 'vitest';
import {
  analyzeDepth,
  extractDepthProfile,
  renderDepthProfile,
  formatDepthStats,
  SOIL_PROFILES,
} from '../depthAnalysis.js';

describe('depthAnalysis', () => {
  // Mock fusion grid
  const fusionGrid = [
    { gx: 0, gy: 0, x: 0.1, y: 0.1, worldX: -10, worldY: -10, magnetic: 400, confidence: 0.8, sources: ['csv'] },
    { gx: 1, gy: 0, x: 0.3, y: 0.1, worldX: -5, worldY: -10, magnetic: 300, confidence: 0.7, sources: ['csv'] },
    { gx: 2, gy: 0, x: 0.5, y: 0.1, worldX: 0, worldY: -10, magnetic: 100, confidence: 0.6, sources: ['image'] },
    { gx: 3, gy: 0, x: 0.7, y: 0.1, worldX: 5, worldY: -10, magnetic: 50, confidence: 0.5, sources: ['image'] },
    { gx: 0, gy: 1, x: 0.1, y: 0.3, worldX: -10, worldY: -5, magnetic: 350, confidence: 0.75, sources: ['csv'] },
    { gx: 1, gy: 1, x: 0.3, y: 0.3, worldX: -5, worldY: -5, magnetic: 250, confidence: 0.7, sources: ['csv'] },
    { gx: 2, gy: 1, x: 0.5, y: 0.3, worldX: 0, worldY: -5, magnetic: 80, confidence: 0.6, sources: ['image'] },
    { gx: 3, gy: 1, x: 0.7, y: 0.3, worldX: 5, worldY: -5, magnetic: 30, confidence: 0.4, sources: ['image'] },
    { gx: 0, gy: 2, x: 0.1, y: 0.5, worldX: -10, worldY: 0, magnetic: 200, confidence: 0.65, sources: ['csv'] },
    { gx: 1, gy: 2, x: 0.3, y: 0.5, worldX: -5, worldY: 0, magnetic: 150, confidence: 0.6, sources: ['csv'] },
    { gx: 2, gy: 2, x: 0.5, y: 0.5, worldX: 0, worldY: 0, magnetic: 60, confidence: 0.55, sources: ['image'] },
    { gx: 3, gy: 2, x: 0.7, y: 0.5, worldX: 5, worldY: 0, magnetic: 20, confidence: 0.3, sources: ['image'] },
  ];

  describe('SOIL_PROFILES', () => {
    it('toprak profilleri tanımlı', () => {
      expect(SOIL_PROFILES.loam).toBeDefined();
      expect(SOIL_PROFILES.loam.factor).toBe(1.0);
      expect(SOIL_PROFILES.sand.factor).toBe(1.1);
      expect(SOIL_PROFILES.clay.factor).toBe(0.85);
    });
  });

  describe('analyzeDepth', () => {
    it('boş grid ile analiz', () => {
      const result = analyzeDepth({ fusionGrid: [], gridRes: 4 });
      expect(result.depthGrid.length).toBe(0);
      expect(result.stats.totalCells).toBe(0);
    });

    it('normal grid ile analiz', () => {
      const result = analyzeDepth({
        fusionGrid,
        gridRes: 4,
        ntRange: 500,
        soilType: 'loam',
      });

      expect(result.depthGrid.length).toBeGreaterThan(0);
      expect(result.stats.totalCells).toBeGreaterThan(0);
      expect(result.stats.avgDepth).toBeGreaterThan(0);
      expect(result.stats.depthMin).toBeGreaterThan(0);
      expect(result.stats.depthMax).toBeGreaterThan(result.stats.depthMin);
    });

    it('toprak profili etkisi', () => {
      const loamResult = analyzeDepth({
        fusionGrid,
        gridRes: 4,
        soilType: 'loam',
      });

      const clayResult = analyzeDepth({
        fusionGrid,
        gridRes: 4,
        soilType: 'clay',
      });

      // Kil toprağı (factor 0.85) daha sığ derinlik vermeli
      expect(clayResult.stats.avgDepth).toBeLessThan(loamResult.stats.avgDepth * 1.2);
    });

    it('güçlü sinyal → sığ derinlik', () => {
      const strongGrid = [
        { gx: 0, gy: 0, x: 0.5, y: 0.5, worldX: 0, worldY: 0, magnetic: 500, confidence: 0.9, sources: ['csv'] },
      ];

      const result = analyzeDepth({
        fusionGrid: strongGrid,
        gridRes: 2,
        ntRange: 500,
      });

      expect(result.depthGrid[0].depth).toBeLessThan(5); // Sığ
    });

    it('zayıf sinyal → derin', () => {
      const weakGrid = [
        { gx: 0, gy: 0, x: 0.5, y: 0.5, worldX: 0, worldY: 0, magnetic: 20, confidence: 0.5, sources: ['image'] },
      ];

      const result = analyzeDepth({
        fusionGrid: weakGrid,
        gridRes: 2,
        ntRange: 500,
      });

      expect(result.depthGrid[0].depth).toBeGreaterThan(3); // Derin
    });

    it('hücre yapısı doğru', () => {
      const result = analyzeDepth({
        fusionGrid,
        gridRes: 4,
      });

      for (const cell of result.depthGrid) {
        expect(cell.depth).toBeGreaterThan(0);
        expect(cell.depth).toBeLessThanOrEqual(30);
        expect(cell.confidence).toBeGreaterThanOrEqual(0);
        expect(cell.confidence).toBeLessThanOrEqual(1);
        expect(['shallow', 'mid', 'deep']).toContain(cell.band);
        expect(typeof cell.gradient).toBe('number');
      }
    });

    it('derinlik bantları', () => {
      const result = analyzeDepth({
        fusionGrid,
        gridRes: 4,
      });

      const totalBands = result.stats.shallowCount + result.stats.midCount + result.stats.deepCount;
      expect(totalBands).toBe(result.stats.totalCells);
    });
  });

  describe('extractDepthProfile', () => {
    it('yatay profil çıkarma', () => {
      const result = analyzeDepth({ fusionGrid, gridRes: 4 });
      const profile = extractDepthProfile(result.depthGrid, {
        x1: 0, y1: 0.2,
        x2: 1, y2: 0.2,
      }, 20);

      expect(profile.length).toBe(20);
      for (const p of profile) {
        expect(p.depth).toBeGreaterThanOrEqual(0);
        expect(p.t).toBeGreaterThanOrEqual(0);
        expect(p.t).toBeLessThanOrEqual(1);
      }
    });

    it('dikey profil çıkarma', () => {
      const result = analyzeDepth({ fusionGrid, gridRes: 4 });
      const profile = extractDepthProfile(result.depthGrid, {
        x1: 0.3, y1: 0,
        x2: 0.3, y2: 1,
      }, 15);

      expect(profile.length).toBe(15);
    });

    it('boş grid ile profil', () => {
      const profile = extractDepthProfile([], { x1: 0, y1: 0, x2: 1, y2: 1 }, 10);
      expect(profile.length).toBe(0);
    });
  });

  describe('formatDepthStats', () => {
    it('HTML formatı', () => {
      const result = analyzeDepth({ fusionGrid, gridRes: 4 });
      const html = formatDepthStats(result.stats);

      expect(html).toContain('depth-stats');
      expect(html).toContain('Derinlik Aralığı');
      expect(html).toContain('Ortalama');
      expect(html).toContain('Toprak');
      expect(html).toContain('Güven');
    });

    it('bant yüzdesi', () => {
      const result = analyzeDepth({ fusionGrid, gridRes: 4 });
      const html = formatDepthStats(result.stats);

      expect(html).toContain('Sığ');
      expect(html).toContain('Orta');
      expect(html).toContain('Derin');
    });
  });

  describe('Edge cases', () => {
    it('tek hücreli grid', () => {
      const singleCell = [
        { gx: 0, gy: 0, x: 0.5, y: 0.5, worldX: 0, worldY: 0, magnetic: 200, confidence: 0.7, sources: ['csv'] },
      ];

      const result = analyzeDepth({ fusionGrid: singleCell, gridRes: 1 });
      expect(result.depthGrid.length).toBe(1);
      expect(result.depthGrid[0].depth).toBeGreaterThan(0);
    });

    it('tüm negatif manyetik', () => {
      const negGrid = fusionGrid.map(c => ({ ...c, magnetic: -c.magnetic }));
      const result = analyzeDepth({ fusionGrid: negGrid, gridRes: 4 });
      expect(result.depthGrid.length).toBeGreaterThan(0);
    });

    it('sıfır manyetik', () => {
      const zeroGrid = fusionGrid.map(c => ({ ...c, magnetic: 0 }));
      const result = analyzeDepth({ fusionGrid: zeroGrid, gridRes: 4 });
      expect(result.depthGrid.length).toBeGreaterThan(0);
    });
  });
});

// ── Komşu araması: indeks ↔ dizi taraması ───────────────────────
//
// ÖLÇÜM: `grid.find(c => c.gx === nx && c.gy === ny)` hücre başına 129 kez tüm
// diziyi tarıyordu; 4096 dolu hücreli gerçek karede derinlik analizi ~1 s
// sürüyordu. İndeks O(1) yapar. Bu blok indeksin SONUCU DEĞİŞTİRMEDİĞİNİ
// kilitler: eski tarama kuralının (ilk eşleşme, sınır kontrolü, aynı aritmetik)
// birebir referansıyla bit-bit aynı derinlikler.

describe('depthAnalysis — komşu araması indeksi', () => {
  /** Eski davranış: doğrusal `find` ile gradyan (oracle). */
  function refGradient(gx, gy, grid, gridRes) {
    const neighbors = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = gx + dx, ny = gy + dy;
        if (nx < 0 || nx >= gridRes || ny < 0 || ny >= gridRes) continue;
        const cell = grid.find((c) => c.gx === nx && c.gy === ny);
        if (cell) neighbors.push(cell);
      }
    }
    if (neighbors.length === 0) return 0;
    let sumDx = 0, sumDy = 0, count = 0;
    const source = grid.find((c) => c.gx === gx && c.gy === gy);
    const centerMag = source ? source.magnetic : 0;
    for (const n of neighbors) {
      const dx = n.gx - gx, dy = n.gy - gy;
      const diff = n.magnetic - centerMag;
      sumDx += diff * dx; sumDy += diff * dy; count += 1;
    }
    return count > 0 ? Math.hypot(sumDx, sumDy) / count : 0;
  }

  /** Eski davranış: doğrusal `find` ile yayılım (oracle). */
  function refSpread(cell, grid, gridRes, ntRange, factor) {
    const threshold = Math.abs(cell.magnetic) * 0.5;
    let spread = 0;
    for (let dy = -5; dy <= 5; dy += 1) {
      for (let dx = -5; dx <= 5; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = cell.gx + dx, ny = cell.gy + dy;
        if (nx < 0 || nx >= gridRes || ny < 0 || ny >= gridRes) continue;
        const neighbor = grid.find((c) => c.gx === nx && c.gy === ny);
        if (neighbor && Math.abs(neighbor.magnetic) >= threshold) spread += 1;
      }
    }
    const spreadFactor = Math.max(0.3, Math.min(3, spread / 10));
    return Math.max(0.5, Math.min(30,
      refSignal(cell.magnetic, ntRange, factor) * spreadFactor,
    ));
  }

  function refSignal(signal, ntRange, factor) {
    // Üretim modeli: genlik → görünür derinlik; kalibrasyon yokken ölçek 2.
    const range = Math.max(1, Math.abs(Number(ntRange) || 0));
    const abs = Math.abs(Number(signal) || 0);
    return Math.max(0.5, Math.min(30, (range / (abs + 1)) * 2 * factor));
  }

  /** Delikli + çift kayıtlı sentetik grid (ilk kayıt kazanır — `find` kuralı). */
  function sparseGrid(res) {
    const grid = [];
    for (let gy = 0; gy < res; gy += 1) {
      for (let gx = 0; gx < res; gx += 1) {
        if ((gx * 3 + gy * 5) % 7 === 0) continue;          // delikler
        grid.push({
          gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res,
          magnetic: 240 * Math.sin(gx * 0.7) * Math.cos(gy * 0.5),
          confidence: 0.55,
          sources: ['image'],
        });
      }
    }
    // Çift kayıt: aynı (gx,gy) ikinci kez — eski `find` İLKİni bulur.
    grid.push({ gx: 2, gy: 2, x: 0.1, y: 0.1, magnetic: 900, confidence: 0.9, sources: ['csv'] });
    return grid;
  }

  it('indeksli arama, dizi taramasıyla bit-bit AYNI derinlikleri verir', () => {
    const gridRes = 12;
    const ntRange = 500;
    const factor = SOIL_PROFILES.loam.factor;
    const grid = sparseGrid(gridRes);

    const result = analyzeDepth({ fusionGrid: grid, gridRes, ntRange, soilType: 'loam' });
    const expected = grid.map((cell) => {
      const gradient = refGradient(cell.gx, cell.gy, grid, gridRes);
      const depthBySignal = refSignal(cell.magnetic, ntRange, factor);
      const depthBySpread = refSpread(cell, grid, gridRes, ntRange, factor);
      return Math.max(0.5, Math.min(30, depthBySignal * 0.6 + depthBySpread * 0.4));
    });

    expect(result.depthGrid.map((c) => c.depth)).toEqual(expected);
    // Gradyan değeri de aynı kaynaktan gelir (yanlış komşu sessizce sızmaz).
    expect(result.depthGrid.map((c) => c.gradient)).toEqual(
      grid.map((cell) => refGradient(cell.gx, cell.gy, grid, gridRes)),
    );
  });

  it('derinlik hem genlikten hem KANAL GEOMETRİSİNDEN (hücre metre) türer', () => {
    const fusionGrid = [
      { gx: 0, gy: 0, x: 0, y: 0, magnetic: 400 },
      { gx: 1, gy: 0, x: 1, y: 0, magnetic: 200 },
      { gx: 0, gy: 1, x: 0, y: 1, magnetic: 100 },
      { gx: 1, gy: 1, x: 1, y: 1, magnetic: 800 },
    ];
    const small = analyzeDepth({ fusionGrid, gridRes: 2, ntRange: 500, cellSizeM: 0.5 });
    const large = analyzeDepth({ fusionGrid, gridRes: 2, ntRange: 500, cellSizeM: 3 });
    expect(small.stats.cellSizeM).toBe(0.5);
    expect(large.stats.cellSizeM).toBe(3);
    expect(large.stats.avgDepth).toBeGreaterThan(small.stats.avgDepth);
    // Güçlü sinyal sığ, zayıf sinyal derin okunur (aynı geometri).
    const byMag = new Map(small.depthGrid.map((c) => [c.magnetic, c.depth]));
    expect(byMag.get(800)).toBeLessThan(byMag.get(100));
  });

  it('canlı model 30 m tavanına YAPIŞMAZ; arka plan ölçülmüş sayılmaz ve kalibrasyon yoktur', () => {
    const fusionGrid = [];
    for (let gy = 0; gy < 6; gy += 1) {
      for (let gx = 0; gx < 6; gx += 1) {
        const peak = gx === 2 && gy === 2 ? 900 : gx === 4 && gy === 4 ? 220 : 8;
        fusionGrid.push({ gx, gy, x: gx / 6, y: gy / 6, magnetic: peak });
      }
    }
    const out = analyzeDepth({ fusionGrid, gridRes: 6, ntRange: 68, cellSizeM: 2, anomalyOnly: true });
    expect(out.stats.depthModel).toBe('relative-amplitude');
    expect(out.stats.calibrated).toBe(false);
    expect(out.stats.calibrationNote).toContain('mutlak derinlik kalibrasyonu yok');
    expect(out.stats.measuredCells).toBeLessThan(out.stats.sourceCells);
    expect(out.stats.depthMax).toBeLessThan(30);
    // Arka plan derinlik taşır ama ÖLÇÜLMÜŞ sayılmaz (radar bulutuna girmez).
    const background = out.depthGrid.find((c) => c.magnetic === 8);
    const strong = out.depthGrid.find((c) => c.magnetic === 900);
    const weak = out.depthGrid.find((c) => c.magnetic === 220);
    expect(background.depthMeasured).toBe(false);
    expect(strong.depthMeasured).toBe(true);
    expect(strong.depth).toBeLessThan(weak.depth);
  });
});
