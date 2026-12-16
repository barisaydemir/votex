import { describe, expect, it } from "vitest";
import {
  MAG_DEFAULT_STEP_M,
  createPositionCalibration,
} from "../../device/magneticPosition.js";
import {
  POSITION_CONFIDENCE,
  POSITION_MODE,
  anchorPositionNote,
  createPositionFinder,
  findPositionFromAnchors,
  findPositionFromRows,
  positionNote,
  positionTrackAt,
} from "../positionFinder.js";

/** 12 kanal: #1–#3 ivme, #4–#6 anomali, #7–#9 manyetometre, #10–#12 eksen. */
function row({ ax = 0, ay = 0, az = 1050, mx = 250, my = 0, mz = 0 } = {}) {
  return [ax, ay, az, 10, 10, 10, mx, my, mz, 0, 0, 0];
}

/** Düz cihaz: baş 90° → gövde +X doğuya bakar. */
function magneticForHeading(deg) {
  const r = (deg * Math.PI) / 180;
  // İşaret kuralı TEK kaynaktan (`ui/live/heading.js`, 0.4.803): cihaz +x'in
  // azimutu ψ = deg − 90° (gösterim ekseni +y), kuzey bileşeni (cosψ, −sinψ).
  const psi = r - Math.PI / 2;
  return row({ mx: 250 * Math.cos(psi), my: -250 * Math.sin(psi) });
}

function walkingRows({ steps = 4, headingDeg = 90 } = {}) {
  const rows = [];
  for (let i = 0; i < 40; i += 1) rows.push(magneticForHeading(headingDeg));
  for (let s = 0; s < steps; s += 1) {
    for (let k = 0; k < 3; k += 1) {
      const pulse = magneticForHeading(headingDeg);
      pulse[2] = 1050 + 90 - k * 20;
      rows.push(pulse);
    }
    for (let k = 0; k < 10; k += 1) rows.push(magneticForHeading(headingDeg));
  }
  return rows;
}

describe("findPositionFromRows — konum bulma modülü", () => {
  it("adım + baştan göreli iz üretir; sinyal envanteri ve belirsizliği taşır", () => {
    const track = findPositionFromRows({ rows: walkingRows({ steps: 4, headingDeg: 90 }) });
    expect(track.ok).toBe(true);
    expect(track.mode).toBe(POSITION_MODE.MAGNETIC_DEAD_RECKONING);
    expect(track.position).toEqual({ x: track.x, y: track.y });
    expect(track.points[0]).toMatchObject({ x: 0, y: 0, step: 0 });
    expect(track.steps).toBeGreaterThanOrEqual(4);
    expect(track.distanceM).toBeCloseTo(track.steps * MAG_DEFAULT_STEP_M, 2);
    expect(track.x).toBeGreaterThan(2);
    expect(Math.abs(track.y)).toBeLessThan(0.2);
    // Her adım, adım boyunu aşmayan bir sıçrama; başlangıç (0,0).
    for (let i = 1; i < track.points.length; i += 1) {
      const a = track.points[i - 1];
      const b = track.points[i];
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(track.stepLengthM + 1e-9);
    }
    expect(track.uncertaintyM).toBeGreaterThan(0);
    expect(track.confidence.score).toBeGreaterThan(0);
    expect(track.confidence.label).not.toBe(POSITION_CONFIDENCE.NONE);
    expect(track.signals).toMatchObject({
      acceleration: true,
      magnetometer: true,
      heading: true,
      stepPulse: true,
      bleRssi: false,
      bleAnchor: false,
      vertical: false,
    });
    expect(track.assumptions.join(" ")).toContain("0,65 m");
    expect(track.missingSignals.join(" ")).toContain("BLE RSSI");
  });

  it("gerçek çıpa + ölçülmüş adım verilirse mutlak ve daha güvenli olur", () => {
    const calibration = createPositionCalibration({
      originM: { x: 10, y: 20 },
      stepLengthM: 0.8,
      stepLengthErrorRatio: 0.01,
      headingErrorDeg: 0.5,
    });
    const track = findPositionFromRows({
      rows: walkingRows({ steps: 4, headingDeg: 0 }),
      calibration,
    });
    expect(track.ok).toBe(true);
    expect(track.relative).toBe(false);
    expect(track.position.x).toBeCloseTo(10, 2);
    expect(track.position.y).toBeGreaterThan(22);
    expect(track.assumedStepLength).toBe(false);
    expect(track.confidence.label).toBe(POSITION_CONFIDENCE.HIGH);
    expect(track.missingSignals.join(" ")).not.toContain("mutlak konum çıpası");
  });

  it("boş veride konum uydurmaz; sebep ve eksik sinyalleri döndürür", () => {
    const track = findPositionFromRows({ rows: [] });
    expect(track.ok).toBe(false);
    expect(track.position).toBeNull();
    expect(track.confidence).toMatchObject({ score: 0, label: POSITION_CONFIDENCE.NONE });
    expect(track.signals.rows).toBe(0);
    expect(track.signals.heading).toBe(false);
    expect(track.signals.magnetometer).toBe(false);
    expect(track.missingSignals.join(" ")).toContain("BLE RSSI");
    expect(track.reason).toContain("yeterli satır yok");
  });

  it("bozuk/eksik satırlar akışı çökertmez, ölçüm gibi sayılmaz", () => {
    const malformed = findPositionFromRows({
      rows: [[1, 2], [0, 0, NaN, 0, 0, 0, 250, 0, 0], [0, 0, 1050, 1, 1, 1, 250, 0, 0]],
    });
    expect(malformed.ok).toBe(false);
    expect(malformed.position).toBeNull();
    expect(malformed.signals.rows).toBe(1);
    expect(malformed.reason).toContain("yeterli satır yok");
  });

  it("canlı artımlı bulucu toplu sonuçla aynı izi üretir", () => {
    const rows = walkingRows({ steps: 4, headingDeg: 180 });
    const batch = findPositionFromRows({ rows });
    const finder = createPositionFinder();
    for (const r of rows) finder.pushRow(r);
    const live = finder.snapshot();
    expect(live.ok).toBe(true);
    expect(live.steps).toBe(batch.steps);
    expect(live.x).toBeCloseTo(batch.x, 6);
    expect(live.y).toBeCloseTo(batch.y, 6);
    expect(live.position).toEqual({ x: live.x, y: live.y });
    finder.reset();
    expect(finder.snapshot().steps).toBe(0);
  });

  it("çıpa + menzil verilirse mutlak konum döner; adım izi alanları boş kalır", () => {
    const anchors = [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 10, y: 0 },
      { id: "C", x: 0, y: 10 },
      { id: "D", x: 10, y: 10 },
    ];
    const target = { x: 3, y: 4 };
    const measurement = (anchor) => ({
      anchorId: anchor.id,
      distanceM: Math.hypot(target.x - anchor.x, target.y - anchor.y),
    });
    const track = findPositionFromRows({
      rows: walkingRows({ steps: 4, headingDeg: 90 }),
      anchors,
      measurements: anchors.map(measurement),
    });
    expect(track.ok).toBe(true);
    expect(track.mode).toBe(POSITION_MODE.ANCHOR_TRILATERATION);
    expect(track.position.x).toBeCloseTo(3, 2);
    expect(track.position.y).toBeCloseTo(4, 2);
    expect(track.relative).toBe(false);
    expect(track.points).toEqual([]);
    expect(track.uncertaintyM).toBeGreaterThan(0);
    expect(track.confidence.label).not.toBe(POSITION_CONFIDENCE.NONE);
  });

  it("çıpa azsa konum uydurmaz; manyetik ize düşer ve sebebi taşır", () => {
    const track = findPositionFromRows({
      rows: walkingRows({ steps: 4, headingDeg: 90 }),
      anchors: [
        { id: "A", x: 0, y: 0 },
        { id: "B", x: 10, y: 0 },
      ],
      measurements: [
        { anchorId: "A", distanceM: 4 },
        { anchorId: "B", distanceM: 5 },
      ],
    });
    expect(track.ok).toBe(true);
    expect(track.mode).toBe(POSITION_MODE.MAGNETIC_DEAD_RECKONING);
    expect(track.anchorFallback).toBeTruthy();
    expect(track.anchorFallback.missingAnchors).toBe(1);
    expect(track.missingSignals.join(" ")).toContain("çıpa konumu yok");
    // Düşme sebebi KÜNYEDE de görünür (operatör yalnız notu okur).
    expect(positionNote(track)).toContain("sensör izi: son adım");
    expect(positionNote(track)).toContain("çıpa konumu yok —");
    expect(positionNote(track)).toContain("en az 3 geçerli çıpa");
    expect(track.position).not.toBeNull();
  });

  it("findPositionFromAnchors bağımsız çıpa girişiyle aynı sonucu verir", () => {
    const anchors = [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 10, y: 0 },
      { id: "C", x: 0, y: 10 },
    ];
    const direct = findPositionFromAnchors({
      anchors,
      measurements: [
        { anchorId: "A", distanceM: 5 },
        { anchorId: "B", distanceM: Math.hypot(7, 4) },
        { anchorId: "C", distanceM: Math.hypot(3, 6) },
      ],
    });
    expect(direct.ok).toBe(true);
    expect(direct.mode).toBe(POSITION_MODE.ANCHOR_TRILATERATION);
    expect(direct.position.x).toBeCloseTo(3, 2);
    expect(direct.position.y).toBeCloseTo(4, 2);
    // Çıpa çözümü adım izi taşımaz; oynatma dilimi onu olduğu gibi korur.
    expect(positionTrackAt(direct, 999)).toBe(direct);
    expect(positionNote(direct)).toContain("çıpa konumu (2B)");
    expect(positionNote(direct)).toContain("merkezden (3,00, 4,00) m");
    expect(anchorPositionNote({ ok: false, reason: "çıpa yok" })).toContain("çıpa yok");
  });

  it("oynatma dilimi satır damgasıyla kesilir; kalan iz tutarlıdır", () => {
    const track = findPositionFromRows({ rows: walkingRows({ steps: 4, headingDeg: 90 }) });
    const lastRow = track.points.at(-1).row;
    const full = positionTrackAt(track, lastRow);
    expect(full.ok).toBe(true);
    expect(full.position).toEqual({ x: full.x, y: full.y });
    expect(full.distanceM).toBeCloseTo(full.steps * track.stepLengthM, 2);
    const early = positionTrackAt(track, track.points[1].row);
    expect(early.points).toHaveLength(2);
    expect(early.ok).toBe(false);
    expect(early.position).toBeNull();
    expect(early.reason).toContain("adım izi bu karede yok");
  });
});