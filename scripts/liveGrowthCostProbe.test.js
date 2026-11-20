/**
 * liveGrowthCostProbe.test.js — bağlantı süresiyle maliyet ölçümü.
 *
 * Opt-in koşum (gerçek kayıt okur, rapor yazar):
 *
 *   VOTEX_GROWTH_COST_AUDIT=1 npx vitest run scripts/liveGrowthCostProbe.test.js
 *   (isteğe bağlı: VOTEX_GROWTH_TURNS=20 · VOTEX_GROWTH_FILE=<.bin yolu>)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { measureGrowthCost, pickRecording, writeGrowthReport } from "./liveGrowthCostProbe.mjs";

const RUN = process.env.VOTEX_GROWTH_COST_AUDIT === "1";

describe("kayıt seçimi", () => {
  it("açıkça verilen dosya yolunu aynen döndürür", () => {
    expect(pickRecording("C:\\x\\kayit.bin")).toBe("C:\\x\\kayit.bin");
  });
});

describe.skipIf(!RUN)("bağlantı süresi maliyet ölçümü — gerçek kayıt koşumu", () => {
  it("her turda satır/kopya/yeniden hesap ölçer ve raporu yazar", () => {
    const file = pickRecording();
    expect(file, "kayıt bulunamadı").toBeTruthy();
    expect(fs.existsSync(file)).toBe(true);

    const result = measureGrowthCost(file, {
      turns: Number(process.env.VOTEX_GROWTH_TURNS || 20),
      warmup: Number(process.env.VOTEX_GROWTH_WARMUP || 0),
      forceGc: process.env.VOTEX_GROWTH_FORCE_GC === "1",
    });
    if (process.env.VOTEX_GROWTH_FORCE_GC === "1") {
      expect(result.gc.available, "forceGc için node --expose-gc gerekir").toBe(true);
    }
    expect(result.error, result.error).toBeUndefined();
    expect(result.turns.length).toBeGreaterThan(0);

    const reportPath = writeGrowthReport(result);
    expect(fs.existsSync(reportPath)).toBe(true);
    // Satır sayısı turdan tura büyümeli (büyüyen akış simülasyonu).
    const measured = result.turns.filter((t) => !t.skipped);
    expect(measured.length).toBeGreaterThan(0);
    expect(measured[measured.length - 1].rows).toBeGreaterThanOrEqual(measured[0].rows);
  }, 300_000);
});
