import { describe, expect, it } from "vitest";
import {
  DIPOLE_MAX_AREA_RATIO,
  boxGapM,
  dipoleNoteText,
  lobeBearingDeg,
  pairDipoles,
} from "./dipolePairing.js";

const BG = 100;
const cells = Array.from({ length: 50 }, () => ({ magnetic: BG }));
const metal = (o = {}) => ({ type: "metal", sign: 1, x: 0, z: 0, widthM: 1, lengthM: 1, area: 4, magnetic: BG + 1000, ...o });
const low = (o = {}) => ({ type: "void", sign: -1, x: 0, z: 1, widthM: 1, lengthM: 1, area: 4, magnetic: BG - 300, ...o });

describe("dipolePairing — metalin negatif kanadı boşluk sayılmaz", () => {
  it("metale bitişik, zayıf, küçük düşük bölge kanat olur ve listeden çıkar", () => {
    const out = pairDipoles([metal(), low()], { cells, cellM: 0.5 });
    expect(out.pairs).toHaveLength(1);
    expect(out.detections).toHaveLength(1);
    expect(out.detections[0].type).toBe("metal");
    expect(out.detections[0].dipole.ratio).toBeCloseTo(0.3, 3);
    expect(out.detections[0].dipole.bearingDeg).toBe(0);
  });

  it("uzaktaki boşluk kanat sayılmaz", () => {
    const out = pairDipoles([metal(), low({ z: 4 })], { cells, cellM: 0.5 });
    expect(out.pairs).toEqual([]);
    expect(out.detections).toHaveLength(2);
  });

  it("metalden GÜÇLÜ düşük bölge kanat sayılmaz (gerçek boşluk olabilir)", () => {
    const out = pairDipoles([metal(), low({ magnetic: BG - 1500 })], { cells, cellM: 0.5 });
    expect(out.pairs).toEqual([]);
  });

  it("metalin yanındaki BÜYÜK oda kanat sayılmaz", () => {
    const big = low({ type: "chamber", area: 4 * (DIPOLE_MAX_AREA_RATIO + 1), widthM: 4, lengthM: 3, z: 2 });
    const out = pairDipoles([metal(), big], { cells, cellM: 0.5 });
    expect(out.pairs).toEqual([]);
  });

  it("eşleştirme bire birdir: iki kanat adayından en yakını seçilir", () => {
    const near = low({ z: 1 });
    const far = low({ x: 1.4, z: 0, magnetic: BG - 100 });
    const out = pairDipoles([metal(), far, near], { cells, cellM: 0.5 });
    expect(out.pairs).toHaveLength(1);
    expect(out.pairs[0].lobeIndex).toBe(2);
    expect(out.detections.map((d) => d.type)).toEqual(["metal", "void"]);
  });

  it("arka plan ya da hücre boyu yoksa hiçbir şey değişmez", () => {
    const list = [metal(), low()];
    expect(pairDipoles(list, { cells: [], cellM: 0.5 }).detections).toBe(list);
    expect(pairDipoles(list, { cells, cellM: 0 }).detections).toBe(list);
  });

  it("yön ve boşluk ölçüleri", () => {
    expect(lobeBearingDeg({ x: 0, z: 0 }, { x: 1, z: 0 })).toBe(90);
    expect(lobeBearingDeg({ x: 0, z: 0 }, { x: 0, z: -1 })).toBe(180);
    expect(boxGapM({ x0: 0, x1: 1, z0: 0, z1: 1 }, { x0: 2, x1: 3, z0: 0, z1: 1 })).toBe(1);
    expect(dipoleNoteText([{}, {}])).toContain("2 negatif kanat");
    expect(dipoleNoteText([])).toBe("");
  });
});

describe("dipolePairing — üretim zinciri (buildStructureDetections)", async () => {
  const { buildStructureDetections } = await import("./structureTiers.js");
  // 24×24 ızgara, 0,5 m hücre: ortada güçlü pozitif tepe, hemen yanında zayıf düşük.
  const res = 24;
  const grid = [];
  for (let gy = 0; gy < res; gy += 1) {
    for (let gx = 0; gx < res; gx += 1) {
      const noise = ((gx * 7 + gy * 13) % 5) - 2;
      let magnetic = 100 + noise;
      if (gx >= 10 && gx <= 11 && gy >= 10 && gy <= 11) magnetic = 1100;
      if (gx >= 10 && gx <= 11 && gy >= 12 && gy <= 13) magnetic = -250;
      grid.push({ gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res, magnetic });
    }
  }
  const run = (dipolePairing) => buildStructureDetections({
    fusionGrid: grid, gridRes: res, frameWidthM: 12, frameLengthM: 12,
    sensitivityParams: { seedZ: 1.75, lowSeedZ: 1.75 }, dipolePairing,
  });

  it("kapalıyken kanat negatif tespittir; açıkken metale bağlanır", () => {
    const off = run(false);
    const on = run(true);
    const lows = (list) => list.filter((d) => Number(d.sign) < 0).length;
    expect(lows(off)).toBeGreaterThan(0);
    expect(lows(on)).toBe(lows(off) - 1);
    expect(on.find((d) => d.type === "metal")?.dipole).toBeTruthy();
  });
});
