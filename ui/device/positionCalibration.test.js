import { describe, expect, it } from "vitest";
import {
  POSITION_MIN_ROWS,
  POSITION_SLIDE_DISTANCE_M,
  calibratePosition,
  measuredRoles,
  noiseOf,
  windowDelta,
} from "./positionCalibration.js";

/** Satır üretici: `plan` sütun başına fonksiyon (satır indeksi → değer). */
function windowsFor({ width = 6, rows = 120, stance, shiftX, shiftY }) {
  const build = (fn) => Array.from({ length: rows }, (_, i) => (
    Array.from({ length: width }, (_, c) => fn(c, i))
  ));
  return { names: Array.from({ length: width }, (_, i) => `#${i + 1}`), windows: { stance: build(stance), shift_x: build(shiftX), shift_y: build(shiftY) } };
}

/** Yürüyüş: ilk yarı durur, ortada `delta` kadar ilerler, sonra durur. */
function slide(delta, at = 0, noiseFn = () => 0) {
  return (i) => {
    const progress = i < 40 ? 0 : i < 60 ? (i - 39) / 20 : 1;
    return at + delta * progress + noiseFn(i);
  };
}

const flat = () => 0;
const wobble = (i) => (i % 2 === 0 ? 1 : -1);

describe("pencere ölçümü", () => {
  it("Δ iki uç medyanından gelir (son çeyrek − ilk çeyrek)", () => {
    const values = Array.from({ length: 120 }, (_, i) => slide(1000)(i));
    expect(windowDelta(values)).toBe(1000);
  });

  it("az satır → Δ yok (uydurma değer üretilmez)", () => {
    expect(windowDelta([1, 2, 3])).toBeNull();
  });

  it("gürültü ardışık farkların medyanıdır, sıçramaya dayanıklıdır", () => {
    const values = [0, 1, 0, 1, 0, 1, 900];
    expect(noiseOf(values)).toBe(1);
  });
});

describe("calibratePosition — bilinen 1 m kaydırma", () => {
  it("X kaydırmasında ilerleyen sütunu X, Y kaydırmasında ilerleyeni Y yazar", () => {
    const input = windowsFor({
      stance: (c, i) => (c === 4 || c === 5 ? wobble(i) : 0),
      shiftX: (c, i) => (c === 4 ? slide(1250)(i) : wobble(i)),
      shiftY: (c, i) => (c === 5 ? slide(1180)(i) : wobble(i)),
    });
    const result = calibratePosition(input, { distanceM: POSITION_SLIDE_DISTANCE_M });
    expect(result.ok).toBe(true);
    expect(result.x.column).toBe("#5");
    expect(result.y.column).toBe("#6");
    expect(Math.round(result.x.unitsPerMetre)).toBe(1250);
    expect(Math.round(result.y.unitsPerMetre)).toBe(1180);
    expect(measuredRoles(result)).toEqual({ x_pos: "#5", y_pos: "#6" });
  });

  it("ölçek mesafeye bölünür: 2 m'de aynı Δ → yarı birim/m", () => {
    const input = windowsFor({
      stance: (c, i) => (c === 4 || c === 5 ? wobble(i) : 0),
      shiftX: (c, i) => (c === 4 ? slide(2000)(i) : wobble(i)),
      shiftY: (c, i) => (c === 5 ? slide(2000)(i) : wobble(i)),
    });
    const result = calibratePosition(input, { distanceM: 2 });
    expect(result.ok).toBe(true);
    expect(Math.round(result.x.unitsPerMetre)).toBe(1000);
  });

  it("kaydırma YOKSA (dönen çift) konum sütunu yazılmaz", () => {
    // Yerçekimi imzası: sütunlar döner ama kaydırma pencereleri duruş gibi
    // kalır — kalıcı yer değiştirme yok, eşik üstü tepki çıkmaz.
    const spin = (c, i) => Math.round(500 * Math.sin(i / 12 + c));
    const input = windowsFor({
      stance: (c, i) => spin(c, i),
      shiftX: (c, i) => spin(c, i),
      shiftY: (c, i) => spin(c, i),
    });
    const result = calibratePosition(input);
    expect(result.ok).toBe(false);
    expect(result.measured).toBe(true);
    expect(result.x).toBeNull();
    expect(measuredRoles(result)).toBeNull();
  });

  it("aynı sütun iki eksende kazanırsa eşleme yazılmaz", () => {
    const input = windowsFor({
      stance: (c, i) => (c === 2 ? wobble(i) : 0),
      shiftX: (c, i) => (c === 2 ? slide(900)(i) : wobble(i)),
      shiftY: (c, i) => (c === 2 ? slide(900)(i) : wobble(i)),
    });
    const result = calibratePosition(input);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("aynı sütun iki eksende");
  });

  it("aday sütun karşı kaydırmada da oynuyorsa eksen ayrışmadı denir", () => {
    const input = windowsFor({
      stance: (c, i) => (c === 3 || c === 4 ? wobble(i) : 0),
      // #4 X'te ilerliyor ama Y'de de ilerliyor → eksen kanıtı yok.
      shiftX: (c, i) => (c === 4 ? slide(900)(i) : wobble(i)),
      shiftY: (c, i) => (c === 4 ? slide(800)(i) : c === 3 ? slide(950)(i) : wobble(i)),
    });
    const result = calibratePosition(input);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("eksenler ayrışmadı");
  });

  it("duruş penceresi yoksa ölçüm yapılmaz (gürültü tabanı şart)", () => {
    const input = windowsFor({
      stance: (c, i) => (c === 4 ? slide(1000)(i) : 0),
      shiftX: (c, i) => (c === 4 ? slide(1000)(i) : 0),
      shiftY: (c, i) => (c === 5 ? slide(1000)(i) : 0),
    });
    input.windows.stance = input.windows.stance.slice(0, POSITION_MIN_ROWS - 1);
    const result = calibratePosition(input);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("duruş penceresi yetersiz");
  });

  it("mesafe verilmezse ölçek yazılmaz", () => {
    const input = windowsFor({
      stance: (c, i) => wobble(i),
      shiftX: (c, i) => (c === 4 ? slide(1000)(i) : wobble(i)),
      shiftY: (c, i) => (c === 5 ? slide(1000)(i) : wobble(i)),
    });
    const result = calibratePosition(input, { distanceM: 0 });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("mesafe verilmedi");
  });
});
describe("sıfır gürültülü sabit sütun (gerçek kayıt imzası)", () => {
  it("duruşta jitter 0 olan sütun Δ 14 birimle 1250 birimlik gerçek kaydırmayı GEÇMEZ", () => {
    // Gerçek dosyalarda `#7` tam olarak buydu: duruşta ardışık fark 0, kaydırmada
    // Δ 14 birim (span 22). 0'a bölünen oran onu iki eksenin de kazananı yapıyordu.
    const input = windowsFor({
      stance: (c, i) => (c === 0 ? flat() : wobble(i)),
      shiftX: (c, i) => (c === 0 ? slide(14)(i) : c === 4 ? slide(1250)(i) : wobble(i)),
      shiftY: (c, i) => (c === 5 ? slide(1180)(i) : wobble(i)),
    });
    const result = calibratePosition(input, { distanceM: 1 });
    expect(result.ok).toBe(true);
    expect(result.x.column).toBe("#5");
    expect(result.y.column).toBe("#6");
  });

  it("hiçbir sütun duruşta jitter göstermiyorsa oran ölçülemez — eşleme yazılmaz", () => {
    const input = windowsFor({
      stance: flat,
      shiftX: (c, i) => (c === 4 ? slide(1250)(i) : flat()),
      shiftY: (c, i) => (c === 5 ? slide(1180)(i) : flat()),
    });
    const result = calibratePosition(input, { distanceM: 1 });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("gürültü tabanı sıfır");
  });
});
