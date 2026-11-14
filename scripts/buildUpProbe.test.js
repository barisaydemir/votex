/**
 * buildUpProbe.test.js — gerçek kayıtlarda buildUp önerisi ölçümünün opt-in
 * koşumu. Deterministik testler dosya okumaz:
 *
 *   VOTEX_BUILD_UP_AUDIT=1 npx vitest run scripts/buildUpProbe.test.js
 *   (isteğe bağlı: VOTEX_BUILD_UP_LIMIT=12 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ; ölçümün koştuğunu ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { REPORT_PATH, runBuildUpProbe } from "./buildUpProbe.mjs";

const RUN = process.env.VOTEX_BUILD_UP_AUDIT === "1";

describe.skipIf(!RUN)("gerçek kayıtta buildUp önerisi", () => {
  it("tüm kayıtları tarar, öneri sayısını ve raporu yazar", () => {
    const result = runBuildUpProbe({
      limit: Number(process.env.VOTEX_BUILD_UP_LIMIT || 0),
      dir: process.env.VOTEX_RECORD_DIR || undefined,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.measured, "hiçbir kayıt ölçülemedi").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.reportPath).toBe(REPORT_PATH);
    expect(result.voids).toBeGreaterThanOrEqual(0);
    expect(result.proposals).toBeGreaterThanOrEqual(0);
  }, 600_000);
});
