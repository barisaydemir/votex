import { describe, expect, it } from "vitest";
import { POLAR_SCENE_OFF_NOTE, polarMapText } from "../livePolar.js";
import { magSeries, magSeriesText } from "../liveSeries.js";
import { noiseFloorText } from "../noiseFloor.js";
import { voidEvidenceLine } from "../liveVoidEvidence.js";
import { liveLevelingText } from "../levelOffsets.js";
import { SIGNED_SCALE_MODE_MEASURED, signedScale } from "../../hybrid/signedScale.js";

/**
 * BİRİM KİLİDİ — ekrana "nT" yazmak yasak.
 *
 * Ölçüldü (reports/cihaz-kimlik/cerceve-ve-birimler.md): ne BLE çerçevesinde ne
 * kayıtlarda nT'ye götüren ölçek/kalibrasyon var. Panel ve harita bu yüzden
 * `magUnit.MAG_UNIT_LABEL` = "birim" yazar. Bu test kullanıcıya giden
 * metinlerin TAMAMINI gezip "nT" geçmediğini kilitler — tek bir yerde geri
 * gelmesi burada yakalanır.
 */
const TEXTS = {
  "canlı seri künyesi": () => magSeriesText(magSeries([12, 340, 27, 900])),
  "kutup künyesi": () => polarMapText({
    count: 12,
    fullTurn: false,
    degFrom: 12,
    degTo: 300,
    radius: { min: 12, max: 2041 },
    skipped: 0,
  }),
  "kutup kipi notu": () => POLAR_SCENE_OFF_NOTE,
  "gürültü tabanı": () => noiseFloorText({ measured: true, floor: 3.4, runs: 4, readings: 96 }),
  "boşluk kanıtı": () => voidEvidenceLine({
    cellsInside: 6,
    insideMedian: -42,
    threshold: -20,
    verdict: "drop",
    dropNt: 22,
    areaM2: 1.4,
  }, 1),
  "seviyeleme": () => liveLevelingText({
    samples: 800,
    blocks: 2,
    correctedBlocks: 2,
    correctedWindows: 2,
    offsetRange: 120,
    before: 300,
    after: 90,
    detail: [{ block: 0, shared: 40, offset: 120, gain: 0.7 }],
  }),
  "ölçüm çubuğu künyesi": () => signedScale([1, 2, 3], { mode: SIGNED_SCALE_MODE_MEASURED }).note,
};

describe("birim kilidi", () => {
  for (const [name, build] of Object.entries(TEXTS)) {
    it(`${name}: \"nT\" yazmaz`, () => {
      const text = String(build() || "");
      expect(text.length).toBeGreaterThan(0);
      expect(text).not.toMatch(/nT/);
    });
  }

  it("sayı taşıyan yüzeyler birimi 'birim' diye yazar", () => {
    expect(magSeriesText(magSeries([12, 340]))).toContain("birim");
    expect(noiseFloorText({ measured: true, floor: 3.4, runs: 1, readings: 8 })).toContain("birim");
    expect(POLAR_SCENE_OFF_NOTE).toContain("birim");
  });
});
