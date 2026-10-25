import { describe, it, expect, beforeEach } from 'vitest';
import {
  CoordinateAligner,
  autoAlignFromData,
  MIN_CONTROL_POINTS,
  SUSPECT_RATIO,
} from '../coordinateAlignment.js';

/** Dört noktalı TAM eşleşme (doğrusal sınır dönüşümüyle birebir). */
function addExactBoundsPoints(aligner) {
  aligner.addControlPoint(0, 0, -15, -15);
  aligner.addControlPoint(1, 0, 15, -15);
  aligner.addControlPoint(1, 1, 15, 15);
  aligner.addControlPoint(0, 1, -15, 15);
}

describe('coordinateAlignment', () => {
  let aligner;

  beforeEach(() => {
    aligner = new CoordinateAligner();
  });

  describe('Constructor', () => {
    it('başlangıç durumu', () => {
      expect(aligner.imageBounds).toBeNull();
      expect(aligner.csvBounds).toBeNull();
      expect(aligner.transform).toBeNull();
      expect(aligner.controlPoints).toEqual([]);
      expect(aligner.mode).toBeNull();
      expect(aligner.rmse).toBe(0);
    });
  });

  describe('autoAlign', () => {
    it('basit otomatik hizalama', () => {
      const imgBounds = { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };
      const csvBounds = { xMin: -15, xMax: 15, yMin: -15, yMax: 15 };

      const result = aligner.autoAlign(imgBounds, csvBounds);

      expect(aligner.mode).toBe('auto');
      expect(result.scaleX).toBeCloseTo(30, 1);
      expect(result.scaleY).toBeCloseTo(30, 1);
      expect(result.offsetX).toBeCloseTo(-15, 1);
      expect(result.offsetY).toBeCloseTo(-15, 1);
    });

   it('farklı ölçekler', () => {
      const imgBounds = { xMin: 0, xMax: 2, yMin: 0, yMax: 1 };
      const csvBounds = { xMin: 0, xMax: 60, yMin: 0, yMax: 30 };

      aligner.autoAlign(imgBounds, csvBounds);

      expect(aligner.transform.scaleX).toBeCloseTo(30, 1);
      expect(aligner.transform.scaleY).toBeCloseTo(30, 1);
    });
  });

  describe('addControlPoint', () => {
    it('nokta ekleme', () => {
      aligner.addControlPoint(0.2, 0.3, -10, -8);
      expect(aligner.controlPoints.length).toBe(1);
    });

    it('asgari nokta sayısı 4 — sabit kilitli', () => {
      expect(MIN_CONTROL_POINTS).toBe(4);
    });

    it('2 nokta ile dönüşüm REDDEDİLİR (artık sıfır olacağı için)', () => {
      aligner.addControlPoint(0, 0, -15, -15);
      const result = aligner.addControlPoint(1, 1, 15, 15);

      expect(result).toBeNull();
      expect(aligner.transform).toBeNull();
      expect(aligner.mode).toBeNull();
      expect(aligner.rmse).toBe(0);
    });

    it('3 nokta da yetersiz — dönüşüm yok, uyarı metni var', () => {
      aligner.addControlPoint(0, 0, -15, -15);
      aligner.addControlPoint(1, 1, 15, 15);
      aligner.addControlPoint(0.5, 0.5, 0, 0);

      expect(aligner.computeManualTransform()).toBeNull();
      expect(aligner.transform).toBeNull();
      const q = aligner.qualityCheck();
      expect(q.quality).toBe('kötü');
      expect(q.score).toBe(0);
      expect(q.details).toContain(`en az ${MIN_CONTROL_POINTS}`);
      expect(q.providedPoints).toBe(3);
      expect(q.requiredPoints).toBe(MIN_CONTROL_POINTS);
    });

    it('4 nokta ile tam eşleşme → dönüşüm kurulur, RMSE ~0', () => {
      addExactBoundsPoints(aligner);

      const result = aligner.computeManualTransform();
      expect(result).not.toBeNull();
      expect(aligner.mode).toBe('manual');
      expect(result.scaleX).toBeCloseTo(30, 1);
      expect(result.scaleY).toBeCloseTo(30, 1);
      expect(result.rmse).toBeCloseTo(0, 2);
    });

    it('4 nokta ile hatalı eşleşme artığı RMSE\'de görünür', () => {
      aligner.addControlPoint(0, 0, -15, -15);
      aligner.addControlPoint(1, 0, 15, -15);
      aligner.addControlPoint(1, 1, 15, 15);
      aligner.addControlPoint(0, 1, -15, 5); // y ekseninde hatalı referans

      const result = aligner.computeManualTransform();
      expect(result).not.toBeNull();
      expect(result.rmse).toBeGreaterThan(1);
      expect(result.r2Y).toBeLessThan(1);
    });

    it('nokta asgarinin altına düşerse eski dönüşüm temizlenir', () => {
      addExactBoundsPoints(aligner);
      aligner.computeManualTransform();
      expect(aligner.transform).not.toBeNull();

      aligner.controlPoints.pop();
      expect(aligner.computeManualTransform()).toBeNull();
      expect(aligner.transform).toBeNull();
      expect(aligner.mode).toBeNull();
    });

    it('mükerrer nokta güncelleme', () => {
      aligner.addControlPoint(0.5, 0.5, 0, 0);
      aligner.addControlPoint(0.5, 0.5, 5, 5);
      expect(aligner.controlPoints.length).toBe(1);
      expect(aligner.controlPoints[0].csvX).toBe(5);
    });
  });

  describe('imageToCsv / csvToImage', () => {
    beforeEach(() => {
      aligner.autoAlign(
        { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
        { xMin: -15, xMax: 15, yMin: -15, yMax: 15 }
      );
    });

    it('image → csv dönüşümü', () => {
      const csv = aligner.imageToCsv(0.5, 0.5);
      expect(csv.x).toBeCloseTo(0, 1);
      expect(csv.y).toBeCloseTo(0, 1);
    });

    it(' köşe noktaları', () => {
      const topLeft = aligner.imageToCsv(0, 0);
      expect(topLeft.x).toBeCloseTo(-15, 1);
      expect(topLeft.y).toBeCloseTo(-15, 1);

      const bottomRight = aligner.imageToCsv(1, 1);
      expect(bottomRight.x).toBeCloseTo(15, 1);
      expect(bottomRight.y).toBeCloseTo(15, 1);
    });

    it('csv → image dönüşümü (ters)', () => {
      const img = aligner.csvToImage(0, 0);
      expect(img.x).toBeCloseTo(0.5, 1);
      expect(img.y).toBeCloseTo(0.5, 1);
    });

    it('çift yönlü tutarlılık', () => {
      const original = { x: 0.3, y: 0.7 };
      const csv = aligner.imageToCsv(original.x, original.y);
      const back = aligner.csvToImage(csv.x, csv.y);
      expect(back.x).toBeCloseTo(original.x, 4);
      expect(back.y).toBeCloseTo(original.y, 4);
    });
  });

  describe('transformImageGrid', () => {
    it('toplu image → csv dönüşümü', () => {
      aligner.autoAlign(
        { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
        { xMin: -15, xMax: 15, yMin: -15, yMax: 15 }
      );

      const grid = [
        { x: 0, y: 0, nT: 100 },
        { x: 0.5, y: 0.5, nT: 0 },
        { x: 1, y: 1, nT: -100 },
      ];

      const result = aligner.transformImageGrid(grid);

      expect(result[0].csvX).toBeCloseTo(-15, 1);
      expect(result[0].csvY).toBeCloseTo(-15, 1);
      expect(result[1].csvX).toBeCloseTo(0, 1);
      expect(result[2].csvX).toBeCloseTo(15, 1);
      expect(result[2].nT).toBe(-100); // Orijinal veri korunur
    });
  });

  describe('qualityCheck', () => {
    it('dönüşüm yoksa kötü', () => {
      const q = aligner.qualityCheck();
      expect(q.quality).toBe('kötü');
      expect(q.score).toBe(0);
    });

    it('otomatik mod → iyi', () => {
      aligner.autoAlign(
        { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
        { xMin: -15, xMax: 15, yMin: -15, yMax: 15 }
      );
      const q = aligner.qualityCheck();
      expect(q.quality).toBe('iyi');
      expect(q.score).toBeGreaterThanOrEqual(70);
    });

    it('4 manuel nokta (kusursuz eşleşme) → yüksek skor', () => {
      addExactBoundsPoints(aligner);
      aligner.computeManualTransform();
      const q = aligner.qualityCheck();
      expect(q.score).toBeGreaterThanOrEqual(70);
      expect(q.quality).toBe('iyi');
      expect(q.details).toContain('referans noktası');
      expect(q.details).toContain('mükemmel');
    });

    it('hatalı referans skoru düşürür (RMSE ölçülü)', () => {
      aligner.addControlPoint(0, 0, -15, -15);
      aligner.addControlPoint(1, 0, 15, -15);
      aligner.addControlPoint(1, 1, 15, 15);
      aligner.addControlPoint(0, 1, -15, 5);
      aligner.computeManualTransform();
      const q = aligner.qualityCheck();
      expect(q.score).toBeLessThan(70);
      expect(q.details).toMatch(/RMSE=/);
    });

    it('3 manuel nokta → hizalama yok ve uyarı metni', () => {
      aligner.addControlPoint(0, 0, -15, -15);
      aligner.addControlPoint(1, 1, 15, 15);
      aligner.addControlPoint(0.5, 0.5, 0, 0);
      const q = aligner.qualityCheck();
      expect(q.score).toBe(0);
      expect(q.quality).toBe('kötü');
      expect(q.details).toContain('hizalama uygulanmaz');
    });

    it('otomatik mod asgari nokta kuralından etkilenmez', () => {
      aligner.autoAlign(
        { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
        { xMin: -15, xMax: 15, yMin: -15, yMax: 15 }
      );
      expect(aligner.transform).not.toBeNull();
      expect(aligner.qualityCheck().quality).toBe('iyi');
    });
  });

  describe('artık analizi / şüpheli nokta', () => {
    /** 30 m'lik havuzun dört köşesi: kusursuz eşleşme. */
    function addPerfectCorners(a) {
      a.addControlPoint(0, 0, -15, -15);
      a.addControlPoint(1, 0, 15, -15);
      a.addControlPoint(1, 1, 15, 15);
      a.addControlPoint(0, 1, -15, 15);
    }

    it('kusursuz hizalamada şüpheli yok', () => {
      addPerfectCorners(aligner);
      aligner.computeManualTransform();

      expect(aligner.pointResiduals().map(r => r.residual)).toEqual([0, 0, 0, 0]);
      expect(aligner.suspectPoints()).toEqual([]);
      expect(aligner.suspectPoint()).toBeNull();
      expect(aligner.qualityCheck().suspects).toEqual([]);
    });

    it('5 noktada yanlış girilen nokta tek başına şüpheli olur', () => {
      aligner.addControlPoint(0, 0, -15, -15);
      aligner.addControlPoint(1, 0, 15, -5); // Y hatalı: -15 yerine -5
      aligner.addControlPoint(1, 1, 15, 15);
      aligner.addControlPoint(0, 1, -15, 15);
      aligner.addControlPoint(0.5, 0.5, 0, 0);
      aligner.computeManualTransform();

      const suspects = aligner.suspectPoints();
      expect(suspects.length).toBe(1);
      expect(suspects[0].index).toBe(1);
      expect(suspects[0].label).toBe('P2');
      expect(suspects[0].residual).toBeCloseTo(5.5, 1);
      expect(suspects[0].residual).toBeGreaterThan(suspects[0].othersMean * SUSPECT_RATIO);
      expect(aligner.suspectPoint().label).toBe('P2');
    });

    it('4 noktada artık ikiye bölünür: iki aday birlikte bildirilir', () => {
      addPerfectCorners(aligner);
      aligner.controlPoints[3].csvY = 5; // P4 hatalı (15 yerine 5)
      aligner.computeManualTransform();

      const suspects = aligner.suspectPoints();
      // En küçük kareler dönüşümü sapmayı P3 ve P4 arasında paylaştırır;
      // veriden hangisinin yanlış olduğu çıkarılamaz → ikisi de bildirilir.
      expect(suspects.map(s => s.label)).toEqual(['P3', 'P4']);
      expect(suspects.every(s => s.residual > 4)).toBe(true);
      expect(aligner.suspectPoint().label).toBe(suspects[0].label);
    });

    it('şüpheli nokta silinince uyarı kalkar', () => {
      addPerfectCorners(aligner);
      aligner.controlPoints[3].csvY = 5;
      aligner.computeManualTransform();
      expect(aligner.suspectPoints().length).toBeGreaterThan(0);

      aligner.controlPoints.pop();
      aligner.computeManualTransform();
      expect(aligner.suspectPoints()).toEqual([]);
      expect(aligner.suspectPoint()).toBeNull();
    });

    it('küçük gürültü (≤0.5 m) şüpheli işaretlemez', () => {
      aligner.addControlPoint(0, 0, -14.6, -15.2);
      aligner.addControlPoint(1, 0, 15.3, -14.7);
      aligner.addControlPoint(1, 1, 14.8, 15.4);
      aligner.addControlPoint(0, 1, -15.1, 14.9);
      aligner.computeManualTransform();

      expect(aligner.suspectPoints()).toEqual([]);
    });

    it('tüm noktalar aynı yönde kayıksa (havuz ölçeği yanlış) şüpheli yok', () => {
      // Ölçek uyuşmazlığı kalite kutusunun "ölçek oranı" maddesinin konusudur;
      // tek bir noktayı silmeye çağırmak yanlış yönlendirme olurdu.
      aligner.addControlPoint(0, 0, -10, -10);
      aligner.addControlPoint(1, 0, 10, -10);
      aligner.addControlPoint(1, 1, 10, 10);
      aligner.addControlPoint(0, 1, -10, 10);
      aligner.computeManualTransform();

      expect(aligner.suspectPoints()).toEqual([]);
    });

    it('yetersiz nokta sayısında ve otomatik modda şüpheli hesaplanmaz', () => {
      aligner.addControlPoint(0, 0, -15, -15);
      aligner.addControlPoint(1, 1, 15, 15);
      aligner.addControlPoint(0.5, 0.5, 0, 0);
      expect(aligner.pointResiduals()).toEqual([]);
      expect(aligner.suspectPoints()).toEqual([]);

      aligner.autoAlign(
        { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
        { xMin: -15, xMax: 15, yMin: -15, yMax: 15 }
      );
      expect(aligner.suspectPoints()).toEqual([]);
    });

    it('arşivden geri yüklenen hizalamada artık yeniden hesaplanır', () => {
      addPerfectCorners(aligner);
      aligner.controlPoints[3].csvY = 5;
      aligner.computeManualTransform();

      const restored = CoordinateAligner.fromJSON(aligner.toJSON());
      expect(restored.suspectPoint()).not.toBeNull();
      expect(restored.suspectPoints().length).toBe(2);
    });

    it('kalite skoru şüpheli varken düşer ve metin noktayı adıyla söyler', () => {
      addPerfectCorners(aligner);
      aligner.controlPoints[3].csvY = 5;
      aligner.computeManualTransform();

      const q = aligner.qualityCheck();
      expect(q.details).toContain('şüpheli');
      expect(q.details).toMatch(/P[34]/);
      expect(q.score).toBeLessThan(70);
      expect(q.suspect).not.toBeNull();
      expect(q.suspects.length).toBe(2);
    });
  });

  describe('autoAlignFromData', () => {
    it('gerçek veri ile otomatik hizalama', () => {
      const imageGrid = [
        { x: 0, y: 0, nT: 100 },
        { x: 0.5, y: 0.5, nT: 0 },
        { x: 1, y: 1, nT: -100 },
      ];

      const csvPoints = [
        { x: -15, y: -15, magnetic: 400 },
        { x: 0, y: 0, magnetic: 300 },
        { x: 15, y: 15, magnetic: 200 },
      ];

      const aligner = autoAlignFromData(imageGrid, csvPoints);
      expect(aligner.mode).toBe('auto');
      expect(aligner.transform).not.toBeNull();
    });
  });

  describe('toJSON / fromJSON', () => {
    it('serileştirme ve geri yükleme', () => {
      aligner.autoAlign(
        { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
        { xMin: -15, xMax: 15, yMin: -15, yMax: 15 }
      );
      aligner.addControlPoint(0.5, 0.5, 0, 0);

      const json = aligner.toJSON();
      const restored = CoordinateAligner.fromJSON(json);

      expect(restored.mode).toBe('auto');
      expect(restored.transform.scaleX).toBeCloseTo(30, 1);
      expect(restored.controlPoints.length).toBe(1);
    });
  });
});
