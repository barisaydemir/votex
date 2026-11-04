import { describe, expect, it } from "vitest";
import {
  SCAN_DIR_MIN_SHARE,
  SCAN_DIR_MIN_STEPS,
  formatScanDirectionNote,
  scanAxisLabel,
  scanDirection,
} from "./scanDirection.js";

/**
 * ÇEKİM YÖNÜ = ÖLÇÜM SIRASININ EKSENİ.
 *
 * Operatör: "cihazın çekim yönü de olmalı ki anlamlı olsun." Kayıtta yön kanalı
 * yok; bu yüzden eksen satır SIRASINDAN ölçülür ve yalnız kanıt varsa yazılır.
 * Pusula iddiası yok — metin "ölçüm sırası" der.
 */

/** Yatay (D–B) serpantin: uzun geçişler + kısa yanal atlama. */
function serpentine(rows = 6, perRow = 12, step = 1, lateral = 0.25) {
  const pts = [];
  for (let r = 0; r < rows; r++) {
    const dir = r % 2 === 0 ? 1 : -1;
    for (let i = 0; i < perRow; i++) {
      const x = dir > 0 ? i * step : (perRow - 1 - i) * step;
      pts.push({ x, y: r * lateral, magnetic: 100 });
    }
  }
  return pts;
}

describe("scanDirection — eksen ölçümü", () => {
  it("yatay tarama D–B ekseni verir (0°)", () => {
    const r = scanDirection(serpentine());
    expect(r.ok).toBe(true);
    expect(r.axisDeg).toBeLessThan(1);
    expect(r.label).toBe("D–B");
    expect(r.steps).toBeGreaterThan(SCAN_DIR_MIN_STEPS);
  });

  it("dikey tarama K–G ekseni verir (90°, ekranın altı)", () => {
    const pts = [];
    for (let r = 0; r < 6; r++) {
      const dir = r % 2 === 0 ? 1 : -1;
      for (let i = 0; i < 12; i++) {
        const y = dir > 0 ? i : 11 - i;
        pts.push({ x: r * 0.25, y });
      }
    }
    const r = scanDirection(pts);
    expect(r.ok).toBe(true);
    expect(Math.round(r.axisDeg)).toBe(90);
    expect(r.label).toBe("K–G");
  });

  it("45° çapraz tarama KD–GB ekseni verir", () => {
    const pts = [];
    for (let r = 0; r < 6; r++) {
      for (let i = 0; i < 12; i++) {
        const t = r % 2 === 0 ? i : 11 - i;
        pts.push({ x: t, y: t });
      }
    }
    const r = scanDirection(pts);
    expect(r.ok).toBe(true);
    expect(r.label).toBe("KD–GB");
    expect(Math.round(r.axisDeg)).toBe(45);
  });

  it("gidiş-dönüş (serpantin) TEK eksen sayılır — yön ±180 belirsizdir", () => {
    const r = scanDirection(serpentine(8, 16, 1, 0.2));
    expect(r.ok).toBe(true);
    expect(r.label).toBe("D–B");
    // Yanal atlamalar kısa olduğu için uzunluk payı yüksek kalır.
    expect(r.share).toBeGreaterThan(0.9);
  });

  it("dağınık sıra eksen iddia ETMEZ, sebebi ölçülen sayıyla söyler", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pts = Array.from({ length: 200 }, () => ({ x: rnd() * 100, y: rnd() * 100 }));
    const r = scanDirection(pts);
    expect(r.ok).toBe(false);
    expect(r.axisDeg).toBeNull();
    expect(r.reason).toContain("uzunluk payı");
    expect(formatScanDirectionNote(r)).toContain("kestirilemedi");
  });

  it("çok kısa sıra eksen yazmaz", () => {
    const r = scanDirection([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }]);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain("çok kısa");
    expect(SCAN_DIR_MIN_STEPS).toBeGreaterThan(2);
  });

  it("koordinatı okunamayan nokta adım ÜRETMEZ (null → 0 tuzağı kapalı)", () => {
    const pts = [];
    for (let i = 0; i < 12; i++) pts.push({ x: i, y: 0 });
    const withHoles = [...pts.slice(0, 6), { x: null, y: 0 }, { x: 0, y: 0 }, ...pts.slice(6)];
    const clean = scanDirection(pts);
    const holed = scanDirection(withHoles);
    expect(clean.ok && holed.ok).toBe(true);
    expect(holed.label).toBe(clean.label);
    // Delik yeni bir sahte adım eklemez: adım sayısı temiz sıradan fazla değil.
    expect(holed.steps).toBeLessThanOrEqual(clean.steps + 1);
  });

  it("eşik altı pay 'kestirilemedi' — eşik tek yerde", () => {
    // İki dik yön yarı yarıya: pay ~0 → eşiğin altında.
    const pts = [];
    for (let i = 0; i < 20; i++) pts.push({ x: i, y: 0 });
    for (let i = 0; i < 20; i++) pts.push({ x: 20, y: i });
    const r = scanDirection(pts, { minShare: SCAN_DIR_MIN_SHARE });
    expect(r.ok).toBe(false);
    expect(r.share).toBeLessThan(SCAN_DIR_MIN_SHARE);
  });
});

describe("scanAxisLabel — kadran adları", () => {
  it("0/180 aynı eksen, 45/90/135 kendi adını alır", () => {
    expect(scanAxisLabel(0)).toBe("D–B");
    expect(scanAxisLabel(180)).toBe("D–B");
    expect(scanAxisLabel(45)).toBe("KD–GB");
    expect(scanAxisLabel(90)).toBe("K–G");
    expect(scanAxisLabel(135)).toBe("KB–GD");
    expect(scanAxisLabel(178)).toBe("D–B");
    expect(scanAxisLabel(NaN)).toBe("");
  });
});

describe("formatScanDirectionNote — pusula iddiası yok", () => {
  it("kanıtlı eksende yön + pay yazar, kuzey demez", () => {
    const note = formatScanDirectionNote(scanDirection(serpentine()));
    expect(note).toContain("çekim yönü D–B ekseni");
    expect(note).toContain("ölçüm sırası");
    expect(note).not.toContain("kuzey");
  });
});
