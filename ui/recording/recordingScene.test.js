import { describe, it, expect } from "vitest";
import * as THREE from "three";

// `viewer/scene.invalidate` bir sonraki kareyi ister; başsız testte tarayıcı
// döngüsü yok. Kare isteğini taklit et — çizim kuralı DEĞİŞMEZ.
globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || (() => 0);

import {
  RECORDING_DEPTH_SCALE_NAME,
  RECORDING_DEVICE_FPS,
  RECORDING_DEVICE_NAME,
  RECORDING_GROUP_NAME,
  RECORDING_ROOT_NAME,
  RECORDING_SURFACE_NAME,
  RECORDING_SURFACE_Y,
  REVEAL_DIM_FACTOR,
  clearRecordingStructures,
  depthTickStep,
  drawRecordingDepthScale,
  drawRecordingDevice,
  drawRecordingStructures,
  drawRecordingSurface,
  paintRecordingPlan,
  planScaleBar,
  recordingSurfaceVisible,
  setRecordingSurfaceVisible,
  pauseRecordingDevice,
  planBoundsOf,
  planPointAt,
  structureFrame3D,
  playRecordingDevice,
  recordingDeviceState,
  recordingDepthRangeText,
  recordingDrawText,
  recordingFramePlan,
  revealSpec,
  resetRecordingDevice,
  seekRecordingDevice,
  setRecordingDeviceSpeed,
  stepRecordingDevice,
  stopRecordingDevice,
  stepRecordingDeviceFrame,
} from "./recordingScene.js";
import { DRAWN_VERDICTS, VERDICT_STYLE, styleOf } from "./recordingStyle.js";
import { drawnDetectionsOf, keptDetectionsOf, recordingVerdict } from "./recordingVerdict.js";

const det = (over = {}) => ({
  type: "void",
  x: 0,
  y: -1.2,
  z: 0,
  widthM: 2,
  lengthM: 2.2,
  depth: 1.2,
  depthKnown: true,
  tier: "confirmed",
  confidence: 0.8,
  ...over,
});

/** 2 çiz (tekrar eden aynı ölçü) + 1 aday (tek ve onaylı) + 1 ele (onaysız tek). */
function verdictFixture() {
  const detections = [
    det(),
    det({ x: 3 }),
    det({ x: 20, widthM: 5, lengthM: 5 }),
    det({ x: 40, widthM: 9, lengthM: 9, tier: "noise" }),
  ];
  return { detections, verdict: recordingVerdict({ detections }) };
}

describe("görsel dil — tek kaynak", () => {
  it("üç hüküm de tabloda; yalnız çiz ve aday çizilir", () => {
    expect(Object.keys(VERDICT_STYLE).sort()).toEqual(["candidate", "draw", "drop", "strongest"]);
    expect([...DRAWN_VERDICTS]).toEqual(["draw", "candidate", "strongest"]);
    // En güçlü aday hüküm DEĞİL: aday tabanlı stil + amber vurgu.
    expect(styleOf("strongest").opacity).toBeLessThan(1);
    expect(styleOf("strongest").accent).toBe(0xffc24a);
    expect(styleOf("drop").opacity).toBe(0);
    expect(styleOf("candidate").dashPx.length).toBe(2);
    expect(styleOf("draw").dashPx).toBeNull();
  });
});

describe("recordingScene — çiz + aday sahneye girer, ele girmez", () => {
  it("drawnDetectionsOf adayı ayırır, eleyi hiç döndürmez", () => {
    const { detections, verdict } = verdictFixture();
    const groups = drawnDetectionsOf(detections, verdict);
    expect(groups.draw).toHaveLength(2);
    expect(groups.candidate).toHaveLength(1);
    expect(groups.draw).not.toContain(detections[3]);
    expect(groups.candidate).not.toContain(detections[3]);
    expect(keptDetectionsOf(detections, verdict)).toHaveLength(2);
  });

  it("3B: aday grubu soluk ve kesikli kenarlı, çiz grubu dolu", () => {
    const { detections, verdict } = verdictFixture();
    const scene = new THREE.Scene();
    const out = drawRecordingStructures(drawnDetectionsOf(detections, verdict), { scene });
    expect(out.drawn).toBe(3);
    expect(out.draw).toBe(2);
    expect(out.candidate).toBe(1);

    const group = scene.getObjectByName(RECORDING_GROUP_NAME);
    const candidateGroup = group.getObjectByName("recordingStructures:candidate");
    const drawGroup = group.getObjectByName("recordingStructures:draw");
    expect(candidateGroup).toBeTruthy();
    expect(drawGroup).toBeTruthy();

    const candidateMeshes = [];
    const drawMeshes = [];
    candidateGroup.traverse((o) => { if (o.isMesh) candidateMeshes.push(o); });
    drawGroup.traverse((o) => { if (o.isMesh) drawMeshes.push(o); });
    expect(candidateMeshes.length).toBeGreaterThan(0);
    expect(drawMeshes.length).toBeGreaterThan(0);
    // Aday gövdesi soluk: opaklık çarpanı uygulandı.
    expect(candidateMeshes[0].material.opacity).toBeLessThan(0.5);
    expect(drawMeshes[0].material.opacity).toBeGreaterThan(0.5);
    // Aday kenarı KESİKLİ: LineDashedMaterial taşıyan LineSegments var.
    const dashed = [];
    candidateGroup.traverse((o) => { if (o.isLineSegments && o.material?.isLineDashedMaterial) dashed.push(o); });
    expect(dashed.length).toBeGreaterThan(0);
    expect(dashed[0].material.dashSize).toBe(VERDICT_STYLE.candidate.edgeDashM[0]);
  });

  it("en güçlü aday ayrı grupta vurgulanır, aday listesinden çıkar", () => {
    const detections = [
      det({ x: 0, widthM: 2, lengthM: 2.2, score: 0.4 }),
      det({ x: 6, widthM: 4, lengthM: 4.4, score: 0.9 }),
    ];
    const verdict = recordingVerdict({ detections });
    const groups = drawnDetectionsOf(detections, verdict);
    // Aday kalır (hüküm değişmedi); yalnız çizim grubu ayrıldı.
    expect(verdict.counts.candidate).toBe(2);
    expect(groups.candidate).toHaveLength(1);
    expect(groups.strongest).toEqual([detections[1]]);

    const scene = new THREE.Scene();
    const out = drawRecordingStructures(groups, { scene });
    expect(out.strongest).toBe(1);
    expect(out.candidate).toBe(1);
    expect(out.drawn).toBe(2);
    const strongestGroup = scene.getObjectByName(RECORDING_GROUP_NAME)
      .getObjectByName("recordingStructures:strongest");
    expect(strongestGroup).toBeTruthy();
    const meshes = [];
    strongestGroup.traverse((o) => { if (o.isMesh) meshes.push(o); });
    expect(meshes.length).toBeGreaterThan(0);
    expect(meshes[0].material.emissiveIntensity).toBe(0.9);
    expect(meshes[0].material.opacity).toBeLessThan(1);
  });

  it("temizlik grubu kaldırır", () => {
    const scene = new THREE.Scene();
    drawRecordingStructures([det()], { scene });
    expect(clearRecordingStructures({ scene })).toBe(true);
    expect(scene.getObjectByName(RECORDING_GROUP_NAME)).toBeUndefined();
  });

  it("boş liste sahneye grup eklemez; sahne yoksa çökmez", () => {
    const scene = new THREE.Scene();
    expect(drawRecordingStructures({ draw: [], candidate: [] }, { scene }).reason).toBe("çizilecek yapı yok");
    expect(scene.getObjectByName(RECORDING_GROUP_NAME)).toBeUndefined();
    expect(drawRecordingStructures([det()], { scene: null }).reason).toBe("sahne yok");
  });
});

describe("recordingScene — 3B yüzey ve cihaz izi", () => {
  const cells = [
    { gx: 0, gy: 0, magnetic: 20 },
    { gx: 1, gy: 0, magnetic: -30 },
    { gx: 1, gy: 1, magnetic: 70 },
  ];

  it("ölçülen hücrelerden yüzey kurulur; gövdeler yüzeyi SİLMEZ", () => {
    const scene = new THREE.Scene();
    const out = drawRecordingSurface(cells, { frame: { widthM: 4, lengthM: 2 }, gridRes: 2, scene });
    expect(out.drawn).toBe(1);
    expect(out.cells).toBe(3);
    expect(scene.getObjectByName(RECORDING_ROOT_NAME)).toBeTruthy();
    expect(scene.getObjectByName(RECORDING_SURFACE_NAME)).toBeTruthy();

    drawRecordingStructures([det()], { scene });
    expect(scene.getObjectByName(RECORDING_SURFACE_NAME)).toBeTruthy();
    expect(scene.getObjectByName(RECORDING_GROUP_NAME)).toBeTruthy();

    expect(clearRecordingStructures({ scene })).toBe(true);
    expect(scene.getObjectByName(RECORDING_ROOT_NAME)).toBeUndefined();
  });

  it("yüzey hücresi yoksa grup eklemez", () => {
    const scene = new THREE.Scene();
    const out = drawRecordingSurface([], { frame: { widthM: 4, lengthM: 2 }, scene });
    expect(out.drawn).toBe(0);
    expect(scene.getObjectByName(RECORDING_ROOT_NAME)).toBeUndefined();
  });

  it("cihaz izi yol + üretim probunu kurar; iz yoksa grup eklemez", () => {
    const scene = new THREE.Scene();
    const out = drawRecordingDevice([{ x: 0, z: 0 }, { x: 3, z: 1 }], { scene });
    expect(out.drawn).toBe(true);
    expect(out.points).toBe(2);
    expect(out.lengthM).toBeGreaterThan(0);
    const device = scene.getObjectByName(RECORDING_DEVICE_NAME);
    expect(device?.getObjectByName("recordingDevicePath")).toBeTruthy();
    expect(device?.getObjectByName("liveVirtualProbe")).toBeTruthy();

    expect(drawRecordingDevice([{ x: 1, z: 1 }], { scene }).drawn).toBe(false);
    expect(scene.getObjectByName(RECORDING_DEVICE_NAME)).toBeUndefined();
  });

  // Kare döngüsünü testin eline ver: animasyon 60 Hz'de kare kare koşar.
  function fakeFrames() {
    const queue = [];
    const real = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => {
      queue.push(cb);
      return queue.length;
    };
    return {
      step(now) {
        const batch = queue.splice(0);
        for (const cb of batch) cb(now);
        return batch.length;
      },
      get pending() { return queue.length; },
      restore() { globalThis.requestAnimationFrame = real; },
    };
  }

  it("animasyon 30 fps'ten hızlı sahneyi yeniden çizmez", () => {
    const frames = fakeFrames();
    const scene = new THREE.Scene();
    try {
      // Yavaş prob: 60 karede bir tur bile bitmez, yalnız kare kapısı ölçülür.
      drawRecordingDevice([{ x: 0, z: 0 }, { x: 100, z: 0 }], { scene, speedMps: 0.1 });
      const probe = scene.getObjectByName(RECORDING_DEVICE_NAME)
        .getObjectByName("liveVirtualProbe");
      const positions = new Set();
      // Gerçek ekran ritmi ~16,7 ms (60 Hz).
      for (let i = 0; i < 60; i += 1) {
        frames.step(i * 16.7);
        positions.add(probe.position.x.toFixed(5));
      }
      // 1 s'de 60 kare var; sahne en fazla ~30 kez yeniden çizildi.
      expect(positions.size).toBeLessThanOrEqual(RECORDING_DEVICE_FPS + 1);
      expect(positions.size).toBeGreaterThanOrEqual(RECORDING_DEVICE_FPS - 3);
    } finally {
      stopRecordingDevice();
      frames.restore();
    }
  });

  it("oynat probu yürütür, yol sonunda durur; süre izden gelir", () => {
    const frames = fakeFrames();
    const scene = new THREE.Scene();
    try {
      // 3 m · 100 m/s → 0,03 s gösterim; birkaç karede biter (tek geçiş).
      const out = drawRecordingDevice([{ x: 0, z: 0 }, { x: 3, z: 0 }], { scene, speedMps: 100 });
      expect(out.durationS).toBeCloseTo(0.03, 6);
      const probe = scene.getObjectByName(RECORDING_DEVICE_NAME)
        .getObjectByName("liveVirtualProbe");
      let now = 0;
      for (let i = 0; i < 120 && frames.pending > 0; i += 1) {
        now += 1000 / 60;
        frames.step(now);
      }
      // Prob yolun SONUNDA kalır; döngü kapanır ve kare istemez.
      expect(probe.position.x).toBeCloseTo(3, 6);
      expect(recordingDeviceState().playing).toBe(false);
      expect(frames.pending).toBe(0);
    } finally {
      stopRecordingDevice();
      frames.restore();
    }
  });

  it("duraklat konumu korur; geri/ileri sar ve durdur probu taşır", () => {
    const frames = fakeFrames();
    const scene = new THREE.Scene();
    try {
      drawRecordingDevice([{ x: 0, z: 0 }, { x: 10, z: 0 }], { scene, speedMps: 2.4 });
      const probe = scene.getObjectByName(RECORDING_DEVICE_NAME)
        .getObjectByName("liveVirtualProbe");
      let now = 0;
      for (let i = 0; i < 30; i += 1) {
        now += 1000 / 60;
        frames.step(now);
      }
      pauseRecordingDevice();
      const held = probe.position.x;
      expect(held).toBeGreaterThan(0);
      expect(recordingDeviceState().playing).toBe(false);
      // Duraklatılmışken gelen kare probu oynatmaz.
      frames.step(now + 5000);
      expect(probe.position.x).toBeCloseTo(held, 6);
      // +1 gösterim saniyesi = 2,4 m; geri sar aynı noktaya döner.
      stepRecordingDevice(1);
      expect(probe.position.x).toBeCloseTo(held + 2.4, 6);
      stepRecordingDevice(-1);
      expect(probe.position.x).toBeCloseTo(held, 6);
      // Zaman akışında sarma.
      seekRecordingDevice(5);
      expect(probe.position.x).toBeCloseTo(5, 6);
      expect(recordingDeviceState().travelledM).toBe(5);
      // Durdur: izin başına döner.
      resetRecordingDevice();
      expect(probe.position.x).toBeCloseTo(0, 6);
      expect(recordingDeviceState().travelledM).toBe(0);
    } finally {
      stopRecordingDevice();
      frames.restore();
    }
  });

  it("iz yoksa taşıma kapalı; autoplay kapatılabilir", () => {
    const scene = new THREE.Scene();
    expect(drawRecordingDevice([{ x: 1, z: 1 }], { scene }).drawn).toBe(false);
    expect(recordingDeviceState().ready).toBe(false);
    expect(playRecordingDevice()).toBe(false);
    expect(seekRecordingDevice(1)).toBe(false);
    const out = drawRecordingDevice([{ x: 0, z: 0 }, { x: 6, z: 0 }], {
      scene, speedMps: 2, autoplay: false,
    });
    expect(out.durationS).toBe(3);
    expect(recordingDeviceState().ready).toBe(true);
    expect(recordingDeviceState().playing).toBe(false);
    stopRecordingDevice();
  });

  it("satır modelinde saat mesafe oranı değil satır sırasıdır", () => {
    const scene = new THREE.Scene();
    try {
      // Satır oranları 0 · 0,5 · 1; mesafe eşit DEĞİL (1 m + 9 m).
      const track = [
        { x: 0, z: 0, row: 0, rows: 3 },
        { x: 1, z: 0, row: 1, rows: 3 },
        { x: 10, z: 0, row: 2, rows: 3 },
      ];
      drawRecordingDevice(track, { scene, autoplay: false, progressMode: "index" });
      seekRecordingDevice(0);
      expect(recordingDeviceState().progress).toBe(0);
      // 1 m = İKİNCİ nokta → satır oranı 0,5 (mesafe oranı 0,1).
      seekRecordingDevice(1);
      expect(recordingDeviceState().progress).toBeCloseTo(0.5, 6);
      // 5,5 m → ikinci segmentin yarısı → satır oranı 0,75.
      seekRecordingDevice(5.5);
      expect(recordingDeviceState().progress).toBeCloseTo(0.75, 6);
      expect(recordingDeviceState().progressMode).toBe("index");

      // Mesafe modeli AYNI noktada 0,55 der (eski davranış korunur).
      drawRecordingDevice(track, { scene, autoplay: false });
      seekRecordingDevice(5.5);
      expect(recordingDeviceState().progress).toBeCloseTo(0.55, 6);
      expect(recordingDeviceState().progressMode).toBe("distance");
    } finally {
      stopRecordingDevice();
    }
  });

  it("kare adımı düzensiz izde bir SONRAKİ noktaya oturur (düzgün varsayım yok)", () => {
    const scene = new THREE.Scene();
    try {
      // Aralıklar çok düzensiz: 1 m, 0,25 m, 4 m.
      const track = [
        { x: 0, z: 0, row: 0, rows: 4 },
        { x: 1, z: 0, row: 1, rows: 4 },
        { x: 1.25, z: 0, row: 2, rows: 4 },
        { x: 5.25, z: 0, row: 3, rows: 4 },
      ];
      drawRecordingDevice(track, { scene, autoplay: false, progressMode: "index" });
      expect(recordingDeviceState().frameCount).toBe(4);
      expect(recordingDeviceState().frameIndex).toBe(0);
      stepRecordingDeviceFrame(1);
      expect(recordingDeviceState().travelledM).toBeCloseTo(1, 6);
      expect(recordingDeviceState().frameIndex).toBe(1);
      stepRecordingDeviceFrame(1);
      expect(recordingDeviceState().travelledM).toBeCloseTo(1.25, 6);
      expect(recordingDeviceState().frameIndex).toBe(2);
      stepRecordingDeviceFrame(-1);
      expect(recordingDeviceState().travelledM).toBeCloseTo(1, 6);
      expect(recordingDeviceState().frameIndex).toBe(1);
      // Uniform "iz ÷ (satır−1)" olsaydı 5,25/3 = 1,75 m olurdu — noktada değil.
    } finally {
      stopRecordingDevice();
    }
  });

  it("hız çarpanı gösterim süresini böler; adım hızla ölçeklenir", () => {
    const scene = new THREE.Scene();
    try {
      drawRecordingDevice([{ x: 0, z: 0 }, { x: 12, z: 0 }], {
        scene, speedMps: 2.4, autoplay: false,
      });
      expect(recordingDeviceState().durationS).toBe(5);
      expect(setRecordingDeviceSpeed(2)).toBe(2);
      expect(recordingDeviceState().durationS).toBe(2.5);
      // 1 gösterim saniyesi artık 2 × 2,4 m.
      stepRecordingDevice(1);
      expect(recordingDeviceState().travelledM).toBeCloseTo(4.8, 6);
      expect(setRecordingDeviceSpeed(3)).toBe(1);
      expect(recordingDeviceState().speedScale).toBe(1);
    } finally {
      stopRecordingDevice();
      setRecordingDeviceSpeed(1);
    }
  });
});

describe("recordingScene — 2B plan aynı kuraldan", () => {
  it("tuval pikseli plan koordinatına çevrilir (referans seçimi)", () => {
    const bounds = { minX: -2, maxX: 2, minZ: -1, maxZ: 3, widthM: 4, lengthM: 4 };
    const size = { width: 360, height: 240 };
    // Kenar payı 12 px; ölçek = min(336/4, 216/4) = 54 px/birim.
    expect(planPointAt(size, 12, 228, bounds)).toEqual({ x: -2, z: -1 });
    // Plan sol/üstten hizalanır (ortalanmaz): içerik sağ kenarı 12 + 4×54 = 228 px.
    expect(planPointAt(size, 228, 12, bounds)).toEqual({ x: 2, z: 3 });
    expect(planPointAt(size, 120, 120, bounds)).toEqual({ x: 0, z: 1 });
    expect(planPointAt({ width: 0, height: 0 }, 0, 0, bounds)).toBeNull();
  });

  it("sınırlar ölçülen ayak izinden gelir", () => {
    const b = planBoundsOf([det({ x: 0, z: 0, widthM: 2, lengthM: 2 }), det({ x: 4, z: 6, widthM: 2, lengthM: 2 })]);
    expect(b.minX).toBe(-1);
    expect(b.maxX).toBe(5);
    expect(b.minZ).toBe(-1);
    expect(b.maxZ).toBe(7);
  });

  it("aday kesikli konturla, çiz düz konturla çizilir", () => {
    const dashes = [];
    const ctx = {
      clearRect() {},
      fillRect() {},
      strokeRect() {},
      setLineDash(pattern) { dashes.push([...pattern]); },
    };
    const out = paintRecordingPlan({ width: 200, height: 120 }, {
      draw: [det()],
      candidate: [det({ x: 3 })],
    }, { ctx });
    expect(out.drawn).toBe(2);
    expect(out.draw).toBe(1);
    expect(out.candidate).toBe(1);
    // Aday için desenli, sonrasında sıfırlanmış bir setLineDash çağrısı olmalı.
    expect(dashes.some((d) => d.length === 2 && d[0] === VERDICT_STYLE.candidate.dashPx[0])).toBe(true);
    expect(dashes.some((d) => d.length === 0)).toBe(true);
  });

  it("boş listede tuval temizlenir", () => {
    const calls = [];
    const ctx = {
      clearRect: () => calls.push("clear"),
      fillRect: () => calls.push("fill"),
      strokeRect: () => calls.push("stroke"),
    };
    const out = paintRecordingPlan({ width: 200, height: 120 }, { draw: [], candidate: [] }, { ctx });
    expect(out.drawn).toBe(0);
    expect(calls).toEqual(["clear"]);
  });
});

describe("recordingScene — durum cümlesi", () => {
  it("dolu/aday/ele sayılarını yazar", () => {
    expect(recordingDrawText({ drawn: 3, draw: 2, candidate: 1, dropped: 4 }))
      .toBe("3 yapı çizildi · 2 dolu · 1 soluk/kesikli · 4 ele (çizilmedi)");
    expect(recordingDrawText({ drawn: 0, draw: 0, candidate: 0, dropped: 0 }))
      .toBe("0 yapı çizildi · 0 dolu · 0 soluk/kesikli");
  });
});

describe("3B kadraj çerçevesi — derinlik dahil (0.4.658)", () => {
  it("13 m derindeki gövde kamera yarıçapına girer", () => {
    const frame = structureFrame3D([
      { x: 0, z: 0, y: -13.16, widthM: 8, lengthM: 4, heightM: 2 },
      { x: 0.5, z: 1.2, y: -0.5, widthM: 2, lengthM: 1.7, heightM: 1.2 },
    ]);
    expect(frame.radiusM).toBeGreaterThan(6);
    expect(frame.cy).toBeLessThan(-5);
  });

  it("koordinatsız tespit çerçeveye girmez, boş liste null", () => {
    expect(structureFrame3D([])).toBeNull();
    expect(structureFrame3D([{ type: "tunnel" }])).toBeNull();
  });

  it("CİHAZ İZİ kadraja girer: kamera yalnız yapılara oturmaz", () => {
    const structures = [{ x: 0, z: 0, y: -1, widthM: 1, lengthM: 1, heightM: 1 }];
    const track = [{ x: -11, z: -7.5 }, { x: 11, z: 7.5 }];
    const objectsOnly = recordingFramePlan(structures);
    const withDevice = recordingFramePlan(structures, { track });
    expect(objectsOnly.radiusM).toBeLessThan(2);
    expect(withDevice.radiusM).toBeGreaterThan(objectsOnly.radiusM);
    // İzİn iki ucu da kutunun içinde: cihaz ekran dışında kalmaz.
    for (const point of track) {
      expect(point.x).toBeGreaterThanOrEqual(withDevice.cx - withDevice.radiusM);
      expect(point.x).toBeLessThanOrEqual(withDevice.cx + withDevice.radiusM);
      expect(point.z).toBeGreaterThanOrEqual(withDevice.cz - withDevice.radiusM);
      expect(point.z).toBeLessThanOrEqual(withDevice.cz + withDevice.radiusM);
    }
  });
});
describe("kayıt kadrajı — otomatik mi, düğme mi (0.4.659)", () => {
  const one = [{ x: 0.5, z: -1, y: -1.9, widthM: 2, lengthM: 3, heightM: 1.5 }];

  it("varsayılan OTOMATİK: çerçeve ölçülen kutudan gelir", () => {
    const plan = recordingFramePlan(one);
    expect(plan).not.toBeNull();
    expect(plan.radiusM).toBeGreaterThan(0);
    expect(plan.cy).toBeLessThan(0);
  });

  it("anahtar kapalıyken kadraj ÜRETİLMEZ — kamera yerinde kalır", () => {
    expect(recordingFramePlan(one, { autoFrame: false })).toBeNull();
  });

  it("tek seferlik düğme anahtar kapalıyken de kadraj kurar (force yolu `autoFrame: true`)", () => {
    expect(recordingFramePlan(one, { autoFrame: true })).not.toBeNull();
  });

  it("tespit yoksa kadraj yok (uydurma çerçeve yazılmaz)", () => {
    expect(recordingFramePlan([])).toBeNull();
    expect(recordingFramePlan([{ type: "tunnel" }])).toBeNull();
  });
});

describe("gövde işaretleri — yatay halka, tek kesikli kenar, gömülme (0.4.660)", () => {
  it("ayak izi halkası YATAYDIR ve gövdenin tabanına oturur", () => {
    const scene = new THREE.Scene();
    // Eksenden uzak gövde: `lookAt(0, y, 0)` hatası burada dikey halka üretirdi.
    drawRecordingStructures([det({ x: 20, z: 10 })], { scene });
    const rings = [];
    scene.getObjectByName(RECORDING_GROUP_NAME).traverse((o) => {
      if (o.isMesh && o.geometry?.type === "RingGeometry") rings.push(o);
    });
    expect(rings.length).toBe(1);
    expect(rings[0].rotation.x).toBeCloseTo(-Math.PI / 2, 6);
    // Yatay düzlem: dikey kalınlık ≈ 0 (eski hatada halka dikey bir çemberdi).
    const size = new THREE.Box3().setFromObject(rings[0]).getSize(new THREE.Vector3());
    expect(size.y).toBeLessThan(0.01);
    expect(size.x).toBeGreaterThan(0.5);
    expect(rings[0].position.y).toBeLessThan(det().y);
  });

  it("aday tünel gövdesinde TEK kesikli çizgi seti olur", () => {
    const scene = new THREE.Scene();
    drawRecordingStructures({
      draw: [],
      candidate: [det({ type: "tunnel", shape: "tunnel", widthM: 1, lengthM: 2.2 })],
    }, { scene });
    const candidate = scene.getObjectByName(RECORDING_GROUP_NAME)
      .getObjectByName("recordingStructures:candidate");
    const dashed = [];
    candidate.traverse((o) => {
      if (o.isLineSegments && o.material?.isLineDashedMaterial) dashed.push(o);
    });
    expect(dashed.length).toBe(1);
  });

  it("yüzeyin altındaki gövde için düşey kılavuz + yüzey ayak izi çizilir", () => {
    const scene = new THREE.Scene();
    drawRecordingStructures([det({ y: -2, widthM: 2, lengthM: 2 })], { scene });
    const burial = [];
    scene.getObjectByName(RECORDING_GROUP_NAME).traverse((o) => {
      if (o.userData?.burial) burial.push(o);
    });
    expect(burial.length).toBe(2); // düşey çizgiler + yüzeyde ayak izi çerçevesi
    const lines = burial.find((o) => o.isLineSegments);
    const ys = Array.from(lines.geometry.attributes.position.array)
      .filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(RECORDING_SURFACE_Y, 6);
  });

  it("yüzeyin ÜSTÜNDEKİ gövdeye gömülme bağlamı eklenmez", () => {
    const scene = new THREE.Scene();
    drawRecordingStructures([det({ y: 1, heightM: 0.4 })], { scene });
    const burial = [];
    scene.getObjectByName(RECORDING_GROUP_NAME).traverse((o) => {
      if (o.userData?.burial) burial.push(o);
    });
    expect(burial.length).toBe(0);
  });
});

describe("cihaz iziyle eş zamanlı buluntu (0.4.660)", () => {
  it("revealSpec en yakın geçiş mesafesini verir; iz yoksa boş", () => {
    const spec = revealSpec(
      [{ x: 5, z: 0 }, { x: 50, z: 0 }],
      [{ x: 0, z: 0 }, { x: 10, z: 0 }],
    );
    expect(spec[0].atM).toBeCloseTo(5, 6);
    expect(spec[1].atM).toBeCloseTo(10, 6);
    expect(revealSpec([], [{ x: 0, z: 0 }])).toEqual([]);
    expect(revealSpec([{ x: 1, z: 1 }], [])).toEqual([]);
  });

  it("prob geçmeden yapının TÜM parçaları soluk, geçince tam; gizlenmez", () => {
    const scene = new THREE.Scene();
    // Aday + yüzey altı: hem kesikli kenar (LineSegments) hem gömülme
    // kılavuzları (LineSegments + LineLoop) aynı yapıya bağlı.
    drawRecordingStructures(
      { candidate: [det({ tier: "candidate", x: 5, z: 0, y: -2, widthM: 2, lengthM: 2.2 })] },
      { scene },
    );
    const bucket = scene.getObjectByName(RECORDING_GROUP_NAME)
      .getObjectByName("recordingStructures:candidate");
    const structure = bucket.children.find((child) => child.userData?.drawn);
    const body = [];
    const dashed = [];
    structure.traverse((node) => {
      if (node.isMesh) body.push(node);
      if (node.isLineSegments && node.material?.isLineDashedMaterial) dashed.push(node);
    });
    const burial = bucket.children.filter((node) => node.userData?.burial);
    expect(body.length).toBeGreaterThan(0);
    expect(dashed.length).toBe(1); // kesikli kenar gövdenin içinde
    expect(burial.length).toBe(2); // düşey kılavuz + yüzey ayak izi çerçevesi
    const base = {
      body: body[0].material.opacity,
      dashed: dashed[0].material.opacity,
      burial: burial.map((node) => node.material.opacity),
    };
    drawRecordingDevice([{ x: 0, z: 0 }, { x: 10, z: 0 }], { scene, autoplay: false });
    try {
      seekRecordingDevice(0);
      expect(body[0].material.opacity).toBeCloseTo(base.body * REVEAL_DIM_FACTOR, 6);
      expect(dashed[0].material.opacity).toBeCloseTo(base.dashed * REVEAL_DIM_FACTOR, 6);
      burial.forEach((node, i) => {
        expect(node.material.opacity).toBeCloseTo(base.burial[i] * REVEAL_DIM_FACTOR, 6);
        expect(node.material.opacity).toBeGreaterThan(0);
      });
      seekRecordingDevice(5);
      expect(body[0].material.opacity).toBeCloseTo(base.body, 6);
      expect(dashed[0].material.opacity).toBeCloseTo(base.dashed, 6);
      burial.forEach((node, i) => {
        expect(node.material.opacity).toBeCloseTo(base.burial[i], 6);
      });
      resetRecordingDevice();
      expect(dashed[0].material.opacity).toBeCloseTo(base.dashed * REVEAL_DIM_FACTOR, 6);
      expect(burial[0].material.opacity).toBeCloseTo(base.burial[0] * REVEAL_DIM_FACTOR, 6);
    } finally {
      stopRecordingDevice();
    }
  });
});

describe("hüküm stili — paylaşılan malzeme (0.4.661)", () => {
  it("bir gövdenin paylaşılan malzemesi mesh başına değil TEK kez çarpılır", () => {
    const bodyOf = (groups) => {
      const scene = new THREE.Scene();
      drawRecordingStructures(groups, { scene });
      const bucket = scene.getObjectByName(RECORDING_GROUP_NAME).children[0];
      const structure = bucket.children.find((child) => child.userData?.drawn);
      const meshes = [];
      structure.traverse((node) => { if (node.isMesh) meshes.push(node); });
      return meshes[0];
    };
    const drawn = bodyOf([det()]);
    const strongest = bodyOf({ strongest: [det()] });
    // Gövde 9 mesh'te AYNI malzemeyi paylaşır; eski kod 0,55'i 9 kez
    // uyguluyordu (0,95 → ≈0,004) ve en güçlü aday görünmüyordu.
    expect(strongest.material.opacity).toBeCloseTo(drawn.material.opacity * 0.55, 6);
    expect(strongest.material.opacity).toBeGreaterThan(0.4);
  });
});

describe("derinlik aralığı ipucu (0.4.660)", () => {
  it("ölçülen y merkezlerinden aralık yazar, ölçü yoksa boş", () => {
    expect(recordingDepthRangeText([{ y: -2.8 }, { y: -1.01 }], { unit: "birim" }))
      .toBe("tespit derinliği -2,80 … -1,01 birim (merkez)");
    expect(recordingDepthRangeText([{ y: -2 }])).toBe("tespit derinliği -2,00 (merkez)");
    expect(recordingDepthRangeText([])).toBe("");
  });
});

describe("reveal çizim anında uygulanır + geçilen sayaç (0.4.662)", () => {
  it("ilk kare soluk doğar (transport adımı beklemez), sayaç 0/N", () => {
    const scene = new THREE.Scene();
    drawRecordingStructures([det({ x: 5, z: 0 }), det({ x: 12, z: 0 })], { scene });
    const bucket = scene.getObjectByName(RECORDING_GROUP_NAME).children[0];
    const structure = bucket.children.find((child) => child.userData?.drawn);
    let body = null;
    structure.traverse((node) => { if (!body && node.isMesh) body = node; });
    const base = body.material.opacity;
    drawRecordingDevice([{ x: 0, z: 0 }, { x: 20, z: 0 }], { scene, autoplay: false });
    try {
      // Çizimden sonra hiçbir taşıma çağrısı YOK: solukluk çizim anında kuruldu.
      expect(body.material.opacity).toBeCloseTo(base * REVEAL_DIM_FACTOR, 6);
      expect(recordingDeviceState().revealed).toBe(0);
      expect(recordingDeviceState().structures).toBe(2);
      seekRecordingDevice(6);
      expect(recordingDeviceState().revealed).toBe(1);
      expect(body.material.opacity).toBeCloseTo(base, 6);
      seekRecordingDevice(20);
      expect(recordingDeviceState().revealed).toBe(2);
    } finally {
      stopRecordingDevice();
    }
  });
});

describe("yüzey anahtarı + kapsama iskeleti (0.4.663)", () => {
  const cells = [
    { gx: 0, gy: 0, magnetic: 20 },
    { gx: 1, gy: 0, magnetic: -30 },
    { gx: 1, gy: 1, magnetic: 70 },
  ];

  it("yüzey gizlenir, yeni yüzey tercihle doğar; gövdeler kalır", () => {
    const scene = new THREE.Scene();
    drawRecordingStructures([det()], { scene });
    try {
      drawRecordingSurface(cells, { frame: { widthM: 4, lengthM: 2 }, gridRes: 2, scene });
      expect(setRecordingSurfaceVisible(false, { scene })).toBe(false);
      expect(recordingSurfaceVisible()).toBe(false);
      expect(scene.getObjectByName(RECORDING_SURFACE_NAME).visible).toBe(false);
      // Yeni analiz: yüzey yine kapalı doğar, gövde çizimi etkilenmez.
      drawRecordingSurface(cells, { frame: { widthM: 4, lengthM: 2 }, gridRes: 2, scene });
      expect(scene.getObjectByName(RECORDING_SURFACE_NAME).visible).toBe(false);
      expect(scene.getObjectByName(RECORDING_GROUP_NAME)).toBeTruthy();
    } finally {
      setRecordingSurfaceVisible(true, { scene });
    }
  });

  it("kapsama N/M sayılır; boş hücrenin yalnız KENARI çizilir", () => {
    const scene = new THREE.Scene();
    const out = drawRecordingSurface(cells, {
      frame: { widthM: 4, lengthM: 2 }, gridRes: 2, scene,
    });
    expect(out.measured).toBe(3);
    expect(out.total).toBe(4);
    expect(out.coverage).toBeCloseTo(0.75, 6);
    expect(out.emptySkeleton).toBe(true);
    const mesh = scene.getObjectByName(RECORDING_SURFACE_NAME);
    const skeleton = mesh.getObjectByName("recordingSurfaceEmptyCells");
    expect(skeleton).toBeTruthy();
    // 1 boş hücre = 4 kenar = 8 köşe; dolgu (dörtgen) eklenmedi.
    expect(skeleton.geometry.attributes.position.count).toBe(8);
    expect(mesh.geometry.index.count).toBeGreaterThan(0);
  });

  it("boş hücre yoksa iskelet çizilmez", () => {
    const scene = new THREE.Scene();
    const full = [
      { gx: 0, gy: 0, magnetic: 1 },
      { gx: 1, gy: 0, magnetic: 2 },
      { gx: 0, gy: 1, magnetic: 3 },
      { gx: 1, gy: 1, magnetic: 4 },
    ];
    const out = drawRecordingSurface(full, { frame: { widthM: 4, lengthM: 2 }, gridRes: 2, scene });
    expect(out.coverage).toBe(1);
    expect(out.emptySkeleton).toBe(false);
    expect(scene.getObjectByName(RECORDING_SURFACE_NAME)
      .getObjectByName("recordingSurfaceEmptyCells")).toBeUndefined();
  });
});

describe("derinlik cetveli + 2B ölçek çubuğu (0.4.664)", () => {
  it("cetvel en derin ÖLÇÜLEN y'ye iner; çentik aralığı gösterimdir", () => {
    const scene = new THREE.Scene();
    const out = drawRecordingDepthScale([
      { x: 0, z: 0, y: -3, widthM: 2, lengthM: 2 },
      { x: 2, z: 0, y: -1, widthM: 2, lengthM: 2 },
    ], { scene, unit: "m" });
    expect(out.drawn).toBe(true);
    expect(out.depthM).toBe(3);
    expect(out.tickM).toBe(0.5);
    const gauge = scene.getObjectByName(RECORDING_DEPTH_SCALE_NAME);
    expect(gauge).toBeTruthy();
    const ys = Array.from(gauge.geometry.attributes.position.array)
      .filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(-3, 6);
    expect(Math.max(...ys)).toBeCloseTo(0, 6);
    // Yüzeyin üstünde tespit varsa cetvel YOK (uydurma derinlik çizilmez).
    expect(drawRecordingDepthScale([{ x: 0, z: 0, y: 1 }], { scene }).drawn).toBe(false);
    expect(scene.getObjectByName(RECORDING_DEPTH_SCALE_NAME)).toBeUndefined();
  });

  it("çentik aralığı 2–10 çentik üretir", () => {
    expect(depthTickStep(0.2)).toBe(0.5);
    expect(depthTickStep(3)).toBe(0.5);
    expect(depthTickStep(12)).toBe(2);
    expect(depthTickStep(0)).toBe(1);
  });

  it("ölçek çubuğu okunur birim seçer; birim çağırandan gelir", () => {
    expect(planScaleBar({ scale: 54, unit: "m" }))
      .toEqual({ length: 1, px: 54, label: "1 m" });
    expect(planScaleBar({ scale: 54 }).label).toBe("1 birim");
    expect(planScaleBar({ scale: 0 })).toBeNull();
  });

  it("plan çubuğu tuvalin içine çizilir (birim yazılı)", () => {
    const texts = [];
    const ctx = {
      clearRect() {},
      fillRect() {},
      strokeRect() {},
      setLineDash() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      fillText(text) { texts.push(text); },
    };
    paintRecordingPlan({ width: 200, height: 120 }, { draw: [det()] }, { ctx, unit: "m" });
    expect(texts).toEqual(["1 m"]);
  });
});
