import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SCALE_HOLE_RGB,
  SIGNED_SCALE_MODE_MEASURED,
  SIGNED_SCALE_MODE_ROBUST,
  SIGNED_SCALE_TICK_COUNT,
  divergingColor,
  formatScaleValue,
  signedScale,
} from "../signedScale.js";
import { createUnified2DMap } from "../unifiedAnalysis.js";
import { installDomStubs, restoreDomStubs } from "./helpers/headlessScene.js";

/**
 * signedScale.test.js — ÖLÇÜM ÇUBUĞUNUN TEK KAYNAK sözleşmesi.
 *
 * Operatör isteği: "tek kaynak renk skalası ... sıfır yeşil olsun ve çubukla
 * harita aynı ölçeği okusun". Kilitlenen iddialar:
 *  1. SIFIR YEŞİL (eski rampa sıfırda kırmızıydı: `rgb(204,0,51)`).
 *  2. Ölçek `measured` kipinde verinin KENDİ min..max'ı — sıfır kayar, kırpma yok.
 *  3. Çubuk sayıları (ticks) ve renk geçişi `colorFor`dan TÜRER: harita ile çubuk
 *     aynı fonksiyonu okur, ikinci bir eşik yazılamaz.
 *  4. Ölçüm yoksa ölçek YOK (`ok:false` + sebep) — uydurma aralık çizilmez.
 */

const isGreen = ([r, g, b]) => g > r && g > b;

beforeEach(() => {
  installDomStubs();
});

afterEach(() => {
  restoreDomStubs();
});

describe("divergingColor — sıfır yeşil", () => {
  it("sıfır YEŞİL, uçlar mavi/kırmızı", () => {
    const zero = divergingColor(0, -500, 500);
    expect(isGreen(zero)).toBe(true);

    const low = divergingColor(-500, -500, 500);
    expect(low[2]).toBeGreaterThan(low[0]); // mavi > kırmızı

    const high = divergingColor(500, -500, 500);
    expect(high[0]).toBeGreaterThan(high[2]); // kırmızı > mavi
  });

  it("aralık dışına taşmayı uçlarda sınırlar ve bozuk değerde delik rengi verir", () => {
    expect(divergingColor(9999, -500, 500)).toEqual(divergingColor(500, -500, 500));
    expect(divergingColor(-9999, -500, 500)).toEqual(divergingColor(-500, -500, 500));
    expect(divergingColor(Number.NaN, -500, 500)).toEqual([...SCALE_HOLE_RGB]);
  });

  it("asimetrik aralıkta iki yarı kendi uzunluğuna göre ölçeklenir", () => {
    // +200 tam kırmızı (max), −200 yalnız yarı mavi (|min| = 800).
    const atMax = divergingColor(200, -800, 200);
    const halfNegative = divergingColor(-400, -800, 200);
    expect(atMax).toEqual(divergingColor(200, -800, 200));
    expect(halfNegative[2]).toBeGreaterThan(halfNegative[1]);
    // +200 ile −400 farklı şiddette olmalı (simetrik olsaydı aynı olurdu).
    expect(atMax).not.toEqual(halfNegative);
  });
});

describe("signedScale — measured kip (cihaz gibi)", () => {
  const values = [-800, -120, 0, 40, 200];
  const scale = signedScale(values, { mode: SIGNED_SCALE_MODE_MEASURED });

  it("ölçülen min..max kullanılır, kırpma yok", () => {
    expect(scale.ok).toBe(true);
    expect(scale.min).toBe(-800);
    expect(scale.max).toBe(200);
    expect(scale.count).toBe(5);
    expect(scale.note).toContain("ölçülen min..max");
  });

  it("sıfır bar üzerinde KAYAR (asimetrik aralıkta ortada değil)", () => {
    // MIN..MAX = −800..200 → sıfır alttan %80.
    expect(scale.zeroFrac).toBeCloseTo(0.8, 6);
  });

  it("çubuk sayıları: tam 21 çentik, üst max alt min", () => {
    expect(scale.ticks).toHaveLength(SIGNED_SCALE_TICK_COUNT);
    expect(scale.ticks[0].value).toBeCloseTo(200, 6);
    expect(scale.ticks[0].percent).toBeCloseTo(100, 6);
    expect(scale.ticks.at(-1).value).toBeCloseTo(-800, 6);
    expect(scale.ticks.at(-1).percent).toBeCloseTo(0, 6);
  });

  it("gradient `colorFor`dan ÖRNEKLENİR — çubuk ile harita aynı renk", () => {
    const css = scale.gradient();
    const [r0, g0, b0] = scale.colorFor(scale.min);
    const [r1, g1, b1] = scale.colorFor(scale.max);
    const rgb = (r, g, b) => `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
    expect(css.startsWith("linear-gradient(to top,")).toBe(true);
    expect(css).toContain(`${rgb(r0, g0, b0)} 0.0%`);
    expect(css).toContain(`${rgb(r1, g1, b1)} 100.0%`);
  });
});

describe("signedScale — sınır durumları", () => {
  it("ölçüm yoksa ölçek YOK (sebep yazılır, uydurma aralık yok)", () => {
    const scale = signedScale([], {});
    expect(scale.ok).toBe(false);
    expect(scale.reason).toContain("ölçüm yok");
    expect(scale.ticks).toEqual([]);
    expect(scale.colorFor(120)).toEqual([...SCALE_HOLE_RGB]);
  });

  it("tek değerde aralık çevresine açılır ve sebep yazılır", () => {
    const scale = signedScale([120], {});
    expect(scale.ok).toBe(true);
    expect(scale.span).toBeGreaterThan(0);
    expect(scale.note).toContain("tek değer");
    expect(isGreen(scale.colorFor(0))).toBe(true);
  });

  it("robust kip simetrik ±p90 verir (eski davranış korunur)", () => {
    const scale = signedScale([0, 0, 0, 900], { mode: SIGNED_SCALE_MODE_ROBUST });
    expect(scale.min).toBe(-900);
    expect(scale.max).toBe(900);
    expect(scale.zeroFrac).toBeCloseTo(0.5, 6);
    expect(scale.note).toContain("simetrik p90");
  });

  it("robust kipte taban (floor) korunur", () => {
    const scale = signedScale([0.1, 0.2], { mode: SIGNED_SCALE_MODE_ROBUST, fallback: 500 });
    expect(scale.max).toBeCloseTo(25, 6);
  });
});

describe("formatScaleValue — okunur sayı", () => {
  it("binlik ayırıcı ve tipografik eksi", () => {
    expect(formatScaleValue(1714)).toBe("1.714");
    expect(formatScaleValue(-7286)).toBe("−7.286");
    expect(formatScaleValue(0)).toBe("0");
    expect(formatScaleValue(Number.NaN)).toBe("—");
  });
});

describe("createUnified2DMap — harita ÖLÇEĞİ okur", () => {
  it("verilen ölçeğin renkleri basılır (ikinci rampa yok)", () => {
    const painted = [];
    const original = globalThis.document.createElement;
    globalThis.document.createElement = (tag) => {
      if (tag !== "canvas") return { style: {}, setAttribute() {}, appendChild() {} };
      const ctx = {
        font: "",
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 1,
        fillRect() {
          painted.push(ctx.fillStyle);
        },
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        strokeRect() {},
        fillText() {},
        setLineDash() {},
        measureText: (text) => ({ width: String(text ?? "").length * 6 }),
        save() {},
        restore() {},
        clearRect() {},
        fillRect2() {},
        createLinearGradient: () => ({ addColorStop() {} }),
      };
      return { width: 0, height: 0, getContext: () => ctx };
    };
    try {
      const scale = signedScale([-400, 0, 400], { mode: SIGNED_SCALE_MODE_MEASURED });
      const cells = [
        { gx: 0, gy: 0, magnetic: 400 },
        { gx: 1, gy: 0, magnetic: 0 },
        { gx: 2, gy: 0, magnetic: -400 },
      ];
      createUnified2DMap(cells, [], 32, 32, undefined, null, { gridRes: 4, scale });
      const toCss = (rgb) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(",")})`;
      expect(painted).toContain(toCss(scale.colorFor(400)));
      expect(painted).toContain(toCss(scale.colorFor(0)));
      expect(painted).toContain(toCss(scale.colorFor(-400)));
    } finally {
      globalThis.document.createElement = original;
    }
  });
});
