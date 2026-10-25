import { describe, expect, it } from "vitest";
import {
  PASS_EDIT_MIN_POINTS,
  boundaryDragRange,
  mergePassBoundary,
  movePassBoundary,
  nearestPointIndex,
  segmentsEqual,
  splitPass,
  validSegments,
} from "../legacyPassEdit.js";
import { PASS_MIN_SEGMENT_POINTS } from "../legacyScanPasses.js";

/**
 * Sınır düzenleme kuralı: operatör önizlemede sınırı taşır, iki hattı
 * birleştirir ya da bir hattı böler. Kural TEK yerde; her hamle komşulara ve
 * en az nokta sayısına göre kırpılır — uydurma aralık yok.
 */

const BASE = [[0, 10], [10, 20], [20, 30]];

describe("legacyPassEdit — sınır taşıma", () => {
  it("sınırı istenen noktaya taşır, iki komşu aralığı birlikte günceller", () => {
    expect(movePassBoundary(BASE, 1, 7, { pointCount: 30 })).toEqual([
      [0, 7],
      [7, 20],
      [20, 30],
    ]);
  });

  it("komşu sınırların içine taşmayı kırpar (geçiş boşalmaz)", () => {
    // 1. sınır 2. sınırı geçemez: en fazla 20 − 2 = 18.
    expect(movePassBoundary(BASE, 1, 99, { pointCount: 30 })).toEqual([
      [0, 18],
      [18, 20],
      [20, 30],
    ]);
    // 1. sınır 0 + 2 = 2'nin altına inemez.
    expect(movePassBoundary(BASE, 1, -5, { pointCount: 30 })).toEqual([
      [0, 2],
      [2, 20],
      [20, 30],
    ]);
  });

  it("geçersiz sınır/indekste aralıkları DEĞİŞTİRMEZ", () => {
    expect(movePassBoundary(BASE, 0, 5)).toEqual(BASE);
    expect(movePassBoundary(BASE, 3, 5)).toEqual(BASE);
    expect(movePassBoundary(BASE, 1, Number.NaN)).toEqual(BASE);
    expect(movePassBoundary([], 1, 3)).toEqual([]);
  });

  it("ilk geçişin başlangıcı taşınamaz (0 sabit)", () => {
    const moved = movePassBoundary(BASE, 1, 0, { pointCount: 30 });
    expect(moved[0][0]).toBe(0);
    expect(moved[1][0]).toBe(PASS_EDIT_MIN_POINTS);
  });
});

describe("legacyPassEdit — birleştir / böl", () => {
  it("birleştirme iki komşuyu tek aralık yapar, diğerleri korunur", () => {
    expect(mergePassBoundary(BASE, 1)).toEqual([[0, 20], [20, 30]]);
    expect(mergePassBoundary(BASE, 2)).toEqual([[0, 10], [10, 30]]);
  });

  it("geçersiz birleştirme aralığı bozmaz", () => {
    expect(mergePassBoundary(BASE, 0)).toEqual(BASE);
    expect(mergePassBoundary(BASE, 9)).toEqual(BASE);
  });

  it("bölme ortadan ikiye ayırır, adım sayıları toplamı korunur", () => {
    const split = splitPass(BASE, 1);
    expect(split).toEqual([[0, 10], [10, 15], [15, 20], [20, 30]]);
    expect(split.reduce((sum, [from, to]) => sum + (to - from), 0)).toBe(30);
  });

  it("verilen noktadan böler; çok kısa parça isterse DEĞİŞTİRMEZ", () => {
    expect(splitPass(BASE, 0, 4)).toEqual([[0, 4], [4, 10], [10, 20], [20, 30]]);
    // 1 noktalık parça üretilmez (en az 2).
    expect(splitPass(BASE, 0, 1)).toEqual(BASE);
    expect(splitPass(BASE, 0, 9)).toEqual(BASE);
  });

  it("tek geçişe indirgeyen düzenlemeler geçerli kalır (motor tek geçişe düşer)", () => {
    const merged = mergePassBoundary(mergePassBoundary(BASE, 1), 1);
    expect(merged).toEqual([[0, 30]]);
  });
});

describe("legacyPassEdit — aralık yardımcıları", () => {
  it("bozuk aralıkları eler, nokta sayısına kırpar", () => {
    expect(validSegments([[0, 5], "bozuk", [5, 5], [5, 99]], 20)).toEqual([[0, 5], [5, 20]]);
  });

  it("eşitlik düzenleme yapıldı mı sorusunu yanıtlar", () => {
    expect(segmentsEqual(BASE, [[0, 10], [10, 20], [20, 30]])).toBe(true);
    expect(segmentsEqual(BASE, [[0, 10], [10, 21], [21, 30]])).toBe(false);
    expect(segmentsEqual(BASE, [[0, 30]])).toBe(false);
    expect(segmentsEqual([], [])).toBe(true);
  });

  it("sürükleme aralığı komşu sınırlarla sınırlanır", () => {
    const boundaries = [
      { ordinal: 1, index: 10 },
      { ordinal: 2, index: 20 },
    ];
    expect(boundaryDragRange(boundaries, 1, 30)).toEqual({ from: 2, to: 18 });
    expect(boundaryDragRange(boundaries, 2, 30)).toEqual({ from: 12, to: 28 });
    // Tek sınırda sağ uç nokta sayısıdır.
    expect(boundaryDragRange([{ ordinal: 1, index: 4 }], 1, 10)).toEqual({ from: 2, to: 8 });
    expect(boundaryDragRange(boundaries, 7, 30)).toBeNull();
    expect(boundaryDragRange([], 1, 30)).toBeNull();
  });

  it("en yakın noktayı indeks aralığında arar", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 30, y: 0 },
    ];
    expect(nearestPointIndex(points, 21, 3)).toBe(2);
    expect(nearestPointIndex(points, 29, 0, { from: 0, to: 1 })).toBe(1);
    expect(nearestPointIndex(points, 5, 5, { from: 3, to: 3 })).toBe(3);
    expect(nearestPointIndex([], 1, 1)).toBeNull();
    expect(nearestPointIndex(points, Number.NaN, 0)).toBeNull();
    expect(nearestPointIndex(points, 1, 1, { from: 5, to: 9 })).toBeNull();
  });
});

describe("legacyPassEdit — sabit kaynağı", () => {
  it("en az nokta sayısı geçiş sözleşmesinden okunur", () => {
    expect(PASS_EDIT_MIN_POINTS).toBe(PASS_MIN_SEGMENT_POINTS);
    expect(PASS_EDIT_MIN_POINTS).toBe(2);
  });
});
