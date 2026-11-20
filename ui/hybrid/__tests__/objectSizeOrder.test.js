import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_OBJECT_SIZE_ORDER,
  footprintAreaM2,
  normaliseObjectSizeOrder,
  objectSizeOrderEnabled,
  sortByFootprintDesc,
} from "../objectSizeOrder.js";
import { objectRows } from "../objectSummary.js";
import { rememberLiveSizeOrder, readUiMemory } from "../../app/uiMemory.js";

const ROOT = new URL("../../../", import.meta.url);
const INDEX_HTML = readFileSync(new URL("index.html", ROOT), "utf8");

function det(widthM, lengthM, extra = {}) {
  return { type: "metal", shape: "metal", x: 0, y: -1, z: 0, widthM, lengthM, zScore: 1, confidence: 0.5, ...extra };
}

describe("objectSizeOrder — sıra sözlüğü", () => {
  it("kayıt yok/bozuk → AÇIK; yalnız tam 'off' kapatır", () => {
    expect(DEFAULT_OBJECT_SIZE_ORDER).toBe("size");
    expect(normaliseObjectSizeOrder(undefined)).toBe("size");
    expect(normaliseObjectSizeOrder("")).toBe("size");
    expect(normaliseObjectSizeOrder("kapali")).toBe("size");
    expect(normaliseObjectSizeOrder(0)).toBe("size");
    expect(normaliseObjectSizeOrder(false)).toBe("size");
    expect(normaliseObjectSizeOrder("off")).toBe("off");
  });

  it("kapı tek anlamlı: 'size' açık, 'off' kapalı", () => {
    expect(objectSizeOrderEnabled("size")).toBe(true);
    expect(objectSizeOrderEnabled(null)).toBe(true);
    expect(objectSizeOrderEnabled("off")).toBe(false);
  });
});

describe("objectSizeOrder — ayak izi", () => {
  it("alan = widthM × lengthM; eksik/okunamayan kenar null (0 sayılmaz)", () => {
    expect(footprintAreaM2({ widthM: 2, lengthM: 3 })).toBe(6);
    expect(footprintAreaM2({ widthM: 0.5, lengthM: 0.5 })).toBeCloseTo(0.25, 9);
    expect(footprintAreaM2({ widthM: 2 })).toBeNull();
    expect(footprintAreaM2({ widthM: null, lengthM: 3 })).toBeNull();
    expect(footprintAreaM2({ widthM: 0, lengthM: 3 })).toBeNull();
    expect(footprintAreaM2({ widthM: "x", lengthM: 3 })).toBeNull();
    expect(footprintAreaM2(null)).toBeNull();
  });

  it("büyük → orta → küçük; ölçüsüzler sonda; girdi mutasyona uğramaz", () => {
    const small = { widthM: 0.3, lengthM: 0.3 };
    const big = { widthM: 4, lengthM: 2 };
    const medium = { widthM: 1, lengthM: 1 };
    const unknown = { widthM: null, lengthM: null };
    const input = [small, unknown, medium, big];
    const out = sortByFootprintDesc(input);
    expect(out[0]).toBe(big);
    expect(out[1]).toBe(medium);
    expect(out[2]).toBe(small);
    expect(out[3]).toBe(unknown);
    expect(input[0]).toBe(small); // girdi korunur
  });

  it("eşit alanlı obje kendi sırasını korur (kararlı sıralama)", () => {
    const a = { widthM: 1, lengthM: 2, tag: "a" };
    const b = { widthM: 2, lengthM: 1, tag: "b" };
    expect(sortByFootprintDesc([a, b]).map((x) => x.tag)).toEqual(["a", "b"]);
  });
});

describe("objectSizeOrder — objectRows bağlantısı", () => {
  it("açıkken satırlar büyükten küçüğe; kapalıyken güç sırası korunur", () => {
    const list = [
      det(0.3, 0.3, { tier: "confirmed", zScore: 9 }),
      det(4, 2, { tier: "noise", zScore: 1 }),
      det(1, 1, { tier: "candidate", zScore: 5 }),
    ];
    const sized = objectRows(list, { sizeOrder: true }).rows;
    expect(sized.map((r) => Math.round(footprintAreaM2(r)))).toEqual([8, 1, 0]);
    const legacy = objectRows(list).rows;
    // Varsayılan (kapalı) yol DEĞİŞMEDİ: güçlü → orta → zayıf.
    expect(legacy.map((r) => r.strengthRank)).toEqual([3, 2, 1]);
  });

  it("birleşik gövde satırları da büyükten küçüğe sıralanır", () => {
    const list = [det(0.4, 0.4, { id: 0 }), det(0.4, 0.4, { id: 1 })];
    const small = { merged: true, members: [0], memberCount: 1, widthM: 0.4, lengthM: 0.4, x: 0, z: 0 };
    const big = { merged: true, members: [1], memberCount: 1, widthM: 3, lengthM: 2, x: 1, z: 1 };
    const rows = objectRows(list, { bodies: [small, big], sizeOrder: true }).rows;
    // Gövde satırı üstte, üyesi GİRİNTİLİ altında; gövdeler büyükten küçüğe.
    const bodies = rows.filter((row) => row.merged);
    expect(bodies.map((row) => Number(footprintAreaM2(row).toFixed(2)))).toEqual([6, 0.16]);
    expect(rows[0].merged).toBe(true);
    expect(rows[1].parentBody).toBe(true);
  });
});

describe("objectSizeOrder — panel bağlantısı", () => {
  it("index.html iki radyo taşır ve varsayılan AÇIK gelir", () => {
    expect(INDEX_HTML).toContain('id="live-size-order-size"');
    expect(INDEX_HTML).toContain('id="live-size-order-off"');
    const on = INDEX_HTML.slice(INDEX_HTML.indexOf('id="live-size-order-size"'), INDEX_HTML.indexOf('id="live-size-order-size"') + 200);
    expect(on).toContain("checked");
  });

  it("uiMemory tercihi 'off' dışında AÇIK saklar", () => {
    const storage = new Map();
    const fake = {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
    };
    rememberLiveSizeOrder("off", fake);
    expect(readUiMemory(fake).liveSizeOrder).toBe("off");
    rememberLiveSizeOrder(undefined, fake);
    expect(readUiMemory(fake).liveSizeOrder).toBe("size");
  });
});
