import { describe, expect, it } from "vitest";
import { rescaleSurfacePlan, resolvePlanScale } from "./planRescale.js";

function makeSurface(overrides = {}) {
  return {
    gridW: 192,
    gridH: 154,
    mapWidthM: 24,
    mapSizeM: 24,
    mapDepthM: 24 * (154 / 192),
    depthRangeM: 15,
    renderWidthUnits: 24,
    renderDepthUnits: 24 * (154 / 192),
    renderDepthUnitsRange: 15,
    metricScaleCalibrated: true,
    depthScaleCalibrated: true,
    _computedMapW: 24,
    _computedMapD: 19.25,
    structures: {
      chambers: [
        {
          kind: "room",
          cx: 0.4,
          cy: 0.6,
          rx: 0.1,
          ry: 0.08,
          widthM: 4.8,
          lengthM: 3.1,
          heightM: 1.4,
          topFromSurfaceM: 0.5,
          bottomFromSurfaceM: 1.9,
          depthEstimateM: 0.9,
          outline: [[0.1, 0.2], [0.3, 0.4]],
        },
      ],
      tunnels: [
        {
          x0: 0.1,
          y0: 0.2,
          x1: 0.8,
          y1: 0.9,
          widthM: 1.6,
          floorFromSurfaceM: 2.2,
          crownFromSurfaceM: 0.7,
          heightM: 1.5,
        },
      ],
      metals: [
        {
          cx: 0.5,
          cy: 0.5,
          widthM: 2.4,
          lengthM: 1.9,
          sizeM: 1.1,
          spreadM: 2.8,
          depthFromSurfaceM: 1.2,
        },
      ],
      waters: [
        { cx: 0.3, cy: 0.7, widthM: 6, lengthM: 3, areaM2: 18, depthFromSurfaceM: 2 },
      ],
    },
    ...overrides,
  };
}

describe("resolvePlanScale", () => {
  it("boş girdi → 24 m ve grid oranı (0.4.188 varsayılanı)", () => {
    const p = resolvePlanScale(makeSurface(), 0, 0);
    expect(p.nextW).toBe(24);
    expect(p.nextD).toBeCloseTo(24 * (154 / 192), 5);
  });

  it("açık değerler uygulanır, çarpanlar doğru hesaplanır", () => {
    const p = resolvePlanScale(makeSurface(), 48, 30);
    expect(p.nextW).toBe(48);
    expect(p.nextD).toBe(30);
    expect(p.fw).toBeCloseTo(2, 5);
    expect(p.fd).toBeCloseTo(30 / (24 * (154 / 192)), 5);
  });

  it("mapWidthM 0 (kalibre-olmayan arşiv) → null, dokunulmaz", () => {
    expect(resolvePlanScale(makeSurface({ mapWidthM: 0, mapSizeM: 0 }), 40, 20)).toBeNull();
  });

  it("yüzey yok → null", () => {
    expect(resolvePlanScale(null, 40, 20)).toBeNull();
  });
});

describe("rescaleSurfacePlan", () => {
  it("plan başlığı güncellenir, dikey aralık ve bayraklar değişmez", () => {
    const src = makeSurface();
    const out = rescaleSurfacePlan(src, 48, 30);
    expect(out).not.toBeNull();
    expect(out.mapWidthM).toBe(48);
    expect(out.mapSizeM).toBe(48);
    expect(out.mapDepthM).toBe(30);
    expect(out.renderWidthUnits).toBe(48);
    expect(out.renderDepthUnits).toBe(30);
    expect(out.depthRangeM).toBe(15);
    expect(out.renderDepthUnitsRange).toBe(15);
    expect(out.metricScaleCalibrated).toBe(true);
    expect(out.depthScaleCalibrated).toBe(true);
    expect(out._computedMapW).toBeUndefined();
    expect(out._computedMapD).toBeUndefined();
    // girdi yüzey mutasyona uğramaz
    expect(src.mapWidthM).toBe(24);
    expect(src.structures.chambers[0].widthM).toBe(4.8);
  });

  it("yapı plan ölçüleri eksen çarpanlarıyla ölçeklenir, dikey/dokunulmaz alanlar korunur", () => {
    const out = rescaleSurfacePlan(makeSurface(), 48, 30); // fw=2, fd=30/19.25
    const fd = 30 / (24 * (154 / 192));
    const g = Math.sqrt(2 * fd);

    const c = out.structures.chambers[0];
    expect(c.widthM).toBeCloseTo(4.8 * 2, 5);
    expect(c.lengthM).toBeCloseTo(3.1 * fd, 5);
    // normalize + dikey değişmez
    expect(c.cx).toBe(0.4);
    expect(c.rx).toBe(0.1);
    expect(c.outline).toEqual([[0.1, 0.2], [0.3, 0.4]]);
    expect(c.heightM).toBe(1.4);
    expect(c.topFromSurfaceM).toBe(0.5);
    expect(c.bottomFromSurfaceM).toBe(1.9);
    expect(c.depthEstimateM).toBe(0.9);

    const t = out.structures.tunnels[0];
    expect(t.widthM).toBeCloseTo(1.6 * g, 5);
    expect(t.x0).toBe(0.1);
    expect(t.y1).toBe(0.9);
    expect(t.floorFromSurfaceM).toBe(2.2);
    expect(t.crownFromSurfaceM).toBe(0.7);

    const m = out.structures.metals[0];
    expect(m.widthM).toBeCloseTo(2.4 * 2, 5);
    expect(m.lengthM).toBeCloseTo(1.9 * fd, 5);
    expect(m.sizeM).toBeCloseTo(1.1 * g, 5);
    expect(m.spreadM).toBeCloseTo(2.8 * g, 5);
    expect(m.depthFromSurfaceM).toBe(1.2);

    const w = out.structures.waters[0];
    expect(w.widthM).toBeCloseTo(6 * 2, 5);
    expect(w.lengthM).toBeCloseTo(3 * fd, 5);
    expect(w.areaM2).toBeCloseTo(18 * 2 * fd, 5);
    expect(w.depthFromSurfaceM).toBe(2);
  });

  it("aynı değerler → null (idempotent)", () => {
    const src = makeSurface();
    const p = resolvePlanScale(src, 0, 0);
    expect(rescaleSurfacePlan(src, p.nextW, p.nextD)).toBeNull();
    expect(rescaleSurfacePlan(src, 24, 24 * (154 / 192))).toBeNull();
  });

  it("snake_case (eski arşiv) alanlar da güncellenir", () => {
    const legacy = makeSurface({
      map_width_m: 24,
      map_size_m: 24,
      map_depth_m: 19.25,
      structures: {
        chambers: [{ kind: "room", width_m: 4, length_m: 2, cx: 0.5, cy: 0.5 }],
        tunnels: [],
        metals: [],
        waters: [],
      },
    });
    delete legacy.mapWidthM;
    delete legacy.mapSizeM;
    delete legacy.mapDepthM;
    const out = rescaleSurfacePlan(legacy, 48, null);
    expect(out.mapWidthM).toBe(48);
    expect(out.map_width_m).toBe(48);
    expect(out.structures.chambers[0].width_m).toBeCloseTo(8, 5);
    expect(out.structures.chambers[0].widthM).toBeCloseTo(8, 5);
    expect(out.structures.chambers[0].cx).toBe(0.5);
  });

  it("geçersiz girdiler güvenli: NaN/eksik girdi 24/oraya düşer, yüzey oradaysa null", () => {
    // Zaten varsayılan ölçekteki yüzeye geçersiz girdi → değişiklik yok → null
    expect(rescaleSurfacePlan(makeSurface(), NaN, -5)).toBeNull();

    const wide = makeSurface({
      mapWidthM: 48,
      mapSizeM: 48,
      mapDepthM: 40,
      renderWidthUnits: 48,
      renderDepthUnits: 40,
    });
    const out = rescaleSurfacePlan(wide, NaN, -5);
    expect(out).not.toBeNull();
    expect(out.mapWidthM).toBe(24);
    expect(out.mapDepthM).toBeCloseTo(24 * (154 / 192), 5);
    // yapı ölçekleri geri düşüş çarpanıyla ölçeklenir (48 → 24)
    expect(out.structures.chambers[0].widthM).toBeCloseTo(4.8 * 0.5, 5);
  });
});
