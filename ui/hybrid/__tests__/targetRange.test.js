import { describe, expect, it } from "vitest";

import {
  RANGE_FRAME_NOTE,
  bearingBetween,
  calibrationScale,
  formatTargetRange,
  nearestTarget,
  rangeBetween,
  targetRange,
} from "../targetRange.js";

describe("bearingBetween — harita dili (0° = +x, 90° = +y, saat yönünde)", () => {
  it("dört kadranı da okur", () => {
    expect(bearingBetween({ x: 0, y: 0 }, { x: 5, y: 0 })).toBe(0);
    expect(bearingBetween({ x: 0, y: 0 }, { x: 0, y: 5 })).toBe(90);
    expect(bearingBetween({ x: 0, y: 0 }, { x: -5, y: 0 })).toBe(180);
    expect(bearingBetween({ x: 0, y: 0 }, { x: 0, y: -5 })).toBe(270);
  });

  it("açı 0..360 aralığında ve tek ondalıkla döner", () => {
    const deg = bearingBetween({ x: 1, y: 1 }, { x: 2, y: 3 });
    expect(deg).toBeGreaterThanOrEqual(0);
    expect(deg).toBeLessThan(360);
    expect(String(deg)).toMatch(/^\d+(\.\d)?$/);
  });

  it("çakışan noktada yön UYDURULMAZ", () => {
    expect(bearingBetween({ x: 3, y: 4 }, { x: 3, y: 4 })).toBeNull();
  });

  it("okunamayan noktada null döner (0° yazmaz)", () => {
    expect(bearingBetween(null, { x: 1, y: 1 })).toBeNull();
    expect(bearingBetween({ x: 1, y: 1 }, { x: "a", y: 2 })).toBeNull();
  });
});

describe("rangeBetween — metre yalnız birim kanıtlıyken", () => {
  it("metre biriminde ham mesafeyi metre olarak verir", () => {
    const out = rangeBetween({ x: 0, y: 0 }, { x: 3, y: 4 }, { unit: "m" });
    expect(out.ok).toBe(true);
    expect(out.rangeUnits).toBe(5);
    expect(out.rangeM).toBe(5);
    expect(out.unit).toBe("m");
  });

  it("santimetre ve milimetre metreye çevrilir", () => {
    expect(rangeBetween({ x: 0, y: 0 }, { x: 300, y: 400 }, { unit: "cm" }).rangeM).toBe(5);
    expect(rangeBetween({ x: 0, y: 0 }, { x: 3000, y: 4000 }, { unit: "mm" }).rangeM).toBe(5);
  });

  it("birim kanıtsızsa METRE İDDİASI YOK — ham birim + ölçülen sebep", () => {
    const out = rangeBetween({ x: 0, y: 0 }, { x: 3, y: 4 }, { unit: null });
    expect(out.ok).toBe(true);
    expect(out.rangeUnits).toBe(5);
    expect(out.rangeM).toBeNull();
    expect(out.reason).toContain("birim kanıtsız");
  });

  it("bilinmeyen birim etiketi metreye çevrilmez", () => {
    const out = rangeBetween({ x: 0, y: 0 }, { x: 3, y: 4 }, { unit: "adım" });
    expect(out.rangeM).toBeNull();
    expect(out.unit).toBeNull();
  });

  it("çakışan noktada menzil 0 ve ok=false (yön de yok)", () => {
    const out = rangeBetween({ x: 2, y: 2 }, { x: 2, y: 2 }, { unit: "m" });
    expect(out.ok).toBe(false);
    expect(out.rangeUnits).toBe(0);
    expect(out.reason).toContain("çakışıyor");
  });

  it("eksik noktada menzil yazılmaz", () => {
    const out = rangeBetween({ x: 0, y: 0 }, null, { unit: "m" });
    expect(out.ok).toBe(false);
    expect(out.rangeM).toBeNull();
    expect(out.reason).toContain("okunamadı");
  });
});

describe("calibrationScale — 1 m kaydırma ölçeği (device/positionCalibration)", () => {
  const ok = { ok: true, x: { unitsPerMetre: 1250 }, y: { unitsPerMetre: 1180 } };

  it("ölçülmemiş kalibrasyondan ölçek ÇIKARMAZ", () => {
    expect(calibrationScale(null)).toBeNull();
    expect(calibrationScale({ ok: false, x: ok.x, y: ok.y })).toBeNull();
  });

  it("iki ekseni okur, okunamayan/sıfır ekseni reddeder", () => {
    expect(calibrationScale(ok)).toEqual({ x: 1250, y: 1180 });
    expect(calibrationScale({ ok: true, x: { unitsPerMetre: 0 }, y: ok.y })).toBeNull();
    expect(calibrationScale({ ok: true, x: { unitsPerMetre: null }, y: ok.y })).toBeNull();
    expect(calibrationScale({ ok: true, y: ok.y })).toBeNull();
  });

  it("ölçek EKSEN BAŞINA uygulanır (tek çarpan eğik menzili bozar)", () => {
    // 3 m ilerleme X'te 3 750 birim, 4 m ilerleme Y'de 4 720 birim → 5 m.
    // Tek çarpan (1 250) kullanılsaydı 6 028/1 250 = 4,82 m çıkardı.
    const out = rangeBetween(
      { x: 0, y: 0 },
      { x: 1250 * 3, y: 1180 * 4 },
      { unit: null, scale: { x: 1250, y: 1180 } },
    );
    expect(out.ok).toBe(true);
    expect(out.rangeM).toBe(5);
    expect(out.scaleSource).toBe("calibration");
    expect(out.unit).toBeNull();
  });

  it("birim kanıtı varsa BİRİM kazanır (kalibrasyon ikinci sırada)", () => {
    const out = rangeBetween({ x: 0, y: 0 }, { x: 3, y: 4 }, { unit: "m", scale: { x: 3, y: 7 } });
    expect(out.rangeM).toBe(5);
    expect(out.scaleSource).toBe("unit");
  });

  it("ne birim ne kalibrasyon varsa metre iddiası yok, sebep ikisini de söyler", () => {
    const out = targetRange({ from: { x: 0, y: 0 }, to: { x: 3, y: 4 }, unit: null, scale: null });
    expect(out.rangeM).toBeNull();
    expect(out.scaleSource).toBeNull();
    expect(out.reason).toContain("kalibrasyon");
    expect(out.text).toContain("birim");
  });

  it("nearestTarget ölçeği hedeflere geçirir", () => {
    const out = nearestTarget({
      from: { x: 0, y: 0 },
      targets: [{ name: "A", x: 2500, y: 0 }, { name: "B", x: 12500, y: 0 }],
      scale: { x: 1250, y: 1180 },
    });
    expect(out.ok).toBe(true);
    expect(out.best.target.name).toBe("A");
    expect(out.best.rangeM).toBe(2);
  });
});

describe("targetRange — tek karar metni", () => {
  it("metre + derece + çerçeve uyarısını birlikte yazar", () => {
    const out = targetRange({
      from: { x: 0, y: 0 },
      to: { x: 3, y: 4 },
      unit: "m",
      name: "Oda #2",
    });
    expect(out.ok).toBe(true);
    expect(out.rangeM).toBe(5);
    // Metin Türkçe ondalık yazar (53,1°); sayı alanı noktalıdır.
    const degText = String(out.bearingDeg).replace(".", ",");
    expect(out.text).toBe(`Oda #2 · 5 m · ${degText}° · ${RANGE_FRAME_NOTE}`);
    expect(out.text).toContain("veri çerçevesi");
  });

  it("birim kanıtsızken metin 'birim' der, 'm' DEMEZ", () => {
    const out = targetRange({ from: { x: 0, y: 0 }, to: { x: 3, y: 4 }, unit: null });
    expect(out.text).toContain("birim");
    expect(out.text).not.toMatch(/\d\s*m\b/);
    expect(out.rangeM).toBeNull();
  });

  it("Türkçe ondalık kullanır", () => {
    const out = targetRange({ from: { x: 0, y: 0 }, to: { x: 12.34, y: 0 }, unit: "m" });
    expect(out.text).toContain("12,3 m");
  });

  it("yön yoksa çerçeve uyarısı eklenmez (mesafe kuzey dili kullanmaz)", () => {
    const out = targetRange({ from: { x: 4, y: 4 }, to: { x: 4, y: 4 }, unit: "m" });
    expect(out.ok).toBe(false);
    expect(out.text).toBe("");
  });

  it("formatTargetRange metni birebir geçirir", () => {
    const out = targetRange({ from: { x: 0, y: 0 }, to: { x: 0, y: 2 }, unit: "m" });
    expect(formatTargetRange(out)).toBe(out.text);
    expect(formatTargetRange(null)).toBe("");
  });
});

describe("nearestTarget — yalnız ölçülen menzile göre sıralar", () => {
  const from = { x: 0, y: 0 };
  const targets = [
    { name: "Oda #1", x: 10, y: 0 },
    { name: "Metal #3", x: 3, y: 4 },
    { name: "Tünel #2", x: 0, y: 20 },
    { name: "bozuk", x: null, y: 5 },
  ];

  it("en yakını seçer ve ölçülemeyeni sayar", () => {
    const out = nearestTarget({ from, targets, unit: "m" });
    expect(out.ok).toBe(true);
    expect(out.best.rangeM).toBe(5);
    expect(out.best.target.name).toBe("Metal #3");
    expect(out.skipped).toBe(1);
    expect(out.reason).toContain("1 hedef ölçülemedi");
  });

  it("limit listede kırpar, en iyiyi değiştirmez", () => {
    const out = nearestTarget({ from, targets, unit: "m", limit: 2 });
    expect(out.list).toHaveLength(2);
    expect(out.list[0].rangeM).toBe(5);
    expect(out.best.rangeM).toBe(5);
  });

  it("prob üstündeki hedef 'en yakın' sayılmaz (yönü tanımsız)", () => {
    const out = nearestTarget({ from, targets: [{ name: "prob", x: 0, y: 0 }], unit: "m" });
    expect(out.ok).toBe(false);
    expect(out.best).toBeNull();
    expect(out.reason).toContain("hiçbiri");
  });

  it("from yoksa hiçbir hedef ölçülemez ve sebep yazılır", () => {
    const out = nearestTarget({ from: null, targets, unit: "m" });
    expect(out.ok).toBe(false);
    expect(out.list).toEqual([]);
    expect(out.skipped).toBe(targets.length);
  });
});
