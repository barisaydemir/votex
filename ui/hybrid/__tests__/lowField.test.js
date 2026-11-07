import { describe, expect, it } from "vitest";
import {
  LOW_FIELD_K,
  LOW_FIELD_RGB,
  isLowFieldValue,
  lowFieldSummary,
} from "../lowField.js";

/**
 * ÖLÇÜLEN DÜŞÜK ALAN — eşik ve mavi taranacak hücre sayısı.
 *
 * Kural YENİ DEĞİLDİR: eşik, düşük tohumlamasının sağlam ölçeğinden
 * (medyan + 1,4826·MAD) ve aynı σ varsayılanından (1,75) gelir. Burada ölçülen:
 * eşiğin doğru hesaplandığı, ölçek yokken eşik UYDURULMADIĞI ve sayıların
 * `null` durumunda sıfıra kaymadığı.
 */
describe("lowFieldSummary", () => {
  it("boş hücrede ölçüm YOK der (eşik uydurmaz)", () => {
    const out = lowFieldSummary([]);
    expect(out).toMatchObject({
      measured: false,
      cells: 0,
      total: 0,
      share: null,
      threshold: null,
      median: null,
      sigma: null,
    });
  });

  it("tek değerli (sabit) veride ölçek yok → eşik ve mavi hücre yok", () => {
    // MAD 0, IQR de 0: veri gerçekten sabit. "Hepsi düşük" gibi uydurma bir
    // görünüm çizilmemeli.
    const cells = Array.from({ length: 9 }, () => ({ magnetic: 300 }));
    const out = lowFieldSummary(cells);
    expect(out.measured).toBe(false);
    expect(out.threshold).toBeNull();
    expect(out.cells).toBe(0);
    expect(out.median).toBe(300);
  });

  it("medyan + 1,4826·MAD eşiğinin altındaki hücreleri sayar", () => {
    // ÖLÇÜLDÜ (gerçek kayıt 145804-380): medyan 439,8 · sağlam σ 164,5 →
    // eşik ≈ 152 nT. Aynı dağılımdan türetilmiş örnek burada.
    const values = [300, 340, 280, 310, 260, 330, 290, 350, 270, 320, 900, 20, 25];
    const out = lowFieldSummary(values.map((magnetic) => ({ magnetic })));
    expect(out.measured).toBe(true);
    expect(out.sigma).toBeGreaterThan(0);
    expect(out.threshold).toBeCloseTo(out.median - LOW_FIELD_K * out.sigma, 9);
    const manual = values.filter((v) => v <= out.threshold).length;
    expect(manual).toBeGreaterThan(0);
    expect(out.cells).toBe(manual);
    expect(out.total).toBe(values.length);
    expect(out.share).toBeCloseTo(manual / values.length, 9);
  });

  it("k girdisi eşiği ve sayıyı değiştirir (varsayılan 1,75)", () => {
    const values = [300, 340, 280, 310, 260, 330, 290, 350, 270, 120, 900];
    const cells = values.map((magnetic) => ({ magnetic }));
    const loose = lowFieldSummary(cells, { k: 0.5 });
    const strict = lowFieldSummary(cells, { k: 3 });
    expect(loose.threshold).toBeGreaterThan(strict.threshold);
    expect(loose.cells).toBeGreaterThanOrEqual(strict.cells);
    expect(loose.k).toBe(0.5);
    // Bozuk k → varsayılana düşer (uydurma eşik yok).
    expect(lowFieldSummary(cells, { k: 0 }).k).toBe(LOW_FIELD_K);
    expect(lowFieldSummary(cells, { k: Number.NaN }).k).toBe(LOW_FIELD_K);
  });

  it("değeri `nT` alanından da okur, okunamayan hücreyi saymaz", () => {
    // Karışık biçim: eski çağrılar `nT` yazar; 0'a düşüp ölçeği bozmamalı.
    const out = lowFieldSummary([
      { nT: 300 }, { nT: 303 }, { nT: 296 }, { nT: 300 }, { nT: 305 }, { nT: 20 },
      { magnetic: null }, { magnetic: "abc" },
    ]);
    expect(out.total).toBe(6);
    expect(out.measured).toBe(true);
    expect(out.cells).toBe(1); // yalnız 20 nT eşiğin altında
  });

  it("mavi ton rampanın üretemediği bir azur mavisidir", () => {
    expect(LOW_FIELD_RGB).toHaveLength(3);
    for (const channel of LOW_FIELD_RGB) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    // Manyetik rampanın negatif tarafında G kanalı 0.2'yi GEÇMEZ; alan rengi
    // geçer ki göz ayırt etsin.
    expect(LOW_FIELD_RGB[1]).toBeGreaterThan(0.2);
  });
});

describe("isLowFieldValue", () => {
  it("eşik verilmezse hiçbir hücre 'düşük' sayılmaz (Number(null)=0 tuzağı)", () => {
    expect(isLowFieldValue(0, null)).toBe(false);
    expect(isLowFieldValue(0, undefined)).toBe(false);
    expect(isLowFieldValue(-5, Number.NaN)).toBe(false);
  });

  it("eşiğin altını/eşitini sayar", () => {
    expect(isLowFieldValue(100, 100)).toBe(true);
    expect(isLowFieldValue(99, 100)).toBe(true);
    expect(isLowFieldValue(101, 100)).toBe(false);
  });
});
