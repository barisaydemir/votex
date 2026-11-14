/**
 * scanPassBands.test.js — geçiş şeritlerinin kararı: hücre uzayı, sınır, lejant.
 *
 * Sözleşme: şerit ÖLÇÜLEN nokta sınırından kurulur; ölçümü olmayan geçiş şerit
 * üretmez (sebep yazılır) ve metinler metre/derinlik iddiası kurmaz.
 */
import { describe, expect, it } from "vitest";

import {
  PASS_BAND_COLORS,
  PASS_BAND_NOTE,
  passBandColor,
  passBandFor,
  passBandSummary,
  passBandText,
  passBands,
} from "../scanPassBands.js";

const FRAME = { widthM: 10, lengthM: 10 };
const ORIGIN = { x: 0, y: 0 };

/** Metre uzayında nokta listesi üret. */
const pointsAlong = (count, step = 0.5) => Array.from({ length: count }, (_, index) => ({
  x: index * step,
  y: 2,
  magnetic: 500,
}));

describe("geçiş şeridi — sınır", () => {
  it("ölçülen nokta sınırını hücre uzayına çevirir (origin ile)", () => {
    const points = pointsAlong(6); // x 0..2.5, y 2 sabit
    const band = passBandFor(
      { index: 1, fromCount: 0, toCount: 6, depthLevel: 2, direction: "+x" },
      points,
      { frame: FRAME, origin: ORIGIN },
    );
    expect(band.ok).toBe(true);
    expect(band.cellXMin).toBeCloseTo(0, 6);
    expect(band.cellXMax).toBeCloseTo(0.25, 6);
    expect(band.cellYMin).toBeCloseTo(0.2, 6);
    expect(band.cellYMax).toBeCloseTo(0.2, 6);
    expect(band.spanXM).toBeCloseTo(2.5, 3);
    expect(band.spanYM).toBeCloseTo(0, 3);
    expect(band.measured).toBe(6);
  });

  it("taban kaydırılmışsa sınır da kayar (ikinci yerleştirme kuralı yok)", () => {
    const band = passBandFor(
      { index: 1, fromCount: 0, toCount: 4 },
      pointsAlong(4, 1),
      { frame: FRAME, origin: { x: 2, y: 1 } },
    );
    expect(band.cellXMin).toBeCloseTo(0, 6);
    expect(band.cellYMin).toBeCloseTo(0.1, 6);
  });

  it("ölçümü olmayan/çerçeve dışı geçiş şerit ÜRETMEZ", () => {
    const empty = passBandFor({ index: 2, fromCount: 5, toCount: 5 }, pointsAlong(6), {
      frame: FRAME, origin: ORIGIN,
    });
    expect(empty.ok).toBe(false);
    expect(empty.reason).toContain("ölçüm yok");

    const far = Array.from({ length: 3 }, (_, index) => ({ x: 100 + index, y: 100, magnetic: 1 }));
    const outside = passBandFor({ index: 3, fromCount: 0, toCount: 3 }, far, {
      frame: FRAME, origin: ORIGIN,
    });
    expect(outside.ok).toBe(false);
    expect(outside.reason).toContain("çerçeve dışında");

    const noOrigin = passBandFor({ index: 4, fromCount: 0, toCount: 3 }, pointsAlong(3), {
      frame: FRAME, origin: null,
    });
    expect(noOrigin.ok).toBe(false);
    expect(noOrigin.reason).toContain("taban");
  });

  it("geçiş listesi kısa nokta dizisinde kırpılır", () => {
    const band = passBandFor({ index: 1, fromCount: 0, toCount: 99 }, pointsAlong(3), {
      frame: FRAME, origin: ORIGIN,
    });
    expect(band.ok).toBe(true);
    expect(band.toCount).toBe(3);
    expect(band.measured).toBe(3);
  });
});

describe("geçiş şeridi — renk ve lejant", () => {
  it("renk geçiş sırasına göre döner", () => {
    expect(passBandColor(1).name).toBe(PASS_BAND_COLORS[0].name);
    expect(passBandColor(2).name).toBe(PASS_BAND_COLORS[1].name);
    expect(passBandColor(PASS_BAND_COLORS.length + 1).name).toBe(PASS_BAND_COLORS[0].name);
    expect(passBandColor(null).name).toBe(PASS_BAND_COLORS[0].name);
  });

  it("lejant kaç şerit çizildiğini ve ölçülemeyeni sayar", () => {
    const bands = passBands(
      [
        { index: 1, fromCount: 0, toCount: 4 },
        { index: 2, fromCount: 4, toCount: 4 },
      ],
      pointsAlong(8),
      { frame: FRAME, origin: ORIGIN },
    );
    const summary = passBandSummary(bands);
    expect(summary).toContain("haritada 1 geçiş şeridi");
    expect(summary).toContain("1 mavi");
    expect(summary).toContain("1 geçiş ölçülemedi");
    expect(summary).toContain(PASS_BAND_NOTE);
    expect(summary).not.toContain("derinlik");
  });

  it("hiç şerit yoksa sessiz kalmaz, sebebi söyler", () => {
    expect(passBandSummary([])).toContain("geçiş şeridi yok");
    const failed = passBandSummary([{ ok: false, reason: "geçişte ölçüm yok" }]);
    expect(failed).toContain("1 geçiş ölçülemedi");
  });

  it("satır metni sınırı ve rengi yazar; ölçülemeyende sebebi", () => {
    const band = passBandFor({ index: 1, fromCount: 0, toCount: 6 }, pointsAlong(6), {
      frame: FRAME, origin: ORIGIN,
    });
    const text = passBandText(band);
    expect(text).toContain("geçiş 1");
    expect(text).toContain("6 ölçüm");
    expect(text).toContain("2,5 × 0 m");
    expect(text).toContain("mavi şerit");
    expect(passBandText({ ok: false, index: 2, reason: "noktalar çerçeve dışında" }))
      .toContain("çerçeve dışında");
  });
});
