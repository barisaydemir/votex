/**
 * buildUpStabilityPolicy.test.js — üretim dışı karşılaştırma politikaları.
 *
 * Üretim kapısı 2/2 ardışıktır; bu testler yalnız ölçüm matrisinin boşluk,
 * eşleme ve kimlik varyantlarını doğrular.
 */

import { describe, expect, it } from "vitest";

import {
  STABILITY_POLICIES,
  createBuildUpStabilityPolicyGate,
  samePolicyProposal,
} from "../buildUpStabilityPolicy.js";

const proposal = (overrides = {}) => ({
  x: 2,
  z: 3,
  widthM: 2,
  lengthM: 2,
  ...overrides,
});
const step = { stepM: 0.5 };

describe("policy sözleşmesi", () => {
  it("üretim politikası 2/2 ardışıktır", () => {
    expect(STABILITY_POLICIES[0].id).toContain("2/2");
    const gate = createBuildUpStabilityPolicyGate(STABILITY_POLICIES[0]);
    expect(gate.update([proposal()], step).visible).toEqual([]);
    expect(gate.update([proposal()], step).visible).toHaveLength(1);
  });

  it("2/3 bir boşlukta adayı korur", () => {
    const gate = createBuildUpStabilityPolicyGate(STABILITY_POLICIES[1]);
    gate.update([proposal()], step);
    gate.update([], step);
    expect(gate.update([proposal()], step).visible).toHaveLength(1);
  });

  it("2/2 bir boşlukta seriyi sıfırlar", () => {
    const gate = createBuildUpStabilityPolicyGate(STABILITY_POLICIES[0]);
    gate.update([proposal()], step);
    gate.update([], step);
    const again = gate.update([proposal()], step);
    expect(again.visible).toEqual([]);
    expect(again.pendingCount).toBe(1);
  });

  it("3/4 üç eşleşmeden önce göstermez", () => {
    const gate = createBuildUpStabilityPolicyGate(STABILITY_POLICIES[2]);
    expect(gate.update([proposal()], step).visible).toEqual([]);
    expect(gate.update([proposal()], step).visible).toEqual([]);
    expect(gate.update([proposal()], step).visible).toHaveLength(1);
  });

  it("boyut kimliği eksik köşe kaymasını yok sayar", () => {
    const gate = createBuildUpStabilityPolicyGate(STABILITY_POLICIES[5]);
    gate.update([proposal()], step);
    const second = gate.update([proposal({ x: 7, z: 7 })], step);
    expect(second.visible).toHaveLength(1);
  });

  it("geniş eşleme toleransı daha uzak köşeyi eşler", () => {
    expect(samePolicyProposal(
      proposal(),
      proposal({ x: 2.9 }),
      STABILITY_POLICIES[4],
      step,
    )).toBe(true);
    expect(samePolicyProposal(
      proposal(),
      proposal({ x: 2.9 }),
      STABILITY_POLICIES[0],
      step,
    )).toBe(false);
  });

  it("decay politikası ikinci eşleşmede eşiği geçer", () => {
    const gate = createBuildUpStabilityPolicyGate(STABILITY_POLICIES[6]);
    expect(gate.update([proposal()], step).visible).toEqual([]);
    const second = gate.update([proposal()], step);
    expect(second.visible).toHaveLength(1);
    expect(second.threshold).toBe(1.5);
  });

  it("reset sonrası aday geçmişi temizlenir", () => {
    const gate = createBuildUpStabilityPolicyGate(STABILITY_POLICIES[1]);
    gate.update([proposal()], step);
    gate.reset();
    expect(gate.update([proposal()], step).visible).toEqual([]);
  });
});
