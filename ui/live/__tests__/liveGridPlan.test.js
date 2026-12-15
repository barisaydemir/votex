/**
 * liveGridPlan.test.js — canlı ızgara kafesi: hücre boyu metre cinsinden SABİT,
 * taban kafese çakılı, çizilen pencere sıkı kalır.
 *
 * Ölçülen hedef (`reports/canli-sinyal/kayma-mekanizma.md`): pencere büyürken
 * aynı yer başka hücreye düşmesin. Testler kuralı kilitler; hüküm vermez.
 */
import { describe, expect, it } from "vitest";

import { DATA_GRID_MAX_RES, DATA_GRID_MIN_RES } from "../../hybrid/dataGrid.js";
import { gridResetText, nextGridResetDiag, planLiveGrid } from "../liveGridPlan.js";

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
    // 1 birim hücreyle 500 birimlik tarama 96 hücreye sığmaz (nokta sayısı
    // tavanı belirlemez; sıklık ölçümü için 60 × 60 yeter).
    const plan = planLiveGrid({ frame: { widthM: 500, lengthM: 500 }, points: lattice(60, 60) });
    expect(plan.capped).toBe(true);
    expect(plan.gridRes).toBe(DATA_GRID_MAX_RES);
    // Gerçek hücre boyu 1 birimi aşar: tavan ölçülen sınırdır.
    expect(Math.max(plan.cellWidthM, plan.cellLengthM)).toBeGreaterThan(1);
  });

  it("birim uzayından metre çerçevesine geçen ESKİ plan 12×12'ye ÇÖKMEZ (destek bütçesi)", () => {
    // İlk tur: metraj yok → birim uzayı, hücre boyu 1 birim.
    const unit = planLiveGrid({ frame: { widthM: 20, lengthM: 20 }, points: lattice(20, 20), originAtZero: true });
    expect(unit.cellM).toBeCloseTo(1, 6);
    // Sonraki tur: metraj geldi, aynı 9 216 ölçüm 12 × 12 m'ye yerleşti.
    // Eski hücre boyu (1) devralınırsa res 12 = 144 hücre olurdu — plaka.
    const shifted = lattice(96, 96, 0.125);
    const plan = planLiveGrid({
      frame: { widthM: 12, lengthM: 12 },
      points: shifted,
      previous: unit,
      originAtZero: true,
    });
    const supportFloor = Math.ceil(Math.sqrt(shifted.length / 2));
    expect(plan.supportRes).toBe(supportFloor);
    expect(plan.gridRes).toBeGreaterThanOrEqual(supportFloor);
    expect(plan.gridRes).not.toBe(DATA_GRID_MIN_RES);
    // Hücre başına ölçüm bütçesi: 2'yi aşmaz (kaba plaka üretime giremez).
    expect(shifted.length / (plan.gridRes ** 2)).toBeLessThanOrEqual(2);
  });

  it("pencere KÜÇÜLÜRSE (koordinat uzayı değişti) hücre boyu YENİDEN çözülür", () => {
    // İlk tur birim uzayı: 62 birimlik pencere, hücre 1 birim.
    const unit = planLiveGrid({ frame: { widthM: 62, lengthM: 62 }, points: lattice(62, 62), originAtZero: true });
    expect(unit.cellM).toBeCloseTo(1, 6);
    // Sonraki tur metre uzayı: 12 × 12 m, ölçüm aralığı 0,125 m.
    const meters = lattice(96, 96, 0.125);
    const plan = planLiveGrid({
      frame: { widthM: 12, lengthM: 12 },
      points: meters,
      previous: unit,
      originAtZero: true,
    });
    expect(plan.spaceReset).toBe(true);
    // Hücre boyu ESKİ 1 "m"ye takılmaz: ölçülen aralıktan gelir.
    expect(plan.cellM).toBeLessThan(0.2);
    expect(plan.gridRes).toBeGreaterThanOrEqual(90);
  });

  it("pencere BÜYÜRKEN kafes korunur (yanlış sıfırlama yok)", () => {
    const first = planLiveGrid({ frame: { widthM: 20, lengthM: 10 }, points: lattice(20, 6) });
    const grown = planLiveGrid({
      frame: { widthM: 21, lengthM: 10.5 },
      points: lattice(21, 6),
      previous: first,
    });
    expect(grown.spaceReset).toBe(false);
    expect(grown.cellM).toBeCloseTo(first.cellM, 6);
  });

  it("KAFES SIFIRLAMA SAYACI yalnız `spaceReset` turlarını sayar", () => {
    const first = planLiveGrid({ frame: { widthM: 62, lengthM: 62 }, points: lattice(62, 8), originAtZero: true });
    const grown = planLiveGrid({
      frame: { widthM: 63, lengthM: 63 },
      points: lattice(63, 8),
      previous: first,
      originAtZero: true,
    });
    const reset = planLiveGrid({
      frame: { widthM: 12, lengthM: 12 },
      points: lattice(96, 8, 0.125),
      previous: grown,
      originAtZero: true,
    });
    expect(grown.spaceReset).toBe(false);
    expect(reset.spaceReset).toBe(true);

    // Başlangıç `null` olabilir (boş hâl ayrı bir fonksiyon değil).
    const afterGrow = nextGridResetDiag(null, first, grown);
    // Sıfırlama yoksa sayaç ARTMAZ (uydurma olay yok).
    expect(afterGrow).toEqual({ count: 0, last: null });
    const afterReset = nextGridResetDiag(afterGrow, grown, reset);
    expect(afterReset.count).toBe(1);
    // Son geçiş NEREDEN nereye: önceki planın ölçüleri + yeni planın ölçüleri.
    expect(afterReset.last.fromWidthM).toBeCloseTo(63, 6);
    expect(afterReset.last.widthM).toBeCloseTo(12, 6);
    expect(afterReset.last.fromCellM).toBeCloseTo(grown.cellM, 6);
    expect(afterReset.last.cellM).toBeCloseTo(reset.cellM, 6);
    // Girdi DEĞİŞMEZ (sayaç saf).
    expect(afterGrow.count).toBe(0);
  });

  it("sayaç satırı sıfırda da okunur, geçişte ölçüleri yazar", () => {
    expect(gridResetText(null)).toBe("kafes sıfırı 0");
    expect(gridResetText({ count: 0 })).toBe("kafes sıfırı 0");
    const text = gridResetText({
      count: 2,
      last: { fromWidthM: 62, fromLengthM: 62, fromCellM: 1, fromRes: 62, widthM: 12, lengthM: 12, cellM: 0.13, res: 96 },
    });
    expect(text).toBe("kafes sıfırı 2 · son 62×62 → 12×12 m · hücre 1 → 0,1 m · res 62 → 96");
    // Ölçüsüz geçişte sayı uydurulmaz.
    expect(gridResetText({ count: 1, last: { widthM: 12, cellM: 0.1, res: 96 } })).toContain("?×? →");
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
