/**
 * liveLatencyProbe.test.js — gecikme bütçesi ölçümünün koştuğunu doğrular.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_LIVE_LATENCY_AUDIT=1 npx vitest run scripts/liveLatencyProbe.test.js
 *   (isteğe bağlı: VOTEX_LATENCY_TURNS=20 · VOTEX_LATENCY_LIMIT=3 ·
 *    VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu, aşamaların damgalandığını ve raporun
 * yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  LATENCY_STAGES,
  LATENCY_TOTAL_BUDGET_MS,
  createLatencyMeter,
  latencyBudget,
  latencyBudgetText,
} from "../ui/live/latencyBudget.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { BUDGET_MS, runLatencyProbe } from "./liveLatencyProbe.mjs";

const RUN = process.env.VOTEX_LIVE_LATENCY_AUDIT === "1";

describe("gecikme bütçesi sözleşmesi", () => {
  it("aşama bütçeleri toplamı genel bütçeye eşittir", () => {
    const sum = LATENCY_STAGES.reduce((acc, stage) => acc + stage.budgetMs, 0);
    expect(sum).toBe(LATENCY_TOTAL_BUDGET_MS);
    expect(Object.values(BUDGET_MS).reduce((acc, value) => acc + value, 0)).toBe(LATENCY_TOTAL_BUDGET_MS);
    expect(LATENCY_STAGES.map((stage) => stage.id)).toEqual(Object.keys(BUDGET_MS));
  });

  it("ölçer aşamaları toplar ve payları toplamla tutarlı yazar", () => {
    const meter = createLatencyMeter({
      now: (() => {
        let t = 0;
        return () => (t += 10);
      })(),
    });
    meter.sample("capture", 35);
    meter.sample("ledger", 5);
    meter.sample("detection", 145);
    meter.sample("note", 5);
    meter.sample("render", 170);
    const budget = meter.snapshot();
    expect(budget.totalMs).toBe(LATENCY_TOTAL_BUDGET_MS);
    expect(budget.over).toEqual([]);
    expect(budget.overTotal).toBe(false);
    expect(budget.bottleneck.id).toBe("render");
    expect(budget.stages.reduce((acc, stage) => acc + (stage.share || 0), 0)).toBeCloseTo(1, 2);
    expect(latencyBudgetText(budget)).toContain(`${LATENCY_TOTAL_BUDGET_MS} ms / ${LATENCY_TOTAL_BUDGET_MS} ms`);
  });

  it("ölçüm yoksa sayı UYDURMAZ (null)", () => {
    const empty = latencyBudget({});
    expect(empty.totalMs).toBe(null);
    expect(empty.bottleneck).toBe(null);
    expect(empty.over).toEqual([]);
    expect(empty.stages.every((stage) => stage.ms === null && stage.share === null)).toBe(true);
    expect(latencyBudgetText(empty)).toBe("gecikme bütçesi: ölçülmedi");
  });

  it("bu makinede ölçülen tur bütçe içinde kalır (fixture)", () => {
    // 2026-12-03 ölçümü (kayıt 470 · 20 tur · medyan / en kötü).
    const measured = { capture: 9.2, ledger: 0.3, detection: 31.4, note: 0, render: 36.3 };
    const worst = { capture: 15.6, ledger: 1.3, detection: 71.5, note: 0.2, render: 83.9 };
    const median = latencyBudget({
      stages: Object.entries(measured).map(([id, ms]) => ({ id, ms })),
      totalMs: Object.values(measured).reduce((sum, ms) => sum + ms, 0),
    });
    const peak = latencyBudget({ stages: Object.entries(worst).map(([id, ms]) => ({ id, ms })) });
    expect(median.over).toEqual([]);
    expect(median.totalMs).toBeLessThanOrEqual(LATENCY_TOTAL_BUDGET_MS);
    expect(peak.over).toEqual([]);
    for (const stage of peak.stages) {
      const budget = LATENCY_STAGES.find((entry) => entry.id === stage.id).budgetMs;
      expect(stage.ms, `${stage.id} en kötü tur bütçeyi aşıyor`).toBeLessThanOrEqual(budget);
    }
  });

  it("üretim hattı aşamaları damgalar (defter + not + tespit)", () => {
    const meter = createLatencyMeter();
    analyzeLiveCells({
      cells: [{ x: 0, y: 0, magnetic: 400 }],
      frame: { widthM: 4, lengthM: 4 },
      gridRes: 2,
      sensitivity: 50,
      ledger: null,
      timing: meter,
    });
    const stages = meter.snapshot().stages;
    const count = (id) => stages.find((stage) => stage.id === id)?.count ?? 0;
    expect(count("detection"), "tespit aşaması damgalanmadı").toBeGreaterThan(0);
    expect(count("note"), "analiz notu aşaması damgalanmadı").toBeGreaterThan(0);
  });

  it("bütçeyi aşan aşamayı ve darboğazı söyler", () => {
    const meter = createLatencyMeter({
      now: (() => {
        let t = 0;
        return () => (t += 100);
      })(),
    });
    meter.sample("capture", 50);
    meter.sample("ledger", 20);
    meter.sample("detection", 500);
    meter.sample("note", 10);
    meter.sample("render", 100);
    const budget = meter.snapshot();
    expect(budget.over).toContain("detection");
    expect(budget.bottleneck.id).toBe("detection");
    expect(budget.bottleneck.ms).toBe(500);
    expect(latencyBudgetText(budget)).toContain("bütçeyi aşan:");
    expect(latencyBudgetText(budget)).toContain("detection");
  });
});

describe.skipIf(!RUN)("canlı gecikme bütçesi — gerçek kayıt koşumu", () => {
  it("aşamaları gerçek hattan ölçer, tabloyu ve raporu yazar", () => {
    const result = runLatencyProbe({
      limit: Number(process.env.VOTEX_LATENCY_LIMIT || 3),
      turns: Number(process.env.VOTEX_LATENCY_TURNS || 20),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const measured = result.records.filter((rec) => !rec.error && rec.turns > 0);
    expect(measured.length, "hiçbir kayıtta tur ölçülmedi").toBeGreaterThan(0);
    for (const rec of measured) {
      expect(rec.stages.capture, `${rec.name}: yakalama ölçülmedi`).not.toBe(null);
      expect(rec.stages.detection, `${rec.name}: tespit ölçülmedi`).not.toBe(null);
      expect(rec.stages.render, `${rec.name}: render ölçülmedi`).not.toBe(null);
      expect(rec.totalMs).not.toBe(null);
    }
    const report = fs.readFileSync(result.reportPath, "utf8");
    expect(report).toContain("GECİKME BÜTÇESİ");
    expect(report).toContain("Sınırlar (hüküm değil)");
    expect(report).toContain("SİMÜLASYONDUR");
  }, 240_000);
});
