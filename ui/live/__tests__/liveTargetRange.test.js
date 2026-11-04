/**
 * liveTargetRange.test.js — CANLI 3D'de hedefe MENZİL + YÖN.
 *
 * Ölçülen iddialar:
 *  - Geometri TEK yerden (`hybrid/targetRange`): menzil √(Δx²+Δy²), kerteriz
 *    `atan2` — bu modülde ikinci bir hesap yok.
 *  - Metre YALNIZ birim kanıtlıyken yazılır: konum kapısı açıkken `unit:"m"`,
 *    adım ızgarasında `unit:null` → metin "birim" der (uydurma metre yok).
 *  - Referans (probun son ölçüm noktası) okunamıyorsa HİÇ mesafe/yön yazılmaz.
 *  - Çakışan hedefte yön tanımsızdır → açı uydurulmaz.
 *  - Konumu okunamayan hedef sessizce düşmez: sayısı satırda yazılır.
 */
import { describe, expect, it } from "vitest";
import {
  LIVE_RANGE_NO_REFERENCE,
  LIVE_RANGE_REFERENCE_LABEL,
  analyzeLiveCells,
  liveRangeNoteText,
  withTargetRange,
} from "../liveAnalysis.js";

/** Ölçülmüş tarama konumu taşıyan metal tespiti. */
function det(scanX, scanY, extra = {}) {
  return {
    type: "metal",
    x: 0,
    z: 0,
    y: -1,
    depth: 1,
    depthKnown: true,
    widthM: 0.4,
    lengthM: 0.4,
    scanX,
    scanY,
    ...extra,
  };
}

describe("withTargetRange", () => {
  it("metre kanıtlıyken menzili metreden, kerterizi veri çerçevesinden yazar", () => {
    const [out] = withTargetRange([det(3, 4)], { from: { x: 0, y: 0 }, unit: "m" });
    expect(out.range.ok).toBe(true);
    expect(out.range.rangeM).toBe(5);
    expect(out.range.bearingDeg).toBe(53.1);
    expect(out.rangeText).toBe("bana 5 m · 53,1° · veri çerçevesi");
  });

  it("birim kanıtsızken metre iddia etmez — menzil 'birim' yazılır", () => {
    const [out] = withTargetRange([det(3, 4)], { from: { x: 0, y: 0 }, unit: null });
    expect(out.range.rangeM).toBe(null);
    expect(out.rangeText).toContain("birim");
    expect(out.rangeText).not.toContain("5 m");
  });

  it("referans yoksa tespitlere dokunmaz (bana 0 m yazmaz)", () => {
    const list = [det(3, 4)];
    const out = withTargetRange(list, { from: null, unit: "m" });
    expect(out[0].rangeText).toBeUndefined();
    expect(out[0].range).toBeUndefined();
  });

  it("tarama konumu okunamayan hedefe menzil yazmaz", () => {
    const [out] = withTargetRange([det(null, undefined)], { from: { x: 0, y: 0 }, unit: "m" });
    expect(out.rangeText).toBe("");
    expect(out.range.ok).toBe(false);
  });

  it("prob üstündeki hedefte yön tanımsızdır — açı uydurulmaz", () => {
    const [out] = withTargetRange([det(1, 1)], { from: { x: 1, y: 1 }, unit: "m" });
    expect(out.rangeText).toBe("");
    expect(out.range.bearingDeg).toBe(null);
    expect(out.range.reason).toContain("çakış");
  });
});

describe("liveRangeNoteText", () => {
  it("referans noktasını ve en yakın hedefi yazar", () => {
    const text = liveRangeNoteText({
      from: { x: 0, y: 0 },
      detections: [det(3, 4), det(0, 2)],
      unit: "m",
    });
    expect(text).toContain(LIVE_RANGE_REFERENCE_LABEL);
    expect(text).toContain("x 0 · y 0 m");
    expect(text).toContain("en yakın");
    expect(text).toContain("2 m");
    expect(text).toContain("90°");
  });

  it("referans yoksa tek cümlelik sebebi yazar", () => {
    expect(liveRangeNoteText({ from: null, detections: [det(3, 4)] })).toBe(LIVE_RANGE_NO_REFERENCE);
  });

  it("konumu okunamayan hedefi sayar (sessizce düşürmez)", () => {
    const text = liveRangeNoteText({
      from: { x: 0, y: 0 },
      detections: [det(0, 2), det(null, null)],
      unit: "m",
    });
    expect(text).toContain("en yakın");
    expect(text).toContain("1 hedefte konum yok");
  });

  it("hiçbir hedefte menzil ölçülemiyorsa sebebi yazar", () => {
    const text = liveRangeNoteText({ from: { x: 0, y: 0 }, detections: [det(0, 0)], unit: "m" });
    expect(text).toContain("menzil ölçülemedi");
  });

  it("tespit yokken bunu söyler (referansı yine yazar)", () => {
    const text = liveRangeNoteText({ from: { x: 1.5, y: -0.25 }, detections: [], unit: "m" });
    expect(text).toContain("x 1,5 · y -0,25 m");
    expect(text).toContain("tespit yok");
  });

  it("adım ızgarasında koordinat birimini 'birim' diye yazar", () => {
    const text = liveRangeNoteText({ from: { x: 1, y: 2 }, detections: [det(1, 4)], unit: null });
    expect(text).toContain("birim");
    expect(text).not.toContain("2 m");
  });
});

describe("analyzeLiveCells — menzil satırı", () => {
  it("hücre yokken menzil satırı referanssızlığı söyler", () => {
    const out = analyzeLiveCells({ cells: [], from: null, unit: "m" });
    expect(out.rangeNote).toBe(LIVE_RANGE_NO_REFERENCE);
    expect(out.detections).toEqual([]);
  });
});
