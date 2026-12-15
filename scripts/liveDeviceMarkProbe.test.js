/**
 * liveDeviceMarkProbe.test.js — cihaz tek temsil ölçümünün SAF parçaları.
 *
 * Sonda gerçek tarayıcı ister (CDP + WebGL); burada yalnız karar ve veri
 * hazırlama kilitlenir: sıralama (son ölçüm noktası), hükümler (tek cihaz,
 * kökende çivili değil, ölçümle hareket etti) ve yanlış durumlarda KIRMIZI.
 */
import { describe, it, expect } from "vitest";
import {
  DEVICE_PHASE_LAST,
  deviceMarkVerdicts,
  gridScanPoints,
  withLastPoint,
} from "./liveDeviceMarkProbe.mjs";

const phase = ({ x, z }, overrides = {}) => ({
  counts: { mark: 1, probe: 1, radar: 1 },
  visible: { mark: true, probe: true, radar: true },
  markHasDeviceLabel: true,
  markChildren: ["liveLastPointBall", "liveLastPointLabel"],
  originChildren: ["liveGround", "liveFrameOutline"],
  viewModePressed: "true",
  cameraMatchesPose: true,
  deviceScreen: { x: 300 + x * 40, y: 400 + z * 40 },
  originScreen: { x: 300, y: 400 },
  radarRings: [1, 2, 3, 4].map((radiusM) => ({
    type: "Line",
    radiusM,
    center: { x: 300 + x * 40, y: 400 + z * 40 },
    radiusPx: radiusM * 8,
  })),
  world: {
    mark: { x, y: 0, z },
    probe: { x, y: 1.15, z },
    radar: { x, y: -0.01, z },
  },
  ...overrides,
});

const shots = {
  A: { stage: "reports/canli-sinyal/fazA-kadraj.png", close: "reports/canli-sinyal/fazA-yakin.png", bytes: { stage: 50000, close: 40000 }, stageHash: "aaaa1111:50000" },
  B: { stage: "reports/canli-sinyal/fazB-kadraj.png", close: "reports/canli-sinyal/fazB-yakin.png", bytes: { stage: 52000, close: 41000 }, stageHash: "bbbb2222:52000" },
};

const names = (checks) => checks.map((c) => c.name);
const failed = (checks) => checks.filter((c) => !c.ok).map((c) => c.name);

describe("withLastPoint — son ölçüm noktası", () => {
  it("istenen noktayı dizinin SONUNA taşır (kopya üretmeden çoğaltmaz)", () => {
    const base = gridScanPoints();
    const out = withLastPoint(base, DEVICE_PHASE_LAST.A);
    expect(out).toHaveLength(base.length);
    expect(out[out.length - 1]).toMatchObject({ x: 0.5, y: 0.5 });
    const seen = new Set(out.map((p) => `${p.x}|${p.y}`));
    expect(seen.size).toBe(base.length);
  });

  it("`drop` iç noktayı çıkarır — fazlar arasında nokta SAYISI değişir", () => {
    const base = gridScanPoints();
    const a = withLastPoint(base, DEVICE_PHASE_LAST.A, { drop: { x: 6, y: 3 } });
    const b = withLastPoint(base, DEVICE_PHASE_LAST.B);
    expect(a.length).toBe(base.length - 1);
    expect(b.length).toBe(base.length);
    expect(a.some((p) => p.x === 6 && p.y === 3)).toBe(false);
    expect(b[b.length - 1]).toMatchObject({ x: 9.5, y: 4.5 });
  });
});

describe("deviceMarkVerdicts — tek cihaz ve hareket", () => {
  it("doğru ölçümde GEÇER (14 kontrol)", () => {
    const checks = deviceMarkVerdicts({
      phaseA: phase({ x: -5.5, z: -2.5 }),
      phaseB: phase({ x: 3.5, z: 1.5 }),
      shots,
    });
    expect(failed(checks)).toEqual([]);
    expect(checks).toHaveLength(19);
  });

  it("prob/radar KÖKENDE kalırsa KIRMIZI (0.4.795 öncesi kusur)", () => {
    const a = phase({ x: -5.5, z: -2.5 });
    a.world.probe = { x: 0, y: 1.15, z: 0 };
    a.world.radar = { x: 0, y: -0.01, z: 0 };
    a.originChildren = ["liveGround", "liveVirtualProbe", "liveRadarDisk"];
    const checks = deviceMarkVerdicts({ phaseA: a, phaseB: phase({ x: 3.5, z: 1.5 }), shots });
    expect(failed(checks)).toEqual(expect.arrayContaining([
      "FAZ A · top + prob + radar AYNI noktada (x/z)",
      "FAZ A · kökende çivilenmiş cihaz nesnesi YOK",
    ]));
  });

  it("ikinci bir prob/radar varsa KIRMIZI (iki cihaz)", () => {
    const a = phase({ x: -5.5, z: -2.5 });
    a.counts = { mark: 1, probe: 2, radar: 1 };
    const checks = deviceMarkVerdicts({ phaseA: a, phaseB: phase({ x: 3.5, z: 1.5 }), shots });
    expect(names(checks)).toContain("FAZ A · sahnede TEK cihaz (top 1 · prob 1 · radar 1)");
    expect(failed(checks)).toContain("FAZ A · sahnede TEK cihaz (top 1 · prob 1 · radar 1)");
  });

  it("cihaz ölçüm noktasıyla HAREKET ETMEZSE KIRMIZI", () => {
    const checks = deviceMarkVerdicts({
      phaseA: phase({ x: -5.5, z: -2.5 }),
      phaseB: phase({ x: -5.5, z: -2.5 }),
      shots,
    });
    expect(failed(checks)).toContain("CİHAZ ölçüm noktasıyla HAREKET ETTİ (Δx ≈ 9 m · Δz ≈ 4 m)");
    expect(failed(checks)).toContain("CİHAZ eski noktada KALMADI (A ≠ B)");
  });

  it("radar halkaları kökende çizilirse KIRMIZI (ikinci cihaz izlenimi)", () => {
    const a = phase({ x: -5.5, z: -2.5 });
    a.radarRings = a.radarRings.map((ring) => ({ ...ring, center: { x: 300, y: 400 } }));
    const checks = deviceMarkVerdicts({ phaseA: a, phaseB: phase({ x: 3.5, z: 1.5 }), shots });
    expect(failed(checks)).toContain("FAZ A · radar halkaları CİHAZIN merkezinde (kökende değil)");
  });

  it("sabit pozda cihaz ekranda yer değiştirmediyse KIRMIZI", () => {
    const a = phase({ x: -5.5, z: -2.5 });
    const b = phase({ x: 3.5, z: 1.5 });
    b.deviceScreen = a.deviceScreen;
    const checks = deviceMarkVerdicts({ phaseA: a, phaseB: b, shots });
    expect(failed(checks)).toContain("CİHAZ EKRANDA YER DEĞİŞTİRDİ (aynı kamerada piksel farkı)");
  });

  it("kamera sabit pozda değilse KIRMIZI (kareler karşılaştırılamaz)", () => {
    const b = phase({ x: 3.5, z: 1.5 });
    b.cameraMatchesPose = false;
    const checks = deviceMarkVerdicts({ phaseA: phase({ x: -5.5, z: -2.5 }), phaseB: b, shots });
    expect(failed(checks)).toContain("KAMERA SABİT POZDA — iki kare karşılaştırılabilir (kadraj uçuşu kareyi kaydırmadı)");
  });

  it("iki fazın pikselleri AYNIysa KIRMIZI (kare kanıtı yok)", () => {
    const checks = deviceMarkVerdicts({
      phaseA: phase({ x: -5.5, z: -2.5 }),
      phaseB: phase({ x: 3.5, z: 1.5 }),
      shots: { A: shots.A, B: { ...shots.B, stageHash: shots.A.stageHash } },
    });
    expect(failed(checks)).toContain("GERÇEK RENDER: iki fazın pikselleri FARKLI (cihaz gerçekten yer değiştirdi)");
  });
});
