/**
 * stageDepthFocus.test.js — modül standardı: HUD yaşam döngüsü + odak ölçeği.
 *
 * Sınır: HUD GÖRÜNÜRLÜĞÜ modülün, DERİNLİK ÖLÇEĞİ ölçümün. Ölçek çizilemiyorsa
 * (tek derinlik / ölçüm yok) bant temizlenir ama HUD açık kalır; modül kapısı
 * görünürlüğü ayrıca çağırmaz.
 *
 * Ölçülen iddialar:
 *  - Zincir CANLI 3B'nin kendi modellerinden gelir (focusCameraForDepths →
 *    depthScaleForFocus); bu modül ikinci bir kural yazmaz.
 *  - Ölçek görünürse HUD görünür olur ve model basılır.
 *  - Ölçek görünmezse yalnız ölçek temizlenir, HUD yine görünür ("uydurma bant
 *    yok" — chrome ölçüme bağlı değil).
 *  - `hide()` ölçeği VE HUD'u kapatır (tek kapanış kapısı; seçenek yok).
 *  - Sayı olmayan/`null` derinlikler elenir.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const calls = { visible: [], set: 0, clear: 0 };

vi.mock("../stageHud.js", () => ({
  setStageHudVisible: (on) => calls.visible.push(!!on),
  setStageDepthFocus: () => { calls.set += 1; },
  clearStageDepthFocus: () => { calls.clear += 1; },
}));

const { showStageDepthFocus, hideStageDepthFocus } = await import("../stageDepthFocus.js");
const { depthScaleForFocus } = await import("../../live/liveDepthScale.js");
const { focusCameraForDepths } = await import("../../live/liveFocusCamera.js");

beforeEach(() => {
  calls.visible.length = 0;
  calls.set = 0;
  calls.clear = 0;
});

describe("sahne standardı: odak derinlik ölçeği", () => {
  it("ölçülen çok derinlikte HUD görünür + model basılır (CANLI 3B zinciri)", () => {
    const model = showStageDepthFocus([1.2, 2.0, 3.0]);
    const expected = depthScaleForFocus(focusCameraForDepths([1.2, 2.0, 3.0]), [1.2, 2.0, 3.0]);
    expect(model.visible).toBe(true);
    expect(model.min).toBeCloseTo(expected.min, 6);
    expect(model.max).toBeCloseTo(expected.max, 6);
    expect(calls.set).toBe(1);
    expect(calls.clear).toBe(0);
    expect(calls.visible).toEqual([true]);
  });

  it("tek derinlikte ölçek temizlenir, HUD GÖRÜNÜR kalır", () => {
    const model = showStageDepthFocus([2.4]);
    expect(model.visible).toBe(false);
    expect(calls.clear).toBe(1);
    expect(calls.set).toBe(0);
    expect(calls.visible).toEqual([true]);
  });

  it("sayı olmayan derinlikler elenir (tek geçerli değer kalırsa ölçek yok, HUD görünür)", () => {
    showStageDepthFocus([null, undefined, "abc", 2.4, Number.NaN]);
    expect(calls.clear).toBe(1);
    expect(calls.set).toBe(0);
    expect(calls.visible).toEqual([true]);
  });

  it("boş liste ölçek çizmez, HUD görünürlüğünü modül kapısı belirler", () => {
    showStageDepthFocus([]);
    showStageDepthFocus(null);
    expect(calls.clear).toBe(2);
    expect(calls.set).toBe(0);
    expect(calls.visible).toEqual([true, true]);
  });

  it("hide: ölçeği temizler ve HUD'u kapatır (seçenek yok)", () => {
    hideStageDepthFocus();
    expect(calls.clear).toBe(1);
    expect(calls.visible).toEqual([false]);
  });
});
