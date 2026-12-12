import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { RECORD_DIR, planOfRecord, renderPlanSvg, writePlanSvg } from "./buildingPlanImage.mjs";

const RECORD = path.join(RECORD_DIR, "cihaz-ble-20261209-220630-350.bin");
const present = fs.existsSync(RECORD);

describe.skipIf(!present)("bina çizimi — plan görseli (üretim çıktısı)", () => {
  it("son tur çizimi yapısal iddia göstermez; iz ve metal görünür", () => {
    const plan = planOfRecord(RECORD);
    const types = plan.detections.reduce((acc, det) => {
      acc[det.type] = (acc[det.type] || 0) + 1;
      return acc;
    }, {});
    expect(types.tunnel || 0).toBe(0);
    expect(types.void || 0).toBe(0);
    expect(types.chamber || 0).toBe(0);
    expect(types.trace || 0).toBeGreaterThan(0);
    expect(types.metal || 0).toBeGreaterThan(0);
    const svg = renderPlanSvg(plan, 600);
    expect(svg).toContain("ÜRETİM ÇİZİMİ");
    expect(svg).toContain("manyetik iz — yapı doğrulanmadı");
    expect(svg).not.toContain(">TÜNEL<");
  });

  it("plan SVG dosyasını rapora yazar", () => {
    const { outPath, svg } = writePlanSvg(RECORD);
    expect(fs.existsSync(outPath)).toBe(true);
    expect(svg.length).toBeGreaterThan(1000);
  });
});
