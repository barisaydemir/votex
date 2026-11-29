import { describe, it, expect } from "vitest";
import {
  arrivalTiming,
  clockDeviation,
  distanceFractions,
  parseArrivals,
  runClockArrivalProbe,
} from "./clockArrivalProbe.mjs";

describe("clockArrivalProbe — alım yan dosyası", () => {
  it("başlığı ve bozuk satırları atlar, sıra bozulmasını sayar", () => {
    const parsed = parseArrivals(
      "arrived_ms,offset,bytes\n1000,0,44\n2000,44,44\n\nbozuk\n1500,88,44\n",
    );
    expect(parsed.rows.map((r) => r.ms)).toEqual([1000, 2000, 1500]);
    // Başlık + "bozuk" satırı atlanır; boş satır sayılmaz.
    expect(parsed.skipped).toBe(2);
    expect(parsed.outOfOrder).toBe(1);
    expect(parsed.monotonic).toBe(false);
  });

  it("mesafe oranı kümülatif Öklid yoldan gelir", () => {
    const { fractions, total } = distanceFractions([
      { x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 },
    ]);
    expect(total).toBe(7);
    expect(fractions).toEqual([0, 3 / 7, 1]);
    expect(distanceFractions([{ x: 0, y: 0 }, { x: 0, y: 0 }]).fractions).toBeNull();
  });
});

describe("clockArrivalProbe — zamanlama", () => {
  it("başlangıç/bitiş ofsetleri ve mtime farkını ölçer", () => {
    const arrivals = [10_000, 11_000, 12_000, 13_000].map((ms) => ({ ms }));
    const timing = arrivalTiming({
      arrivals,
      startMs: 9_500,
      stopMs: 15_000,
      mtimeMs: 13_100,
    });
    expect(timing.ok).toBe(true);
    expect(timing.spanS).toBe(3);
    expect(timing.startOffsetS).toBe(0.5);
    expect(timing.metaGapS).toBe(2);
    expect(timing.mtimeAfterLastS).toBe(0.1);
    // Bitiş kaynağı HER ZAMAN son alım: künye bitişi yalnız karşılaştırma.
    expect(timing.stopSource).toBe("arrivals");

    // Künyede bitiş yoksa da kaynak son alım kalır (uydurma yok).
    expect(arrivalTiming({ arrivals, startMs: 9_500 }).metaGapS).toBeNull();
    expect(arrivalTiming({ arrivals: [{ ms: 1 }] }).ok).toBe(false);
  });
});

describe("clockArrivalProbe — sapma", () => {
  it("sabit hızda giden iz + eşit aralıklı alım → sapma ~0", () => {
    const points = [0, 1, 2, 3, 4].map((x) => ({ x, y: 0 }));
    const arrivals = [0, 1, 2, 3, 4].map((s) => ({ ms: 1000 + s * 1000 }));
    const measured = clockDeviation({ points, arrivals, startMs: 1000, stopMs: 5000 });
    expect(measured.ok).toBe(true);
    expect(measured.aligned).toBe(true);
    expect(measured.medianAbsS).toBe(0);
    expect(measured.maxAbsS).toBe(0);
    expect(measured.cadenceHz).toBe(1);
  });

  it("başta bekleme: mesafe oranı zamanın gerisinde kalır (saat geride)", () => {
    // İlk üç nokta aynı yerde (duruş), sonra iki nokta 10 birim ileride.
    const points = [
      { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 },
    ];
    const arrivals = [0, 250, 500, 750, 1000].map((ms) => ({ ms }));
    const measured = clockDeviation({ points, arrivals });
    expect(measured.ok).toBe(true);
    // %50 konumda (ilk 10 birimlik adım) gerçek zaman %75 → 0,25 s ileri.
    expect(measured.atP50).toBe(0.25);
    expect(measured.leadS).toBe(0.5);
    expect(measured.lagS).toBe(0);
  });

  it("satır ≠ alım satırı → orantılı eşleşir ve bunu söyler", () => {
    const points = [0, 1, 2].map((x) => ({ x, y: 0 }));
    const arrivals = [0, 1, 2, 3, 4].map((s) => ({ ms: 1000 + s * 1000 }));
    const measured = clockDeviation({ points, arrivals });
    expect(measured.aligned).toBe(false);
    expect(measured.rows).toBe(3);
    expect(measured.arrivals).toBe(5);
    expect(measured.ok).toBe(true);
  });

  it("satır modeli: mesafe oranı duruşta ilerlemez, satır sırası ilerler", () => {
    // İlk üç nokta aynı yerde (duruş): mesafe oranı zamanın gerisinde kalır.
    const points = [
      { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 },
    ];
    const arrivals = [0, 250, 500, 750, 1000].map((ms) => ({ ms }));
    const distance = clockDeviation({ points, arrivals });
    const rows = clockDeviation({ points, arrivals, model: "index" });
    expect(distance.atP50).toBe(0.25);
    // Satır sırası = zaman sırası → artık yok (aynı kadans).
    expect(rows.model).toBe("index");
    expect(rows.medianAbsS).toBe(0);
    expect(rows.maxAbsS).toBe(0);
    // Kanıt yoksa satır modeli de ölçüm uydurmaz.
    expect(clockDeviation({ points: [{ x: 0, y: 0 }], arrivals, model: "index" }).ok).toBe(false);
    expect(clockDeviation({ points, arrivals: [], model: "index" }).ok).toBe(false);
  });

  it("kanıt yoksa ölçüm yok (sapma 0 yazılmaz)", () => {
    expect(clockDeviation({ points: [{ x: 0, y: 0 }], arrivals: [] }).ok).toBe(false);
    expect(clockDeviation({ points: [{ x: 0, y: 0 }, { x: 1, y: 0 }], arrivals: [{ ms: 5 }] }).ok)
      .toBe(false);
  });
});

describe.runIf(process.env.VOTEX_CLOCK_ARRIVAL_AUDIT === "1")("clockArrivalProbe — gerçek kayıt", () => {
  it("gerçek kayıtlarda saat sapmasını ölçer ve raporu yazar", () => {
    const result = runClockArrivalProbe();
    expect(result.error ?? null).toBeNull();
    expect(result.reportPath).toMatch(/saat-alim-sapmasi\.md$/);
    expect(result.summary.records).toBeGreaterThan(0);
  });
});
