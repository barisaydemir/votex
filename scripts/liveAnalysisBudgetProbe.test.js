/**
 * liveAnalysisBudgetProbe.test.js — analiz bütçesi ölçümünün koştuğunu doğrular.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_BUDGET_AUDIT=1 npx vitest run scripts/liveAnalysisBudgetProbe.test.js
 *   (isteğe bağlı: VOTEX_BUDGET_TURNS=30 · VOTEX_BUDGET_LIMIT=3 ·
 *    VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu, gerçek maliyetlerin ve bütçe
 * aralıklarının rapora yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { runBudgetProbe } from "./liveAnalysisBudgetProbe.mjs";

const RUN = process.env.VOTEX_BUDGET_AUDIT === "1";

describe.skipIf(!RUN)("analiz bütçesi — gerçek kayıt koşumu", () => {
  it("ölçülen maliyetlerden bütçe aralığını hesaplayıp raporu yazar", () => {
    const result = runBudgetProbe({
      limit: Number(process.env.VOTEX_BUDGET_LIMIT || 3),
      turns: Number(process.env.VOTEX_BUDGET_TURNS || 30),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const measured = result.records.filter((rec) => !rec.error && rec.turns > 0);
    expect(measured.length, "hiçbir kayıtta tur ölçülmedi").toBeGreaterThan(0);
    expect(result.measuredTurns, "analiz maliyeti ölçülmedi").toBeGreaterThan(0);
    for (const rec of measured) {
      expect(rec.cost.median).not.toBeNull();
      expect(rec.cost.p90).not.toBeNull();
      const one = rec.budgets[1000];
      expect(one.medianMs).toBeGreaterThanOrEqual(1000);
      expect(one.medianMs).toBeLessThanOrEqual(10_000);
    }
    // Sentetik kural: 84 ms / %5 = 1 680 ms; maliyet yoksa seçilen aynen kalır.
    const eightyFour = result.synthetic.find((entry) => entry.cost === 84 && entry.selected === 1000);
    expect(eightyFour.budget.intervalMs).toBe(1680);
    expect(eightyFour.budget.stretched).toBe(true);
    const noCost = result.synthetic.find((entry) => entry.cost === 0);
    expect(noCost.budget.intervalMs).toBe(1000);
    expect(noCost.budget.stretched).toBe(false);
    const report = fs.readFileSync(result.reportPath, "utf8");
    expect(report).toContain("duyarlı analiz bütçesi");
    expect(report).toContain("Sınırlar (hüküm değil)");
    expect(report).toContain("gerçek bir zamanlayıcı değildir");
  }, 240_000);
});
