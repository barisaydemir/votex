import { describe, expect, it } from "vitest";

import { measurePlacement, placementOf } from "./structurePlacementProbe.mjs";

const RUN = process.env.VOTEX_STRUCTURE_PLACEMENT === "1";

describe("placementOf — çizim kotası kuralı", () => {
  it("dikey gövde yüzeyden başlar (y=0), derinliği korunur", () => {
    const p = placementOf({ type: "metal", shape: "column", depth: 7.4, y: -7.4 });
    expect(p.vertical).toBe(true);
    expect(p.bodyY).toBe(0);
    expect(p.depth).toBeCloseTo(7.4, 6);
    // Dikey gövde "yüzeye yakın" SAYILMAZ: kural gereği yüzeyden başlar.
    expect(p.nearSurface).toBe(false);
  });

  it("yatay gövde derinlik kotasına oturur", () => {
    const p = placementOf({ type: "metal", shape: "metal", depth: 8, y: -8 });
    expect(p.vertical).toBe(false);
    expect(p.bodyY).toBe(-8);
    expect(p.nearSurface).toBe(false);
  });

  it("derinlik > 3 m iken kotası 2 m'nin içindeyse yüzeyde sayılır", () => {
    expect(placementOf({ shape: "metal", depth: 8, y: -1 }).nearSurface).toBe(true);
    expect(placementOf({ shape: "metal", depth: 2, y: -1 }).nearSurface).toBe(false);
  });

  it("derinlik okunamazsa karar verilmez", () => {
    const p = placementOf({ shape: "metal", depth: null, y: null });
    expect(p.nearSurface).toBe(false);
    expect(p.depth).toBeNull();
  });

  it("tünel biçimi yalnız shape/type tünel ise sayılır", () => {
    expect(placementOf({ shape: "tunnel", type: "trace" }).tunnelLike).toBe(true);
    expect(placementOf({ shape: "metal", type: "metal" }).tunnelLike).toBe(false);
  });
});

describe.skipIf(!RUN)("yapı yerleşimi — 40 sabit kayıt", () => {
  it("tür/biçim/kota dağılımını yazar", () => {
    const result = measurePlacement(Number(process.env.VOTEX_VERTICAL_DIAG_ROWS || 40));
    console.log(JSON.stringify(result, null, 2));
    expect(result.records).toBeGreaterThan(0);
  }, 900_000);
});
