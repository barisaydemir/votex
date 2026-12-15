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
  PROBE_BEAM_ALERT_OPACITY,
  createVirtualProbeGroup,
  updateVirtualProbe,
  createRadarDiskGroup,
  updateRadarSweep,
  clearRadarDisk,
  probeBeamDepthM,
  setProbeBeamDepth,
  gravitySceneVector,
  rotateSceneAzimuth,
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

  it("duruş ÖLÇÜLEN yerçekiminden kurulur: eksen ve işaret ölçümle gelir", () => {
    const probe = createVirtualProbeGroup();
    const led = probe.getObjectByName("probeLed");
    const beam = probe.getObjectByName("probeBeam");
    // Sensör ucunun prob merkezine göre dünya yönü.
    const headDirection = () => {
      probe.updateMatrixWorld(true);
      const head = probe.getObjectByName("probeHead");
      const headPos = head.getWorldPosition(new THREE.Vector3());
      const base = probe.getWorldPosition(new THREE.Vector3());
      return headPos.sub(base).normalize();
    };

    // Cihaz düz tutuluyor (yerçekimi cihaz z ekseninde): sonda dümdüz aşağı.
    updateVirtualProbe(probe, { gravity: [0, 0, 1040], magneticNorm: 20 });
    expect(headDirection().y).toBeCloseTo(-1, 5);
    expect(probe.userData.stance).toEqual({ measured: true, direction: [0, -1, 0] });
    expect(led.material.color.getHex()).toBe(0x3edc8c);

    // Cihaz +x'e eğilirse uç +x'e gider — eski yol bu eksende HİÇ eğmiyordu.
    updateVirtualProbe(probe, { gravity: [1040, 0, 0] });
    expect(headDirection().x).toBeCloseTo(1, 5);

    // Cihaz +y'ye eğilirse uç harita aşağısına (+z) gider — eksen kaymaz.
    updateVirtualProbe(probe, { gravity: [0, 1040, 0] });
    expect(headDirection().z).toBeCloseTo(1, 5);

    // İŞARET ölçümden gelir: ters eğim ters yöne bakar ("ters duruş" kilidi).
    updateVirtualProbe(probe, { gravity: [-1040, 0, 0] });
    expect(headDirection().x).toBeCloseTo(-1, 5);

    // Renk duruştan bağımsız: şiddetli manyetik anomali kırmızı + SOLUK huzme
    // (koni görüntüyü kapatmasın diye üst sınır hâlâ yarının altında).
    updateVirtualProbe(probe, { gravity: [0, 0, 1040], magneticNorm: 450 });
    expect(led.material.color.getHex()).toBe(0xff5c35);
    expect(beam.material.opacity).toBe(PROBE_BEAM_ALERT_OPACITY);
    expect(beam.material.opacity).toBeLessThan(0.3);
  });

  it("yerçekimi sahneye TEK eşlemeyle çevrilir; ölçüm yoksa duruş uydurulmaz", () => {
    // Cihaz x→sahne x · y→sahne z · z→sahne −y.
    expect(gravitySceneVector([0, 0, 1040])).toEqual([0, -1, 0]);
    expect(gravitySceneVector([1040, 0, 0])).toEqual([1, 0, 0]);
    expect(gravitySceneVector([0, 1040, 0])).toEqual([0, 0, 1]);
    const diag = gravitySceneVector([-500, 0, 500]);
    expect(diag[0]).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(diag[1]).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(diag[2]).toBeCloseTo(0, 6);

    // Ölçüm yok/bozuk: yön yok (sıfır uydurulmaz).
    expect(gravitySceneVector(null)).toBeNull();
    expect(gravitySceneVector([0, 0, 0])).toBeNull();
    expect(gravitySceneVector([1, Number.NaN, 0])).toBeNull();
    expect(gravitySceneVector([null, 2, 3])).toBeNull();

    // Eski Euler yolu KAPALI: açı verilse bile duruş yazılmaz, prob düz kalır.
    const probe = createVirtualProbeGroup();
    updateVirtualProbe(probe, { pitchDeg: 90, rollDeg: 45, headingDeg: 90 });
    expect(probe.userData.stance).toEqual({ measured: false, direction: null });
    expect(probe.quaternion.equals(new THREE.Quaternion())).toBe(true);
  });

  it("ba (yaw) ölçüldüyse prob gövdesi o yöne döner — animasyon ile yön oku aynı azimutta", () => {
    const headDirection = (probe) => {
      probe.updateMatrixWorld(true);
      const head = probe.getObjectByName("probeHead");
      const headPos = head.getWorldPosition(new THREE.Vector3());
      const base = probe.getWorldPosition(new THREE.Vector3());
      return headPos.sub(base).normalize();
    };

    // Ba yokken eğim cihaz çerçevesinde kalır (eski davranış korunur).
    const probe = createVirtualProbeGroup();
    updateVirtualProbe(probe, { gravity: [1040, 0, 0] });
    expect(headDirection(probe).x).toBeCloseTo(1, 5);

    // Cihaz 90° dönmüşse aynı eğim haritada +z'ye bakar: model ile ok
    // (0° = +x · 90° = +z) AYNI azimuttadır — operatörün bildirdiği sapma buydu.
    updateVirtualProbe(probe, { gravity: [1040, 0, 0], headingDeg: 90 });
    expect(headDirection(probe).z).toBeCloseTo(1, 5);
    expect(probe.userData.stance.direction).toEqual([0, 0, 1]);

    // 180°: ters yön. Düşey eğim yaw'dan etkilenmez.
    updateVirtualProbe(probe, { gravity: [1040, 0, 0], headingDeg: 180 });
    expect(headDirection(probe).x).toBeCloseTo(-1, 5);
    updateVirtualProbe(probe, { gravity: [0, 0, 1040], headingDeg: 37 });
    const down = headDirection(probe);
    expect(down.x).toBeCloseTo(0, 6);
    expect(down.y).toBeCloseTo(-1, 5);
    expect(down.z).toBeCloseTo(0, 6);

    // Dönüş yardımcısı: harita dili, Y değişmez, ölçüm yoksa AYNEN döner.
    expect(gravitySceneVector([1040, 0, 0], 90)).toEqual([0, 0, 1]);
    expect(gravitySceneVector([0, 1040, 0], 90)).toEqual([-1, 0, 0]);
    expect(rotateSceneAzimuth([1, 2, 0], null)).toEqual([1, 2, 0]);
    expect(rotateSceneAzimuth([1, 2, 0], Number.NaN)).toEqual([1, 2, 0]);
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

  it("baş ÖLÇÜLMEDİYSE (null) tarama çizgisi ve dilim çizilmez — uydurma 0° yok", () => {
    // `headingIndicator` kapısı geçmediyse panel null geçer; eskiden bu 0°'ye
    // düşüp "kuzeydoğu" gibi sahte bir yön çiziyordu.
    const arcs = [];
    const lines = [];
    let lastMove = null;
    const ctx = {
      set fillStyle(_v) {},
      set strokeStyle(_v) {},
      set lineWidth(_v) {},
      clearRect() {},
      beginPath() {},
      closePath() {},
      fill() {},
      stroke() {},
      arc(x, y, r, start, end) { arcs.push({ x, y, r, start, end }); },
      moveTo(x, y) { lastMove = { x, y }; },
      lineTo(x, y) { lines.push({ x, y, from: lastMove }); lastMove = { x, y }; },
    };
    const canvas = { width: 512, height: 512, style: {}, getContext: () => ctx };
    const radar = createRadarDiskGroup({ radiusM: 4 });
    radar.userData.canvas = canvas;

    updateRadarSweep(radar, { headingDeg: null, magneticNorm: 350 });

    expect(radar.userData.lastHeadingDeg).toBeNull();
    expect(radar.userData.sectors.every((value) => value === 0)).toBe(true);
    // Çapraz eksenler de `lineTo` kullanır: ayıran şey MERKEZDEN çıkan çizgidir
    // (tarama ışını merkezden başlar, eksenler kenardan).
    const centre = { x: 256, y: 256 };
    const fromCentre = lines.filter(
      (line) => line.from && Math.hypot(line.from.x - centre.x, line.from.y - centre.y) < 1e-6,
    );
    expect(fromCentre).toHaveLength(0);
    // Yalnız arka plan/halka yayları: tam yarıçaplı DAR açı yayı (dilim) yok.
    const maxR = Math.max(...arcs.map((a) => a.r));
    expect(arcs.some((a) => a.r === maxR && a.end - a.start < 0.2)).toBe(false);

    // Baş gelince aynı disk yine çizer: çizim yolu bozulmadı.
    updateRadarSweep(radar, { headingDeg: 45, magneticNorm: 350 });
    expect(radar.userData.lastHeadingDeg).toBe(45);
    expect(radar.userData.sectors[9]).toBe(350);
  });

  it("AÇI DİLİ TEK: tarama çizgisi ve boyanan dilim AYNI tarafa düşer (0° sağ · 90° aşağı)", () => {
    // Kural çizimin kendisinden ölçülür: sahte 2B bağlam `arc` ve `lineTo`
    // uçlarını toplar (probeRadarView testinde formül ikinci kez yazılmaz).
    const stubCanvas = (size) => {
      const arcs = [];
      const lines = [];
      let lastMove = null;
      const ctx = {
        arcs,
        lines,
        set fillStyle(_v) {},
        set strokeStyle(_v) {},
        set lineWidth(_v) {},
        clearRect() {},
        beginPath() {},
        closePath() {},
        fill() {},
        stroke() {},
        arc(x, y, r, start, end) { arcs.push({ x, y, r, start, end }); },
        moveTo(x, y) { lastMove = { x, y }; },
        lineTo(x, y) { lines.push({ x, y, from: lastMove }); lastMove = { x, y }; },
      };
      return { width: size, height: size, style: {}, getContext: () => ctx, __ctx: ctx };
    };

    const size = 512;
    const centre = size / 2;
    const toDeg = (x, y) => (Math.atan2(y - centre, x - centre) * 180) / Math.PI;

    for (const deg of [0, 90, 180, 270]) {
      const canvas = stubCanvas(size);
      const radar = createRadarDiskGroup({ radiusM: 4 });
      radar.userData.canvas = canvas; // çizim aynı fonksiyondan geçer
      updateRadarSweep(radar, { headingDeg: deg, magneticNorm: 300 });

      const ctx = canvas.__ctx;
      const maxR = Math.max(...ctx.arcs.map((a) => a.r));
      // Boyanan dilim: tam yarıçaplı ve DAR yay (arka plan/halkalar 2π'dir).
      const sector = ctx.arcs.find((a) => a.r === maxR && a.end - a.start < 0.2);
      expect(sector, `${deg}° dilimi boyanmadı`).toBeTruthy();
      // Dilim merkezi: yayın orta açısı (vektör değil, doğrudan açı).
      const sectorDeg = (((sector.start + sector.end) / 2) * 180) / Math.PI;

      // Tarama çizgisi: merkezden çıkan son `lineTo` ucu.
      const sweep = ctx.lines[ctx.lines.length - 1];
      expect(sweep).toBeTruthy();
      const sweepDeg = toDeg(sweep.x, sweep.y);

      // (1) Aynı taraf: dilim merkezi ile çizgi yarım dilimden (2,5°) fazla sapmaz.
      const diff = Math.abs((((sweepDeg - sectorDeg) % 360) + 540) % 360 - 180);
      expect(diff, `${deg}°: dilim ${sectorDeg} / çizgi ${sweepDeg}`).toBeLessThan(3);

      // (2) Ve harita dili: tuvalde 0° sağ, 90° AŞAĞI (y aşağı büyür).
      const rad = (deg * Math.PI) / 180;
      expect(Math.cos((sweepDeg * Math.PI) / 180)).toBeCloseTo(Math.cos(rad), 2);
      expect(Math.sin((sweepDeg * Math.PI) / 180)).toBeCloseTo(Math.sin(rad), 2);
    }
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

    updateVirtualProbe(probe, { gravity: [0, 0, 1040], headingDeg: 90, magneticNorm: 450, depthM: 3.5 });
    expect(beam.material.color.getHex()).toBe(0xff5c35);
    expect(shell.material.color.getHex()).toBe(0xff5c35);
    expect(beam.scale.y).toBeCloseTo(3.5 / PROBE_BEAM_BASE_DEPTH_M, 5);

    // Tespit yoksa (depthM null) huzme taban uzunlukta kalır.
    updateVirtualProbe(probe, { magneticNorm: 10, depthM: null });
    expect(probe.userData.beamDepthM).toBe(PROBE_BEAM_BASE_DEPTH_M);
  });
});
