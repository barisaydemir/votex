import { describe, it, expect, afterEach } from 'vitest';
import {
  densifyGrid,
  unifiedMapLayout,
  magneticCellColor,
  createLowFieldOverlay,
  createMagneticSurface,
  createSupportHeatLayer,
  applyHeatOpacity,
  applySupportView,
  getSupportHeatOpacity,
  setSupportHeatOpacity,
  normaliseHeatOpacity,
  supportHeatOpacityText,
  boundsFromPoints,
  projectToMap,
  robustDisplayRange,
  supportHeatColor,
  HEAT_LAYER_LIFT_M,
  SURFACE_RISE_M,
  DEFAULT_NT_RANGE,
  SURFACE_PALETTE_GREEN,
  SURFACE_PALETTE_MAGNETIC,
  GREEN_SURFACE_OPACITY,
  HOLE_COLOR,
  SUPPORT_HEAT_LAYER,
  SUPPORT_HEAT_OPACITY_DEFAULT,
  SUPPORT_HEAT_OPACITY_MAX,
  SUPPORT_HEAT_OPACITY_MIN,
} from '../gridRender.js';

/**
 * Seyrek grid → görsel eşleme testleri.
 *
 * Regresyon: hücreler bir zamanlar dizideki SIRAYA göre yerleştiriliyordu
 * (`Math.ceil(Math.sqrt(cells.length))`), bu yüzden yeşil zemin/eşleşmeyen
 * piksel yüzünden oluşan delikler tüm haritayı ve 3B yüzeyi kaydırıyordu.
 */
describe('gridRender', () => {
  describe('densifyGrid', () => {
    it('hücreleri KONUMUNA göre yerleştirir, dizideki sıraya göre değil', () => {
      const { res, values, filled, filledCount } = densifyGrid(
        [{ gx: 0, gy: 0, nT: 100 }, { gx: 3, gy: 3, nT: -200 }],
        4,
      );
      expect(res).toBe(4);
      expect(filledCount).toBe(2);
      expect(filled[0]).toBe(1);
      expect(values[0]).toBe(100);
      expect(filled[3 * 4 + 3]).toBe(1);
      expect(values[15]).toBe(-200);
      // Delikler: uydurma değer yok
      expect(filled[1]).toBe(0);
      expect(Number.isNaN(values[1])).toBe(true);
    });

    it('gridRes verilmezse hücrelerden çıkarır', () => {
      const { res } = densifyGrid([{ gx: 5, gy: 7, nT: 1 }]);
      expect(res).toBe(8);
    });

    it('gridRes dışındaki ve geçersiz hücreleri atlar', () => {
      const { filledCount, values } = densifyGrid(
        [{ gx: 9, gy: 0, nT: 50 }, { gx: 1, gy: 1 }, { gx: 2, gy: 2, nT: Number.NaN }],
        4,
      );
      expect(filledCount).toBe(0);
      expect(Number.isNaN(values[1 * 4 + 1])).toBe(true);
    });

    it('füzyon hücrelerinde magnetic alanını kullanır', () => {
      const { values } = densifyGrid([{ gx: 1, gy: 0, magnetic: 250, nT: 999 }], 2);
      expect(values[1]).toBe(250);
    });

    it('aynı hücreyi iki kez saymaz', () => {
      const { filledCount, values } = densifyGrid(
        [{ gx: 0, gy: 0, nT: 10 }, { gx: 0, gy: 0, nT: 20 }],
        2,
      );
      expect(filledCount).toBe(1);
      expect(values[0]).toBe(20);
    });
  });

  describe('unifiedMapLayout', () => {
    it('haritayı KARE çerçeveye oturtur (dikdörtgen tuvalde ortalanır)', () => {
      const layout = unifiedMapLayout([{ gx: 0, gy: 0, nT: 0 }], 320, 150, 4);
      expect(layout.size).toBe(150);
      expect(layout.ox).toBe(85);
      expect(layout.oy).toBe(0);
      expect(layout.step).toBe(150 / 4);
    });

    it('kare tuvalde çerçeve tüm tuvali kaplar', () => {
      const layout = unifiedMapLayout([{ gx: 0, gy: 0, nT: 0 }], 320, 320, 64);
      expect(layout.ox).toBe(0);
      expect(layout.oy).toBe(0);
      expect(layout.step).toBe(5);
    });
  });

  describe('magneticCellColor', () => {
    it('pozitif nT kırmızı, negatif mavi ağırlıklı', () => {
      const [rPos, , bPos] = magneticCellColor(500, 500);
      const [rNeg, , bNeg] = magneticCellColor(-500, 500);
      expect(rPos).toBeGreaterThan(bPos);
      expect(bNeg).toBeGreaterThan(rNeg);
    });

    it('veri yoksa nötr delik rengi', () => {
      expect(magneticCellColor(Number.NaN)).toEqual([...HOLE_COLOR]);
      expect(magneticCellColor(undefined)).toEqual([...HOLE_COLOR]);
    });

    it('nT aralığı dışına taşmayı sınırlar', () => {
      expect(magneticCellColor(5000, 500)).toEqual(magneticCellColor(500, 500));
    });
  });

  describe('createMagneticSurface', () => {
    const poolSizeM = 30;
    const ntRange = 500;
    const gridRes = 4;
    // Yalnız iki hücre: (0,0) güçlü pozitif, (3,3) güçlü negatif — diğerleri delik.
    const cells = [
      { gx: 0, gy: 0, nT: 500 },
      { gx: 3, gy: 3, nT: -500 },
    ];

    it('gridRes × gridRes vertex kurar (√hücre sayısı değil)', () => {
      const mesh = createMagneticSurface(cells, poolSizeM, ntRange, gridRes);
      expect(mesh.geometry.attributes.position.count).toBe(gridRes * gridRes);
      expect(mesh.name).toBe('unifiedMagneticSurface');
      expect(mesh.rotation.x).toBe(0);
    });

    it('vertexleri hücre MERKEZİNE yerleştirir', () => {
      const mesh = createMagneticSurface(cells, poolSizeM, ntRange, gridRes);
      const pos = mesh.geometry.attributes.position.array;
      const step = poolSizeM / gridRes;
      const half = poolSizeM / 2;
      // (0,0) → ilk vertex, (3,3) → son vertex
      expect(pos[0]).toBeCloseTo(-half + 0.5 * step, 6);
      expect(pos[2]).toBeCloseTo(-half + 0.5 * step, 6);
      const last = 15 * 3;
      expect(pos[last]).toBeCloseTo(half - 0.5 * step, 6);
      expect(pos[last + 2]).toBeCloseTo(half - 0.5 * step, 6);
      // Vertex aralığı tam bir hücre
      expect(pos[3] - pos[0]).toBeCloseTo(step, 6);
    });

    it('yüksekliği nT ile ölçekler, delikleri 0 bırakır', () => {
      // Kabartma genliği artık abartısız: tam ölçek = SURFACE_RISE_M (0.8 m).
      // Yüzey "dağ sırası" gibi görünmesin; obje kutuları okunsun.
      const mesh = createMagneticSurface(cells, poolSizeM, ntRange, gridRes);
      const pos = mesh.geometry.attributes.position.array;
      expect(SURFACE_RISE_M).toBe(0.8);
      expect(pos[1]).toBeCloseTo(-SURFACE_RISE_M, 6); // +500 nT → aşağı
      expect(pos[15 * 3 + 1]).toBeCloseTo(SURFACE_RISE_M, 6); // −500 nT → yukarı
      // Delik: (1,0) indeks 1 → yükseklik 0, renk nötr
      expect(pos[1 * 3 + 1]).toBe(0);
      const colors = mesh.geometry.attributes.color.array;
      expect(colors[1 * 3]).toBeCloseTo(HOLE_COLOR[0], 6);
      expect(colors[1 * 3 + 1]).toBeCloseTo(HOLE_COLOR[1], 6);
    });

    it('gösterim aralığını aşan değer KABARTMA TAVANINA kırpılır (veri korunur)', () => {
      // Gerçek veride tek bir güçlü anomali aralığın çok üstünde olabilir
      // (ör. 240 nT / 25 nT aralık → 7,7 m kuyu). Renk zaten kırpılıyordu;
      // yükseklik de SURFACE_RISE_M ile kırpılır, ölçüm ise aynen saklanır.
      const outlier = [
        { gx: 0, gy: 0, nT: 2400 },
        { gx: 3, gy: 3, nT: 20 },
      ];
      const mesh = createMagneticSurface(outlier, poolSizeM, 100, gridRes);
      const pos = mesh.geometry.attributes.position.array;
      expect(pos[1]).toBeCloseTo(-SURFACE_RISE_M, 6);
      expect(mesh.userData.surfaceView.values[0]).toBe(2400);
    });

    it('boş grid ile çökmez', () => {
      const mesh = createMagneticSurface([], poolSizeM, ntRange, gridRes);
      expect(mesh.geometry.attributes.position.count).toBe(gridRes * gridRes);
    });

    it('measuredOnly: veri olmayan dörtgenler çizilmez (boş cam tepsi yok)', () => {
      const full = createMagneticSurface(cells, poolSizeM, ntRange, gridRes);
      const measured = createMagneticSurface(cells, poolSizeM, ntRange, gridRes, {
        measuredOnly: true,
      });
      // Vertex/renk/ölçüm AYNI kalır; yalnız indeks süzülür.
      expect(measured.geometry.attributes.position.count).toBe(full.geometry.attributes.position.count);
      expect(measured.geometry.index.count).toBeLessThan(full.geometry.index.count);
      expect(measured.geometry.index.count).toBeGreaterThan(0);
      expect(measured.userData.surfaceView.measuredOnly).toBe(true);
      expect(full.userData.surfaceView.measuredOnly).toBe(false);
    });

    // CANLI 3D operatör isteği: "harita yüzeyi yeşil olsun ve yarı saydam olsun
    // altında oluşan yapılar görünür olsun".
    it('yeşil palet: yarı saydam, DERİNLİK YAZMAZ, renk ölçülen değerden yeşile gider', () => {
      const mesh = createMagneticSurface(cells, poolSizeM, ntRange, gridRes, {
        palette: SURFACE_PALETTE_GREEN,
      });
      const mat = mesh.material;
      expect(mat.opacity).toBe(GREEN_SURFACE_OPACITY);
      expect(mat.opacity).toBeLessThan(0.7);
      // depthWrite KAPALI olmalı: yüzey yazarsa altındaki gövdeler görünmez.
      expect(mat.depthWrite).toBe(false);
      expect(mat.transparent).toBe(true);
      // Dolu vertexlerde yeşil baskın (r,g,b) — koyu uçtan parlak uca.
      const colors = mesh.geometry.attributes.color.array;
      for (const index of [0, 15]) {
        const r = colors[index * 3];
        const g = colors[index * 3 + 1];
        const b = colors[index * 3 + 2];
        expect(g).toBeGreaterThan(r);
        expect(g).toBeGreaterThan(b);
      }
      // Değer büyüdükçe parlaklık artar (+500 nT vertexi −500'den açık).
      expect(colors[1]).toBeGreaterThan(colors[15 * 3 + 1]);
      expect(mesh.userData.surfaceView.palette).toBe(SURFACE_PALETTE_GREEN);
    });

    it('yeşil palet DÜŞÜK ALAN mavisini korur (negatif bölge kuralı)', () => {
      const mesh = createMagneticSurface(cells, poolSizeM, ntRange, gridRes, {
        palette: SURFACE_PALETTE_GREEN,
        lowThreshold: -400,
        lowColor: [0.2, 0.4, 1],
      });
      const colors = mesh.geometry.attributes.color.array;
      // (3,3) = −500 nT → eşiğin altında: mavi.
      expect(colors[15 * 3 + 2]).toBeCloseTo(1, 6);
      expect(colors[15 * 3 + 2]).toBeGreaterThan(colors[15 * 3 + 1]);
    });

    it('varsayılan palet DEĞİŞMEDİ (manyetik rampa · eski saydamlık)', () => {
      const mesh = createMagneticSurface(cells, poolSizeM, ntRange, gridRes);
      expect(mesh.material.opacity).toBe(0.7);
      expect(mesh.material.depthWrite).toBe(true);
      expect(mesh.userData.surfaceView.palette).toBe(SURFACE_PALETTE_MAGNETIC);
    });
  });

  describe('robustDisplayRange', () => {
    it('aralığı ÖLÇÜLEN değerlerin üst yüzdelik diliminden seçer', () => {
      const values = Array.from({ length: 100 }, (_, i) => (i === 99 ? 8000 : 40));
      const range = robustDisplayRange(values, { fallback: DEFAULT_NT_RANGE, percentile: 0.9 });
      expect(range).toBe(40);
    });

    it('zayıf gürültüyü abartmaz — tabanın altına inmez', () => {
      // 500 nT ölçekte %5 taban = 25 nT; 0.3 nT'lik gürültü tam ölçek renk olmamalı
      expect(robustDisplayRange([0.1, 0.2, 0.3], { fallback: 500 })).toBe(25);
    });

    it('geniş veride sabit 500 aralığına sıkıştırmaz (harita doymaz)', () => {
      const wide = [120, 340, 780, 1500, 2600, 4100];
      const range = robustDisplayRange(wide);
      expect(range).toBeGreaterThan(DEFAULT_NT_RANGE);
      // Gerçek uç değere göre hâlâ kırpar (en büyük değer aralığın üstünde)
      expect(range).toBeLessThanOrEqual(4100);
    });

    it('veri yoksa/geçersizse varsayılan aralığa döner', () => {
      expect(robustDisplayRange([])).toBe(DEFAULT_NT_RANGE);
      expect(robustDisplayRange([Number.NaN, undefined, null])).toBe(DEFAULT_NT_RANGE);
    });
  });

  describe('projectToMap / boundsFromPoints', () => {
    it('sınırları noktalardan çıkarır', () => {
      expect(boundsFromPoints([{ x: -10, y: 5 }, { x: 20, y: -3 }])).toEqual({
        xMin: -10,
        xMax: 20,
        yMin: -3,
        yMax: 5,
      });
      expect(boundsFromPoints([])).toBeNull();
    });

    it('noktayı KARE çerçeveye projekte eder (tuval genişliğine göre değil)', () => {
      const layout = unifiedMapLayout([{ gx: 0, gy: 0, nT: 0 }], 320, 150, 4);
      const bounds = { xMin: 0, xMax: 30, yMin: 0, yMax: 30 };
      expect(projectToMap(0, 0, bounds, layout)).toMatchObject({ px: 85, py: 0 });
      expect(projectToMap(30, 30, bounds, layout)).toMatchObject({ px: 235, py: 150 });
      // Çerçeve dışına taşmaz sınırı yok; orta nokta çerçeve merkezinde
    const mid = projectToMap(15, 15, bounds, layout);
    expect(mid.px).toBeCloseTo(85 + 75, 6);
    expect(mid.py).toBeCloseTo(75, 6);
  });
});

/**
 * Isı KATMANI saydamlığı: katman taban yüzeyin geometri kopyası olduğu için
 * tam opakken manyetik kabartmayı örter. Operatörün kaydırıcısı yalnız
 * malzeme saydamlığını yazar — taban rengi/geometrisi ve ısı rampası aynı kalır.
 */
describe('ısı katmanı saydamlığı', () => {
  afterEach(() => setSupportHeatOpacity(SUPPORT_HEAT_OPACITY_DEFAULT));

  it('varsayılan 0.6, aralık kırpılır, bozuk girdi varsayılana düşer', () => {
    expect(SUPPORT_HEAT_OPACITY_DEFAULT).toBe(0.6);
    expect(SUPPORT_HEAT_OPACITY_MIN).toBe(0.1);
    expect(getSupportHeatOpacity()).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);
    expect(normaliseHeatOpacity(0.45)).toBeCloseTo(0.45, 6);
    // Aralık dışı kırpılır: katman görünmez (0) ya da taşkın (1.4) olmaz.
    expect(normaliseHeatOpacity(0)).toBe(SUPPORT_HEAT_OPACITY_MIN);
    expect(normaliseHeatOpacity(-2)).toBe(SUPPORT_HEAT_OPACITY_MIN);
    expect(normaliseHeatOpacity(1.4)).toBe(SUPPORT_HEAT_OPACITY_MAX);
    // Boş/okunamayan girdi UYDURMA tercih yazmaz → varsayılan.
    expect(normaliseHeatOpacity(null)).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);
    expect(normaliseHeatOpacity(undefined)).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);
    expect(normaliseHeatOpacity('')).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);
    expect(normaliseHeatOpacity('abc')).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);
    expect(normaliseHeatOpacity(Number.NaN)).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);
    // Dize girdi kabul edilir (panel yüzde yazar → sayıya çevrilir).
    expect(normaliseHeatOpacity('0.35')).toBeCloseTo(0.35, 6);

    expect(setSupportHeatOpacity('0.3')).toBeCloseTo(0.3, 6);
    expect(getSupportHeatOpacity()).toBeCloseTo(0.3, 6);
    expect(setSupportHeatOpacity(5)).toBe(SUPPORT_HEAT_OPACITY_MAX);
    expect(getSupportHeatOpacity()).toBe(SUPPORT_HEAT_OPACITY_MAX);

    expect(supportHeatOpacityText()).toBe('%100');
    expect(supportHeatOpacityText(0.6)).toBe('%60');
    expect(supportHeatOpacityText(0.255)).toBe('%26');
    expect(supportHeatOpacityText(null)).toBe('%100');
  });

  it('katman KAYITLI değerle doğar; applyHeatOpacity yalnız saydamlığı yazar', () => {
    const cells = [
      { gx: 1, gy: 1, nT: -80, pixelCount: 5 },
      { gx: 2, gy: 1, nT: 40, pixelCount: 9 },
    ];
    setSupportHeatOpacity(0.6);
    const surface = createMagneticSurface(cells, 10, 200, 4);
    const layer = createSupportHeatLayer(surface);
    surface.add(layer);
    expect(layer.material.opacity).toBeCloseTo(0.6, 6);
    expect(layer.material.transparent).toBe(true);
    const heatColors = Float32Array.from(layer.geometry.attributes.color.array);
    const baseColors = Float32Array.from(surface.geometry.attributes.color.array);
    const positions = Float32Array.from(surface.geometry.attributes.position.array);

    setSupportHeatOpacity(0.2);
    const info = applyHeatOpacity(surface);
    expect(info.layers).toBe(1);
    expect(info.opacity).toBeCloseTo(0.2, 6);
    expect(layer.material.opacity).toBeCloseTo(0.2, 6);
    // Isı rampası, geometri, konum ve TABAN renkleri dokunulmaz.
    expect(Array.from(layer.geometry.attributes.color.array)).toEqual(Array.from(heatColors));
    expect(Array.from(layer.geometry.attributes.position.array)).toEqual(Array.from(positions));
    expect(layer.position.y).toBeCloseTo(HEAT_LAYER_LIFT_M, 6);
    expect(Array.from(surface.geometry.attributes.color.array)).toEqual(Array.from(baseColors));
  });

  it('ısı geçişi kayıtlı saydamlığı yeniden uygular; görünürlük dışında bir şey yazmaz', () => {
    const surface = createMagneticSurface([{ gx: 0, gy: 0, nT: 120, pixelCount: 4 }], 6, 200, 2);
    const layer = createSupportHeatLayer(surface);
    surface.add(layer);
    const baseColors = Float32Array.from(surface.geometry.attributes.color.array);
    const heatColors = Float32Array.from(layer.geometry.attributes.color.array);

    setSupportHeatOpacity(0.35);
    const on = applySupportView(surface, 'support');
    expect(on).toMatchObject({ view: 'support', layers: 1, applied: 1 });
    expect(getSupportHeatOpacity()).toBeCloseTo(0.35, 6);
    expect(layer.visible).toBe(true);
    expect(layer.material.opacity).toBeCloseTo(0.35, 6);

    const off = applySupportView(surface, 'magnetic');
    expect(off).toMatchObject({ view: 'magnetic', layers: 1, applied: 1 });
    expect(layer.visible).toBe(false);
    // Tercih korunur: kapalıyken de kayıtlı değer katmanda durur.
    expect(layer.material.opacity).toBeCloseTo(0.35, 6);
    expect(Array.from(surface.geometry.attributes.color.array)).toEqual(Array.from(baseColors));
    expect(Array.from(layer.geometry.attributes.color.array)).toEqual(Array.from(heatColors));
    // Rampa bozulmadan yalnız opaklık değişti: ilk hücre ısı rengi hâlâ aynı.
    expect(Array.from(layer.geometry.attributes.color.array).slice(0, 3))
      .toEqual([...supportHeatColor(1)].map((c) => expect.closeTo(c, 6)));
  });

  // ── DÜŞÜK ALAN (CANLI 3D mavi tarama) ──
  describe('düşük alan boyaması', () => {
    const cells = [
      { gx: 0, gy: 0, nT: 300 },
      { gx: 1, gy: 0, nT: 300 },
      { gx: 2, gy: 0, nT: 20 },
      { gx: 0, gy: 1, nT: 300 },
      { gx: 1, gy: 1, nT: 25 },
      { gx: 2, gy: 1, nT: 300 },
    ];
    const LOW = [0.18, 0.48, 1];

    it('eşik VERİLMEZSE renkler değişmez (HİBRİT yüzeyi birebir aynı)', () => {
      const plain = createMagneticSurface(cells, 6, 400, 3);
      const explicitNull = createMagneticSurface(cells, 6, 400, 3, { lowThreshold: null, lowColor: LOW });
      expect(Array.from(explicitNull.geometry.attributes.color.array))
        .toEqual(Array.from(plain.geometry.attributes.color.array));
      expect(plain.userData.surfaceView.lowThreshold).toBeNull();
    });

    it('eşiğin altındaki hücreler maviye boyanır, üstündekiler rampada kalır', () => {
      const mesh = createMagneticSurface(cells, 6, 400, 3, { lowThreshold: 100, lowColor: LOW });
      const colors = Array.from(mesh.geometry.attributes.color.array);
      const res = mesh.userData.surfaceView.res;
      const at = (gx, gy) => colors.slice((gy * res + gx) * 3, (gy * res + gx) * 3 + 3);
      expect(at(2, 0)).toEqual([expect.closeTo(LOW[0], 6), expect.closeTo(LOW[1], 6), expect.closeTo(LOW[2], 6)]);
      expect(at(1, 1)).toEqual([expect.closeTo(LOW[0], 6), expect.closeTo(LOW[1], 6), expect.closeTo(LOW[2], 6)]);
      // Yüksek hücre manyetik rampada: mavi tondan FARKLI.
      expect(at(0, 0)).not.toEqual([expect.closeTo(LOW[0], 6), expect.closeTo(LOW[1], 6), expect.closeTo(LOW[2], 6)]);
      expect(mesh.userData.surfaceView.lowThreshold).toBe(100);
    });

    it('renk dizisi bozuksa eşik yok sayılır (uydurma boyama yok)', () => {
      const plain = createMagneticSurface(cells, 6, 400, 3);
      const broken = createMagneticSurface(cells, 6, 400, 3, { lowThreshold: 100, lowColor: [1, 0] });
      expect(Array.from(broken.geometry.attributes.color.array))
        .toEqual(Array.from(plain.geometry.attributes.color.array));
      expect(broken.userData.surfaceView.lowThreshold).toBeNull();
    });

    it('radar kipi için yalnız düşük hücreleri kaplayan mavi katman kurar', () => {
      const overlay = createLowFieldOverlay(cells, 6, 3, { lowThreshold: 100, lowColor: LOW });
      expect(overlay).toBeTruthy();
      expect(overlay.userData.lowFieldOverlay).toMatchObject({ cells: 2, threshold: 100 });
      expect(overlay.geometry.attributes.position.count).toBe(2 * 4);
      expect(overlay.material.color.r).toBeCloseTo(LOW[0], 6);
      expect(overlay.material.color.g).toBeCloseTo(LOW[1], 6);
      expect(overlay.material.color.b).toBeCloseTo(LOW[2], 6);
      // Eşik/renk yoksa katman UYDURULMAZ.
      expect(createLowFieldOverlay(cells, 6, 3, { lowThreshold: null, lowColor: LOW })).toBeNull();
      expect(createLowFieldOverlay(cells, 6, 3, { lowThreshold: 0, lowColor: LOW })).toBeNull();
    });
  });
});
});
