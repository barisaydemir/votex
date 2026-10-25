import { describe, it, expect } from 'vitest';
import { fusionGridFromImage } from '../unifiedAnalysis.js';

/**
 * Fusion çerçevesi testleri.
 *
 * Regresyon: image-only yolda füzyon hücreleri yalnız {x,y,magnetic,...} olarak
 * yeniden kuruluyordu; hücre kimliği (gx/gy) kaybolunca derinlik eşleştirmesi ve
 * kümeleme konumu normalize değerden yeniden türetiliyor, tespitler yarım hücre
 * kayıyordu.
 */
describe('unifiedAnalysis', () => {
  describe('fusionGridFromImage', () => {
    it('hücre kimliğini (gx/gy) ve normalize konumu korur', () => {
      const grid = fusionGridFromImage([
        { gx: 3, gy: 5, x: 0.0546875, y: 0.0859375, nT: -220, pixelCount: 12 },
      ]);
      expect(grid).toHaveLength(1);
      expect(grid[0]).toMatchObject({
        gx: 3,
        gy: 5,
        x: 0.0546875,
        y: 0.0859375,
        nT: -220,
        magnetic: -220,
        confidence: 0.6,
        sources: ['image'],
        pixelCount: 12,
      });
    });

    it('manyetik değeri olmayan hücreleri atlar', () => {
      expect(fusionGridFromImage([{ gx: 0, gy: 0 }, { gx: 1, gy: 1, nT: Number.NaN }])).toHaveLength(0);
      expect(fusionGridFromImage(null)).toHaveLength(0);
    });
  });
});
