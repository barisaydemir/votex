/**
 * captureMode.test.js — ÇEKİM KİPİ alan kuralı (saf modül).
 *
 * Kilitlenen davranış:
 *  - Sabit çekim: alan GİRİLEN tarama alanıdır; iz büyüse bile değişmez.
 *  - Hareketli çekim: alan izin ulaştığı en uzak noktaya kadar büyür.
 *  - Hedef çekimi: kilitli hedef varken alan hedefi de kapsar; kilit yokken
 *    "hedef" iddiası kurulmaz (alan izden, metin hedef kilidi yok der).
 *  - Ölçü/girdi yoksa varsayılan alan + açık metin; uydurma sayı yok.
 */
import { describe, expect, it } from "vitest";
import {
  FIXED_DEVICE_NOTE,
  FIXED_SCAN_GRID_NOTE,
  SHOT_MODE_DEFAULT,
  SHOT_MODES,
  isFixedCapture,
  resolveShotArea,
  shotAreaFrame,
  shotMode,
  shotModeNoteText,
} from "../captureMode.js";

const track = (points) => ({ ok: true, points });

describe("shotMode — tanınmayan değer varsayılana düşer", () => {
  it("üç kipi tanır, diğerini SABİT kipe (varsayılan) indirir", () => {
    expect(shotMode("fixed")).toBe(SHOT_MODES.FIXED);
    expect(shotMode("TARGET")).toBe(SHOT_MODES.TARGET);
    expect(shotMode("moving")).toBe(SHOT_MODES.MOVING);
    expect(shotMode("sabit")).toBe(SHOT_MODES.FIXED);
    expect(shotMode(null)).toBe(SHOT_MODES.FIXED);
  });
});

describe("shotAreaFrame — yalnız iki pozitif sayı alan olur", () => {
  it("eksik/bozuk girdi null", () => {
    expect(shotAreaFrame({ widthM: 0, lengthM: 10 })).toBeNull();
    expect(shotAreaFrame({ widthM: 10 })).toBeNull();
    expect(shotAreaFrame({ widthM: "x", lengthM: 4 })).toBeNull();
  });
});

describe("resolveShotArea — sabit çekim girilen alanda kalır", () => {
  it("iz büyüse bile alan girilen en/boy", () => {
    const area = resolveShotArea({
      mode: SHOT_MODES.FIXED,
      declared: { widthM: 10, lengthM: 8 },
      track: track([{ x: 0, y: 0 }, { x: 40, y: 30 }]),
    });
    expect(area.source).toBe("declared");
    expect(area.frame).toMatchObject({ widthM: 10, lengthM: 8 });
    expect(shotModeNoteText(area)).toContain("girilen alan");
  });

  it("girdi yoksa varsayılan alan ve açık metin", () => {
    const area = resolveShotArea({ mode: SHOT_MODES.FIXED, declared: null });
    expect(area.source).toBe("fallback");
    expect(area.basis).toBe("missing-area");
    expect(shotModeNoteText(area)).toContain("tarama alanı girilmedi");
  });
});

describe("resolveShotArea — hareketli çekim en uzak noktaya büyür", () => {
  it("yakın iz küçük, uzak iz büyük alan verir", () => {
    const near = resolveShotArea({
      mode: SHOT_MODES.MOVING,
      track: track([{ x: 0, y: 0 }, { x: 2, y: 1 }]),
    });
    const far = resolveShotArea({
      mode: SHOT_MODES.MOVING,
      track: track([{ x: 0, y: 0 }, { x: 2, y: 1 }, { x: 25, y: 14 }]),
    });
    expect(near.source).toBe("position");
    expect(far.source).toBe("position");
    expect(far.frame.widthM).toBeGreaterThan(near.frame.widthM);
    expect(far.frame.lengthM).toBeGreaterThan(near.frame.lengthM);
  });

  it("tek nokta alan taşımaz (iz yok sayılır)", () => {
    const area = resolveShotArea({ mode: SHOT_MODES.MOVING, track: track([{ x: 3, y: 4 }]) });
    expect(area.source).toBe("fallback");
    expect(shotModeNoteText(area)).toContain("sensör izi yok");
  });
});

describe("resolveShotArea — hedef çekimi", () => {
  it("kilitli hedef alanı hedefe kadar büyütür", () => {
    const points = [{ x: 0, y: 0 }, { x: 3, y: 1 }];
    const trackOnly = resolveShotArea({ mode: SHOT_MODES.MOVING, track: track(points) });
    const withTarget = resolveShotArea({
      mode: SHOT_MODES.TARGET,
      track: track(points),
      target: { x: 20, y: 10 },
    });
    expect(withTarget.source).toBe("position");
    expect(withTarget.basis).toBe("target");
    expect(withTarget.targetUsed).toBe(true);
    expect(withTarget.frame.widthM).toBeGreaterThan(trackOnly.frame.widthM);
    expect(shotModeNoteText(withTarget)).toContain("kilitli hedefe kadar");
  });

  it("kilit yokken hedef iddiası kurulmaz", () => {
    const area = resolveShotArea({
      mode: SHOT_MODES.TARGET,
      track: track([{ x: 0, y: 0 }, { x: 6, y: 2 }]),
      target: null,
    });
    expect(area.source).toBe("position");
    expect(area.targetUsed).toBe(false);
    expect(shotModeNoteText(area)).toContain("hedef kilidi yok");
  });

  it("ne kilit ne iz varsa varsayılan alan", () => {
    const area = resolveShotArea({ mode: SHOT_MODES.TARGET });
    expect(area.source).toBe("fallback");
    expect(shotModeNoteText(area)).toContain("varsayılan alan");
  });
});

describe("SABİT ÇEKİM varsayılanı ve sözlük", () => {
  it("varsayılan kip SABİT; isFixedCapture kipi tek yerden doğrular", () => {
    expect(SHOT_MODE_DEFAULT).toBe(SHOT_MODES.FIXED);
    expect(shotMode(undefined)).toBe(SHOT_MODES.FIXED);
    expect(isFixedCapture("fixed")).toBe(true);
    expect(isFixedCapture(null)).toBe(true);
    expect(isFixedCapture("moving")).toBe(false);
    expect(isFixedCapture("target")).toBe(false);
  });

  it("sabit kipte 'cihaz: sabit — konumu ölçülmedi' yazılır; eski ifadeler kullanılmaz", () => {
    const area = resolveShotArea({
      mode: SHOT_MODES.FIXED,
      declared: { widthM: 6, lengthM: 4 },
      track: track([{ x: 0, y: 0 }, { x: 50, y: 40 }]),
    });
    // Alan iz büyüse bile girilen metrajda kalır.
    expect(area.frame).toMatchObject({ widthM: 6, lengthM: 4 });
    const text = shotModeNoteText(area);
    expect(text).toContain(FIXED_DEVICE_NOTE);
    expect(text).toContain("Sabit çekim");
    for (const banned of ["konum: ölçüldü", "cihaz izi", "manyetik konum"]) {
      expect(text).not.toContain(banned);
    }
    expect(FIXED_DEVICE_NOTE).toBe("cihaz: sabit — konumu ölçülmedi");
    expect(FIXED_SCAN_GRID_NOTE).toBe("konum ölçülmedi, sıra ızgarası");
  });

  it("hareketli kipte sensör izi kullanılır, sabit notu yoktur", () => {
    const area = resolveShotArea({
      mode: SHOT_MODES.MOVING,
      track: track([{ x: 0, y: 0 }, { x: 3, y: 2 }]),
    });
    expect(area.source).toBe("position");
    const text = shotModeNoteText(area);
    expect(text).toContain("Hareketli çekim");
    expect(text).toContain("sensör izi");
    expect(text).not.toContain(FIXED_DEVICE_NOTE);
    expect(text).not.toContain("cihaz izi");
    expect(text).not.toContain("manyetik konum");
  });
});
