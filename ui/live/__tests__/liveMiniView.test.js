/**
 * liveMiniView.test.js — sağ paneldeki 3B önizleme (yan görünüm ↔ dönen kamera).
 *
 * Gerçek `THREE.Scene` + GERÇEK `liveSceneGroup` kullanılır; yalnız iki dış
 * bağımlılık enjekte edilir: `createRenderer` (Node'da GL bağlamı yok) ve
 * `raf` (kare döngüsü senkron koşturulur). Böylece kadraj/açı/tur ÖLÇÜLÜR,
 * "hazır kabul edildi" denmez.
 */

import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  MINI_DEFAULT_AZIMUTH_RAD,
  MINI_DEFAULT_MODE,
  MINI_DEFAULT_TURN_SEC,
  MINI_ELEVATION_DEG,
  MINI_MAX_ELEVATION_DEG,
  MINI_MAX_TURN_SEC,
  MINI_MIN_ELEVATION_DEG,
  MINI_MIN_TURN_SEC,
  MINI_MODES,
  MINI_ORBIT_DEG_PER_SEC,
  MINI_SPEED_SLIDER_MAX,
  clampElevationDeg,
  clampTurnSeconds,
  createLiveMiniView,
  degPerSecFromTurn,
  dragOrbit,
  miniMode,
  miniPose,
  miniTurnText,
  miniViewNoteText,
  normaliseRadians,
  orbitStep,
  orbitTurnSeconds,
  sliderFromTurnSeconds,
  turnSecondsFromSlider,
} from "../liveMiniView.js";
import { LIVE_SCENE_NAME, LIVE_STRUCTURES_NAME } from "../liveScene.js";
import { makeCanvasStub } from "../../hybrid/__tests__/helpers/headlessScene.js";

/** Ölçülebilir tuval: gerçek `clientWidth/Height` + dinleyici kaydı. */
function miniCanvas({ width = 320, height = 200 } = {}) {
  const canvas = makeCanvasStub();
  canvas.clientWidth = width;
  canvas.clientHeight = height;
  canvas.handlers = {};
  canvas.addEventListener = (type, fn) => {
    (canvas.handlers[type] = canvas.handlers[type] || []).push(fn);
  };
  canvas.removeEventListener = (type, fn) => {
    canvas.handlers[type] = (canvas.handlers[type] || []).filter((entry) => entry !== fn);
  };
  canvas.dispatch = (type, event = {}) => {
    for (const fn of canvas.handlers[type] || []) fn(event);
  };
  return canvas;
}

/** Sahte GL: ne çizildiğini ve hangi ayarın yapıldığını kaydeder. */
function fakeRenderer() {
  return {
    frames: [],
    size: null,
    ratio: null,
    clear: null,
    disposed: false,
    lost: false,
    setSize(w, h, updateStyle) {
      this.size = { w, h, updateStyle };
    },
    setPixelRatio(value) {
      this.ratio = value;
    },
    setClearColor(color, alpha) {
      this.clear = { color, alpha };
    },
    render(scene, camera) {
      this.frames.push({ scene, camera });
    },
    dispose() {
      this.disposed = true;
    },
    forceContextLoss() {
      this.lost = true;
    },
  };
}

/** CANLI sahnesi: `<LIVE_SCENE_NAME>` grubunda ölçülen bir harita. */
function sceneWithMap({ widthM = 12, lengthM = 10, heightM = 0.4 } = {}) {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  group.name = LIVE_SCENE_NAME;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(widthM, heightM, lengthM),
    new THREE.MeshBasicMaterial(),
  );
  group.add(mesh);
  scene.add(group);
  return { scene, group, mesh };
}

describe("3B önizleme modeli (saf)", () => {
  it("açılış kipi dönen kamera; bilinmeyen değer varsayılana düşer", () => {
    // Varsayılan TEK sabitten gelir: kart kendiliğinden dönerek açılır.
    expect(MINI_DEFAULT_MODE).toBe(MINI_MODES.ORBIT);
    expect(miniMode("orbit")).toBe(MINI_MODES.ORBIT);
    expect(miniMode("side")).toBe(MINI_MODES.SIDE);
    expect(miniMode("dönen")).toBe(MINI_DEFAULT_MODE);
    expect(miniMode(null)).toBe(MINI_DEFAULT_MODE);
    expect(miniMode(undefined)).toBe(MINI_DEFAULT_MODE);
    // Kip verilmezse not da varsayılanın dilini kullanır (uydurma "yan" yok).
    expect(miniViewNoteText({ hasContent: true, azimuthDeg: 12 }))
      .toContain("dönen kamera · 30 sn/tur");
  });

  it("yükseliş sınırlanır ve uydurma açı üretilmez", () => {
    expect(clampElevationDeg(120)).toBe(MINI_MAX_ELEVATION_DEG);
    expect(clampElevationDeg(-40)).toBe(MINI_MIN_ELEVATION_DEG);
    expect(clampElevationDeg("abc")).toBe(MINI_ELEVATION_DEG);
    expect(clampElevationDeg(null)).toBe(MINI_ELEVATION_DEG);
    expect(clampElevationDeg(31)).toBe(31);
  });

  it("yörünge adımı: hız × süre, 2π'de sarar, geçersiz süre açıyı bozmaz", () => {
    const perSecond = (MINI_ORBIT_DEG_PER_SEC * Math.PI) / 180;
    expect(orbitStep(0, { deltaMs: 1000 })).toBeCloseTo(perSecond, 9);
    // 359° + 12° = 371° → 11° (tam tur sarar, ileri zıplamaz).
    const wrapped = orbitStep((359 * Math.PI) / 180, { deltaMs: 1000 });
    expect((wrapped * 180) / Math.PI).toBeCloseTo(11, 6);
    const still = normaliseRadians(1.234);
    expect(orbitStep(1.234, { deltaMs: 0 })).toBe(still);
    expect(orbitStep(1.234, { deltaMs: -50 })).toBe(still);
    expect(orbitStep(1.234, { deltaMs: Number.NaN })).toBe(still);
    expect(orbitStep(1.234, { deltaMs: 100, degPerSec: 0 })).toBe(still);
  });

  it("tam tur süresi hızdan türer (notta yazılan sayı)", () => {
    expect(orbitTurnSeconds()).toBe(30);
    expect(orbitTurnSeconds(0)).toBeNull();
    expect(orbitTurnSeconds(-5)).toBeNull();
  });

  it("tur hızı çubuğu: uçlar 120/8 sn, gidiş-dönüş aynı, okunamaz değer varsayılana düşer", () => {
    expect(MINI_DEFAULT_TURN_SEC).toBe(30);
    // Hız varsayılan turdan türer — ikinci bir sabit yok.
    expect(degPerSecFromTurn(MINI_DEFAULT_TURN_SEC)).toBeCloseTo(MINI_ORBIT_DEG_PER_SEC, 9);
    // Uçlar: sol = yavaş (120 sn/tur), sağ = hızlı (8 sn/tur).
    expect(turnSecondsFromSlider(0)).toBe(MINI_MAX_TURN_SEC);
    expect(turnSecondsFromSlider(MINI_SPEED_SLIDER_MAX)).toBe(MINI_MIN_TURN_SEC);
    // Sağa gidince tur KISALIR (hızlanır) — çubuk yönü tek kural.
    const mid = Math.round(MINI_SPEED_SLIDER_MAX / 2);
    expect(turnSecondsFromSlider(mid + 10)).toBeLessThan(turnSecondsFromSlider(mid));
    // Gidiş-dönüş: tur → çubuk → tur aynı değere döner (1 sn yuvarlama payı).
    for (const turn of [8, 15, 30, 60, 120]) {
      const back = turnSecondsFromSlider(sliderFromTurnSeconds(turn));
      expect(Math.abs(back - turn)).toBeLessThanOrEqual(1);
    }
    // Sınırlar ve okunamaz değer: sayı uydurulmaz.
    expect(clampTurnSeconds(2)).toBe(MINI_MIN_TURN_SEC);
    expect(clampTurnSeconds(999)).toBe(MINI_MAX_TURN_SEC);
    expect(clampTurnSeconds(null)).toBe(MINI_DEFAULT_TURN_SEC);
    expect(clampTurnSeconds("abc")).toBe(MINI_DEFAULT_TURN_SEC);
    expect(turnSecondsFromSlider("abc")).toBe(MINI_DEFAULT_TURN_SEC);
    expect(miniTurnText(8)).toBe("8 sn/tur");
  });

  it("kamera yönü birimdir ve yükselişi taşır", () => {
    const pose = miniPose({ azimuthRad: 0, elevationDeg: MINI_ELEVATION_DEG });
    expect(Math.hypot(pose.x, pose.y, pose.z)).toBeCloseTo(1, 9);
    expect((Math.asin(pose.y) * 180) / Math.PI).toBeCloseTo(MINI_ELEVATION_DEG, 6);
    expect(pose.z).toBeGreaterThan(0);
    // 90° istense de sınır: tam tepeden bakış yok.
    const high = miniPose({ azimuthRad: 0, elevationDeg: 90 });
    expect((Math.asin(high.y) * 180) / Math.PI).toBeCloseTo(MINI_MAX_ELEVATION_DEG, 6);
  });

  it("sürükleme: yatay azimutu çevirir, dikey yükselişi sınırlar", () => {
    const turned = dragOrbit({ azimuthRad: 0, elevationDeg: 22 }, { dxPx: 100, dyPx: 0 });
    expect((turned.azimuthRad * 180) / Math.PI).toBeCloseTo(45.84, 1);
    const down = dragOrbit({ azimuthRad: 0, elevationDeg: 22 }, { dxPx: 0, dyPx: 400 });
    expect(down.elevationDeg).toBe(MINI_MIN_ELEVATION_DEG);
    const up = dragOrbit({ azimuthRad: 0, elevationDeg: 22 }, { dxPx: 0, dyPx: -400 });
    expect(up.elevationDeg).toBe(MINI_MAX_ELEVATION_DEG);
    // Okunamaz delta açıyı bozmaz.
    const noise = dragOrbit({ azimuthRad: 0.5, elevationDeg: 22 }, { dxPx: "abc", dyPx: null });
    expect(noise.azimuthRad).toBeCloseTo(0.5, 9);
    expect(noise.elevationDeg).toBe(22);
  });

  it("not metni: sahne yoksa iddia kurmaz, kipin açısını/hızını yazar", () => {
    expect(miniViewNoteText({ mode: MINI_MODES.SIDE, hasContent: false }))
      .toBe("canlı sahne yok — 3B görünüm boş");
    const side = miniViewNoteText({ mode: MINI_MODES.SIDE, hasContent: true, azimuthDeg: 50.4 });
    expect(side).toContain(`yan görünüm ${MINI_ELEVATION_DEG}°`);
    expect(side).toContain("yatay 50°");
    const orbit = miniViewNoteText({ mode: MINI_MODES.ORBIT, hasContent: true, azimuthDeg: 359.6 });
    expect(orbit).toContain("dönen kamera · 30 sn/tur");
    expect(orbit).toContain("yatay 0°"); // 359,6 → 0 (tam tur sarma)
    // Not, KAYITLI tur süresini yazar (çubukla aynı kaynak).
    expect(miniViewNoteText({ mode: MINI_MODES.ORBIT, hasContent: true, turnSeconds: 8 }))
      .toContain("dönen kamera · 8 sn/tur");
    expect(miniViewNoteText({ mode: MINI_MODES.ORBIT, hasContent: true }))
      .toContain(`dönen kamera · ${MINI_DEFAULT_TURN_SEC} sn/tur`);
    expect(miniViewNoteText({ mode: MINI_MODES.ORBIT, hasContent: true, error: "WebGL yok" }))
      .toBe("3B görünüm kurulamadı: WebGL yok");
  });
});

describe("createLiveMiniView", () => {
  it("ölçülen sahneyi çizer: tuval ölçüsü, 22° yükseliş, sınır kutusuna mesafe", () => {
    const canvas = miniCanvas();
    const renderer = fakeRenderer();
    const { scene } = sceneWithMap({ widthM: 12, lengthM: 10 });
    const view = createLiveMiniView({
      canvas,
      getScene: () => scene,
      createRenderer: () => renderer,
      raf: () => 1,
      cancelRaf: () => {},
    });
    // Kip verilmezse VARSAYILAN açılır (kart kendiliğinden döner).
    expect(view.mode).toBe(MINI_DEFAULT_MODE);
    const out = view.render(0);
    expect(out.rendered).toBe(true);
    expect(renderer.frames).toHaveLength(1);
    expect(renderer.frames[0].scene).toBe(scene);
    expect(renderer.size).toEqual({ w: 320, h: 200, updateStyle: false });
    expect(view.camera.aspect).toBeCloseTo(320 / 200, 9);
    // Kamera ÖLÇÜLEN yükselişte: 22°.
    const offset = view.camera.position.clone();
    const pitch = (Math.asin(offset.y / offset.length()) * 180) / Math.PI;
    expect(pitch).toBeCloseTo(MINI_ELEVATION_DEG, 3);
    // Mesafe kutudan türer: yarıçap ≈ √(6² + 5²) = 7,81 m.
    expect(out.distance).toBeGreaterThan(7.8);
    // Yatay yön varsayılanı uygulamanın bakış yönü (harita kendiliğinden dönmez).
    expect(view.azimuthDeg() / 180 * Math.PI).toBeCloseTo(MINI_DEFAULT_AZIMUTH_RAD, 9);
  });

  it("kip kamerayı değiştirmez; dönen kamerada tur ZAMANLA ilerler", () => {
    const canvas = miniCanvas();
    const renderer = fakeRenderer();
    const { scene } = sceneWithMap();
    let queued = [];
    const view = createLiveMiniView({
      canvas,
      getScene: () => scene,
      createRenderer: () => renderer,
      // Karşılaştırma için AÇIKÇA yan görünüm: varsayılan artık dönen kamera.
      mode: MINI_MODES.SIDE,
      raf: (cb) => {
        queued.push(cb);
        return queued.length;
      },
      cancelRaf: () => {},
    });
    view.start();
    // Yan görünüm: kareler geçse de açı sabit.
    const sideStart = view.azimuthDeg();
    for (const ts of [0, 70, 140, 210]) queued.shift()(ts);
    expect(view.azimuthDeg()).toBe(sideStart);

    view.setMode(MINI_MODES.ORBIT);
    for (const ts of [280, 350, 420, 490]) queued.shift()(ts);
    const orbited = view.azimuthDeg();
    expect(orbited).toBeGreaterThan(sideStart);
    // ~210 ms × 12°/sn ≈ 2,5° (yavaş tur: kare başına ~0,8°).
    expect(orbited - sideStart).toBeGreaterThan(1.5);
    expect(orbited - sideStart).toBeLessThan(6);
  });

  it("çubuk hızı ÖLÇÜLÜR: tur süresi iki katına çıkınca aynı zamanda yarısı kadar döner", () => {
    const run = (turnSeconds) => {
      const canvas = miniCanvas();
      const { scene } = sceneWithMap();
      const queued = [];
      const view = createLiveMiniView({
        canvas,
        getScene: () => scene,
        createRenderer: () => fakeRenderer(),
        mode: MINI_MODES.ORBIT,
        turnSeconds,
        raf: (cb) => {
          queued.push(cb);
          return queued.length;
        },
        cancelRaf: () => {},
      });
      const start = view.azimuthDeg();
      view.start();
      for (const ts of [0, 70, 140, 210]) queued.shift()(ts);
      return { turned: view.azimuthDeg() - start, view };
    };
    const fast = run(MINI_DEFAULT_TURN_SEC);
    const slow = run(MINI_DEFAULT_TURN_SEC * 2);
    expect(slow.view.turnSeconds).toBe(60);
    expect(fast.turned).toBeGreaterThan(1);
    expect(fast.turned / slow.turned).toBeCloseTo(2, 1);
    // Ayar kırpılır; dönen değer UYGULANAN turdur.
    expect(fast.view.setTurnSeconds(1)).toBe(MINI_MIN_TURN_SEC);
    expect(fast.view.setTurnSeconds(999)).toBe(MINI_MAX_TURN_SEC);
    expect(fast.view.setTurnSeconds(45)).toBe(45);
    expect(fast.view.turnSeconds).toBe(45);
  });

  it("sürükleme turu DURAKLATIR, bırakınca devam eder", () => {
    const canvas = miniCanvas();
    const { scene } = sceneWithMap();
    let queued = [];
    const view = createLiveMiniView({
      canvas,
      getScene: () => scene,
      createRenderer: () => fakeRenderer(),
      raf: (cb) => {
        queued.push(cb);
        return queued.length;
      },
      cancelRaf: () => {},
    });
    view.setMode(MINI_MODES.ORBIT);
    view.start();
    for (const ts of [0, 70]) queued.shift()(ts);
    view.applyDrag(40, 0);
    const held = view.azimuthDeg();
    for (const ts of [140, 210, 280]) queued.shift()(ts);
    expect(view.azimuthDeg()).toBe(held);
    view.release();
    for (const ts of [350, 420]) queued.shift()(ts);
    expect(view.azimuthDeg()).toBeGreaterThan(held);
  });

  it("tuval görünmüyorsa ÇİZMEZ (donuk kare gösterilmez)", () => {
    const canvas = miniCanvas({ width: 0, height: 0 });
    const renderer = fakeRenderer();
    const { scene } = sceneWithMap();
    const view = createLiveMiniView({
      canvas,
      getScene: () => scene,
      createRenderer: () => renderer,
    });
    const out = view.render(0);
    expect(out).toEqual({ rendered: false, reason: "tuval görünmüyor" });
    expect(renderer.frames).toHaveLength(0);
    expect(renderer.size).toBeNull();
  });

  it("canlı sahne yokken uydurma kadraj kurmaz", () => {
    const canvas = miniCanvas();
    const renderer = fakeRenderer();
    const view = createLiveMiniView({
      canvas,
      getScene: () => new THREE.Scene(),
      createRenderer: () => renderer,
    });
    expect(view.render(0)).toEqual({ rendered: false, reason: "canlı sahne yok" });
    expect(renderer.frames).toHaveLength(0);
  });

  it("sprite etiketleri çizim SIRASINDA gizlenir, sonra geri açılır", () => {
    const canvas = miniCanvas();
    const { scene } = sceneWithMap();
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial());
    scene.add(sprite);
    let visibleDuringRender = null;
    const renderer = fakeRenderer();
    const originalRender = renderer.render;
    renderer.render = function render(...args) {
      visibleDuringRender = sprite.visible;
      originalRender.apply(this, args);
    };
    const view = createLiveMiniView({
      canvas,
      getScene: () => scene,
      createRenderer: () => renderer,
    });
    expect(view.render(0).rendered).toBe(true);
    expect(visibleDuringRender).toBe(false);
    // Çizim sonrası ana sahne görünümü BOZULMAZ.
    expect(sprite.visible).toBe(true);
  });

  it("GL bağlamı kurulamazsa hata YUKARI taşınır (panel sebebi yazar)", () => {
    const canvas = miniCanvas();
    expect(() =>
      createLiveMiniView({
        canvas,
        getScene: () => sceneWithMap().scene,
        createRenderer: () => {
          throw new Error("WebGL bağlamı açılamadı");
        },
      }),
    ).toThrow("WebGL bağlamı açılamadı");
  });

  it("dispose döngüyü durdurur, bağlamı bırakır, dinleyicileri kaldırır", () => {
    const canvas = miniCanvas();
    const renderer = fakeRenderer();
    const { scene } = sceneWithMap();
    const view = createLiveMiniView({
      canvas,
      getScene: () => scene,
      createRenderer: () => renderer,
      raf: () => 7,
      cancelRaf: () => {},
    });
    view.start();
    expect(view.running).toBe(true);
    const before = canvas.handlers.pointerdown.length;
    view.dispose();
    expect(view.running).toBe(false);
    expect(renderer.disposed).toBe(true);
    expect(renderer.lost).toBe(true);
    expect((canvas.handlers.pointerdown || []).length).toBe(before - 1);
  });

  it("işaretçi sürüklemesi görünümü döndürür (gerçek dinleyici yolu)", () => {
    // (hedef kamerası testleri aşağıdaki ayrı blokta)
    const canvas = miniCanvas();
    const { scene } = sceneWithMap();
    const view = createLiveMiniView({
      canvas,
      getScene: () => scene,
      createRenderer: () => fakeRenderer(),
    });
    const start = view.azimuthDeg();
    canvas.dispatch("pointerdown", { clientX: 100, clientY: 60, pointerId: 1 });
    canvas.dispatch("pointermove", { clientX: 150, clientY: 60, pointerId: 1 });
    expect(view.dragging).toBe(true);
    expect(view.azimuthDeg()).toBeGreaterThan(start);
    canvas.dispatch("pointerup", { pointerId: 1 });
    expect(view.dragging).toBe(false);
  });
});

describe("hedef kamerası (mini görünüm)", () => {
  /** Sahne: CANLI haritası + ÖLÇÜLEN hedef gövdesi (`userData.structure` bağı). */
  function sceneWithTarget() {
    const { scene, group } = sceneWithMap();
    const detection = { type: "metal", x: 1, y: 0.5, z: -1, widthM: 0.6, lengthM: 0.8, magnetic: 90 };
    const structures = new THREE.Group();
    structures.name = LIVE_STRUCTURES_NAME;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.8), new THREE.MeshBasicMaterial());
    mesh.position.set(detection.x, detection.y, detection.z);
    mesh.userData = { structure: detection };
    structures.add(mesh);
    group.add(structures);
    return { scene, detection, mesh };
  }

  it("kip tanınır; not hedef dilini yazar, hedef yoksa SEBEBİ yazar", () => {
    expect(miniMode("target")).toBe(MINI_MODES.TARGET);
    expect(miniViewNoteText({
      mode: MINI_MODES.TARGET, hasContent: true, azimuthDeg: 12, targetAvailable: true,
    })).toContain("hedef kamerası");
    expect(miniViewNoteText({
      mode: MINI_MODES.TARGET, hasContent: true, targetAvailable: false,
    })).toContain("hedef yok — içeriğe bakıyor");
  });

  it("kamera ÖLÇÜLEN hedefe bakar ve içerik kadrajından daha yakındır", () => {
    const canvas = miniCanvas();
    const { scene, detection, mesh } = sceneWithTarget();
    const view = createLiveMiniView({
      canvas,
      getScene: () => scene,
      getTarget: () => detection,
      createRenderer: () => fakeRenderer(),
    });
    view.setMode(MINI_MODES.TARGET);
    const out = view.render(0);
    expect(out.rendered).toBe(true);
    expect(out.framing).toBe("target");
    expect(view.framing).toBe("target");
    const center = new THREE.Vector3();
    mesh.getWorldPosition(center);
    const toTarget = center.clone().sub(view.camera.position).normalize();
    const dir = new THREE.Vector3();
    view.camera.getWorldDirection(dir);
    expect(dir.dot(toTarget)).toBeCloseTo(1, 5);

    // Aynı sahne, hedef kipi YOK: kadraj içeriğe kurulur → mesafe daha büyük.
    const content = createLiveMiniView({
      canvas: miniCanvas(),
      getScene: () => scene,
      createRenderer: () => fakeRenderer(),
    });
    const contentOut = content.render(0);
    expect(contentOut.framing).toBe("content");
    expect(out.distance).toBeLessThan(contentOut.distance);
  });

  it("hedef yoksa içeriğe döner (uydurma hedef konumu yok)", () => {
    const { scene } = sceneWithTarget();
    const view = createLiveMiniView({
      canvas: miniCanvas(),
      getScene: () => scene,
      getTarget: () => null,
      createRenderer: () => fakeRenderer(),
    });
    view.setMode(MINI_MODES.TARGET);
    const out = view.render(0);
    expect(out.rendered).toBe(true);
    expect(out.framing).toBe("content");
  });
});
