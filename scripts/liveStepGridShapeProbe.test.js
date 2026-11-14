/**
 * liveStepGridShapeProbe.test.js — sıra ızgarası biçimi dondurma ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_STEP_SHAPE_AUDIT=1 npx vitest run scripts/liveStepGridShapeProbe.test.js
 *   (isteğe bağlı: VOTEX_CHURN_TURNS=30 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: adayların sözleşmesini ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  CANDIDATE_FREEZE,
  SHAPE_CANDIDATES,
  SHAPE_MODE,
  shapeRowText,
  shapeSummaryRows,
  runStepGridShapeProbe,
} from "./liveStepGridShapeProbe.mjs";

const RUN = process.env.VOTEX_STEP_SHAPE_AUDIT === "1";

describe("aday sözleşmesi", () => {
  it("üç aday ölçülür ve dondurma seçenekleri `stepGrid` sözlüğündedir", () => {
    expect(SHAPE_CANDIDATES).toEqual(["mevcut", "sutun", "gecis"]);
    expect(CANDIDATE_FREEZE).toEqual({ mevcut: null, sutun: "colCount", gecis: "rowCount" });
    expect(SHAPE_MODE).toBe("karekok");
  });
});

describe("satır özeti", () => {
  const result = (candidate, summary) => ({
    name: "kayit.bin",
    candidates: [{ name: "kayit.bin", source: "step-grid", candidate, error: null, run: { summary } }],
  });

  it("ölçüm satırını sayılarla yazar", () => {
    const rows = shapeSummaryRows([
      result("gecis", {
        turns: 30,
        shapeChanges: 0,
        resChanges: 2,
        detectionsRange: [3, 9],
        added: 4,
        dropped: 1,
        moves: { count: 5, median: 0.5, p90: 1.25, max: 2 },
        overCell: 1,
        detectionTotal: 5,
      }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].freeze).toBe("rowCount");
    const text = shapeRowText(rows[0]);
    expect(text).toContain("gecis (rowCount)");
    expect(text).toContain("biçim değişti 0");
    expect(text).toContain("kayma medyan 0.5 m / p90 1.25 m");
  });

  it("ölçüm yokken sayı UYDURMAZ (— yazar)", () => {
    const rows = shapeSummaryRows([result("mevcut", null)]);
    expect(rows[0].turns).toBe(0);
    expect(rows[0].moves.median).toBeNull();
    expect(shapeRowText(rows[0])).toContain("kayma medyan — m");
  });

  it("kayıt okunamadıysa ÖLÇÜLEMEDİ der", () => {
    const rows = shapeSummaryRows([
      { name: "x.bin", candidates: [{ name: "x.bin", source: "step-grid", candidate: "sutun", error: "kayıt bozuk", run: null }] },
    ]);
    expect(shapeRowText(rows[0])).toContain("ÖLÇÜLEMEDİ: kayıt bozuk");
  });
});

describe.skipIf(!RUN)("sıra ızgarası biçimi — gerçek kayıt koşumu", () => {
  it("üç adayı ölçer ve raporu yazar", () => {
    const result = runStepGridShapeProbe({
      limit: Number(process.env.VOTEX_CHURN_LIMIT || 3),
      turns: Number(process.env.VOTEX_CHURN_TURNS || 30),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const measured = result.rows.filter((row) => row.turns > 0);
    expect(measured.length, "hiçbir aday ölçülmedi").toBeGreaterThan(0);
    expect(new Set(measured.map((row) => row.candidate))).toEqual(new Set(SHAPE_CANDIDATES));
  }, 600_000);
});
