import { describe, expect, it } from "vitest";

import {
  FACING_STEP_DEG,
  OBJECT_BEARING_DEG,
  SURFACE_SAMPLE_DEG,
  buildReport,
  compassScreenDeg,
  facingTable,
  flatDeviceSample,
  mapScreenDeg,
  needleForFacing,
  normaliseDeg,
  polarScreenDeg,
  radarCanvasDeg,
  sensorAxis,
  shortestDeg,
  surfaceAngleTable,
  writeReport,
} from "./sensorDirectionProbe.mjs";

const OPT_IN = process.env.VOTEX_SENSOR_DIRECTION_AUDIT === "1";

describe("sensör yönü sondası — sözleşme", () => {
  it("açı yardımcıları: 0..360 ve en kısa fark", () => {
    expect(normaliseDeg(-90)).toBe(270);
    expect(normaliseDeg(450)).toBe(90);
    expect(normaliseDeg(null)).toBeNull();
    expect(shortestDeg(350 - 10)).toBe(-20);
    expect(shortestDeg(10 - 350)).toBe(20);
  });

  it("düz duruş örneği geometrik olarak tam: kuzey cihaz +y'de (kuzeye bakarken)", () => {
    const north = flatDeviceSample(0);
    expect(north.acc).toEqual([0, 0, 1]);
    expect(north.mag[0]).toBeCloseTo(0, 10);
    expect(north.mag[1]).toBeCloseTo(48, 10);
    // Güneye bakarken kuzey cihaz −y'sindedir.
    const south = flatDeviceSample(180);
    expect(south.mag[1]).toBeCloseTo(-48, 10);
  });

  it("iğne CİHAZ YÖNÜNÜ gösterir (0.4.803): kuzeye bakan 0°, güneye bakan 180°", () => {
    // 0.4.803 öncesi iğne manyetik kuzeyi gösteriyordu (kuzeye bakarken 90°);
    // artık cihazın kendi yönü okunur: aynı yöne bakan iğne aynı açıyı yazar.
    expect(needleForFacing(0).deg).toBeCloseTo(0, 6);
    const south = needleForFacing(180);
    expect(south.ok).toBe(true);
    expect(south.deg).toBeCloseTo(180, 6);
    expect(Math.abs(shortestDeg(south.deg - needleForFacing(0).deg))).toBeCloseTo(180, 6);
  });

  it("tablo A her adımda ölçüm taşır (tahmin satırı yok)", () => {
    const rows = facingTable();
    expect(rows).toHaveLength(360 / FACING_STEP_DEG);
    for (const row of rows) {
      expect(row.needleDeg).not.toBeNull();
      expect(row.deltaToObject).not.toBeNull();
      expect(Math.abs(row.deltaToObject)).toBeLessThanOrEqual(180);
    }
    // İğne = cihaz yönü; obje kuzeyde sabit olduğu için fark yönle döner.
    expect(rows[0].needleDeg).toBeCloseTo(0, 6);
    expect(Math.abs(shortestDeg(rows[4].needleDeg - rows[0].needleDeg))).toBeCloseTo(180, 0);
  });

  it("harita ve cetvel AYNI dili konuşur (0° sağ · 90° aşağı = ekran −90)", () => {
    expect(mapScreenDeg(0)).toBeCloseTo(0, 1);
    expect(mapScreenDeg(90)).toBeCloseTo(-90, 1);
    expect(polarScreenDeg(90)).toBeCloseTo(mapScreenDeg(90), 0);
    expect(polarScreenDeg(270)).toBeCloseTo(mapScreenDeg(270), 0);
    expect(radarCanvasDeg(0)).toBeCloseTo(mapScreenDeg(0), 0);
    expect(compassScreenDeg(0)).toBeCloseTo(0, 1);
    expect(compassScreenDeg(90)).toBeCloseTo(-90, 1);
  });

  it("kutup görünümü haritayla AYNI dilde (0° sağ · 90° aşağı = ekran −90)", () => {
    expect(polarScreenDeg(0)).toBeCloseTo(0, 0);
    // 0.4.533: düşey ayna kaldırıldı — eskiden +90 (yukarı) ölçülüyordu.
    expect(polarScreenDeg(90)).toBeCloseTo(-90, 0);
  });

  it("radar diski haritayla AYNI dilde (0° sağ · 90° aşağı = ekran −90)", () => {
    expect(radarCanvasDeg(0)).toBeCloseTo(0, 0);
    // 0.4.534: eski çizim −90° kaydırmalıydı (0° yukarı, 90° sağ).
    expect(radarCanvasDeg(90)).toBeCloseTo(-90, 0);
    expect(radarCanvasDeg(90)).toBeCloseTo(mapScreenDeg(90), 0);
    expect(radarCanvasDeg(270)).toBeCloseTo(mapScreenDeg(270), 0);
  });

  it("sonda ucu AŞAĞI bakar: yatay 'sensör yönü' ölçülmüyor", () => {
    const axis = sensorAxis();
    expect(axis.measured).toEqual([0, -1, 0]);
    expect(axis.pointsDown).toBe(true);
  });

  it("yüzey tablosu dört yüzeyi de ölçer", () => {
    const table = surfaceAngleTable();
    expect(table.map((row) => row.deg)).toEqual([...SURFACE_SAMPLE_DEG]);
    for (const row of table) {
      expect(row.map).not.toBeNull();
      expect(row.compass).not.toBeNull();
      expect(row.polar).not.toBeNull();
      expect(row.radar).not.toBeNull();
    }
  });

  it("rapor ÖLÇÜLEN tablolardan yazılır (uydurma satır yok)", () => {
    const text = buildReport();
    expect(text).toContain("## A — İğne ne gösteriyor?");
    expect(text).toContain("## B — Aynı derece hangi yüzeyde hangi tarafa düşüyor?");
    expect(text).toContain("kuzeyi");
    expect(text).toContain("| 180° |");
  });
});

(OPT_IN ? describe : describe.skip)("sensör yönü sondası — opt-in koşum", () => {
  it("gerçek tabloları yazar (reports/canli-sinyal/yon-tersligi.md)", () => {
    const file = writeReport();
    expect(file).toContain("yon-tersligi.md");
    const facing = facingTable();
    const surfaces = surfaceAngleTable();
    // Tablolar gerçek ölçüm taşır: hepsi okunur sayı.
    expect(facing.every((row) => Number.isFinite(row.needleDeg))).toBe(true);
    expect(surfaces.every((row) => Number.isFinite(row.radar))).toBe(true);
  });
});
