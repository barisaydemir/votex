/**
 * cellPattern.test.js — TEK KAYNAK desen modülünün sözleşmesi.
 *
 * Test HÜKÜM VERMEZ: desenin profil biçimini, ölçülemeyen durumda `null`
 * dönmesini ve tutarlılık metninin tek sözcükten geldiğini ölçer. "Bu çift
 * aynı cisimdir" iddiası bu testle kurulmaz.
 */
import { describe, expect, it } from "vitest";

import {
  PATTERN_CONSISTENCY_NOTE,
  PATTERN_METRIC,
  PATTERN_METRIC_ID,
  PATTERN_METRICS,
  cellPattern,
  PATTERN_CARD_NOTE,
  PATTERN_CARD_TITLE,
  patternCardModel,
  patternConsistency,
  patternConsistencyText,
  patternDiff,
  patternTone,
} from "../cellPattern.js";

const FRAME = { widthM: 6, lengthM: 6 };
// Hücreler NORMALİZE konum taşır (`dataGrid`: x = (gx+0,5)/res); çerçeve merkezi 0 m.
const DET = { type: "void", sign: -1, x: 0, z: 0, widthM: 3, lengthM: 3 };

/** 6×6 hücre; kutu (−1,5..1,5 m) içinde 4×4 hücre kalır → 3×3 kutu dolu (ölçülebilir). */
const grid = (flip = false, level = 0) => {
  const res = 6;
  const cells = [];
  for (let gy = 0; gy < res; gy += 1) {
    for (let gx = 0; gx < res; gx += 1) {
      const base = flip ? (res - 1 - gx) * 100 + gy * 10 : gx * 100 + gy * 10;
      cells.push({ gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res, magnetic: base + level });
    }
  }
  return cells;
};

const profile = (cells = grid()) => ({ [PATTERN_METRIC.bins]: cellPattern(cells, FRAME, DET, { bins: PATTERN_METRIC.bins }) });

describe("hücre deseni (üretim modülü)", () => {
  it("kutu içindeki hücreleri 3×3 z-profiline indirger, hücre sayısını taşır", () => {
    const pattern = cellPattern(grid(), FRAME, DET);
    expect(pattern.bins).toBe(3);
    expect(pattern.z.length).toBe(9);
    expect(pattern.z.filter((value) => value !== null).length).toBe(9);
    expect(pattern.counts.reduce((a, b) => a + b, 0)).toBe(16);
  });

  it("veri yoksa ya da kutu okunamıyorsa desen `null` (0 uydurulmaz)", () => {
    expect(cellPattern([], FRAME, DET)).toBe(null);
    expect(cellPattern(grid(), null, DET)).toBe(null);
    expect(cellPattern(grid(), FRAME, { ...DET, widthM: 0 })).toBe(null);
  });

  it("aynı desen fark 0, farklı şekil fark > 0", () => {
    const same = patternDiff(profile(), profile());
    expect(same.meanDiff).toBe(0);
    expect(same.bins).toBe(9);
    const other = patternDiff(profile(), profile(grid(true)));
    expect(other.meanDiff).toBeGreaterThan(0.5);
  });

  it("seviye kayması korelasyon farkını değiştirmez (şekil aynı)", () => {
    const raised = patternDiff(profile(), profile(grid(false, 500)));
    expect(raised.meanDiff).toBeCloseTo(0, 6);
  });

  it("tutarlılık 0..1 kapalı aralıkta ve tek sözcükten yazılır", () => {
    expect(patternConsistency(0)).toBe(1);
    expect(patternConsistency(2)).toBe(0);
    expect(patternConsistency(1)).toBe(0.5);
    expect(patternConsistency(null)).toBe(null);
    expect(patternConsistencyText(1)).toBe(`${PATTERN_CONSISTENCY_NOTE} %100`);
    expect(patternConsistencyText(null)).toBe("");
  });

  it("kart modeli iki profili 3×3'e açar, \"0\" yazmaz", () => {
    const before = profile();
    const after = profile(grid(false, 40));
    const model = patternCardModel({ before, after, diff: patternDiff(before, after), text: "desen tutarlılığı %99" });
    expect(model.bins).toBe(3);
    expect(model.title).toBe(PATTERN_CARD_TITLE);
    expect(model.before).toHaveLength(9);
    expect(model.after).toHaveLength(9);
    expect(model.summary).toContain("ortak kutu");
    expect(model.summary).toContain("/9");
    expect(model.note).toBe(PATTERN_CARD_NOTE);
    for (const cell of [...model.before, ...model.after]) {
      // Ölçülmüş kutu işaretli/ondalıklı yazılır; sıfır "0" diye basılmaz.
      expect(cell.label).not.toBe("0");
      expect(cell.tone).toBeTruthy();
    }
  });

  it("ölçülemeyen kutu etiketi \"—\" ve rengi yok; çift yoksa kart `null`", () => {
    const empty = { [PATTERN_METRIC.bins]: { bins: 3, z: new Array(9).fill(null), counts: new Array(9).fill(0) } };
    const model = patternCardModel({ before: empty, after: empty, diff: null, text: "" });
    expect(model.summary).toBe("fark ölçülemedi");
    expect(model.before.every((cell) => cell.label === "—" && cell.tone === null)).toBe(true);
    expect(patternTone(null)).toBe(null);
    expect(patternTone(1)).not.toBe(patternTone(-1));
    expect(patternCardModel(null)).toBe(null);
    expect(patternCardModel({})).toBe(null);
  });

  it("ölçüt listesi tekil ve üretim ölçütü listede", () => {
    const ids = PATTERN_METRICS.map((metric) => metric.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(PATTERN_METRIC_ID);
    expect(PATTERN_METRIC.id).toBe(PATTERN_METRIC_ID);
  });
});
