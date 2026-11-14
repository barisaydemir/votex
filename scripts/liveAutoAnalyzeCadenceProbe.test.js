/**
 * liveAutoAnalyzeCadenceProbe.test.js — eş zamanlı analiz ritmi ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_CADENCE_AUDIT=1 npx vitest run scripts/liveAutoAnalyzeCadenceProbe.test.js
 *   (VOTEX_CADENCE_SECONDS=30 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: dilimleme sözleşmesini ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { AUTO_ANALYZE_INTERVAL_CHOICES, AUTO_ANALYZE_MIN_INTERVAL_MS, shouldAutoAnalyze } from "../ui/live/liveAnalysis.js";
import {
  CADENCE_CANDIDATES,
  DEVICE_TICK_MS,
  cadenceRowText,
  cadenceTicks,
  detectionKey,
  runCadenceProbe,
} from "./liveAutoAnalyzeCadenceProbe.mjs";

const RUN = process.env.VOTEX_CADENCE_AUDIT === "1";

describe("zaman modeli", () => {
  it("30 s / 250 ms = 120 tur, son tur TAM kayıt", () => {
    const sizes = cadenceTicks(1200, 250, 30);
    expect(sizes[sizes.length - 1]).toBe(1200);
    expect(sizes.length).toBeLessThanOrEqual(120);
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
  });

  it("küçük kayıtta tur sayısı satırı aşmaz (boş tur yok)", () => {
    const sizes = cadenceTicks(5, 250, 30);
    expect(sizes[sizes.length - 1]).toBe(5);
    expect(sizes.every((end) => end <= 5)).toBe(true);
    expect(cadenceTicks(0, 250, 30)).toEqual([]);
  });
});

describe("liste ölçüsü", () => {
  it("tespit kimliği/konumu değişince anahtar değişir", () => {
    const a = [{ ledger: { id: "x" }, x: 1, z: 1, w: 1, l: 1 }];
    const b = [{ ledger: { id: "x" }, x: 1, z: 1, w: 1, l: 1 }];
    expect(detectionKey(a)).toBe(detectionKey(b));
    const moved = [{ ledger: { id: "x" }, x: 2, z: 1, w: 1, l: 1 }];
    expect(detectionKey(moved)).not.toBe(detectionKey(a));
    expect(detectionKey([])).toBe("");
  });
});

describe("aralık sözleşmesi", () => {
  it("adaylar 700 ms'i de içerir ve kapı aralığı büyütünce daha az koşar", () => {
    expect(CADENCE_CANDIDATES).toContain(700);
    expect(CADENCE_CANDIDATES).toContain(AUTO_ANALYZE_MIN_INTERVAL_MS);
    // Operatörün ekrandan seçebildiği HER aralık ölçülür (ikinci aday listesi yok).
    for (const ms of AUTO_ANALYZE_INTERVAL_CHOICES) {
      expect(CADENCE_CANDIDATES).toContain(ms);
    }
    expect(DEVICE_TICK_MS).toBe(250);
    // Aynı veri, aynı zaman: aralık büyükse tazeleme seyrekleşir.
    const tick = 250;
    let a = 0;
    let b = 0;
    let lastA = null;
    let lastB = null;
    for (let i = 1; i <= 40; i += 1) {
      const now = i * tick;
      if (shouldAutoAnalyze({ cells: 100 + i, analyzedCells: 100 + i - 1, lastMs: lastA, nowMs: now, minIntervalMs: 700 }).run) {
        a += 1;
        lastA = now;
      }
      if (shouldAutoAnalyze({ cells: 100 + i, analyzedCells: 100 + i - 1, lastMs: lastB, nowMs: now, minIntervalMs: 2500 }).run) {
        b += 1;
        lastB = now;
      }
    }
    expect(b).toBeLessThan(a);
    expect(b).toBeGreaterThan(0);
  });

  it("ölçüm satırı sayıları ve gerekçeleri yazar", () => {
    const text = cadenceRowText({
      name: "k.bin",
      intervalMs: 2500,
      runs: 10,
      measuredSeconds: 30,
      runsPerMinute: 20,
      listChanges: 4,
      listChangesPerMinute: 8,
      detectionsRange: [1, 6],
      reasons: { run: 10, throttled: 110, "same-cells": 0, selection: 0, "no-cells": 0 },
    });
    expect(text).toContain("10 analiz / 30 s (20/dk)");
    expect(text).toContain("liste yenilendi 4 (8/dk)");
    expect(text).toContain("throttled 110");
  });
});

describe.skipIf(!RUN)("analiz ritmi — gerçek kayıt koşumu", () => {
  it("aday aralıkları ölçer ve raporu yazar", () => {
    const result = runCadenceProbe({
      limit: Number(process.env.VOTEX_CHURN_LIMIT || 3),
      seconds: Number(process.env.VOTEX_CADENCE_SECONDS || 30),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.rows.length).toBeGreaterThan(0);
    expect(new Set(result.rows.map((row) => row.intervalMs))).toEqual(new Set(CADENCE_CANDIDATES));
  }, 600_000);
});
