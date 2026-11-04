import { describe, it, expect, beforeEach } from "vitest";
import * as THREE from "three";
import {
  VIRTUAL_PROBE_NAME,
  RADAR_DISK_NAME,
  PROBE_VIEW_MODES,
  PROBE_BEAM_BASE_DEPTH_M,
  PROBE_BEAM_MAX_DEPTH_M,
  PROBE_BEAM_MIN_DEPTH_M,
  PROBE_BEAM_SHELL_OPACITY,
  createVirtualProbeGroup,
  updateVirtualProbe,
  createRadarDiskGroup,
  updateRadarSweep,
  clearRadarDisk,
  probeBeamDepthM,
  setProbeBeamDepth,
} from "../probeRadarView.js";

describe("probeRadarView", () => {
  it("3B Sanal Prob grubu beklenen parçalarla oluşturulur", () => {
    const probe = createVirtualProbeGroup();
    expect(probe).toBeInstanceOf(THREE.Group);
    expect(probe.name).toBe(VIRTUAL_PROBE_NAME);
    expect(probe.getObjectByName("probeShaft")).toBeDefined();
    expect(probe.getObjectByName("probeGrip")).toBeDefined();
    expect(probe.getObjectByName("probeHead")).toBeDefined();
    expect(probe.getObjectByName("probeLed")).toBeDefined();
    expect(probe.getObjectByName("probeBeam")).toBeDefined();
  });

  it("updateVirtualProbe açıyı ve anomali LED rengini günceller", () => {
    const probe = createVirtualProbeGroup();
    const led = probe.getObjectByName("probeLed");
    const beam = probe.getObjectByName("probeBeam");

    // 1. Normal manyetik (küçük değer)
    updateVirtualProbe(probe, {
      pitchDeg: 30,
      rollDeg: 15,
      headingDeg: 90,
      magneticNorm: 20,
    });
    expect(probe.rotation.x).toBeCloseTo((30 * Math.PI) / 180, 2);
    expect(probe.rotation.y).toBeCloseTo((-90 * Math.PI) / 180, 2);
    expect(led.material.color.getHex()).toBe(0x3edc8c);

    // 2. Şiddetli manyetik anomali (300+)
    updateVirtualProbe(probe, {
      pitchDeg: 45,
      rollDeg: 0,
      headingDeg: 180,
      magneticNorm: 450,
    });
    expect(led.material.color.getHex()).toBe(0xff5c35); // Kırmızı
    expect(beam.material.opacity).toBe(0.65);
  });

  it("createRadarDiskGroup zemin diskini ve halkalarını kurar", () => {
    const radar = createRadarDiskGroup({ radiusM: 4 });
    expect(radar).toBeInstanceOf(THREE.Group);
    expect(radar.name).toBe(RADAR_DISK_NAME);
    expect(radar.getObjectByName("radarDiskMesh")).toBeDefined();
    expect(radar.getObjectByName("radarRingsGroup")).toBeDefined();
    expect(radar.userData.sectors.length).toBe(72);
  });

  it("updateRadarSweep açı dilimini manyetik değerle günceller", () => {
    const radar = createRadarDiskGroup({ radiusM: 4 });
    updateRadarSweep(radar, { headingDeg: 45, magneticNorm: 350 });

    expect(radar.userData.lastHeadingDeg).toBe(45);
    // 45 derece 72 dilimin 9. dilimine denk gelir (45 / 360 * 72 = 9)
    expect(radar.userData.sectors[9]).toBe(350);

    // clearRadarDisk sıfırlar
    clearRadarDisk(radar);
    expect(radar.userData.sectors[9]).toBe(0);
    expect(radar.userData.lastHeadingDeg).toBe(0);
  });

  it("PROBE_VIEW_MODES sabitleri tanımlıdır", () => {
    expect(PROBE_VIEW_MODES.GRID).toBe("grid");
    expect(PROBE_VIEW_MODES.PROBE_RADAR).toBe("probe_radar");
  });

  it("tarama huzmesi IZGARA ve ŞEFFAF kabuk olarak kurulur (altı görünür)", () => {
    const probe = createVirtualProbeGroup();
    const beam = probe.getObjectByName("probeBeam");
    const shell = probe.getObjectByName("probeBeamShell");

    expect(beam.material.wireframe).toBe(true);
    expect(beam.material.transparent).toBe(true);
    expect(beam.material.depthWrite).toBe(false);
    expect(beam.material.opacity).toBeLessThan(0.4);
    // Kabuk neredeyse görünmez: hacim okunur, altındaki yapı kapanmaz.
    expect(shell.material.opacity).toBeLessThanOrEqual(PROBE_BEAM_SHELL_OPACITY + 1e-9);
    expect(shell.material.depthWrite).toBe(false);
    // Huzme tespit yokken taban uzunluktadır.
    expect(probe.userData.beamDepthM).toBe(PROBE_BEAM_BASE_DEPTH_M);
  });

  it("huzme yapının bulunduğu sınıra kadar uzar; sınır yoksa tabana döner", () => {
    const probe = createVirtualProbeGroup();
    const beam = probe.getObjectByName("probeBeam");
    const shell = probe.getObjectByName("probeBeamShell");

    expect(setProbeBeamDepth(probe, 6)).toBeCloseTo(6, 5);
    expect(probe.userData.beamDepthM).toBeCloseTo(6, 5);
    expect(beam.scale.y).toBeCloseTo(6 / PROBE_BEAM_BASE_DEPTH_M, 5);
    expect(beam.scale.x).toBeCloseTo(beam.scale.y, 5);
    expect(shell.scale.y).toBeCloseTo(beam.scale.y, 5);

    // Sınır kalkınca taban uzunluğa döner (eski sınır sahada asılı kalmaz).
    setProbeBeamDepth(probe, null);
    expect(probe.userData.beamDepthM).toBe(PROBE_BEAM_BASE_DEPTH_M);
    expect(beam.scale.y).toBeCloseTo(1, 5);
  });

  it("sınır EN DERİN tespitten okunur; ölçüm yoksa null (uydurma derinlik yok)", () => {
    expect(probeBeamDepthM()).toBeNull();
    expect(probeBeamDepthM([])).toBeNull();
    expect(probeBeamDepthM([{ y: 0 }, { y: Number.NaN }, null])).toBeNull();

    const detections = [
      { type: "metal", y: -1.4 },
      { type: "chamber", y: -5.3 },
      { type: "tunnel", y: -2.8 },
    ];
    expect(probeBeamDepthM(detections)).toBeCloseTo(5.3, 5);
    // Ölçülen derinlik alanı varsa o okunur (metre).
    expect(probeBeamDepthM([{ y: -1, depthM: 4.2 }])).toBeCloseTo(4.2, 5);
    // Sınırlar: çok sığ/çok derin değerler kırpılır.
    expect(probeBeamDepthM([{ y: -0.01 }])).toBe(PROBE_BEAM_MIN_DEPTH_M);
    expect(probeBeamDepthM([{ y: -400 }])).toBe(PROBE_BEAM_MAX_DEPTH_M);
  });

  it("updateVirtualProbe huzmeyi verilen sınırla büyütür ve rengini taşır", () => {
    const probe = createVirtualProbeGroup();
    const beam = probe.getObjectByName("probeBeam");
    const shell = probe.getObjectByName("probeBeamShell");

    updateVirtualProbe(probe, { pitchDeg: 0, headingDeg: 90, magneticNorm: 450, depthM: 3.5 });
    expect(beam.material.color.getHex()).toBe(0xff5c35);
    expect(shell.material.color.getHex()).toBe(0xff5c35);
    expect(beam.scale.y).toBeCloseTo(3.5 / PROBE_BEAM_BASE_DEPTH_M, 5);

    // Tespit yoksa (depthM null) huzme taban uzunlukta kalır.
    updateVirtualProbe(probe, { magneticNorm: 10, depthM: null });
    expect(probe.userData.beamDepthM).toBe(PROBE_BEAM_BASE_DEPTH_M);
  });
});
