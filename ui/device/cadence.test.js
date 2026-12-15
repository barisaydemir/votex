import { describe, expect, it } from "vitest";

import {
  BURST_MAX_GAP_MS,
  CADENCE_DEFAULT_MS,
  CADENCE_MIN_SAMPLES,
  SILENCE_GATE_MAX_MS,
  burstEffectiveTimes,
  createCadenceMeter,
  sessionSilenceGateMs,
} from "./cadence.js";

describe("cadence — oturum kadans ölçeri", () => {
  it("medyan kadansı ve p90'ı ölçer", () => {
    const meter = createCadenceMeter();
    // Gerçek dağılıma yakın: çoğu 58–62 ms, birkaç uzun boşluk.
    [58, 60, 59, 61, 60, 58, 62, 60, 59, 61, 120, 58, 60, 59, 61, 60].forEach((gap) => meter.sampleGap(gap));
    expect(meter.count()).toBe(16);
    expect(meter.cadenceMs()).toBe(60);
    // Seçim kuralı sorted[floor(n·p)]: 16 örnekte p90 = 15. değer (62), 120 değil.
    expect(meter.p90Ms()).toBe(62);
  });

  it("örnek yokken kadans varsayılan, p90 null (sayı uydurulmaz)", () => {
    const meter = createCadenceMeter();
    expect(meter.cadenceMs()).toBe(CADENCE_DEFAULT_MS);
    expect(meter.p90Ms()).toBeNull();
    meter.sampleGap(null);
    meter.sampleGap("");
    expect(meter.count()).toBe(0);
  });

  it("demet içi (≤3 ms) ve sessizlik (>8 s) boşlukları kadans örneği değildir", () => {
    const meter = createCadenceMeter();
    meter.sampleGap(BURST_MAX_GAP_MS);
    meter.sampleGap(9000);
    expect(meter.count()).toBe(0);
    meter.sampleGap(60);
    expect(meter.count()).toBe(1);
  });

  it("pencere sınırlıdır (eski örnekler düşer)", () => {
    const meter = createCadenceMeter({ window: 8 });
    for (let i = 0; i < 40; i += 1) meter.sampleGap(50 + (i % 5));
    expect(meter.count()).toBe(8);
  });
});

describe("cadence — demet-farkında zamanlar", () => {
  it("demetin son karesi varışta, öncekiler kadans aralığıyla geriye gider", () => {
    expect(burstEffectiveTimes(1000, 3, 60)).toEqual([880, 940, 1000]);
    expect(burstEffectiveTimes(1000, 1, 60)).toEqual([1000]);
  });

  it("sıra artandır ve ham varış korunur (çağıran onu ayrıca tutar)", () => {
    const times = burstEffectiveTimes(5000, 3, 58);
    expect(times).toEqual([4884, 4942, 5000]);
    expect(times[0]).toBeLessThan(times[1]);
    expect(times[1]).toBeLessThan(times[2]);
  });

  it("geçersiz girdi boş dizi döndürür (damga uydurulmaz)", () => {
    expect(burstEffectiveTimes(null, 3, 60)).toEqual([]);
    expect(burstEffectiveTimes(1000, 0, 60)).toEqual([]);
    expect(burstEffectiveTimes("", 2, 60)).toEqual([]);
    // okunamayan kadans varsayılana düşer
    expect(burstEffectiveTimes(1000, 2, null)).toEqual([940, 1000]);
  });
});

describe("cadence — oturumdan türetilen sessizlik kapısı", () => {
  it("hızlı cihazda taban korunur (kapı daraltılmaz)", () => {
    // Gerçek PROTON ölçümü: p90 119 ms → 2,5×119 = 297 ms < 2 500 taban.
    expect(sessionSilenceGateMs({ baseMs: 2500, p90Ms: 119, samples: 96 })).toBe(2500);
  });

  it("yavaş cihazda kapı büyür, 100 ms'ye yukarı yuvarlanır", () => {
    expect(sessionSilenceGateMs({ baseMs: 2500, p90Ms: 1400, samples: 96 })).toBe(3500);
    expect(sessionSilenceGateMs({ baseMs: 2500, p90Ms: 900, samples: 96 })).toBe(2500);
    // 2,5×1500 = 3750 → 3800
    expect(sessionSilenceGateMs({ baseMs: 2500, p90Ms: 1500, samples: 96 })).toBe(3800);
  });

  it("kapı 8 s'de durur ve ölçüm yoksa taban döner", () => {
    expect(sessionSilenceGateMs({ baseMs: 2500, p90Ms: 6000, samples: 96 })).toBe(SILENCE_GATE_MAX_MS);
    expect(sessionSilenceGateMs({ baseMs: 2500, p90Ms: 2000, samples: CADENCE_MIN_SAMPLES - 1 })).toBe(2500);
    expect(sessionSilenceGateMs({ baseMs: 2500, p90Ms: null })).toBe(2500);
    // taban okunamazsa hüküm yok
    expect(sessionSilenceGateMs({ p90Ms: 2000, samples: 96 })).toBeNull();
  });
});
