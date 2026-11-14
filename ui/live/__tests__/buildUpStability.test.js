/**
 * buildUpStability.test.js — hayalet önerisi tekrar/kararlılık kapısı.
 *
 * Operatör onayı yoktur: aynı öneri ardışık analiz/dilimlerde görülmedikçe
 * `visible` içine girmez. Tek karelik öneri ilk turda gizlenir; ikinci
 * ardışık turda görünür.
 */

import { describe, expect, it } from "vitest";

import {
  BUILD_UP_STABILITY_CONFIRMATIONS,
  createBuildUpStabilityGate,
  sameBuildUpProposal,
} from "../buildUpStability.js";

const proposal = (overrides = {}) => ({
  x: 2,
  z: 3,
  widthM: 2,
  lengthM: 2,
  ...overrides,
});

const step = { stepM: 0.5 };

describe("sameBuildUpProposal", () => {
  it("eksik köşe ve boyutlar tolerans içindeyse aynı öneridir", () => {
    expect(sameBuildUpProposal(proposal(), proposal({ x: 2.6, z: 3.2 }), step)).toBe(true);
  });

  it("eksik köşe toleransı aşarsa aynı öneri sayılmaz", () => {
    expect(sameBuildUpProposal(proposal(), proposal({ x: 3.2 }), step)).toBe(false);
  });

  it("boyut oranı sınırı aşarsa aynı öneri sayılmaz", () => {
    expect(sameBuildUpProposal(proposal(), proposal({ widthM: 4.1 }), step)).toBe(false);
  });

  it("tespit indeksi kimlik değildir", () => {
    expect(sameBuildUpProposal(
      proposal({ detectionIndex: 0 }),
      proposal({ detectionIndex: 9, x: 2.2 }),
      step,
    )).toBe(true);
  });
});

describe("createBuildUpStabilityGate", () => {
  it("tek karelik öneriyi göstermez", () => {
    const gate = createBuildUpStabilityGate();
    const first = gate.update([proposal()], step);
    expect(first.visible).toEqual([]);
    expect(first.pendingCount).toBe(1);
    expect(first.confirmations).toBe(BUILD_UP_STABILITY_CONFIRMATIONS);
  });

  it("aynı öneri ikinci ardışık analizde görünür", () => {
    const gate = createBuildUpStabilityGate();
    gate.update([proposal()], step);
    const second = gate.update([proposal({ x: 2.2, z: 3.1 })], step);
    expect(second.visible).toHaveLength(1);
    expect(second.visibleCount).toBe(1);
    expect(second.pendingCount).toBe(0);
  });

  it("öneri bir tur kaybolursa seri sıfırlanır", () => {
    const gate = createBuildUpStabilityGate();
    gate.update([proposal()], step);
    gate.update([], step);
    const again = gate.update([proposal()], step);
    expect(again.visible).toEqual([]);
    expect(again.pendingCount).toBe(1);
  });

  it("arada farklı bir öneri varsa ilk öneri onaylanmaz", () => {
    const gate = createBuildUpStabilityGate();
    gate.update([proposal()], step);
    gate.update([proposal({ x: 7, z: 7 })], step);
    const again = gate.update([proposal()], step);
    expect(again.visible).toEqual([]);
  });

  it("birden çok öneriyi bağımsız izler", () => {
    const gate = createBuildUpStabilityGate();
    gate.update([proposal(), proposal({ x: 7, z: 7 })], step);
    const second = gate.update([
      proposal({ x: 2.1 }),
      proposal({ x: 7.1, z: 7.1 }),
    ], step);
    expect(second.visible).toHaveLength(2);
  });

  it("reset sonrası ilk tur yine gizlidir", () => {
    const gate = createBuildUpStabilityGate();
    gate.update([proposal()], step);
    gate.update([proposal()], step);
    gate.reset();
    expect(gate.update([proposal()], step).visible).toEqual([]);
  });

  it("onay eşiği en az iki ardışık turdur", () => {
    const gate = createBuildUpStabilityGate({ confirmations: 1 });
    expect(gate.confirmations).toBe(2);
    expect(gate.update([proposal()], step).visible).toEqual([]);
  });
});
