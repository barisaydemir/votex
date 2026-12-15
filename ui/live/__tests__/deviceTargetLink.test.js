/**
 * deviceTargetLink testleri — CANLI KARTTA "CİHAZ → OBJE" YOLU.
 *
 * Zincir ÜRETİMDEN koşar: satırlar → `devicePositionTrack` (kapı + kalibrasyon)
 * → `deviceTargetLink` → `targetRange`. Fikstür SENTETİKTİR
 * (`fixtures/deviceWalk5m.fixture.js`): bilinen 5 m yürüyüş + bilinen hedef.
 * Saha doğruluğu iddiası YOKTUR; kabul ölçütü koddaki geometriyi doğrular.
 */
import { describe, expect, it } from "vitest";

import { DEVICE_TARGET_PREFIX, deviceTargetNote } from "../deviceTargetLink.js";
import { analyzeLiveCells, liveAnalysisText, liveRangeNoteText } from "../liveAnalysis.js";
import { devicePositionTrack } from "../../device/positionTrack.js";
import {
  SYNTHETIC_CALIBRATION,
  SYNTHETIC_EXPECTED,
  SYNTHETIC_FIXTURE_NOTE,
  SYNTHETIC_NAMES,
  SYNTHETIC_TARGET,
  deviceWalkRows,
  rotatingRows,
} from "./fixtures/deviceWalk5m.fixture.js";

const calibration = { ...SYNTHETIC_CALIBRATION };
const measuredTrack = () => devicePositionTrack({
  rows: deviceWalkRows(),
  names: SYNTHETIC_NAMES,
  calibration,
});

/** "cihaz → obje: METAL · 5 m · 53,1° · veri çerçevesi" → sayılar. */
function parseNote(text) {
  const distance = /·\s([\d,]+)\sm\s·/.exec(text);
  const bearing = /·\s([\d,]+)°/.exec(text);
  return {
    distanceM: distance ? Number(distance[1].replace(",", ".")) : null,
    bearingDeg: bearing ? Number(bearing[1].replace(",", ".")) : null,
  };
}

describe(`cihaz → obje (${SYNTHETIC_FIXTURE_NOTE})`, () => {
  it("ölçülmüş iz + hedef → mesafe hatası %10 altında, açı beklenen değerde", () => {
    const note = deviceTargetNote({ track: measuredTrack(), detections: [SYNTHETIC_TARGET] });
    expect(note.startsWith(`${DEVICE_TARGET_PREFIX}: METAL · `)).toBe(true);
    expect(note).toContain("veri çerçevesi");
    const { distanceM, bearingDeg } = parseNote(note);
    expect(distanceM).not.toBeNull();
    const error = Math.abs(distanceM - SYNTHETIC_EXPECTED.distanceM) / SYNTHETIC_EXPECTED.distanceM;
    expect(error).toBeLessThan(SYNTHETIC_EXPECTED.toleranceShare);
    expect(Math.abs(bearingDeg - SYNTHETIC_EXPECTED.bearingDeg)).toBeLessThanOrEqual(1);
  });

  it("canlı analiz satırı aynı cümleyi üretir (ikinci hesap yok)", () => {
    const track = measuredTrack();
    const note = deviceTargetNote({ track, detections: [SYNTHETIC_TARGET] });
    expect(liveRangeNoteText({ deviceTrack: track, detections: [SYNTHETIC_TARGET], unit: "m" })).toBe(note);
    // `analyzeLiveCells` cihaz izini menzil satırına TAŞIR (boş turda bile sebep).
    const analysis = analyzeLiveCells({ cells: [], deviceTrack: track });
    expect(analysis.rangeNote).toBe(`${DEVICE_TARGET_PREFIX}: ölçüm yok — tespit yok`);
  });

  it("kalibrasyon yokken SAYI YAZMAZ, 'ölçüm yok' + sebep yazar", () => {
    const track = devicePositionTrack({ rows: deviceWalkRows(), names: SYNTHETIC_NAMES });
    const note = deviceTargetNote({ track, detections: [SYNTHETIC_TARGET] });
    expect(note.startsWith(`${DEVICE_TARGET_PREFIX}: ölçüm yok — kalibrasyon yok`)).toBe(true);
    expect(note).toContain("1 m kaydırma ölçümü yapılmadı");
    expect(parseNote(note).distanceM).toBeNull();
  });

  it("kapı reddettiğinde SAYI YAZMAZ, reddi söyler", () => {
    const track = devicePositionTrack({
      rows: rotatingRows(),
      names: SYNTHETIC_NAMES,
      calibration,
    });
    const note = deviceTargetNote({ track, detections: [SYNTHETIC_TARGET] });
    expect(note.startsWith(`${DEVICE_TARGET_PREFIX}: ölçüm yok — kapı reddetti:`)).toBe(true);
    expect(parseNote(note).distanceM).toBeNull();
  });

  it("hedefin konumu okunamıyorsa sayı yazılmaz", () => {
    const note = deviceTargetNote({ track: measuredTrack(), detections: [{ label: "METAL" }] });
    expect(note).toBe(`${DEVICE_TARGET_PREFIX}: ölçüm yok — tespitin konumu okunamadı`);
  });
});

describe("derinlik çıktısı FORMÜL olarak etiketli", () => {
  it("analiz satırı 'formül … ölçüm değil' der", () => {
    const text = liveAnalysisText({
      cells: 900,
      rows: [{ type: "metal", depthM: 1.4 }],
      parameters: { seedZ: 1.75 },
      sensitivity: 50,
      depthUnit: "frame",
    });
    expect(text).toContain("derinlik");
    expect(text).toContain("formül");
    expect(text).toContain("ölçüm değil");
    expect(text).toContain("kalibrasyonsuz görünür derinlik");
  });
});
