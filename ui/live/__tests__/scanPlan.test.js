/**
 * scanPlan.test.js — P1 geçiş planı: beyan + ölçülen aralık.
 *
 * Sözleşme: yön/seviye BEYANDIR; aralık ÖLÇÜLEN nokta sayısından yazılır.
 * Boş geçiş plana girmez, tanınmayan yön uydurulmaz.
 */
import { describe, expect, it } from "vitest";

import {
  PASS_DEPTH_LEVELS,
  PASS_DIRECTION_NOTE,
  PASS_DIRECTIONS,
  createScanPlan,
  currentScanPass,
  declareScanPass,
  passDepthLevel,
  passDepthText,
  passDirection,
  passDirectionLabel,
  resetScanPlan,
  scanPassText,
  scanPlanText,
} from "../scanPlan.js";

describe("geçiş planı — boş durum", () => {
  it("boş plan sebebi ve düğmeyi söyler (sessiz satır yok)", () => {
    const plan = createScanPlan();
    expect(plan).toEqual({ passes: [], count: 0 });
    const text = scanPlanText(plan);
    expect(text).toContain("geçiş beyanı yok");
    expect(text).toContain("Geçiş bitti");
    expect(text).toContain(PASS_DIRECTION_NOTE);
    expect(currentScanPass(plan)).toBeNull();
  });

  it("sıfırlama boş plana döner", () => {
    const { plan } = declareScanPass(createScanPlan(), { atCount: 40 });
    expect(plan.passes).toHaveLength(1);
    expect(resetScanPlan()).toEqual({ passes: [], count: 0 });
  });
});

describe("geçiş planı — beyan", () => {
  it("ilk geçiş: aralık ölçülen sayıdan, yön/seviye beyandan", () => {
    const { plan, pass, reason } = declareScanPass(createScanPlan(), {
      atCount: 120,
      direction: "+x",
      depthLevel: 2,
    });
    expect(reason).toBeNull();
    expect(pass).toMatchObject({
      index: 1,
      fromCount: 0,
      toCount: 120,
      measured: 120,
      direction: "+x",
      depthLevel: 2,
    });
    expect(scanPassText(pass)).toContain("geçiş 1");
    expect(scanPassText(pass)).toContain("120 ölçüm");
    expect(scanPassText(pass)).toContain("+X (beyan)");
    expect(scanPassText(pass)).toContain("operatör seviyesi 2 (beyan)");
    expect(plan.count).toBe(120);
  });

  it("ikinci geçiş öncekinin bittiği yerden başlar", () => {
    const first = declareScanPass(createScanPlan(), { atCount: 120 });
    const second = declareScanPass(first.plan, { atCount: 200, direction: "-x" });
    expect(second.pass).toMatchObject({ index: 2, fromCount: 120, toCount: 200, measured: 80 });
    expect(scanPlanText(second.plan, { atCount: 230 })).toContain("açık geçişte 30 ölçüm");
  });

  it("yeni ölçüm yoksa geçiş YAZILMAZ (sebep söylenir)", () => {
    const first = declareScanPass(createScanPlan(), { atCount: 120 });
    const same = declareScanPass(first.plan, { atCount: 120 });
    expect(same.pass).toBeNull();
    expect(same.reason).toContain("yeni ölçüm yok");
    expect(same.plan.passes).toHaveLength(1);
    // Sayı geriye de gitmez: aralık kapanış sayısında kalır.
    const back = declareScanPass(first.plan, { atCount: 10 });
    expect(back.pass).toBeNull();
    expect(back.plan.count).toBe(120);
  });

  it("tanınmayan yön ve listede olmayan seviye UYDURULMAZ", () => {
    expect(passDirection("kuzey")).toBeNull();
    expect(passDirection(" +X ")).toBe("+x");
    expect(passDirectionLabel(null)).toBe("beyan yok");
    expect(PASS_DIRECTIONS.map((d) => d.id)).toEqual(["+x", "-x", "+y", "-y"]);
    expect(passDepthLevel(9)).toBeNull();
    expect(passDepthLevel("3")).toBe(3);
    expect(PASS_DEPTH_LEVELS).toEqual([1, 2, 3, 4, 5]);
    const { plan } = declareScanPass(createScanPlan(), { atCount: 30, direction: "kuzey", depthLevel: 9 });
    expect(plan.passes[0]).toMatchObject({ direction: null, depthLevel: null });
    expect(scanPassText(plan.passes[0])).toContain("beyan yok");
  });
});

describe("geçiş planı — seviye ile ÖLÇÜLMÜŞ derinlik ayrı", () => {
  it("beyan edilen seviye ile tespit derinliği aynı cümlede karışmaz", () => {
    const { pass } = declareScanPass(createScanPlan(), { atCount: 50, depthLevel: 2 });
    expect(passDepthText(pass, { depthKnown: true, measuredDepth: 2.4 }))
      .toBe("operatör seviyesi 2 (beyan) · tespit derinliği 2.4 m (ölçülmüş)");
    expect(passDepthText(pass, { depthKnown: false }))
      .toBe("operatör seviyesi 2 (beyan) · tespit derinliği ölçülmedi");
    expect(passDepthText(null, null)).toContain("seviye");
  });
});
