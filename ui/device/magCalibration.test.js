import { describe, expect, it } from "vitest";
import {
  CAL_MIN_SAMPLES,
  CAL_MIN_SWEEP_COVERAGE_DEG,
  applyMagCalibration,
  fitMagCalibration,
  magCalibrationText,
  principalAxes,
  sphereFit,
  sweepCoverage,
} from "./magCalibration.js";

/** Deterministik sayaç: `Math.random` testte kullanılmaz (tekrarlanabilirlik). */
function lcg(seed = 12345) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * Tam tur (yatay düzlem) tarama: bilinen sapma + yarıçap + dikey bileşen.
 * Gerçek cihaz gibi: düzlem hafif eğik ve gürültülü.
 */
function circleSweep({ offset = [10, -20, 5], radius = 200, vertical = [0, 0, 60], n = 240, noise = 0.01, arc = 360 } = {}) {
  const rand = lcg(7);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const deg = (arc * i) / n;
    const rad = (deg * Math.PI) / 180;
    const nx = (rand() - 0.5) * 2 * noise * radius;
    const ny = (rand() - 0.5) * 2 * noise * radius;
    const nz = (rand() - 0.5) * 2 * noise * radius;
    out.push({
      mag: [
        offset[0] + radius * Math.cos(rad) + nx,
        offset[1] + radius * Math.sin(rad) + ny,
        offset[2] + vertical[2] + nz,
      ],
    });
  }
  return out;
}

/** Küre üzerinde düzgün dağılım (3B tarama): soft-iron ölçülebilir. */
function sphereSweep({ offset = [3, -4, 7], radius = 100, n = 400, noise = 0.005 } = {}) {
  const rand = lcg(99);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const u = rand() * 2 - 1;
    const phi = rand() * 2 * Math.PI;
    const r = Math.sqrt(Math.max(0, 1 - u * u));
    const jitter = 1 + (rand() - 0.5) * 2 * noise;
    out.push({
      mag: [
        offset[0] + radius * r * Math.cos(phi) * jitter,
        offset[1] + radius * r * Math.sin(phi) * jitter,
        offset[2] + radius * u * jitter,
      ],
    });
  }
  return out;
}

/** Anomali kanalı: sıfır ortalamalı, büyük salınımlı, sabit büyüklük YOK. */
function anomalySweep({ n = 500 } = {}) {
  const rand = lcg(4242);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    // Her bileşen bağımsız büyük salınım: |B| sabit değil (gerçek #4–#6 gibi).
    out.push({ mag: [(rand() - 0.5) * 2000, (rand() - 0.5) * 2000, (rand() - 0.5) * 2000] });
  }
  return out;
}

describe("sphereFit", () => {
  it("bilinen küreyi geri verir (merkez + yarıçap)", () => {
    const fit = sphereFit(sphereSweep({ offset: [12, -7, 3], radius: 150, noise: 0 }).map((s) => s.mag));
    expect(fit).not.toBeNull();
    expect(fit.center[0]).toBeCloseTo(12, 1);
    expect(fit.center[1]).toBeCloseTo(-7, 1);
    expect(fit.center[2]).toBeCloseTo(3, 1);
    expect(fit.radius).toBeCloseTo(150, 0);
  });

  it("4 noktadan az örnekte çözüm yok (uydurma merkez yazılmaz)", () => {
    expect(sphereFit([[1, 2, 3], [4, 5, 6], [7, 8, 9]])).toBeNull();
  });
});

describe("sweepCoverage", () => {
  it("tam tur 360° ve boşluk 0", () => {
    const offsets = circleSweep({ offset: [0, 0, 0], vertical: [0, 0, 0] }).map((s) => s.mag);
    const cov = sweepCoverage(offsets);
    expect(cov.coveredDeg).toBe(360);
    expect(cov.maxGapDeg).toBe(0);
  });

  it("yarım tur kapsama ~180° ve boşluk ~180°", () => {
    const pts = circleSweep({ offset: [0, 0, 0], vertical: [0, 0, 0], arc: 180 }).map((s) => s.mag);
    const cov = sweepCoverage(pts);
    expect(cov.coveredDeg).toBeGreaterThanOrEqual(150);
    expect(cov.coveredDeg).toBeLessThanOrEqual(210);
    expect(cov.maxGapDeg).toBeGreaterThanOrEqual(150);
  });

  it("düzlemsel taramada düzlemdışı pay ~0, küresel taramada büyük", () => {
    const plane = sweepCoverage(circleSweep({ vertical: [0, 0, 0] }).map((s) => s.mag));
    const sphere = sweepCoverage(sphereSweep({}).map((s) => s.mag));
    expect(plane.flatness).toBeLessThan(0.01);
    expect(sphere.flatness).toBeGreaterThan(0.3);
  });
});

describe("principalAxes", () => {
  it("özdeğerler büyükten küçüğe sıralı döner", () => {
    const e = principalAxes([
      [5, 0, 0],
      [0, 1, 0],
      [0, 0, 3],
    ]);
    expect(e.values[0]).toBeCloseTo(5, 6);
    expect(e.values[1]).toBeCloseTo(3, 6);
    expect(e.values[2]).toBeCloseTo(1, 6);
  });
});

describe("fitMagCalibration", () => {
  it("tam tur taramada bilinen sapmayı bulur, |B| CV düşer", () => {
    const fit = fitMagCalibration(circleSweep({ offset: [10, -20, 5], radius: 200 }));
    expect(fit.ok).toBe(true);
    expect(fit.samples).toBe(240);
    expect(fit.offset[0]).toBeCloseTo(10, 0);
    expect(fit.offset[1]).toBeCloseTo(-20, 0);
    // DÜZLEM DIŞI sapma ÖLÇÜLEMEZ (veri o eksende hiç değişmiyor) — sıfır
    // yazılır, uydurulmaz. Ölçüldü: sıfıra çekmezsek sentetik yayda 5 → 58.
    expect(fit.offset[2]).toBeCloseTo(0, 1);
    expect(fit.offsetBasis).toBe("plane");
    // Düzlemsel tarama: eksen ölçeği ölçülmez, kimlik kalır ve bu SÖYLENİR.
    expect(fit.softIron).toBe(false);
    expect(fit.scale).toEqual([1, 1, 1]);
    expect(fit.residual.cvAfter).toBeLessThan(fit.residual.cvBefore);
    expect(fit.coverage.coveredDeg).toBe(360);
  });

  it("3B taramada soft-iron ölçeği de ölçülür", () => {
    const fit = fitMagCalibration(sphereSweep({ offset: [3, -4, 7], radius: 100 }));
    expect(fit.ok).toBe(true);
    expect(fit.softIron).toBe(true);
    expect(fit.scale[0]).toBeCloseTo(1, 1);
    expect(fit.scale[1]).toBeCloseTo(1, 1);
    expect(fit.scale[2]).toBeCloseTo(1, 1);
  });

  it("yarım turda çevirme kanıtı yetersiz: kalibrasyon YAZILMAZ", () => {
    const fit = fitMagCalibration(circleSweep({ arc: 120 }));
    expect(fit.ok).toBe(false);
    expect(fit.offset).toBeNull();
    expect(fit.scale).toBeNull();
    expect(fit.reason).toContain("çevirme kanıtı yetersiz");
    expect(fit.reason).toContain(`${CAL_MIN_SWEEP_COVERAGE_DEG}°`);
    expect(fit.coverage.coveredDeg).toBeLessThan(CAL_MIN_SWEEP_COVERAGE_DEG);
  });

  it("kapsama yeterli ama boşluk büyükse boşluk sebebi yazılır", () => {
    // 0–120° + 240–360°: kapsama 240° (eşiğe tam) ama 120–240° arası BOŞ.
    // İki yay x eksenine göre simetrik — daire merkezi kayması sonucu bozmaz.
    const rand = lcg(5);
    const list = [];
    for (let i = 0; i < 300; i += 1) {
      const deg = i < 150 ? (120 * i) / 150 : 240 + (120 * (i - 150)) / 150;
      const rad = (deg * Math.PI) / 180;
      list.push({
        mag: [
          200 * Math.cos(rad) + (rand() - 0.5) * 2,
          200 * Math.sin(rad) + (rand() - 0.5) * 2,
          // z'de hafif salınım: küre fiti için gerekli (tam düz veride tekil).
          60 + (rand() - 0.5) * 6,
        ],
      });
    }
    const fit = fitMagCalibration(list);
    expect(fit.coverage.coveredDeg).toBeGreaterThanOrEqual(CAL_MIN_SWEEP_COVERAGE_DEG);
    expect(fit.ok).toBe(false);
    expect(fit.reason).toContain("en büyük boşluk");
  });

  it("anomali kanalı kalibre edilemez: sebep ölçülen CV'yi taşır", () => {
    const fit = fitMagCalibration(anomalySweep());
    expect(fit.ok).toBe(false);
    expect(fit.reason).toContain("kalibre edilebilir bir alan taşımıyor");
    expect(fit.reason).toContain("|B| CV");
  });

  it("alan zaten düzgünse 'gerekmiyor' der (arıza değil)", () => {
    const fit = fitMagCalibration(circleSweep({ offset: [0, 0, 0], vertical: [0, 0, 60], noise: 0.002 }));
    expect(fit.ok).toBe(false);
    expect(fit.reason).toContain("kalibrasyon gerekmiyor");
  });

  it("örnek yetmiyorsa sebep söylenir, fit denenmez", () => {
    const fit = fitMagCalibration(circleSweep({ n: CAL_MIN_SAMPLES - 1 }));
    expect(fit.ok).toBe(false);
    expect(fit.reason).toContain("örnek yetmiyor");
    expect(fit.offset).toBeNull();
  });

  it("bozuk/eksik üçlüler ölçüme girmez (`Number(null) = 0` tuzağı)", () => {
    const list = [
      ...circleSweep({ n: 60 }).map((s) => s),
      { mag: [null, 10, 20] },
      { mag: null },
      { mag: [1, 2] },
      null,
    ];
    const fit = fitMagCalibration(list);
    expect(fit.samples).toBe(60);
  });

  it("boş girdi çökmez", () => {
    expect(fitMagCalibration(null).ok).toBe(false);
    expect(fitMagCalibration([]).reason).toContain("örnek yetmiyor");
  });
});

describe("applyMagCalibration", () => {
  const calibration = { ok: true, offset: [10, -20, 5], scale: [1.5, 1, 0.5] };

  it("sapmayı çıkarır, ölçeği uygular", () => {
    expect(applyMagCalibration([20, -10, 15], calibration)).toEqual([15, 10, 5]);
  });

  it("doğrulanmamış kalibrasyon uygulanmaz (yarım düzeltme yok)", () => {
    expect(applyMagCalibration([1, 2, 3], { ...calibration, ok: false })).toBeNull();
    expect(applyMagCalibration([1, 2, 3], null)).toBeNull();
    expect(applyMagCalibration([1, 2, 3], { ok: true })).toBeNull();
  });

  it("bozuk vektörde null", () => {
    expect(applyMagCalibration([1, null, 3], calibration)).toBeNull();
    expect(applyMagCalibration(null, calibration)).toBeNull();
  });
});

describe("magCalibrationText", () => {
  it("geçerli kalibrasyonda sapma/ölçek/CV/tarama yazılır", () => {
    const text = magCalibrationText(fitMagCalibration(circleSweep({ offset: [10, -20, 5] })));
    expect(text).toContain("kalibrasyon: sapma (10, -20, 0)");
    expect(text).toContain("ölçek 1/1/1 · düzlem dışı sapma ölçülmedi (tarama 3B değil)");
    expect(text).toContain("|B| CV %");
    expect(text).toContain("tarama 360°");
  });

  it("3B taramada ölçek sayıları yazılır", () => {
    const text = magCalibrationText(fitMagCalibration(sphereSweep({})));
    expect(text).toContain("ölçek ");
    expect(text).not.toContain("ölçek 1/1/1");
  });

  it("reddedilen sonuçta sebep yazılır, sayı uydurulmaz", () => {
    expect(magCalibrationText(fitMagCalibration(circleSweep({ arc: 90 })))).toContain("kalibrasyon yok — çevirme kanıtı yetersiz");
    expect(magCalibrationText(null)).toContain("kalibrasyon yok");
  });
});
