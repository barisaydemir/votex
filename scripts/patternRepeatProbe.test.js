/**
 * patternRepeatProbe.test.js — P4 örüntü tekrarı ölçümü.
 *
 * Sözleşme testleri deterministiktir; gerçek kayıt koşumu opt-in'dir:
 *   VOTEX_PATTERN_REPEAT_AUDIT=1 npx vitest run scripts/patternRepeatProbe.test.js
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { PATTERN_SENSITIVITY, patternRepeatSummary, runPatternRepeatProbe } from "./patternRepeatProbe.mjs";

const RUN = process.env.VOTEX_PATTERN_REPEAT_AUDIT === "1";

describe("örüntü sondası — sözleşme", () => {
  it("hassasiyet üretim varsayılanıdır", () => {
    expect(PATTERN_SENSITIVITY).toBe(50);
  });

  it("havuz ölçülebilir çift payını yazar", () => {
    const summary = patternRepeatSummary([
      { detectionsTotal: 10, measurable: 2, texts: 1 },
      { detectionsTotal: 30, measurable: 4, texts: 2 },
      { error: "satır az" },
    ]);
    expect(summary).toMatchObject({ records: 2, detections: 40, measurable: 6, texts: 3 });
    expect(summary.share).toBeCloseTo(0.15, 3);
  });

  it("tespit yoksa pay null (sıfır uydurulmaz)", () => {
    expect(patternRepeatSummary([{ detectionsTotal: 0, measurable: 0, texts: 0 }]).share).toBeNull();
  });
});

describe.skipIf(!RUN)("P4 — gerçek kayıt koşumu", () => {
  it("artımlı turlarda üretim desen izleyicisini koşar ve raporu yazar", () => {
    const result = runPatternRepeatProbe({
      limit: Number(process.env.VOTEX_PATTERN_LIMIT || 3),
      dir: process.env.VOTEX_RECORD_DIR || null,
      turns: Number(process.env.VOTEX_PATTERN_TURNS || 3),
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(typeof result.verdict).toBe("string");
  }, 240_000);
});
