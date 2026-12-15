import { describe, expect, it } from "vitest";
import {
  BREAK_EVENT_JUMP,
  BREAK_GAP_ROWS,
  BREAK_MIN_SHIFT,
  breakLevelOffsets,
} from "../breakLeveling.js";

/** Deterministik gürültü (±30, kaşık testindeki duruş sd'si mertebesi). */
function noise(i) {
  return ((i * 7919) % 61) - 30;
}

/** `levelAt(row)` tabanı + gürültü; `skip(row)` true ise satır atılmış (dönme). */
function samples(count, levelAt, { skip = () => false, extra = () => 0, metal = () => false } = {}) {
  const out = [];
  for (let row = 0; row < count; row += 1) {
    if (skip(row)) continue;
    out.push({ row, value: levelAt(row) + noise(row) + extra(row), metal: metal(row) });
  }
  return out;
}

describe("breakLeveling — kırılmanın iki yanı süreklilikle seviyelenir", () => {
  it("kaşık testi deseni: sıçrama sonrası kalıcı +200 kayma geri alınır", () => {
    // 0–299 taban 0; 300–320 kaşık (−1500 ↔ +500); 321'den sonra taban +200.
    const list = samples(700, (r) => (r > 320 ? 200 : 0), {
      extra: (r) => (r >= 300 && r <= 320 ? (r % 2 ? -1500 : 500) : 0),
    });
    const out = breakLevelOffsets(list);
    expect(out.applied).toBe(1);
    const shift = out.breaks.find((b) => b.applied).shift;
    expect(Math.abs(shift - 200)).toBeLessThan(30);
    expect(out.offsetAt(100)).toBe(0);
    expect(Math.abs(out.offsetAt(600) - 200)).toBeLessThan(30);
  });

  it("YAVAŞ gelişen anomali (olay sayılmaz) bitince eski tabana dönüş kayma sanılmaz", () => {
    // Ölçülen kusur (…20261213-234656-838): taban −32, anomali −754'e yavaşça
    // iniyor, sonra hızla dönüyor; kural dönüşü +734 kayma sanıyordu.
    const levelAt = (r) => {
      if (r < 300) return 0;
      if (r < 500) return -700 * ((r - 300) / 200);
      return 0;
    };
    const list = samples(1000, levelAt, { extra: (r) => (r >= 505 && r <= 515 ? 1500 : 0) });
    const out = breakLevelOffsets(list);
    expect(out.applied).toBe(0);
    expect(out.breaks.some((b) => b.reason === "eski tabana döndü")).toBe(true);
    expect(out.offsetAt(900)).toBe(0);
  });

  it("kesinleşme kipi: arama penceresi dolmamış son kırılma bekler, dolunca uygulanır", () => {
    const make = (count) => samples(count, (r) => (r > 320 ? 200 : 0), {
      extra: (r) => (r >= 300 && r <= 320 ? (r % 2 ? -1500 : 500) : 0),
    });
    const early = breakLevelOffsets(make(420), { settledOnly: true });
    expect(early.pending).toBe(1);
    expect(early.applied).toBe(0);
    const late = breakLevelOffsets(make(700), { settledOnly: true });
    expect(late.pending).toBe(0);
    expect(late.applied).toBe(1);
  });

  it("geri dönen yerel anomali seviyelenmez (iki yan aynı)", () => {
    const list = samples(700, () => 0, { extra: (r) => (r >= 300 && r < 330 ? -900 : 0) });
    const out = breakLevelOffsets(list);
    expect(out.breaks.length).toBeGreaterThan(0);
    expect(out.applied).toBe(0);
    expect(out.offsetAt(650)).toBe(0);
  });

  it("dönüş (ardışık atılan satırlar) sonrası yön ofseti seviyelenir", () => {
    const list = samples(700, (r) => (r > 360 ? -1100 : 0), { skip: (r) => r >= 340 && r <= 360 });
    const out = breakLevelOffsets(list);
    expect(out.applied).toBe(1);
    expect(out.breaks[0].kind).toContain("dönme");
    expect(Math.abs(out.offsetAt(500) + 1100)).toBeLessThan(30);
  });

  it("tek satırlık jiroskop sıçraması (±255) kırılma sayılmaz", () => {
    const skipped = new Set([150, 400, 610]);
    const list = samples(700, () => 0, { skip: (r) => skipped.has(r) });
    expect(BREAK_GAP_ROWS).toBeGreaterThan(1);
    const out = breakLevelOffsets(list);
    expect(out.breaks).toEqual([]);
  });

  it("küçük fark (< eşik) ve yavaş kayma dokunulmaz", () => {
    const list = samples(700, (r) => (r > 320 ? BREAK_MIN_SHIFT / 2 : 0) + r * 0.1, {
      extra: (r) => (r === 310 ? -BREAK_EVENT_JUMP * 3 : 0),
    });
    const out = breakLevelOffsets(list);
    expect(out.applied).toBe(0);
  });

  it("pusula metal bayrağı da kırılmadır; birikimli iki kayma ikisi de geri alınır", () => {
    const list = samples(1000, (r) => (r > 330 ? 150 : 0) + (r > 680 ? -300 : 0), {
      metal: (r) => (r >= 300 && r <= 330) || (r >= 650 && r <= 680),
    });
    const out = breakLevelOffsets(list);
    expect(out.applied).toBe(2);
    expect(Math.abs(out.offsetAt(500) - 150)).toBeLessThan(30);
    expect(Math.abs(out.offsetAt(900) + 150)).toBeLessThan(30);
  });

  it("bir yanda sakin okuma yoksa seviyelemez, sebebini yazar", () => {
    const list = samples(310, (r) => (r > 300 ? 500 : 0), {
      extra: (r) => (r >= 295 && r <= 300 ? -2000 : 0),
    });
    const out = breakLevelOffsets(list);
    expect(out.applied).toBe(0);
    expect(out.breaks.some((b) => b.reason.includes("sakin"))).toBe(true);
  });
});
