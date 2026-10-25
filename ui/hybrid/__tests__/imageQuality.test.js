import { describe, it, expect } from "vitest";
import {
  CAPTURE_VERDICTS,
  CAPTURE_VERDICT_COLORS,
  FLAT_RATIO_LIMITED,
  FLAT_RATIO_UNUSABLE,
  MATCH_RATIO_LIMITED,
  MATCH_RATIO_UNUSABLE,
  PX_PER_CELL_LIMITED,
  PX_PER_CELL_UNUSABLE,
  analysePalette,
  assessCapture,
  captureQualityDetailText,
  captureQualityText,
  measureCapturePixels,
  refineCapture,
  samePaletteColor,
} from "../imageQuality.js";

/**
 * imageQuality.test.js — çekim kalitesi hükmü.
 *
 * Sözleşme:
 *   1. Hüküm ÖLÇÜLEN değerlerden çıkar; ölçülemeyen metrik metne girmez
 *      ("eşleşme %0" gibi uydurma sayı yok — analizden önce eşleşme bilinmez).
 *   2. Hüküm analizi engellemez; sözcükler ve renkler tek kaynaktan gelir.
 *   3. Analiz kanıtı (eşleşme oranı) hükmü yalnız KÖTÜLEŞTİREBİLİR.
 *   4. Eşikler gerçek karelerin ölçümüyle kalibre edildi; aşağıdaki fikstür o
 *      tabloyu kilitler (gerçek karelerde ölçülen uç değerler UYARI ÜRETMEZ).
 */

/** Sentetik görüntü: sol `strip` sütun renk rampası, kalanı düz harita rengi. */
function makeImage({
  width = 400,
  height = 200,
  strip = 20,
  mapRgb = [64, 120, 64],
  stripRamp = true,
  mapRgbFor = null,
} = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      let rgb;
      if (x < strip) {
        if (stripRamp) {
          // Mavi → kırmızı dikey KADEMELİ skala (ekran renk şeridi gibi):
          // her bant ~5 satır aynı renk, sonra ton sıçrar. Düz gradyan
          // "şerit" sayılmaz ve palet tek renge çökerdi.
          const band = Math.max(1, Math.round(height / 40));
          const step = Math.min(39, Math.floor(y / band));
          const hue = 240 - (180 * step) / 39;
          rgb = hsvToRgb(hue, 0.85, 0.95);
        } else {
          rgb = [128, 128, 128];
        }
      } else {
        rgb = mapRgbFor ? mapRgbFor(x, y) : mapRgb;
      }
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

function hsvToRgb(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** Test çerçevesi — şerit ölçümü yeniden koşmasın (tek kural: `imageFrame`). */
function frameFor(width, height, strip = 20) {
  return {
    width,
    height,
    stripWidth: strip,
    mapX0: strip,
    mapWidth: width - strip,
    mapHeight: height,
    source: "detected",
    confidence: 0.8,
    note: "test",
  };
}

/** Sağlıklı ölçüm (kırpma yok, yeterli çözünürlük, düz olmayan palet). */
function healthyMeasurement(overrides = {}) {
  const image = makeImage({ mapRgbFor: (x, y) => [(x * 7) % 200 + 30, (y * 11) % 200 + 30, 90] });
  const measurement = measureCapturePixels(image, {
    frame: frameFor(image.width, image.height),
    gridRes: 64,
  });
  return { ...measurement, ...overrides };
}

describe("analysePalette — paletin çözünürlüğü", () => {
  it("düz paleti satır/basamak/düz koşu olarak ölçer", () => {
    // 10 satır: 4 renk değişimi, sonra 6 satır AYNI renk (doygun bölge)
    const lut = [
      { h: 240, s: 0.6, v: 0.9 },
      { h: 230, s: 0.6, v: 0.9 },
      { h: 220, s: 0.6, v: 0.9 },
      { h: 210, s: 0.6, v: 0.9 },
      { h: 200, s: 0.6, v: 0.9 },
      { h: 200, s: 0.6, v: 0.9 },
      { h: 200, s: 0.6, v: 0.9 },
      { h: 200, s: 0.6, v: 0.9 },
      { h: 200, s: 0.6, v: 0.9 },
      { h: 200, s: 0.6, v: 0.9 },
    ];
    const p = analysePalette(lut, { ntRange: 500 });
    expect(p.rows).toBe(10);
    expect(p.steps).toBe(5);
    expect(p.duplicateRows).toBe(5);
    expect(p.maxFlatRun).toBe(6);
    expect(p.flatRatio).toBeCloseTo(0.6, 6);
    // 6 satır × (1000 nT / 9 aralık) ≈ 667 nT okunamaz
    expect(p.flatSpanNT).toBeCloseTo((6 * 1000) / 9, 4);
  });

  it("boş/bozuk LUT'ta sayı uydurmaz", () => {
    expect(analysePalette([])).toEqual({
      rows: 0, steps: 0, duplicateRows: 0, maxFlatRun: 0, flatRatio: 0, flatSpanNT: 0,
    });
    expect(analysePalette(null).rows).toBe(0);
  });

  it("aynı renk eşiği: ton 180°'den sarar, küçük fark aynı sayılır", () => {
    // 0°'den saran fark KÜÇÜK sayılır (359,85 ↔ 0,05 = 0,2°)
    expect(samePaletteColor({ h: 359.85, s: 0.5, v: 0.5 }, { h: 0.05, s: 0.5, v: 0.5 })).toBe(true);
    // 2° fark eşiğin üstünde: ayrı renk
    expect(samePaletteColor({ h: 359, s: 0.5, v: 0.5 }, { h: 1, s: 0.5, v: 0.5 })).toBe(false);
    expect(samePaletteColor({ h: 10, s: 0.5, v: 0.5 }, { h: 40, s: 0.5, v: 0.5 })).toBe(false);
    expect(samePaletteColor({ h: 10, s: 0.5, v: 0.5 }, { h: 10, s: 0.9, v: 0.5 })).toBe(false);
  });
});

describe("measureCapturePixels — ölçüm", () => {
  it("verilen çerçeveyi kullanır (şerit kuralı ikinci kez yazılmaz)", () => {
    const image = makeImage();
    const frame = frameFor(image.width, image.height, 24);
    const m = measureCapturePixels(image, { frame, gridRes: 64 });
    expect(m.frame).toBe(frame);
    expect(m.resolution.mapWidth).toBe(image.width - 24);
    expect(m.resolution.pxPerCell).toBeCloseTo((image.width - 24) / 64, 6);
  });

  it("geçersiz piksel verisinde null döner", () => {
    expect(measureCapturePixels(null)).toBeNull();
    expect(measureCapturePixels({ width: 0, height: 0, data: null })).toBeNull();
  });

  it("kırpılmış piksel oranını örnekleyerek ölçer", () => {
    const white = measureCapturePixels(
      makeImage({ mapRgb: [255, 255, 255] }),
      { frame: frameFor(400, 200), gridRes: 64 },
    );
    expect(white.clipping.clippedRatio).toBeGreaterThan(0.95);
    const normal = measureCapturePixels(makeImage(), { frame: frameFor(400, 200), gridRes: 64 });
    expect(normal.clipping.clippedRatio).toBe(0);
  });
});

describe("assessCapture — yapısal hüküm", () => {
  it("sağlıklı kare → uygun", () => {
    const a = assessCapture(healthyMeasurement());
    expect(a.verdict).toBe(CAPTURE_VERDICTS.OK);
    expect(a.problem).toBeNull();
    expect(captureQualityText(a)).toMatch(/^🟢 çekim uygun · şerit 20 px/);
  });

  it("şerit ölçülemedi (fallback) → uygun değil + düzeltme", () => {
    const m = healthyMeasurement();
    const a = assessCapture({
      ...m,
      frame: { ...m.frame, source: "fallback", note: "şerit ölçülemedi" },
    });
    expect(a.verdict).toBe(CAPTURE_VERDICTS.UNUSABLE);
    const text = captureQualityText(a);
    expect(text).toContain("şerit/harita sınırı bulunamadı");
    expect(text).toContain("→ görüntüyü kırpmadan");
    expect(a.problem.fix).toBeTruthy();
  });

  it("palet düz koşusu eşiği aşınca sınırlı/uygun değil (ölçülen satır sayısıyla)", () => {
    const base = healthyMeasurement();
    // 100 satır: ilk 10'u aynı renk (%10 → sınır), kalanı 5°'lik basamaklar
    const flatLut = Array.from({ length: 100 }, (_, i) =>
      i < FLAT_RATIO_LIMITED * 100 ? { h: 200, s: 0.6, v: 0.9 } : { h: 200 - (i - 9) * 5, s: 0.6, v: 0.9 });
    const limited = assessCapture({ ...base, palette: analysePalette(flatLut) });
    expect(limited.verdict).toBe(CAPTURE_VERDICTS.LIMITED);
    expect(captureQualityText(limited)).toContain("palet düz bölümü 10 satır");

    const unusableLut = Array.from({ length: 100 }, () => ({ h: 200, s: 0.6, v: 0.9 }));
    const unusable = assessCapture({ ...base, palette: analysePalette(unusableLut) });
    expect(unusable.verdict).toBe(CAPTURE_VERDICTS.UNUSABLE);
    expect(FLAT_RATIO_UNUSABLE).toBeGreaterThan(FLAT_RATIO_LIMITED);
  });

  it("hücre başına piksel düşükse çözünürlük uyarısı verir", () => {
    const image = makeImage({ width: 100, height: 60 });
    const m = measureCapturePixels(image, { frame: frameFor(100, 60), gridRes: 64 });
    const a = assessCapture(m);
    expect(m.resolution.pxPerCell).toBeLessThan(PX_PER_CELL_LIMITED);
    expect(a.verdict).toBe(CAPTURE_VERDICTS.UNUSABLE); // 80/64 = 1.25 px
    expect(PX_PER_CELL_UNUSABLE).toBeLessThan(PX_PER_CELL_LIMITED);
    expect(captureQualityText(a)).toContain("hücre başına 1.3 px");
  });

  it("kırpma HÜKÜM VERMEZ, ölçülüp başlıkta raporlanır (yanlış alarm düzeltmesi)", () => {
    // ÖLÇÜLDÜ: gerçek karelerde harita piksellerinin %16–55'i beyaz kırpıkken
    // eşleşme %96–99 kaldı ve dolu hücre sayısı ARTTI — çıkarım bozulmuyor.
    const m = measureCapturePixels(
      makeImage({ mapRgb: [255, 255, 255] }),
      { frame: frameFor(400, 200), gridRes: 64 },
    );
    const a = assessCapture(m);
    expect(m.clipping.clippedRatio).toBeGreaterThan(0.9);
    expect(a.verdict).toBe(CAPTURE_VERDICTS.OK);
    // Satır "parlaklığı düşür" gibi bir düzeltme önermez…
    expect(captureQualityText(a)).not.toContain("parlaklık");
    // …ama ölçüm kaybolmaz: başlıkta yazar.
    expect(captureQualityDetailText(a)).toContain("kırpılmış");
    expect(captureQualityDetailText(a)).toContain("%100.0");
  });

  it("2,8 px/hücre yanlış alarm üretmez (ölçülen 200 px kırpma)", () => {
    const image = makeImage({ width: 200, height: 200 });
    const m = measureCapturePixels(image, { frame: frameFor(200, 200), gridRes: 64 });
    expect(m.resolution.pxPerCell).toBeCloseTo(2.8, 1);
    expect(assessCapture(m).verdict).toBe(CAPTURE_VERDICTS.OK);
  });

  it("ölçüm yoksa hüküm 'unknown' ve satır boş", () => {
    const a = assessCapture(null);
    expect(a.verdict).toBe(CAPTURE_VERDICTS.UNKNOWN);
    expect(captureQualityText(a)).toBe("");
    expect(captureQualityDetailText(a)).toBe("");
  });

  it("renkler tek kaynaktan", () => {
    expect(CAPTURE_VERDICT_COLORS.unknown).toBeUndefined();
    expect(CAPTURE_VERDICT_COLORS.ok).toMatch(/^#/);
    expect(CAPTURE_VERDICT_COLORS.unusable).toMatch(/^#/);
  });
});

describe("refineCapture — içerik kanıtı", () => {
  const okAssessment = () => assessCapture(healthyMeasurement());

  it("analiz öncesi satır eşleşme YAZMAZ (ölçülmemiş sayı yok)", () => {
    const text = captureQualityText(okAssessment());
    expect(text).not.toContain("eşleşme");
    expect(text).not.toContain("%0");
  });

  it("düşük eşleşme hükmü kötüleştirir ve ton bandını gerekçeye yazar", () => {
    const a = refineCapture(okAssessment(), {
      maskCounts: { matched: 20, rejected: 980, matchPercent: 0.02 },
      rejectedProfile: fakeProfile({ turkuaz: 700, mavi: 280 }),
    });
    expect(a.verdict).toBe(CAPTURE_VERDICTS.UNUSABLE);
    const text = captureQualityText(a);
    expect(text).toContain("eşleşme %2");
    expect(text).toContain("palet haritayla uyuşmuyor");
    expect(text).toContain("→ renk şeridi de görünen tam kare çek");
    expect(MATCH_RATIO_UNUSABLE).toBeLessThan(MATCH_RATIO_LIMITED);
  });

  it("orta eşleşme sınırlı yapar", () => {
    const a = refineCapture(okAssessment(), { maskCounts: { matchPercent: 0.12 } });
    expect(a.verdict).toBe(CAPTURE_VERDICTS.LIMITED);
    expect(captureQualityText(a)).toContain("eşleşme %12");
  });

  it("yüksek eşleşme hüküm değiştirmez — ton kayması bu yolla yakalanmaz (ölçülen sınır)", () => {
    // ÖLÇÜLDÜ: +60° ton kayması bile %97–99 "eşleşir" (paletin başka geçerli
    // rengine düşüyor). Bu test o sınırı kilitler: eşleşme tek başına palet
    // kayması kanıtı değildir.
    const a = refineCapture(okAssessment(), { maskCounts: { matchPercent: 0.98 } });
    expect(a.verdict).toBe(CAPTURE_VERDICTS.OK);
  });

  it("iyi eşleşme hükmü DEĞİŞTİRMEZ (satıra ölçülen yüzde eklenir)", () => {
    const a = refineCapture(okAssessment(), {
      maskCounts: { matched: 900, rejected: 100, matchPercent: 0.9 },
      rejectedProfile: fakeProfile({ kırmızı: 100 }),
    });
    expect(a.verdict).toBe(CAPTURE_VERDICTS.OK);
    expect(captureQualityText(a)).toContain("eşleşme %90");
  });

  it("uygun değil hüküm asla yükselmez", () => {
    const m = healthyMeasurement();
    const unusable = assessCapture({
      ...m,
      frame: { ...m.frame, source: "fallback" },
    });
    const refined = refineCapture(unusable, { maskCounts: { matchPercent: 1 } });
    expect(refined.verdict).toBe(CAPTURE_VERDICTS.UNUSABLE);
    expect(captureQualityText(refined)).toContain("şerit/harita sınırı bulunamadı");
  });

  it("kanıt yoksa yükleme hükmü korunur ve içerik 'ölçülecek' der", () => {
    const base = okAssessment();
    const refined = refineCapture(base, {});
    expect(refined.verdict).toBe(base.verdict);
    expect(refined.facts.matchPercent).toBeNull();
    expect(captureQualityDetailText(refined)).toContain("analizden sonra ölçülür");
  });

  it("ölçüm yoksa tazeleme de 'unknown' döner", () => {
    expect(refineCapture(assessCapture(null), { maskCounts: { matchPercent: 0.9 } }).verdict)
      .toBe(CAPTURE_VERDICTS.UNKNOWN);
  });
});

describe("kalibrasyon fikstürü — gerçek karelerin ölçülen uç değerleri uyarı üretmez", () => {
  // ÖLÇÜLDÜ (depodaki 3 gerçek ELIC karesi, grid 64, ±500 nT):
  //   düz koşu %3,1 / %3,7 / %3,9 · kırpma %0,6 / %0,3 / %0,7
  //   px/hücre 28,9 · eşleşme %71–100 (hassasiyet %0–%100)
  const REAL = [
    { flatRatio: 0.031, clippedRatio: 0.006, pxPerCell: 28.94, matchPercent: 0.71 },
    { flatRatio: 0.037, clippedRatio: 0.003, pxPerCell: 28.94, matchPercent: 0.9 },
    { flatRatio: 0.039, clippedRatio: 0.007, pxPerCell: 28.89, matchPercent: 0.72 },
  ];

  it("gerçek ölçümlerle hüküm 'uygun' kalır", () => {
    for (const row of REAL) {
      const image = makeImage({ width: 1872, height: 200 });
      const base = measureCapturePixels(image, { frame: frameFor(1872, 200), gridRes: 64 });
      const measurement = {
        ...base,
        palette: { ...base.palette, flatRatio: row.flatRatio },
        resolution: { ...base.resolution, pxPerCell: row.pxPerCell },
        clipping: { ...base.clipping, clippedRatio: row.clippedRatio },
      };
      const refined = refineCapture(assessCapture(measurement), {
        maskCounts: { matchPercent: row.matchPercent },
      });
      expect(refined.verdict, JSON.stringify(row)).toBe(CAPTURE_VERDICTS.OK);
    }
  });

  it("eşikler ölçülen gerçek değerlerin üstünde (pay var)", () => {
    expect(FLAT_RATIO_LIMITED).toBeGreaterThan(0.039 * 2);
    expect(PX_PER_CELL_LIMITED).toBeLessThan(28.9 / 5);
    // 200 px kırpma 2,8 px/hücre veriyor ve kullanılabilir → sınır onun ALTINDA
    expect(PX_PER_CELL_LIMITED).toBeLessThanOrEqual(2.8);
    expect(MATCH_RATIO_LIMITED).toBeLessThan(0.71 / 2);
  });
});

/** `createRejectedProfile` + `addRejectedPixel` yerine küçük bir sahte profil. */
function fakeProfile(countsByName = {}) {
  const counts = new Float64Array(12);
  // Bant merkezleri 30° adım: turkuaz 180°, mavi 210°, kırmızı 0°
  const index = { kırmızı: 0, turuncu: 1, sarı: 2, yeşil: 3, turkuaz: 6, mavi: 7, mor: 8, magenta: 9 };
  let total = 0;
  for (const [name, count] of Object.entries(countsByName)) {
    counts[index[name] ?? 0] += count;
    total += count;
  }
  return { counts, total };
}
