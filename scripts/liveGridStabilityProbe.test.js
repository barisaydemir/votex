/**
 * liveGridStabilityProbe.test.js — canlı ızgara ADAYLARININ sözleşmesi ve ölçümü.
 *
 * Deterministik testler dosya okumaz. Gerçek kayıt ölçümü opt-in:
 *
 *   VOTEX_GRID_STABILITY_AUDIT=1 npx vitest run scripts/liveGridStabilityProbe.test.js
 *   (VOTEX_CHURN_TURNS=20 · VOTEX_CHURN_LIMIT=2 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: adayların kurallarını ve ölçümün koştuğunu doğrular.
 */
import { describe, expect, it } from "vitest";

import { CANDIDATES, planCandidate, runGridStabilityProbe } from "./liveGridStabilityProbe.mjs";

const RUN = process.env.VOTEX_GRID_STABILITY_AUDIT === "1";
const FRAME = { widthM: 4, lengthM: 2 };
const lattice = (n, m) => {
  const points = [];
  for (let y = 0; y < m; y += 1) for (let x = 0; x < n; x += 1) points.push({ x: x + 0.5, y: y + 0.5, magnetic: 10 + x });
  return points;
};

describe("adaylar", () => {
  it("üç aday ölçülür", () => {
    expect(CANDIDATES).toEqual(["A-orta", "B-kare", "C-dikdortgen"]);
  });

  it("A-orta verilen üretim çözünürlüğünü AYNEN kullanır (taban ortalanır)", () => {
    const plan = planCandidate("A-orta", null, FRAME, lattice(4, 2), 37);
    expect(plan.gridRes).toBe(37);
    expect(plan.origin).toBeNull();
    expect(plan.frame).toEqual(FRAME);
  });

  it("B-kare hücreyi İLK turda donar, çerçeveyi tam hücreye oturtur", () => {
    const points = lattice(6, 3);
    const plan = planCandidate("B-kare", null, FRAME, points);
    // Hücre = ölçülen sıklık (1 birim); kare çerçeve = res × hücre.
    expect(plan.cellM).toBeCloseTo(1, 6);
    expect(plan.frame.widthM).toBeCloseTo(plan.frame.lengthM, 6);
    expect(plan.frame.widthM / plan.gridRes).toBeCloseTo(1, 6);
    expect(plan.origin).toEqual({ x: 0.5, y: 0.5 });
  });

  it("B-kare büyümede tabanı KAYDIRMAZ, hücre boyunu korur", () => {
    const first = planCandidate("B-kare", null, FRAME, lattice(20, 6));
    const grown = planCandidate("B-kare", first, { widthM: 8, lengthM: 3 }, lattice(40, 6));
    expect(grown.origin).toEqual(first.origin);
    expect(grown.cellM).toBeCloseTo(first.cellM, 6);
    expect(grown.gridRes).toBeGreaterThan(first.gridRes);
    expect(grown.frame.widthM / grown.gridRes).toBeCloseTo(first.cellM, 6);
    expect(grown.frame.lengthM / grown.gridRes).toBeCloseTo(first.cellM, 6);
  });

  it("C-dikdörtgen çerçeveyi sıkı tutar, tabanı kaydırmaz", () => {
    const first = planCandidate("C-dikdortgen", null, FRAME, lattice(6, 3));
    const grown = planCandidate("C-dikdortgen", first, { widthM: 8, lengthM: 3 }, lattice(12, 3));
    expect(grown.origin).toEqual(first.origin);
    expect(grown.cellM).toBeCloseTo(first.cellM, 6);
    // Sıkı çerçeve: genişlik en az veri açıklığı kadar, uzunluk daha küçük.
    expect(grown.frame.widthM).toBeGreaterThanOrEqual(11);
    expect(grown.frame.widthM).toBeLessThan(13.5);
    expect(grown.frame.lengthM).toBeGreaterThanOrEqual(3);
    expect(grown.frame.widthM).toBeGreaterThan(grown.frame.lengthM);
  });

  it("veri tabanın ALTINA inerse TAM hücre kaydırılır (kafes fazı korunur)", () => {
    const first = planCandidate("B-kare", null, FRAME, lattice(4, 2));
    const shifted = lattice(4, 2).map((p) => ({ ...p, x: p.x - 2.5, y: p.y - 1.5 }));
    const plan = planCandidate("B-kare", first, FRAME, shifted);
    expect(plan.origin.x).toBeLessThan(first.origin.x);
    // Kayma tam hücre: taban hâlâ başlangıç fazında (xMin - 0.5'in katları).
    const phase = (plan.origin.x - 0.5) / plan.cellM;
    expect(Math.abs(phase - Math.round(phase))).toBeLessThan(1e-6);
  });
});

describe.skipIf(!RUN)("canlı ızgara adayları — gerçek kayıt koşumu", () => {
  it("kayıtları üç adayla ölçer", () => {
    const result = runGridStabilityProbe({
      limit: Number(process.env.VOTEX_CHURN_LIMIT || 2),
      turns: Number(process.env.VOTEX_CHURN_TURNS || 20),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    const rec = result.records[0];
    expect(rec.runs.length).toBeGreaterThan(0);
    for (const run of rec.runs) {
      expect(CANDIDATES).toContain(run.candidate);
      expect(run.turns).toBeGreaterThan(0);
    }
  }, 240_000);
});
