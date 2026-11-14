/**
 * liveAnalysisChurnProbe.test.js — canlı tur kayması (sürekli yeni yapı) ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_LIVE_CHURN_AUDIT=1 npx vitest run scripts/liveAnalysisChurnProbe.test.js
 *   (isteğe bağlı: VOTEX_CHURN_TURNS=30 · VOTEX_CHURN_LIMIT=2 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { CHURN_MODES, chunkSizes, movementStats, runChurnProbe } from "./liveAnalysisChurnProbe.mjs";

const RUN = process.env.VOTEX_LIVE_CHURN_AUDIT === "1";

describe("tur dilimleri", () => {
  it("son dilim TAM boydur ve dilimler artar", () => {
    const sizes = chunkSizes(120, 10);
    expect(sizes[sizes.length - 1]).toBe(120);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it("küçük kayıtta tekrar eden dilim üretmez", () => {
    // 10 satır · 8 tur istenirse adım 2'dir: 2,4,6,8,10 (aynı veri iki kez analiz edilmez).
    expect(chunkSizes(10, 8)).toEqual([2, 4, 6, 8, 10]);
    expect(chunkSizes(10, 1)).toEqual([10]);
  });

  it("boş kayıtta dilim yok (uydurma tur yok)", () => {
    expect(chunkSizes(0, 5)).toEqual([]);
    expect(chunkSizes(-3, 5)).toEqual([]);
  });
});

describe("kayma özeti", () => {
  it("medyan/p90/max sağlam okunur", () => {
    const stats = movementStats([0.5, 0, 1, 2, 0.25, 4]);
    expect(stats.count).toBe(6);
    expect(stats.median).toBe(0.75);
    expect(stats.max).toBe(4);
    expect(stats.p90).toBe(4);
  });

  it("ölçüm yokken sayı UYDURMAZ", () => {
    expect(movementStats([])).toEqual({ count: 0, median: null, p90: null, max: null });
    expect(movementStats([null, undefined, NaN])).toEqual({ count: 0, median: null, p90: null, max: null });
  });
});

describe("mod sözleşmesi", () => {
  it("iki mod ölçülür", () => {
    expect(CHURN_MODES).toEqual(["karekok", "metraj"]);
  });
});

describe.skipIf(!RUN)("canlı tur kayması — gerçek kayıt koşumu", () => {
  it("kaydı büyüyen canlı akış gibi besler, tur tablosunu ve raporu yazar", () => {
    const result = runChurnProbe({
      limit: Number(process.env.VOTEX_CHURN_LIMIT || 2),
      turns: Number(process.env.VOTEX_CHURN_TURNS || 30),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const measured = result.records.filter((rec) => (rec.runs || []).some((run) => run.summary.turns > 0));
    expect(measured.length, "hiçbir kayıtta tur ölçülmedi").toBeGreaterThan(0);
    // Her ölçülen kayıtta iki mod da koştu.
    for (const rec of measured) {
      expect(rec.runs.map((run) => run.mode)).toEqual(["karekok", "metraj"]);
    }
  }, 240_000);
});
