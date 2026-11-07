import { describe, expect, it } from "vitest";
import {
  INDICATOR_FRAME_NOTE,
  INDICATOR_MISSING,
  SPHERE_INDICATOR_LENGTH_SHARE,
  scaleDirection,
  sphereDirectionIndicators,
} from "../directionIndicator.js";

/**
 * directionIndicator.test.js — iki 3B haritanın istikamet göstergesi kararı.
 *
 * Ölçülenler:
 *  - KÜRE tarafı: tepe (metal) ve çukur (boşluk) AYRI oklardır, ikisi de kanıt
 *    kapısından geçmiş olmalıdır; kanıt yoksa ok YOK ve sebep yazılır.
 *  - Açı metni derece + "prob çerçevesi" uyarısı (kuzey iddiası yok).
 *  - Ok uzunluğu GÖSTERİM uzunluğudur: referanstan türer, referans yoksa
 *    uydurulmaz (`null`).
 *  - Yön vektörü çizim uzayına eksen ölçeğiyle taşınır ve birimlenir.
 *  - CANLI tarafı: `#2/#3` okunamıyorsa/sıfırsa iğne yok, sebep var.
 */

const DIR = (x, y, z) => [x, y, z];

const PEAK = {
  ok: true,
  bearing: { horizontalDeg: 327, verticalDeg: -42 },
  direction: DIR(0.622, -0.401, -0.673),
  r2: 0.653,
  contrast: 804,
  noise: 273,
  snr: 2.9,
  count: 16386,
};
const VOID = {
  ok: true,
  bearing: { horizontalDeg: 167, verticalDeg: -25 },
  direction: DIR(-0.31, -0.42, 0.85),
  coneMean: -592,
  contrast: 512,
  noise: 213,
  snr: 2.4,
  zeroSide: "below",
};

describe("küre yön taraması → 3B oklar", () => {
  it("tepe (metal) ve çukur (boşluk) AYRI ok olur, renkleri kutupluluktan gelir", () => {
    const out = sphereDirectionIndicators({ ...PEAK, voidDirection: VOID }, { referenceM: 3 });
    expect(out.ok).toBe(true);
    expect(out.indicators).toHaveLength(2);
    const [metal, empty] = out.indicators;
    expect(metal.kind).toBe("metal");
    expect(metal.colorKey).toBe("positive");
    expect(metal.label).toBe(`metal 327°/−42° · ${INDICATOR_FRAME_NOTE}`);
    expect(empty.kind).toBe("void");
    expect(empty.colorKey).toBe("negative");
    expect(empty.label).toBe(`boşluk 167°/−25° · ${INDICATOR_FRAME_NOTE}`);
    // Künye satırı iki ucu da taşır ve çerçeve uyarısını yazar.
    expect(out.note).toBe(`metal 327°/−42° · boşluk 167°/−25° (${INDICATOR_FRAME_NOTE})`);
  });

  it("tepe ölçülmediyse yalnız boşluk oku çizilir (tersi yönde iddia uydurulmaz)", () => {
    const out = sphereDirectionIndicators(
      { ok: false, reason: "tepe kontrastı yetersiz", voidDirection: VOID },
      { referenceM: 3 },
    );
    expect(out.ok).toBe(true);
    expect(out.indicators).toHaveLength(1);
    expect(out.indicators[0].kind).toBe("void");
    expect(out.note).toContain("boşluk 167°/−25°");
    expect(out.note).not.toContain("metal");
  });

  it("hiç kanıt yoksa ok YOK, sebep yazılır (uydurma açı yok)", () => {
    const out = sphereDirectionIndicators({ ok: false, reason: "yön bağımlılığı zayıf (R² 0)" });
    expect(out.ok).toBe(false);
    expect(out.indicators).toEqual([]);
    expect(out.note).toBe(`${INDICATOR_MISSING} — yön bağımlılığı zayıf (R² 0)`);
    // Sonuç hiç gelmediyse de sessiz kalmaz.
    expect(sphereDirectionIndicators(null).note).toContain(INDICATOR_MISSING);
  });

  it("ok uzunluğu referanstan türer; referans yoksa uydurulmaz", () => {
    const out = sphereDirectionIndicators({ ...PEAK, voidDirection: VOID }, { referenceM: 4 });
    for (const item of out.indicators) {
      expect(item.lengthM).toBeCloseTo(4 * SPHERE_INDICATOR_LENGTH_SHARE, 3);
    }
    expect(sphereDirectionIndicators({ ...PEAK }, {}).indicators[0].lengthM).toBeNull();
    expect(sphereDirectionIndicators({ ...PEAK }, { referenceM: 0 }).indicators[0].lengthM).toBeNull();
  });

  it("yön vektörü eksen ölçeğiyle çizim uzayına taşınır ve birim kalır", () => {
    // Y = derinlik ekseni küçük ölçekliyse vektörün düşey bileşeni kısalır.
    const out = sphereDirectionIndicators(PEAK, { scale: { x: 2, y: 0.5, z: 1 }, referenceM: 3 });
    const [x, y, z] = out.indicators[0].direction;
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 9);
    expect(Math.abs(y)).toBeLessThan(Math.abs(PEAK.direction[1]));
    expect(scaleDirection([0, 1, 0], { x: 2, y: 0.5, z: 1 })).toEqual([0, 1, 0]);
    // Geçersiz ölçek/vektör: uydurma ölçek yazılmaz, vektör olduğu gibi döner.
    expect(scaleDirection([1, 0, 0], null)).toEqual([1, 0, 0]);
    expect(scaleDirection([0, 0, 0], null)).toBeNull();
    expect(scaleDirection("yön", null)).toBeNull();
  });
});
