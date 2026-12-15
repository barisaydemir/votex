import { describe, expect, it } from "vitest";

import { FIX_UNCERTAINTY_VERSION, fixUncertainty, stampFixUncertainty } from "./fixUncertainty.js";

describe("fixUncertainty — sabit başına dürüstlük", () => {
  it("kadans yoksa sayı UYDURMAZ (null)", () => {
    expect(fixUncertainty({})).toBeNull();
    expect(fixUncertainty({ cadenceMs: 0 })).toBeNull();
    expect(fixUncertainty({ cadenceMs: null, p90Ms: 119 })).toBeNull();
  });

  it("demet yayılımının yarısı + jitter'ın yarısı", () => {
    const single = fixUncertainty({ cadenceMs: 60, p90Ms: 119, burstFrames: 1 });
    expect(single.timeUncertaintyMs).toBe(30); // (119−60)/2 = 29,5 → 30
    const triple = fixUncertainty({ cadenceMs: 60, p90Ms: 119, burstFrames: 3 });
    expect(triple.timeUncertaintyMs).toBe(90); // 2·60/2 = 60 + 29,5 → 90
    expect(triple.version).toBe(FIX_UNCERTAINTY_VERSION);
  });

  it("konum sigma hücre adımından türetilir; adım yoksa null", () => {
    const withStep = fixUncertainty({ cadenceMs: 60, p90Ms: 60, burstFrames: 1, stepM: 0.3 });
    expect(withStep.positionSigmaM).toBe(0);
    const triple = fixUncertainty({ cadenceMs: 60, p90Ms: 60, burstFrames: 3, stepM: 0.3 });
    expect(triple.positionSigmaM).toBeCloseTo(0.3, 6); // 1 kadans / kadans × 0,3 m
    expect(fixUncertainty({ cadenceMs: 60, burstFrames: 3 }).positionSigmaM).toBeNull();
  });

  it("düzeltmelere YAZAR, girdiyi değiştirmez", () => {
    const list = [{ id: "a" }, { id: "b" }];
    const stamped = stampFixUncertainty(list, fixUncertainty({ cadenceMs: 60, burstFrames: 2 }));
    expect(stamped[0]).toMatchObject({ id: "a", timeUncertaintyMs: 30 });
    expect(list[0].timeUncertaintyMs).toBeUndefined();
    // Belirsizlik yoksa dizi AYNEN döner (alan eklenmez).
    expect(stampFixUncertainty(list, null)).toBe(list);
  });
});
