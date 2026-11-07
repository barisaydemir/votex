import { describe, expect, it } from "vitest";
import {
  DIRECTION_MIN_POINTS,
  DIRECTION_MISSING,
  directionalBearing,
  findTargetDirection,
  fitDirectionalResponse,
  formatDirectionNote,
  formatVoidDirectionNote,
  peakDirection,
  radiusSpread,
  sphereDirections,
  troughDirection,
} from "../directionFinding.js";

/**
 * KÜRE yön taraması → hedef istikameti.
 *
 * Kilitlenen kurallar:
 *  - İddia ÖLÇÜLEN kanıta bağlı: yön bağımlılığı (R²), tepe/çukur kontrastı /
 *    kalan gürültü ve noktaların gerçekten küre kabuğunda olması. Kapı
 *    geçilmezse AÇI YAZILMAZ (`DIRECTION_MISSING` + sebep).
 *  - Yön bağımlılığı olmayan veri (karıştırılmış) istikamet ÜRETMEZ.
 *  - Ölçü ANOMALİDİR (`magnetic`): X/Y/Z yalnız yöndür, ölçü sayılmaz.
 *  - KUTUPLULUK: bir boşluk alan üretmez — o yönde anomali negatif/sıfıra
 *    yakındır. Bu yüzden modelin ÇUKURU (boşluk) ayrı satırda, ÖLÇÜLEN
 *    değerin sıfıra göre yeriyle yazılır.
 *  - Çerçeve prob çerçevesidir; modül pusula/kuzey iddiasında bulunmaz.
 *  - Deterministik: aynı girdi her koşumda aynı açıyı verir.
 */

/** Deterministik sözde-rastgele (Math.random yok → tekrarlanabilir). */
function noise(i, scale) {
  return scale * Math.sin(i * 12.9898) * Math.cos(i * 4.1414);
}

function normalise(v) {
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
}

/** Küre yönleri (eşit dağılı) + verilen yön modeline göre büyüklük. */
function spherePoints(count, response, radius = 300, noiseScale = 0) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const out = [];
  for (let i = 0; i < count; i++) {
    const z = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const theta = golden * i;
    const u = [Math.cos(theta) * r, Math.sin(theta) * r, z];
    out.push({
      x: u[0] * radius,
      y: u[1] * radius,
      z: u[2] * radius,
      magnetic: response(u) + (noiseScale ? noise(i, noiseScale) : 0),
    });
  }
  return out;
}

describe("küre yön taraması — hedef istikameti", () => {
  const target = normalise([1, -0.5, -0.8]);

  it("yön bağımlı veride bilinen yönü bulur (yatay/düşey tutarlı)", () => {
    const points = spherePoints(400, (u) => {
      const dot = u[0] * target[0] + u[1] * target[1] + u[2] * target[2];
      return 50 + 300 * dot + 120 * dot * dot;
    }, 300, 6);

    const result = findTargetDirection(points);
    expect(result.ok).toBe(true);
    expect(result.count).toBe(400);

    const expected = directionalBearing(target);
    // Küresel ayrım 5°'nin altında olmalı (tepe araması 0,7°'ye inceliyor).
    const dot = result.direction[0] * target[0]
      + result.direction[1] * target[1]
      + result.direction[2] * target[2];
    expect(Math.acos(Math.min(1, dot)) * 180 / Math.PI).toBeLessThan(5);
    expect(Math.abs(result.bearing.verticalDeg - expected.verticalDeg)).toBeLessThan(5);
    expect(result.contrast).toBeGreaterThan(0);
    expect(result.snr).toBeGreaterThan(2);
  });

  it("yön bağımlılığı olmayan veride AÇI YAZMAZ (sebep: zayıf R²)", () => {
    // Büyüklükler yöne bağlı değil: sadece sayısal gürültü.
    const points = spherePoints(300, () => 0, 300, 120);
    const result = findTargetDirection(points);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("yön bağımlılığı zayıf");

    const note = formatDirectionNote(result);
    expect(note.startsWith(DIRECTION_MISSING)).toBe(true);
    expect(note).not.toContain("yatay");
    expect(note).not.toContain("°");
  });

  it("nokta sayısı eşiğin altındaysa istikamet yok", () => {
    const points = spherePoints(DIRECTION_MIN_POINTS - 1, (u) => 500 * u[0]);
    const result = findTargetDirection(points);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain(String(DIRECTION_MIN_POINTS - 1));
    expect(formatDirectionNote(result)).not.toContain("yatay");
  });

  it("küre kabuğunda olmayan veri (ızgara) istikamet iddia etmez", () => {
    const grid = [];
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 20; j++) {
        grid.push({ x: i * 2, y: j * 2, z: 0, magnetic: 100 + 50 * Math.sin(i / 3) });
      }
    }
    const result = findTargetDirection(grid);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("küre kabuğunda değil");
  });

  it("merkez/bozuk noktalar sessizce atılır, sonuç bozulmaz", () => {
    const points = [
      { x: 0, y: 0, z: 0, magnetic: 999 }, // yön taşımaz
      { x: NaN, y: 1, z: 1, magnetic: 10 },
      { x: 1, y: 1, z: 1, magnetic: null },
      ...spherePoints(120, (u) => 400 * u[0] + 60),
    ];
    const result = findTargetDirection(points);
    expect(result.ok).toBe(true);
    expect(result.count).toBe(120);
  });

  it("aynı girdi aynı açıyı verir (deterministik)", () => {
    const points = spherePoints(200, (u) => 200 * u[1] + 80, 300, 10);
    const a = findTargetDirection(points);
    const b = findTargetDirection(points);
    expect(a.ok && b.ok).toBe(true);
    expect(a.bearing).toEqual(b.bearing);
    expect(a.direction).toEqual(b.direction);
  });

  it("yön modeli R² ve kalan gürültüyü ÖLÇER (uydurmaz)", () => {
    const flat = spherePoints(150, () => 42);
    const fit = fitDirectionalResponse(sphereDirections(flat));
    expect(fit.r2).toBeCloseTo(0, 6);
    expect(fit.rmse).toBeCloseTo(0, 6);
    expect(fit.mean).toBeCloseTo(42, 6);
  });

  it("tepe yönü modelin en yüksek cevabıdır", () => {
    const points = spherePoints(300, (u) => 100 + 500 * u[0] + 80 * u[0] * u[0]);
    const fit = fitDirectionalResponse(sphereDirections(points));
    const peak = peakDirection(fit.coef);
    expect(peak.u[0]).toBeGreaterThan(0.95); // tepe +X'te
    expect(peak.value).toBeGreaterThan(predictAtCenter(fit.coef));
  });

  it("yarıçap yayılımı ölçülür (küre denetiminin kanıtı)", () => {
    const sphere = sphereDirections(spherePoints(100, () => 1, 300));
    expect(radiusSpread(sphere)).toBeLessThan(1e-6);
    const mixed = sphereDirections([
      { x: 1, y: 0, z: 0, magnetic: 1 },
      { x: 10, y: 0, z: 0, magnetic: 1 },
    ]);
    expect(radiusSpread(mixed)).toBeGreaterThan(0.5);
  });

  it("boşluk (negatif) yönü ÖLÇÜLÜR ve sıfırın altında yazılır", () => {
    // Ters yönde anomali NEGATİF: 60 − 300 + 120 = −120 nT. Boşluk budur.
    const points = spherePoints(400, (u) => {
      const dot = u[0] * target[0] + u[1] * target[1] + u[2] * target[2];
      return 60 + 300 * dot + 120 * dot * dot;
    }, 300, 6);
    const result = findTargetDirection(points);
    expect(result.ok).toBe(true);
    expect(result.voidDirection.ok).toBe(true);
    // Çukur, tepenin TERS yönünde olmalı.
    const expected = directionalBearing(target.map((v) => -v));
    expect(Math.abs(result.voidDirection.bearing.horizontalDeg - expected.horizontalDeg)).toBeLessThan(5);
    expect(Math.abs(result.voidDirection.bearing.verticalDeg - expected.verticalDeg)).toBeLessThan(5);
    expect(result.voidDirection.coneMean).toBeLessThan(0);
    expect(result.voidDirection.zeroSide).toBe("below");
    const note = formatDirectionNote(result);
    expect(note).toContain("Boşluk (negatif) istikameti");
    expect(note).toContain("sıfırın altında");
    expect(note).toContain("çukur ortalaması");
  });

  it("çukur sıfırın üstündeyse 'negatif alan ölçülmedi' der (sayı gizlenmez)", () => {
    // Ters yönde değer POZİTİF: 500 − 300 + 60 = 260 nT — boşluk kanıtı yok.
    const points = spherePoints(400, (u) => {
      const dot = u[0] * target[0] + u[1] * target[1] + u[2] * target[2];
      return 500 + 300 * dot + 60 * dot * dot;
    }, 300, 6);
    const result = findTargetDirection(points);
    expect(result.ok).toBe(true);
    expect(result.voidDirection.ok).toBe(true);
    expect(result.voidDirection.coneMean).toBeGreaterThan(0);
    expect(result.voidDirection.zeroSide).toBe("above");
    const note = formatDirectionNote(result);
    expect(note).toContain("sıfırın üstünde");
    expect(note).toContain("negatif alan ölçülmedi");
  });

  it("ölçü ANOMALİDİR: X/Y/Z tek başına istikamet üretmez", () => {
    // Yönler (X/Y/Z) korunur, anomali SABİT: veri yöne bağlı değilse açı yok.
    const points = spherePoints(400, () => 1000);
    const result = findTargetDirection(points);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("yön bağımlılığı zayıf");
    expect(result.voidDirection?.ok).not.toBe(true);
    expect(formatDirectionNote(result)).not.toContain("Boşluk (negatif) istikameti");
  });

  it("çukur yönü de kanıt kapısından geçer (zayıf R² → yazılmaz)", () => {
    const points = spherePoints(300, () => 0, 300, 120);
    expect(formatVoidDirectionNote(findTargetDirection(points).voidDirection)).toBe("");
  });

  it("tepe ve çukur TEK modelden okunur (trough = en düşük cevap)", () => {
    const points = spherePoints(300, (u) => 100 + 500 * u[0] + 80 * u[0] * u[0]);
    const fit = fitDirectionalResponse(sphereDirections(points));
    const peak = peakDirection(fit.coef);
    const trough = troughDirection(fit.coef);
    expect(peak.u[0]).toBeGreaterThan(0.95);
    expect(trough.u[0]).toBeLessThan(-0.95);
    expect(trough.value).toBeLessThan(peak.value);
  });

  it("açı sözleşmesi: +X 0°, +Y 90°, +Z düşey +90°", () => {
    expect(directionalBearing([1, 0, 0]).horizontalDeg).toBeCloseTo(0, 6);
    expect(directionalBearing([0, 1, 0]).horizontalDeg).toBeCloseTo(90, 6);
    expect(directionalBearing([-1, 0, 0]).horizontalDeg).toBeCloseTo(180, 6);
    expect(directionalBearing([0, 0, 1]).verticalDeg).toBeCloseTo(90, 6);
    expect(directionalBearing([0, 0, -1]).verticalDeg).toBeCloseTo(-90, 6);
    expect(directionalBearing(null)).toBeNull();
  });

  it("boş girdi / işaretsiz sonuç metni sebep yazar", () => {
    expect(formatDirectionNote(findTargetDirection([]))).toContain(DIRECTION_MISSING);
    expect(formatDirectionNote(null)).toContain(DIRECTION_MISSING);
    expect(formatDirectionNote(null)).toContain("küre yön taraması yok");
  });
});

function predictAtCenter(coef) {
  return coef[0];
}
