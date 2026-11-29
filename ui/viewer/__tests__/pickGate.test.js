/**
 * pickGate.test.js — GENEL yapı seçimi hattının MOD KAPISI.
 *
 * CANLI 3D sekmesinde tuvalin tıklaması/imleci canlı gövde hattınındır; genel
 * hat (`viewer/pick.js`) susmalıdır. Kilitlenen kural: kapı yokken davranış
 * değişmez (eski yol), kapı false derse hat hiçbir iş üretmez.
 */
import { afterEach, describe, expect, it } from "vitest";
import { setStructurePickGate, structurePickAllowed } from "../pick.js";

afterEach(() => setStructurePickGate(null));

describe("yapı seçimi mod kapısı", () => {
  it("kapı yokken hat açıktır (eski davranış)", () => {
    expect(structurePickAllowed()).toBe(true);
  });

  it("kapı false derse susar, açılınca geri gelir", () => {
    let liveOpen = true;
    setStructurePickGate(() => !liveOpen);
    expect(structurePickAllowed()).toBe(false);
    liveOpen = false;
    expect(structurePickAllowed()).toBe(true);
  });

  it("kapı temizlenince eski davranışa döner", () => {
    setStructurePickGate(() => false);
    expect(structurePickAllowed()).toBe(false);
    setStructurePickGate(null);
    expect(structurePickAllowed()).toBe(true);
  });
});
