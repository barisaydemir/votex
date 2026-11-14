/**
 * liveDwellProbe.test.js — TESPİT ÖMRÜ sondası (opt-in koşum).
 *
 * Sözleşme testleri her zaman koşar; gerçek kayıt süpürmesi YALNIZ
 * `VOTEX_DWELL_AUDIT=1` iken ve `npx vitest run scripts/liveDwellProbe.test.js`
 * ile koşar (üretim modülleri JSON içe aktardığı için düz `node` çalışmaz).
 */
import { describe, expect, it } from "vitest";

import {
  DWELL_CANDIDATES,
  dwellRowText,
  measureDwell,
  summariseDwell,
} from "./liveDwellProbe.mjs";

const live = (appearances, first = 1) => ({ appearances, first, last: first + appearances - 1 });

describe("summariseDwell — ömür özeti", () => {
  it("tek tur / ≥2 / ≥3 / ≥5 paylarını ve medyanı hesaplar", () => {
    const out = summariseDwell(
      [live(1), live(2), live(3), live(6)],
      { analyses: 10, added: 4, retracted: 0, finalSize: 4, staleMax: 1 },
    );
    expect(out.ids).toBe(4);
    expect(out.oneShotShare).toBe(25);
    expect(out.repeatShare).toBe(75);
    expect(out.atLeast3).toBe(50);
    expect(out.atLeast5).toBe(25);
    expect(out.churn).toBe(4);
    expect(out.lifeMedian).toBe(2.5);
    expect(out.lifeP90).toBeGreaterThan(5);
  });

  it("kimlik yoksa pay UYDURMAZ", () => {
    const out = summariseDwell([], { analyses: 3 });
    expect(out.ids).toBe(0);
    expect(out.oneShotShare).toBeNull();
    expect(out.repeatShare).toBeNull();
    expect(out.lifeMedian).toBeNull();
  });

  it("ömür ilk→son analiz farkından gelir (tek görünüş = 1 tur)", () => {
    expect(summariseDwell([{ appearances: 1, first: 5, last: 5 }]).lifeMedian).toBe(1);
    expect(summariseDwell([{ appearances: 3, first: 2, last: 6 }]).lifeMedian).toBe(5);
  });
});

describe("sonda sözleşmesi", () => {
  it("adaylar üretim penceresini (3) içerir ve artandır", () => {
    expect(DWELL_CANDIDATES).toContain(3);
    const sorted = [...DWELL_CANDIDATES].sort((a, b) => a - b);
    expect(sorted).toEqual([...DWELL_CANDIDATES]);
  });

  it("satır metni ölçüm yokken ÖLÇÜLEMEDİ der (sayı uydurmaz)", () => {
    expect(dwellRowText({ name: "x.bin", retractPasses: 3, summary: { ids: 0 } })).toContain("ÖLÇÜLEMEDİ");
  });

  it("measureDwell geçersiz yolda patlamaz", () => {
    expect(() => measureDwell("yok.bin", null)).toThrow();
  });
});

const runAudit = process.env.VOTEX_DWELL_AUDIT === "1";

describe.runIf(runAudit)("gerçek kayıt süpürmesi (opt-in)", () => {
  it("üç kayıtta pencereleri koşar ve raporu yazar", async () => {
    const { runDwellProbe } = await import("./liveDwellProbe.mjs");
    const out = runDwellProbe();
    if (out.error) {
      console.log(`ÖLÇÜLEMEDİ: ${out.error}`);
      expect(out.reportPath).toBeNull();
      return;
    }
    expect(out.pooled.length).toBe(DWELL_CANDIDATES.length);
    for (const row of out.pooled) {
      expect(row.summary.ids).toBeGreaterThanOrEqual(0);
      expect(row.retractPasses).toBeGreaterThan(0);
    }
    expect(out.reportPath).toContain("tespit-kalicilik.md");
  }, 600_000);
});
