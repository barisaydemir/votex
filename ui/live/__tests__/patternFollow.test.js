/**
 * patternFollow.test.js — panel göstergesinin ARKASINDAKİ tur-arası kural.
 *
 * Ölçülen iddialar: ilk turda gösterge yok (kıyaslanacak tur yok), ikinci turda
 * aynı satır için gösterge doğar, şekil bozulunca tutarlılık düşer, korunan
 * (bu turda ölçülmemiş) satır ve kimliksiz tespit gösterge ALMAZ.
 */
import { describe, expect, it } from "vitest";

import { PATTERN_CONSISTENCY_NOTE } from "../cellPattern.js";
import { followPatternConsistency } from "../patternFollow.js";

const FRAME = { widthM: 6, lengthM: 6 };
// Hücre konumu NORMALİZE (`dataGrid`: x = (gx+0,5)/res); çerçeve merkezi 0 m.
const DET = { type: "void", sign: -1, x: 0, z: 0, widthM: 3, lengthM: 3 };

const grid = (flip = false) => {
  const res = 6;
  const cells = [];
  for (let gy = 0; gy < res; gy += 1) {
    for (let gx = 0; gx < res; gx += 1) {
      const base = flip ? (res - 1 - gx) * 100 + gy * 10 : gx * 100 + gy * 10;
      cells.push({ gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res, magnetic: base });
    }
  }
  return cells;
};

const withId = (id, extra = {}) => ({ ...DET, ledger: { id, stale: false, ...extra } });

const percentOf = (text) => Number(String(text).match(/%(\d+)/)?.[1]);

describe("desen tutarlılığı izleme", () => {
  it("ilk turda gösterge yok, profiller bir sonraki tura taşınır", () => {
    const first = followPatternConsistency({ detections: [withId("1.1")], cells: grid(), frame: FRAME });
    expect(first.texts.size).toBe(0);
    expect(first.profiles.has("1.1")).toBe(true);

    const second = followPatternConsistency({
      detections: [withId("1.1")],
      cells: grid(),
      frame: FRAME,
      previous: first.profiles,
    });
    expect(second.texts.get("1.1")).toContain(PATTERN_CONSISTENCY_NOTE);
    expect(percentOf(second.texts.get("1.1"))).toBe(100);
  });

  it("şekil bozulunca tutarlılık düşer (eşik değil, ölçülen pay)", () => {
    const first = followPatternConsistency({ detections: [withId("1.1")], cells: grid(), frame: FRAME });
    const flipped = followPatternConsistency({
      detections: [withId("1.1")],
      cells: grid(true),
      frame: FRAME,
      previous: first.profiles,
    });
    expect(percentOf(flipped.texts.get("1.1"))).toBeLessThan(60);
  });

  it("korunan satır ve kimliksiz tespit gösterge almaz", () => {
    const first = followPatternConsistency({ detections: [withId("1.1")], cells: grid(), frame: FRAME });
    const stale = followPatternConsistency({
      detections: [withId("1.1", { stale: true })],
      cells: grid(),
      frame: FRAME,
      previous: first.profiles,
    });
    expect(stale.texts.size).toBe(0);
    // Korunan satırın profili de taşınmaz (bu turda ölçülmedi).
    expect(stale.profiles.has("1.1")).toBe(false);

    const noId = followPatternConsistency({ detections: [{ ...DET }], cells: grid(), frame: FRAME });
    expect(noId.profiles.size).toBe(0);
  });

  it("hücre yoksa hiçbir şey üretilmez", () => {
    const out = followPatternConsistency({ detections: [withId("1.1")], cells: [], frame: FRAME });
    expect(out.texts.size).toBe(0);
    expect(out.profiles.size).toBe(0);
  });
});
