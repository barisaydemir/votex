import { describe, expect, it } from "vitest";
import {
  PASS_MIN_POINTS,
  deriveScanMatrix,
  detectScanPasses,
  passShapeText,
  passesFromSegments,
} from "../legacyScanPasses.js";

/** Serpantin: dikey hatlar, sıra ile yön değişir; hat başları aynı hizada. */
function serpentine({ passes = 3, perPass = 10, step = 0.5, gap = 1 } = {}) {
  const points = [];
  for (let p = 0; p < passes; p += 1) {
    const x = p * gap;
    for (let i = 0; i < perPass; i += 1) {
      const row = p % 2 === 0 ? i : perPass - 1 - i;
      points.push({ x, y: row * step });
    }
  }
  return points;
}

/** Aynı yönde taranan hatlar: hat sonundan başına geri sıçrama. */
function sameDirection({ passes = 3, perPass = 10, step = 0.5, gap = 1 } = {}) {
  const points = [];
  for (let p = 0; p < passes; p += 1) {
    for (let i = 0; i < perPass; i += 1) {
      points.push({ x: p * gap, y: i * step });
    }
  }
  return points;
}

/** 45° çapraz serpantin: hat boyunca (1,1)/√2, hattan hatta (1,−1)/√2 kayma. */
function diagonal({ passes = 3, perPass = 10, step = 0.5, gap = 1, deg = 45 } = {}) {
  const a = (deg * Math.PI) / 180;
  const along = { x: Math.cos(a), y: Math.sin(a) };
  const across = { x: -Math.sin(a), y: Math.cos(a) };
  const points = [];
  for (let p = 0; p < passes; p += 1) {
    for (let i = 0; i < perPass; i += 1) {
      const t = p % 2 === 0 ? i : perPass - 1 - i;
      points.push({
        x: t * step * along.x + p * gap * across.x,
        y: t * step * along.y + p * gap * across.y,
      });
    }
  }
  return points;
}

/** Eğrisel serpantin: her hat bir YAY (yarıçap r), aralarında radyal kayma. */
function curved({ passes = 3, perPass = 14, sweep = 90, gap = 1, r0 = 6 } = {}) {
  const stepDeg = sweep / (perPass - 1);
  const points = [];
  for (let p = 0; p < passes; p += 1) {
    const r = r0 - p * gap;
    for (let i = 0; i < perPass; i += 1) {
      const t = p % 2 === 0 ? i : perPass - 1 - i;
      const a = ((-sweep / 2 + t * stepDeg) * Math.PI) / 180;
      points.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    }
  }
  return points;
}

/** Yelpaze: her hat dışa/içe radyal, hattan hatta yay boyunca kayma. */
function fan({ passes = 4, perPass = 8, fromR = 2, toR = 6, spread = 60 } = {}) {
  const points = [];
  for (let p = 0; p < passes; p += 1) {
    const a = ((-spread / 2 + (spread * p) / (passes - 1)) * Math.PI) / 180;
    for (let i = 0; i < perPass; i += 1) {
      const t = i / (perPass - 1);
      const r = p % 2 === 0 ? fromR + (toR - fromR) * t : toR - (toR - fromR) * t;
      points.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    }
  }
  return points;
}

function deterministicNoise(n = 60) {
  let seed = 123456789;
  const rand = () => {
    seed = (1103515245 * seed + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return Array.from({ length: n }, () => ({ x: rand() * 10, y: rand() * 10 }));
}

describe("legacyScanPasses — serpantin", () => {
  it("her hat dönüşünü bir geçiş sayar ve sınırı yeni hattın ilk noktasına koyar", () => {
    const result = detectScanPasses(serpentine());
    expect(result.reliable).toBe(true);
    expect(result.axis).toBe("y");
    expect(result.segments).toEqual([
      [0, 10],
      [10, 20],
      [20, 30],
    ]);
    expect(result.counts).toEqual([10, 10, 10]);
    expect(result.note).toContain("3 geçiş otomatik");
  });

  it("aynı yönde taranan hatlarda geri sıçramayı geçiş sınırı sayar", () => {
    const result = detectScanPasses(sameDirection());
    expect(result.reliable).toBe(true);
    expect(result.segments).toEqual([
      [0, 10],
      [10, 20],
      [20, 30],
    ]);
  });

  it("yatay serpantinde ekseni x bulur", () => {
    const points = [];
    for (let line = 0; line < 2; line += 1) {
      for (let i = 0; i < 10; i += 1) {
        const col = line % 2 === 0 ? i : 9 - i;
        points.push({ x: col * 0.5, y: line });
      }
    }
    const result = detectScanPasses(points);
    expect(result.reliable).toBe(true);
    expect(result.axis).toBe("x");
    expect(result.segments).toEqual([
      [0, 10],
      [10, 20],
    ]);
  });

  it("hat içi küçük geri sıçramalar (jitter) geçiş üretmez", () => {
    const points = serpentine();
    // Her hattın ortasına 2 mm geri/ileri titreme ekle.
    points.splice(5, 0, { x: 0, y: points[4].y - 0.002 });
    points.splice(6, 0, { x: 0, y: points[5].y });
    const result = detectScanPasses(points);
    expect(result.reliable).toBe(true);
    expect(result.segments.length).toBe(3);
    expect(result.counts.reduce((a, b) => a + b, 0)).toBe(points.length);
  });

  it("tekrar örneklenen noktalar ve eksik nokta sınırı kaydırmaz", () => {
    const base = serpentine();
    const points = [...base.slice(0, 10), { ...base[9] }, ...base.slice(10)];
    const result = detectScanPasses(points);
    expect(result.reliable).toBe(true);
    expect(result.segments[1][0]).toBe(11);
  });
});

describe("legacyScanPasses — çapraz tarama", () => {
  it("45° çapraz serpantinde hat dönüşlerini bulur (eksen varsayımı yok)", () => {
    const result = detectScanPasses(diagonal());
    expect(result.reliable).toBe(true);
    expect(result.segments).toEqual([
      [0, 10],
      [10, 20],
      [20, 30],
    ]);
    expect(result.counts).toEqual([10, 10, 10]);
    // Kordun iki eksende de payı var: tarama "eksen" değil, ÇAPRAZ.
    expect(result.shape).toBe("capraz");
    expect(passShapeText(result)).toBe("çapraz tarama");
    expect(result.note).toContain("çapraz tarama");
    expect(deriveScanMatrix(result)).toMatchObject({ rows: 10, cols: 3, cells: 30 });
  });

  it("eksene yakın (30°) çaprazda da aynı kural çalışır", () => {
    const result = detectScanPasses(diagonal({ deg: 30 }));
    expect(result.reliable).toBe(true);
    expect(result.segments).toEqual([
      [0, 10],
      [10, 20],
      [20, 30],
    ]);
    expect(result.shape).toBe("capraz");
  });

  it("çapraz geçişler matrise aynı kuralla girer (sütun = geçiş)", () => {
    const matrix = deriveScanMatrix(detectScanPasses(diagonal()));
    expect(matrix.note).toBe("10×3 matris otomatik (30 hücre)");
  });
});

describe("legacyScanPasses — eğrisel tarama", () => {
  it("yay biçimindeki hatları (90°) böler, biçimi eğrisel der", () => {
    const result = detectScanPasses(curved());
    expect(result.reliable).toBe(true);
    expect(result.segments).toEqual([
      [0, 14],
      [14, 28],
      [28, 42],
    ]);
    expect(result.counts).toEqual([14, 14, 14]);
    expect(result.shape).toBe("egrisel");
    expect(passShapeText(result)).toBe("eğrisel tarama");
    expect(deriveScanMatrix(result)).toMatchObject({ rows: 14, cols: 3, cells: 42 });
  });

  it("geniş yaylarda (120°/180°) hat içi kıvrım dönüş sanılmaz", () => {
    for (const sweep of [120, 150, 180]) {
      const result = detectScanPasses(curved({ sweep, perPass: 20 }));
      expect(result.reliable, `sweep ${sweep}`).toBe(true);
      expect(result.segments, `sweep ${sweep}`).toEqual([
        [0, 20],
        [20, 40],
        [40, 60],
      ]);
    }
  });

  it("yelpaze taramada (radyal hatlar) dönüşleri bulur", () => {
    const result = detectScanPasses(fan());
    expect(result.reliable).toBe(true);
    expect(result.segments).toEqual([
      [0, 8],
      [8, 16],
      [16, 24],
      [24, 32],
    ]);
    expect(deriveScanMatrix(result)).toMatchObject({ rows: 8, cols: 4 });
  });

  it("3 noktalık kısa hatlarda da böler (yön kısa koşudan kurulur)", () => {
    const result = detectScanPasses(serpentine({ passes: 5, perPass: 3 }));
    expect(result.reliable).toBe(true);
    expect(result.segments).toEqual([
      [0, 3],
      [3, 6],
      [6, 9],
      [9, 12],
      [12, 15],
    ]);
  });

  it("tek yay taramada bölme uydurmaz, ölçülen sebebi söyler", () => {
    const result = detectScanPasses(curved({ passes: 1, perPass: 20, sweep: 90 }));
    expect(result.reliable).toBe(false);
    expect(result.segments).toEqual([]);
    expect(result.reason).toContain("dönüş yok");
    expect(result.reason).toContain("eğrisel");
    expect(result.diagnostics.join(" ")).toContain("yol/kord");
  });
});

describe("legacyScanPasses — geçişlerden matris", () => {
  it("dikdörtgen serpantinde sütun = geçiş, satır = geçiş içi adım", () => {
    const matrix = deriveScanMatrix(detectScanPasses(serpentine()));
    expect(matrix).toMatchObject({ rows: 10, cols: 3, cells: 30, reliable: true, reason: "" });
    expect(matrix.note).toBe("10×3 matris otomatik (30 hücre)");
  });

  it("yatay serpantinde matris eksenden bağımsız aynı kuralla çıkar", () => {
    const points = [];
    for (let line = 0; line < 2; line += 1) {
      for (let i = 0; i < 10; i += 1) {
        const col = line % 2 === 0 ? i : 9 - i;
        points.push({ x: col * 0.5, y: line });
      }
    }
    const passes = detectScanPasses(points);
    expect(passes.axis).toBe("x");
    expect(deriveScanMatrix(passes)).toMatchObject({ rows: 10, cols: 2, cells: 20 });
  });

  it("geçiş adım sayıları eşit değilse matris EN UZUN geçişe kurulur, eksik hücre BOŞ kalır", () => {
    const matrix = deriveScanMatrix({
      reliable: true,
      segments: [[0, 10], [10, 20], [20, 29]],
      counts: [10, 10, 9],
    });
    // Dikdörtgen olmayan tarama da numaralandırılır: satır/sütun uydurulmaz,
    // kısa geçişin ölçülmemiş ucu boş hücre olarak sayılır.
    expect(matrix).toMatchObject({
      rows: 10,
      cols: 3,
      cells: 30,
      filledCells: 29,
      emptyCells: 1,
      reliable: true,
      reason: "",
    });
    expect(matrix.note).toBe("10×3 matris otomatik (30 hücre · 29 dolu, 1 boş)");
  });

  it("geçiş yoksa matris yok (tek geçiş/çıkarılamadı)", () => {
    const single = deriveScanMatrix({ reliable: true, segments: [[0, 30]], counts: [30] });
    expect(single.reliable).toBe(false);
    expect(single.reason).toContain("tek geçiş");
    const failed = deriveScanMatrix(detectScanPasses(deterministicNoise()));
    expect(failed.reliable).toBe(false);
    expect(failed.reason).toContain("geçiş çıkarılamadı");
  });

  it("motor/panel sınırını aşan matrisi üretmez", () => {
    const segments = Array.from({ length: 3 }, (_, i) => [i * 100, (i + 1) * 100]);
    const matrix = deriveScanMatrix({ reliable: true, segments }, { maxCells: 100 });
    expect(matrix.reliable).toBe(false);
    expect(matrix.reason).toContain("300 hücre sınırı (100)");
  });

  it("bozuk aralıkları saymaz, kalan dikdörtgeni çıkarır", () => {
    const matrix = deriveScanMatrix({
      reliable: true,
      segments: [[0, 6], "bozuk", [6, 12], [12, 12]],
    });
    expect(matrix).toMatchObject({ rows: 6, cols: 2, cells: 12, reliable: true });
  });
});

describe("legacyScanPasses — elle düzeltilmiş aralıklar", () => {
  it("verilen aralıklardan geçiş nesnesi kurar ve biçimi ÖLÇER", () => {
    // İlk hat ikiye bölünmüş: tüm geçişler düz kalır.
    const built = passesFromSegments(serpentine(), [[0, 5], [5, 10], [10, 20], [20, 30]], { manual: true });
    expect(built).toMatchObject({
      reliable: true,
      manual: true,
      counts: [5, 5, 10, 10],
      axis: "y",
      shape: "duz",
    });
    expect(built.note).toContain("elle düzeltildi");
    expect(built.diagnostics).toEqual([]);
  });

  it("iki hattı birleştiren düzenleme biçimi eğrisel olarak ölçer (uydurma 'düz' yok)", () => {
    const built = passesFromSegments(serpentine(), [[0, 10], [10, 30]]);
    // İkinci aralık iki hattı kapsar: kord/yol > eşik, biçim artık düz değil.
    expect(built.shape).toBe("egrisel");
  });

  it("aralıkları nokta sayısına kırpar, tek noktalık parçayı atar", () => {
    const built = passesFromSegments(serpentine(), [[0, 10], [10, 11], [11, 99]]);
    expect(built.segments).toEqual([[0, 10], [11, 30]]);
  });

  it("çapraz/eğrisel aralıklarda biçim adı ölçülen geometriden gelir", () => {
    expect(passesFromSegments(diagonal(), [[0, 5], [5, 10], [10, 20], [20, 30]]).shape).toBe("capraz");
    expect(passesFromSegments(curved(), [[0, 7], [7, 14], [14, 28], [28, 42]]).shape).toBe("egrisel");
  });

  it("nokta ya da geçerli aralık yoksa güvenilir sonuç üretmez", () => {
    expect(passesFromSegments([], []).reliable).toBe(false);
    expect(passesFromSegments(serpentine(), []).reliable).toBe(false);
    expect(passesFromSegments(serpentine(), [[0, 1]]).reliable).toBe(false);
  });
});

describe("legacyScanPasses — güvenilmez girdi", () => {
  it("tek hatta bölme üretmez", () => {
    const points = Array.from({ length: 20 }, (_, i) => ({ x: 0, y: i * 0.5 }));
    const result = detectScanPasses(points);
    expect(result.reliable).toBe(false);
    expect(result.segments).toEqual([]);
    expect(result.reason).toContain("tek hat");
  });

  it("serbest dağılımda segment uydurmaz, verimi ÖLÇÜP söyler", () => {
    const result = detectScanPasses(deterministicNoise());
    expect(result.reliable).toBe(false);
    expect(result.segments).toEqual([]);
    // Neden ölçülen sayıyla: kaçıncı geçiş, verim yüzdesi, eşik.
    expect(result.reason).toMatch(/geçiş \d+ kendi yönünde ilerlemiyor \(verim %\d+\)/);
    expect(result.diagnostics.join(" ")).toContain("eşik %50");
    expect(result.diagnostics.length).toBeGreaterThan(1);
  });

  it("sıçramalı zikzakta bölme üretmez, sebebi tanı satırlarında taşır", () => {
    const zigzag = Array.from({ length: 30 }, (_, i) => ({ x: i * 0.4, y: i % 2 ? 3 : 0 }));
    const result = detectScanPasses(zigzag);
    expect(result.reliable).toBe(false);
    expect(result.segments).toEqual([]);
    expect(result.reason).toContain("kendi yönünde ilerlemiyor");
    expect(result.diagnostics[0]).toMatch(/\d+ geçiş · \d+(\/\d+)* nokta/);
  });

  it("güvenilir sonuçta tanı satırı üretmez (sebep yalnız hatada)", () => {
    expect(detectScanPasses(serpentine()).diagnostics).toEqual([]);
  });

  it("biçim metni tek kaynaktan: eksen/çapraz/eğrisel", () => {
    expect(passShapeText({ shape: "duz", axis: "y" })).toBe("y ekseni");
    expect(passShapeText({ shape: "duz", axis: "x" })).toBe("x ekseni");
    expect(passShapeText({ shape: "capraz", axis: "x" })).toBe("çapraz tarama");
    expect(passShapeText({ shape: "egrisel", axis: "y" })).toBe("eğrisel tarama");
    expect(passShapeText(null)).toBe("");
  });

  it("çok az noktada yön kestirmez", () => {
    const result = detectScanPasses(serpentine({ passes: 1, perPass: 5 }));
    expect(result.reliable).toBe(false);
    expect(result.segments).toEqual([]);
    expect(result.reason).toContain(String(PASS_MIN_POINTS));
  });

  it("hareketsiz dosyayı reddeder", () => {
    const points = Array.from({ length: 20 }, () => ({ x: 3, y: 3 }));
    const result = detectScanPasses(points);
    expect(result.reliable).toBe(false);
    expect(result.segments).toEqual([]);
  });

  it("boş girdide güvenilir sonuç üretmez", () => {
    expect(detectScanPasses([]).reliable).toBe(false);
    expect(detectScanPasses(null).reliable).toBe(false);
  });
});
