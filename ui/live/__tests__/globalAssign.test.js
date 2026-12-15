import { describe, it, expect } from "vitest";

import { assignGlobal, MATCH_BONUS } from "../globalAssign.js";

describe("globalAssign — küresel veri ilişkilendirme", () => {
  it("açgözlünün kaçırdığı ikinci çifti bulur (en çok eşleşme önce)", () => {
    // Açgözlü: D1 en iyi A'yı seçer, D2 boşta kalır (1 çift). Küresel:
    // D1→B, D2→A (2 çift) — aynı kapı, daha çok eşleşme.
    const gains = [
      [0.6, 0.3], // D1: A, B
      [0.9, 0], // D2: yalnız A
    ];
    const pairs = assignGlobal(gains);
    expect(pairs).toEqual([
      { row: 0, col: 1, score: 0.3 },
      { row: 1, col: 0, score: 0.9 },
    ]);
  });

  it("eşleşme sayısı açgözlüden AZ OLAMAZ (bonus örtüşmeden büyük)", () => {
    expect(MATCH_BONUS).toBeGreaterThan(1e6);
    const gains = [
      [0.9, 0.9],
      [0.8, 0.1],
    ];
    const pairs = assignGlobal(gains);
    expect(pairs).toHaveLength(2);
    // Toplam örtüşme en büyük: ters eşleşme 0,9 + 0,8 = 1,7 > çapraz 0,9 + 0,1.
    const total = pairs.reduce((sum, pair) => sum + pair.score, 0);
    expect(total).toBeCloseTo(1.7, 6);
    expect(pairs.map((pair) => [pair.row, pair.col])).toEqual([[0, 1], [1, 0]]);
  });

  it("sıfır/negatif örtüşme kenar DEĞİLDİR (kapı aynı: > 0)", () => {
    expect(assignGlobal([[0, 0], [0, 0]])).toEqual([]);
    expect(assignGlobal([[0, -1], [0, 0]])).toEqual([]);
    expect(assignGlobal([])).toEqual([]);
    expect(assignGlobal([[], []])).toEqual([]);
    // Eşik: yalnız 0,5'ten büyük kenarlar.
    const gated = assignGlobal([[0.4, 0.6, 0.7]], { minGain: 0.5 });
    expect(gated).toEqual([{ row: 0, col: 2, score: 0.7 }]);
  });

  it("dikdörtgen girdide (tespit > satır) satır/sütun eşlemesini korur", () => {
    // 3 tespit × 2 satır: en çok 2 çift kurulur; 3. tespit boşta kalır.
    const gains = [
      [0.2, 0.9],
      [0.8, 0],
      [0, 0.7],
    ];
    const pairs = assignGlobal(gains);
    expect(pairs).toEqual([
      { row: 0, col: 1, score: 0.9 },
      { row: 1, col: 0, score: 0.8 },
    ]);
  });

  it("eşitliklerde indeks küçük olan seçilir (deterministik)", () => {
    const gains = [
      [0.5, 0.5],
      [0.5, 0.5],
    ];
    const first = assignGlobal(gains);
    const again = assignGlobal(gains);
    expect(first).toEqual([
      { row: 0, col: 0, score: 0.5 },
      { row: 1, col: 1, score: 0.5 },
    ]);
    expect(again).toEqual(first);
  });

  it("girdiyi DEĞİŞTİRMEZ (saf)", () => {
    const gains = [
      [0.3, 0.6],
      [0.6, 0.2],
    ];
    const copy = gains.map((line) => [...line]);
    assignGlobal(gains);
    expect(gains).toEqual(copy);
  });
});
