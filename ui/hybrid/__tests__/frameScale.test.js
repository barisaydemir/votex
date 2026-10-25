import { describe, it, expect } from 'vitest';
import {
  FRAME_MIN_M,
  FRAME_MAX_M,
  normaliseFrame,
  parseFrameMetres,
  resolveHybridFrame,
  suggestFrameFromBounds,
  frameNoteText,
  framePointFromBounds,
  DEFAULT_DEPTH_M,
  DEPTH_MAX_M,
  deepestDepthMeter,
  resolveHybridDepth,
  SCALE_UNITY_TOLERANCE,
  scaleToFrame,
  isUnityScale,
  boundsSpan,
  fitFrameToBounds,
  FRAME_FIT_MARGIN_M,
  liveFrameFromBounds,
} from '../frameScale.js';

/**
 * HİBRİT metraj çerçevesi testleri.
 *
 * Kural: en/boy iki ekseni AYRI metre değeriyle kurar; boş bırakılırsa havuz
 * boyutu (kare) kullanılır — eski davranış korunur. Veri aralığı metre gibi
 * görünmüyorsa (piksel) öneri yapılmaz, sayı uydurulmaz.
 */
describe('frameScale', () => {
  describe('parseFrameMetres', () => {
    it('boş/geçersiz girdiyi null yapar', () => {
      expect(parseFrameMetres('')).toBe(null);
      expect(parseFrameMetres('   ')).toBe(null);
      expect(parseFrameMetres(null)).toBe(null);
      expect(parseFrameMetres(undefined)).toBe(null);
      expect(parseFrameMetres('abc')).toBe(null);
      expect(parseFrameMetres('0')).toBe(null);
      expect(parseFrameMetres('-4')).toBe(null);
    });

    it('virgüllü ondalığı da okur', () => {
      expect(parseFrameMetres('44')).toBe(44);
      expect(parseFrameMetres('22,5')).toBe(22.5);
      expect(parseFrameMetres(30)).toBe(30);
    });
  });

  describe('normaliseFrame', () => {
    it('sayıyı kare çerçeve, nesneyi en/boy çerçeve okur', () => {
      expect(normaliseFrame(30)).toEqual({ widthM: 30, lengthM: 30, square: true });
      expect(normaliseFrame({ widthM: 44, lengthM: 22 })).toEqual({ widthM: 44, lengthM: 22, square: false });
      expect(normaliseFrame({ sizeM: 12 })).toEqual({ widthM: 12, lengthM: 12, square: true });
    });

    it('eksik/geçersiz değerde geri düşer (uydurma çerçeve kurmaz)', () => {
      expect(normaliseFrame(null, { fallbackM: 25 })).toEqual({ widthM: 25, lengthM: 25, square: true });
      expect(normaliseFrame({ widthM: 44 }, { fallbackM: 25 })).toEqual({ widthM: 44, lengthM: 44, square: true });
      expect(normaliseFrame({ widthM: 0, lengthM: -3 }, { fallbackM: 25 })).toEqual({ widthM: 25, lengthM: 25, square: true });
    });
  });

  describe('resolveHybridFrame', () => {
    it('iki alan boşsa kare havuz boyutuna düşer (eski davranış)', () => {
      const f = resolveHybridFrame({ poolSizeM: 30 });
      expect(f).toMatchObject({ widthM: 30, lengthM: 30, square: true, source: 'pool', clamped: null });
    });

    it('en/boy verilirse iki ekseni ayrı kurar', () => {
      const f = resolveHybridFrame({ widthRaw: 44, lengthRaw: 22, poolSizeM: 30 });
      expect(f).toMatchObject({ widthM: 44, lengthM: 22, square: false, source: 'operator' });
    });

    it('tek eksen verilirse eksik eksen havuzdan gelir ve kaynak söylenir', () => {
      const f = resolveHybridFrame({ widthRaw: 44, poolSizeM: 30 });
      expect(f).toMatchObject({ widthM: 44, lengthM: 30, source: 'mixed', fallbackSource: 'pool' });
    });

    it('iki alan boşken VERİ sınırları çerçeveyi kurar (havuz değil)', () => {
      const f = resolveHybridFrame({
        poolSizeM: 100,
        bounds: { xMin: -3, xMax: 3, yMin: -3, yMax: 3 },
      });
      expect(f).toMatchObject({ widthM: 6, lengthM: 6, source: 'data' });
      expect(f.fallbackSource).toBe('data');
      expect(f.clamped).toBe(null);
    });

    it('veri sınırı büyükse KIRPILMAZ (gerçek 600 m saha olabilir)', () => {
      const f = resolveHybridFrame({
        bounds: { xMin: 0, xMax: 600, yMin: 0, yMax: 300 },
      });
      expect(f).toMatchObject({ widthM: 600, lengthM: 300, source: 'data' });
    });

    it('operatör girdisi veriyi ezer; tek eksen veriden tamamlanır', () => {
      const bounds = { xMin: 0, xMax: 44, yMin: 0, yMax: 22 };
      expect(resolveHybridFrame({ widthRaw: 10, lengthRaw: 10, bounds })).toMatchObject({
        widthM: 10, lengthM: 10, source: 'operator',
      });
      expect(resolveHybridFrame({ widthRaw: 10, bounds })).toMatchObject({
        widthM: 10, lengthM: 22, source: 'mixed', fallbackSource: 'data',
      });
    });

    it('veri sınırı bozuksa havuz yedeğine düşer (uydurma çerçeve yok)', () => {
      const f = resolveHybridFrame({ poolSizeM: 30, bounds: { xMin: 5, xMax: 5, yMin: 0, yMax: 4 } });
      expect(f).toMatchObject({ widthM: 30, lengthM: 30, source: 'pool' });
    });

    it('sınır dışı değeri kırpar ve kırptığını bildirir', () => {
      const big = resolveHybridFrame({ widthRaw: 5000, lengthRaw: 20, poolSizeM: 30 });
      expect(big.widthM).toBe(FRAME_MAX_M);
      expect(big.clamped).toEqual({ axis: 'en', from: 5000, to: FRAME_MAX_M });
      const small = resolveHybridFrame({ widthRaw: 0.2, lengthRaw: 20 });
      expect(small.widthM).toBe(FRAME_MIN_M);
      expect(small.clamped).toEqual({ axis: 'en', from: 0.2, to: FRAME_MIN_M });
    });

    it('havuz boyutu geçersizse 30 m varsayılır', () => {
      expect(resolveHybridFrame({ poolSizeM: 0 }).widthM).toBe(30);
      expect(resolveHybridFrame({ poolSizeM: Number.NaN }).lengthM).toBe(30);
    });
  });

  describe('suggestFrameFromBounds', () => {
    it('metre görünen aralığı önerir', () => {
      const s = suggestFrameFromBounds({ xMin: 0, xMax: 44, yMin: -5, yMax: 17 }, { poolSizeM: 30 });
      expect(s.ok).toBe(true);
      expect(s.widthM).toBe(44);
      expect(s.lengthM).toBe(22);
      expect(s.note).toContain('44 × 22 m');
    });

    it('piksel/birim şüphesinde öneri yapmaz, sebebi söyler', () => {
      const s = suggestFrameFromBounds({ xMin: 0, xMax: 3200, yMin: 0, yMax: 1800 }, { poolSizeM: 30 });
      expect(s.ok).toBe(false);
      expect(s.widthM).toBe(null);
      expect(s.note).toContain('metre birimi değil');
      expect(s.note).toContain('3200');
    });

    it('sınır yoksa dürüst davranır', () => {
      expect(suggestFrameFromBounds(null).ok).toBe(false);
      expect(suggestFrameFromBounds({ xMin: 5, xMax: 5, yMin: 0, yMax: 4 }).ok).toBe(false);
    });
  });

  describe('fitFrameToBounds (kayıt çerçevesi)', () => {
    const wide = { xMin: 0.9, xMax: 13.19, yMin: -2.1, yMax: 12.47 };

    it('kayıt operatör çerçevesinden büyükse YALNIZ büyür (kapsar)', () => {
      const out = fitFrameToBounds({ widthM: 6, lengthM: 8 }, wide);
      expect(out.fitted).toBe(true);
      expect(out.widthFitted).toBe(true);
      expect(out.lengthFitted).toBe(true);
      // Çerçeve AÇIKLIĞI kapsar (mutlak üst sınır değil): 13.19 − 0.90 = 12.29 m.
      expect(out.frame.widthM).toBeGreaterThanOrEqual(12.29);
      expect(out.frame.lengthM).toBeGreaterThanOrEqual(14.57);
      // Kenar noktası tam sınıra düşmesin: en az pay kadar büyük.
      expect(out.frame.widthM - 12.29).toBeGreaterThanOrEqual(FRAME_FIT_MARGIN_M - 1e-9);
    });

    it('operatör çerçevesi kaydı kapsıyorsa DOKUNULMAZ (küçültmez)', () => {
      const out = fitFrameToBounds({ widthM: 30, lengthM: 40 }, wide);
      expect(out.fitted).toBe(false);
      expect(out.frame).toEqual({ widthM: 30, lengthM: 40, square: false });
      expect(out.reason).toBe('');
    });

    it('yalnız sığmayan eksen büyür', () => {
      const out = fitFrameToBounds({ widthM: 6, lengthM: 40 }, wide);
      expect(out.widthFitted).toBe(true);
      expect(out.lengthFitted).toBe(false);
      expect(out.frame.lengthM).toBe(40);
    });

    it('tek hatlı taramada sıfır eksen operatör değerinde kalır', () => {
      const line = { xMin: 0, xMax: 12, yMin: 5, yMax: 5 };
      const out = fitFrameToBounds({ widthM: 6, lengthM: 8 }, line);
      expect(out.widthFitted).toBe(true);
      expect(out.lengthFitted).toBe(false);
      expect(out.frame.lengthM).toBe(8);
      expect(out.frame.widthM).toBeGreaterThanOrEqual(12);
    });

    it('sınır yok/bozuksa çerçeve değişmez', () => {
      const base = { widthM: 6, lengthM: 8, square: false };
      expect(fitFrameToBounds({ widthM: 6, lengthM: 8 }, null).frame).toEqual(base);
      expect(fitFrameToBounds({ widthM: 6, lengthM: 8 }, { xMin: Number.NaN }).fitted).toBe(false);
      expect(fitFrameToBounds({ widthM: 6, lengthM: 8 }, {}).fitted).toBe(false);
    });

    it('piksel şüphesinde o eksen büyütülmez ve sebep yazılır', () => {
      const out = fitFrameToBounds({ widthM: 6, lengthM: 8 }, { xMin: 0, xMax: 3200, yMin: 0, yMax: 12 });
      // En ekseni piksel şüphesinde kalır; boy ekseni gerçekten büyür.
      expect(out.widthFitted).toBe(false);
      expect(out.frame.widthM).toBe(6);
      expect(out.lengthFitted).toBe(true);
      expect(out.reason).toContain(String(FRAME_MAX_M));
      expect(out.reason).toContain('piksel');
      const both = fitFrameToBounds({ widthM: 6, lengthM: 8 }, { xMin: 0, xMax: 3200, yMin: 0, yMax: 1200 });
      expect(both.fitted).toBe(false);
      expect(both.frame).toEqual({ widthM: 6, lengthM: 8, square: false });
    });

    it('çerçeve verilmezse geri düşer ve yine büyür', () => {
      const out = fitFrameToBounds(null, wide, { fallbackM: 10 });
      expect(out.fitted).toBe(true);
      expect(out.frame.widthM).toBeGreaterThan(10);
    });
  });

  describe('frameNoteText', () => {
    it('kaynağı ve ölçüyü yazar', () => {
      expect(frameNoteText(resolveHybridFrame({ widthRaw: 44, lengthRaw: 22 }), { poolSizeM: 30 }))
        .toBe('📐 Metraj 44 × 22 m · kaynak: operatör');
      expect(frameNoteText(resolveHybridFrame({ poolSizeM: 30 }), { poolSizeM: 30 }))
        .toBe('📐 Metraj 30 × 30 m · kaynak: havuz boyutu (30 m)');
      expect(frameNoteText(resolveHybridFrame({ widthRaw: 44, poolSizeM: 30 }), { poolSizeM: 30 }))
        .toContain('kaynak: operatör + havuz (eksik eksen havuzdan)');
    });

    it('veriden kurulan çerçeveyi ve kaynağını yazar', () => {
      const frame = resolveHybridFrame({ bounds: { xMin: 0, xMax: 6, yMin: 0, yMax: 4 } });
      expect(frameNoteText(frame, { poolSizeM: 100 }))
        .toBe('📐 Metraj 6 × 4 m · kaynak: veri (6 × 4 m)');
    });

    it('kırpılmayı gizlemez', () => {
      const text = frameNoteText(resolveHybridFrame({ widthRaw: 5000, lengthRaw: 20 }), { poolSizeM: 30 });
      expect(text).toContain('en 5000 → 500 m (sınır)');
    });

    it('geçersiz çerçevede boş döner', () => {
      expect(frameNoteText(null)).toBe('');
      expect(frameNoteText({ widthM: Number.NaN, lengthM: 5 })).toBe('');
    });
  });

  describe('framePointFromBounds', () => {
    const bounds = { xMin: 0, xMax: 100, yMin: 0, yMax: 26.6 };

    it('kaynak noktasını çerçeveye yerleştirir (kaynak boyu ≠ çerçeve)', () => {
      // Veri merkezi → çerçeve merkezi; kaynak kenarı → çerçeve kenarı.
      expect(framePointFromBounds(bounds, 50, 13.3, { widthM: 10, lengthM: 10 }))
        .toEqual({ x: 0, y: 0, inside: true });
      expect(framePointFromBounds(bounds, 100, 26.6, { widthM: 10, lengthM: 20 }))
        .toEqual({ x: 5, y: 10, inside: true });
      expect(framePointFromBounds(bounds, 0, 0, { widthM: 10, lengthM: 20 }))
        .toEqual({ x: -5, y: -10, inside: true });
    });

    it('çerçevenin dışına düşen noktayı gizlemez', () => {
      const out = framePointFromBounds(bounds, 500, 13.3, { widthM: 10, lengthM: 10 });
      expect(out.inside).toBe(false);
      expect(out.x).toBeCloseTo(45, 6);
    });

    it('sınır yoksa nokta çerçeve uzayında sayılır', () => {
      expect(framePointFromBounds(null, 3, -4, { widthM: 10, lengthM: 10 }))
        .toEqual({ x: 3, y: -4, inside: true });
      expect(framePointFromBounds({ xMin: 5, xMax: 5, yMin: 0, yMax: 4 }, 3, -4, 10))
        .toEqual({ x: 3, y: -4, inside: true });
      expect(framePointFromBounds(bounds, Number.NaN, 1, 10)).toBeNull();
    });
  });

  /**
   * Derinlik ekseni regresyonu: eksen CSV havuz boyutundan (csv-pool-size,
   * 100 m'ye kadar) okunuyordu; 10 m'lik metraj çerçevesi 100 m derin bir kuyu
   * gibi görünüyordu. Eksen artık veriye göre kurulur.
   */
  describe('resolveHybridDepth', () => {
    it('varsayılan 10 m — veri sığsa da küçülmez', () => {
      expect(DEFAULT_DEPTH_M).toBe(10);
      expect(resolveHybridDepth().depthM).toBe(10);
      expect(resolveHybridDepth({ deepestM: 3 }).depthM).toBe(10);
      expect(resolveHybridDepth({ deepestM: 3 }).extended).toBe(false);
      expect(resolveHybridDepth({ deepestM: 10 }).depthM).toBe(10);
    });

    it('ölçülen veri aşarsa okunur değere UZAR', () => {
      const d = resolveHybridDepth({ deepestM: 13.2 });
      expect(d.depthM).toBe(15);
      expect(d.extended).toBe(true);
      expect(d.deepestM).toBe(13.2);
      expect(resolveHybridDepth({ deepestM: 26.73 }).depthM).toBe(30);
      expect(resolveHybridDepth({ deepestM: 30 }).depthM).toBe(30);
    });

    it('açık istek tabanı değiştirir, veri onu da aşarsa uzar', () => {
      expect(resolveHybridDepth({ requestedM: 20 }).depthM).toBe(20);
      expect(resolveHybridDepth({ requestedM: 20, deepestM: 44 }).depthM).toBe(45);
      // Geçersiz istek varsayılana düşer (sayı uydurulmaz)
      expect(resolveHybridDepth({ requestedM: 0 }).depthM).toBe(10);
      expect(resolveHybridDepth({ requestedM: "abc" }).depthM).toBe(10);
    });

    it('üst sınırı söyler', () => {
      const d = resolveHybridDepth({ deepestM: 900 });
      expect(d.depthM).toBe(DEPTH_MAX_M);
      expect(d.clamped).toBe(true);
    });
  });

  describe('deepestDepthMeter', () => {
    it('yapı derinliğini (y negatif) ve ipucu derinliğini okur', () => {
      expect(deepestDepthMeter({ structures: [{ depth: 9 }, { y: -12.5 }] })).toBe(12.5);
      expect(deepestDepthMeter({ hints: [{ depth: 4 }, { depth: 22.1 }] })).toBe(22.1);
      expect(deepestDepthMeter({ structures: [{ depth: 8 }], hints: [{ depth: 31 }] })).toBe(31);
    });

    it('derinliği BELİRSİZ tespiti saymaz', () => {
      expect(deepestDepthMeter({ structures: [{ depth: 24, depthKnown: false }] })).toBe(null);
      expect(deepestDepthMeter({ structures: [{ depthKnown: false, y: -24 }] })).toBe(null);
    });

    it('ölçüm yoksa null (uydurma derinlik yok)', () => {
      expect(deepestDepthMeter()).toBe(null);
      expect(deepestDepthMeter({ structures: [], hints: [] })).toBe(null);
      expect(deepestDepthMeter({ hints: [{ depth: 0 }] })).toBe(null);
    });
  });

  /**
   * Kaynak ölçüsü → çerçeve ölçeği: ELIC yapı/yüzey notu ile sahne içi yüzey
   * künyesi AYNI iddiayı ("ölçek ×1") bu yardımcılardan verir.
   */
  describe('scaleToFrame / isUnityScale', () => {
    it('eksen başına ölçeği kaynak ölçüsünden türetir', () => {
      expect(scaleToFrame({ widthM: 100, lengthM: 50 }, { widthM: 10, lengthM: 10 }))
        .toEqual({ scaleX: 0.1, scaleZ: 0.2 });
      expect(scaleToFrame({ widthM: 24, lengthM: 24 }, 24)).toEqual({ scaleX: 1, scaleZ: 1 });
      expect(scaleToFrame({ widthM: 30, lengthM: 20 }, 30).scaleZ).toBeCloseTo(1.5, 6);
    });

    it('ölçü/çerçeve okunamıyorsa ölçek ÜRETMEZ (varsayılan çerçeve uydurulmaz)', () => {
      expect(scaleToFrame(null, 30)).toBe(null);
      expect(scaleToFrame({ widthM: 0, lengthM: 10 }, 30)).toBe(null);
      expect(scaleToFrame({ widthM: 10, lengthM: 10 }, null)).toBe(null);
      expect(scaleToFrame({ widthM: 10, lengthM: 10 }, {})).toBe(null);
      expect(scaleToFrame({ widthM: 10, lengthM: 10 }, Number.NaN)).toBe(null);
    });

    it('×1 toleransı tek kaynaktan okunur', () => {
      expect(SCALE_UNITY_TOLERANCE).toBeGreaterThan(0);
      expect(isUnityScale(1, 1)).toBe(true);
      expect(isUnityScale(1.001, 0.999)).toBe(true); // tolerans içinde
      expect(isUnityScale(1.2, 1)).toBe(false);
      expect(isUnityScale(Number.NaN, 1)).toBe(false);
      expect(isUnityScale(null, null)).toBe(false);
    });
  });

  describe('boundsSpan', () => {
    it('sınır açıklığını döndürür (ölçek karşılaştırmasının girdisi)', () => {
      expect(boundsSpan({ xMin: 0, xMax: 100, yMin: 0, yMax: 26.6 }))
        .toEqual({ widthM: 100, lengthM: 26.6 });
    });

    it('geçersiz/kapalı kutuda null (uydurma açıklık yok)', () => {
      expect(boundsSpan(null)).toBe(null);
      expect(boundsSpan({ xMin: 5, xMax: 5, yMin: 0, yMax: 4 })).toBe(null);
      expect(boundsSpan({ xMin: 0, xMax: 5 })).toBe(null);
    });
  });

  describe('liveFrameFromBounds (milimetre: YALNIZ canlı akış penceresi)', () => {
    it('pencere ölçülen sınır + kenar payıdır — basamak YOK', () => {
      // 5 × 5 m + 0,1 m pay; eskiden 7 m'lik basamağa oturuyordu (%40 boşluk).
      const out = liveFrameFromBounds({ xMin: 0, xMax: 5, yMin: 0, yMax: 5 });
      expect(out.frame).toEqual({ widthM: 5.1, lengthM: 5.1, square: true });
      expect(out.span).toEqual({ widthM: 5, lengthM: 5 });
      expect(out.reason).toBe('');
    });

    it('gerçek taramada pay yalnız kenar payıdır (12,29 m pencereyi 15 m yapmaz)', () => {
      const out = liveFrameFromBounds({ xMin: 0.9, xMax: 13.19, yMin: -2.1, yMax: 12.47 });
      expect(out.frame.widthM).toBe(12.39); // 12,29 + 0,1
      expect(out.frame.lengthM).toBe(14.67); // 14,57 + 0,1
      expect(out.frame.square).toBe(false);
      // Her iki eksende fazlalık tam olarak kenar payı kadar.
      expect(out.frame.widthM - out.span.widthM).toBeCloseTo(FRAME_FIT_MARGIN_M, 6);
      expect(out.frame.lengthM - out.span.lengthM).toBeCloseTo(FRAME_FIT_MARGIN_M, 6);
    });

    it('doluluk oranı sınırdan bağımsız sabittir (harita pencereyi hep dolu görür)', () => {
      const spans = [1, 3.7, 8.25, 12.29, 30, 60];
      for (const span of spans) {
        const out = liveFrameFromBounds({ xMin: 0, xMax: span, yMin: 0, yMax: span });
        const fill = span / out.frame.widthM;
        // Küçük taramada asgari kenar (1 m) doluluğu düşürebilir; 3 m üstünde
        // doluluk %96'nın altına inmez (eski basamaklarda %67'ye kadar düşüyordu).
        if (span >= 3) expect(fill).toBeGreaterThan(0.96);
      }
    });

    it('pencere 1 cm\u2019e yuvarlanır — kayan nokta gürültüsü pencereyi oynatmaz', () => {
      const out = liveFrameFromBounds({ xMin: 0, xMax: 3.3333, yMin: 0, yMax: 2.0049 });
      expect(out.frame.widthM).toBe(3.43); // 3,3333 + 0,1 → 3,43
      expect(out.frame.lengthM).toBe(2.1); // 2,0049 + 0,1 → 2,1
    });

    it('tek noktada asgari kenar (uydurma ölçü yazılmaz)', () => {
      const out = liveFrameFromBounds({ xMin: 4, xMax: 4, yMin: 9, yMax: 9 });
      expect(out.frame).toEqual({ widthM: FRAME_MIN_M, lengthM: FRAME_MIN_M, square: true });
      expect(out.span).toEqual({ widthM: 0, lengthM: 0 });
    });

    it('sınır yoksa pencere kurulmaz (sebep söylenir)', () => {
      expect(liveFrameFromBounds(null)).toEqual({ frame: null, span: null, reason: 'ölçüm sınırı yok' });
      expect(liveFrameFromBounds({}).frame).toBe(null);
    });

    it('birim şüphesinde (500 m üstü) pencere kurulmaz', () => {
      const out = liveFrameFromBounds({ xMin: 0, xMax: 900, yMin: 0, yMax: 3 });
      expect(out.frame).toBe(null);
      expect(out.reason).toContain(`${FRAME_MAX_M} m üstünde`);
      expect(out.span.widthM).toBe(900);
    });

    it('pencere açıklıkla birlikte büyür, tavana çıkmaz (500 m üstü reddedilir)', () => {
      const small = liveFrameFromBounds({ xMin: 0, xMax: 10, yMin: 0, yMax: 10 });
      const grown = liveFrameFromBounds({ xMin: 0, xMax: 10.2, yMin: 0, yMax: 10 });
      expect(grown.frame.widthM).toBeGreaterThan(small.frame.widthM);
      // Sınır tam tavanda: pay tavana taşırmıyorsa pencere kurulur.
      expect(liveFrameFromBounds({ xMin: 0, xMax: 499.9, yMin: 0, yMax: 1 }).frame.widthM)
        .toBe(500);
      expect(liveFrameFromBounds({ xMin: 0, xMax: 499.95, yMin: 0, yMax: 1 }).frame).toBe(null);
    });
  });
});
