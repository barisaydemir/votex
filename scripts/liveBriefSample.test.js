/**
 * liveBriefSample.test.js — gerçek kayıttan virgüllü özet örneği üretir.
 *
 * Opt-in: `VOTEX_BRIEF_SAMPLE=1 npx vitest run scripts/liveBriefSample.test.js`
 * Çıktı: `reports/canli-sinyal/ornek-ozet.txt` + `.json` (beklenen sayılar).
 */

import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { runBriefSample } from "./liveBriefSample.mjs";

describe("liveBriefSample", () => {
  it.runIf(process.env.VOTEX_BRIEF_SAMPLE === "1")("gerçek kayıttan özet üretir", () => {
    const sample = runBriefSample();
    expect(sample).not.toBeNull();
    expect(fs.existsSync(sample.textPath)).toBe(true);
    // Virgüllü metin: noktalı ondalık kalmamış olmalı.
    expect(sample.text).not.toMatch(/\d\.\d/);
    expect(sample.values.median).not.toBeNull();
    expect(sample.values.anomaly).not.toBeNull();
    expect(sample.values.zScore).not.toBeNull();
    expect(sample.values.tier).toBeTruthy();
  }, 300000);
});
