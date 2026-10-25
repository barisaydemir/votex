import { describe, it, expect, afterEach } from 'vitest';
import {
  DEFAULT_STRIP_WIDTH,
  canvasPointFromMap,
  detectImageFrame,
  frameFromStrip,
  hueSpan,
  imagePointFromMap,
  mapPointFromCanvas,
  mapSizeOnCanvas,
  normaliseImagePoint,
} from '../imageFrame.js';
import { extractMagneticGrid } from '../imageProcessor.js';

/**
 * Sentetik ELIC görüntüsü: solda `stripWidth` sütunluk dikey renk şeridi
 * (mavi → kırmızı), sağda yeşil zemin (Proton ELIC arka planı, `isGreenish`
 * tarafından atlanır). `patch` ile haritaya renk lekesi konur.
 */
function makeImageData({
  width = 260,
  height = 160,
  stripWidth = 20,
  withStrip = true,
  stripRamp = true,
  patch = null,
} = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (x, y, r, g, b) => {
    const i = (y * width + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  };
  const start = withStrip ? stripWidth : 0;
  for (let y = 0; y < height; y++) {
    const t = y / (height - 1);
    for (let x = 0; x < start; x++) {
      put(x, y, stripRamp ? Math.round(255 * t) : 255, 0, stripRamp ? Math.round(255 * (1 - t)) : 255);
    }
    for (let x = start; x < width; x++) put(x, y, 0, 140, 20);
  }
  if (patch) {
    for (let y = patch.y0; y < patch.y1; y++) {
      for (let x = patch.x0; x < patch.x1; x++) put(x, y, 255, 0, 0);
    }
  }
  return { data, width, height };
}

describe('imageFrame — şerit/harita çerçevesi', () => {
  it('dikey renk şeridini ve haritanın başlangıcını ölçer', () => {
    const frame = detectImageFrame(makeImageData({ stripWidth: 20 }));
    expect(frame.source).toBe('detected');
    expect(frame.stripWidth).toBe(20);
    expect(frame.mapX0).toBe(20);
    expect(frame.mapWidth).toBe(240);
    expect(frame.note).toContain('ölçüldü');
    expect(frame.confidence).toBeGreaterThan(0);
  });

  it('şerit genişliği sabit değildir: 12 ve 34 px de ölçülür', () => {
    expect(detectImageFrame(makeImageData({ stripWidth: 12 })).stripWidth).toBe(12);
    expect(detectImageFrame(makeImageData({ stripWidth: 34 })).stripWidth).toBe(34);
  });

  it('şerit yoksa bunu SÖYLER ve harita referans bandından sonra başlar', () => {
    // Gerçek ELIC çekimlerinin çoğu böyledir: sol kenarda renk şeridi yok.
    const frame = detectImageFrame(makeImageData({ withStrip: false }));
    expect(frame.source).toBe('no-strip');
    expect(frame.stripWidth).toBe(DEFAULT_STRIP_WIDTH);
    expect(frame.mapX0).toBe(DEFAULT_STRIP_WIDTH);
    expect(frame.mapWidth).toBe(260 - DEFAULT_STRIP_WIDTH);
    expect(frame.note).toContain('bulunamadı');
  });

  it('renk değişimi olmayan düz sol bant şerit sanılmaz', () => {
    // Sol 40 sütun tek renk, harita içeriği 40'tan sonra başlıyor:
    // dikiş bulunur ama bantta dikey skala yok → şerit DEĞİL.
    const image = makeImageData({ width: 260, height: 160, stripWidth: 40, stripRamp: false });
    expect(detectImageFrame(image).source).toBe('no-strip');
  });

  it('tek tonlu dikey gradyan şerit sayılmaz (gerçek çekim yanlış pozitifi)', () => {
    // Ölçüldü: `oda metalli.jpg` mavi alanı düzgün dikey gradyan + yatay düzlük
    // gösteriyor; eski kural onu 56 px "şerit" sanıyordu. Kapı: çok tonluluk.
    const width = 260;
    const height = 160;
    const data = new Uint8ClampedArray(width * height * 4);
    const put = (x, y, r, g, b) => { const i = (y * width + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; };
    for (let y = 0; y < height; y += 1) {
      const t = y / (height - 1);
      for (let x = 0; x < 56; x += 1) put(x, y, 10, Math.round(60 + 120 * t), Math.round(200 - 60 * t)); // tek ton mavi
      for (let x = 56; x < width; x += 1) put(x, y, 0, 140, 20); // yeşil harita alanı
    }
    const frame = detectImageFrame({ data, width, height });
    expect(frame.source).toBe('no-strip');
    expect(frame.stripWidth).toBe(DEFAULT_STRIP_WIDTH);
  });

  it('koyu kenar sütunları haritaya dahil edilmez', () => {
    const width = 260;
    const height = 160;
    const data = new Uint8ClampedArray(width * height * 4);
    const put = (x, y, r, g, b) => { const i = (y * width + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; };
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < 26; x += 1) put(x, y, 12, 12, 14); // koyu kenar paneli
      for (let x = 26; x < width; x += 1) put(x, y, 0, 140, 20);
    }
    const frame = detectImageFrame({ data, width, height });
    expect(frame.source).toBe('no-strip');
    expect(frame.mapX0).toBe(26);
  });

  it('çok küçük görüntüde ölçüm denenmez (eski varsayılan)', () => {
    const frame = detectImageFrame({ data: new Uint8ClampedArray(8 * 8 * 4), width: 8, height: 8 });
    expect(frame.source).toBe('fallback');
    expect(frame.note).toContain('varsayıldı');
    // Dejenere kare: çerçeve yine geçerli (harita alanı ≥ 1 px), ölçüm iddiası yok.
    expect(frame.mapX0).toBeGreaterThan(0);
    expect(frame.mapX0).toBeLessThanOrEqual(frame.width);
    expect(frame.mapWidth).toBeGreaterThanOrEqual(1);
  });

  it('hueSpan renk skalasının çeşitliliğini ölçer', () => {
    expect(hueSpan([0, 120, 240])).toBe(240);
    expect(hueSpan([200, 210, 220, 230])).toBe(30);
    expect(hueSpan([])).toBe(0);
    expect(hueSpan([90])).toBe(0);
  });
});

describe('imageFrame — harita çerçevesi dönüşümleri', () => {
  const frame = frameFromStrip(24, 200, 100, { source: 'detected' }); // mapX0 = 28, mapWidth = 172

  it('noktayı HARİTA alanında normalize eder (şerit u=0 öncesi)', () => {
    expect(normaliseImagePoint(frame, frame.mapX0, 50).u).toBeCloseTo(0, 6);
    expect(normaliseImagePoint(frame, frame.mapX0 + frame.mapWidth / 2, 50).u).toBeCloseTo(0.5, 6);
    expect(normaliseImagePoint(frame, 0, 50).u).toBe(0); // şerit üstü → kırpılır
    expect(normaliseImagePoint(frame, 999, 50).u).toBe(1);
    expect(normaliseImagePoint(frame, frame.mapX0, 50).v).toBeCloseTo(0.5, 6);
  });

  it('tuval tıklaması harita uzayına çevrilir — tuvalin TAMAMI kullanılmaz', () => {
    const f = { width: 400, height: 200, mapX0: 40, mapWidth: 360, mapHeight: 200, source: 'detected' };
    const pt = mapPointFromCanvas({ frame: f, canvasW: 300, canvasH: 150, x: 90, y: 75 });
    // 90/300 → görüntüde 120 px → (120 − 40) / 360
    expect(pt.imageX).toBeCloseTo(120, 6);
    expect(pt.u).toBeCloseTo(0.2222222, 5);
    // Eski davranış (tuvalin tamamı) 0.3 verirdi — fark x kaymasıdır.
    expect(pt.u).not.toBeCloseTo(0.3, 3);
    expect(pt.v).toBeCloseTo(0.5, 6);
  });

  it('çizim yönü tıklama yönünün tersidir (round-trip)', () => {
    const f = { width: 400, height: 200, mapX0: 40, mapWidth: 360, mapHeight: 200, source: 'detected' };
    const canvasX = canvasPointFromMap({ frame: f, canvasW: 300, canvasH: 150, u: 0.5, v: 0.5 }).x;
    expect(canvasX).toBeCloseTo(300 * (40 + 180) / 400, 6);
    expect(mapPointFromCanvas({ frame: f, canvasW: 300, canvasH: 150, x: canvasX, y: 75 }).u).toBeCloseTo(0.5, 5);
  });

  it('harita dışı çizim değerleri kırpılmaz (CSV ızgarası taşabilir)', () => {
    const f = { width: 400, height: 200, mapX0: 40, mapWidth: 360, mapHeight: 200, source: 'detected' };
    expect(canvasPointFromMap({ frame: f, canvasW: 300, canvasH: 150, u: -1, v: 0 }).x).toBeLessThan(0);
    expect(imagePointFromMap(f, 2, 0.5).x).toBeGreaterThan(f.width);
  });

  it('harita alanının tuval boyutu şerit kadar dardır', () => {
    const f = { width: 400, height: 200, mapX0: 40, mapWidth: 360, mapHeight: 200, source: 'detected' };
    const size = mapSizeOnCanvas(f, 300, 150);
    expect(size.width).toBeCloseTo(270, 6);
    expect(size.height).toBe(150);
  });
});

describe('extractMagneticGrid — çerçeveyi ölçer ve harita dışını taramaz', () => {
  const originalDocument = globalThis.document;
  afterEach(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  });

  function withStubCanvas(imageData) {
    globalThis.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage() {},
          getImageData: () => imageData,
        }),
      }),
    };
  }

  it('şerit grid satırlarına sızmaz, nT değerleri haritadan gelir', () => {
    const imageData = makeImageData({ patch: { x0: 120, y0: 60, x1: 140, y1: 100 } });
    withStubCanvas(imageData);
    const result = extractMagneticGrid({ width: imageData.width, height: imageData.height }, { gridRes: 16 });

    expect(result.stats.frame.source).toBe('detected');
    expect(result.stats.stripWidth).toBe(20);
    expect(result.stats.mapX0).toBe(20);
    expect(result.frame.mapWidth).toBe(240);
    // Leke bulundu…
    expect(result.grid.length).toBeGreaterThan(0);
    // …ve YALNIZ harita alanında: şerit sütunları (gx 0) dolu olsaydı ölçüm kayardı.
    expect(result.grid.every(c => c.gx >= 5)).toBe(true);
    expect(result.grid.some(c => c.gx <= 8)).toBe(true);
  });

  it('renk şeridi yoksa harita referans bandından sonra başlar ve raporlanır', () => {
    const imageData = makeImageData({ withStrip: false, patch: { x0: 120, y0: 60, x1: 140, y1: 100 } });
    withStubCanvas(imageData);
    const result = extractMagneticGrid({ width: imageData.width, height: imageData.height }, { gridRes: 16 });
    expect(result.stats.frame.source).toBe('no-strip');
    expect(result.stats.mapX0).toBe(DEFAULT_STRIP_WIDTH);
    expect(result.stats.frame.note).toContain('bulunamadı');
  });

  it('dışarıdan verilen çerçeve yeniden ölçülmez', () => {
    const imageData = makeImageData({});
    withStubCanvas(imageData);
    const frame = frameFromStrip(30, imageData.width, imageData.height, { source: 'detected' });
    const result = extractMagneticGrid(
      { width: imageData.width, height: imageData.height },
      { gridRes: 16, frame },
    );
    expect(result.stats.mapX0).toBe(frame.mapX0);
    expect(result.stats.stripWidth).toBe(30);
  });
});
