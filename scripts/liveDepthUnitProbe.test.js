import fs from "node:fs";

import { describe, expect, it } from "vitest";

import {
  analysisClaimsMetre,
  claimsMetre,
  comparableClaims,
  depthClaimRow,
  depthUnitOfSource,
  runDepthUnitAudit,
  summariseClaims,
} from "./liveDepthUnitProbe.mjs";

const enabled = process.env.VOTEX_DEPTH_UNIT_AUDIT === "1";

describe("derinlik birimi sondası — sözleşme", () => {
  it("birim kaynağı: nokta ölçümü metre, adım ızgarası çerçeve", () => {
    expect(depthUnitOfSource("points")).toBe("m");
    expect(depthUnitOfSource("step-grid")).toBe("frame");
    expect(depthUnitOfSource(null)).toBe("frame");
  });

  it("metre iddiası yalnız sayıdan sonra ' m' varsa doğrudur", () => {
    expect(claimsMetre("6,1 m derinlik")).toBe(true);
    expect(claimsMetre("6,1 m")).toBe(true);
    expect(claimsMetre("6,1 birim derinlik")).toBe(false);
    expect(claimsMetre("derinlik belirsiz")).toBe(false);
    expect(claimsMetre("1,0 × 4,0 m")).toBe(true); // ölçü satırı ayrı ölçülür
  });

  it("künyede metre iddiası aralık cümlesinden okunur", () => {
    expect(analysisClaimsMetre("analiz: 30 hücre · derinlik 0,5–6,2 m (kalibrasyonsuz görünür derinlik)")).toBe(true);
    expect(analysisClaimsMetre("analiz: 30 hücre · derinlik 0,5–6,2 birim (kalibrasyonsuz görünür derinlik)")).toBe(false);
  });

  it("satır: derinlik, sahne y'si ve iddia bayrakları birlikte okunur", () => {
    const row = depthClaimRow(
      { shape: "metal", type: "metal", depth: 6, depthKnown: true, y: -6, widthM: 1, lengthM: 4 },
      { frameSpan: 30 },
    );
    expect(row.depth).toBe(6);
    expect(row.sceneY).toBe(-6);
    expect(row.depthOverSpan).toBeCloseTo(0.2, 6);
    expect(row.depthText).toContain("derinlik");
    expect(typeof row.depthMetre).toBe("boolean");
    expect(typeof row.sceneMetre).toBe("boolean");
  });

  it("özet: metre iddiası sayısı ve payı tespit sayısıyla tutarlı", () => {
    const rows = [
      depthClaimRow({ shape: "metal", depth: 6, depthKnown: true, y: -6, widthM: 1, lengthM: 4 }, { frameSpan: 30 }),
      depthClaimRow({ shape: "unknown", depth: 2, depthKnown: true, y: -2, widthM: 1, lengthM: 1 }, { frameSpan: 30 }),
    ];
    const summary = summariseClaims(rows);
    expect(summary.count).toBe(2);
    expect(summary.depthMetreClaims).toBeLessThanOrEqual(2);
    expect(summary.medianDepth).toBe(4);
    expect(summary.medianDepthOverSpan).toBeCloseTo(0.134, 3);
  });

  it("önce/sonra yalnız aynı tespit sayısındaki kayıtları eşler", () => {
    const before = {
      records: [
        { name: "a", rows: [{ depth: 6, depthMetre: true }, { depth: 2, depthMetre: true }], analysisMetre: true },
        { name: "b", rows: [{ depth: 3, depthMetre: true }], analysisMetre: true },
      ],
    };
    const result = {
      records: [
        { name: "a", rows: [{ depth: 6, depthMetre: false }, { depth: 2, depthMetre: false }], analysisMetre: false },
        { name: "b", rows: [], analysisMetre: false },
      ],
    };
    const pair = comparableClaims(before, result);
    expect(pair.count).toBe(1);
    expect(pair.excluded).toBe(1);
    expect(pair.before.depthMetreClaims).toBe(2);
    expect(pair.after.depthMetreClaims).toBe(0);
    expect(pair.beforeAnalysisMetre).toBe(1);
    expect(pair.afterAnalysisMetre).toBe(0);
  });
});

describe.skipIf(!enabled)("derinlik birimi sondası — gerçek kayıtlar", () => {
  it("gerçek kayıtlarda iddia ölçümü üretir", () => {
    // ÖNCE ölçümü dosyadan okunur (sonda kendi geçmişini uydurmaz).
    const beforePath = process.env.VOTEX_DEPTH_BEFORE;
    let before = null;
    if (beforePath) {
      try {
        before = JSON.parse(fs.readFileSync(beforePath, "utf-8"));
      } catch {
        before = null;
      }
    }
    const result = runDepthUnitAudit({
      limit: Number(process.env.VOTEX_DEPTH_LIMIT) || 3,
      before,
    });
    console.log(result.text);
    expect(result.records.length).toBeGreaterThan(0);
    expect(result.overall.count).toBeGreaterThan(0);
  }, 120000);
});
