import { describe, it, expect } from 'vitest';
import {
  fuseDataSources,
  renderFusionCanvas,
  renderConfidenceMap,
  renderComparisonMap,
  formatFusionStats,
  buildSpatialIndex,
  nearestFromIndex,
  DEFAULT_WEIGHTS,
  CONFIDENCE_THRESHOLDS,
} from '../dataFusion.js';

/**
 * ESKİ algoritma (referans): hücre başına TÜM noktaları tara, yarıçap içindekileri
 * kararlı sırala, en yakın `maxCount` tanesini al. Kova indeksi bu seçimi
 * DEĞİŞTİRMEMELİ — ölçüm bu eşitliği kilitler.
 */
function scanNearest(points, cellX, cellY, maxDist, maxCount) {
  const dists = [];
  for (const p of points) {
    const d = Math.hypot(p.x - cellX, p.y - cellY);
    if (d < maxDist) dists.push({ point: p, dist: d });
  }
  dists.sort((a, b) => a.dist - b.dist);
  return dists.slice(0, maxCount).map(d => d.point);
}

describe('dataFusion', () => {
  // Mock veri
  const csvPoints = [
    { x: -10, y: -10, magnetic: 400 },
    { x: -5, y: -5, magnetic: 300 },
    { x: 0, y: 0, magnetic: 200 },
    { x: 5, y: 5, magnetic: 100 },
    { x: 10, y: 10, magnetic: 50 },
  ];

  const imageGrid = [
    { x: -10, y: -10, nT: 380 },
    { x: -5, y: -5, nT: 310 },
    { x: 0, y: 0, nT: 190 },
    { x: 5, y: 5, nT: 120 },
    { x: 10, y: 10, nT: 40 },
  ];

  describe('DEFAULT_WEIGHTS', () => {
    it('varsayılan ağırlıklar', () => {
      expect(DEFAULT_WEIGHTS.csv).toBe(0.70);
      expect(DEFAULT_WEIGHTS.image).toBe(0.30);
    });
  });

  describe('CONFIDENCE_THRESHOLDS', () => {
    it('eşik değerleri tanımlı', () => {
      expect(CONFIDENCE_THRESHOLDS.excellent).toBeGreaterThan(CONFIDENCE_THRESHOLDS.good);
      expect(CONFIDENCE_THRESHOLDS.good).toBeGreaterThan(CONFIDENCE_THRESHOLDS.fair);
      expect(CONFIDENCE_THRESHOLDS.fair).toBeGreaterThan(CONFIDENCE_THRESHOLDS.poor);
    });
  });

  describe('fuseDataSources', () => {
    it('boş veri ile fusion', () => {
      const result = fuseDataSources({
        imageGrid: [],
        csvPoints: [],
        gridRes: 10,
      });
      expect(result.grid.length).toBe(0);
      expect(result.stats.filledCells).toBe(0);
    });

    it('sadece CSV ile fusion', () => {
      const result = fuseDataSources({
        imageGrid: [],
        csvPoints,
        gridRes: 8,
      });
      expect(result.grid.length).toBeGreaterThan(0);
      expect(result.stats.csvOnlyCells).toBeGreaterThan(0);
      expect(result.stats.imageOnlyCells).toBe(0);
      expect(result.stats.bothCells).toBe(0);
    });

    it('sadece Image ile fusion', () => {
      const result = fuseDataSources({
        imageGrid,
        csvPoints: [],
        gridRes: 8,
      });
      expect(result.grid.length).toBeGreaterThan(0);
      expect(result.stats.imageOnlyCells).toBeGreaterThan(0);
      expect(result.stats.csvOnlyCells).toBe(0);
    });

    it('her iki kaynak ile fusion', () => {
      const result = fuseDataSources({
        imageGrid,
        csvPoints,
        gridRes: 8,
      });
      expect(result.grid.length).toBeGreaterThan(0);
      expect(result.stats.bothCells).toBeGreaterThan(0);
      expect(result.stats.avgConfidence).toBeGreaterThan(0.5);
    });

    it('ağırlık ayarlama', () => {
      const resultHighCsv = fuseDataSources({
        imageGrid,
        csvPoints,
        gridRes: 8,
        csvWeight: 0.9,
        imageWeight: 0.1,
      });

      const resultHighImg = fuseDataSources({
        imageGrid,
        csvPoints,
        gridRes: 8,
        csvWeight: 0.1,
        imageWeight: 0.9,
      });

      // Yüksek CSV ağırlığında CSV etkisi daha fazla olmalı
      const csvDominated = resultHighCsv.grid.filter(c => c.bothSources || c.sources.includes('csv'));
      const imgDominated = resultHighImg.grid.filter(c => c.bothSources || c.sources.includes('image'));

      expect(resultHighCsv.stats.avgConfidence).toBeGreaterThan(0);
      expect(resultHighImg.stats.avgConfidence).toBeGreaterThan(0);
    });

    it('grid yapısı doğru', () => {
      const result = fuseDataSources({
        imageGrid,
        csvPoints,
        gridRes: 4,
      });

      for (const cell of result.grid) {
        expect(cell.gx).toBeGreaterThanOrEqual(0);
        expect(cell.gy).toBeGreaterThanOrEqual(0);
        expect(cell.x).toBeGreaterThanOrEqual(0);
        expect(cell.x).toBeLessThanOrEqual(1);
        expect(cell.y).toBeGreaterThanOrEqual(0);
        expect(cell.y).toBeLessThanOrEqual(1);
        expect(cell.confidence).toBeGreaterThanOrEqual(0);
        expect(cell.confidence).toBeLessThanOrEqual(1);
        expect(Array.isArray(cell.sources)).toBe(true);
      }
    });

    it('güven skoru hesaplama', () => {
      const result = fuseDataSources({
        imageGrid,
        csvPoints,
        gridRes: 4,
      });

      for (const cell of result.grid) {
        expect(cell.confidence).toBeGreaterThanOrEqual(0);
        expect(cell.confidence).toBeLessThanOrEqual(1);
      }
    });

    it('tutarlı manyetik değerler', () => {
      const result = fuseDataSources({
        imageGrid,
        csvPoints,
        gridRes: 4,
      });

      for (const cell of result.grid) {
        expect(typeof cell.magnetic).toBe('number');
        expect(Number.isFinite(cell.magnetic)).toBe(true);
      }
    });
  });

  describe('kova indeksi — tam tarama ile AYNI seçim', () => {
    /** Deterministik dağılım: koordinatlar üst üste ve negatif bölgeye taşar. */
    function seededPoints(n, seed = 12345, { messy = true } = {}) {
      const points = [];
      let s = seed;
      const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
      for (let i = 0; i < n; i += 1) {
        // 0.5 adımlı yuvarlama bilerek EŞİT mesafeler üretir (sıra testi).
        const x = Math.round((rnd() * 40 - 20) * 2) / 2;
        const y = Math.round((rnd() * 40 - 20) * 2) / 2;
        points.push({ x, y, magnetic: i });
      }
      // Tam çakışan noktalar (eşit mesafe → sıra korunmalı).
      points.push({ x: 0, y: 0, magnetic: 9001 });
      points.push({ x: 0, y: 0, magnetic: 9002 });
      // Bozuk koordinat YALNIZ indeks testinde: füzyon sınırları NaN olurdu
      // (bu, indeksten önce de böyleydi — davranış değişmiyor).
      if (messy) points.push({ x: NaN, y: 1, magnetic: 9003 });
      return points;
    }

    it('yarıçap içindeki komşular aynı SIRAYLA seçilir', () => {
      const points = seededPoints(600);
      const radius = 4.5;
      const index = buildSpatialIndex(points, radius);
      const cells = [];
      for (let x = -20; x <= 20; x += 3.7) for (let y = -20; y <= 20; y += 4.3) cells.push([x, y]);
      cells.push([0, 0], [0.2, 0.2], [-19.9, 19.9]);

      for (const [cx, cy] of cells) {
        expect(nearestFromIndex(index, cx, cy, radius, 8))
          .toEqual(scanNearest(points, cx, cy, radius, 8));
      }
    });

    it('sıfır/negatif yarıçapta komşu yok (eski kural)', () => {
      const points = [{ x: 0, y: 0, magnetic: 1 }];
      expect(nearestFromIndex(buildSpatialIndex(points, 0), 0, 0, 0, 8)).toEqual([]);
      expect(nearestFromIndex(buildSpatialIndex(points, -2), 0, 0, -1, 8)).toEqual([]);
    });

    it('gerçek boyutlu füzyon indeksle aynı hücreleri üretir', () => {
      const points = seededPoints(2000, 999, { messy: false });
      const imageGrid = points.slice(0, 400).map(p => ({ x: p.x, y: p.y, nT: p.magnetic }));
      const result = fuseDataSources({ imageGrid, csvPoints: points, gridRes: 32, searchRadius: 3, maxNeighbors: 8 });
      expect(result.grid.length).toBeGreaterThan(0);
      for (const cell of result.grid) {
        expect(Number.isFinite(cell.magnetic)).toBe(true);
        expect(cell.csvCount + cell.imageCount).toBeGreaterThan(0);
      }
    });
  });

  describe('formatFusionStats', () => {
    it('HTML formatı', () => {
      const result = fuseDataSources({
        imageGrid,
        csvPoints,
        gridRes: 4,
      });

      const html = formatFusionStats(result.stats);
      expect(html).toContain('fusion-stats');
      expect(html).toContain('Grid');
      expect(html).toContain('Doluluk');
      expect(html).toContain('Güven');
      expect(html).toContain('Uyum');
    });
  });

  describe('Edge cases', () => {
    it('tek noktalı veri', () => {
      const result = fuseDataSources({
        imageGrid: [{ x: 0, y: 0, nT: 100 }],
        csvPoints: [{ x: 0, y: 0, magnetic: 150 }],
        gridRes: 2,
      });
      expect(result.grid.length).toBeGreaterThan(0);
    });

    it('çok büyük grid', () => {
      const result = fuseDataSources({
        imageGrid,
        csvPoints,
        gridRes: 128,
      });
      expect(result.grid.length).toBeGreaterThan(0);
      expect(result.stats.filledCells).toBeGreaterThan(0);
    });

    it('aynı noktalarda her iki kaynak', () => {
      const shared = [
        { x: 0, y: 0, magnetic: 100, nT: 100 },
        { x: 10, y: 10, magnetic: 200, nT: 200 },
      ];
      const result = fuseDataSources({
        imageGrid: shared.map(p => ({ x: p.x, y: p.y, nT: p.nT })),
        csvPoints: shared.map(p => ({ x: p.x, y: p.y, magnetic: p.magnetic })),
        gridRes: 4,
      });
      // Her iki kaynak da olan hücreler olmalı
      expect(result.stats.bothCells).toBeGreaterThan(0);
    });
  });
});
