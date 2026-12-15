/**
 * analysisBudget.test.js — duyarlı analiz bütçesi sözleşmesi.
 *
 * Bütçe yalnız ZAMAN aralığını değil, ölçülen analiz MALİYETİNİ de okur:
 * pahalı tur sonraki analizi seyreltir, seçilen aralığın altına inmez ve
 * maliyet yoksa davranış tamamen eskisidir.
 */
import { describe, expect, it } from "vitest";

import {
  ANALYSIS_BUDGET_MAX_INTERVAL_MS,
  ANALYSIS_BUDGET_SHARE,
  analysisBudgetInterval,
  analysisBudgetText,
} from "../analysisBudget.js";
import { AUTO_ANALYZE_INTERVAL_CHOICES } from "../liveAnalysis.js";

describe("analysisBudget — duyarlı analiz bütçesi", () => {
  it("maliyet yoksa seçilen aralık AYNEN kalır (davranış değişmez)", () => {
    for (const selected of AUTO_ANALYZE_INTERVAL_CHOICES) {
      const budget = analysisBudgetInterval({ selectedMs: selected });
      expect(budget.intervalMs).toBe(selected);
      expect(budget.stretched).toBe(false);
      expect(budget.costMs).toBeNull();
      expect(budget.requiredMs).toBeNull();
    }
    expect(analysisBudgetInterval().intervalMs).toBe(2500);
  });

  it("seçilen aralık maliyeti zaten karşılıyorsa UZATILMAZ", () => {
    // 20 ms / %5 = 400 ms — 1 s seçimini karşılar.
    const budget = analysisBudgetInterval({ selectedMs: 1000, costMs: 20 });
    expect(budget.requiredMs).toBe(400);
    expect(budget.intervalMs).toBe(1000);
    expect(budget.stretched).toBe(false);
  });

  it("pahalı analiz (84 ms) 1 s seçimini bütçeye göre uzatır", () => {
    const budget = analysisBudgetInterval({ selectedMs: 1000, costMs: 84 });
    expect(ANALYSIS_BUDGET_SHARE).toBe(0.05);
    expect(budget.requiredMs).toBe(1680);
    expect(budget.intervalMs).toBe(1680);
    expect(budget.stretched).toBe(true);
    expect(analysisBudgetText(budget)).toContain("1,68 s aralık");
    expect(analysisBudgetText(budget)).toContain("seçilen 1 s uzatıldı");
  });

  it("seçilen 2,5 s ve 5 s maliyetle UZAMAZ (bütçe zaten geniş)", () => {
    for (const selected of [2500, 5000]) {
      const budget = analysisBudgetInterval({ selectedMs: selected, costMs: 84 });
      expect(budget.intervalMs).toBe(selected);
      expect(budget.stretched).toBe(false);
      expect(analysisBudgetText(budget)).toContain("seçilen yeterli");
    }
  });

  it("seçilenin ALTINA inmez (küçük maliyet aralığı kısaltmaz)", () => {
    const budget = analysisBudgetInterval({ selectedMs: 2500, costMs: 1 });
    expect(budget.intervalMs).toBe(2500);
    expect(budget.stretched).toBe(false);
  });

  it("bütçe üst sınırı aşmaz; bozuk oran/maliyet NaN üretmez", () => {
    const huge = analysisBudgetInterval({ selectedMs: 1000, costMs: 10_000 });
    expect(huge.intervalMs).toBe(ANALYSIS_BUDGET_MAX_INTERVAL_MS);
    const broken = analysisBudgetInterval({
      selectedMs: 2500,
      costMs: 84,
      share: 2,
      maxMs: 1,
    });
    expect(broken.share).toBe(ANALYSIS_BUDGET_SHARE);
    expect(broken.maxMs).toBe(2500);
    expect(broken.intervalMs).toBe(2500);
    const none = analysisBudgetInterval({ selectedMs: 1000, costMs: "yok" });
    expect(none.intervalMs).toBe(1000);
    expect(none.costMs).toBeNull();
  });

  it("seçenek listesi bütçe hesabının girdisidir (tek liste)", () => {
    expect(AUTO_ANALYZE_INTERVAL_CHOICES).toEqual([1000, 2500, 5000]);
    expect(analysisBudgetText(null)).toContain("ölçüm yok");
  });
});
