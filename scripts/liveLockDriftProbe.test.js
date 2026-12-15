/**
 * liveLockDriftProbe.test.js — kilit kayma telafisinin ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_LOCK_DRIFT_AUDIT=1 npx vitest run scripts/liveLockDriftProbe.test.js
 *   (VOTEX_LOCK_SECONDS=60 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_MATCH=…)
 *
 * Test HÜKÜM VERMEZ: simülasyonun üretim `lockTarget`ını kullandığını,
 * bırakma/tahmin sayılarının tanımlı olduğunu ve raporun yazıldığını doğrular.
 * Varsayılan kararı (AÇIK/KAPALI) rapordaki ölçüm verir.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  auditEstimate,
  referenceLimits,
  runLockDriftProbe,
  simulateLock,
  spread,
} from "./liveLockDriftProbe.mjs";
import { TARGET_LOCK_PREDICT_DEFAULT } from "../ui/live/targetLock.js";

const RUN = process.env.VOTEX_LOCK_DRIFT_AUDIT === "1";

// Üretim tespiti HEM harita (`x/z`, kutu kaynağı) HEM tarama (`scanX/scanY`)
// koordinatlarını taşır; kutu `structureMerge.detectionBox` x/z ister.
const det = (scanX, { w = 1, l = 0.8, type = "void", sign = -1, magnetic = 500 } = {}) => ({
  x: scanX,
  z: 0,
  scanX,
  scanY: 0,
  widthM: w,
  lengthM: l,
  type,
  sign,
  magnetic,
});

const passesOf = (positions, cellM = 1) => positions.map((x, index) => ({
  tick: index + 1,
  cellM,
  list: [det(x)],
}));

describe("spread — ölçüm özeti", () => {
  it("boş listede sayı uydurmaz", () => {
    expect(spread([])).toEqual({ count: 0, median: null, p90: null, max: null });
    expect(spread([1, 2, 3, 4, 5]).median).toBe(3);
    expect(spread([1, 2, 3, 4, 5]).p90).toBe(5);
  });
});

describe("simulateLock — üretim kilidiyle öncesi/sonrası", () => {
  it("taban sıçramada bırakır; tahmin kimliği korur (±belirsizlikle)", () => {
    const passes = passesOf([0, 2, 5.4]);
    const base = simulateLock({ passes, predict: false });
    const drift = simulateLock({ passes, predict: true });
    // Taban: 0→2 korunur; 2→5,4 (3,4 m > 3 m) bırakılır. 2'den başlayan tohumun
    // hız geçmişi yok → o da aynı sıçramada bırakılır: 1 başarılı tur, 2 bırakma.
    expect(base.releases).toBe(2);
    expect(base.steps).toBe(1);
    // Tahmin: hız 2 m/tur, beklenen 4,0; aday 1,4 m ötede, belirsizlik 1,5 m.
    // 0 tohumu yaşar (2 başarılı tur); yalnız geçmişsiz 2 tohumu bırakılır.
    expect(drift.releases).toBe(1);
    expect(drift.steps).toBe(2);
    expect(drift.steps).toBeGreaterThan(base.steps);
    expect(drift.estimates).toBe(1);
    expect(drift.uncertaintyCells[0]).toBeCloseTo(3, 6);
  });

  it("boş tur listesinde çökmez, sayı üretmez", () => {
    const out = simulateLock({ passes: [], predict: true });
    expect(out.tracked).toBe(0);
    expect(out.releaseRate).toBe(null);
  });
});

describe("referans kapı — yanlış birleştirme denetimi", () => {
  it("aynı ölçü/güç referanstan geçer; farklı ölçü geçmez; sınır yoksa hüküm yok", () => {
    const limits = { longLimit: 0.2, strengthLimit: 0.1 };
    const same = auditEstimate({
      cellM: 1,
      previousDetection: { ...det(0), magnetic: 500 },
      detection: { ...det(4), magnetic: 520 },
    }, limits);
    expect(same.pass).toBe(true);
    const wrong = auditEstimate({
      cellM: 1,
      previousDetection: { ...det(0), magnetic: 500 },
      detection: { ...det(4, { w: 3, l: 2.4 }), magnetic: 900 },
    }, limits);
    expect(wrong.pass).toBe(false);
    expect(auditEstimate({ previousDetection: det(0), detection: det(1) }, { longLimit: null, strengthLimit: null }).pass).toBe(null);
    expect(auditEstimate(null, limits)).toBe(null);
  });

  it("referans sınırlar üretim eşleşmelerinden okunur (ölçüm yoksa null)", () => {
    const empty = referenceLimits([]);
    expect(empty.longLimit).toBe(null);
    const passes = passesOf([0, 0.1, 0.2]);
    const limits = referenceLimits(passes);
    expect(limits.longLimit).not.toBe(null);
    expect(limits.strengthLimit).not.toBe(null);
  });
});

describe.skipIf(!RUN)("kilit kayma telafisi — gerçek kayıt koşumu", () => {
  it("öncesi/sonrası bırakma + yanlış birleştirmeyi ölçer ve raporu yazar", () => {
    const result = runLockDriftProbe({
      limit: Number(process.env.VOTEX_CHURN_LIMIT || 3),
      seconds: Number(process.env.VOTEX_LOCK_SECONDS || 60),
      dir: process.env.VOTEX_RECORD_DIR || null,
      match: process.env.VOTEX_RECORD_MATCH || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.records.length, "hiçbir kayıt ölçülemedi").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.pooled.base.tracked).toBeGreaterThan(0);
    // Aynı tohumlar: her model taban kadar tur izler (daha uzun yaşarsa daha çok).
    for (const variant of Object.keys(result.pooled).filter((key) => key !== "base" && key !== "losses" && key !== "reasons")) {
      expect(result.pooled[variant].tracked).toBeGreaterThanOrEqual(result.pooled.base.tracked);
      expect(result.pooled[variant].audits).toBeGreaterThanOrEqual(result.pooled[variant].wrong);
    }
    expect(result.best, "karar için model yok").toBeTruthy();
    // Karar kuralı ile ÜRETİM bayrağı aynı hükmü vermeli (ikinci karar yolu yok).
    expect(result.keepDefault).toBe(TARGET_LOCK_PREDICT_DEFAULT);
    expect(result.wrongBudgetShare).toBeCloseTo(3 / 125, 6);
    const text = fs.readFileSync(result.reportPath, "utf8");
    expect(text).toContain("öncesi/sonrası");
    expect(text).toContain("Varsayılan");
    expect(text).toContain("Önceki ölçümler");
  }, 900_000);
});
