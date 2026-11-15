import { describe, expect, it } from "vitest";
import {
  locatePositions,
  readPositionCalibration,
} from "../positionLocator.js";

/** 1 m'de 1000 sayaç: 10 m yürüyüş, yanda 1 m kayma. */
function walkingRows({ n = 120, units = 1000 } = {}) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push([i, Math.round(i * 0.1 * units), Math.round(i * 0.01 * units)]);
  }
  return rows;
}

const CAL = {
  version: 1,
  distanceM: 1,
  roles: { x_pos: "#2", y_pos: "#3" },
  unitsPerMetre: { x: 1000, y: 1000 },
  sign: { x: 1, y: 1 },
};

describe("positionLocator — kalibre edilmiş akıştan konum", () => {
  it("ham sayacı ölçülen birim/metre ile metreye çevirir, göreli olduğunu söyler", () => {
    const result = locatePositions({ rows: walkingRows(), names: ["t", "#2", "#3"], calibration: CAL });
    expect(result.ok).toBe(true);
    expect(result.relative).toBe(true);
    expect(result.points[0]).toEqual({ x: 0, y: 0 });
    expect(result.points.at(-1).x).toBeCloseTo(11.9, 5);
    expect(result.points.at(-1).y).toBeCloseTo(1.19, 5);
    expect(result.reason).toContain("GÖRELİ");
  });

  it("çıpa verilirse mutlak metre üretir", () => {
    const result = locatePositions({
      rows: walkingRows(),
      names: ["t", "#2", "#3"],
      calibration: CAL,
      origin: { x: 500, y: 300 },
    });
    expect(result.ok).toBe(true);
    expect(result.relative).toBe(false);
    expect(result.points[0]).toEqual({ x: 500, y: 300 });
    expect(result.points.at(-1).x).toBeCloseTo(511.9, 5);
  });

  it("kalibrasyon yoksa nokta ÜRETMEZ ve sebebi yazar", () => {
    const result = locatePositions({ rows: walkingRows(), names: ["t", "#2", "#3"] });
    expect(result.ok).toBe(false);
    expect(result.points).toEqual([]);
    expect(result.reason).toContain("kalibrasyon");
  });

  it("eksik/bozuk kalibrasyonu reddeder (birim, işaret, sütun)", () => {
    expect(readPositionCalibration({ ...CAL, unitsPerMetre: { x: 0, y: 1000 } }).ok).toBe(false);
    expect(readPositionCalibration({ ...CAL, sign: { x: 0, y: 1 } }).ok).toBe(false);
    expect(readPositionCalibration({ ...CAL, roles: { x_pos: "#2", y_pos: "#2" } }).ok).toBe(false);
    expect(readPositionCalibration({ ...CAL, version: 99 }).ok).toBe(false);
  });

  it("kalibrasyon sütunu akışta yoksa uydurmaz", () => {
    const result = locatePositions({
      rows: walkingRows(),
      names: ["t", "a", "b"],
      calibration: { ...CAL, roles: { x_pos: "#7", y_pos: "#8" } },
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("akışta yok");
  });

  it("dönen çifti konum saymaz (kapı `rotating`)", () => {
    const rows = [];
    for (let i = 0; i < 120; i += 1) {
      const a = (i / 120) * Math.PI * 2;
      rows.push([i, Math.round(Math.cos(a) * 2000), Math.round(Math.sin(a) * 2000)]);
    }
    const result = locatePositions({ rows, names: ["t", "#2", "#3"], calibration: CAL });
    expect(result.ok).toBe(false);
    expect(result.evidence?.kind).toBe("rotating");
    expect(result.points).toEqual([]);
  });

  it("yerinde sayan çifti konum saymaz (kapı `static`)", () => {
    const rows = [];
    for (let i = 0; i < 120; i += 1) rows.push([i, 1000, 1000]);
    const result = locatePositions({ rows, names: ["t", "#2", "#3"], calibration: CAL });
    expect(result.ok).toBe(false);
    expect(result.evidence?.kind).toBe("static");
    expect(result.points).toEqual([]);
  });

  it("yeterli satır yoksa ölçüm yapmaz", () => {
    const result = locatePositions({ rows: walkingRows({ n: 5 }), names: ["t", "#2", "#3"], calibration: CAL });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("yeterli satır yok");
  });
});
