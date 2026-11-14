/**
 * liveGridPlan.test.js — canlı ızgara kafesi: hücre boyu metre cinsinden SABİT,
 * taban kafese çakılı, çizilen pencere sıkı kalır.
 *
 * Ölçülen hedef (`reports/canli-sinyal/kayma-mekanizma.md`): pencere büyürken
 * aynı yer başka hücreye düşmesin. Testler kuralı kilitler; hüküm vermez.
 */
import { describe, expect, it } from "vitest";

import { DATA_GRID_MAX_RES, DATA_GRID_MIN_RES } from "../../hybrid/dataGrid.js";
import { planLiveGrid } from "../liveGridPlan.js";

const FRAME = { widthM: 40, lengthM: 20 };
const lattice = (n, m, spacing = 1) => {
  const points = [];
  for (let y = 0; y < m; y += 1) {
    for (let x = 0; x < n; x += 1) points.push({ x: (x + 0.5) * spacing, y: (y + 0.5) * spacing, magnetic: 10 + x });
  }
  return points;
};

describe("canlı ızgara planı", () => {
  it("çerçeve yoksa plan YOK (uydurma ızgara kurmaz)", () => {
    expect(planLiveGrid({ frame: null, points: lattice(2, 2) })).toBeNull();
    expect(planLiveGrid({ frame: { widthM: 0, lengthM: 2 }, points: lattice(2, 2) })).toBeNull();
  });

  it("hücre boyu ilk turda ÖLÇÜLEN sıklıktan gelir, pencere SIKI kalır", () => {
    const plan = planLiveGrid({ frame: FRAME, points: lattice(20, 6) });
    expect(plan.cellM).toBeCloseTo(1, 6);
    // Pencere canlı penceredir (40 × 20): kare çerçeveye şişirilmez.
    expect(plan.frame.widthM).toBeCloseTo(40, 6);
    expect(plan.frame.lengthM).toBeCloseTo(20, 6);
    expect(plan.frame.square).toBe(false);
    expect(plan.gridRes).toBeGreaterThanOrEqual(DATA_GRID_MIN_RES);
    expect(plan.cellWidthM).toBeCloseTo(40 / plan.gridRes, 6);
    expect(plan.cellLengthM).toBeCloseTo(20 / plan.gridRes, 6);
    expect(plan.origin).toEqual({ x: 0.5, y: 0.5 });
    expect(plan.capped).toBe(false);
  });

  it("büyümede taban ve HÜCRE BOYU değişmez; res pencereyle birlikte büyür", () => {
    const first = planLiveGrid({ frame: { widthM: 20, lengthM: 10 }, points: lattice(20, 6) });
    const grown = planLiveGrid({
      frame: { widthM: 40, lengthM: 10 },
      points: lattice(40, 6),
      previous: first,
    });
    expect(grown.origin).toEqual(first.origin);
    expect(grown.cellM).toBeCloseTo(first.cellM, 6);
    expect(grown.gridRes).toBeGreaterThan(first.gridRes);
    expect(grown.frame.widthM).toBeCloseTo(40, 6);
    expect(grown.frame.lengthM).toBeCloseTo(10, 6);
    expect(grown.reanchored).toBe(false);
  });

  it("veri tabanın ALTINA inerse TAM hücre kaydırır (kafes fazı korunur)", () => {
    const first = planLiveGrid({ frame: FRAME, points: lattice(20, 6) });
    const shifted = lattice(20, 6).map((p) => ({ ...p, x: p.x - 2.5 }));
    const plan = planLiveGrid({ frame: { widthM: 40, lengthM: 20 }, points: shifted, previous: first });
    expect(plan.origin.x).toBeLessThan(first.origin.x);
    // Y sınırı değişmedi: taban orada KAYMAZ.
    expect(plan.origin.y).toBe(first.origin.y);
    expect(plan.reanchored).toBe(true);
    // Kayma tam hücre: taban hâlâ ilk fazda (0,5 + k·hücre).
    const phaseX = (plan.origin.x - first.origin.x) / first.cellM;
    expect(Math.abs(phaseX - Math.round(phaseX))).toBeLessThan(1e-6);
  });

  it("tavan aşılırsa hücre KABALAŞIR (uydurma hücre yok) ve bayrak yanar", () => {
    // 1 birim hücreyle 500 birimlik tarama 96 hücreye sığmaz.
    const plan = planLiveGrid({ frame: { widthM: 500, lengthM: 500 }, points: lattice(500, 500) });
    expect(plan.capped).toBe(true);
    expect(plan.gridRes).toBe(DATA_GRID_MAX_RES);
    // Gerçek hücre boyu 1 birimi aşar: tavan ölçülen sınırdır.
    expect(Math.max(plan.cellWidthM, plan.cellLengthM)).toBeGreaterThan(1);
  });

  it("ilk turdan sonra sıklık DEĞİŞSE de hücre boyu donmuş kalır", () => {
    const first = planLiveGrid({ frame: FRAME, points: lattice(20, 6) });
    // İkinci turda noktalar seyrek ölçülmüş gibi 3 birim aralıkla gelir.
    const sparse = lattice(20, 6, 3);
    const plan = planLiveGrid({ frame: { widthM: 60, lengthM: 30 }, points: sparse, previous: first });
    expect(plan.cellM).toBeCloseTo(first.cellM, 6);
    expect(plan.gridRes).toBeGreaterThan(first.gridRes);
  });
});
