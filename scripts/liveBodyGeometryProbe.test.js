import fs from "node:fs";

import { describe, expect, it } from "vitest";

import {
  bodyExtent,
  bodyGeometryRow,
  runBodyGeometryAudit,
  summariseRows,
} from "./liveBodyGeometryProbe.mjs";

const enabled = process.env.VOTEX_BODY_GEOMETRY_AUDIT === "1";

describe("gövde geometrisi sondası — sözleşme", () => {
  it("kutu gövde çapanın ORTASINDA durur (aşağı uzanım = yüksekliğin yarısı)", () => {
    const extent = bodyExtent({ shape: "grave", widthM: 2, lengthM: 1, depth: 2, depthKnown: true });
    // Yuvarlatılmış kutu bbox'ı ±0,01 m taşabilir: ölçüt MERKEZ.
    expect(Math.abs(extent.riseAboveAnchorM - extent.hangBelowAnchorM)).toBeLessThan(0.02);
    expect(Math.abs((extent.minY + extent.maxY) / 2)).toBeLessThan(0.02);
  });

  it("satır: ölçülen en/boy ve derinlik okunur, dar/uzun oranı hesaplanır", () => {
    const row = bodyGeometryRow(
      { shape: "unknown", type: "void", widthM: 0.4, lengthM: 0.6, depth: 2.4, depthKnown: true },
      { cellStepM: 0.5 },
    );
    expect(row.widthM).toBe(0.4);
    expect(row.lengthM).toBe(0.6);
    expect(row.depth).toBe(2.4);
    expect(row.cellsWide).toBeCloseTo(0.8, 6);
    expect(row.heightOverShort).toBeGreaterThan(0);
  });

  it("özet payları 0..1 arasındadır", () => {
    const summary = summariseRows([
      bodyGeometryRow({ shape: "grave", widthM: 1, lengthM: 1 }),
      bodyGeometryRow({ shape: "metal", widthM: 0.2, lengthM: 0.3 }),
    ]);
    expect(summary.count).toBe(2);
    for (const key of ["shareHangingFull", "shareCentered", "shareTall25", "shareTall4", "shareNarrow2cells"]) {
      expect(summary[key]).toBeGreaterThanOrEqual(0);
      expect(summary[key]).toBeLessThanOrEqual(1);
    }
  });
});

describe.skipIf(!enabled)("gövde geometrisi sondası — gerçek kayıtlar", () => {
  it("gerçek kayıtlarda ölçüm üretir", () => {
    // ÖNCE ölçümü dosyadan okunur (sonda kendi geçmişini uydurmaz).
    const beforePath = process.env.VOTEX_BODY_BEFORE;
    let before = null;
    if (beforePath) {
      try {
        before = JSON.parse(fs.readFileSync(beforePath, "utf-8"));
      } catch {
        before = null;
      }
    }
    const result = runBodyGeometryAudit({
      limit: Number(process.env.VOTEX_BODY_LIMIT) || 3,
      before,
    });
    console.log(result.text);
    expect(result.records.length).toBeGreaterThan(0);
    expect(result.overall.count).toBeGreaterThan(0);
  }, 120000);
});
