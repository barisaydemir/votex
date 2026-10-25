import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { state } from "../../app/state.js";
import {
  HYBRID_DEPTH_LAYERS_GROUP,
  HYBRID_MARKS_GROUP,
  renderHybridMarks,
} from "../targetMarks.js";
import { addHintsToScene } from "../hybridHints.js";
import { boxExtendsOutside, contentBoxForWorld, frameHybridContent } from "../viewFit.js";
import { DEFAULT_DEPTH_M } from "../frameScale.js";
import {
  expectBoxInsideFraming,
  flushFrames,
  installDomStubs,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * layerRefit.test.js — katman aç/kapa çizilen içeriği değiştirir; kadraj da
 * değişime uymalı.
 *
 * Neden: kadraj ÇİZİLEN katmanlardan türetilir (`viewFit.contentBoxForWorld`
 * yalnız GÖRÜNÜR nesneleri sayar). İpuçları gizliyken (kayıtlı tercih
 * `hints3dVisible: false`) kurulan kadraj, sonradan açılan ipuçlarını
 * kapsamaz. Ölçüldü (30 × 30 m çerçeve, 20 m derinlikte ipucu): açılan ipucunun
 * topu ve kılavuz çizgisi kutunun 10.85 m ALTINDA, kenardaki top 0.72 m
 * yanında kalıyordu.
 *
 * Test NE yapar (gerçek kod yolları): `renderHybridMarks` HİBRİT içeriğini
 * çizer, `addHintsToScene` gerçek ipucu grubunu ekler, kutu gerçek
 * `contentBoxForWorld` ile ölçülür ve tazeleme gerçek `frameHybridContent` ile
 * kurulur. `boxExtendsOutside` panel kararının saf parçasıdır: kamera YALNIZ
 * içerik büyüdüyse oynatılır.
 *
 * Sınır: panel bağlayıcısının tek satırlık çağrısı (refitIfContentGrew) DOM
 * ağırlıklı analiz akışında olduğu için burada koşmaz; bu test kararın
 * GİRDİLERİNİ (kutu büyüdü mü) ve sonucun doğruluğunu (yeni içerik kadrajda)
 * ölçer.
 */

// Canvas/DOM taklidi, kare döngüsü ve projeksiyon iddiaları
// `helpers/headlessScene.js`'te TEK kaynaktır (bu dosya senaryoyu kurar).

beforeEach(() => {
  installDomStubs();
});

afterEach(() => {
  restoreDomStubs();
  state.scene = null;
  state.camera = null;
  state.controls = null;
  state.renderer = null;
});

/**
 * Sahneyi kur: cetvel + künye + (verilirse) ipucu grubu.
 *
 * `addHintsToScene` sonunda `applyLayerVisibility()` çağırır; bu, rail'in AKTİF
 * modülüne göre çalışır ve headless testte modül "image" olduğu için hibrit
 * katmanları gizler. Uygulamada HİBRİT sekmesinde `world=hybrid` + İPUÇLARI
 * açıkken rail'in yazdığı durum şudur; testte aynısı elle kurulur.
 */
function buildScene({ widthM = 30, lengthM = 30, hints = [] } = {}) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x080c10, 45, 160);
  const camera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 500);
  camera.position.set(26, 18, 30);
  state.scene = scene;
  state.camera = camera;
  state.controls = { target: new THREE.Vector3(), update: () => {} };
  state.renderer = { render() {} };

  renderHybridMarks(scene, {
    widthM,
    lengthM,
    depthM: DEFAULT_DEPTH_M,
    surface: { source: "elic", filled: 500, frame: { widthM, lengthM } },
  });
  let hintGroup = null;
  if (hints.length > 0) {
    hintGroup = addHintsToScene(scene, hints, { poolSizeM: 30 });
    scene.traverse((obj) => {
      const layer = obj.userData?.votexLayer;
      if (layer === "hybrid" || layer === "hybrid-hints") obj.visible = true;
    });
  }
  // Uygulamadaki gibi GERÇEK kare döngüsünü koştur: kameraya bağlı yerleşimler
  // (cetvel çerçevesi, künye) yalnız tick'te kurulur.
  flushFrames();
  return { scene, camera, hintGroup };
}

/** Çerçeve sınırında ve DERİN iki ipucu: gizliyken kurulan kadraj kapsamaz. */
const EDGE_HINTS = Object.freeze([
  { type: "consensus", x: 15, y: 15, depth: 5, confidence: 0.9 },
  { type: "imageStrong", x: -15, y: -15, depth: 20, confidence: 0.7 },
  { type: "uncertain", x: 15, y: -15, depth: 2, confidence: 0.5 },
]);

function refit(scene, camera) {
  return frameHybridContent({ camera, controls: state.controls, root: scene, world: "hybrid" });
}

describe("katman aç/kapa kadrajı tazeler (yalnız içerik büyüdüyse)", () => {
  it("ipuçları gizliyken kurulan kadraj sonradan açılan ipuçlarını KAPSAMAZ", () => {
    const { scene, camera, hintGroup } = buildScene({ hints: EDGE_HINTS });
    hintGroup.visible = false;
    const before = contentBoxForWorld(scene, "hybrid");
    const fit = refit(scene, camera);
    expect(fit.fitted).toBe(true);

    hintGroup.visible = true;
    const after = contentBoxForWorld(scene, "hybrid");

    // Ölçülen regresyon: 20 m derinlikteki ipucu, 10 m'lik çözülen derinlik
    // ekseninin 10.85 m altında kalır.
    expect(boxExtendsOutside(after, before)).toBe(true);
    expect(before.min.y - after.min.y).toBeGreaterThanOrEqual(9.5);
    // En derin nokta kadrajın altında: bu yüzden tazeleme gerekir.
    expect(after.min.y).toBeLessThan(before.min.y);
  });

  it("tazeleme sonrası yeni içerik (ipucu topu + kılavuz) kadrajın İÇİNDE olur", () => {
    const { scene, camera, hintGroup } = buildScene({ hints: EDGE_HINTS });
    hintGroup.visible = true;
    const after = contentBoxForWorld(scene, "hybrid");
    const fit = refit(scene, camera);
    expect(fit.fitted).toBe(true);
    expectBoxInsideFraming(after, camera, "ipuçları açık");
    // Künye/cetvel de (hybrid katmanı) kadrajda kalır.
    expectBoxInsideFraming(contentBoxForWorld(scene, "hybrid"), camera, "hibrit katmanı");
  });

  it("içerik BÜYÜMEDİYSE kamera oynatılmaz (gereksiz tazeleme yok)", () => {
    const { scene, hintGroup } = buildScene({ hints: EDGE_HINTS });
    // Açıkken ölç, sonra gizle: küçülen içerik tazeleme istemez.
    const withHints = contentBoxForWorld(scene, "hybrid");
    hintGroup.visible = false;
    const withoutHints = contentBoxForWorld(scene, "hybrid");
    expect(boxExtendsOutside(withoutHints, withHints)).toBe(false);
    // Aynı içerik (eşit kutular) da tazeleme istemez.
    expect(boxExtendsOutside(withHints.clone(), withHints)).toBe(false);
    // Kıpırdatacak içerik yoksa karar false.
    expect(boxExtendsOutside(new THREE.Box3(), withHints)).toBe(false);
    expect(boxExtendsOutside(null, withHints)).toBe(false);
  });

  it("derinlik katmanları kutu büyütmez (havuz kutusunun içindedir)", () => {
    const { scene } = buildScene();
    const layers = scene.getObjectByName(HYBRID_MARKS_GROUP)?.getObjectByName(HYBRID_DEPTH_LAYERS_GROUP);
    expect(layers, "katman grubu çizilmedi").toBeTruthy();
    expect(layers.userData.layerCount).toBeGreaterThan(0);

    layers.visible = true;
    const withLayers = contentBoxForWorld(scene, "hybrid");
    layers.visible = false;
    const withoutLayers = contentBoxForWorld(scene, "hybrid");
    expect(boxExtendsOutside(withLayers, withoutLayers)).toBe(false);
    // Kutu gerçekten aynı (düzlemler çerçeve × derinlik ekseni içindedir).
    expect(withLayers.min.y).toBeCloseTo(withoutLayers.min.y, 6);
    expect(withLayers.max.x).toBeCloseTo(withoutLayers.max.x, 6);
  });

  it("ölçülemeyen kadraj (boş eski kutu) tazeleme gerektirir", () => {
    const { scene } = buildScene({ hints: EDGE_HINTS });
    expect(boxExtendsOutside(contentBoxForWorld(scene, "hybrid"), new THREE.Box3())).toBe(true);
    expect(boxExtendsOutside(contentBoxForWorld(scene, "hybrid"), null)).toBe(true);
  });
});
