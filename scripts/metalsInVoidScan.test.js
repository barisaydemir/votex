/**
 * metalsInVoidScan.test.js — tüm kayıt taraması (opt-in).
 *
 * Düz koşumda yalnız liste/özet sözleşmesi ölçülür. Gerçek tarama
 * `VOTEX_METALS_VOID_SCAN=1` ile açılır (üretim modülleri JSON içe aktarır).
 */
import { describe, expect, it } from "vitest";
import { listRecordings, scanMetalsInVoid, scanReportText, scanSummaryText, writeScanReport } from "./metalsInVoidScan.mjs";

describe("scanMetalsInVoid sözleşmesi", () => {
  it("olmayan klasörde dosya listesi boş döner (uydurma yok)", () => {
    const { files } = listRecordings("Z:/yok-boyle-bir-klasor");
    expect(files).toEqual([]);
  });

  it("rapor metni etiket sözcüğünü ve tabloyu taşır", () => {
    const text = scanReportText({
      root: "C:/kayit",
      sensitivity: 50,
      totals: { files: 1, measured: 1, errors: 0, metals: 2, voids: 1, inside: 1, depthBlocked: 0, runsWithVoids: 1, runsTouching: 0, insideRuns: 1, labels: ["BOŞLUK İÇİ METAL"] },
      hits: [{ name: "a.bin", metals: 2, voids: 1, inside: 1, insideLabels: ["BOŞLUK İÇİ METAL"], nearestGapM: 0 }],
      depthHits: [],
      rows: [{ name: "a.bin", metals: 2, voids: 1, inside: 1, nearestGapM: 0 }],
    });
    expect(text).toContain("BOŞLUK İÇİ METAL");
    expect(text).toContain("| a.bin | 2 | 1 | 1 |");
    expect(text).toContain("içinde: 1");
  });

  it("özet metni sayıları taşır", () => {
    const text = scanSummaryText({
      sensitivity: 50,
      totals: { files: 2, measured: 2, errors: 0, metals: 3, voids: 1, inside: 0, depthBlocked: 0, runsWithVoids: 1, runsTouching: 0 },
      hits: [],
      depthHits: [],
    });
    expect(text).toContain("2/2 kayıt");
    expect(text).toContain("içinde 0");
    expect(text).toContain("ETİKETLİ koşum: 0");
  });
});

const enabled = process.env.VOTEX_METALS_VOID_SCAN === "1";
describe.skipIf(!enabled)("gerçek kayıt taraması (opt-in)", () => {
  it("tüm kayıtları tarar ve etiketli koşumları yazar", async () => {
    const result = scanMetalsInVoid({
      limit: process.env.VOTEX_METALS_VOID_SCAN_LIMIT ?? null,
      sensitivity: Number(process.env.VOTEX_METALS_VOID_SCAN_SENS ?? 50),
    });
    console.log(scanSummaryText(result));
    expect(result.totals.files).toBeGreaterThan(0);
    // Tarama raporu yazılır (kanıt dosyası).
    const written = writeScanReport(result);
    console.log(`📄 tarama raporu: ${written}`);
  }, 900_000);
});
