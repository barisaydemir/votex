/**
 * structureMergeThresholdProbe.test.js — birleşme eşiklerinin GERÇEK kayıtta
 * süpürmesi (opt-in; gerçek kayıt okur).
 *
 * Düz `node` çalışmaz: üretim modülleri JSON içe aktarır, Vite gerekir. Bu
 * yüzden sonda vitest üzerinden koşar.
 *
 *   VOTEX_STRUCTURE_MERGE_AUDIT=1 npx vitest run scripts/structureMergeThresholdProbe.test.js
 *   (isteğe bağlı: VOTEX_MERGE_LIMIT=12 · VOTEX_RECORD_DIR=<klasör>)
 *
 * Test HÜKÜM VERMEZ: yalnız ölçümün koştuğunu ve raporun yazıldığını doğrular;
 * eşik kararı `reports/birlesik-bosluk/esikler-latest.md` okunarak verilir.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { SENSITIVITIES, parseSensitivities, runThresholdProbe } from "./structureMergeThresholdProbe.mjs";

const RUN = process.env.VOTEX_STRUCTURE_MERGE_AUDIT === "1";

describe("hassasiyet kademesi ayrıştırma", () => {
  it("boş/boşluklu değer VARSAYILAN kademelere düşer (0 kademesi değil)", () => {
    // Ölçülen tuzak: `"".split(",")` → `[""]` → `Number("") === 0` ve süpürme
    // sessizce tek kademe (%0) koşuyordu.
    expect(parseSensitivities("")).toEqual(SENSITIVITIES);
    expect(parseSensitivities(undefined)).toEqual(SENSITIVITIES);
    expect(parseSensitivities(" , ")).toEqual(SENSITIVITIES);
  });

  it("geçerli liste korunur", () => {
    expect(parseSensitivities("20,50,80")).toEqual([20, 50, 80]);
  });

  it("aralık dışı/bozuk değerler atılır", () => {
    expect(parseSensitivities("20,abc,150,-5,65")).toEqual([20, 65]);
  });
});

describe.skipIf(!RUN)("birleşme eşikleri — gerçek kayıt süpürmesi", () => {
  it("kayıtları üretim zincirinden geçirir, gerçek ↔ kontrol süpürmesini raporlar", () => {
    const result = runThresholdProbe({
      limit: Number(process.env.VOTEX_MERGE_LIMIT || 8),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
  }, 240_000);
});
