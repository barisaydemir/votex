import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  FRAME_OUTLINE_NAME,
  LIVE_LAST_MARK_NAME,
  LIVE_LOW_FIELD_NAME,
  LIVE_POOL_NAME,
  LIVE_SCENE_NAME,
  LIVE_STRUCTURES_NAME,
  LIVE_SURFACE_NAME,
  LIVE_VECTOR_EDGES_NAME,
  LIVE_PLAN,
  PROBE_VIEW_MODES,
  RADAR_DISK_NAME,
  VIRTUAL_PROBE_NAME,
  PROBE_ROLE_LABEL_NAME,
  PROBE_ROLE_LABEL_TEXT,
  applyLiveFraming,
  cellToScenePoint,
  clearLivePool,
  clearLiveScene,
  clearLiveStructureFocus,
  clearLiveStructures,
  facingStatusText,
  focusLiveStructure,
  focusLiveStructures,
  frameLiveScene,
  liveFraming,
  livePoolGroup,
  liveSceneGroup,
  liveStructuresGroup,
  showLivePool,
  showLiveStructures,
  updateLiveScene,
} from "../liveScene.js";
import { PROBE_BEAM_BASE_DEPTH_M, PROBE_HOLD_HEIGHT_M, RADAR_DISK_LIFT_M } from "../probeRadarView.js";
import { LIVE_LEADERS_NAME } from "../structureLeader.js";
import { poolFrameFromDeviceAxes, subPoolFrames } from "../livePool.js";
import { VIEW_DIRECTION, contentBoxForWorld, contentFraming } from "../../hybrid/viewFit.js";
import { SIDE_VIEW_ELEVATION_DEG } from "../liveViewAngle.js";
import { ANOMALY_SIGN_COLORS, STRUCTURE_COLORS, nominalHeightFor } from "../../hybrid/structureMeshes.js";
import { GREEN_SURFACE_OPACITY, SURFACE_PALETTE_GREEN } from "../../hybrid/gridRender.js";
import { WORLD_HYBRID } from "../../app/worldLayers.js";
import {
  clearHybridStage,
  expectBoxInsideFraming,
  installDomStubs,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

/** gx/gy → hücre (görüntü/dataGrid sözleşmesi: merkez (gx+0.5)/res). */
const cell = (gx, gy, res, magnetic = 120) => ({
  gx,
  gy,
  x: (gx + 0.5) / res,
  y: (gy + 0.5) / res,
  magnetic,
  nT: magnetic,
});

const frame = { widthM: 20, lengthM: 10 };

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("updateLiveScene", () => {
  it("sahne yoksa hiçbir şey kurmaz", () => {
    const out = updateLiveScene(null, { cells: [cell(0, 0, 2)] });
    expect(out.group).toBeNull();
    expect(out.surface).toBeNull();
  });

  it("vektör kenar segmentlerini yüzeyin ÜSTÜNDE mavi çizgi katmanı yapar", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, {
      cells: [cell(0, 0, 2), cell(1, 1, 2)],
      frame,
      gridRes: 2,
      edgeSegments: [
        { x1: 0.1, y1: 0.1, x2: 0.1, y2: 0.6 },
        { x1: 0.4, y1: 0.2, x2: 0.9, y2: 0.2 },
      ],
    });
    const lines = out.group.getObjectByName(LIVE_VECTOR_EDGES_NAME);
    expect(lines).toBeTruthy();
    expect(lines.isLineSegments).toBe(true);
    expect(lines.renderOrder).toBe(12);
    expect(lines.material.depthTest).toBe(false);
    expect(lines.geometry.attributes.position.count).toBe(4);
  });

  it("grubu HİBRİT dünyasına kurar (öteki sekmelerde dünya görünürlüğü kapatır)", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, { cells: [cell(0, 0, 2), cell(1, 1, 2)], frame, gridRes: 2 });
    expect(out.group.name).toBe(LIVE_SCENE_NAME);
    expect(out.group.userData.votexLayer).toBe(WORLD_HYBRID);
    expect(scene.getObjectByName(LIVE_SCENE_NAME)).toBe(out.group);
    expect(liveSceneGroup(scene)).toBe(out.group);
  });

  it("hücreler kendi gx/gy konumuna yerleşir, delik hücre düz kalır", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, { cells: [cell(2, 1, 4)], frame, gridRes: 4 });
    const pos = out.surface.geometry.attributes.position.array;
    const res = 4;
    const index = 1 * res + 2;
    expect(pos[index * 3]).toBeCloseTo((2.5 / res - 0.5) * frame.widthM);
    expect(pos[index * 3 + 2]).toBeCloseTo((1.5 / res - 0.5) * frame.lengthM);
    // Ölçüm olmayan hücre düzdür (delik) — komşu vertex yüksekliği 0.
    expect(pos[(1 * res + 1) * 3 + 1]).toBeCloseTo(0);
    expect(out.surface.name).toBe(LIVE_SURFACE_NAME);
  });

  it("nokta eklendikçe yüzey BÜYÜR ve tek yüzey kalır (kamera kıpırdamaz)", () => {
    const { scene, camera } = makeHybridStage();
    const before = camera.position.clone();
    updateLiveScene(scene, { cells: [cell(0, 0, 4)], frame, gridRes: 4 });
    const first = scene.getObjectByName(LIVE_SURFACE_NAME);
    const second = updateLiveScene(scene, {
      cells: [cell(0, 0, 4), cell(1, 0, 4), cell(2, 0, 4)],
      frame,
      gridRes: 4,
    });
    expect(second.cells).toBe(3);
    expect(scene.getObjectByName(LIVE_SURFACE_NAME)).not.toBe(first);
    const surfaces = second.group.children.filter((c) => c.name === LIVE_SURFACE_NAME);
    expect(surfaces).toHaveLength(1);
    // Eski geometri bırakılmaz (sızıntı yok).
    expect(first.geometry.attributes.position.array.length).toBe(4 * 4 * 3);
    expect(camera.position.equals(before)).toBe(true);
  });

  it("radar kipinde yüzey kurulmaz ama düşük alan MAVİ katmanı görünür", () => {
    const { scene } = makeHybridStage();
    const lowColor = [0.18, 0.48, 1];
    const out = updateLiveScene(scene, {
      cells: [cell(0, 0, 2, 50), cell(1, 0, 2, 300)],
      frame,
      gridRes: 2,
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
      lowThreshold: 100,
      lowColor,
    });
    expect(out.surface).toBeNull();
    const overlay = out.group.getObjectByName(LIVE_LOW_FIELD_NAME);
    expect(overlay).toBeTruthy();
    expect(overlay.userData.lowFieldOverlay).toMatchObject({ cells: 1, threshold: 100 });
    // Klasik şeride dönünce yüzey mavi hücreleri kendi içinde taşır; ayrı katman kalkar.
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2, 50), cell(1, 0, 2, 300)],
      frame,
      gridRes: 2,
      viewMode: PROBE_VIEW_MODES.GRID,
      lowThreshold: 100,
      lowColor,
    });
    expect(out.group.getObjectByName(LIVE_LOW_FIELD_NAME)).toBeUndefined();
  });

  it("yüzey YEŞİL ve YARI SAYDAM kurulur; derinlik yazmaz (gövdeler altta görünür)", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, { cells: [cell(0, 0, 2), cell(1, 1, 2, 160)], frame, gridRes: 2 });
    const mat = out.surface.material;
    // Operatör isteği: yeşil + yarı saydam + altındaki yapılar görünür.
    expect(mat.opacity).toBe(GREEN_SURFACE_OPACITY);
    expect(mat.opacity).toBeLessThan(0.7);
    expect(mat.depthWrite).toBe(false);
    expect(out.surface.userData.surfaceView.palette).toBe(SURFACE_PALETTE_GREEN);
    // Renk hâlâ ÖLÇÜLENDEN: dolu hücrelerde yeşil kanalı kırmızı/maviden
    // baskın (delik hücre \"veri yok\" rengini korur — uydurma yeşil yok).
    const colors = out.surface.geometry.attributes.color.array;
    for (const vertex of [0, 3]) {
      const v = vertex * 3;
      expect(colors[v + 1]).toBeGreaterThan(colors[v]);
      expect(colors[v + 1]).toBeGreaterThan(colors[v + 2]);
    }
  });

  it("hücre yoksa yüzey kurmaz (uydurma düzlem yok)", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, { cells: [], frame });
    expect(out.surface).toBeNull();
    expect(scene.getObjectByName(LIVE_SCENE_NAME)).not.toBeNull();
    expect(out.group.getObjectByName("liveGround")).toBeTruthy();
  });

  it("çerçeve değişince zemin plakası yeni ölçüyle kurulur", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame: { widthM: 20, lengthM: 10 } });
    const out = updateLiveScene(scene, { cells: [], frame: { widthM: 8, lengthM: 8 } });
    const planes = out.group.children.filter((c) => c.name === "liveGround");
    expect(planes).toHaveLength(1);
    const geo = planes[0].geometry;
    geo.computeBoundingBox();
    expect(geo.boundingBox.max.x - geo.boundingBox.min.x).toBeCloseTo(8);
  });

  it("RADAR kipinde de güncel konum işareti görünür (bana göre nerede)", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, {
      cells: [cell(0, 0, 4)],
      frame,
      gridRes: 4,
      lastCell: { x: 0.25, y: 0.75 },
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
    });
    const mark = out.group.getObjectByName(LIVE_LAST_MARK_NAME);
    const expected = cellToScenePoint({ x: 0.25, y: 0.75 }, frame);
    expect(mark.visible).toBe(true);
    expect(mark.position.x).toBeCloseTo(expected.x);
    expect(mark.position.z).toBeCloseTo(expected.z);
    // Ölçüm yoksa radar kipinde de işaret gizlenir (uydurma nokta çizilmez).
    updateLiveScene(scene, { cells: [], frame, viewMode: PROBE_VIEW_MODES.PROBE_RADAR });
    expect(mark.visible).toBe(false);
  });

  it("ölçülen alanın sınırı çizilir ve çerçeve değişince tek çizgi kalır", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, { cells: [], frame: { widthM: 20, lengthM: 10 } });
    const outlines = out.group.children.filter((c) => c.name === FRAME_OUTLINE_NAME);
    expect(outlines).toHaveLength(1);
    outlines[0].geometry.computeBoundingBox();
    const box = outlines[0].geometry.boundingBox;
    expect(box.max.x - box.min.x).toBeCloseTo(20);
    expect(box.max.z - box.min.z).toBeCloseTo(10);
    // Çerçeve büyüyünce eski çizgi sahada kalmaz (ikinci sınır yok).
    const grown = updateLiveScene(scene, { cells: [], frame: { widthM: 30, lengthM: 12 } });
    const grownOutlines = grown.group.children.filter((c) => c.name === FRAME_OUTLINE_NAME);
    expect(grownOutlines).toHaveLength(1);
    grownOutlines[0].geometry.computeBoundingBox();
    expect(grownOutlines[0].geometry.boundingBox.max.x - grownOutlines[0].geometry.boundingBox.min.x).toBeCloseTo(30);
  });

  it("güncel konum işareti ölçüm noktasına konur, ölçüm yoksa gizlenir", () => {
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, {
      cells: [cell(0, 0, 4)],
      frame,
      gridRes: 4,
      lastCell: { x: 0.25, y: 0.75 },
    });
    const mark = out.group.getObjectByName(LIVE_LAST_MARK_NAME);
    const expected = cellToScenePoint({ x: 0.25, y: 0.75 }, frame);
    expect(mark.visible).toBe(true);
    expect(mark.position.x).toBeCloseTo(expected.x);
    expect(mark.position.z).toBeCloseTo(expected.z);
    // Ölçüm yoksa işaret gizlenir — konumu korunur, uydurma nokta çizilmez.
    updateLiveScene(scene, { cells: [], frame });
    expect(mark.visible).toBe(false);
  });
});

describe("cellToScenePoint", () => {
  it("hücre merkezini çerçeveye göre sahne konumuna çevirir", () => {
    expect(cellToScenePoint({ x: 0.5, y: 0.5 }, { widthM: 20, lengthM: 10 })).toEqual({ x: 0, z: 0 });
    const p = cellToScenePoint({ x: 1, y: 0 }, { widthM: 20, lengthM: 10 });
    expect(p.x).toBeCloseTo(10);
    expect(p.z).toBeCloseTo(-5);
    expect(cellToScenePoint({ x: "yok", y: 0 }, frame)).toBeNull();
  });
});

describe("LIVE_PLAN (açılış YAN görünüm; plan yalnız AZİMUTU seçer)", () => {
  const pitchOf = (d) => (Math.asin(d.y / Math.hypot(d.x, d.y, d.z)) * 180) / Math.PI;
  const W = 12.39;
  const L = 14.67;

  /** Sahneyi kurup plan kadrajını hesapla; ölçüm kameranın KENDİSİNDEN yapılır. */
  const planFor = ({ width, height, w = W, l = L }) => {
    const { scene, camera, controls } = makeHybridStage({ width, height });
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2), cell(1, 1, 2)],
      frame: { widthM: w, lengthM: l },
      gridRes: 2,
    });
    const framing = liveFraming(scene, camera, null);
    expect(applyLiveFraming(scene, camera, controls, framing)).toBe(true);
    const xs = [];
    const ys = [];
    for (const x of [-w / 2, w / 2]) {
      for (const z of [-l / 2, l / 2]) {
        const v = new THREE.Vector3(x, -0.02, z).project(camera);
        xs.push(v.x);
        ys.push(v.y);
      }
    }
    const box = contentBoxForWorld(scene, WORLD_HYBRID);
    return {
      framing,
      scene,
      camera,
      pitch: pitchOf(camera.position.clone().sub(controls.target)),
      fillX: (Math.max(...xs) - Math.min(...xs)) / 2,
      fillY: (Math.max(...ys) - Math.min(...ys)) / 2,
      worst: Math.max(...[...xs, ...ys].map(Math.abs)),
      box,
    };
  };

  it("azimut adayları uygulama varsayılanı + haritanın KENDİ eksenleri; açı YAN ön ayarından", () => {
    expect(LIVE_PLAN.azimuths[0]).toEqual({ x: VIEW_DIRECTION.x, z: VIEW_DIRECTION.z });
    expect(LIVE_PLAN.azimuths).toEqual(expect.arrayContaining([{ x: 1, z: 0 }, { x: 0, z: 1 }]));
    expect(LIVE_PLAN.targetFill).toBeGreaterThanOrEqual(0.75);
    // Açılış açısı "Yan" ön ayarıdır — tek kaynak `liveViewAngle.LIVE_VIEW_ANGLES`.
    expect(LIVE_PLAN.elevationDeg).toBe(SIDE_VIEW_ELEVATION_DEG);
    expect(LIVE_PLAN.elevationDeg).toBe(22);
  });

  it("açılış YAN görünüm: yükseliş 22° SABİT, içerik ekranda, doluluk ÖLÇÜLÜ", () => {
    const real = planFor({ width: 513, height: 363 });
    expect(real.pitch).toBeCloseTo(LIVE_PLAN.elevationDeg, 1);
    expect(real.framing.planFixedElevation).toBe(true);
    // Hedef %75 bu açıda tutmaz ama SABİT yükselişte hedef bir ÖLÇÜT DEĞİLDİR:
    // kalıcı "hedef altı" iddiası kurulmaz, yalnız ÖLÇÜLEN doluluk taşınır.
    expect(real.framing.planReached).toBe(false);
    expect(real.framing.planFillShort).toBeNull();
    // Ölçü gerçek projeksiyondan (uydurma doluluk yok) ve içerik taşmıyor.
    expect(real.framing.fill.height).toBeCloseTo(real.fillY, 6);
    expect(real.worst).toBeLessThanOrEqual(1);
    expectBoxInsideFraming(real.box, real.camera, "canlı içerik kadraj içinde");
  });

  it("tuvalin oranı değişse de AÇI sabit kalır (22°); mesafe ölçüye uyar", () => {
    const wide = planFor({ width: 800, height: 444 }); // aspect 1,80
    const square = planFor({ width: 700, height: 700 }); // aspect 1,00
    const tall = planFor({ width: 800, height: 1000 }); // aspect 0,80
    for (const [name, shot] of [["geniş", wide], ["kare", square], ["dikey", tall]]) {
      expect(shot.pitch, name).toBeCloseTo(LIVE_PLAN.elevationDeg, 1);
      expect(shot.worst, name).toBeLessThanOrEqual(1);
    }
    const distances = [wide.framing.distance, square.framing.distance, tall.framing.distance];
    expect(new Set(distances.map((d) => d.toFixed(3))).size).toBe(3);
  });

  it("AZİMUT ÖLÇÜLEN yatay doluluğa göre seçilir: en geniş izdüşüm kazanır", () => {
    const square = planFor({ width: 513, height: 363, w: 16, l: 16 });
    const framing = square.framing;
    // Her aday TEK başına ölçülür (aynı sahne, aynı açı) — seçim tahmin değil.
    const candidates = LIVE_PLAN.azimuths.map((a) =>
      contentFraming({
        camera: square.camera,
        root: square.scene,
        world: WORLD_HYBRID,
        perPart: true,
        plan: { azimuths: [a], elevationDeg: LIVE_PLAN.elevationDeg },
      }),
    );
    expect(candidates).toHaveLength(3);
    for (const c of candidates) expect(c.fitted).toBe(true);
    const best = candidates.reduce((m, c) => (c.fill.width > m.fill.width ? c : m));
    expect(framing.fill.width).toBeCloseTo(best.fill.width, 6);
    expect(framing.azimuth).toEqual(best.azimuth);
    // Eksene hizalı adaylar bu karede daha dar izdüşüm verir: seçim yan bantları
    // GERÇEKTEN azaltıyor (sabit "hep aynı yön" varsayımı değil).
    const axisAligned = candidates.filter((c) => Math.abs(c.azimuth.x * c.azimuth.z) < 1e-9);
    expect(axisAligned.length).toBeGreaterThan(0);
    for (const alt of axisAligned) {
      expect(framing.fill.width).toBeGreaterThan(alt.fill.width);
    }
    expect(square.fillX).toBeGreaterThan(0.65);
  });

  it("SABİTLENMİŞ yön aynen kullanılır (harita dönmez), doluluk ÖLÇÜLÜR", () => {
    const { scene, camera } = makeHybridStage({ width: 513, height: 363 });
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2), cell(1, 1, 2)],
      frame: { widthM: 16, lengthM: 16 },
      gridRes: 2,
    });
    const free = liveFraming(scene, camera, null);
    const pinned = liveFraming(scene, camera, null, { pinnedAzimuth: { x: 1, z: 0 } });
    expect(pinned.planPinned).toBe(true);
    expect(pinned.azimuth).toEqual({ x: 1, z: 0 });
    expect(pinned.elevationDeg).toBeCloseTo(LIVE_PLAN.elevationDeg, 6);
    // 22°'de %75 tutmaz ama sabit yön YİNE kullanılır (harita dönmez); ölçülen
    // doluluk taşınır ve satır yalnız sayıyı yazar — "döndü/altı" iddiası yok.
    expect(pinned.planPin).toBeNull();
    expect(pinned.planFillShort).toBeNull();
    expect(pinned.fill.height).toBeGreaterThan(0);
    // Serbest seçim daha geniş izdüşümü bulur; sabit yön onu EZER (dönme yok).
    expect(free.azimuth).not.toEqual(pinned.azimuth);
    expect(pinned.fill.width).toBeLessThan(free.fill.width);
  });

  it("uzun haritada YATAY doluluk artar (açı yine 22°)", () => {
    const square = planFor({ width: 513, height: 363, w: 16, l: 16 });
    const elongated = planFor({ width: 513, height: 363, w: 40, l: 8 });
    expect(elongated.framing.elevationDeg).toBeCloseTo(square.framing.elevationDeg, 6);
    expect(elongated.framing.fill.width).toBeGreaterThan(square.framing.fill.width);
  });

  it("hedefe ulaşılamıyorsa reached:false + ÖLÇÜLEN doluluk (uydurma yok)", () => {
    // Aşırı dik tuval (aspect 0,4): 22°'de dikey doluluk hedefin çok altında.
    const extreme = planFor({ width: 800, height: 2000 });
    expect(extreme.pitch).toBeCloseTo(LIVE_PLAN.elevationDeg, 1);
    expect(extreme.framing.planReached).toBe(false);
    expect(extreme.framing.fill.height).toBeLessThan(0.75);
    expect(extreme.framing.fill.height).toBeGreaterThan(0);
    // Ölçü = gerçek projeksiyon (uydurma doluluk yok).
    expect(extreme.fillY).toBeCloseTo(extreme.framing.fill.height, 6);
  });
});

describe("frameLiveScene", () => {
  it("çizilen canlı içeriği kadraja sığdırır", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    updateLiveScene(scene, {
      cells: Array.from({ length: 16 }, (_, i) => cell(i % 4, Math.floor(i / 4), 4)),
      frame,
      gridRes: 4,
    });
    const result = frameLiveScene(scene, camera, controls);
    expect(result.fitted).toBe(true);
    const box = contentBoxForWorld(scene, WORLD_HYBRID);
    expect(box.isEmpty()).toBe(false);
    expectBoxInsideFraming(box, camera, "canlı içerik kadraj içinde");
    // Kamera haritanın üstünden bakar (içerik merkezi hedeflenir).
    expect(camera.position.y).toBeGreaterThan(0);
    expect(controls.target.y).toBeLessThan(camera.position.y);
  });

  it("çizilen içerik yoksa kamera kıpırdamaz", () => {
    const { scene, camera } = makeHybridStage();
    const before = camera.position.clone();
    const result = frameLiveScene(scene, camera, null);
    expect(result.fitted).toBe(false);
    expect(result.reason).toBeTruthy();
    expect(camera.position.equals(before)).toBe(true);
  });
});

describe("clearLiveScene", () => {
  it("grubu kaldırır, ikinci çağrı false döner", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    expect(clearLiveScene(scene)).toBe(true);
    expect(scene.getObjectByName(LIVE_SCENE_NAME)).toBeUndefined();
    expect(clearLiveScene(scene)).toBe(false);
    expect(clearLiveScene(null)).toBe(false);
  });

  it("temizlik GEO'yu bırakır, MATERYALİ BIRAKMAZ (gölgelendirici programı yaşasın)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    showLiveStructures(scene, [
      { type: "chamber", shape: "tombRoom", x: 0, y: -2, z: 0, widthM: 2.4, lengthM: 2.0 },
    ]);
    let geometries = 0;
    let materials = 0;
    liveSceneGroup(scene).traverse((part) => {
      if (part.geometry?.dispose) {
        const inner = part.geometry.dispose.bind(part.geometry);
        part.geometry.dispose = () => { geometries += 1; inner(); };
      }
      const list = Array.isArray(part.material) ? part.material : part.material ? [part.material] : [];
      for (const mat of list) {
        const inner = mat.dispose?.bind(mat);
        if (inner) mat.dispose = () => { materials += 1; inner(); };
      }
    });
    clearLiveScene(scene);
    // GEO bırakılır (GPU belleği), MATERYAL BIRAKILMAZ: `mat.dispose()` three'de
    // programı da siler ve canlı sahne her girişte yeniden kurulduğu için 11
    // gölgelendirici HER GİRİŞTE yeniden derleniyordu (ölçüldü: sıcak girişte tek
    // kare 937–968 ms) — bu test o kapıyı kilitler.
    expect(geometries).toBeGreaterThan(0);
    expect(materials).toBe(0);
  });

  it("analiz gövdeleri de canlı sahneyle birlikte gider (yarım kalmaz)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    showLiveStructures(scene, [{ type: "chamber", shape: "tombRoom", x: 0, y: -2, z: 0, widthM: 2.4, lengthM: 2.0 }]);
    expect(liveStructuresGroup(scene)).not.toBeNull();
    clearLiveScene(scene);
    expect(liveStructuresGroup(scene)).toBeNull();
  });
});

describe("showLiveStructures", () => {
  // GÖVDE KOTASI (2026-12-12): dikey gövde yüzeyden (0) başlar; yatay gövdenin
  // ÜSTÜ ölçülen derinlikte durur (gövde yarı boyu kadar batırılır) — yüzeye
  // yapışmaz. Bina gövdesi yerelinde yüzeyden aşağı uzanır.
  const expectedBodyY = (det) => {
    if (det.type === "shaft" || det.shape === "column") return 0;
    const depth = det.depthKnown === true && Number.isFinite(Number(det.depth))
      ? -Math.abs(Number(det.depth))
      : (Number(det.y) || 0);
    if (det.shape === "building") return depth;
    const h = nominalHeightFor(det.shape || "unknown", { widthM: det.widthM, lengthM: det.lengthM }).heightM;
    return depth - h / 2;
  };

  it("her tespiti ÖLÇÜLEN konum ve derinlikte, türüne göre gövde olarak koyar", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const detections = [
      { type: "metal", shape: "metal", x: 1.2, y: -3.4, z: -0.8, widthM: 0.9, lengthM: 0.6, metalClass: "oxidized" },
      { type: "chamber", shape: "tombRoom", x: -2.0, y: -5.1, z: 1.5, depthKnown: true, widthM: 2.6, lengthM: 2.2 },
    ];
    const out = showLiveStructures(scene, detections);
    expect(out.bodies).toBe(2);
    const group = liveStructuresGroup(scene);
    expect(group.name).toBe(LIVE_STRUCTURES_NAME);
    // Canlı sahnenin İÇİNDE: sekmeden çıkış tek yerden temizler.
    expect(liveSceneGroup(scene).getObjectByName(LIVE_STRUCTURES_NAME)).toBe(group);
    expect(group.userData.votexLayer).toBe(WORLD_HYBRID);
    detections.forEach((det, i) => {
      const body = group.children[i];
      expect(body.position.x).toBe(det.x);
      expect(body.position.y).toBeCloseTo(expectedBodyY(det), 6);
      expect(body.position.z).toBe(det.z);
      // Satır ↔ gövde bağı kaynak tespitle kurulur (kopya değil).
      expect(body.userData.structure).toBe(det);
      expect(body.userData.live).toBe(true);
    });
  });

  it("tarama huzmesi YAPININ BULUNDUĞU SINIRA kadar uzar (ızgara + şeffaf)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2)],
      frame,
      gridRes: 2,
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
    });
    const probe = liveSceneGroup(scene).getObjectByName(VIRTUAL_PROBE_NAME);
    // Tespit yokken taban uzunluk (sensör ucu → zemin) geçerlidir.
    expect(probe.userData.beamDepthM).toBe(PROBE_BEAM_BASE_DEPTH_M);

    showLiveStructures(scene, [
      { type: "metal", shape: "metal", x: 0, y: -1.5, z: 0, widthM: 0.7, lengthM: 0.5 },
      { type: "chamber", shape: "tombRoom", x: 0, y: -6.2, z: 0, widthM: 2.4, lengthM: 2.0 },
    ]);

    const beam = probe.getObjectByName("probeBeam");
    expect(probe.userData.beamDepthM).toBeCloseTo(6.2, 5);
    expect(beam.scale.y).toBeCloseTo(6.2 / PROBE_BEAM_BASE_DEPTH_M, 5);
    expect(beam.scale.x).toBeCloseTo(beam.scale.y, 5);
    // Izgara dokusu + şeffaflık: altındaki yapılar görünür kalır.
    expect(beam.material.wireframe).toBe(true);
    expect(beam.material.depthWrite).toBe(false);
  });

  it("sanal prob ve radar diski ÖLÇÜLEN cihaz noktasına oturur (tek cihaz)", () => {
    const { scene } = makeHybridStage();
    const lastCell = { x: 0.85, y: 0.2 };
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2)],
      frame,
      gridRes: 2,
      lastCell,
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
    });
    const group = liveSceneGroup(scene);
    const expected = cellToScenePoint(lastCell, frame);
    const probe = group.getObjectByName(VIRTUAL_PROBE_NAME);
    const radar = group.getObjectByName(RADAR_DISK_NAME);
    const mark = group.getObjectByName(LIVE_LAST_MARK_NAME);
    // Sarı top, prob ve radar AYNI noktada: sahnede ikinci bir cihaz yok.
    for (const object of [probe, radar, mark]) {
      expect(object.position.x).toBeCloseTo(expected.x, 6);
      expect(object.position.z).toBeCloseTo(expected.z, 6);
    }
    expect(probe.position.y).toBeCloseTo(PROBE_HOLD_HEIGHT_M, 6);
    expect(radar.position.y).toBeCloseTo(RADAR_DISK_LIFT_M, 6);

    // Ölçüm noktası yoksa köken korunur — uydurma cihaz konumu yazılmaz.
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2)],
      frame,
      gridRes: 2,
      lastCell: null,
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
    });
    expect(probe.position.x).toBe(0);
    expect(probe.position.z).toBe(0);
    expect(radar.position.x).toBe(0);
    expect(radar.position.z).toBe(0);
  });

  it("radar diski ÇERÇEVE DEĞİŞİNCE yeni alana geçer (eski yarıçapta kalmaz)", () => {
    const { scene } = makeHybridStage();
    // Kilit yok: iz alanı. Kilit var: hedefe kadar daha büyük alan.
    const released = { widthM: 14.35, lengthM: 6.45 };
    const locked = { widthM: 20.1, lengthM: 10.1 };
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2)],
      frame: released,
      gridRes: 2,
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
    });
    const group = liveSceneGroup(scene);
    const first = group.getObjectByName(RADAR_DISK_NAME);
    expect(first.userData.radiusM).toBeCloseTo(Math.min(released.widthM, released.lengthM) / 2, 6);

    // Aynı çerçeve: disk yeniden kurulmaz (nesne kimliği korunur).
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2)],
      frame: released,
      gridRes: 2,
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
    });
    expect(group.getObjectByName(RADAR_DISK_NAME)).toBe(first);

    // Çerçeve büyüdü: disk yeni yarıçapla kurulur.
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2)],
      frame: locked,
      gridRes: 2,
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
    });
    const second = group.getObjectByName(RADAR_DISK_NAME);
    expect(second).not.toBe(first);
    expect(second.userData.radiusM).toBeCloseTo(Math.min(locked.widthM, locked.lengthM) / 2, 6);
  });

  it("yüzeyden yapıya bağ çizgisi + yüzey işareti kurulur, gövde sayısı değişmez", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const out = showLiveStructures(scene, [
      { type: "chamber", shape: "tombRoom", x: 1, y: -4, z: 2, depth: 4, depthKnown: true, widthM: 2.4, lengthM: 2.0 },
      { type: "metal", shape: "metal", x: -2, y: -1, z: -1, widthM: 0.7, lengthM: 0.5 },
    ]);
    expect(out.bodies).toBe(2);
    const host = liveSceneGroup(scene);
    const leaders = host.getObjectByName(LIVE_LEADERS_NAME);
    // Derinliği ÖLÇÜLMEMİŞ metal için çizgi yok: yalnız odanın bağı çizilir.
    expect(leaders.userData.leaders).toBe(1);
    expect(leaders.userData.skipped).toBe(1);
    const line = leaders.getObjectByName(`${LIVE_LEADERS_NAME}-line-1`);
    const pos = line.geometry.getAttribute("position");
    expect(pos.getY(0)).toBeCloseTo(0, 5);
    expect(pos.getY(1)).toBeCloseTo(-4, 5);
    expect(pos.getX(0)).toBeCloseTo(1, 5);
    expect(pos.getZ(0)).toBeCloseTo(2, 5);

    // Temizlik gövdelerle BİRLİKTE bağları da kaldırır (sahada asılı kalmaz).
    expect(clearLiveStructures(scene)).toBe(true);
    expect(liveSceneGroup(scene).getObjectByName(LIVE_LEADERS_NAME)).toBeUndefined();
  });

  it("gövde kurulurken ETİKET BASILMAZ — seçim yokken sahne yazısız", () => {
    // Etiket tuval ister (`makeTextSprite`): DOM taklidi bu testte kurulur.
    installDomStubs();
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const detections = [
      { type: "chamber", shape: "tombRoom", x: 0, y: -2.6, z: 0, depth: 2.6, depthKnown: true, widthM: 2.4, lengthM: 2.0 },
      { type: "metal", shape: "metal", x: 1.5, y: -3.1, z: 1.2, widthM: 0.9, lengthM: 0.6 },
    ];
    const out = showLiveStructures(scene, detections);
    expect(out.bodies).toBe(2);
    // ÖLÇÜLDÜ (gerçek kayıt, 34 metal): her gövdeye plaka basmak 34 m² yazı
    // üretiyordu (gövdeler 0,96 m²) ve harita okunmuyordu.
    expect(out.labels).toBe(0);
    const group = liveStructuresGroup(scene);
    expect(group.children).toHaveLength(2);
    for (const body of group.children) {
      expect(body.children.some((child) => child.userData?.structureLabel === true)).toBe(false);
    }
    // Sebep sahnede yazılı: "etiket yok" sessiz bir eksiklik değil, kuraldır.
    expect(group.userData.labelsNote).toContain("yalnız seçili");
  });

  it("SEÇİLİ gövde etiket alır: tür + ÖLÇÜLEN derinlik, gövdenin ÜSTÜNDE; seçim taşınınca yazı taşınır", () => {
    installDomStubs();
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const detections = [
      { type: "chamber", shape: "tombRoom", x: 0, y: -2.6, z: 0, depth: 2.6, depthKnown: true, widthM: 2.4, lengthM: 2.0 },
      // Derinliği ÖLÇÜLMEMİŞ tespit: etiket derinlik yazmaz (uydurma yok).
      { type: "metal", shape: "metal", x: 1.5, y: -3.1, z: 1.2, widthM: 0.9, lengthM: 0.6 },
    ];
    showLiveStructures(scene, detections);
    const group = liveStructuresGroup(scene);
    const labelOf = (body) => body.children.find((child) => child.userData?.structureLabel === true) || null;

    focusLiveStructure(scene, detections[0]);
    const room = labelOf(group.children[0]);
    expect(room).toBeTruthy();
    expect(room.userData.structureLabel).toBe(true);
    // Metin tek kaynaktan (`objectSummary.objectSceneLabel`): tür + derinlik.
    expect(room.userData.text).toBe("ODA · 2.6 m");
    expect(room.scale.x).toBeGreaterThan(0);
    // Gövdenin ÜSTÜNDE (yerel uzayda pozitif y).
    expect(room.position.y).toBeGreaterThan(0);
    // Seçili olmayan gövde yazı taşımaz.
    expect(labelOf(group.children[1])).toBeNull();
    // Etiket gövdenin ÇOCUĞUDUR: seçim indeksleri kaymaz.
    expect(group.children.filter((body) => body.userData.structure)).toHaveLength(2);

    // Seçim ötekine geçince yazı da taşınır (eski yazı kalmaz).
    focusLiveStructure(scene, detections[1]);
    expect(labelOf(group.children[0])).toBeNull();
    const metal = labelOf(group.children[1]);
    expect(metal).toBeTruthy();
    // Derinlik ÖLÇÜLMEMİŞSE etiket onu yazmaz (uydurma yok).
    expect(metal.userData.text).toBe("METAL");
    expect(group.userData.labelsShown).toBe(1);

    // Odak bırakılınca yazı da gider (seçim = yazı).
    clearLiveStructureFocus(scene);
    expect(labelOf(group.children[1])).toBeNull();
    expect(group.userData.labelsShown).toBe(0);
  });

  it("etiket sökülürken DOKU gider, MATERYAL bırakılmaz (tek kural: program yaşasın)", () => {
    installDomStubs();
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const det = {
      type: "chamber", shape: "tombRoom", x: 0, y: -2.6, z: 0, depth: 2.6, depthKnown: true, widthM: 2.4, lengthM: 2.0,
    };
    showLiveStructures(scene, [det]);
    const group = liveStructuresGroup(scene);
    focusLiveStructure(scene, det);
    const label = group.children[0].children.find((child) => child.userData?.structureLabel === true);
    expect(label).toBeTruthy();
    const material = label.material;
    let maps = 0;
    let materials = 0;
    if (material.map?.dispose) {
      const inner = material.map.dispose.bind(material.map);
      material.map.dispose = () => { maps += 1; inner(); };
    }
    if (material.dispose) {
      const inner = material.dispose.bind(material);
      material.dispose = () => { materials += 1; inner(); };
    }
    // Seçim bırakılınca yazı sökülür: doku bırakılır (tuval oturumda birikmesin),
    // materyal BIRAKILMAZ — `disposeObject` ile AYNI kural (`releaseMaterialTexture`):
    // `material.dispose()` three'de programı da siler ve sonraki etiket ilk çizimde
    // yeniden derlenir. İki yol ayrışırsa bu test düşer.
    clearLiveStructureFocus(scene);
    expect(group.children[0].children.some((child) => child.userData?.structureLabel === true)).toBe(false);
    expect(maps).toBeGreaterThan(0);
    expect(materials).toBe(0);
  });

  it("KÜÇÜK gövde SEÇİLSE DE etiketsizdir (0,1 × 0,2 m metale 2,20 m plaka basılmaz)", () => {
    installDomStubs();
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const tiny = { type: "metal", shape: "metal", x: 0.5, y: -2.2, z: 0.6, widthM: 0.1, lengthM: 0.2 };
    showLiveStructures(scene, [tiny]);
    const group = liveStructuresGroup(scene);
    focusLiveStructure(scene, tiny);
    // Gövde seçili (vurgu var) ama yazı yok: kimlik listede ve vurguda.
    expect(group.children[0].userData.highlighted).toBe(true);
    expect(group.children[0].children.some((child) => child.userData?.structureLabel === true)).toBe(false);
    expect(group.userData.labelsShown).toBe(0);
  });

  it("yeni analiz önceki gövdeleri bırakmaz (kopya birikmez)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    showLiveStructures(scene, [
      { type: "metal", shape: "metal", x: 0, y: -2, z: 0, widthM: 0.8, lengthM: 0.8 },
      { type: "void", shape: "unknown", x: 1, y: -2, z: 1, widthM: 0.8, lengthM: 0.8 },
    ]);
    const out = showLiveStructures(scene, [
      { type: "chamber", shape: "tombRoom", x: -1, y: -4, z: -1, widthM: 2.2, lengthM: 2.0 },
    ]);
    expect(out.bodies).toBe(1);
    expect(liveStructuresGroup(scene).children.length).toBe(1);
  });

  it("canlı sahne yoksa gövde kurmaz (sahne uydurmaz)", () => {
    const { scene } = makeHybridStage();
    const out = showLiveStructures(scene, [{ type: "metal", x: 0, y: -1, z: 0 }]);
    expect(out.group).toBeNull();
    expect(out.bodies).toBe(0);
    expect(liveStructuresGroup(scene)).toBeNull();
    expect(clearLiveStructures(scene)).toBe(false);
  });

  it("odak gövdeyi bulur, vurgular ve kamera için ÖLÇÜLEN çapayı verir", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const metal = { type: "metal", shape: "metal", x: 1.5, y: -2.75, z: -1.25, widthM: 1.4, lengthM: 0.6 };
    const room = { type: "chamber", shape: "tombRoom", x: -1, y: -4, z: 1, widthM: 3, lengthM: 2.4 };
    showLiveStructures(scene, [metal, room]);
    const group = liveStructuresGroup(scene);
    // Gövde grup olabilir (tel kabuk + hale + çekirdek): görünüm ilk materyalden okunur.
    const styleOf = (body) => {
      let found = null;
      body.traverse((part) => {
        if (!found && part.material) found = part.material;
      });
      return found;
    };
    const normal = styleOf(group.children[0]).emissiveIntensity;

    const hit = focusLiveStructure(scene, metal);
    expect(hit).not.toBeNull();
    expect(hit.mesh.userData.structure).toBe(metal);
    expect(hit.position.x).toBe(metal.x);
    expect(hit.position.y).toBeCloseTo(expectedBodyY(metal), 6);
    expect(hit.position.z).toBe(metal.z);
    // Yarıçap ölçülen ayak izinden: en uzun kenarın yarısı.
    expect(hit.radiusM).toBeCloseTo(0.7, 6);
    // Seçilen parlıyor, öteki normal kalıyor.
    expect(styleOf(group.children[0]).emissiveIntensity).toBeGreaterThan(normal);
    expect(styleOf(group.children[1]).emissiveIntensity).toBeCloseTo(normal, 6);
    expect(group.children[0].userData.highlighted).toBe(true);
    expect(group.children[1].userData.highlighted).toBe(false);

    // Başka gövdeye geçiş: önceki normale döner.
    const other = focusLiveStructure(scene, room);
    expect(other.mesh.userData.structure).toBe(room);
    expect(styleOf(group.children[0]).emissiveIntensity).toBeCloseTo(normal, 6);
    expect(styleOf(group.children[1]).emissiveIntensity).toBeGreaterThan(normal);

    // Temizlik: hepsi normal görünüme döner.
    expect(clearLiveStructureFocus(scene)).toBe(true);
    expect(group.children.every((body) => body.userData.highlighted === false)).toBe(true);
    expect(clearLiveStructureFocus(null)).toBe(false);
  });

  it("sahnede olmayan tespit için odak UYDURMAZ", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    showLiveStructures(scene, [{ type: "metal", shape: "metal", x: 0, y: -1, z: 0, widthM: 0.7, lengthM: 0.7 }]);
    expect(focusLiveStructure(scene, { type: "metal", x: 9, y: -1, z: 9 })).toBeNull();
    expect(focusLiveStructure(scene, null)).toBeNull();
    // Gövde grubu hiç yokken de sessiz.
    clearLiveScene(scene);
    expect(focusLiveStructure(scene, { type: "metal" })).toBeNull();
    expect(clearLiveStructureFocus(scene)).toBe(false);
  });

  it("ÇOKLU seçim: seçilenler birlikte parlar, çapa hepsini kapsar", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const near = { type: "metal", shape: "metal", x: 0, y: -2, z: 0, widthM: 0.8, lengthM: 0.8 };
    const far = { type: "metal", shape: "metal", x: 4, y: -2, z: 2, widthM: 0.8, lengthM: 0.8 };
    const other = { type: "chamber", shape: "tombRoom", x: 9, y: -4, z: 9, widthM: 2, lengthM: 2 };
    showLiveStructures(scene, [near, far, other]);
    const group = liveStructuresGroup(scene);

    const hit = focusLiveStructures(scene, [near, far]);
    expect(hit).not.toBeNull();
    expect(hit.count).toBe(2);
    expect(hit.meshes.length).toBe(2);
    // İkisi birlikte vurgulanır, seçime girmeyen normal kalır.
    expect(group.children.map((body) => body.userData.highlighted)).toEqual([true, true, false]);
    expect(group.userData.selected).toEqual([0, 1]);

    // Çapa = ÖLÇÜLEN ayak izleriyle sınır kutusunun merkezi (0..4, 0..2).
    expect(hit.position.x).toBeCloseTo(2, 6);
    expect(hit.position.z).toBeCloseTo(1, 6);
    expect(hit.position.y).toBeCloseTo(expectedBodyY(near), 6);
    // Yarıçap = kutunun yatay köşegeninin yarısı (kutu 4,8 × 2,8).
    expect(hit.radiusM).toBeCloseTo(Math.hypot(4.8 / 2, 2.8 / 2), 6);
    // Tek gövde seçiminden BÜYÜK: kamera grubu görmek için uzaklaşır.
    expect(hit.radiusM).toBeGreaterThan(focusLiveStructure(scene, near).radiusM);
  });

  it("ÇOKLU seçim bilinmeyen tespitleri yok sayar, hiçbiri yoksa odak uydurmaz", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const metal = { type: "metal", shape: "metal", x: 1, y: -2, z: 1, widthM: 0.8, lengthM: 0.8 };
    showLiveStructures(scene, [metal]);
    const group = liveStructuresGroup(scene);

    const hit = focusLiveStructures(scene, [{ type: "metal", x: 9, z: 9 }, metal]);
    expect(hit.count).toBe(1);
    expect(group.children[0].userData.highlighted).toBe(true);
    expect(focusLiveStructures(scene, [{ type: "metal" }])).toBeNull();
    expect(focusLiveStructures(scene, [])).toBeNull();
    clearLiveScene(scene);
    expect(focusLiveStructures(scene, [metal])).toBeNull();
  });

  it("gövde temizlenebilir ve ikinci çağrı false döner", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    showLiveStructures(scene, [{ type: "metal", shape: "metal", x: 0, y: -1, z: 0, widthM: 0.7, lengthM: 0.7 }]);
    expect(clearLiveStructures(scene)).toBe(true);
    expect(liveStructuresGroup(scene)).toBeNull();
    expect(clearLiveStructures(scene)).toBe(false);
  });
  it("boşluk gövdesi MAVİ paletten çizilir (odayla aynı ton değil)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const voidDet = { type: "void", shape: "unknown", x: 0, y: -2, z: 0, widthM: 1.1, lengthM: 0.8 };
    const roomDet = { type: "chamber", shape: "tombRoom", x: 2.4, y: -2, z: 0, widthM: 3, lengthM: 2.4 };
    showLiveStructures(scene, [voidDet, roomDet]);
    const group = liveStructuresGroup(scene);
    const colorOf = (body) => {
      let found = null;
      body.traverse((part) => {
        if (!found && part.material) found = part.material;
      });
      return found.color.getHex();
    };
    // Palet TEK kaynak: gövde rengi `STRUCTURE_COLORS.void`.
    expect(colorOf(group.children[0])).toBe(STRUCTURE_COLORS.void);
    expect(STRUCTURE_COLORS.void).not.toBe(STRUCTURE_COLORS.chamber);
    // Mavi: mavi bileşen kırmızıdan büyük ve ton doygun (gri-mavi değil).
    const c = STRUCTURE_COLORS.void;
    expect((c >> 16) & 0xff).toBeLessThan((c >> 8) & 0xff);
    expect((c >> 8) & 0xff).toBeLessThan(c & 0xff);
    expect(c & 0xff).toBeGreaterThan(200);
  });

  it("ölçülen kutupluluk gövde rengini belirler: negatif MAVİ, pozitif KIRMIZI", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const first = (body) => {
      let found = null;
      body.traverse((part) => {
        if (!found && part.material) found = part.material;
      });
      return found.color.getHex();
    };
    // AYNI çağrı, iki kutupluluk: renk türden değil ÖLÇÜLEN işaretten gelir
    // (`detectionBodyColor`) — tünel de negatifse mavidir.
    showLiveStructures(scene, [
      { type: "tunnel", sign: -1, shape: "tunnel", x: 0, y: -2, z: 0, widthM: 1.6, lengthM: 6, heightM: 1.8 },
      { type: "metal", sign: 1, shape: "metal", x: 3.5, y: -2, z: 0, widthM: 0.7, lengthM: 0.7 },
    ]);
    const group = liveStructuresGroup(scene);
    expect(first(group.children[0])).toBe(ANOMALY_SIGN_COLORS.negative);
    expect(first(group.children[1])).toBe(ANOMALY_SIGN_COLORS.positive);
    // İmzasız eski kayıt tür rengini korur (renk uydurulmaz).
    showLiveStructures(scene, [{ type: "chamber", shape: "tombRoom", x: 0, y: -2, z: 0, widthM: 3, lengthM: 2.4 }]);
    expect(first(liveStructuresGroup(scene).children[0])).toBe(STRUCTURE_COLORS.chamber);
  });

  it("metal gövdesi KIRMIZI, boşluk MAVİ — iki sınıf renkle karışmaz", () => {
    // Operatör kuralı: boşluk mavi, metal kırmızı. Renk TEK paletten
    // (`structureMeshes.STRUCTURE_COLORS`); sahne kendi rengini seçmez.
    const metal = STRUCTURE_COLORS.metal;
    const red = (metal >> 16) & 0xff;
    const green = (metal >> 8) & 0xff;
    const blue = metal & 0xff;
    expect(red).toBeGreaterThan(200);
    expect(red).toBeGreaterThan(blue + 100);
    expect(red).toBeGreaterThan(green + 100);
    expect(STRUCTURE_COLORS.void).not.toBe(metal);
  });

});

describe("showLivePool", () => {
  const axes = { lidar: [10, 20, 30, 40], scan: [1, 2, 3, 4] };
  const frameOf = (input = axes) => poolFrameFromDeviceAxes(input);

  it("aday havuzu kurar: mavi dolgu + kenar + küçük havuz telleri", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame });
    const out = showLivePool(scene, frameOf(), subPoolFrames({ ...axes, count: 2 }));
    expect(out.ok).toBe(true);
    expect(out.subs).toBe(2);
    const pool = livePoolGroup(scene);
    expect(pool).not.toBeNull();
    expect(pool.name).toBe(LIVE_POOL_NAME);
    expect(pool.userData.aday).toBe(true);
    // Dolgu (mavi, saydam) + ana kenar + 2 küçük havuz = 4 çocuk.
    expect(pool.children).toHaveLength(4);
    const fill = pool.children[0];
    expect(fill.material.color.getHex()).toBe(STRUCTURE_COLORS.void);
    expect(fill.material.opacity).toBeLessThan(0.3);
  });

  it("çerçeve yoksa ya da aralık sıfırsa kutu kurulmaz", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame });
    expect(showLivePool(scene, null).ok).toBe(false);
    expect(showLivePool(scene, poolFrameFromDeviceAxes({ lidar: [], scan: [] })).ok).toBe(false);
    expect(showLivePool(scene, frameOf({ lidar: [9, 9], scan: [3, 3] })).ok).toBe(false);
    expect(livePoolGroup(scene)).toBeNull();
  });

  it("sahne grubu yoksa sessizdir", () => {
    const { scene } = makeHybridStage();
    expect(showLivePool(scene, frameOf()).ok).toBe(false);
    expect(clearLivePool(scene)).toBe(false);
  });

  it("clearLivePool yalnız havuzu kaldırır, clearLiveScene hepsini", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame });
    showLivePool(scene, frameOf(), []);
    expect(clearLivePool(scene)).toBe(true);
    expect(livePoolGroup(scene)).toBeNull();
    expect(clearLivePool(scene)).toBe(false);
    showLivePool(scene, frameOf(), []);
    clearLiveScene(scene);
    expect(liveSceneGroup(scene)).toBeNull();
  });
});

describe("CİHAZ etiketi (3B)", () => {
  it("son ölçüm işareti CİHAZ yazısını taşır, topun üstünde durur", () => {
    // Etiket tuval ister: başsız taklit (makeTextSprite bu olmadan atlanıyor).
    installDomStubs();
    const { scene } = makeHybridStage();
    const out = updateLiveScene(scene, {
      cells: [cell(0, 0, 4)],
      frame,
      gridRes: 4,
      lastCell: { x: 0.25, y: 0.75 },
    });
    const mark = out.group.getObjectByName(LIVE_LAST_MARK_NAME);
    const label = mark?.getObjectByName?.(`${LIVE_LAST_MARK_NAME}Label`);
    expect(label).toBeTruthy();
    expect(label.position.y).toBeGreaterThan(0);
    // Etiket işaretin ÇOCUĞU: işaret taşınınca yazı da taşınır.
    expect(label.parent).toBe(mark);
    restoreDomStubs();
  });
});

describe("facingStatusText — iğne çizilemediyse sebebi ekranda", () => {
  it("iğne çizildiyse satır yazılmaz (açı zaten okun üstünde)", () => {
    expect(facingStatusText({ shown: true, note: null })).toBe("");
    expect(facingStatusText({ shown: true, note: "kanıt yok" })).toBe("");
  });

  it("sebep varsa 'baktığı yön gösterilmedi' + kararın cümlesi", () => {
    expect(facingStatusText({ shown: false, note: "kanıt için örnek yetmiyor (3 < 12)" }))
      .toBe("baktığı yön gösterilmedi — kanıt için örnek yetmiyor (3 < 12)");
  });

  it("sahne/sebep yoksa uydurma cümle yazılmaz", () => {
    expect(facingStatusText(null)).toBe("");
    expect(facingStatusText({ shown: false, note: null })).toBe("");
    expect(facingStatusText({ shown: false, note: "   " })).toBe("");
  });
});

describe("gövde kotası ve araç ayrımı (2026-12-12)", () => {
  it("bina gövdesi ÖLÇÜLEN derinlikte durur (üstü yüzeyde değil)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const building = {
      type: "metal", shape: "building", x: 0, y: -6, z: 0,
      depth: 6, depthKnown: true, widthM: 12, lengthM: 9,
    };
    showLiveStructures(scene, [building]);
    const body = liveStructuresGroup(scene).children[0];
    expect(body.position.y).toBeCloseTo(-6, 6);
    expect(body.userData.structure).toBe(building);
  });

  it("yatay gövdenin ÜSTÜ ölçülen derinlikte: yüzeye taşmaz", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const metal = {
      type: "metal", shape: "metal", x: 1, y: -3, z: 1,
      depth: 3, depthKnown: true, widthM: 1.6, lengthM: 1.2,
    };
    showLiveStructures(scene, [metal]);
    const body = liveStructuresGroup(scene).children[0];
    const h = Number(body.userData?.heightM) || 0;
    // Üst = kota + h/2 = ölçülen derinlik (−3). Yüzeyin (0) üstüne çıkmaz.
    expect(body.position.y + h / 2).toBeCloseTo(-3, 6);
    expect(body.position.y + h / 2).toBeLessThan(0);
  });

  it("prob/radar ARAÇTIR: role taşır ve 'PROB · RADAR' etiketi görünür", () => {
    installDomStubs();
    const { scene } = makeHybridStage();
    updateLiveScene(scene, {
      cells: [cell(0, 0, 2)], frame, gridRes: 2,
      viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
      lastCell: { x: 0, y: 0 },
    });
    const group = liveSceneGroup(scene);
    const probe = group.getObjectByName(VIRTUAL_PROBE_NAME);
    expect(probe.userData.role).toBe("probe");
    expect(probe.userData.instrument).toBe(true);
    const label = probe.getObjectByName(PROBE_ROLE_LABEL_NAME);
    expect(label).toBeTruthy();
    expect(PROBE_ROLE_LABEL_TEXT).toContain("RADAR");
  });
});
