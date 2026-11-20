import { describe, it, expect } from "vitest";
import { createBtJsonAssembler, createLiveHeatAccumulator, LIVE_MAP_MODE } from "../btStream.js";

const rowText = (i) => `${i},${i + 1},${i + 2},${(i * 0.1).toFixed(2)},${(i * 0.2).toFixed(2)}\n`;

describe("canlı kuyruk — hiçbir satır düşmez", () => {
  it("N satır gönderilince N satır saklanır ve hiçbiri kırpılmaz", () => {
    const a = createBtJsonAssembler();
    const N = 2500;
    for (let i = 0; i < N; i += 1) a.pushText(rowText(i));
    expect(a.length()).toBe(N);
    expect(a.values()).toHaveLength(N);
    expect(a.stats().droppedCount).toBe(0);
    expect(a.values()[0]).toEqual(a.valuesFrom(0)[0]);
    expect(a.valuesFrom(N - 1)).toHaveLength(1);
  });

  it("geliş zamanı her satır için kaydedilir ve sırası bozulmaz", () => {
    const a = createBtJsonAssembler();
    a.pushText(rowText(0));
    a.pushText(rowText(1));
    expect(a.arrivedAtOf(0)).toBeTypeOf("number");
    expect(a.arrivedAtOf(1)).toBeGreaterThanOrEqual(a.arrivedAtOf(0));
    expect(a.arrivedAtOf(2)).toBeNull();
  });

  it("artımlı analiz, tam yeniden hesapla aynı noktaları üretir (yalnız yeni satırları işler)", () => {
    const opts = { ...LIVE_MAP_MODE };
    const a = createBtJsonAssembler();
    const inc = createLiveHeatAccumulator(opts);
    for (let i = 0; i < 120; i += 1) {
      a.pushText(rowText(i));
      if (i % 7 === 0) inc.update(a);
    }
    const incremental = inc.update(a);
    const full = createLiveHeatAccumulator(opts).update(a.values());
    expect(incremental).toEqual(full);
    expect(inc.processedCount()).toBe(120);
  });

  it("kuyruk derinliği: analiz sonrası işlenmemiş satır sayısı görünür", () => {
    const a = createBtJsonAssembler();
    const inc = createLiveHeatAccumulator({ ...LIVE_MAP_MODE });
    for (let i = 0; i < 10; i += 1) a.pushText(rowText(i));
    inc.update(a);
    for (let i = 10; i < 15; i += 1) a.pushText(rowText(i));
    expect(a.length() - inc.processedCount()).toBe(5);
    expect(a.length()).toBe(15);
  });

  it("sıfırlama önbelleği geçersiz kılar ve yeni akış eskiyi taşımaz", () => {
    const a = createBtJsonAssembler();
    const inc = createLiveHeatAccumulator({ ...LIVE_MAP_MODE });
    for (let i = 0; i < 5; i += 1) a.pushText(rowText(i));
    inc.update(a);
    a.reset();
    inc.reset();
    for (let i = 0; i < 3; i += 1) a.pushText(rowText(i));
    expect(inc.update(a)).toEqual(createLiveHeatAccumulator({ ...LIVE_MAP_MODE }).update(a.values()));
  });
});
