import { describe, expect, it } from "vitest";
import {
  LEVEL_BLOCK_SAMPLES,
  LEVEL_MIN_P90_GAIN,
  LEVEL_WINDOWS,
  createLiveLeveler,
  levelPoints,
  liveLevelingText,
} from "../levelOffsets.js";

/**
 * Sentetik tarama: her blok bir zaman dilimi (pencere), her konum bloğun
 * içinde birkaç kez ziyaret edilir. `offsets` bloğun kayması (nT), `bias` ise
 * konumun KENDİ sapması — pencere ofseti bunu açıklayamaz (kapı reddetmeli).
 */
function synthetic({
  offsets = [0, 300, 120],
  positions = 60,
  perBlock = 200,
  noiseAmp = 3,
  bias = () => 0,
} = {}) {
  const points = [];
  for (let b = 0; b < offsets.length; b += 1) {
    for (let i = 0; i < perBlock; i += 1) {
      const pos = i % positions;
      const x = (pos % 10) * 0.5;
      const y = Math.floor(pos / 10) * 0.5;
      const field = 200 + 60 * Math.sin(pos * 0.7) + 25 * Math.cos(pos * 1.3);
      const noise = noiseAmp * Math.sin((i + 1) * 12.9898) * Math.cos(pos * 0.31);
      points.push({ x, y, magnetic: field + offsets[b] + bias(pos) + noise });
    }
  }
  return points;
}

/** Aynı 1 cm hücrenin ilk↔son okuması (uzun aralıklı tekrar sapması). */
function repeatDeviations(points) {
  const cells = new Map();
  points.forEach((p, i) => {
    const key = `${Math.round(p.x * 100)}|${Math.round(p.y * 100)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({ i, v: p.magnetic });
  });
  const out = [];
  for (const list of cells.values()) {
    if (list.length < 2) continue;
    const first = list[0];
    const last = list[list.length - 1];
    if (last.i - first.i <= 20) continue;
    out.push(Math.abs(last.v - first.v));
  }
  return out;
}

function p90(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(0.9 * sorted.length))];
}

describe("levelPoints", () => {
  it("aynı yerin iki geçişi kaymışsa seviyeler ve tekrar sapmasını düşürür", () => {
    const points = synthetic();
    const before = p90(repeatDeviations(points));
    const result = levelPoints(points);
    expect(result.applied).toBe(true);
    expect(result.summary.holdout).toBeGreaterThan(20);
    expect(result.summary.gain).toBeGreaterThanOrEqual(LEVEL_MIN_P90_GAIN);
    // Ölçülen kayma gerçekten ~420 nT (0 → +300 → +120 aralığı).
    expect(result.summary.offsetRange).toBeGreaterThan(200);
    const after = p90(repeatDeviations(result.points));
    expect(after).toBeLessThan(before / 2);
    expect(after).toBeLessThan(40);
  });

  it("kaymasız kayıtta dokunmaz (noktalar bit-bit aynı kalır)", () => {
    const points = synthetic({ offsets: [0, 0, 0] });
    const result = levelPoints(points);
    expect(result.applied).toBe(false);
    expect(result.points).toBe(points);
    expect(result.reason).toContain("kazandırmıyor");
    expect(result.reason).toContain("p90");
  });

  it("sapma KONUMA bağlıysa (pencere ofseti açıklamıyorsa) reddeder", () => {
    // Her konumun kendi sabit sapması: pencere ofseti bunu çözemez, kapı kapanır.
    const bias = (pos) => 260 * Math.sin(pos * 1.7);
    const points = synthetic({ offsets: [0, 0, 0], bias, noiseAmp: 4 });
    const result = levelPoints(points);
    expect(result.applied).toBe(false);
    expect(result.points).toBe(points);
    expect(result.summary.gain).toBeLessThan(LEVEL_MIN_P90_GAIN);
  });

  it("her konum tek kez ölçüldüyse bağ yok → dokunmaz", () => {
    const points = [];
    for (let i = 0; i < 200; i += 1) points.push({ x: i * 0.1, y: 0, magnetic: 100 + i });
    const result = levelPoints(points);
    expect(result.applied).toBe(false);
    expect(result.points).toBe(points);
    expect(result.reason).toContain("ikinci pencere yok");
  });

  it("az noktada ölçüm yapmaz (sebep sayıyla yazılır)", () => {
    const points = [{ x: 0, y: 0, magnetic: 1 }, { x: 1, y: 1, magnetic: 2 }];
    const result = levelPoints(points);
    expect(result.applied).toBe(false);
    expect(result.points).toBe(points);
    expect(result.reason).toContain(`en az ${LEVEL_WINDOWS * 2} nokta`);
    expect(result.reason).toContain("2");
  });

  it("boş/bozuk girdi: nokta uydurmaz, hata atmaz", () => {
    for (const input of [[], null, undefined, "metin", {}]) {
      const result = levelPoints(input);
      expect(result.applied).toBe(false);
      expect(Array.isArray(result.points)).toBe(true);
      expect(result.points.length).toBe(0);
    }
    // Okunamayan değerler bağ üretmez (NaN ile ofset çıkarılmaz).
    const broken = Array.from({ length: 100 }, (_, i) => ({ x: i * 0.1, y: 0, magnetic: NaN }));
    const result = levelPoints(broken);
    expect(result.applied).toBe(false);
    expect(Number.isFinite(result.summary.gain) || result.summary.gain === null).toBe(true);
  });

  it("düzeltme yalnız manyetik değeri kaydırır; konum ve diğer alanlar korunur", () => {
    const points = synthetic().map((p) => ({ ...p, nT: p.magnetic, extra: "x" }));
    const result = levelPoints(points);
    expect(result.applied).toBe(true);
    expect(result.points).toHaveLength(points.length);
    result.points.forEach((p, i) => {
      expect(p.x).toBe(points[i].x);
      expect(p.y).toBe(points[i].y);
      expect(p.extra).toBe("x");
      // `nT` alanı varsa manyetikle AYNI kalır (iki sayı ayrışmaz).
      expect(p.nT).toBe(p.magnetic);
    });
    // Girdi dizisi DEĞİŞMEZ (düzeltme kopyada).
    expect(points[0].magnetic).not.toBe(result.points[0].magnetic);
  });

  it("sınama bağları TUTULAN konaklardan gelir (aynı konumun iki yarısı değil)", () => {
    // Aynı pencere çiftinin bağlarını yarıya bölmek doğrulama değildir: ofset
    // o bağlardan çözülür. Bu yüzden eğitim/sınama KONUM bazında ayrılır ve
    // ikisi toplamı tüm bağları verir.
    const points = synthetic();
    const result = levelPoints(points);
    expect(result.summary.train + result.summary.holdout).toBe(result.summary.pairs);
    expect(result.summary.holdout).toBeGreaterThan(20);
  });
});

/**
 * CANLI akış: SABİT örnek-sayılı bloklar. Her blok aynı 20 konumu iki kez
 * ziyaret eder (blok 40 örnek); `shift(block)` bloğun kaymasıdır.
 */
function stream({ blocks = 4, blockSamples = 40, positions = 20, shift = () => 0 } = {}) {
  const points = [];
  for (let b = 0; b < blocks; b += 1) {
    for (let i = 0; i < blockSamples; i += 1) {
      const pos = i % positions;
      points.push({
        x: (pos % 10) * 0.5,
        y: Math.floor(pos / 10) * 0.5,
        magnetic: 100 + pos * 10 + shift(b),
      });
    }
  }
  return points;
}

const values = (list) => list.map((point) => point.magnetic);

describe("createLiveLeveler (canlı akış, sabit örnek-sayılı blok)", () => {
  it("kaymış blokları seviyeler; KAPANAN blok sonraki turlarda değişmez", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    const points = stream({ blocks: 4, shift: (b) => (b === 0 ? 0 : 500) });
    leveler.level(points.slice(0, 40));
    // Blok 0 kapanır (ofset 0 — karşılaştırılacak geçmiş yok), blok 1 açılır.
    const firstClose = leveler.level(points.slice(0, 80));
    const frozen = values(firstClose.slice(0, 40));
    const closedOnce = leveler.summary();
    expect(closedOnce.blocks).toBe(1);
    expect(closedOnce.correctedBlocks).toBe(0);
    expect(closedOnce.offsetRange).toBe(0);
    expect(closedOnce.samples).toBe(80);
    // Blok 1 kaymayı ölçer (500) ve düzeltir.
    const later = leveler.level(points);
    expect(later.slice(40, 80).every((point, i) => point.magnetic === values(later.slice(0, 40))[i])).toBe(true);
    expect(leveler.summary().correctedBlocks).toBeGreaterThanOrEqual(2);
    // ESKİ VERİ KAYMADI: kapanmış bloğun değerleri aynı kaldı.
    expect(values(later.slice(0, 40))).toEqual(frozen);
    expect(later[39]).toBe(firstClose[39]);
  });

  it("açık blok ÖNCEKİ bloğun ofsetini ödünç alır (seviye sürekliliği)", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    const points = stream({ blocks: 3, shift: (b) => (b === 0 ? 0 : 500) });
    leveler.level(points.slice(0, 80));
    const grown = leveler.level(points.slice(0, 120));
    // Blok 2 henüz açık: kendi ofseti ölçülemez ama ham seviyede bırakılmaz.
    expect(leveler.summary().blocks).toBe(2);
    expect(values(grown.slice(80, 120))).toEqual(values(grown.slice(0, 40)));
  });

  it("kanıt yoksa ofset 0'dır: noktalar HAM kalır (nesne kimliği bile korunur)", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    const points = stream({ blocks: 4 });
    const leveled = leveler.level(points);
    const s = leveler.summary();
    expect(s.blocks).toBe(3);
    expect(s.correctedBlocks).toBe(0);
    expect(s.offsetRange).toBe(0);
    expect(s.samples).toBe(160);
    leveled.forEach((point, i) => expect(point).toBe(points[i]));
  });

  it("geçmiş yeniden yazılırsa sıfırlanır (eski ofset yeni veriye taşınmaz)", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    leveler.level(stream({ blocks: 3, shift: (b) => (b === 0 ? 0 : 500) }));
    expect(leveler.summary().correctedBlocks).toBeGreaterThan(0);
    // Okunan liste baştan yazıldı (birim/eşleme değişti): aynı indeksler ama
    // farklı ham değerler → önbellek ve ofsetler geçersiz.
    const rewritten = stream({ blocks: 3, shift: () => 0 });
    const leveled = leveler.level(rewritten);
    expect(leveler.summary().correctedBlocks).toBe(0);
    leveled.forEach((point, i) => expect(point.magnetic).toBe(rewritten[i].magnetic));
  });

  it("ölçülemeyen değer satırı düşürmez, hata atmaz", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    const points = stream({ blocks: 2 });
    points[5].magnetic = NaN;
    points[100] = { x: 1, y: 1, magnetic: null };
    const leveled = leveler.level(points);
    expect(leveled).toHaveLength(points.length);
    expect(leveler.summary().correctedBlocks).toBe(0);
    // Boş/bozuk girdi liste bile değilse boş döner.
    expect(leveler.level(null)).toEqual([]);
    expect(leveler.level("metin")).toEqual([]);
    expect(leveler.level(undefined)).toEqual([]);
  });

  it("ortak hücre azsa ofset ÖLÇÜLMEZ (kapı: LEVEL_BLOCK_MIN_SHARED)", () => {
    // Blok 40 örnek, 12 konum: ortak hücre 12 < 20 → gerçek kayma olsa da kanıt
    // sayılmaz (ölçüldü: 12 ortak hücreyle ölçülen ofset kaydı kötüleştirdi).
    const leveler = createLiveLeveler({ blockSamples: 40 });
    const thin = stream({ blocks: 3, positions: 12, shift: (b) => (b === 0 ? 0 : 500) });
    const leveled = leveler.level(thin);
    expect(leveler.summary().correctedBlocks).toBe(0);
    leveled.forEach((point, i) => expect(point).toBe(thin[i]));
  });

  it("varsayılan blok boyu tek kaynaktan gelir (400 örnek)", () => {
    const leveler = createLiveLeveler();
    // 199 örnek: blok kapanmadı; 200. örnekte kapanır.
    expect(LEVEL_BLOCK_SAMPLES).toBe(400);
    const short = stream({ blocks: 1, blockSamples: LEVEL_BLOCK_SAMPLES - 1, positions: 40 });
    expect(leveler.level(short).length).toBe(LEVEL_BLOCK_SAMPLES - 1);
    expect(leveler.summary().blocks).toBe(0);
    // Tam dolan blok HENÜZ kapanmadı (sonraki indeks gerekir).
    leveler.level(stream({ blocks: 1, blockSamples: LEVEL_BLOCK_SAMPLES, positions: 40 }));
    expect(leveler.summary().blocks).toBe(0);
    leveler.level(stream({ blocks: 2, blockSamples: LEVEL_BLOCK_SAMPLES, positions: 40 }));
    expect(leveler.summary().blocks).toBe(1);
  });
});

/**
 * PANEL SATIRI — seviyelemenin O ANKİ kararı (tek sözcük kaynağı).
 *
 * Kural: sayı/karar ölçümden gelir; ölçüm yokken satır BOŞ kalır ("0 düzeltme"
 * demek "seviyeleme baktı, kayma yok" iddiası olurdu) ve iki farklı \"düzeltme
 * yok\" sebebi (kanıt yok ↔ kapı) birbirine karışmaz.
 */
describe("liveLevelingText", () => {
  it("örnek yokken satır BOŞ: '0 blok · 0 düzeltme' ölçüm iddiası olurdu", () => {
    expect(liveLevelingText(null)).toBe("");
    expect(liveLevelingText(undefined)).toBe("");
    expect(liveLevelingText({})).toBe("");
    expect(liveLevelingText(createLiveLeveler().summary())).toBe("");
  });

  it("ilk blok dolmadan 'henüz kanıt yok' denir (sayı: işlenen örnek)", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    leveler.level(stream({ blocks: 1, blockSamples: 39, positions: 20 }));
    expect(liveLevelingText(leveler.summary()))
      .toBe("seviyeleme: ilk blok dolmadı — henüz kanıt yok (39 örnek)");
  });

  it("blok kapandı ama ortak hücre eşiği dolmadı → sebep KANIT (gain null)", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    // 12 konum: ortak hücre 12 < 20 → gerçek kayma olsa da ofset ölçülmez.
    leveler.level(stream({ blocks: 2, positions: 12, shift: (b) => (b === 0 ? 0 : 500) }));
    const summary = leveler.summary();
    expect(summary.blocks).toBe(1);
    expect(summary.correctedBlocks).toBe(0);
    expect(summary.detail[0].gain).toBeNull();
    expect(liveLevelingText(summary))
      .toBe("seviyeleme: 1 blok · düzeltme yok — aynı hücre tekrarı yetersiz");
  });

  it("kanıt vardı ama %30 kapısı kapandı → sebep KAPI (gain sayı)", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    // 20 konum (eşiği geçer), 2. blokta ±100 nT zıt kayma: medyan ofset 0,
    // kazanç yok → düzeltme uygulanmaz ama gain ÖLÇÜLMÜŞ olur. 3. blok, 2.
    // bloğun KAPANMASI için gerekir (ofset blok dolunca ölçülür).
    const points = [];
    for (let b = 0; b < 3; b += 1) {
      for (let i = 0; i < 40; i += 1) {
        const pos = i % 20;
        points.push({
          x: (pos % 10) * 0.5,
          y: Math.floor(pos / 10) * 0.5,
          magnetic: 100 + pos * 10 + (b === 0 ? 0 : (pos % 2 ? 100 : -100)),
        });
      }
    }
    leveler.level(points);
    const summary = leveler.summary();
    expect(summary.correctedBlocks).toBe(0);
    expect(summary.detail.at(-1).gain).not.toBeNull();
    expect(liveLevelingText(summary))
      .toBe(`seviyeleme: ${summary.blocks} blok · düzeltme yok — kazanç %30 kapısının altında`);
  });

  it("düzeltilen bloklar sayıyla ve ÖLÇÜLEN en büyük kaymayla yazılır", () => {
    const leveler = createLiveLeveler({ blockSamples: 40 });
    leveler.level(stream({ blocks: 4, positions: 20, shift: (b) => (b === 0 ? 0 : 600) }));
    const summary = leveler.summary();
    expect(summary.correctedBlocks).toBeGreaterThan(0);
    const largest = Math.round(Math.max(...summary.detail.map((d) => Math.abs(d.offset))));
    expect(liveLevelingText(summary))
      .toBe(`seviyeleme: ${summary.blocks} blok · ${summary.correctedBlocks} düzeltildi · en büyük kayma ${largest} birim`);
  });

  it("detail yoksa yalnız sayımlar yazılır — 'en büyük kayma' uydurulmaz", () => {
    expect(liveLevelingText({ blocks: 3, correctedBlocks: 1, samples: 800 }))
      .toBe("seviyeleme: 3 blok · 1 düzeltildi");
  });
});
