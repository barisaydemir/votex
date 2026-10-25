import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as THREE from 'three';
import { installDomStubs, restoreDomStubs } from './helpers/headlessScene.js';
import {
  generateHints,
  formatHintsList,
  generateCombinedReport,
  HINT_TYPES,
  HINT_SIZES,
  HYBRID_HINTS_LAYER,
  HINT_LIST_LIMIT,
  hintTypeLabel,
  hintRowFields,
  formatHintRow,
  formatHintRows,
  sceneObjectForHint,
  removeHintFromScene,
} from '../hybridHints.js';
import { WORLD_HYBRID, isHintLayer, worldOfLayer } from '../../app/worldLayers.js';

describe('hybridHints', () => {
  // Mock cross-validation sonucu
  const mockCrossValResult = {
    matches: [
      {
        image: { x: 0, y: 0, type: 'oda', depth: 5, magnetic: 300 },
        csv: { x: 0.5, y: 0.5, type: 'oda', depth: 5.2, magnetic: 310 },
        distance: 0.7,
        depthDiff: 0.2,
        magneticDiff: 10,
        typeMatch: true,
        isConsistent: true,
        confidence: 0.85,
      },
      {
        image: { x: 10, y: 10, type: 'metal', depth: 3, magnetic: 400 },
        csv: { x: 10.2, y: 9.8, type: 'metal', depth: 3.1, magnetic: 390 },
        distance: 0.28,
        depthDiff: 0.1,
        magneticDiff: 10,
        typeMatch: true,
        isConsistent: true,
        confidence: 0.92,
      },
    ],
    mismatches: [
      {
        image: { x: 20, y: 20, type: 'oda', depth: 8, magnetic: 200 },
        csv: { x: 20, y: 20, type: 'tunnel', depth: 12, magnetic: 180 },
        distance: 0,
        depthDiff: 4,
        magneticDiff: 20,
        typeMatch: false,
        isConsistent: false,
        confidence: 0.4,
      },
    ],
    unmatchedImage: [
      { x: 30, y: 30, type: 'oda', depth: 6, magnetic: 350, confidence: 0.7 },
    ],
    unmatchedCsv: [
      { x: 40, y: 40, type: 'metal', depth: 2, magnetic: 450, confidence: 0.8 },
    ],
    stats: {
      agreementRate: 0.67,
      overallConfidence: 0.72,
    },
  };

  describe('HINT_TYPES', () => {
    it('tüm tipler tanımlı', () => {
      expect(HINT_TYPES.consensus).toBeDefined();
      expect(HINT_TYPES.imageStrong).toBeDefined();
      expect(HINT_TYPES.csvStrong).toBeDefined();
      expect(HINT_TYPES.uncertain).toBeDefined();
    });

    it('öncelik sırası doğru', () => {
      expect(HINT_TYPES.consensus.priority).toBeLessThan(HINT_TYPES.imageStrong.priority);
      expect(HINT_TYPES.imageStrong.priority).toBeLessThan(HINT_TYPES.csvStrong.priority);
      expect(HINT_TYPES.csvStrong.priority).toBeLessThan(HINT_TYPES.uncertain.priority);
    });
  });

  describe('sahne katmanı', () => {
    // İpucu topları sahnenin en kalabalık katmanıdır: HİBRİT dünyasında kalmalı
    // AMA İPUÇLARI aç/kapa tercihini yok saymamalı (tek kaynak worldLayers.js).
    it('hibrit dünyasında bir ipucu katmanıdır', () => {
      expect(HYBRID_HINTS_LAYER).toBe('hybrid-hints');
      expect(worldOfLayer(HYBRID_HINTS_LAYER)).toBe(WORLD_HYBRID);
      expect(isHintLayer(HYBRID_HINTS_LAYER)).toBe(true);
    });
  });

  describe('HINT_SIZES', () => {
    it('boyutlar tanımlı', () => {
      expect(HINT_SIZES.consensus).toBeGreaterThan(0);
      expect(HINT_SIZES.imageStrong).toBeGreaterThan(0);
      expect(HINT_SIZES.csvStrong).toBeGreaterThan(0);
      expect(HINT_SIZES.uncertain).toBeGreaterThan(0);
    });

    it('konsensüs en büyük', () => {
      expect(HINT_SIZES.consensus).toBeGreaterThanOrEqual(HINT_SIZES.imageStrong);
      expect(HINT_SIZES.consensus).toBeGreaterThanOrEqual(HINT_SIZES.csvStrong);
    });
  });

  describe('generateHints', () => {
    it('boş sonuç ile', () => {
      const hints = generateHints(null);
      expect(hints.length).toBe(0);
    });

    it('normal sonuç ile', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      expect(hints.length).toBeGreaterThan(0);
    });

    it('konsensüs tespitleri üretilir', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      const consensus = hints.filter(h => h.type === 'consensus');
      expect(consensus.length).toBe(2); // 2 uyumlu eşleşme
    });

    it('image-strong tespitler üretilir', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      const imageHints = hints.filter(h => h.type === 'imageStrong');
      expect(imageHints.length).toBe(1); // 1 eşleşmemiş image
    });

    it('csv-strong tespitler üretilir', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      const csvHints = hints.filter(h => h.type === 'csvStrong');
      expect(csvHints.length).toBe(1); // 1 eşleşmemiş CSV
    });

    it('uncertain tespitler üretilir', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      const uncertain = hints.filter(h => h.type === 'uncertain');
      expect(uncertain.length).toBe(1); // 1 uyumsuz
    });

    it('öncelik sırasına göre sıralı', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      for (let i = 1; i < hints.length; i++) {
        const prev = HINT_TYPES[hints[i - 1].type]?.priority || 99;
        const curr = HINT_TYPES[hints[i].type]?.priority || 99;
        expect(prev).toBeLessThanOrEqual(curr);
      }
    });

    it('minimum güven eşiği', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.9 });
      // Yüksek eşik → daha az ipucu
      expect(hints.length).toBeLessThanOrEqual(5);
    });

    it('ipucu yapısı doğru', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      for (const h of hints) {
        expect(typeof h.type).toBe('string');
        expect(typeof h.x).toBe('number');
        expect(typeof h.y).toBe('number');
        expect(typeof h.depth).toBe('number');
        expect(typeof h.confidence).toBe('number');
        expect(typeof h.label).toBe('string');
        expect(h.confidence).toBeGreaterThanOrEqual(0);
        expect(h.confidence).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('formatHintRow / formatHintRows (HİBRİT paneli listesi)', () => {
    const mkHint = (over = {}) => ({
      type: 'imageStrong', x: 1, y: 2, depth: 6.4, confidence: 0.62, label: 'Image Güçlü', ...over,
    });

    it('satır tip · güven · derinlik yazar ve tıklanabilir/✕ indeksleri taşır', () => {
      const html = formatHintRow(mkHint(), 3);
      expect(html).toContain('data-hint-focus="3"');
      expect(html).toContain('data-hint-dismiss="3"');
      expect(html).toContain(hintTypeLabel('imageStrong'));
      expect(html).toContain('%62');
      expect(html).toContain('6.4 m');
    });

    it('ölçüsü olmayan ipucunda sayı uydurmaz', () => {
      const f = hintRowFields({ type: 'consensus' });
      expect(f.confidenceText).toBe('—');
      expect(f.depthText).toBe('derinlik belirsiz');
    });

    it('liste: sayı satırı + satırlar, sınır aşılırsa kalanı söyler', () => {
      const many = Array.from({ length: HINT_LIST_LIMIT + 3 }, (_, i) => mkHint({ depth: i + 1 }));
      const html = formatHintRows(many);
      expect(html).toContain(`${many.length} ipucu`);
      expect(html).toContain('+3 ipucu daha');
      expect(html.match(/data-hint-focus=/g)).toHaveLength(HINT_LIST_LIMIT);
    });

    it('kaldırılan satır işaretlenir ve ✕ kapanır, sayı yazılır', () => {
      const hints = [mkHint(), mkHint({ type: 'csvStrong', depth: 3 })];
      const html = formatHintRows(hints, { dismissed: (i) => i === 0 });
      expect(html).toContain('is-dismissed');
      expect(html).toContain('1 kaldırıldı');
      expect(html).toContain('disabled');
    });

    it('ipucu yoksa dürüst boş mesaj', () => {
      expect(formatHintRows([])).toContain('hints-empty');
      expect(formatHintRows(null)).toContain('hints-empty');
    });
  });

  describe('sahne eşleşmesi (referans)', () => {
    // Kaldırma `invalidate()` çağırır (render-on-demand); Node'da rAF yok →
    // paylaşılan başsız koşum taklidi (helpers/headlessScene.js).
    beforeAll(() => { installDomStubs(); });
    afterAll(() => { restoreDomStubs(); });

    /** addHintsToScene'in ürettiği yapının gerçek THREE karşılığı. */
    const fakeScene = () => {
      const group = new THREE.Group();
      group.name = 'hybridHints';
      return {
        group,
        getObjectByName: (n) => (n === 'hybridHints' ? group : null),
      };
    };
    const marker = (hint, isMarker = false) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 4, 4), new THREE.MeshBasicMaterial());
      mesh.userData = { hint };
      if (isMarker) mesh.userData.hintMarker = true;
      return mesh;
    };

    it('kopya ipucu (source) kaynağıyla eşleşir, sıraya göre değil', () => {
      const scene = fakeScene();
      const original = { type: 'imageStrong', x: 1, y: 1, depth: 5 };
      const copy = { ...original, source: original };
      const top = marker(copy, true);
      scene.group.add(top);
      expect(sceneObjectForHint(scene, original)).toBe(top);
      expect(sceneObjectForHint(scene, { type: 'imageStrong', x: 9, y: 9, depth: 5 })).toBe(null);
    });

    it('tek ipucu kaldırma top+halka+çizgiyi birlikte siler', () => {
      const scene = fakeScene();
      const original = { type: 'consensus', x: 0, y: 0, depth: 4 };
      const copy = { ...original, source: original };
      const other = { type: 'csvStrong', x: 5, y: 5, depth: 9 };
      scene.group.add(marker(copy, true), marker(copy), marker(other));
      expect(removeHintFromScene(scene, original)).toBe(2);
      expect(scene.group.children).toHaveLength(1);
      expect(scene.group.children[0].userData.hint).toBe(other);
    });

    it('sahnede olmayan ipucu için 0 döner (uydurma başarı yok)', () => {
      const scene = fakeScene();
      expect(removeHintFromScene(scene, { type: 'consensus', x: 0, y: 0, depth: 1 })).toBe(0);
      expect(sceneObjectForHint(null, {})).toBe(null);
    });
  });

  describe('formatHintsList', () => {
    it('boş liste', () => {
      const html = formatHintsList([]);
      expect(html).toContain('hints-empty');
    });

    it('null liste', () => {
      const html = formatHintsList(null);
      expect(html).toContain('hints-empty');
    });

    it('normal liste', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      const html = formatHintsList(hints);
      expect(html).toContain('hints-list');
      expect(html).toContain('hints-group');
    });

    it('grup başlıkları', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      const html = formatHintsList(hints);
      expect(html).toContain('Konsensüs');
    });
  });

  describe('generateCombinedReport', () => {
    it('boş rapor', () => {
      const html = generateCombinedReport(null, null);
      expect(html).toBe('');
    });

    it('normal rapor', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      const html = generateCombinedReport(mockCrossValResult, hints);
      expect(html).toContain('cv-combined-report');
      expect(html).toContain('Hibrit Geri Besleme');
      expect(html).toContain('Konsensüs');
    });

    it('istatistikler', () => {
      const hints = generateHints(mockCrossValResult, { minConfidence: 0.3 });
      const html = generateCombinedReport(mockCrossValResult, hints);
      expect(html).toContain('cvcr-stat');
    });
  });

  describe('Edge cases', () => {
    it('sadece_matches', () => {
      const result = {
        matches: mockCrossValResult.matches,
        mismatches: [],
        unmatchedImage: [],
        unmatchedCsv: [],
      };
      const hints = generateHints(result, { minConfidence: 0.3 });
      expect(hints.filter(h => h.type === 'consensus').length).toBe(2);
    });

    it('sadece_mismatches', () => {
      const result = {
        matches: [],
        mismatches: mockCrossValResult.mismatches,
        unmatchedImage: [],
        unmatchedCsv: [],
      };
      const hints = generateHints(result, { minConfidence: 0.3 });
      expect(hints.filter(h => h.type === 'uncertain').length).toBe(1);
    });

    it('çok fazla_ipucu', () => {
      const manyMatches = Array.from({ length: 50 }, (_, i) => ({
        image: { x: i, y: i, type: 'oda', depth: 5 },
        csv: { x: i + 0.1, y: i + 0.1, type: 'oda', depth: 5 },
        distance: 0.14,
        depthDiff: 0,
        magneticDiff: 0,
        typeMatch: true,
        isConsistent: true,
        confidence: 0.8,
      }));

      const result = { matches: manyMatches, mismatches: [], unmatchedImage: [], unmatchedCsv: [] };
      const hints = generateHints(result, { minConfidence: 0.3 });
      expect(hints.length).toBe(50);
    });
  });
});
