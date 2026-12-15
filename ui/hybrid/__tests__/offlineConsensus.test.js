/**
 * offlineConsensus.test.js — iki dedektör uzlaşmasının ÇEVRİMDIŞI doğrulaması.
 *
 * Kural: beklenen/üretilen bire bir; FP/FN ayrı sayılır; tip uyuşmazlığı
 * eşleşmez; çift sınırı aşılırsa doğrulama ÇALIŞMAZ; CPU bütçesi aşılırsa
 * sonuç yine yazılır ama `overBudget` işaretlenir.
 */
import { describe, expect, it } from "vitest";

import {
  OFFLINE_CONSENSUS_BUDGET_MS,
  OFFLINE_CONSENSUS_MAX_PAIRS,
  OFFLINE_CONSENSUS_MATCH_RADIUS_M,
  runOfflineConsensus,
} from "../offlineConsensus.js";

const det = (x, y, type = "oda", depth = 5, magnetic = 300) => ({
  x, y, type, depth, magnetic, confidence: 0.8,
});

const baseCase = (id = "tam") => ({
  id,
  imageDetections: [det(0, 0), det(5, 5)],
  csvDetections: [det(0.1, 0.1), det(5.1, 5.1)],
  expected: [det(0.1, 0.1), det(5.1, 5.1)],
});

describe("offlineConsensus — iki dedektör uzlaşması", () => {
  it("beklenen ve üretilen birebir eşleşince geçer", () => {
    const result = runOfflineConsensus({ cases: [baseCase()] });
    expect(result.ok).toBe(true);
    expect(result.cases.length).toBe(1);
    expect(result.cases[0].tp).toBe(2);
    expect(result.cases[0].fp).toBe(0);
    expect(result.cases[0].fn).toBe(0);
    expect(result.cases[0].passed).toBe(true);
    expect(result.summary.f1).toBe(1);
    expect(result.overBudget).toBe(false);
  });

  it("fazla üretilen FP, eksik üretilen FN sayılır", () => {
    const extra = runOfflineConsensus({
      cases: [{
        ...baseCase("fazla"),
        expected: [det(0.1, 0.1)],
      }],
    });
    expect(extra.cases[0].tp).toBe(1);
    expect(extra.cases[0].fp).toBe(1);
    expect(extra.cases[0].fn).toBe(0);
    expect(extra.cases[0].passed).toBe(false);
    expect(extra.ok).toBe(false);

    const missing = runOfflineConsensus({
      cases: [{
        ...baseCase("eksik"),
        imageDetections: [det(0, 0)],
        csvDetections: [det(0.1, 0.1)],
        expected: [det(0.1, 0.1), det(5.1, 5.1)],
      }],
    });
    expect(missing.cases[0].tp).toBe(1);
    expect(missing.cases[0].fp).toBe(0);
    expect(missing.cases[0].fn).toBe(1);
    expect(missing.cases[0].recall).toBe(0.5);
  });

  it("tip uyuşmazlığı iki dedektörü birleştirmez (FP+FN)", () => {
    const result = runOfflineConsensus({
      cases: [{
        id: "tip",
        imageDetections: [det(0, 0, "oda")],
        csvDetections: [det(0, 0, "metal")],
        expected: [det(0, 0, "metal")],
      }],
    });
    expect(result.cases[0].predicted.length).toBe(0);
    expect(result.cases[0].tp).toBe(0);
    expect(result.cases[0].fn).toBe(1);
    expect(result.cases[0].f1).toBe(0);
    expect(result.ok).toBe(false);
  });

  it("çift sınırı aşılırsa doğrulama ÇALIŞMAZ", () => {
    const result = runOfflineConsensus({
      cases: [baseCase("bir"), baseCase("iki")],
      maxPairs: 4,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("çift sınırı");
    expect(result.cases.length).toBe(0);
    expect(result.totalPairs).toBe(8);
    expect(result.maxPairs).toBe(4);
    expect(result.elapsedMs).toBeNull();
  });

  it("CPU bütçesi aşılırsa sonuç yazılır ama geçmez", () => {
    let tick = 0;
    const result = runOfflineConsensus({
      cases: [baseCase()],
      budgetMs: 5,
      clock: () => (tick++ === 0 ? 100 : 120),
    });
    expect(result.cases[0].tp).toBe(2);
    expect(result.elapsedMs).toBe(20);
    expect(result.overBudget).toBe(true);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("CPU bütçesi");
  });

  it("boş/geçersiz durumlar uydurma sayı üretmez", () => {
    const invalid = runOfflineConsensus({
      cases: [{ id: "bozuk", imageDetections: [{ x: "?" }], csvDetections: [] }],
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.cases.length).toBe(0);
    expect(invalid.skipped[0].reason).toContain("geçersiz");

    const empty = runOfflineConsensus({ cases: [] });
    expect(empty.ok).toBe(false);
    expect(empty.summary).toBeNull();
    expect(empty.totalPairs).toBe(0);

    const emptyCase = runOfflineConsensus({
      cases: [{ id: "bos", imageDetections: [], csvDetections: [], expected: [] }],
    });
    expect(emptyCase.cases[0].empty).toBe(true);
    expect(emptyCase.cases[0].passed).toBe(false);
    expect(emptyCase.ok).toBe(false);
  });

  it("sabit varsayılanlar raporlanabilir", () => {
    expect(OFFLINE_CONSENSUS_MAX_PAIRS).toBeGreaterThan(0);
    expect(OFFLINE_CONSENSUS_BUDGET_MS).toBeGreaterThan(0);
    expect(OFFLINE_CONSENSUS_MATCH_RADIUS_M).toBeGreaterThan(0);
  });
});
