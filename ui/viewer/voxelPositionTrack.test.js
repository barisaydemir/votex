import { describe, expect, it } from "vitest";
import {
  POSITION_TRACK_MAX_POINTS,
  POSITION_TRACK_SURFACE_Y,
  buildVoxelPositionTrack,
} from "./voxelPositionTrack.js";

describe("buildVoxelPositionTrack — konum izi 3B sahne düzlemine", () => {
  it("manyetik x/y izini X/Z'ye taşır; derinlik UYDURMAZ", () => {
    const out = buildVoxelPositionTrack({
      ok: true,
      mode: "magnetic-steps",
      position: { x: 4, y: 3 },
      points: [
        { x: 0, y: 0, step: 0 },
        { x: 2.5, y: 1.5, step: 1 },
        { x: 4, y: 3, step: 2 },
      ],
    });
    expect(out.ok).toBe(true);
    expect(out.count).toBe(3);
    expect(out.static).toBe(false);
    expect(out.points.map((p) => [p.x, p.z])).toEqual([[0, 0], [2.5, 1.5], [4, 3]]);
    // 2B konumun z'si yoktur: tüm iz aynı yüzey yüksekliğinde, sabit.
    expect(out.points.every((p) => p.y === POSITION_TRACK_SURFACE_Y)).toBe(true);
    expect(out.marker).toEqual({ x: 4, y: POSITION_TRACK_SURFACE_Y, z: 3 });
  });

  it("çıpa çözümü tek mutlak konumdur: iz yoksa da imleç vardır", () => {
    const out = buildVoxelPositionTrack({
      ok: true,
      mode: "anchor-trilateration",
      position: { x: -2.25, y: 1.75 },
      points: [],
    });
    expect(out.ok).toBe(true);
    expect(out.static).toBe(true);
    expect(out.count).toBe(0);
    expect(out.marker.x).toBe(-2.25);
    expect(out.marker.z).toBe(1.75);
  });

  it("konum yoksa veya koordinat okunamıyorsa katman çizmez", () => {
    expect(buildVoxelPositionTrack(null).ok).toBe(false);
    expect(buildVoxelPositionTrack({ ok: false, reason: "adım yok" }).reason).toContain("konum yok");
    const bad = buildVoxelPositionTrack({
      ok: true,
      points: [{ x: "x", y: 2 }, { x: 1, y: null }],
      position: null,
    });
    expect(bad.ok).toBe(false);
    expect(bad.reason).toContain("okunamadı");
  });

  it("bozuk noktaları atlar; konum yoksa son geçerli iz noktası imleç olur", () => {
    const out = buildVoxelPositionTrack({
      ok: true,
      points: [{ x: 0, y: 0 }, { x: "yok", y: 9 }, { x: 3, y: 4 }],
      position: null,
    });
    expect(out.ok).toBe(true);
    expect(out.count).toBe(2);
    expect(out.marker).toEqual({ x: 3, y: POSITION_TRACK_SURFACE_Y, z: 4 });
  });

  it("çok uzun izde son parçayı tutar (bellek sınırı)", () => {
    const points = Array.from({ length: POSITION_TRACK_MAX_POINTS + 50 }, (_, i) => ({
      x: i,
      y: i,
    }));
    const out = buildVoxelPositionTrack({ ok: true, points, position: { x: 9999, y: 9999 } });
    expect(out.points).toHaveLength(POSITION_TRACK_MAX_POINTS);
    expect(out.points[0].x).toBe(50);
    expect(out.marker.x).toBe(9999);
  });
});
