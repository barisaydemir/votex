/**
 * targetFocus.test.js — P2 odak penceresi: hücre cinsinden kutu + liste süzgeci.
 *
 * Sözleşme: pencere ÖLÇÜLEN ayak izinden türer; ölçüsüz hedefte pencere YOK.
 * Pencere metre değil hücre indeksidir (canlı haritada hücre tarama sırasıdır).
 */
import { describe, expect, it } from "vitest";

import {
  FOCUS_MIN_CELLS,
  focusCells,
  focusSummary,
  focusWindowFor,
  detectionInWindow,
} from "../targetFocus.js";

const FRAME = { widthM: 11, lengthM: 5.5 };
const RES = 22;
const center = { x: 5.5, z: 2.75, widthM: 1, lengthM: 1 };

/** Pencere içindeki hücre sayısı kadar hücre üret (gx/gy ızgara koordinatı). */
function cellsOf(window) {
  const out = [];
  for (let gx = window.gxMin; gx <= window.gxMax; gx += 1) {
    for (let gy = window.gyMin; gy <= window.gyMax; gy += 1) out.push({ gx, gy, magnetic: 1 });
  }
  return out;
}

describe("odak penceresi — kutu", () => {
  it("ölçülen ayak izinden hücre penceresi kurar", () => {
    const window = focusWindowFor({ detection: center, frame: FRAME, gridRes: RES });
    expect(window).toBeTruthy();
    // hücre boyu 0,5 m; 1 m hedef + 2 hücre pay → ~6 hücre
    expect(window.gxMax - window.gxMin + 1).toBeGreaterThanOrEqual(FOCUS_MIN_CELLS);
    expect(window.cellCount).toBe(window.colCount * window.rowCount);
    expect(window.note).toContain("SIRASIDIR");
    expect(window.note).toContain("ayak izi");
  });

  it("ölçüsüz hedefte pencere ÜRETMEZ (uydurma kutu yok)", () => {
    expect(focusWindowFor({
      detection: { x: 5.5, z: 2.75, widthM: 0, lengthM: 0 },
      frame: FRAME,
      gridRes: RES,
    })).toBeNull();
    expect(focusWindowFor({ detection: null, frame: FRAME, gridRes: RES })).toBeNull();
    expect(focusWindowFor({ detection: center, frame: null, gridRes: RES })).toBeNull();
    expect(focusWindowFor({ detection: center, frame: FRAME, gridRes: 0 })).toBeNull();
  });

  it("ızgara sınırına kırpılır (taşma yok)", () => {
    const window = focusWindowFor({
      detection: { x: 0, z: 0, widthM: 1, lengthM: 1 },
      frame: FRAME,
      gridRes: RES,
    });
    expect(window.gxMin).toBe(0);
    expect(window.gyMin).toBe(0);
    expect(window.gxMax).toBeLessThanOrEqual(RES - 1);
    expect(window.gyMax).toBeLessThanOrEqual(RES - 1);
  });

  it("çok küçük hedefte pencere asgari genişliğe çıkar", () => {
    const window = focusWindowFor({
      detection: { x: 5.5, z: 2.75, widthM: 0.02, lengthM: 0.02 },
      frame: FRAME,
      gridRes: RES,
      marginCells: 0,
    });
    expect(window.colCount).toBeGreaterThanOrEqual(FOCUS_MIN_CELLS);
    expect(window.rowCount).toBeGreaterThanOrEqual(FOCUS_MIN_CELLS);
  });
});

describe("odak penceresi — süzgeç", () => {
  it("hücreleri pencereye süzer, pencere yoksa tümünü bırakır", () => {
    const window = focusWindowFor({ detection: center, frame: FRAME, gridRes: RES });
    const inside = cellsOf(window);
    const outside = [{ gx: 0, gy: 0, magnetic: 2 }];
    expect(focusCells([...inside, ...outside], window)).toHaveLength(inside.length);
    expect(focusCells(inside, null)).toHaveLength(inside.length);
  });

  it("tespit pencere içinde mi — ızgara dönüşümü pencereyle AYNI", () => {
    const window = focusWindowFor({ detection: center, frame: FRAME, gridRes: RES });
    expect(detectionInWindow(center, window, FRAME, RES)).toBe(true);
    expect(detectionInWindow({ ...center, x: 0.1, z: 0.1 }, window, FRAME, RES)).toBe(false);
    // Konum ölçülmemişse pencerede sayılmaz (0 uydurulmaz).
    expect(detectionInWindow({ x: null, z: 2.75 }, window, FRAME, RES)).toBe(false);
    // Pencere yoksa süzgeç yok.
    expect(detectionInWindow(center, null, FRAME, RES)).toBe(true);
  });
});

describe("odak özeti", () => {
  it("sayıları yazar, \"aynı cisim\" iddiası kurmaz", () => {
    const window = focusWindowFor({ detection: center, frame: FRAME, gridRes: RES });
    const text = focusSummary({
      allCells: 100,
      focusCells: 25,
      allDetections: 4,
      focusDetections: 1,
      window,
    });
    expect(text).toContain("25/100 hücre");
    expect(text).toContain("%25");
    expect(text).toContain("tespit 1 (tüm sahne 4)");
    expect(text).not.toContain("aynı");
  });

  it("pencere yokken sebebi yazar", () => {
    const text = focusSummary({ allCells: 12 });
    expect(text).toContain("odak penceresi yok");
    expect(text).toContain("12 hücre");
  });
});
