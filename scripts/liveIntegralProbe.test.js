import { describe, expect, it } from "vitest";

import {
  INTEGRAL_METRICS,
  cellAreaOf,
  detectionMass,
  measureIntegral,
  relativeChange,
  runIntegralProbe,
  summarizeRows,
  turnEnds,
} from "./liveIntegralProbe.mjs";

describe("liveIntegralProbe — integral ölçümü", () => {
  it("hücre alanı okunamazsa integral null kalır (uydurulmaz)", () => {
    expect(cellAreaOf({})).toBeNull();
    expect(cellAreaOf({ cellWidthM: 0, cellLengthM: 0.2 })).toBeNull();
    expect(cellAreaOf({ cellWidthM: 0.25, cellLengthM: 0.25 })).toBeCloseTo(0.0625, 6);
    const det = { x: 0, z: 0, widthM: 2, lengthM: 2 };
    const missing = detectionMass(det, null, [{ x: 0.5, y: 0.5, magnetic: 3 }], { widthM: 10, lengthM: 10 });
    expect(missing).toMatchObject({ cells: 1, mass: null, absMass: null, area: null, peak: 3 });
  });

  it("işaretli integral metal (+) ile boşluğu (−) ayırır, |B| integrali ayırmaz", () => {
    const det = { x: 0, z: 0, widthM: 2, lengthM: 2 };
    const frame = { widthM: 10, lengthM: 10 };
    const cells = (value) => [{ x: 0.5, y: 0.5, magnetic: value }, { x: 0.6, y: 0.5, magnetic: value / 2 }];
    const metal = detectionMass(det, 0.25, cells(4), frame);
    const empty = detectionMass(det, 0.25, cells(-4), frame);
    expect(metal.mass).toBeCloseTo(1.5, 6);
    expect(empty.mass).toBeCloseTo(-1.5, 6);
    expect(metal.absMass).toBeCloseTo(1.5, 6);
    expect(empty.absMass).toBeCloseTo(1.5, 6);
    expect(metal.area).toBeCloseTo(0.5, 6);
  });

  it("göreli değişim sıfır ve okunamaz değerde güvenli", () => {
    expect(relativeChange(null, 4)).toBeNull();
    expect(relativeChange(0, 0)).toBe(0);
    expect(relativeChange(2, 2)).toBe(0);
    expect(relativeChange(2, 4)).toBeCloseTo(2 / 3, 6);
  });

  it("dilim uçları tam boyla biter, sıfır veride boş", () => {
    expect(turnEnds(0, 30)).toEqual([]);
    expect(turnEnds(10, 4)).toEqual([3, 6, 9, 10]);
    expect(turnEnds(3, 30)).toEqual([1, 2, 3]);
  });

  it("özet ızgara değişen/aynı turları ayırır ve işaret kaymasını toplar", () => {
    const rows = [
      { matched: 1, resChanged: false, signFlips: 0, signKnown: 1, changes: { mutlak: [0.1], isaretli: [0.1], alan: [0.2], tepe: [0.3] } },
      { matched: 1, resChanged: true, signFlips: 1, signKnown: 1, changes: { mutlak: [0.02], isaretli: [0.5], alan: [0.6], tepe: [0.7] } },
    ];
    const summary = summarizeRows(rows);
    expect(summary.turns).toBe(2);
    expect(summary.resChangedTurns).toBe(1);
    expect(summary.signFlips).toBe(1);
    expect(INTEGRAL_METRICS).toEqual(["mutlak", "isaretli", "alan", "tepe"]);
    expect(summary.same.alan.median).toBeCloseTo(0.2, 6);
    expect(summary.changed.mutlak.median).toBeCloseTo(0.02, 6);
    expect(summary.changed.tepe.median).toBeCloseTo(0.7, 6);
  });

  it("ölçüm opt-in değilse koşmaz (ölçüm yoksa hüküm yok)", () => {
    if (process.env.VOTEX_INTEGRAL_AUDIT !== "1") return;
    const result = runIntegralProbe({
      limit: Number(process.env.VOTEX_INTEGRAL_LIMIT ?? 3) || 3,
      turns: Number(process.env.VOTEX_INTEGRAL_TURNS ?? 30) || 30,
    });
    expect(result.files).toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
  }, 600_000);

  it("kayıt yoksa ölçüm 'ölçülemedi' sayılır — integral uydurulmaz", () => {
    const rec = measureIntegral("olmayan-kayit.bin", null, { turns: 4 });
    expect(rec.error).toBeTruthy();
    expect(rec.rows).toEqual([]);
  });
});
