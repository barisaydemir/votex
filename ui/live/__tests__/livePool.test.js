import { describe, it, expect } from "vitest";
import {
  LIVE_POOL_HELD_NOTE,
  LIVE_POOL_MIN_SAMPLES,
  LIVE_POOL_NO_MEASUREMENT,
  LIVE_POOL_NO_SPREAD,
  LIVE_POOL_SUB_COUNT,
  poolFrameFromDeviceAxes,
  poolHeldNoteText,
  poolNoteText,
  subPoolFrames,
} from "../livePool.js";

const lidar = [10, 20, 30, 40];
const scan = [1, 2, 3, 4];

describe("poolFrameFromDeviceAxes", () => {
  it("ölçülen #12 × #10 aralığından aday havuz kurar", () => {
    const frame = poolFrameFromDeviceAxes({ lidar, scan });
    expect(frame.ok).toBe(true);
    expect(frame).toMatchObject({ x0: 1, x1: 4, y0: 10, y1: 40, z0: 0, z1: 0 });
    expect(frame.samples).toBe(4);
  });

  it("Z gelirse derinleşir, gelmezse taban düzdür", () => {
    const flat = poolFrameFromDeviceAxes({ lidar, scan });
    expect(flat.z0).toBe(0);
    expect(flat.z1).toBe(0);
    const deep = poolFrameFromDeviceAxes({ lidar, scan, z: [2, 9] });
    expect(deep.z0).toBe(2);
    expect(deep.z1).toBe(9);
  });

  it("ölçüm yoksa kutu kurulmaz (uydurma yok)", () => {
    expect(poolFrameFromDeviceAxes({ lidar: [], scan: [] }).ok).toBe(false);
    expect(poolFrameFromDeviceAxes({ lidar: [5], scan: [7] }).ok).toBe(false);
    expect(poolNoteText(null)).toBe(LIVE_POOL_NO_MEASUREMENT);
  });

  it("eksen oynamıyorsa kutu kurulmaz", () => {
    const frame = poolFrameFromDeviceAxes({ lidar: [9, 9, 9], scan: [3, 3, 3] });
    expect(frame.ok).toBe(false);
    expect(frame.note).toBe(LIVE_POOL_NO_SPREAD);
  });

  it("künye aday olduğunu ve kanalı söyler", () => {
    const text = poolNoteText(poolFrameFromDeviceAxes({ lidar, scan }));
    expect(text).toContain("aday havuz");
    expect(text).toContain("#12");
    expect(text).toContain("#10");
    expect(text).toContain("taban düz");
  });
});

describe("subPoolFrames", () => {
  it("ölçüm sırasına göre k pencere böler", () => {
    const subs = subPoolFrames({ lidar, scan, count: 2 });
    expect(subs).toHaveLength(2);
    expect(subs[0]).toMatchObject({ x0: 1, x1: 2, y0: 10, y1: 20, count: 2 });
    expect(subs[1]).toMatchObject({ x0: 3, x1: 4, y0: 30, y1: 40, count: 2 });
  });

  it("varsayılan pencere sayısı sabittir", () => {
    const subs = subPoolFrames({ lidar, scan });
    expect(subs).toHaveLength(Math.min(LIVE_POOL_SUB_COUNT, lidar.length));
  });

  it("ölçüm yetersizse dizi boştur", () => {
    expect(subPoolFrames({ lidar: [], scan: [] })).toEqual([]);
    expect(subPoolFrames({ lidar: [1], scan: [2] })).toEqual([]);
  });
});

describe("poolHeldNoteText", () => {
  it("gizli havuzun sebebi tek cümledir (harita + Oynat yolu)", () => {
    expect(poolHeldNoteText()).toBe(LIVE_POOL_HELD_NOTE);
    expect(poolHeldNoteText()).toContain("harita");
    expect(poolHeldNoteText()).toContain("Oynat");
  });
});

describe("LIVE_POOL_MIN_SAMPLES", () => {
  it("tek örnek kutu değildir", () => {
    expect(LIVE_POOL_MIN_SAMPLES).toBeGreaterThanOrEqual(2);
  });
});
