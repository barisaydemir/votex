import { describe, it, expect } from "vitest";
import {
  computeGridStats,
  robustGridStats,
  zScoreOf,
  clusterSeeds,
  classifyCluster,
  buildStructureDetections,
  interiorDepthBand,
  claimsAreaCells,
  MAX_OBJECT_SPAN_M,
  OBJECT_SCALE_MIN_M,
  WALL_MIN_COVERAGE,
  VOID_MIN_SPAN_M,
  VOID_MIN_CELLS,
} from "../structureTiers.js";
import { SHAPE_BANDS } from "../objectShape.js";
import { SYMMETRY_AXIS_MIN } from "../clusterSymmetry.js";

const STATS = { mean: 0, std: 100 };

describe("structureTiers.js — küme birleştirme + şekil sınıflandırma", () => {
  it("computeGridStats / zScoreOf temel z-skoru", () => {
    const stats = computeGridStats([{ magnetic: -10 }, { magnetic: 10 }]);
    expect(stats.mean).toBeCloseTo(0, 6);
    expect(zScoreOf(10, stats)).toBeCloseTo(1, 6);
    expect(zScoreOf(-10, stats)).toBeCloseTo(-1, 6);
  });

  it("bitişik tohumlar tek kümede birleşir (kırık parçalar tek yapı)", () => {
    const cells = [
      { x: 0.1, y: 0.1, gx: 0, gy: 0, magnetic: 400 },
      { x: 0.2, y: 0.1, gx: 1, gy: 0, magnetic: 420 },
      { x: 0.3, y: 0.1, gx: 2, gy: 0, magnetic: 380 },
      // uzak ve zayıf — tohum değil
      { x: 0.9, y: 0.9, gx: 9, gy: 9, magnetic: 50 },
    ];
    const clusters = clusterSeeds(cells, STATS, 2.5, 10);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].area).toBe(3);
    expect(clusters[0].sign).toBe(1);
    expect(clusters[0].peakZ).toBeCloseTo(4.2, 3);
  });

  it("keşif tohumu (seedZ) zayıf ama tutarlı anomalileri açığa çıkarır", () => {
    const cells = [
      { x: 0.1, y: 0.1, gx: 0, gy: 0, magnetic: 300 }, // z = 3.0 (güçlü)
      { x: 0.5, y: 0.5, gx: 5, gy: 5, magnetic: 150 }, // z = 1.5 (zayıf)
    ];
    // Katı tohum (2.5σ): yalnız güçlü anomali KEŞFEDİLİR
    expect(clusterSeeds(cells, STATS, 2.5, 10)).toHaveLength(1);
    // Hassas tohum (1.0σ): zayıf anomali de KEŞFEDİLİR — silme değil, keşif!
    expect(clusterSeeds(cells, STATS, 1.0, 10)).toHaveLength(2);
  });

  it("DÜŞÜK bölgeler sağlam ölçekle tohumlanır: ağır kuyruk ortalamayı/σ'yı şişirir", () => {
    // Gerçek kayıtların dağılımı (ölçüldü): 500 nT taban + 2000 nT metal tepeleri +
    // 260 nT'luk geniş bir düşük bölge. Ortalama-bazlı σ tepelerle şişer ve düşük
    // bölge eşiğin ÜSTÜNDE kalır (boşluk hiç doğmaz); medyan/MAD ölçeği ise
    // bölgeyi yakalar.
    const cells = [];
    for (let gy = 0; gy < 12; gy += 1) {
      for (let gx = 0; gx < 12; gx += 1) {
        const inDip = gx >= 4 && gx <= 7 && gy >= 4 && gy <= 7;
        // Taban 500 nT ± 6 nT sensör gürültüsü (gerçek kayıt gibi).
        const noise = (((gx * 7 + gy * 3) % 5) - 2) * 3;
        cells.push({
          x: gx / 12,
          y: gy / 12,
          gx,
          gy,
          magnetic: inDip ? 300 : gx === 0 && gy === 0 ? 2000 : 500 + noise,
        });
      }
    }
    const stats = computeGridStats(cells);
    const robust = robustGridStats(cells);
    expect(robust.sigma).toBeLessThan(stats.std);
    // Tek ölçek (eski yol): düşük bölge tohumlanmaz.
    expect(clusterSeeds(cells, stats, 1.75, 12).some((c) => c.sign < 0)).toBe(false);
    // Sağlam ölçek: aynı bölge tek kümeye tohumlanır.
    const lows = clusterSeeds(cells, stats, 1.75, 12, robust).filter((c) => c.sign < 0);
    expect(lows).toHaveLength(1);
    expect(lows[0].area).toBe(16);
    // Pozitif (metal) tohumlama DEĞİŞMEDİ: tepe hâlâ tek başına.
    const highs = clusterSeeds(cells, stats, 1.75, 12, robust).filter((c) => c.sign > 0);
    expect(highs).toHaveLength(1);
  });

  it("0,5 m altındaki düşük iddia EDİLMEZ; ölçülen bölge kademe kapısını geçer", () => {
    const RES = 24;
    const grid = (half) => {
      const cells = [];
      for (let gy = 0; gy < RES; gy += 1) {
        for (let gx = 0; gx < RES; gx += 1) {
          const inDip = Math.abs(gx - 12) <= half && Math.abs(gy - 12) <= half;
          cells.push({
            x: (gx + 0.5) / RES,
            y: (gy + 0.5) / RES,
            gx,
            gy,
            magnetic: inDip ? 300 : 500,
          });
        }
      }
      return cells;
    };
    const opts = { frameWidthM: 12, frameLengthM: 12, gridRes: RES, sensitivityParams: { seedZ: 1.75 } };
    // 1 hücre = 0,5 m: tek hücre çukuru (0 m açıklık) kanıt taşımaz.
    expect(buildStructureDetections({ ...opts, fusionGrid: grid(0) }).filter((d) => d.type !== "metal")).toHaveLength(0);
    // 3 × 3 hücre = 1 m açıklık: ölçülen bölge, `measuredRegion` işaretli.
    const big = buildStructureDetections({ ...opts, fusionGrid: grid(1) }).filter((d) => d.type !== "metal");
    expect(big).toHaveLength(1);
    expect(big[0].measuredRegion).toBe(true);
    expect(Math.min(big[0].widthM, big[0].lengthM)).toBeGreaterThanOrEqual(VOID_MIN_SPAN_M);
    expect(VOID_MIN_CELLS).toBe(3);
  });

  it("BOŞLUK değer üretmez: güven/güç null, sınıf geometriden gelir", () => {
    const RES = 24;
    const cells = [];
    for (let gy = 0; gy < RES; gy += 1) {
      for (let gx = 0; gx < RES; gx += 1) {
        const inDip = Math.abs(gx - 12) <= 1 && Math.abs(gy - 12) <= 1;
        const inPeak = gx === 3 && gy === 3;
        cells.push({
          x: (gx + 0.5) / RES,
          y: (gy + 0.5) / RES,
          gx,
          gy,
          magnetic: inDip ? 300 : inPeak ? 900 : 500,
        });
      }
    }
    const dets = buildStructureDetections({
      fusionGrid: cells,
      frameWidthM: 12,
      frameLengthM: 12,
      gridRes: RES,
      sensitivityParams: { seedZ: 1.75 },
    });
    const low = dets.find((d) => d.sign < 0);
    expect(low).toBeTruthy();
    expect(low.valueMeasured).toBe(false);
    expect(low.confidence).toBe(null);
    // Metal/oda gibi ÖLÇÜLEN sınıflarda değer korunur (ikinci kural yok).
    const high = dets.find((d) => d.sign > 0);
    expect(high.valueMeasured).toBe(true);
    expect(typeof high.confidence).toBe("number");
  });

  it("düşük tohumu (lowSeedZ) manyetik çubuktan bağımsızdır", () => {
    const cells = [
      { x: 0.1, y: 0.1, gx: 0, gy: 0, magnetic: -120 },
      { x: 0.2, y: 0.1, gx: 1, gy: 0, magnetic: -120 },
      { x: 0.3, y: 0.1, gx: 2, gy: 0, magnetic: -120 },
    ];
    // Çubuk 2.5σ: düşük bölge tohumlanmaz (eski davranış).
    expect(clusterSeeds(cells, STATS, 2.5, 10).filter((c) => c.sign < 0)).toHaveLength(0);
    // Düşük tohumu ayrı verilirse (1.0σ) bölge bulunur — çubuk onu gizleyemez.
    const lows = clusterSeeds(cells, STATS, 2.5, 10, null, 1.0).filter((c) => c.sign < 0);
    expect(lows).toHaveLength(1);
    expect(lows[0].area).toBe(3);
  });

  it("şekil sınıflandırma: metal / tünel / oda / boşluk", () => {
    expect(classifyCluster({ sign: 1, area: 20, aspect: 1.2 })).toBe("metal");
    // TÜNEL KAPISI: uzun+ince düşük tek başına tünel DEĞİL; iki yanda duvar
    // çifti + ölçülmüş derinlik birlikte gerekir.
    const gated = { wallPair: { ok: true }, depthGate: { ok: true } };
    expect(classifyCluster({ sign: -1, area: 6, aspect: 4.0, ...gated })).toBe("tunnel");
    expect(classifyCluster({ sign: -1, area: 6, aspect: 4.0 })).toBe("void");
    // Tek yüzeyli şerit (karşı yanda duvar yok) tünel değil.
    expect(classifyCluster({ sign: -1, area: 6, aspect: 4.0, wallPair: { ok: false }, depthGate: { ok: true } })).toBe("void");
    // Sığ şerit tünel değil.
    expect(classifyCluster({ sign: -1, area: 6, aspect: 4.0, wallPair: { ok: true }, depthGate: { ok: false } })).toBe("void");
    expect(classifyCluster({ sign: -1, area: 12, aspect: 1.4 })).toBe("chamber");
    expect(classifyCluster({ sign: -1, area: 2, aspect: 1.1 })).toBe("void");
    // uzamış ama çok küçük → tünel değil
    expect(classifyCluster({ sign: -1, area: 3, aspect: 5.0 })).toBe("void");
  });

  it("ODA/BOŞLUK sınırı ÖLÇÜDEN okunur (hücre sayısından değil)", () => {
    // Aynı fiziksel çukur, ızgara inceldikçe DAHA ÇOK hücre tutar; hücre
    // kuralı bu yüzden aynı 0,2–0,3 m'lik düşüğü ince ızgarada "ODA" yapıyordu
    // (ölçüldü: hücre 0,375 m'de 1 hücre = BOŞLUK, hücre 0,094 m'de 9 hücre = ODA).
    expect(classifyCluster({ sign: -1, area: 25, aspect: 1.2, shortM: 0.3 })).toBe("void");
    // Ölçü obje ölçeğinde AMA simetri ölçülmemişse ODA denmez: negatif anomali
    // boşluktur (mavi). Oda iddiası ölçülen simetri ister (operatör kuralı).
    expect(classifyCluster({ sign: -1, area: 3, aspect: 1.2, shortM: 0.5 })).toBe("void");
    expect(
      classifyCluster({ sign: -1, area: 3, aspect: 1.2, shortM: 0.5, symmetryReliable: true, symmetryMin: 0.95, symX: 0.95, symY: 0.97 })
    ).toBe("chamber");
    // Simetri ölçülmüş + güvenilmez ızgara (kaba) → yine ODA iddiası yok.
    expect(
      classifyCluster({ sign: -1, area: 9, aspect: 1.2, shortM: 0.9, symmetryReliable: false, symmetryMin: 0.95 })
    ).toBe("void");
    // Ölçü verilmezse eski hücre kuralı korunur (geriye uyum).
    expect(classifyCluster({ sign: -1, area: 9, aspect: 1.2 })).toBe("chamber");
    // Sınır TEK kaynaktan: uygulamanın adlandırdığı en küçük obje bandı.
    expect(OBJECT_SCALE_MIN_M).toBe(SHAPE_BANDS.jar.sizeMin);
  });

  it("ince ızgarada 0,25 m'lik tek hücre çukuru İDDİA EDİLMEZ, 0,75 m'lik düşük MANYETİK İZ olur", () => {
    // 12 × 10 m · 96 ızgara = 0,125 m hücre. Aynı sahnede iki düşük:
    //   • 0,25 m açıklık → `VOID_MIN_SPAN_M` altı: kanıt yok, satır da yok
    //   • 0,75 m açıklık → simetri ölçülür, ODA
    const RES = 96;
    const build = (half) => {
      const cells = [];
      for (let gy = 0; gy < RES; gy += 1) {
        for (let gx = 0; gx < RES; gx += 1) {
          const inDip = Math.abs(gx - 48) <= half && Math.abs(gy - 40) <= half;
          cells.push({
            x: (gx + 0.5) / RES,
            y: (gy + 0.5) / RES,
            gx,
            gy,
            magnetic: inDip ? 340 : 500,
          });
        }
      }
      const dets = buildStructureDetections({
        fusionGrid: cells,
        frameWidthM: 12,
        frameLengthM: 10,
        gridRes: RES,
        sensitivityParams: { seedZ: 1.75 },
      });
      return dets.filter((d) => d.type !== "metal").sort((a, b) => b.area - a.area)[0] || null;
    };
    const tiny = build(1);
    // Ölçülen açıklık 0,25 m < `VOID_MIN_SPAN_M` 0,5 m → tespit YOK (uydurma
    // "6 cm boşluk" satırı üretilmez).
    expect(tiny).toBeNull();
    const roomish = build(3);
    // 0.4.862: düşük alanın kendi biçimi YAPI kanıtı değildir → "manyetik iz".
    // Biçim yalnız ADAY sınıfı olarak taşınır (`candidateType`), çizim yapı
    // olarak etiketlemez.
    expect(roomish?.type).toBe("trace");
    expect(roomish?.candidateType).toBe("chamber");
    expect(roomish?.trace).toBe(true);
    expect(roomish?.structureVerified).toBe(false);
    expect(Math.min(roomish.widthM, roomish.lengthM)).toBeGreaterThanOrEqual(OBJECT_SCALE_MIN_M);
  });

  it("buildStructureDetections budamasız üretir + alan/z-skor/güven alanları yazılır", () => {
    // 10×10 grid: gy=4 satırında 6 hücrelik güçlü negatif koridor.
    // Duvar şeridi YOK → tünel iddiası yok (kapı: karşılıklı duvar ister).
    const fusionGrid = [];
    for (let gy = 0; gy < 10; gy++) {
      for (let gx = 0; gx < 10; gx++) {
        const inLine = gy === 4 && gx >= 2 && gx <= 7;
        fusionGrid.push({
          x: gx / 9,
          y: gy / 9,
          gx,
          gy,
          magnetic: inLine ? -400 : 0,
          confidence: 0.8,
        });
      }
    }
    const depthResult = { depthGrid: [{ gx: 2, gy: 4, depth: 7 }] };

    const dets = buildStructureDetections({
      fusionGrid,
      depthResult,
      poolSizeM: 30,
      gridRes: 10,
      sensitivityParams: { seedZ: 2.5 },
    });

    const t = dets[0];
    // Duvarsız uzun düşük şerit TÜNEL DEĞİL: yapı iddiası kurulmaz, "manyetik
    // iz" olarak gösterilir; tünel gerekçesi teşhis için yazılır.
    expect(t.type).toBe("trace");
    expect(t.candidateType).toBe("void");
    expect(t.structureVerified).toBe(false);
    expect(t.evidence?.tunnelWalls?.ok).toBe(false);
    expect(t.tunnelWhy).toContain("tünel değil");
    expect(t.area).toBe(6);
    expect(t.zScore).toBeGreaterThan(2.5);
    expect(t.confidence).toBeNull();
    expect(t.depth).toBe(7);
    expect(t.depthKnown).toBe(true);
    // Ölçülen ayak izi (m): 5 hücre adımı (gridRes 10 / havuz 30 m = 3 m) + kenar
    expect(t.widthM).toBeCloseTo(19.67, 2);
    // 8 m'den uzun tek parça obje değil ANOMALİ ALANI olarak işaretlenir
    expect(t.region).toBe(true);
    expect(MAX_OBJECT_SPAN_M).toBe(8);
  });

  it("kompakt küme obje kalır ve ölçüsü metre cinsinden yazılır", () => {
    const fusionGrid = [];
    for (let gy = 0; gy < 30; gy++) {
      for (let gx = 0; gx < 30; gx++) {
        const inBlob = gx >= 10 && gx <= 12 && gy >= 10 && gy <= 12;
        // Gerçek füzyon grid'i gibi: x = (gx + 0.5) / gridRes
        fusionGrid.push({ x: (gx + 0.5) / 30, y: (gy + 0.5) / 30, gx, gy, magnetic: inBlob ? -400 : 0, confidence: 0.7 });
      }
    }
    const dets = buildStructureDetections({
      fusionGrid,
      // Derinlik hücreleri kümenin tamamı için verilir (tepe hücresi hangisi olursa olsun)
      depthResult: {
        depthGrid: [10, 11, 12].flatMap((gx) => [10, 11, 12].map((gy) => ({ gx, gy, depth: 2.4 }))),
      },
      poolSizeM: 30,
      gridRes: 30,
      sensitivityParams: { seedZ: 2.5 },
    });
    expect(dets).toHaveLength(1);
    // 3 hücre × 1 m adım (30 m / 30) = 3 m kenar
    expect(dets[0].widthM).toBeCloseTo(3, 2);
    expect(dets[0].lengthM).toBeCloseTo(3, 2);
    expect(dets[0].region).toBe(false);
    expect(dets[0].depth).toBe(2.4);
  });

  it("metraj çerçevesi (en × boy) eksenleri AYRI ölçer — kare varsayımı yok", () => {
    // 3 hücre × 3 hücre kompakt küme; gridRes 30 → kare çerçevede 3 × 3 m.
    const fusionGrid = [];
    for (let gy = 0; gy < 30; gy++) {
      for (let gx = 0; gx < 30; gx++) {
        const inBlob = gx >= 10 && gx <= 12 && gy >= 10 && gy <= 12;
        fusionGrid.push({ x: (gx + 0.5) / 30, y: (gy + 0.5) / 30, gx, gy, magnetic: inBlob ? -400 : 0, confidence: 0.7 });
      }
    }
    const base = { fusionGrid, poolSizeM: 30, gridRes: 30, sensitivityParams: { seedZ: 2.5 } };
    const square = buildStructureDetections(base)[0];
    expect(square.widthM).toBeCloseTo(3, 2);
    expect(square.lengthM).toBeCloseTo(3, 2);

    // Dikdörtgen saha: 45 × 15 m → aynı küme 1.5× en, 0.5× boy olur.
    const rect = buildStructureDetections({ ...base, frameWidthM: 45, frameLengthM: 15 })[0];
    expect(rect.widthM).toBeCloseTo(4.5, 2);
    expect(rect.lengthM).toBeCloseTo(1.5, 2);
    expect(rect.region).toBe(false);
    // Konum da eksen başına ölçeklenir (havuz merkezli).
    expect(rect.x).toBeCloseTo((11.5 / 30 - 0.5) * 45, 2);
    expect(rect.z).toBeCloseTo((11.5 / 30 - 0.5) * 15, 2);

    // Yalnız en verilirse boy havuz boyutuna düşer (eksik eksen uydurulmaz).
    const partial = buildStructureDetections({ ...base, frameWidthM: 45 })[0];
    expect(partial.widthM).toBeCloseTo(4.5, 2);
    expect(partial.lengthM).toBeCloseTo(3, 2);
  });

  it("dikdörtgen çerçevede uzama oranı metrik okunur (sınıflandırma kaymaz)", () => {
    // Küme 2 hücre en × 6 hücre boy; çerçeve 45 × 15 m (en geniş eksen).
    // Normalize yayılım oranı 5/1 = uzamış görünür, metrik oran 1'e iner:
    // sınıflandırma metrik orana bakar, yoksa dar saha yapay "tünel" üretirdi.
    const fusionGrid = [];
    for (let gy = 0; gy < 30; gy++) {
      for (let gx = 0; gx < 30; gx++) {
        const inBlob = gx >= 10 && gx <= 11 && gy >= 10 && gy <= 15;
        fusionGrid.push({ x: (gx + 0.5) / 30, y: (gy + 0.5) / 30, gx, gy, magnetic: inBlob ? -400 : 0, confidence: 0.7 });
      }
    }
    const det = buildStructureDetections({
      fusionGrid,
      poolSizeM: 30,
      frameWidthM: 45,
      frameLengthM: 15,
      gridRes: 30,
      sensitivityParams: { seedZ: 2.5 },
    })[0];
    // Metrik: en = 1 adım (45/30) + 1 hücre = 3 m; boy = 5 adım (15/30) + 1 = 3 m
    expect(det.widthM).toBeCloseTo(3, 2);
    expect(det.lengthM).toBeCloseTo(3, 2);
    expect(det.region).toBe(false);
  });

  it("derinlik hücresi yoksa derinlik iddia edilmez (depthKnown=false)", () => {
    // MEKÂNSAL TUTARLILIK: obje tek hücre olamaz — komşuları da yükselen bir
    // tepe (gerçek taramada obje birden çok hücre kaplar; kapı bunu ister).
    const fusionGrid = [];
    for (let gx = 0; gx < 30; gx++) {
      const bump = 300 * Math.max(0, 1 - Math.abs(gx - 5) / 4);
      fusionGrid.push({ x: (gx + 0.5) / 30, y: 0.5, gx, gy: 15, magnetic: bump, confidence: 0.6 });
    }
    const dets = buildStructureDetections({
      fusionGrid,
      poolSizeM: 30,
      gridRes: 30,
      sensitivityParams: { seedZ: 1.0 },
    });
    expect(dets).toHaveLength(1);
    expect(dets[0].depthKnown).toBe(false);
  });

  it("simetrik düşük ODA, tek eksende asimetrik düşük TÜNEL, çentikli düşük BOŞLUK", () => {
    // Ölçülen biçim sınıfı sürüyor (gerekçe `clusterSymmetry.SYMMETRY_AXIS_MIN`):
    // ekili sahada simetrik çukur %92–%100, tek yana kayan %73–%82, L %67–%71.
    const build = (lowAt) => {
      const RES = 24;
      const cells = [];
      for (let gy = 0; gy < RES; gy += 1) {
        for (let gx = 0; gx < RES; gx += 1) {
          const { low, depth, wall } = lowAt(gx, gy);
          cells.push({
            x: (gx + 0.5) / RES,
            y: (gy + 0.5) / RES,
            gx,
            gy,
            magnetic: wall ? 900 : low ? 500 - depth : 500,
          });
        }
      }
      const det = buildStructureDetections({
        fusionGrid: cells,
        // Tünel kapısı derinlik ister: tepe hücresi için ölçülmüş derinlik ver.
        depthResult: { depthGrid: cells.map((cell) => ({ gx: cell.gx, gy: cell.gy, depth: 4 })) },
        frameWidthM: 12,
        frameLengthM: 12,
        gridRes: RES,
        sensitivityParams: { seedZ: 1.75 },
      }).sort((a, b) => b.area - a.area)[0];
      return det;
    };
    const box = (x0, x1, y0, y1) => (gx, gy) => ({ low: gx >= x0 && gx <= x1 && gy >= y0 && gy <= y1, depth: 220 });

    // Simetrik: her hücre aynı derinlikte → ADAY oda (`candidateType`), ama
    // düşük alanın kendi simetrisi YAPI kanıtı değildir → çizimde manyetik iz.
    const symmetric = build(box(8, 14, 8, 14));
    expect(symmetric.type).toBe("trace");
    expect(symmetric.candidateType).toBe("chamber");
    expect(symmetric.symmetryReliable).toBe(true);
    expect(symmetric.symmetry).toBeGreaterThanOrEqual(SYMMETRY_AXIS_MIN);
    expect(symmetric.symmetryWhy).toMatch(/simetri/);

    // Tek yana kayan (eğimli) düşük: simetri ölçülür ama DUVAR ÇİFTİ YOK →
    // TÜNEL İDDİA EDİLMEZ (kapı). Eski davranış tünel yazıyordu (0.4.846).
    const ramped = build((gx, gy) => ({
      low: gx >= 8 && gx <= 14 && gy >= 8 && gy <= 14,
      depth: 220 * (0.35 + 0.65 * ((gx - 8) / 6)),
    }));
    expect(ramped.type).toBe("trace");
    expect(ramped.candidateType).toBe("void");
    expect(ramped.tunnelWhy).toContain("tünel değil");
    expect(ramped.symmetryReliable).toBe(true);
    expect(ramped.symmetry).toBeLessThan(SYMMETRY_AXIS_MIN);
    expect(ramped.symmetryAxes.y).toBeGreaterThanOrEqual(0.9);

    // L biçimli (iki eksende asimetrik): oda kanıtı yok → boşluk.
    // Çentikli: yatay kol 7 hücre, dikey kol 3 hücre — her iki eksende de
    // profil aynalanmıyor (köşegen simetrik bir L biçim İDDİA ETMEZ: profili
    // aynalanır, ölçü onu simetrik okur).
    const lshape = build((gx, gy) => ({
      low: (gy >= 8 && gy <= 10 && gx >= 8 && gx <= 14) || (gx >= 8 && gx <= 10 && gy >= 11 && gy <= 13),
      depth: 220,
    }));
    expect(lshape.type).toBe("trace");
    expect(lshape.candidateType).toBe("void");
    expect(lshape.symmetry).toBeLessThan(SYMMETRY_AXIS_MIN);
    // Metal satırında biçim simetrisi iddia edilmez (sınıfı yayılımdan gelir).
    const metalGrid = [];
    for (let gx = 0; gx < 20; gx += 1) {
      metalGrid.push({
        x: (gx + 0.5) / 20,
        y: 0.5,
        gx,
        gy: 10,
        magnetic: 500 + 400 * Math.max(0, 1 - Math.abs(gx - 9) / 4),
      });
    }
    const metal = buildStructureDetections({
      fusionGrid: metalGrid,
      frameWidthM: 12,
      frameLengthM: 12,
      gridRes: 20,
      sensitivityParams: { seedZ: 1.75 },
    })[0];
    expect(metal.type).toBe("metal");
    // 2026-12-12: simetri artık TÜM kümelere ölçer (metal bölge "bina" biçimi
    // kararı bu ölçüyü okur). Ölçü sayı ya da (ızgara yetersizse) null olabilir.
    expect(metal.symmetry === null || Number.isFinite(metal.symmetry)).toBe(true);
  });

  it("tek adaylı sığ şerit TÜNEL DEĞİL — referans turun derinlik dağılımından gelir", () => {
    // Aynı iki duvarlı koridor, ama turun TEK düşük adayı ve yüzeyden sığ:
    // yüzey 2,0 m, şerit 0,3 m. Referans aday listesinden alınsaydı aday
    // kendine eşit olup kapıdan geçerdi; dağılım referansı geçirmez.
    const RES = 24;
    const cells = [];
    for (let gy = 0; gy < RES; gy += 1) {
      for (let gx = 0; gx < RES; gx += 1) {
        const low = gy >= 7 && gy <= 11 && gx >= 4 && gx <= 18;
        const wall = (gy === 6 || gy === 12) && gx >= 4 && gx <= 18;
        cells.push({
          x: (gx + 0.5) / RES,
          y: (gy + 0.5) / RES,
          gx,
          gy,
          magnetic: wall ? 900 : low ? -300 : 500,
        });
      }
    }
    const dets = buildStructureDetections({
      fusionGrid: cells,
      depthResult: {
        depthGrid: cells.map((cell) => {
          const low = cell.gy >= 7 && cell.gy <= 11 && cell.gx >= 4 && cell.gx <= 18;
          return { gx: cell.gx, gy: cell.gy, depth: low ? 0.3 : 2 };
        }),
      },
      frameWidthM: 24,
      frameLengthM: 24,
      gridRes: RES,
      sensitivityParams: { seedZ: 1.75 },
    });
    // Duvar çifti kanıtı VAR; yalnız derinlik kapısı eler.
    expect(dets).toHaveLength(1);
    expect(dets[0].evidence?.tunnelWalls?.ok).toBe(true);
    expect(dets[0].evidence?.tunnelDepth?.ok).toBe(false);
    expect(dets[0].evidence?.tunnelDepth?.referenceM).toBe(2);
    expect(dets[0].type).toBe("trace");
    expect(dets[0].candidateType).toBe("void");
    expect(dets[0].tunnelWhy).toContain("sığ şerit");
  });

  it("zayıf iki duvarlı koridor TÜNEL DEĞİL — duvar bandı tohumu geçmiyor", () => {
    // Duvar 900 nT: yan medyan arka plan+MD üstünde ama bandın medyan hücresi
    // duvar tohumunu (z ≥ 1,75) GEÇMİYOR → kapsam < 0,5. Gerçek kayıtta 5 tünel
    // iddiasının kapsamı 0–0,17 idi (0.4.862).
    const RES = 24;
    const cells = [];
    for (let gy = 0; gy < RES; gy += 1) {
      for (let gx = 0; gx < RES; gx += 1) {
        const low = gy >= 7 && gy <= 11 && gx >= 4 && gx <= 18;
        const wall = (gy === 6 || gy === 12) && gx >= 4 && gx <= 18;
        cells.push({
          x: (gx + 0.5) / RES,
          y: (gy + 0.5) / RES,
          gx,
          gy,
          magnetic: wall ? 900 : low ? -300 : 500,
        });
      }
    }
    const dets = buildStructureDetections({
      fusionGrid: cells,
      depthResult: { depthGrid: cells.map((cell) => ({ gx: cell.gx, gy: cell.gy, depth: 4 })) },
      frameWidthM: 24,
      frameLengthM: 24,
      gridRes: RES,
      sensitivityParams: { seedZ: 1.75 },
    });
    expect(dets.some((det) => det.type === "tunnel")).toBe(false);
    const trace = dets.find((det) => det.type === "trace");
    expect(trace).toBeTruthy();
    expect(trace.candidateType).toBe("tunnel");
    expect(Number(trace.evidence?.tunnelWalls?.coverage)).toBeLessThan(WALL_MIN_COVERAGE);
  });

  it("güçlü iki duvarlı koridor TÜNEL; uç noktalar yazılır", () => {
    const RES = 24;
    const cells = [];
    for (let gy = 0; gy < RES; gy += 1) {
      for (let gx = 0; gx < RES; gx += 1) {
        const low = gy >= 7 && gy <= 11 && gx >= 4 && gx <= 18;
        const wall = (gy === 6 || gy === 12) && gx >= 4 && gx <= 18;
        cells.push({
          x: (gx + 0.5) / RES,
          y: (gy + 0.5) / RES,
          gx,
          gy,
          magnetic: wall ? 1200 : low ? -300 : 500,
        });
      }
    }
    const dets = buildStructureDetections({
      fusionGrid: cells,
      depthResult: { depthGrid: cells.map((cell) => ({ gx: cell.gx, gy: cell.gy, depth: 4 })) },
      frameWidthM: 24,
      frameLengthM: 24,
      gridRes: RES,
      sensitivityParams: { seedZ: 1.75 },
    });
    const tunnel = dets.find((det) => det.type === "tunnel");
    expect(tunnel).toBeTruthy();
    expect(tunnel.evidence?.tunnelWalls?.ok).toBe(true);
    expect(tunnel.evidence?.tunnelDepth?.ok).toBe(true);
    expect(Number.isFinite(tunnel.x0)).toBe(true);
    expect(Number.isFinite(tunnel.x1)).toBe(true);
    expect(Math.abs(tunnel.x1 - tunnel.x0)).toBeGreaterThan(Math.abs(tunnel.z1 - tunnel.z0));
  });

  it("karıştırılmış alan yapı iddia etmez (mekânsal tutarlılık kapısı)", () => {
    // GERÇEKÇİ fikstür: sürekli gürültü + yumuşak düşük bölge (iki değerli
    // fikstür yanıltıyordu: aynı değerler karışınca komşuya düşüp YAPAY
    // tutarlılık üretiyor — sınır `MIN_CLUSTER_COHESION` yorumunda yazılı).
    const RES = 40;
    const coherent = [];
    for (let gy = 0; gy < RES; gy += 1) {
      for (let gx = 0; gx < RES; gx += 1) {
        const noise = ((((gx * 73 + gy * 151 + gx * gy * 7) % 181) + 181) % 181) / 181 - 0.5;
        const dip = -300 * Math.max(0, 1 - Math.hypot(gx - 20, gy - 20) / 3.5);
        coherent.push({
          x: (gx + 0.5) / RES,
          y: (gy + 0.5) / RES,
          gx,
          gy,
          magnetic: 500 + noise * 90 + dip,
        });
      }
    }
    const opts = { frameWidthM: 12, frameLengthM: 12, gridRes: RES, sensitivityParams: { seedZ: 2.5 } };
    const real = buildStructureDetections({ fusionGrid: coherent, ...opts });
    expect(real.length).toBeGreaterThan(0);

    // Aynı değerler, aynı hücreler — yalnız YERLERİ karıştırılmış (kontrol).
    const values = coherent.map((c) => c.magnetic);
    let seed = 20261106;
    for (let i = values.length - 1; i > 0; i -= 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const j = seed % (i + 1);
      const tmp = values[i];
      values[i] = values[j];
      values[j] = tmp;
    }
    const shuffledGrid = coherent.map((c, i) => ({ ...c, magnetic: values[i] }));
    const control = buildStructureDetections({ fusionGrid: shuffledGrid, ...opts });
    expect(control.length).toBeLessThan(real.length);
  });

  it("pozitif küme metal olarak sınıflanır ve budanmadan çıkar", () => {
    // Tek hücre istatistiksel anomali olamaz (σ=0) — arka plan gürültüsü ekle
    const fusionGrid = [];
    for (let gx = 0; gx < 10; gx++) {
      fusionGrid.push({
        x: gx / 9,
        y: 0.5,
        gx,
        gy: 5,
        // Komşuları da yükselen tepe — tek hücrelik sıçrama artık iddia
        // edilmiyor (`MIN_CLUSTER_COHESION`).
        magnetic: 500 * Math.max(0, 1 - Math.abs(gx - 5) / 3),
        confidence: 0.6,
      });
    }
    const dets = buildStructureDetections({
      fusionGrid,
      poolSizeM: 30,
      gridRes: 10,
      sensitivityParams: { seedZ: 1.0 },
    });
    expect(dets).toHaveLength(1);
    expect(dets[0].type).toBe("metal");
  });
});
describe("interiorDepthBand — izin kendi hücre aralığı", () => {
  it("en az iki hücre ve sıfırdan büyük aralık ister", () => {
    expect(interiorDepthBand([])).toBeNull();
    expect(interiorDepthBand([4])).toBeNull();
    expect(interiorDepthBand([4, 4, 4])).toBeNull();
    expect(interiorDepthBand(["yok", null])).toBeNull();
    expect(interiorDepthBand([6, 4, 5])).toEqual({ fromM: 4, toM: 6, medM: 5, cells: 3 });
    // Çift sayıda medyan ortalamadır.
    expect(interiorDepthBand([2, 4, 6, 8]).medM).toBe(5);
  });

  it("İZ tespiti iç derinlik taşır ve sahne yerleşimi bandın ortasına iner", () => {
    const RES = 24;
    const cells = [];
    for (let gy = 0; gy < RES; gy += 1) {
      for (let gx = 0; gx < RES; gx += 1) {
        const low = gy >= 7 && gy <= 11 && gx >= 6 && gx <= 16;
        cells.push({
          x: (gx + 0.5) / RES,
          y: (gy + 0.5) / RES,
          gx,
          gy,
          magnetic: low ? -300 : 500,
        });
      }
    }
    // Kümenin KENDİ hücrelerinde 1–3 m arası derinlik; arka plan 8 m.
    const depthGrid = cells.map((cell) => {
      const low = cell.gy >= 7 && cell.gy <= 11 && cell.gx >= 6 && cell.gx <= 16;
      return { gx: cell.gx, gy: cell.gy, depth: low ? 1 + (cell.gy - 7) * 0.5 : 8 };
    });
    const dets = buildStructureDetections({
      fusionGrid: cells,
      depthResult: { depthGrid },
      frameWidthM: 24,
      frameLengthM: 24,
      gridRes: RES,
      sensitivityParams: { seedZ: 1.75 },
    });
    const trace = dets.find((det) => det.type === "trace");
    expect(trace).toBeTruthy();
    expect(trace.interiorDepth).toBeTruthy();
    expect(trace.interiorDepth.fromM).toBe(1);
    expect(trace.interiorDepth.toM).toBe(3);
    expect(trace.interiorDepth.medM).toBe(2);
    // Yerleşim/`depth` DEĞİŞMEDİ: TEPE hücresinin değeri (1 m) korunur —
    // sinyal→derinlik davranışı ve derinlik kapıları aynı kalır.
    expect(trace.depth).toBe(1);
    expect(trace.y).toBe(-1);
  });
});

describe("claimsAreaCells (kanıt kütlesi)", () => {
  it("ayak izlerini toplar, ölçüsüz kaydı saymaz", async () => {
    expect(claimsAreaCells([{ area: 3 }, { area: 1 }, { area: 0 }])).toBe(4);
    expect(claimsAreaCells([])).toBe(0);
    expect(claimsAreaCells(null)).toBe(0);
    expect(claimsAreaCells([{ area: null }, { area: -2 }, { area: 2 }])).toBe(2);
  });
});
