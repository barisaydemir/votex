import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  parseApplyResult,
  resultPath,
  runNegativePostflight,
} from "./updateNegativePostflight.mjs";

describe("güncelleme batch sonuç sözleşmesi", () => {
  it("geçerli sonuç JSON'unu okur", () => {
    expect(parseApplyResult('{"ok":true,"code":0,"version":"9.9.9","votexBytes":12,"vpe":1}'))
      .toMatchObject({ ok: true, code: 0, version: "9.9.9", vpe: 1 });
  });

  it("ok alanı olmayan/bozuk sonucu başarı saymaz", () => {
    expect(() => parseApplyResult("")).toThrow();
    expect(() => parseApplyResult("{}")).toThrow();
    expect(() => parseApplyResult("{bozuk")).toThrow();
  });

  it("sonuç dosyası hedefin _update_staging klasöründedir", () => {
    expect(resultPath("C:\\tmp\\hedef"))
      .toBe(path.join("C:\\tmp\\hedef", "_update_staging", "apply_update.result.json"));
  });
});

// Gerçek batch/kilitleme koşumu pahalıdır; yalnız açık çağrıda çalışır.
describe.skipIf(process.env.VOTEX_UPDATE_NEGATIVE_AUDIT !== "1")("izole negatif postflight", () => {
  it("normal, boş paket, kilitli ve klasör hedef senaryolarını geçer", async () => {
    const result = await runNegativePostflight();
    expect(result.ok).toBe(true);
    expect(result.cases.length).toBeGreaterThanOrEqual(6);
    expect(result.cases.every((item) => item.ok)).toBe(true);
  }, 180_000);
});
