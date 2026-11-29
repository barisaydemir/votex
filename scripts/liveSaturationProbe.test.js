/**
 * liveSaturationProbe.test.js — doygunluk sinyallerinin ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_SATURATION_AUDIT=1 npx vitest run scripts/liveSaturationProbe.test.js
 *   (isteğe bağlı: VOTEX_SATURATION_SECONDS=60 · VOTEX_SATURATION_LIMIT=6 ·
 *    VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  CANDIDATE_CV_MAX,
  CANDIDATE_DISCOVERY_MAX,
  SATURATION_WINDOW,
  resolveSaturationOnset,
  runSaturationProbe,
  saturationRowText,
  saturationSample,
  summariseSaturation,
  sweepThresholds,
  windowSignal,
} from "./liveSaturationProbe.mjs";

const RUN = process.env.VOTEX_SATURATION_AUDIT === "1";

const cell = (gx, gy, magnetic) => ({ gx, gy, magnetic });

describe("tur örneği", () => {
  it("ilk turda her hücre yenidir; sonraki turda keşif/tekrar tamamlar", () => {
    const first = saturationSample({ cells: [cell(0, 0, 10), cell(0, 1, 12)], tick: 1, nowMs: 2500 });
    expect(first.cells).toBe(2);
    expect(first.newCells).toBe(2);
    expect(first.discovery).toBe(1);
    expect(first.repeat).toBe(0);

    const second = saturationSample({
      cells: [cell(0, 0, 10), cell(1, 1, 20)],
      previousKeys: first.keys,
      tick: 2,
      nowMs: 5000,
    });
    expect(second.cells).toBe(2);
    expect(second.newCells).toBe(1);
    expect(second.discovery).toBe(0.5);
    expect(second.repeat).toBe(0.5);
  });

  it("aynı hücre iki kez sayılmaz ve |B| yayılımı ölçülür", () => {
    const sample = saturationSample({
      cells: [cell(1, 1, 10), cell(1, 1, 10), cell(2, 2, 20)],
      previousKeys: new Set(["1:1"]),
    });
    expect(sample.cells).toBe(2);
    expect(sample.newCells).toBe(1);
    expect(sample.sd).toBe(5);
    expect(sample.maxAbs).toBe(20);
    expect(sample.cv).toBe(0.25);
  });

  it("hücre yokken oran UYDURULMAZ (null), sıfır alanda cv null", () => {
    const empty = saturationSample({ cells: [] });
    expect(empty.cells).toBe(0);
    expect(empty.discovery).toBe(null);
    expect(empty.repeat).toBe(null);
    expect(empty.cv).toBe(null);

    const flat = saturationSample({ cells: [cell(0, 0, 0), cell(0, 1, 0)] });
    expect(flat.maxAbs).toBe(0);
    expect(flat.cv).toBe(null);
  });
});

describe("kayan pencere", () => {
  const samples = [
    { tick: 1, discovery: 1, cv: 0.9 },
    { tick: 2, discovery: 0.4, cv: 0.5 },
    { tick: 3, discovery: 0.05, cv: 0.1 },
  ];

  it("yeterli tur yokken ok:false ve sayı null", () => {
    const signal = windowSignal(samples, 1, SATURATION_WINDOW);
    expect(signal.ok).toBe(false);
    expect(signal.discovery).toBe(null);
    expect(signal.cv).toBe(null);
  });

  it("pencere ortalamasını verir", () => {
    const signal = windowSignal(samples, 2, SATURATION_WINDOW);
    expect(signal.ok).toBe(true);
    expect(signal.from).toBe(1);
    expect(signal.to).toBe(3);
    // Pencere ortalaması 4 ondalığa yuvarlanır (rapor biçimi).
    expect(signal.discovery).toBeCloseTo((1 + 0.4 + 0.05) / 3, 4);
    expect(signal.cv).toBeCloseTo((0.9 + 0.5 + 0.1) / 3, 4);
  });
});

describe("aday doygunluk kuralı", () => {
  const saturated = [
    { tick: 1, discovery: 0.9, cv: 0.6 },
    { tick: 2, discovery: 0.1, cv: 0.2 },
    { tick: 3, discovery: 0.02, cv: 0.05 },
    { tick: 4, discovery: 0.01, cv: 0.04 },
  ];

  it("ilk tetiklenen turu döndürür (eşikler aday ve dışarıdan verilebilir)", () => {
    // Son üç turun ortalaması (0,1+0,02+0,01)/3 ≈ 0,043 · cv ≈ 0,097 → 4. turda.
    const onset = resolveSaturationOnset(saturated, {
      window: 3,
      discoveryMax: CANDIDATE_DISCOVERY_MAX,
      cvMax: CANDIDATE_CV_MAX,
    });
    expect(onset.index).toBe(3);
    expect(onset.tick).toBe(4);
    expect(onset.share).toBe(1);
  });

  it("tek sinyal eşiği geçmiyorsa tetiklenmez (iki sinyal birlikte)", () => {
    const highCv = saturated.map((sample) => ({ ...sample, cv: 0.5 }));
    expect(resolveSaturationOnset(highCv)).toBe(null);
    const highDiscovery = saturated.map((sample) => ({ ...sample, discovery: 0.5 }));
    expect(resolveSaturationOnset(highDiscovery)).toBe(null);
  });

  it("geçersiz eşikle hüküm kurmaz", () => {
    expect(resolveSaturationOnset(saturated, { discoveryMax: NaN })).toBe(null);
  });
});

describe("özet", () => {
  it("ölçüm yokken sayı UYDURMAZ", () => {
    const s = summariseSaturation([]);
    expect(s.analyses).toBe(0);
    expect(s.discoveryMedian).toBe(null);
    expect(s.cvMedian).toBe(null);
    expect(s.onset).toBe(null);
    expect(s.regime).toBe("doygun-değil");
  });

  it("doygun kuyruk → doygun; erken doygunluk sonrası hareket → geç-hareket", () => {
    const steady = [
      { tick: 1, cells: 4, discovery: 0.9, cv: 0.6, detections: 1 },
      { tick: 2, cells: 5, discovery: 0.1, cv: 0.2, detections: 1 },
      { tick: 3, cells: 5, discovery: 0.02, cv: 0.05, detections: 2 },
      { tick: 4, cells: 5, discovery: 0.02, cv: 0.04, detections: 2 },
      { tick: 5, cells: 5, discovery: 0.03, cv: 0.04, detections: 2 },
      { tick: 6, cells: 5, discovery: 0.02, cv: 0.03, detections: 2 },
    ];
    expect(summariseSaturation(steady).regime).toBe("doygun");
    const late = [...steady.slice(0, 4), { tick: 5, cells: 9, discovery: 0.8, cv: 0.5, detections: 3 }];
    expect(summariseSaturation(late).regime).toBe("geç-hareket");
  });

  it("eşik süpürmesi aynı örneklerde yalnız kararı değiştirir", () => {
    const samples = [
      { tick: 1, discovery: 0.9, cv: 0.6 },
      { tick: 2, discovery: 0.01, cv: 0.2 },
      { tick: 3, discovery: 0.01, cv: 0.05 },
    ];
    // Son iki turun ortalaması: keşif %1, cv 0,125 — iki keşif eşiği de tetikler.
    const cells = sweepThresholds(samples, { window: 2, discoveries: [0.05, 0.2], cvs: [0.2] });
    expect(cells.map((row) => row.discoveryMax)).toEqual([0.05, 0.2]);
    expect(cells[0].triggered).toBe(true);
    expect(cells[1].triggered).toBe(true);
  });
});

describe("satır metni", () => {
  it("analiz, keşif, cv ve rejimi tek satırda yazar", () => {
    const text = saturationRowText({
      name: "kayit.bin",
      summary: {
        analyses: 12,
        cells: [10, 96],
        discoveryMedian: 0.04,
        discoveryTail: 0.02,
        cvMedian: 0.08,
        cvRange: [0.01, 0.14],
        onsetShare: 0.5,
        onset: { share: 0.5, tick: 7 },
        regime: "doygun",
      },
    });
    expect(text).toContain("12 analiz");
    expect(text).toContain("hücre 10–96");
    expect(text).toContain("keşif medyan %4");
    expect(text).toContain("doygunluk başlangıcı %50 (tur 7)");
    expect(text).toContain("doygun");
  });
});

describe.skipIf(!RUN)("doygunluk — gerçek kayıt koşumu", () => {
  it("kayıtları ölçer, eşik ızgarasını ve raporu yazar", () => {
    const result = runSaturationProbe({
      limit: Number(process.env.VOTEX_SATURATION_LIMIT || 6),
      seconds: Number(process.env.VOTEX_SATURATION_SECONDS || 60),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.reportPath.endsWith("doygunluk.md")).toBe(true);
    const measured = result.records.filter((record) => !record.error);
    expect(measured.length, "hiçbir kayıtta ölçüm yok").toBeGreaterThan(0);
    for (const record of measured) {
      expect(record.samples.length).toBeGreaterThan(0);
      // İlk analizde bütün hücreler yenidir; keşif 1'den büyük olamaz.
      expect(record.samples[0].discovery).toBe(1);
      for (const sample of record.samples) {
        if (sample.discovery !== null) expect(sample.discovery).toBeGreaterThanOrEqual(0);
        if (sample.discovery !== null) expect(sample.discovery).toBeLessThanOrEqual(1);
        if (sample.cv !== null) expect(sample.cv).toBeGreaterThanOrEqual(0);
      }
      expect(record.sweep.length).toBeGreaterThan(0);
    }
  }, 600_000);

});
