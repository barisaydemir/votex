import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { state } from "../../app/state.js";
import { buildSupportPeakMarkers } from "../targetMarks.js";
import { createMagneticSurface, SUPPORT_PEAKS_GROUP } from "../gridRender.js";
import { peakAtPointer, peakCardFields } from "../supportPeakPick.js";
import { getPeakPicker, setPeakPicker } from "../../viewer/pick.js";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  preloadUnifiedPanel,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * supportPeakFocus.test.js — ısı görünümünün ZİRVE halkasına tıklama.
 *
 * Neden: halka "bu hücrede kaç ölçüm var?" sorusunu işaretliyordu ama yanıtı
 * yalnız paneli/lejantı okuyarak alınabiliyordu. Sözleşme:
 *
 *   1. Tıklama GERÇEK ray ile hücreyi çözer: dönen künye hücre koordinatı,
 *      ÖLÇÜLEN destek sayısı ve hücre boyudur; eşleşme yoksa null (uydurma hücre
 *      yok). Grup görünmezken (ısı kapalı) seçim YAPILMAZ.
 *   2. Kamera hücreye uçar ve kart aynı tıklamada açılır; kart desteği ölçülen
 *      sayıyla yazar, okunamayan değeri uydurmaz.
 *   3. 3B tıklama boru hattı zirve seçicisini ÖNCE çağırır (yapı seçimiyle aynı
 *      tıkta iki hedefe odaklanılmaz).
 *   4. Sahne/kamera hazır değilken odak kurulmaz ve kart basılmaz.
 *
 * Kamera başsız koşumda `flyCameraTo`nun kendi lerp'ini kullanır: kare kuyruğu
 * `flushFrames(maxRounds, now)` ile İLERİ bir zaman damgasıyla boşaltılır
 * (varsayılan `now = 0` uçuşu hiç ilerletmez).
 */

const VIEWPORT = Object.freeze({ width: 800, height: 600 });
// Ortografik kamera: NDC ↔ dünya eşlemesi kesin (ray yönü testte tahmin edilmez).
const HALF_HEIGHT_M = 5;
const HALF_WIDTH_M = HALF_HEIGHT_M * (VIEWPORT.width / VIEWPORT.height);

let panel = null;
let card = null;
let panelSink = null;

/** Kart yuvası: `renderPeakCard` yazar, `querySelector` null döner (düğme yok). */
function makeCardSink() {
  return { innerHTML: "", style: {}, querySelector: () => null };
}

/**
 * Zirvenin TEK olduğu 5×5 yüzey: yalnız (2,2) hücresi en yüksek desteğe sahip.
 * Hücre merkezi (0, 0) — ortografik kameranın tam ortası.
 */
function buildPeakSurface({ peakSupport = 9 } = {}) {
  const res = 5;
  const cells = [];
  for (let gy = 0; gy < res; gy += 1) {
    for (let gx = 0; gx < res; gx += 1) {
      const isPeak = gx === 2 && gy === 2;
      cells.push({
        gx,
        gy,
        nT: 1,
        pixelCount: isPeak ? peakSupport : 1 + ((gx + gy) % 4),
      });
    }
  }
  return createMagneticSurface(cells, { widthM: 10, lengthM: 10 }, 3, res);
}

/** Sahne + zirve grubu + ortografik kamera (tepeden, -y yönünde). */
function buildPeakScene(options = {}) {
  const stage = makeHybridStage(VIEWPORT);
  const mesh = buildPeakSurface(options);
  stage.scene.add(mesh);
  const peaks = buildSupportPeakMarkers(mesh, { visible: options.visible ?? true });
  mesh.add(peaks);
  const camera = new THREE.OrthographicCamera(
    -HALF_WIDTH_M,
    HALF_WIDTH_M,
    HALF_HEIGHT_M,
    -HALF_HEIGHT_M,
    0.1,
    100,
  );
  camera.position.set(0, 10, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const canvas = {
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      right: VIEWPORT.width,
      bottom: VIEWPORT.height,
    }),
  };
  return { stage, mesh, peaks, camera, renderer: { domElement: canvas } };
}

// Panel ön yüklemesi — gerekçe/ölçüm: helpers/headlessScene.js → preloadUnifiedPanel.
const panelModule = await preloadUnifiedPanel();

beforeEach(async () => {
  installDomStubs();
  card = makeCardSink();
  panelSink = { dataset: {}, style: {} };
  const baseGetElementById = globalThis.document.getElementById;
  globalThis.document.getElementById = (id) => {
    if (id === "unified-object-card") return card;
    if (id === "unified-panel") return panelSink;
    return baseGetElementById(id);
  };
  panel = panel || panelModule;
});

afterEach(() => {
  setPeakPicker(null);
  flushFrames(8, performance.now() + 5000);
  restoreDomStubs();
  clearHybridStage();
  card = null;
});

// ── 1. Ray ile hücre çözümü ─────────────────────────────────────

describe("zirve halkası seçimi", () => {
  it("halkaya tıklama hücre koordinatını, ÖLÇÜLEN desteği ve hücre boyunu döner", () => {
    const { stage, camera, renderer, peaks } = buildPeakScene();
    expect(peaks.userData.peakCount).toBe(1);
    const hit = peakAtPointer(VIEWPORT.width / 2, VIEWPORT.height / 2, {
      scene: stage.scene,
      camera,
      renderer,
    });
    expect(hit).not.toBeNull();
    expect(hit.gx).toBe(2);
    expect(hit.gy).toBe(2);
    // Destek ÖLÇÜLEN sayıdır (oran × maksimum), uydurma eşik değil.
    expect(hit.support).toBe(9);
    expect(hit.cellM).toBeCloseTo(2, 6);
    // Nokta hücrenin kendi plan konumunda (0, 0) ve yüzeyin az üstünde.
    expect(hit.point.x).toBeCloseTo(0, 6);
    expect(hit.point.z).toBeCloseTo(0, 6);
    expect(Math.abs(hit.point.y)).toBeGreaterThan(0);
  });

  it("görünmeyen zirve grubu ve ıskalayan tıklama seçim yapmaz", () => {
    const hidden = buildPeakScene({ visible: false });
    expect(peakAtPointer(VIEWPORT.width / 2, VIEWPORT.height / 2, {
      scene: hidden.stage.scene,
      camera: hidden.camera,
      renderer: hidden.renderer,
    })).toBeNull();
    clearHybridStage();

    // Halka görünürken merkezden 150 px uzak tıklama tolerans dışıdır
    // (tolerans hücre boyuna oranlı: 0.7 × 2 m = 1.4 m < 2.5 m).
    const visible = buildPeakScene();
    expect(peakAtPointer(VIEWPORT.width / 2, VIEWPORT.height / 2 + 150, {
      scene: visible.stage.scene,
      camera: visible.camera,
      renderer: visible.renderer,
    })).toBeNull();
  });

  it("gizli dünya katmanında (ata zinciri kapalı) seçim yapmaz", () => {
    const { stage, camera, renderer, peaks, mesh } = buildPeakScene();
    // Halka kendi bayrağıyla görünür ama dünya katmanı çizilmiyor
    // (ör. görünüm ELIC dünyasına geçti): seçim yapılmamalı.
    expect(peaks.visible).toBe(true);
    mesh.visible = false;
    mesh.updateMatrixWorld(true);
    expect(peakAtPointer(VIEWPORT.width / 2, VIEWPORT.height / 2, {
      scene: stage.scene,
      camera,
      renderer,
    })).toBeNull();
  });

  it("kart satırları desteği ölçülen sayıyla yazar, okunamayanı uydurmaz", () => {
    const rows = peakCardFields(
      { gx: 4, gy: 1, support: 12 },
      { surfaceSource: "elic" },
    );
    expect(rows.map((r) => r.label)).toEqual(["Hücre", "Destek", "Yüzey"]);
    expect(rows[0].value).toBe("sütun 5 · satır 2");
    expect(rows[1].value).toBe("12 ölçüm");
    expect(rows[2].value).toBe("ELIC görüntü grid'i");

    const unreadable = peakCardFields({}, { surfaceSource: "bilinmeyen" });
    expect(unreadable[0].value).toBe("koordinat okunamadı");
    expect(unreadable[1].value).toBe("destek okunamadı");
    expect(unreadable[2].value).toBe("kaynak okunamadı");
  });
});

// ── 2. Panel: odak + kart ───────────────────────────────────────

describe("zirve odak yolu", () => {
  it("kamerayı hücreye uçurur, kartta ÖLÇÜLEN destek sayısını gösterir", () => {
    const stage = makeHybridStage(VIEWPORT);
    const hit = {
      gx: 2,
      gy: 2,
      support: 9,
      cellM: 2,
      point: new THREE.Vector3(1, 0.06, -2),
    };
    const result = panel.focusPeakCell(hit);
    expect(result).toEqual({ focused: true, reason: null });

    // Uçuş sürelidir: kare kuyruğu ileri bir zaman damgasıyla koşulur.
    flushFrames(6, performance.now() + 5000);
    expect(stage.controls.target.distanceTo(hit.point)).toBeLessThan(0.01);
    expect(stage.camera.position.distanceTo(hit.point)).toBeLessThan(20);

    expect(card.style.display).toBe("");
    expect(card.innerHTML).toContain("Zirve hücresi");
    expect(card.innerHTML).toContain("sütun 3 · satır 3");
    expect(card.innerHTML).toContain("9 ölçüm");

    panel.closeObjectCard();
    expect(card.style.display).toBe("none");
    expect(card.innerHTML).toBe("");
  });

  it("sahne hazır değilken odak kurulmaz ve kart basılmaz", () => {
    clearHybridStage();
    const result = panel.focusPeakCell({
      gx: 0,
      gy: 0,
      support: 4,
      cellM: 1,
      point: new THREE.Vector3(0, 0, 0),
    });
    expect(result.focused).toBe(false);
    expect(result.reason).toContain("3B sahne");
    expect(card.innerHTML).toBe("");
  });
});

// ── 3. GERÇEK tıklama boru hattı (panel + pick.js) ───────────────

describe("3B tıklama boru hattı", () => {
  it("panel bağlanınca tuval dinleyicisi kurulur; halka tıklaması odak + kart üretir", () => {
    const stage = makeHybridStage(VIEWPORT);
    const mesh = buildPeakSurface();
    stage.scene.add(mesh);
    const peaks = buildSupportPeakMarkers(mesh, { visible: true });
    mesh.add(peaks);
    // Kamera merkez ışını zirvenin üstünden geçsin (kadraj testi değil, seçim).
    stage.camera.lookAt(0, 0, 0);
    stage.camera.updateMatrixWorld(true);

    const handlers = new Map();
    const canvas = {
      dataset: {},
      style: {},
      addEventListener: (type, fn) => handlers.set(type, fn),
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        width: VIEWPORT.width,
        height: VIEWPORT.height,
        right: VIEWPORT.width,
        bottom: VIEWPORT.height,
      }),
    };
    state.renderer = { domElement: canvas, render() {} };

    // HİBRİT tek başına açıldığında DTA yüzeyi kurulmamış olabilir: panelin
    // tuval dinleyicisini KENDİSİ kurması bu yüzden sözleşmedir.
    panel.bindUnifiedPanel();
    expect(getPeakPicker()).toBeTypeOf("function");
    expect(handlers.get("pointerdown")).toBeTypeOf("function");
    expect(handlers.get("pointerup")).toBeTypeOf("function");

    handlers.get("pointerdown")({ button: 0, clientX: 400, clientY: 300 });
    handlers.get("pointerup")({ button: 0, clientX: 400, clientY: 300, preventDefault() {} });
    flushFrames(8, performance.now() + 5000);

    // Kamera hücreye indi ve kart ÖLÇÜLEN desteği yazdı. Beklenen nokta
    // DÜNYA uzayıdır (yüzey 0.1 m yukarıda durur) — yerel vertex değil.
    const cellPoint = peaks.localToWorld(
      new THREE.Vector3(0, peaks.geometry.attributes.position.getY(0), 0),
    );
    expect(stage.controls.target.distanceTo(cellPoint)).toBeLessThan(0.01);
    expect(card.innerHTML).toContain("Zirve hücresi");
    expect(card.innerHTML).toContain("9 ölçüm");
    expect(card.innerHTML).toContain("sütun 3 · satır 3");
  });
});
