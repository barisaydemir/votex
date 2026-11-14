/**
 * liveStepGridSignalProbe.test.js — adım ızgarası sinyali (bx ↔ |B|) ölçümü.
 *
 * Sözleşme testleri deterministiktir (dosya okumaz); gerçek kayıt koşumu
 * opt-in'dir:
 *
 *   VOTEX_STEP_GRID_SIGNAL_AUDIT=1 npx vitest run scripts/liveStepGridSignalProbe.test.js
 *   (isteğe bağlı: VOTEX_STEP_GRID_SIGNAL_LIMIT=10 · VOTEX_RECORD_DIR=<klasör>)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu ve raporun yazıldığını doğrular; sinyal
 * kararı `reports/canli-sinyal/adim-izgara-sinyali.md` okunarak verilir.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { SIGNAL_MODES, runSignalProbe, signalGridParams, signalSummary } from "./liveStepGridSignalProbe.mjs";

const RUN = process.env.VOTEX_STEP_GRID_SIGNAL_AUDIT === "1";

describe("sinyal modu sözleşmesi", () => {
  const cols = { bx: 2, by: 3, bz: 4, bMag: undefined, xm: 5, ym: 6, zm: -1 };

  it("magnitude |B| = hypot(üç eksen), tek sütun değil", () => {
    const mag = signalGridParams("magnitude", cols);
    expect(mag.valueIndex).toBe(-1);
    // bx=0 · by=0 · bz=500 → |B| 500 (bx sütunu tek başına 0 derdi).
    expect(mag.signalOf([1, 0, 0, 0, 500, 0, 0])).toBe(500);
    // 3-4-5 üçlüsü: |B| 5, bx 3.
    expect(mag.signalOf([1, 0, 3, 4, 0, 0, 0])).toBe(5);
  });

  it("bx modu eski yolu korur (tek sütun)", () => {
    expect(signalGridParams("bx", cols)).toEqual({ valueIndex: 2, signalOf: null });
    expect(signalGridParams("bx", null).valueIndex).toBe(-1);
  });

  it("iki mod da ölçülür", () => {
    expect(SIGNAL_MODES).toEqual(["bx", "magnitude"]);
  });
});

describe("sinyal özeti", () => {
  it("sinyal+hassasiyet başına toplanır, kontrolle kıyaslanır", () => {
    const rows = signalSummary([
      { runs: [{ mode: "bx", sensitivity: 50, detections: 0, voids: 0, controlDetections: 3 }] },
      { runs: [{ mode: "bx", sensitivity: 50, detections: 5, voids: 2, controlDetections: 1 }] },
      { runs: [{ mode: "magnitude", sensitivity: 20, detections: 4, voids: 1, controlDetections: 1 }] },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      mode: "bx",
      sensitivity: 50,
      records: 2,
      detections: 5,
      voids: 2,
      controlDetections: 4,
      better: 1,
    });
    expect(rows[1]).toMatchObject({ mode: "magnitude", sensitivity: 20, records: 1, detections: 4, better: 1 });
  });

  it("ölçülemeyen koşum toplama girmez", () => {
    const rows = signalSummary([{ runs: [{ mode: "bx", error: "ızgara kurulamadı" }] }]);
    expect(rows).toEqual([]);
  });
});

describe.skipIf(!RUN)("adım ızgarası sinyali — gerçek kayıt koşumu", () => {
  it("kayıtları iki sinyalle üretim zincirinden geçirir ve raporu yazar", () => {
    const result = runSignalProbe({
      limit: Number(process.env.VOTEX_STEP_GRID_SIGNAL_LIMIT || 10),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    // Ölçüm iki sinyali de koştu (en az bir kayıtta ızgara kurulduysa).
    if (result.measured > 0) {
      const modes = new Set(result.summary.map((row) => row.mode));
      expect([...modes].sort()).toEqual(["bx", "magnitude"]);
    }
  }, 240_000);
});
