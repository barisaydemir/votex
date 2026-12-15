/**
 * positionTrack testleri — KALİBRASYONLU CİHAZ KONUMU.
 *
 * Fikstürler SENTETİKTİR (`ui/live/__tests__/fixtures/deviceWalk5m.fixture.js`):
 * bilinen 5 m yürüyüş + bilinen hedef. Bu testler saha doğruluğu iddia etmez;
 * yalnız "kalibrasyon yoksa 0 nokta", "kapı reddederse 0 nokta" ve "kapı
 * geçerse metre" sözleşmesini kilitler.
 */
import { describe, expect, it } from "vitest";

import {
  POSITION_TRACK_CODE,
  calibrationFromMeasurement,
  devicePositionNote,
  devicePositionReason,
  devicePositionTrack,
  lastTrackPoint,
  loadPositionCalibration,
} from "./positionTrack.js";
import {
  SYNTHETIC_CALIBRATION,
  SYNTHETIC_FIXTURE_NOTE,
  SYNTHETIC_NAMES,
  deviceWalkRows,
  rotatingRows,
} from "../live/__tests__/fixtures/deviceWalk5m.fixture.js";

const payload = { ...SYNTHETIC_CALIBRATION };

describe(`positionTrack — kalibrasyon okuma (${SYNTHETIC_FIXTURE_NOTE})`, () => {
  it("metin okuyucusundan geçerli kalibrasyonu okur", async () => {
    const result = await loadPositionCalibration({ readText: () => JSON.stringify(payload) });
    expect(result.ok).toBe(true);
    expect(result.source).toBe("reader");
    expect(result.calibration.roles).toEqual({ x_pos: "#1", y_pos: "#2" });
  });

  it("okuyucu boş dönerse 'kalibrasyon yok' der, çökmez", async () => {
    const result = await loadPositionCalibration({ readText: () => null });
    expect(result.ok).toBe(false);
    expect(result.code).toBe(POSITION_TRACK_CODE.NO_CALIBRATION);
    expect(result.reason).toContain("kalibrasyon yok");
    expect(result.calibration).toBeNull();
  });

  it("bozuk JSON 'kalibrasyon yok' olur (istisna sızmaz)", async () => {
    const result = await loadPositionCalibration({ readText: () => "{bozuk" });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("kalibrasyon yok");
  });

  it("dosya 404 ise sessizce 'kalibrasyon yok' döner", async () => {
    const result = await loadPositionCalibration({ fetchImpl: async () => ({ ok: false }) });
    expect(result.ok).toBe(false);
    expect(result.code).toBe(POSITION_TRACK_CODE.NO_CALIBRATION);
  });

  it("okuma fırlatsa bile sonuç ölçüm yokluğudur", async () => {
    const result = await loadPositionCalibration({
      fetchImpl: async () => { throw new Error("ağ yok"); },
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("shared/positionCalibration.json");
  });

  it("kimlik koşumunun ölçümü dosya sözleşmesine çevrilir", () => {
    const measured = {
      ok: true,
      x: { column: "#1", unitsPerMetre: 1250, sign: 1 },
      y: { column: "#2", unitsPerMetre: 1180, sign: -1 },
    };
    expect(calibrationFromMeasurement(measured)).toEqual({
      version: 1,
      distanceM: null,
      roles: { x_pos: "#1", y_pos: "#2" },
      unitsPerMetre: { x: 1250, y: 1180 },
      sign: { x: 1, y: -1 },
    });
    expect(calibrationFromMeasurement({ ok: false, reason: "eksenler ayrışmadı" })).toBeNull();
    expect(calibrationFromMeasurement({ ok: true, x: { column: "#1" }, y: { column: "#1" } })).toBeNull();
  });
});

describe(`positionTrack — kapılı iz (${SYNTHETIC_FIXTURE_NOTE})`, () => {
  it("kalibrasyon + düz yürüyüş → metre cinsinden iz", () => {
    const track = devicePositionTrack({
      rows: deviceWalkRows(),
      names: SYNTHETIC_NAMES,
      calibration: payload,
    });
    expect(track.ok).toBe(true);
    expect(track.code).toBe(POSITION_TRACK_CODE.MEASURED);
    expect(track.points).toHaveLength(31);
    expect(track.relative).toBe(true);
    const last = lastTrackPoint(track);
    expect(last.x).toBeCloseTo(5.01, 2);
    expect(last.y).toBeCloseTo(0.99, 2);
    expect(devicePositionNote(track)).toBe("cihaz konumu: ölçüldü — 31 nokta (çıpa yok, göreli)");
  });

  it("KALİBRASYON YOKKEN 0 nokta üretir ve sebebi yazar", () => {
    const track = devicePositionTrack({ rows: deviceWalkRows(), names: SYNTHETIC_NAMES });
    expect(track.ok).toBe(false);
    expect(track.code).toBe(POSITION_TRACK_CODE.NO_CALIBRATION);
    expect(track.points).toEqual([]);
    expect(devicePositionNote(track)).toContain("kalibrasyon yok");
    expect(devicePositionNote(track)).toContain("ölçüm yok");
  });

  it("KAPI REDDEDERSE (dönen çift) 0 nokta üretir", () => {
    const track = devicePositionTrack({
      rows: rotatingRows(),
      names: SYNTHETIC_NAMES,
      calibration: payload,
    });
    expect(track.ok).toBe(false);
    expect(track.code).toBe(POSITION_TRACK_CODE.REJECTED);
    expect(track.points).toEqual([]);
    expect(track.evidence.kind).not.toBe("measured");
    expect(devicePositionReason(track)).toContain("kapı reddetti");
  });

  it("satır yoksa konum üretmez (0,0 uydurulmaz)", () => {
    const track = devicePositionTrack({ rows: [], names: SYNTHETIC_NAMES, calibration: payload });
    expect(track.ok).toBe(false);
    expect(track.code).toBe(POSITION_TRACK_CODE.NO_ROWS);
    expect(track.points).toEqual([]);
  });
});
