import { describe, it, expect } from "vitest";
import {
  calculateSensitivityParameters,
  filterDetectionsBySensitivity,
  tieredStructureSets,
  sensitivityPercentForMinConfidence,
  tierDetection,
  summarizeTiers,
  detectionScore,
  measuredTier,
  measuredTierEvidence,
  measuredStrengthScore,
  STRENGTH_CEILING,
} from "../sensitivity.js";
import spec from "../../../shared/sensitivity.json";

describe("sensitivity.js — Yapı Hassasiyeti Birim Testleri", () => {
  it("ÖLÇÜLEN düşük bölge ayak iziyle ONAYLI olur (görüntü-piksel alanı ölçeği değil)", () => {
    const params = calculateSensitivityParameters(50);
    // 0,13 m'lik nokta ızgarasında gerçek bir boşluk (17 hücre ≈ 0,65 × 0,92 m):
    // z < confirmedZ ve alan < minArea (133) — eski kurala göre "gürültü".
    const region = { type: "void", zScore: 1.81, area: 17, confidence: 0.5, measuredRegion: true };
    expect(tierDetection(region, params)).toBe("confirmed");
    // Aynı satır işaretsizse eski davranış korunur (kanıt yok → kademe düşer).
    expect(tierDetection({ ...region, measuredRegion: false }, params)).toBe("noise");
    // Metal satırları bu kapıdan geçmez (işaret onlara yazılmaz).
    expect(tierDetection({ type: "metal", zScore: 1.2, area: 2, confidence: 0.5 }, params)).toBe("noise");
  });

  it("0% hassasiyet için katı eşikleri doğru hesaplar", () => {
    const p = calculateSensitivityParameters(0);
    expect(p.matchThreshold).toBe(0.15);
    expect(p.minArea).toBe(250);
    expect(p.minConfidence).toBe(0.8);
    expect(p.seedZ).toBe(2.5);
    expect(p.label).toContain("Katı");
  });

  it("50% (Dengeli) hassasiyet için varsayılan eşikleri hesaplar", () => {
    const p = calculateSensitivityParameters(50);
    expect(p.matchThreshold).toBeCloseTo(0.375, 2);
    expect(p.minArea).toBe(133);
    expect(p.minConfidence).toBe(0.48);
    expect(p.seedZ).toBeCloseTo(1.75, 3);
    expect(p.label).toContain("Dengeli");
  });

  it("100% hassasiyet için detaylı eşikleri hesaplar", () => {
    const p = calculateSensitivityParameters(100);
    expect(p.matchThreshold).toBe(0.6);
    expect(p.minArea).toBe(15);
    expect(p.minConfidence).toBe(0.15);
    expect(p.seedZ).toBe(1.0);
    expect(p.label).toContain("Maksimum");
  });

  it("ONAYLI kademe eşikleri sabittir (confirmedZ / confirmedConf)", () => {
    const p = calculateSensitivityParameters(0);
    expect(p.confirmedZ).toBe(spec.confirmed.z);
    expect(p.confirmedConf).toBe(spec.confirmed.confidence);
  });

  it("anomalileri minArea ve minConfidence kriterlerine göre süzer", () => {
    const sampleAnomalies = [
      { id: 1, area: 300, confidence: 0.85 },
      { id: 2, area: 100, confidence: 0.5 },
      { id: 3, area: 10, confidence: 0.2 },
    ];

    // %0 hassasiyette minArea=250, minConf=0.80 -> Sadece 1. eleman geçmeli
    const strict = filterDetectionsBySensitivity(sampleAnomalies, 0);
    expect(strict).toHaveLength(1);
    expect(strict[0].id).toBe(1);

    // %100 hassasiyette minArea=15, minConf=0.15 -> 1 ve 2 geçmeli (3. elemanın alanı 10 < 15)
    const maxDet = filterDetectionsBySensitivity(sampleAnomalies, 100);
    expect(maxDet).toHaveLength(2);
    expect(maxDet.map((a) => a.id)).toEqual([1, 2]);
  });

  it("YÜKSEK ORANLI (z-skor) tespit ONAYLI olur ve %0'da bile silinmez", () => {
    // Düşük güvenli ama güçlü manyetik anomali — amaç: yüksek oranlılar açığa çıksın
    const strongWeak = [{ id: "guclu", zScore: 2.4, confidence: 0.2, area: 4 }];
    const p = calculateSensitivityParameters(0);
    expect(tierDetection(strongWeak[0], p)).toBe("confirmed");

    const kept = filterDetectionsBySensitivity(strongWeak, 0);
    expect(kept).toHaveLength(1);
    expect(kept[0].tier).toBe("confirmed");
  });

  it("güveni yüksek tespit de ONAYLI olur (confirmedConf)", () => {
    const det = { id: "guvenli", confidence: 0.9, area: 2 };
    expect(tierDetection(det, calculateSensitivityParameters(0))).toBe("confirmed");
  });

  it("ADAY kademe eşiği, GÜRÜLTÜ dışarıda kalır", () => {
    const p = calculateSensitivityParameters(50); // minConf 0.48, minArea 133
    expect(tierDetection({ confidence: 0.5, area: 200 }, p)).toBe("candidate");
    expect(tierDetection({ confidence: 0.3, area: 200 }, p)).toBe("noise");
    expect(tierDetection({ confidence: 0.5, area: 50 }, p)).toBe("noise");
  });

  it("ÖLÇÜLÜ satır: sinyal gücü + güven ORTALAMASI kademeyi belirler", () => {
    const p50 = calculateSensitivityParameters(50); // minConf 0.48 · confirmedConf 0.75
    // Tek kanal: puan kanalın kendisi (ortalamada 0 diye ikinci kanal uydurulmaz)
    expect(measuredTier({ confidence: 0.5 }, p50)).toBe("candidate");
    expect(measuredTier({ signal: 0.3 }, p50)).toBe("noise");
    // İki kanal: ortalaması — (0.5 + 0.3) / 2 = 0.4 → zayıf
    expect(measuredTier({ confidence: 0.5, signal: 0.3 }, p50)).toBe("noise");
    // (0.6 + 0.5) / 2 = 0.55 → orta; (0.6 + 0.9) / 2 = 0.75 → güçlü (sınır dahil)
    expect(measuredTier({ confidence: 0.6, signal: 0.5 }, p50)).toBe("candidate");
    expect(measuredTier({ confidence: 0.6, signal: 0.9 }, p50)).toBe("confirmed");
    // 0–100 ölçeğinde gelmiş güven de aynı ölçüye iner
    expect(measuredTier({ confidence: 78 }, p50)).toBe("confirmed");
  });

  it("ölçülmemiş kanal 0 SAYILMAZ — ortalamayı aşağı çekmez", () => {
    const p50 = calculateSensitivityParameters(50);
    // Ölçüldü: güveni 0.9 olan oda, genliği okunmadığı için ortalamada 0 ile
    // birleşip "zayıf" çıkıyordu — ölçüm yokluğu ölçüm değildir.
    expect(measuredTier({ confidence: 0.9, signal: null }, p50)).toBe("confirmed");
    expect(measuredTier({ confidence: 0.9, signal: undefined }, p50)).toBe("confirmed");
    expect(measuredTier({ confidence: 0.9, signal: "" }, p50)).toBe("confirmed");
    // Gerçekten ÖLÇÜLMÜŞ 0 ise kanaldır (yoklukla karıştırılmaz): ortalamayı
    // aşağı çeker — (0.9 + 0) / 2 = 0.45 < 0.48 → zayıf.
    expect(measuredTier({ confidence: 0.9, signal: 0 }, p50)).toBe("noise");
  });

  it("kanıt yoksa karar VERİLMEZ (null) — çağıran yer orta sayar", () => {
    const p50 = calculateSensitivityParameters(50);
    expect(measuredTier({}, p50)).toBeNull();
    expect(measuredTier({ signal: null }, p50)).toBeNull();
    expect(measuredTier(undefined, p50)).toBeNull();
  });

  it("kademe KANITI kanalı, ortalamayı ve GEÇİLEN eşiği söyler (kart \"Neden\" satırı)", () => {
    const p50 = calculateSensitivityParameters(50);
    // İki kanal: ortalama (0.9 + 0.6) / 2 = 0.75 → ONAYLI sınırı tam üstünde.
    const strong = measuredTierEvidence({ confidence: 0.9, signal: 0.6 }, p50);
    expect(strong.tier).toBe("confirmed");
    expect(strong.score).toBeCloseTo(0.75, 9);
    expect(strong.channels).toEqual([
      { key: "confidence", value: 0.9 },
      { key: "signal", value: 0.6 },
    ]);
    expect(strong.boundary).toEqual({ key: "confirmed", threshold: 0.75, crossed: true });

    // Tek kanal: puan odur (ölçülmemiş kanal 0 sayılıp ortalamayı çekmez).
    const single = measuredTierEvidence({ signal: 0.6 }, p50);
    expect(single.tier).toBe("candidate");
    expect(single.score).toBeCloseTo(0.6, 9);
    expect(single.channels).toEqual([{ key: "signal", value: 0.6 }]);

    // Geçilemeyen sınır da bildirilir: operatör "hangi eşiğin altında kaldı" görür.
    const weak = measuredTierEvidence({ confidence: 0.3 }, p50);
    expect(weak.tier).toBe("noise");
    expect(weak.boundary).toEqual({ key: "candidate", threshold: 0.48, crossed: false });
  });

  it("kanıt nesnesi `measuredTier` ile AYNI kararı verir (tek kaynak)", () => {
    // Kart gerekçesi ile satırın kademesi çakışamaz: ikisi aynı fonksiyondan.
    const p50 = calculateSensitivityParameters(50);
    const cases = [{ confidence: 0.9 }, { confidence: 0.3 }, { confidence: 0.6, signal: 0.4 }, {}, { signal: 1.2 }];
    for (const evidence of cases) {
      expect(measuredTierEvidence(evidence, p50).tier).toBe(measuredTier(evidence, p50));
    }
  });

  it("kanıt yokluğunda eşik/kanal UYDURULMAZ", () => {
    const none = measuredTierEvidence({}, calculateSensitivityParameters(50));
    expect(none).toEqual({ tier: null, score: null, channels: [], boundary: null });
    expect(measuredTierEvidence({ confidence: null, signal: "" }, calculateSensitivityParameters(50)).boundary).toBeNull();
  });

  it("hassasiyet çubuğu kanıtın eşiğini de kaydırır (hangi sınır yazılacak)", () => {
    const evidence = { confidence: 0.6 };
    const strict = measuredTierEvidence(evidence, calculateSensitivityParameters(0));
    const loose = measuredTierEvidence(evidence, calculateSensitivityParameters(50));
    expect(strict.tier).toBe("noise");
    expect(strict.boundary).toEqual({ key: "candidate", threshold: 0.8, crossed: false });
    expect(loose.tier).toBe("candidate");
    expect(loose.boundary).toEqual({ key: "candidate", threshold: 0.48, crossed: true });
    // ONAYLI sınırı çubuktan MUAF: hem kararı hem yazılan eşik sabit kalır.
    expect(measuredTierEvidence({ confidence: 0.9 }, calculateSensitivityParameters(0)).boundary).toEqual({
      key: "confirmed",
      threshold: 0.75,
      crossed: true,
    });
  });

  it("hassasiyet çubuğu ölçülü satırları da süzer (orta ↔ zayıf sınırı)", () => {
    const evidence = { confidence: 0.5 }; // 0.5: ONAYLI eşiğinin altında
    expect(measuredTier(evidence, calculateSensitivityParameters(0))).toBe("noise");
    expect(measuredTier(evidence, calculateSensitivityParameters(50))).toBe("candidate");
    expect(measuredTier(evidence, calculateSensitivityParameters(100))).toBe("candidate");
    // ONAYLI sınırı çubuktan MUAF: %0'da bile güçlü kalır (füzyon kuralıyla aynı)
    expect(measuredTier({ confidence: 0.9 }, calculateSensitivityParameters(0))).toBe("confirmed");
    // Çubuk yoksa (varsayılan) karar %50 eşikleriyle verilir
    expect(measuredTier(evidence)).toBe("candidate");
  });

  it("ÖLÇÜLEN şiddetin 0–1 tavanı `confirmedZ`den gelir (gerçek veri ölçümü)", () => {
    const p50 = calculateSensitivityParameters(50);
    // Tavan = ONAYLI z eşiği (2.0): bölge ortalaması hücre tepesinden küçüktür.
    expect(measuredStrengthScore(2, p50)).toBe(1);
    expect(measuredStrengthScore(1.2, p50)).toBeCloseTo(0.6, 6);
    expect(measuredStrengthScore(0.5, p50)).toBeCloseTo(0.25, 6);
    expect(measuredStrengthScore(-1.2, p50)).toBeCloseTo(0.6, 6); // işaret önemsiz
    expect(measuredStrengthScore(null, p50)).toBeNull(); // ölçüm yok → uydurma yok
    expect(measuredStrengthScore(undefined, p50)).toBeNull();
    expect(measuredStrengthScore("", p50)).toBeNull();
    // Tavan sabit bir çarpan DEĞİL: eşik kaynağından okunur.
    expect(measuredStrengthScore(1, { ...p50, confirmedZ: 1 })).toBe(1);
    expect(measuredStrengthScore(1.2)).toBeCloseTo(0.6, 6); // params verilmezse %50
  });

  it("gerçek örneklerde 'hepsi zayıf' yığılması olmaz (ölçüldü: /4 yığıyordu)", () => {
    // Gerçek CSV örneklerinde ölçülen şiddet aralığı: 0.79–2.95 (medyan 1.23–1.66).
    const real = [0.79, 0.92, 1.14, 1.23, 1.36, 1.66, 1.78, 2.95];
    for (const pct of [50, 65]) {
      const params = calculateSensitivityParameters(pct);
      const tiers = real.map((s) => measuredTier({ signal: measuredStrengthScore(s, params) }, params));
      // Ne yığılma ne de "hiç güçlü yok": en az iki kova dolu ve hepsi tek kovada değil.
      const buckets = new Set(tiers);
      expect(buckets.size).toBeGreaterThanOrEqual(2);
      expect(tiers.filter((t) => t === "noise").length).toBeLessThan(real.length);
      expect(tiers.filter((t) => t === "candidate")).not.toHaveLength(0);
      expect(tiers.filter((t) => t === "confirmed")).not.toHaveLength(0);
    }
    // %50'de zayıf da dolu (ölçüldü: 2 zayıf / 3 orta / 3 güçlü).
    const p50 = calculateSensitivityParameters(50);
    const at50 = real.map((s) => measuredTier({ signal: measuredStrengthScore(s, p50) }, p50));
    expect(at50.filter((t) => t === "noise")).toHaveLength(2);
    // En güçlü gerçek satır güçlü kovaya da ulaşır (tavan yüksek değil).
    expect(measuredTier({ signal: measuredStrengthScore(2.95, calculateSensitivityParameters(65)) }, calculateSensitivityParameters(65))).toBe("confirmed");
  });

  it("şiddet→0–1 tavanı TEK kaynaktır (detectionScore ile aynı sayı)", () => {
    expect(STRENGTH_CEILING).toBe(4);
    // Aynı kural iki yerde okunur: z=4 tepede doyar, altında doğrusal.
    expect(detectionScore({ zScore: STRENGTH_CEILING, confidence: 1 })).toBeCloseTo(1, 6);
    expect(detectionScore({ zScore: STRENGTH_CEILING * 2, confidence: 1 })).toBeCloseTo(1, 6);
  });

  it("summarizeTiers kademe kırılımını verir", () => {
    const list = [
      { id: 1, zScore: 2.2, confidence: 0.3 }, // confirmed
      { id: 2, confidence: 0.6, area: 200 }, // candidate
      { id: 3, confidence: 0.2, area: 5 }, // noise
    ];
    const t = summarizeTiers(list, 50);
    expect(t).toEqual({ confirmed: 1, candidate: 1, noise: 1, kept: 2 });
  });

  it("detectionScore yüksek oranlıyı üstte tutar", () => {
    const strong = detectionScore({ zScore: 3.5, confidence: 0.5 });
    const weak = detectionScore({ zScore: 0.5, confidence: 0.5 });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(1);
    expect(weak).toBeGreaterThanOrEqual(0);
  });

  it("min güven → hassasiyet yüzdesi ters eşlemesi 5'lik adıma yuvarlanır", () => {
    expect(sensitivityPercentForMinConfidence(0.8)).toBe(0);
    expect(sensitivityPercentForMinConfidence(0.15)).toBe(100);
    expect(sensitivityPercentForMinConfidence(0.45)).toBe(55);
  });

  it("birleşik panel yapılarını (confidence alanı) hassasiyete göre süzer", () => {
    const structures = [
      { type: "metal", confidence: 0.85, size: 1.5 },
      { type: "chamber", confidence: 0.45, size: 3 },
      { type: "void", confidence: 0.2, size: 2 },
    ];
    // %0 → min güven 0.80: yalnız güçlü metal (0.85 aynı zamanda ONAYLI)
    expect(filterDetectionsBySensitivity(structures, 0)).toHaveLength(1);
    // %65 → min güven 0.38: metal + oda
    expect(filterDetectionsBySensitivity(structures, 65)).toHaveLength(2);
    // %100 → min güven 0.15: tümü
    expect(filterDetectionsBySensitivity(structures, 100)).toHaveLength(3);
  });

  it("hassasiyet yüzdesi → min güven → yüzdesi tur güvenilirliği", () => {
    for (const pct of [0, 15, 35, 50, 55, 65, 85, 100]) {
      const { minConfidence } = calculateSensitivityParameters(pct);
      expect(sensitivityPercentForMinConfidence(minConfidence)).toBe(pct);
    }
  });

  it("sahne (tiered) ve panel (kept) AYNI tespit nesnelerini paylaşır", () => {
    const detections = [
      { type: "chamber", confidence: 0.9, zScore: 4, area: 400 },
      { type: "metal", confidence: 0.3, zScore: 1, area: 20 },
    ];
    const { tiered, kept } = tieredStructureSets(detections, 50);
    expect(tiered).toHaveLength(2);
    // Kesim süzgeci: gürültü listede yok, ama sahne listesinde var.
    expect(kept.length).toBeLessThan(tiered.length);
    for (const s of kept) {
      expect(tiered).toContain(s); // referans paylaşımı — odak anahtarı
    }
    // filterDetectionsBySensitivity aynı kesimi verir (tek ölçüt)
    const filtered = filterDetectionsBySensitivity(detections, 50);
    expect(filtered.map((s) => s.type)).toEqual(kept.map((s) => s.type));
  });

  it("paylaşılan sensitivity.json golden vektörleriyle eşleşir (JS/Rust paritesi)", () => {
    expect(spec.golden.length).toBeGreaterThan(0);
    for (const g of spec.golden) {
      const p = calculateSensitivityParameters(g.percent);
      expect(Math.abs(p.matchThreshold - g.match_threshold)).toBeLessThanOrEqual(0.001);
      expect(p.minArea).toBe(g.min_area);
      expect(Math.abs(p.minConfidence - g.min_confidence)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(p.seedZ - g.seed_z)).toBeLessThanOrEqual(0.001);
    }
  });
});
