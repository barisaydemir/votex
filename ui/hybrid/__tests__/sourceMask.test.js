import { describe, it, expect } from 'vitest';
import {
  CELL_SOURCE_CSV,
  CELL_SOURCE_DATA,
  CELL_SOURCE_FUSION,
  CELL_SOURCE_IMAGE,
  CELL_SOURCE_UNKNOWN,
  HUE_BIN_COUNT,
  MASK_BACKGROUND,
  MASK_COLORS,
  MASK_MATCHED,
  MASK_LEGEND,
  MASK_REJECTED,
  MASK_STRIP,
  addRejectedPixel,
  createRejectedProfile,
  hueBinIndex,
  hueName,
  maskClassCounts,
  maskPreviewBuffer,
  maskRowText,
  rejectedClusters,
  rejectedReasonText,
  cellSourceMask,
  sourceBreakdown,
  supportCount,
  supportRatioFor,
} from '../sourceMask.js';
import {
  HOLE_COLOR,
  SUPPORT_VIEW_MAGNETIC,
  SUPPORT_VIEW_SUPPORT,
  densifyGrid,
  magneticCellColor,
  mapCellColor,
  supportHeatColor,
  unifiedMapLayout,
} from '../gridRender.js';

/**
 * sourceMask.test.js — KAYNAK MASKESİ ve HÜCRE DESTEĞİ (saf + ölçülü).
 *
 * Ölçülen sözleşmeler:
 *   1. Piksel sınıfları sayılır ve yüzde TARANAN piksel üzerinden verilir
 *      (zemin bilerek taranmıyor; onu "başarısız" saymak oranı yanıltırdı).
 *   2. Sayaç satırı ölçüm yoksa ÜRETİLMEZ (uydurma sayı yok) ve eşik okunur.
 *   3. Önizleme indirgemesi blok ÇOĞUNLUK oyu kullanır: ince eşleşme kaybolur
 *      ama tek tük eşleşme bir bloğu baştan boyamaz; zemin TAM SAYDAMDIR.
 *   4. Hücre desteği görüntüde `pixelCount`, füzyonda `imageCount + csvCount`;
 *      hiç ölçüm yoksa oran 1'dir (haksız sıfır yok).
 *   5. Destek TABAN manyetik rengi DEĞİŞTİRMEZ; yalnız ayrı ısı katmanını
 *      renklendirir (eklemeli katman, 0.4.310).
 */

/** Sentetik sınıf maskesi: verilen konumlara sınıf yazar. */
function maskOf(width, height, painters) {
  const mask = new Uint8Array(width * height);
  for (const p of painters) mask[p.y * width + p.x] = p.cls;
  return mask;
}

describe('sourceMask — piksel sınıfları', () => {
  it('eşleşen / eşik dışı / zemin sayılır, yüzde taranan üzerinden', () => {
    const mask = maskOf(4, 1, [
      { x: 0, y: 0, cls: MASK_MATCHED },
      { x: 1, y: 0, cls: MASK_MATCHED },
      { x: 2, y: 0, cls: MASK_REJECTED },
      { x: 3, y: 0, cls: MASK_BACKGROUND },
    ]);
    const counts = maskClassCounts(mask);
    expect(counts).toMatchObject({ matched: 2, rejected: 1, background: 1, other: 0, total: 4 });
    // 2/3: zemin paydadan çıkarılır (bilerek taranmıyor).
    expect(counts.matchPercent).toBeCloseTo(2 / 3);
  });

  it('hiç taranmış piksel yoksa yüzde 0 döner (bölme yok)', () => {
    const counts = maskClassCounts(maskOf(2, 1, []));
    expect(counts.matchPercent).toBe(0);
    expect(counts.background).toBe(2);
  });

  it('şerit sütunları ZEMİN sayılmaz, ayrı sayılır', () => {
    const mask = maskOf(4, 1, [
      { x: 0, y: 0, cls: MASK_STRIP },
      { x: 1, y: 0, cls: MASK_MATCHED },
      { x: 2, y: 0, cls: MASK_BACKGROUND },
      { x: 3, y: 0, cls: MASK_BACKGROUND },
    ]);
    const counts = maskClassCounts(mask);
    expect(counts.strip).toBe(1);
    expect(counts.background).toBe(2);
    expect(counts.matched).toBe(1);
    // Yüzde şeritten etkilenmez (şerit taranan sayılmaz).
    expect(counts.matchPercent).toBe(1);
  });

  it('maskesiz/bozuk girdi çökmez, boş sayım verir', () => {
    for (const bad of [null, undefined, {}, 'x', 42]) {
      const counts = maskClassCounts(bad);
      expect(counts.total).toBe(0);
      expect(counts.matched + counts.rejected + counts.background + counts.strip + counts.other).toBe(0);
    }
  });
});

describe('sourceMask — sayaç satırı', () => {
  it('sayıları ve eşiği yazar', () => {
    const text = maskRowText(
      { matched: 1234, rejected: 56, background: 780000, matchPercent: 0.956 },
      { matchThreshold: 0.35 },
    );
    expect(text).toContain('eşleşen 1.234');
    expect(text).toContain('eşik dışı 56');
    expect(text).toContain('zemin 780.000');
    expect(text).toContain('%96 eşleşme');
    expect(text).toContain('eşik 0.350');
  });

  it('şerit varsa ayrıca söylenir, yoksa satır şişmez', () => {
    const withStrip = maskRowText({ matched: 10, rejected: 1, background: 90, strip: 4800, matchPercent: 0.9 });
    expect(withStrip).toContain('· şerit 4.800');
    expect(withStrip).toContain('zemin 90');
    expect(maskRowText({ matched: 10, rejected: 1, background: 90, strip: 0, matchPercent: 0.9 })).not.toContain('şerit');
  });

  it('ölçüm yoksa satır ÜRETİLMEZ (uydurma sayı yok)', () => {
    expect(maskRowText(null)).toBe('');
    expect(maskRowText(undefined)).toBe('');
    expect(maskRowText({})).toBe('');
    // Sayı okunamıyorsa da yazılmaz; eşik verilmemesi satırı bozmaz.
    expect(maskRowText({ matched: Number.NaN, rejected: 1 })).toBe('');
    // Eşik verilmediğinde satıra SAYI eklenmez ("eşik dışı" sözcüğü kalır).
    expect(maskRowText({ matched: 3, rejected: 0, background: 1, matchPercent: 1 })).not.toMatch(/· eşik \d/);
  });
});

describe('sourceMask — önizleme indirgemesi', () => {
  it('eşleşen bloğu kendi kadranında boyar, zemin saydam kalır', () => {
    const width = 8;
    const height = 8;
    const mask = new Uint8Array(width * height); // hepsi zemin (0)
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) mask[y * width + x] = MASK_MATCHED;

    const buffer = maskPreviewBuffer(mask, { width, height, outWidth: 2, outHeight: 2 });
    expect(buffer.width).toBe(2);
    expect(buffer.height).toBe(2);
    const px = (x, y) => {
      const i = (y * buffer.width + x) * 4;
      return [...buffer.rgba.slice(i, i + 4)];
    };
    // Sol üst blok: eşleşme rengi + saydamlık.
    expect(px(0, 0).slice(0, 3)).toEqual([...MASK_COLORS[MASK_MATCHED]]);
    expect(px(0, 0)[3]).toBeGreaterThan(0);
    // Diğer üç kadran zemin → hiç yazılmaz (görüntü altından görünür).
    expect(px(1, 0)[3]).toBe(0);
    expect(px(0, 1)[3]).toBe(0);
    expect(px(1, 1)[3]).toBe(0);
  });

  it('çoğunluk eşik dışıysa amber, tek tük eşleşme bloğu boyamaz', () => {
    const width = 10;
    const height = 10;
    const mask = new Uint8Array(width * height);
    // Sol blok: 9 eşik dışı + 1 eşleşen → çoğunluk amber.
    for (let y = 0; y < 10; y++) for (let x = 0; x < 5; x++) mask[y * width + x] = MASK_REJECTED;
    mask[0] = MASK_MATCHED;
    // Sağ blok: 1 eşleşen + kalan zemin → blok ZEMİN kalır.
    mask[5] = MASK_MATCHED;

    const buffer = maskPreviewBuffer(mask, { width, height, outWidth: 2, outHeight: 1 });
    const px = (x) => [...buffer.rgba.slice(x * 4, x * 4 + 4)];
    expect(px(0).slice(0, 3)).toEqual([...MASK_COLORS[MASK_REJECTED]]);
    expect(px(1)[3]).toBe(0);
  });

  it('maskeden büyük hedef tuval kabul edilir; bozuk girdi null döner', () => {
    const mask = new Uint8Array(4);
    const up = maskPreviewBuffer(mask, { width: 2, height: 2, outWidth: 6, outHeight: 6 });
    expect(up.width).toBe(6);
    expect(up.rgba.length).toBe(6 * 6 * 4);
    // Maske boyutundan küçük dizi → önizleme ÜRETİLMEZ (uydurma yok).
    expect(maskPreviewBuffer(new Uint8Array(3), { width: 2, height: 2, outWidth: 2, outHeight: 2 })).toBeNull();
    expect(maskPreviewBuffer(null, { width: 2, height: 2, outWidth: 2, outHeight: 2 })).toBeNull();
  });

  it('açıklama sözcükleri sınıflarla uyuşur', () => {
    expect(MASK_LEGEND).toContain('eşleşme');
    expect(MASK_LEGEND).toContain('eşik dışı');
    expect(MASK_LEGEND).toContain('zemin');
  });
});

describe('sourceMask — hücre desteği', () => {
  it('görüntü hücresi piksel sayısından, füzyon hücresi komşu sayısından okur', () => {
    expect(supportCount({ pixelCount: 12 })).toBe(12);
    expect(supportCount({ imageCount: 3, csvCount: 4 })).toBe(7);
    expect(supportCount({ pixelCount: 2, imageCount: 5, csvCount: 5 })).toBe(2);
    expect(supportCount({})).toBe(0);
    expect(supportCount(null)).toBe(0);
    expect(supportCount({ pixelCount: -3, imageCount: Number.NaN })).toBe(0);
  });

  it('oran en iyi destekli hücreye göre; hiç destek yoksa 1 (soluklaştırma yok)', () => {
    const cells = [{ pixelCount: 5 }, { pixelCount: 20 }, { pixelCount: 10 }];
    const ratio = supportRatioFor(cells);
    expect(ratio(cells[1])).toBe(1);
    expect(ratio(cells[0])).toBeCloseTo(0.25);
    expect(supportRatioFor([])(cells[0])).toBe(1);
    expect(supportRatioFor([{ pixelCount: 0 }])({ pixelCount: 0 })).toBe(1);
  });

});

describe('sourceMask — hücre KAYNAĞI (görüntü / CSV / füzyon)', () => {
  it('kaynağı sırayla sources → ölçüm sayıları → piksel sayısı üzerinden okur', () => {
    // Füzyon hücresi kendi `sources` dizisini taşır (tek kaynak).
    expect(cellSourceMask({ sources: ['csv', 'image'] })).toBe(CELL_SOURCE_FUSION);
    expect(cellSourceMask({ sources: ['csv'] })).toBe(CELL_SOURCE_CSV);
    expect(cellSourceMask({ sources: ['image'] })).toBe(CELL_SOURCE_IMAGE);
    // Dizi yoksa ölçüm sayıları konuşur.
    expect(cellSourceMask({ imageCount: 4, csvCount: 0 })).toBe(CELL_SOURCE_IMAGE);
    expect(cellSourceMask({ imageCount: 0, csvCount: 3 })).toBe(CELL_SOURCE_CSV);
    expect(cellSourceMask({ imageCount: 2, csvCount: 5 })).toBe(CELL_SOURCE_FUSION);
    // ELIC görüntü grid'i `sources` taşımaz: hücreyi eşleşen pikseller besler.
    expect(cellSourceMask({ pixelCount: 9 })).toBe(CELL_SOURCE_IMAGE);
    // Hiçbir kanıt yoksa "görüntü" UYDURULMAZ.
    expect(cellSourceMask({ pixelCount: 0, nT: 10 })).toBe(CELL_SOURCE_UNKNOWN);
    expect(cellSourceMask({ sources: [] })).toBe(CELL_SOURCE_UNKNOWN);
    expect(cellSourceMask(null)).toBe(CELL_SOURCE_UNKNOWN);
  });

  it('kaynak dökümü hücreleri tek kez sayar ve bilinmeyeni gizlemez', () => {
    const summary = sourceBreakdown([
      { pixelCount: 3 },
      { pixelCount: 1 },
      { sources: ['csv'], csvCount: 2 },
      { sources: ['csv', 'image'], csvCount: 2, imageCount: 4 },
      { nT: 5 },
    ]);
    expect(summary).toEqual({ count: 5, image: 2, csv: 1, data: 0, both: 1, bothData: 0, unknown: 1 });
    expect(summary.image + summary.csv + summary.data + summary.both + summary.bothData + summary.unknown).toBe(summary.count);
    expect(sourceBreakdown(null)).toEqual({ count: 0, image: 0, csv: 0, data: 0, both: 0, bothData: 0, unknown: 0 });
  });

  it('veri-yerlisi ızgara hücresi VERİ olarak sayılır; destek ölçüm sayısıdır', () => {
    // `dataGrid.buildDataGrid` hücresi: kaynak 'data' + pointCount = ölçüm sayısı.
    const cell = { sources: ['data'], pointCount: 4, magnetic: 12 };
    expect(cellSourceMask(cell)).toBe(CELL_SOURCE_DATA);
    expect(supportCount(cell)).toBe(4);
    const summary = sourceBreakdown([cell, { sources: ['data'], pointCount: 1 }]);
    expect(summary.data).toBe(2);
    expect(summary.count).toBe(2);
    expect(summary.bothData).toBe(0);
  });

  it('görüntü + ölçüm verisi birleşimi AYRI sayılır (CSV füzyonuyla karışmaz)', () => {
    const summary = sourceBreakdown([
      { sources: ['data', 'image'], pointCount: 2, pixelCount: 5 },
      { sources: ['data'], pointCount: 1 },
      { sources: ['image'], pixelCount: 4 },
      { sources: ['csv', 'image'], csvCount: 1, imageCount: 2 },
    ]);
    expect(summary).toMatchObject({ count: 4, bothData: 1, data: 1, image: 1, both: 1 });
  });
});

describe('sourceMask — eşik dışı kümeleri (ton + ölçülen gerekçe)', () => {
  /** Bir eşik dışı piksel: ton bandı + en yakın şerit rengine göre metrik. */
  const px = (h, dist, parts) => ({ h, s: 0.9, v: 0.5, dist, parts });
  /** Kabul metriğinin bileşenleri (`imageProcessor.hsvDistParts` çıktısı). */
  const parts = (dh, ds, dv) => ({ dh, ds, dv, hue: (dh / 180) ** 2, sat: ds ** 2 * 0.5, val: dv ** 2 * 0.35 });

  it('pikselleri TON bandına yazar; katkılar ve işaretli sapmalar toplanır', () => {
    const profile = createRejectedProfile();
    expect(addRejectedPixel(profile, px(12, 0.42, parts(5, -0.1, -0.3)))).toBe(hueBinIndex(12));
    expect(addRejectedPixel(profile, px(12, 0.5, parts(9, -0.3, -0.5)))).toBe(hueBinIndex(12));
    const bin = hueBinIndex(12);
    expect(profile.total).toBe(2);
    expect(profile.counts[bin]).toBe(2);
    expect(profile.dist[bin]).toBeCloseTo(0.92);
    expect(profile.wVal[bin]).toBeCloseTo((0.3 ** 2 + 0.5 ** 2) * 0.35);
    expect(profile.dVal[bin]).toBeCloseTo(-0.8);
    expect(profile.unclassified).toBe(0);
  });

  it('kümeler EN SIKTAN aşağı sıralanır; pay ve ortalama uzaklık ölçülür', () => {
    const profile = createRejectedProfile();
    for (let i = 0; i < 5; i += 1) addRejectedPixel(profile, px(200, 0.6, parts(4, -0.1, -0.4)));
    for (let i = 0; i < 3; i += 1) addRejectedPixel(profile, px(200, 0.45, parts(4, -0.1, -0.4)));
    for (let i = 0; i < 2; i += 1) addRejectedPixel(profile, px(300, 0.5, parts(4, -0.1, -0.4)));

    const clusters = rejectedClusters(profile, { limit: 3 });
    // Ton adı BANT MERKEZİNDEN okunur (200° → 210° merkezli mavi bandı).
    expect(clusters.map((c) => c.name)).toEqual(['mavi', 'magenta']);
    expect(clusters[0]).toMatchObject({ bin: hueBinIndex(200), count: 8, hueCenter: 210 });
    expect(clusters[0].share).toBeCloseTo(0.8);
    // Ortalama uzaklık ÖLÇÜLÜR (5 × 0.6 + 3 × 0.45) / 8.
    expect(clusters[0].meanDist).toBeCloseTo((5 * 0.6 + 3 * 0.45) / 8);
    expect(rejectedClusters(profile, { limit: 1 })).toHaveLength(1);
  });

  it('gerekçe metrik katkısı EN BÜYÜK eksenden gelir (uydurma eşik yok)', () => {
    const causeOf = (p) => {
      const profile = createRejectedProfile();
      addRejectedPixel(profile, px(10, 0.5, p));
      return rejectedClusters(profile)[0].causeText;
    };
    // Değer farkı baskın → koyu / parlak (büyüklük sayı olarak yazılır).
    expect(causeOf(parts(5, -0.05, -0.4))).toBe('0.40 koyu');
    expect(causeOf(parts(5, -0.05, 0.4))).toBe('0.40 parlak');
    // Doygunluk farkı baskın → soluk / canlı.
    expect(causeOf(parts(2, -0.6, 0.05))).toBe('0.60 soluk');
    expect(causeOf(parts(2, 0.6, 0.05))).toBe('0.60 canlı');
    // Ton farkı baskın → komşu ton (derece).
    expect(causeOf(parts(90, 0.05, 0.05))).toBe('90° komşu ton');
  });

  it('ikinci eksen birincinin üçte birindeyse birlikte yazılır', () => {
    const causeOf = (p) => {
      const profile = createRejectedProfile();
      addRejectedPixel(profile, px(10, 0.5, p));
      return rejectedClusters(profile)[0].causeText;
    };
    // sat 0.125 · val 0.056 → oran 0.45 ≥ 1/3: ikisi de söylenir.
    expect(causeOf(parts(0, -0.5, 0.4))).toBe('0.50 soluk · 0.40 parlak');
    // sat 0.125 · val 0.005 → oran 0.04 < 1/3: yalnız baskın eksen.
    expect(causeOf(parts(0, -0.5, 0.12))).toBe('0.50 soluk');
  });

  it('eşik dışı piksel yoksa gerekçe satırı ÜRETİLMEZ', () => {
    expect(rejectedReasonText(createRejectedProfile())).toBe('');
    expect(rejectedReasonText(null)).toBe('');
    expect(rejectedClusters(null)).toEqual([]);
  });

  it('gerekçe satırı en sık nedeni ilk sırada yazar', () => {
    const profile = createRejectedProfile();
    for (let i = 0; i < 30; i += 1) addRejectedPixel(profile, px(240, 0.4, parts(3, -0.05, -0.35)));
    for (let i = 0; i < 10; i += 1) addRejectedPixel(profile, px(350, 0.8, parts(6, -0.02, -0.5)));
    const text = rejectedReasonText(profile, { limit: 4 });
    expect(text).toBe(
      'eşik dışı kümeleri (en sık neden →): mavi 30 px (%75) · 0.35 koyu · kırmızı 10 px (%25) · 0.50 koyu',
    );
  });

  it('metrik parçası olmayan piksel sayılır ama gerekçesiz kalır', () => {
    const profile = createRejectedProfile();
    addRejectedPixel(profile, { h: 350, s: 0.5, v: 0.5, dist: 0.7 });
    expect(profile.unclassified).toBe(1);
    const clusters = rejectedClusters(profile, { limit: 4 });
    expect(clusters[0].name).toBe('kırmızı');
    expect(clusters[0].causeText).toBe('');
    expect(rejectedReasonText(profile)).toBe('eşik dışı kümeleri (en sık neden →): kırmızı 1 px (%100)');
  });

  it('ton adları ve bant sınırları tek kaynaktan okunur', () => {
    expect(hueName(0)).toBe('kırmızı');
    expect(hueName(14)).toBe('kırmızı');
    expect(hueName(20)).toBe('turuncu');
    expect(hueName(100)).toBe('yeşil');
    expect(hueName(210)).toBe('mavi');
    expect(hueName(280)).toBe('mor');
    expect(hueName(300)).toBe('magenta');
    expect(hueName(359)).toBe('kırmızı');
    expect(hueName(725)).toBe('kırmızı'); // 725 % 360 = 5
    expect(hueName(Number.NaN)).toBe('kırmızı');
    expect(hueBinIndex(0)).toBe(0);
    expect(hueBinIndex(14.9)).toBe(0);
    expect(hueBinIndex(15)).toBe(1);
    expect(hueBinIndex(359)).toBe(0); // kırmızı bandı 345°..15° sarar
    expect(hueBinIndex(-1)).toBe(0);
    expect(hueBinIndex(344)).toBe(HUE_BIN_COUNT - 1);
    expect(hueBinIndex(345)).toBe(0);
  });

  it('bozuk girdi profil büyütmez', () => {
    const profile = createRejectedProfile();
    expect(addRejectedPixel(null, { h: 1 })).toBe(-1);
    expect(profile.total).toBe(0);
    const p2 = createRejectedProfile();
    addRejectedPixel(p2, {}); // ton okunamaz → 0. band (kırmızı), gerekçesiz
    expect(p2.total).toBe(1);
    expect(p2.counts[0]).toBe(1);
    expect(p2.unclassified).toBe(1);
    // Bozuk `parts` katkıyı büyütmez (NaN sızmaz).
    addRejectedPixel(p2, { h: 10, dist: 0.4, parts: { dh: Number.NaN, ds: Number.NaN, dv: Number.NaN } });
    expect(p2.wVal[0]).toBe(0);
    expect(p2.dVal[0]).toBe(0);
  });
});

describe('kaynak maskesi — çizime bağlanan destek (densifyGrid → renk)', () => {
  it('densifyGrid desteği hücre KONUMUNA yazar ve en iyiye göre normalize eder', () => {
    const { support, filled } = densifyGrid([
      { gx: 0, gy: 0, nT: 100, pixelCount: 40 },
      { gx: 2, gy: 1, nT: -100, pixelCount: 10 },
    ], 4);
    expect(filled[0]).toBe(1);
    expect(filled[1 * 4 + 2]).toBe(1);
    expect(support[0]).toBe(1);
    expect(support[1 * 4 + 2]).toBeCloseTo(0.25);
    // Delik hücrelerin desteği 0 — ama çizilmedikleri için anlam taşımaz.
    expect(support[1]).toBe(0);
    // Hiç ölçüm yoksa herkes 1: soluklaştırma YAPILMAZ.
    expect([...densifyGrid([{ gx: 0, gy: 0, nT: 1 }], 2).support]).toEqual([1, 1, 1, 1]);
  });

  it('harita yerleşimi destek dizisini taşır (tek eşleme yeri)', () => {
    const layout = unifiedMapLayout([{ gx: 1, gy: 0, nT: 5, pixelCount: 8 }], 320, 320, 2);
    expect(layout.support).toHaveLength(4);
    expect(layout.support[1]).toBe(1);
  });

  it('destek TABAN rengi değiştirmez; yalnız ısı katmanı rengini belirler', () => {
    const base = magneticCellColor(-120, 500);
    // Manyetik geçiş destek oranını YOK SAYAR: aynı nT, farklı destek → aynı renk.
    expect(mapCellColor(SUPPORT_VIEW_MAGNETIC, { has: true, value: -120, ratio: 0.05 }, 500)).toEqual(base);
    expect(mapCellColor(SUPPORT_VIEW_MAGNETIC, { has: true, value: -120, ratio: 1 }, 500)).toEqual(base);
    // Isı katmanı rengi ölçülen destekten gelir.
    expect(mapCellColor(SUPPORT_VIEW_SUPPORT, { has: true, value: -120, ratio: 0.5 }, 500))
      .toEqual(supportHeatColor(0.5));
    // Delik her iki geçişte de delik (veri yok).
    expect(mapCellColor(SUPPORT_VIEW_MAGNETIC, { has: false }, 500)).toEqual([...HOLE_COLOR]);
  });
});
