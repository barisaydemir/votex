import { beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  LIVE_VOID_DEPTH_DEFAULT,
  LIVE_VOID_DEPTH_MAX,
  LIVE_VOID_DEPTH_MIN,
  LIVE_VOID_GROUP_NAME,
  LIVE_VOID_MAX_MARKS,
  LIVE_VOID_RADIUS_DEFAULT,
  LIVE_VOID_RADIUS_MAX,
  LIVE_VOID_RADIUS_MIN,
  LIVE_VOID_NOTE,
  bindLiveVoidDraw,
  cellFromScenePoint,
  clampLiveVoidDepth,
  clampLiveVoidRadius,
  clearLiveVoidMarks,
  drawLiveVoidMarks,
  frameMeters,
  isLiveVoidMode,
  liveVoidDepth,
  liveVoidGroup,
  liveVoidMarkCount,
  liveVoidMarks,
  liveVoidRadius,
  liveVoidStrokes,
  liveVoidSummary,
  markFromPlan,
  resetLiveVoidDraw,
  scenePointForMark,
  setLiveVoidDepth,
  setLiveVoidMode,
  setLiveVoidRadius,
  setLiveVoidStrokes,
  syncLiveVoidLayer,
  undoLiveVoidStroke,
} from "../liveVoidDraw.js";

/**
 * CANLI 3D elle boşluk çizimi.
 *
 * Kilitlenen kurallar:
 *  - İşaret TESPİT DEĞİLDİR (metin sabiti, sayaç ayrı).
 *  - Derinlik operatör girdisidir, sınırlar sabittir.
 *  - Konum HÜCRE uzayında (0..1) — çerçeve büyüyünce işaret kaymaz.
 *  - Çizim modunda sahne girişleri (yörünge) susturulur; veri yoksa işaret konmaz.
 */

const FRAME = { widthM: 20, lengthM: 10 };

function fakeViewer() {
  const handlers = {};
  return {
    style: {},
    handlers,
    clientWidth: 400,
    clientHeight: 400,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    addEventListener(type, fn, capture) {
      (handlers[`${type}:${capture ? "c" : "b"}`] ||= []).push(fn);
    },
    removeEventListener() {},
    fire(type, ev) {
      for (const fn of handlers[`${type}:c`] || []) fn(ev);
    },
  };
}

function evt(clientX, clientY) {
  return {
    clientX,
    clientY,
    button: 0,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
  };
}

/** Tepeden bakan kamera: ekran merkezi → dünya (0, −derinlik, 0). */
function topCamera() {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
  camera.position.set(0, 20, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

function sceneWithLiveGroup() {
  const scene = new THREE.Scene();
  const host = new THREE.Group();
  host.name = "liveScene";
  scene.add(host);
  return { scene, host };
}

beforeEach(() => {
  resetLiveVoidDraw();
});

describe("boşluk işareti — saf model", () => {
  it("derinlik/yarıçap sınırları sabittir, uydurma değer kabul edilmez", () => {
    expect(clampLiveVoidDepth(0)).toBe(LIVE_VOID_DEPTH_MIN);
    expect(clampLiveVoidDepth(99)).toBe(LIVE_VOID_DEPTH_MAX);
    expect(clampLiveVoidDepth("abc")).toBe(LIVE_VOID_DEPTH_DEFAULT);
    expect(clampLiveVoidRadius(0)).toBe(LIVE_VOID_RADIUS_MIN);
    expect(clampLiveVoidRadius(99)).toBe(LIVE_VOID_RADIUS_MAX);
    expect(setLiveVoidDepth(3.4)).toBe(3.4);
    expect(liveVoidDepth()).toBe(3.4);
    expect(setLiveVoidRadius(0.8)).toBe(0.8);
    expect(liveVoidRadius()).toBe(0.8);
    expect(setLiveVoidDepth("x")).toBe(LIVE_VOID_DEPTH_DEFAULT);
    expect(setLiveVoidRadius(0.5)).toBe(LIVE_VOID_RADIUS_DEFAULT);
  });

  it("çerçeve yoksa/bozuksa metraj üretilmez", () => {
    expect(frameMeters(null)).toBeNull();
    expect(frameMeters({ widthM: 0, lengthM: 10 })).toBeNull();
    expect(frameMeters({ widthM: 20, lengthM: 10 })).toEqual({ widthM: 20, lengthM: 10 });
  });

  it("sahne noktası ↔ hücre uzayı birebir, çerçeve dışı null", () => {
    expect(cellFromScenePoint({ x: 0, z: 0 }, FRAME)).toEqual({ cellX: 0.5, cellY: 0.5 });
    expect(cellFromScenePoint({ x: -10, z: -5 }, FRAME)).toEqual({ cellX: 0, cellY: 0 });
    expect(cellFromScenePoint({ x: 10, z: 5 }, FRAME)).toEqual({ cellX: 1, cellY: 1 });
    expect(cellFromScenePoint({ x: 10.1, z: 0 }, FRAME)).toBeNull();

    const mark = markFromPlan({ cellX: 0.25, cellY: 0.75, depthM: 2, radiusM: 0.5 });
    expect(scenePointForMark(mark, FRAME)).toEqual({ x: -5, z: 2.5, y: -2 });
  });

  it("işaret tespit değildir: metin sabiti ve hücre dışı reddi", () => {
    expect(LIVE_VOID_NOTE).toContain("tespit değil");
    expect(markFromPlan({ cellX: -0.1, cellY: 0.5, depthM: 1, radiusM: 0.5 })).toBeNull();
    const mark = markFromPlan({ cellX: 0.5, cellY: 0.5, depthM: 1.2, radiusM: 0.4 });
    expect(mark.depthM).toBe(1.2);
    expect(mark.radiusM).toBe(0.4);
  });

  it("özet kaç işaret/vuruş ve hangi GİRİLEN derinlikte olduğunu yazar", () => {
    expect(liveVoidSummary()).toBe("boşluk işareti yok");
    const a = markFromPlan({ cellX: 0.4, cellY: 0.4, depthM: 1.5, radiusM: 0.5 });
    const b = markFromPlan({ cellX: 0.6, cellY: 0.6, depthM: 2.5, radiusM: 0.5 });
    const text = liveVoidSummary([[a], [b]]);
    expect(text).toContain("2 boşluk işareti");
    expect(text).toContain("2 vuruş");
    expect(text).toContain("1,5–2,5 m derinlik");
    // Derinlik TAHMİNİ değerle karşılaştırılır (cihaz z göndermiyor): not bunu söyler.
    expect(text).toContain("tahmini derinlikle karşılaştırılır");
  });
});

describe("boşluk işareti — sahne katmanı", () => {
  it("gövdeler GİRİLEN derinliğe yerleşir, hiza çizgisi tek nesnedir", () => {
    const { scene, host } = sceneWithLiveGroup();
    const marks = [
      markFromPlan({ cellX: 0.5, cellY: 0.5, depthM: 1.5, radiusM: 0.5 }),
      markFromPlan({ cellX: 0.25, cellY: 0.75, depthM: 4, radiusM: 0.8 }),
    ];
    const group = drawLiveVoidMarks(scene, marks, FRAME);
    expect(group).not.toBeNull();
    expect(host.getObjectByName(LIVE_VOID_GROUP_NAME)).toBe(group);
    expect(group.userData.operatorMarks).toBe(true);

    const bodies = group.children.filter((c) => c.type === "Mesh");
    expect(bodies).toHaveLength(2);
    expect(bodies[0].position.y).toBeCloseTo(-1.5, 6);
    expect(bodies[1].position.y).toBeCloseTo(-4, 6);
    expect(bodies[0].scale.x).toBeCloseTo(0.5, 6);
    expect(bodies[1].scale.x).toBeCloseTo(0.8, 6);
    // Hiza çizgileri tek LineSegments (işaret başına nesne şişmesi yok).
    const lines = group.children.filter((c) => c.type === "LineSegments");
    expect(lines).toHaveLength(1);
  });

  it("VERİYLE DESTEKLENEN işaret mavi çizilir (renk kanıttan gelir)", () => {
    const { scene } = sceneWithLiveGroup();
    const backed = markFromPlan({ cellX: 0.5, cellY: 0.5, depthM: 1.5, radiusM: 0.5 });
    const plain = markFromPlan({ cellX: 0.2, cellY: 0.2, depthM: 2, radiusM: 0.5 });
    const group = drawLiveVoidMarks(scene, [backed, plain], FRAME, {
      supported: new Set([backed.id]),
    });
    const bodies = group.children.filter((c) => c.type === "Mesh");
    expect(bodies[0].userData.measuredBacked).toBe(true);
    // Destekli gövde düşük-alan katmanının mavisiyle aynı ailede.
    expect(bodies[0].material.emissive.getHex()).toBe(0x2f7bff);
    expect(bodies[1].userData.measuredBacked).toBe(false);
    expect(bodies[1].material.emissive.getHex()).not.toBe(0x2f7bff);
    // Destek bilgisi VERİLMEZSE hiçbir işaret destekli sayılmaz (uydurma renk yok).
    const plainGroup = drawLiveVoidMarks(scene, [backed], FRAME);
    expect(plainGroup.children.filter((c) => c.type === "Mesh")[0].userData.measuredBacked).toBe(false);
  });

  it("destek kümesi değişince katman yeniden kurulur", () => {
    const { scene } = sceneWithLiveGroup();
    const mark = markFromPlan({ cellX: 0.5, cellY: 0.5, depthM: 1.5, radiusM: 0.5 });
    setLiveVoidStrokes([[mark]]);
    const first = syncLiveVoidLayer(scene, FRAME);
    const same = syncLiveVoidLayer(scene, FRAME, { supported: [] });
    expect(same).toBe(first);
    const backed = syncLiveVoidLayer(scene, FRAME, { supported: [mark.id] });
    expect(backed).not.toBe(first);
    expect(backed.children.filter((c) => c.type === "Mesh")[0].userData.measuredBacked).toBe(true);
  });

  it("çerçeve/işaret değişmedikçe katman yeniden kurulmaz", () => {
    const { scene } = sceneWithLiveGroup();
    setLiveVoidStrokes([[
      markFromPlan({ cellX: 0.5, cellY: 0.5, depthM: 1.5, radiusM: 0.5 }),
    ]]);
    const first = syncLiveVoidLayer(scene, FRAME);
    const again = syncLiveVoidLayer(scene, FRAME);
    expect(again).toBe(first);

    setLiveVoidStrokes([[
      markFromPlan({ cellX: 0.5, cellY: 0.5, depthM: 1.5, radiusM: 0.5 }),
      markFromPlan({ cellX: 0.55, cellY: 0.5, depthM: 1.5, radiusM: 0.5 }),
    ]]);
    const rebuilt = syncLiveVoidLayer(scene, FRAME);
    expect(rebuilt).not.toBe(first);
  });

  it("işaret yoksa/çerçeve yoksa katman kaldırılır", () => {
    const { scene, host } = sceneWithLiveGroup();
    setLiveVoidStrokes([[markFromPlan({ cellX: 0.5, cellY: 0.5, depthM: 1.5, radiusM: 0.5 })]]);
    syncLiveVoidLayer(scene, FRAME);
    expect(liveVoidGroup(scene)).not.toBeNull();

    expect(syncLiveVoidLayer(scene, null)).toBeNull();
    expect(liveVoidGroup(scene)).toBeNull();
    expect(host.getObjectByName(LIVE_VOID_GROUP_NAME)).toBeFalsy();
  });
});

describe("boşluk işareti — 3B giriş", () => {
  function setup({ frame = FRAME, onChange } = {}) {
    const viewer = fakeViewer();
    const controls = { enabled: true };
    const camera = topCamera();
    const invalidate = vi.fn();
    bindLiveVoidDraw({
      viewer,
      stage: () => ({ scene: null, camera, controls }),
      getFrame: () => frame,
      invalidate,
      onChange,
    });
    return { viewer, controls, camera, invalidate };
  }

  it("çizim modu yörüngeyi kilitler, kapanınca eski hâline döner", () => {
    const { controls } = setup();
    setLiveVoidMode(true);
    expect(isLiveVoidMode()).toBe(true);
    expect(controls.enabled).toBe(false);
    setLiveVoidMode(false);
    expect(controls.enabled).toBe(true);
  });

  it("tıklama tek işaret koyar; olay diğer araçlara GEÇMEZ", () => {
    const { viewer, invalidate } = setup();
    setLiveVoidMode(true);
    const down = evt(200, 200);
    viewer.fire("pointerdown", down);
    const up = evt(200, 200);
    viewer.fire("pointerup", up);

    expect(down.stopped).toBe(true);
    expect(up.stopped).toBe(true);
    expect(invalidate).toHaveBeenCalled();
    const marks = liveVoidMarks();
    expect(marks).toHaveLength(1);
    expect(marks[0].cellX).toBeCloseTo(0.5, 3);
    expect(marks[0].cellY).toBeCloseTo(0.5, 3);
    expect(marks[0].depthM).toBe(LIVE_VOID_DEPTH_DEFAULT);
  });

  it("sürükleme kalem izi bırakır; her vuruş ayrı geri alınır", () => {
    const { viewer } = setup();
    setLiveVoidMode(true);
    viewer.fire("pointerdown", evt(120, 200));
    viewer.fire("pointermove", evt(150, 200));
    viewer.fire("pointermove", evt(180, 200));
    viewer.fire("pointerup", evt(180, 200));
    const firstStroke = liveVoidMarks().length;
    expect(firstStroke).toBeGreaterThan(1);

    viewer.fire("pointerdown", evt(300, 300));
    viewer.fire("pointerup", evt(300, 300));
    expect(liveVoidMarks().length).toBe(firstStroke + 1);
    expect(liveVoidStrokes()).toHaveLength(2);

    expect(undoLiveVoidStroke()).toBe(firstStroke);
    expect(liveVoidStrokes()).toHaveLength(1);
    expect(clearLiveVoidMarks()).toBe(0);
    expect(liveVoidMarkCount()).toBe(0);
  });

  it("mod kapalıyken girişe DOKUNMAZ (yörünge/ölçüm çalışır)", () => {
    const { viewer } = setup();
    const down = evt(200, 200);
    viewer.fire("pointerdown", down);
    expect(down.stopped).toBe(false);
    expect(down.prevented).toBe(false);
    expect(liveVoidMarks()).toHaveLength(0);
  });

  it("veri/çerçeve yokken işaret konmaz, sebep bildirilir", () => {
    const onChange = vi.fn();
    const { viewer } = setup({ frame: null, onChange });
    setLiveVoidMode(true);
    viewer.fire("pointerdown", evt(200, 200));
    viewer.fire("pointerup", evt(200, 200));
    expect(liveVoidMarks()).toHaveLength(0);
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls[0][0]).toEqual({ refused: "frame" });
  });

  it("çerçeve dışına basmak işaret üretmez, sebebi bildirilir", () => {
    const onChange = vi.fn();
    const { viewer } = setup({ onChange });
    setLiveVoidMode(true);
    // Çerçeve 20×10 m; kamera 20 m yükseklikte 45° → ekran köşesi kare dışıdır.
    viewer.fire("pointerdown", evt(2, 2));
    expect(liveVoidMarks()).toHaveLength(0);
    expect(onChange).toHaveBeenCalledWith({ refused: "outside" });
  });

  it("işaret sınırı aşılmaz", () => {
    const onChange = vi.fn();
    const { viewer } = setup({ onChange });
    setLiveVoidMode(true);
    const stroke = [];
    for (let i = 0; i < LIVE_VOID_MAX_MARKS + 5; i += 1) {
      stroke.push(markFromPlan({
        id: `m${i}`,
        cellX: 0.1 + (i % 20) * 0.04,
        cellY: 0.1 + Math.floor(i / 20) * 0.04,
        depthM: 1.5,
        radiusM: 0.2,
      }));
    }
    setLiveVoidStrokes([stroke]);
    expect(liveVoidMarkCount()).toBe(LIVE_VOID_MAX_MARKS + 5);
    viewer.fire("pointerdown", evt(200, 200));
    expect(onChange).toHaveBeenCalledWith({ refused: "cap" });
    expect(liveVoidMarkCount()).toBe(LIVE_VOID_MAX_MARKS + 5);
  });
});
