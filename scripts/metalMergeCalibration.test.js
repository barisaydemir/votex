import { describe, expect, it } from "vitest";

import {
  METAL_MERGE_CANDIDATES,
  calibrateMetalGap,
  candidateTable,
  gapBands,
  metalPairGaps,
  pairCompatible,
  runMetalMergeAudit,
  writeMetalMergeReport,
} from "./metalMergeCalibration.mjs";

const cell = (x, z, extra = {}) => ({
  type: "metal",
  x,
  z,
  widthM: 0.5,
  lengthM: 0.5,
  depthKnown: true,
  depth: 1,
  ...extra,
});

describe("metalMergeCalibration — saf ölçüm", () => {
  it("kutu boşluğunu ölçer; değen çift 0, uzak çift mesafeyi verir", () => {
    const gaps = metalPairGaps([cell(0, 0), cell(0.5, 0), cell(3, 0)]);
    // 0,5 m kutular: merkez 0,5 → değme 0; merkez 3 → 2,5 m.
    expect(gaps.sort((a, b) => a - b)).toEqual([0, 2, 2.5]);
  });

  it("farklı kutup ve derinlik uyumsuz çift ölçülmez", () => {
    const gaps = metalPairGaps([
      cell(0, 0, { sign: 1 }),
      cell(0.5, 0, { sign: -1 }),
      cell(0, 0.5, { depth: 5 }),
      cell(0.5, 0.5, { depth: 5 }),
    ]);
    // Yalnız son iki metal uyumlu ve değiyor.
    expect(gaps).toEqual([0]);
    expect(pairCompatible(cell(0, 0, { sign: 1 }), cell(0, 0, { sign: -1 }))).toBe(false);
  });

  it("boşluk bantları aday eşiklerle aynı sınırlarda sayılır", () => {
    const bands = gapBands([0, 0.4, 0.5, 1.2, 2.2, 7]);
    expect(bands.map((band) => band.count)).toEqual([3, 0, 1, 0, 1, 1]);
  });

  it("aday tablosu eşikle birlikte büyür ve eşik sınırı metre yazar", () => {
    const metals = [cell(0, 0), cell(1.2, 0), cell(2.4, 0)];
    // Hücre 1 m: 0,5 m kutu, merkez aralığı 1,2 → boşluk 0,7 m.
    const table = candidateTable(metals, { frame: { widthM: 10, lengthM: 10 }, gridRes: 10 });
    expect(table.map((row) => row.cells)).toEqual([...METAL_MERGE_CANDIDATES]);
    expect(table.find((row) => row.cells === 0.5).grouped).toBe(0);
    expect(table.find((row) => row.cells === 1).grouped).toBe(3);
    expect(table.find((row) => row.cells === 1).gapLimitM).toBe(1);
  });
});

describe("metalMergeCalibration — kalibrasyon kuralı", () => {
  const frame = { widthM: 10, lengthM: 10 };
  const run = (metals, gridRes = 10) => ({ metals, frame, gridRes, stepM: 10 / gridRes });

  it("ağ içi boşlukları kapsayan EN KÜÇÜK adayı seçer", () => {
    // Ağ: 0,5 m aralıklı dört metal (boşluk 0) + ayrı metal 3 m ötede (boşluk 2,5).
    const metals = [cell(0, 0), cell(1, 0), cell(2, 0), cell(3, 0), cell(8, 0)];
    const out = calibrateMetalGap([run(metals)]);
    expect(out.bounded).toBe(1);
    expect(out.chosen).toBe(0.5);
  });

  it("ağ içi boşluk 1 hücreyi aşıyorsa daha geniş adayı seçer", () => {
    // Ağ içi boşluk 0,7 m (merkez 1,2; kutu 0,5) → 0,5 hücre yetmez, 1 hücre yeter.
    const metals = [cell(0, 0), cell(1.2, 0), cell(2.4, 0), cell(9, 0)];
    const out = calibrateMetalGap([run(metals)]);
    expect(out.chosen).toBe(1);
  });

  it("ağ dışında metal yoksa üst sınır ölçülmez; oy verilmez (eşik uydurulmaz)", () => {
    const metals = [cell(0, 0), cell(0.5, 0), cell(1, 0)];
    const out = calibrateMetalGap([run(metals)]);
    expect(out.bounded).toBe(0);
    expect(out.noInter).toBe(1);
    expect(out.chosen).toBe(null);
  });

  it("aday aralıkta yoksa hüküm null (mevcut eşik korunur)", () => {
    // Ağ içi boşluk 2,2 m: hiçbir aday hem kapsar hem ayrı metale atlamaz.
    const metals = [cell(0, 0), cell(2.7, 0), cell(3.5, 0)];
    const out = calibrateMetalGap([run(metals)]);
    expect(out.chosen).toBe(null);
  });
});

const enabled = process.env.VOTEX_METAL_MERGE_AUDIT === "1";

describe.skipIf(!enabled)("metal birleştirme — gerçek kayıtlarda eşik ölçümü", () => {
  it("kayıtlarda metal boşluk dağılımını ve aday tabloyu üretir", () => {
    const result = runMetalMergeAudit({ limit: Number(process.env.VOTEX_METAL_MERGE_LIMIT) || 12 });
    const paths = writeMetalMergeReport(result);
    const { rows, ...summary } = result.calibration;
    console.log(JSON.stringify({ ...summary, detailRows: rows.length }, null, 2));
    for (const row of result.runs) {
      if (row.error) { console.log(`${row.name}: ${row.error}`); continue; }
      if (row.metals < 2) continue;
      console.log(
        `${row.name} · metal ${row.metals} · adım ${row.stepM} m · boşluk ${JSON.stringify(row.gapStats)}`
        + ` · ${row.candidates.map((c) => `${c.cells}h:${c.bodies}/${c.grouped}/${c.largest}`).join(" ")}`,
      );
    }
    console.log(`rapor: ${paths.mdPath}`);
    expect(result.runs.length).toBeGreaterThan(0);
  }, 300000);
});
