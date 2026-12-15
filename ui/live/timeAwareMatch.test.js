import { describe, expect, it } from "vitest";

import {
  TIME_MATCH_MAX_CELLS,
  TIME_MATCH_PASS_MS,
  expandBoxMeters,
  timePadMeters,
} from "./timeAwareMatch.js";

const box = { x0: 0, x1: 2, z0: 0, z1: 2, cx: 1, cz: 1 };

describe("timeAwareMatch — dt ile genişletme", () => {
  it("dt yoksa/sıfırsa genişletme YOK (canlı varsayılanı değişmez)", () => {
    expect(timePadMeters({ dtMs: null, stepM: 0.3 })).toBe(0);
    expect(timePadMeters({ dtMs: 0, stepM: 0.3 })).toBe(0);
    expect(timePadMeters({ dtMs: 2500 })).toBe(0); // adım yok
  });

  it("dt / tur oranıyla ölçeklenir", () => {
    expect(timePadMeters({ dtMs: TIME_MATCH_PASS_MS, stepM: 0.3 })).toBeCloseTo(0.3, 6);
    expect(timePadMeters({ dtMs: TIME_MATCH_PASS_MS / 2, stepM: 0.3 })).toBeCloseTo(0.15, 6);
  });

  it("tavanı aşmaz", () => {
    const pad = timePadMeters({ dtMs: 60000, stepM: 0.3 });
    expect(pad).toBeCloseTo(TIME_MATCH_MAX_CELLS * 0.3, 6);
  });

  it("kutuyu dört yöne genişletir; pad 0 aynı kutuyu döndürür", () => {
    const wide = expandBoxMeters(box, 0.3);
    expect(wide).toMatchObject({ x0: -0.3, x1: 2.3, z0: -0.3, z1: 2.3, cx: 1, cz: 1 });
    expect(expandBoxMeters(box, 0)).toBe(box);
    expect(expandBoxMeters(null, 1)).toBeNull();
  });
});
