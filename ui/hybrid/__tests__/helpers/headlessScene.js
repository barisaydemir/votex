/**
 * headlessScene.js — başsız 3B test koşum altyapısı (TEK kaynak).
 *
 * HİBRİT sahnesini Node'da çizen testler üç şeye ihtiyaç duyar:
 *   1. **canvas/DOM taklidi** — `makeTextSprite`/`makeSurfaceBadge` yazı
 *      genişliğini canvas'tan ölçer, `scene.js` `requestAnimationFrame` kullanır;
 *      Node'da ikisi de yok. Stub'lar YALNIZ ölçü/çizim çağrılarını karşılar.
 *   2. **kare döngüsü** — gerçek rAF ASENKRONdur; senkron stub `rafId`yi kilitler
 *      ve sonraki `invalidate()` çağrıları hiç koşmaz (render-on-demand döngüsü
 *      `scene.js`'te böyle kurulmuş). Kuyruk + açık boşaltma tarayıcı
 *      davranışını birebir taklit eder; cameraya bağlı yerleşimler (cetvel/künye
 *      yönü) YALNIZ kare koşarken güncellenir.
 *   3. **projeksiyon yardımcıları** — "kadraj içinde mi" iddiası NDC köşeleriyle
 *      ölçülür (billboard sprite köşeleri ve kutu köşeleri).
 *
 * Bu dosya çizim/ölçüm kararı VERMEZ; sahne kurulumu (hangi içerik, hangi
 * görünüm oranı, hangi çeyrek) testin kendisinde kalır. İkinci bir canvas/rAF
 * stub'ı ya da ikinci bir NDC iddiası yazma — testleri buraya bağla.
 *
 * Stub'ların kapsamı ÖLÇÜLEREK büyür: `localStorage` ve yazma yapan birkaç
 * düğüm, panel modüllerini (`ui/hybrid/unifiedPanel.js` → `ui/ai/aiClient.js`
 * yüklemede `localStorage` okur; `flyCameraTo` → `setStatus` `#status`a koşulsuz
 * yazar) Node'da içe aktarılabilir kılmak için eklendi. Sahte düğüm yalnız
 * `WRITABLE_DOM_IDS` içindeki ID'ler içindir; ötekiler `null` döner, böylece DOM
 * ağırlıklı panel yolları kendini kapatır (gerçek uygulamada da öyle davranır).
 */
import { expect } from "vitest";
import * as THREE from "three";
import { state } from "../../../app/state.js";
import { DEFAULT_FOG_FAR_M, DEFAULT_FOG_NEAR_M } from "../../viewFit.js";

// ── canvas taklidi ──

/** 2D bağlamı olmayan Node için ölçü/çizim çağrılarını karşılayan canvas. */
export function makeCanvasStub() {
  const canvas = { width: 300, height: 150, style: {} };
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowColor: "",
    shadowBlur: 0,
    measureText(text) {
      const px = Number.parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] || "40");
      // Kalın sans-serif için kaba genişlik (0.62 px / karakter / px).
      return { width: String(text ?? "").length * 0.62 * px };
    },
    fillRect() {},
    strokeRect() {},
    fillText() {},
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    // `ui/viewer/labels.js` → roundRect yuvarlatılmış köşe için kullanır.
    arcTo() {},
    closePath() {},
    clearRect() {},
    drawImage() {},
  };
  canvas.getContext = () => ctx;
  return canvas;
}

// ── DOM + rAF taklidi ──

let savedGlobals = null;
let rafQueue = [];
let rafId = 0;

/** Koşulsuz yazan (null kontrolü olmayan) düğümler — bkz. dosya başlığı. */
const WRITABLE_DOM_IDS = new Set(["status"]);

/** Minimal "yazılabilir" sahte düğüm (yalnız metin yuvası). */
function textSink() {
  return { textContent: "", innerHTML: "", style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false } };
}

/** localStorage taklidi (aiClient modül yüklemede okur). */
function makeLocalStorageStub() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
}

/**
 * `document`/`window`/`requestAnimationFrame` taklitlerini kur.
 * rAF SENKRON çağırmaz: kareyi `flushFrames()` boşaltır.
 */
export function installDomStubs() {
  if (!savedGlobals) {
    savedGlobals = {
      document: globalThis.document,
      window: globalThis.window,
      localStorage: globalThis.localStorage,
      requestAnimationFrame: globalThis.requestAnimationFrame,
      cancelAnimationFrame: globalThis.cancelAnimationFrame,
    };
  }
  rafQueue = [];
  rafId = 0;
  globalThis.document = {
    getElementById: (id) => (WRITABLE_DOM_IDS.has(id) ? textSink() : null),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) =>
      tag === "canvas" ? makeCanvasStub() : { style: {}, setAttribute() {}, appendChild() {} },
    addEventListener() {},
    removeEventListener() {},
  };
  // Dinleyiciler SAKLANIR: panelin tuş kuralı (Escape ile odağı bırak) ancak
  // gerçekten bağlanan fonksiyon çağrılarak ölçülebilir; yutan taklit testi
  // "bağlandı mı" sorusuna cevap veremezdi.
  globalThis.window = {
    devicePixelRatio: 1,
    _listeners: {},
    addEventListener(type, fn) {
      (this._listeners[type] = this._listeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this._listeners[type] || [];
      this._listeners[type] = list.filter((item) => item !== fn);
    },
    /** Test yardımcısı: bağlı dinleyicilere olay verir (DOM gibi). */
    dispatchEvent(event) {
      for (const fn of [...(this._listeners[event?.type] || [])]) fn(event);
      return true;
    },
  };
  globalThis.localStorage = makeLocalStorageStub();
  globalThis.requestAnimationFrame = (cb) => {
    rafQueue.push({ id: (rafId += 1), cb });
    return rafId;
  };
  globalThis.cancelAnimationFrame = (id) => {
    rafQueue = rafQueue.filter((frame) => frame.id !== id);
  };
}

/** Kurulan taklitleri geri al ve kuyruğu boşalt (testler arası sızma olmasın). */
export function restoreDomStubs() {
  for (const [key, value] of Object.entries(savedGlobals || {})) {
    if (value === undefined) delete globalThis[key];
    else globalThis[key] = value;
  }
  savedGlobals = null;
  rafQueue = [];
}

/** Kuyrukta bekleyen kare sayısı (döngü durdu mu?). */
export function pendingFrames() {
  return rafQueue.length;
}

/**
 * Bekleyen kareleri AT — taklitleri YENİDEN KURMADAN testler arası izolasyon.
 * `installDomStubs` her çağrıda kuyruğu sıfırlar; dosya başına bir kez kurulum
 * yapan testler (objectListScope) bu ucuz sıfırlamayı `afterEach` sonunda
 * çağırır: `flushFrames` tur sınırına takılıp kalan kareler bir sonraki testte
 * (sahnesi indirilmişken) koşmaz.
 */
export function resetFrames() {
  rafQueue = [];
}

/**
 * Kuyruktaki kareleri koş. `tick` kendini yeniden kuyruğa ekler; çizim
 * gerekmiyorsa (needsRender/moved=false) döngü durur — bu yüzden tur sınırı var.
 *
 * `now` kareye verilen zaman damgasıdır. Varsayılan 0 "zaman geçmiyor" demektir;
 * SÜRELİ animasyonlar (ör. `labels.flyCameraTo` uçuşu `performance.now()`
 * temelli lerp yapar) 0 ile hiç ilerlemez. Uçuşu tamamlamak için çağrı anındaki
 * saatten büyük bir değer ver: `flushFrames(6, performance.now() + 5000)`.
 */
export function flushFrames(maxRounds = 4, now = 0) {
  for (let round = 0; round < maxRounds && rafQueue.length > 0; round += 1) {
    const queued = rafQueue;
    rafQueue = [];
    for (const frame of queued) frame.cb(now);
  }
}

/** Çizim sayan sahte renderer — "sahne gerçekten çizildi mi" ölçüsü. */
function makeCountingRenderer() {
  let frames = 0;
  return {
    renderer: {
      render() {
        frames += 1;
      },
    },
    frames: () => frames,
  };
}

// ── projeksiyon yardımcıları ──

/** Kenar uzunlukları `size`, merkezi `center` olan kutu. */
export function boxAt(size, center = { x: 0, y: 0, z: 0 }) {
  const half = { x: size.x / 2, y: size.y / 2, z: size.z / 2 };
  return new THREE.Box3(
    new THREE.Vector3(center.x - half.x, center.y - half.y, center.z - half.z),
    new THREE.Vector3(center.x + half.x, center.y + half.y, center.z + half.z),
  );
}

/** Kutunun SEKİZ köşesinin NDC izdüşümü (dışbükeylik: köşeler içeride → kutu içeride). */
export function boxCornerNdc(box, camera) {
  camera.updateMatrixWorld();
  const out = [];
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        out.push(new THREE.Vector3(x, y, z).project(camera));
      }
    }
  }
  return out;
}

/** NDC noktalarının [min, max] aralıkları. */
function ndcRange(points) {
  return {
    x: [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x))],
    y: [Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y))],
    z: [Math.min(...points.map((p) => p.z)), Math.max(...points.map((p) => p.z))],
  };
}

/** Kutunun kadraj (NDC) aralıkları. */
export function boxNdc(box, camera) {
  return ndcRange(boxCornerNdc(box, camera));
}

/**
 * Sprite'ı billboard köşeleriyle projeksiyona sok. Üç, sprite'ları kameranın
 * sağ/yukarı eksenlerinde çizer — köşeler bu eksenlerde ±ölçek/2'dir.
 */
export function billboardNdc(sprite, camera) {
  camera.updateMatrixWorld();
  const matrix = camera.matrixWorld;
  const right = new THREE.Vector3().setFromMatrixColumn(matrix, 0).normalize();
  const up = new THREE.Vector3().setFromMatrixColumn(matrix, 1).normalize();
  const pos = sprite.getWorldPosition(new THREE.Vector3());
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) =>
    pos
      .clone()
      .addScaledVector(right, (sx * sprite.scale.x) / 2)
      .addScaledVector(up, (sy * sprite.scale.y) / 2),
  );
  return ndcRange(corners.map((corner) => corner.clone().project(camera)));
}

/** Kadraj iddiası: NDC aralıkları görünür hacmin içinde mi? */
export function expectNdcInside(ndc, context) {
  expect(ndc.x[0], `${context} · sol kenardan taşıyor (NDC x ${ndc.x[0].toFixed(3)})`).toBeGreaterThanOrEqual(-1);
  expect(ndc.x[1], `${context} · sağ kenardan taşıyor (NDC x ${ndc.x[1].toFixed(3)})`).toBeLessThanOrEqual(1);
  expect(ndc.y[0], `${context} · alt kenardan taşıyor (NDC y ${ndc.y[0].toFixed(3)})`).toBeGreaterThanOrEqual(-1);
  expect(ndc.y[1], `${context} · üst kenardan taşıyor (NDC y ${ndc.y[1].toFixed(3)})`).toBeLessThanOrEqual(1);
  // Ön/arka kırpma düzlemleri: `far` içeriği kapsar (kesilme yok).
  expect(ndc.z[0], `${context} · arka kırpma düzleminin ötesinde (NDC z ${ndc.z[0].toFixed(3)})`).toBeGreaterThanOrEqual(-1);
  expect(ndc.z[1], `${context} · arka kırpma düzleminin ötesinde (NDC z ${ndc.z[1].toFixed(3)})`).toBeLessThanOrEqual(1);
}

/** Kadraj iddiası: kutunun tüm köşeleri görünür hacimde mi? */
export function expectBoxInsideFraming(box, camera, context) {
  expectNdcInside(boxNdc(box, camera), context);
}

// ── sahne yardımcıları ──

/**
 * Uygulamadaki sahne bootstrap'ı: `state.scene/camera/controls/renderer`
 * kurulur (kamera varsayılan izometrik bakışta durur). Sis zarfı VARSAYILAN
 * olarak konur — `ui/viewer/scene.js` 45/160 kullanır ve kadraj onu içeriğe
 * göre kurar; zarf yoksa büyük çerçevede harita sisin arkasında kalır.
 *
 * @param {{width?:number, height?:number, fog?:boolean,
 *   position?:{x:number,y:number,z:number}}} [options]
 * @returns {{scene:THREE.Scene, camera:THREE.PerspectiveCamera, controls:Object, frames:() => number}}
 */
export function makeHybridStage({
  width = 640,
  height = 480,
  fog = true,
  position = { x: 26, y: 18, z: 30 },
} = {}) {
  const scene = new THREE.Scene();
  if (fog) scene.fog = new THREE.Fog(0x080c10, DEFAULT_FOG_NEAR_M, DEFAULT_FOG_FAR_M);
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 500);
  camera.position.set(position.x, position.y, position.z);
  const counter = makeCountingRenderer();
  state.scene = scene;
  state.camera = camera;
  state.controls = { target: new THREE.Vector3(), update: () => {} };
  state.renderer = counter.renderer;
  return { scene, camera, controls: state.controls, frames: counter.frames };
}

/**
 * HİBRİT panelini ön yükle: DOM taklidini kurar ve `unifiedPanel`i üst düzey
 * `await` ile COLLECT aşamasında yükler.
 *
 * Neden böyle: modül import anında `localStorage`/`#status` ister → taklit önce
 * kurulmalı. Import hook içinde `await` edilirse süresi `hookTimeout`a sayılır
 * (ölçüldü, 20 yakıcı: 3,9–8,8 s); COLLECT'e taşınınca hook < 50 ms kalır.
 * Çağrı dosya düzeyinde olmalı: `const panelModule = await preloadUnifiedPanel();`
 */
export async function preloadUnifiedPanel() {
  installDomStubs();
  return import("../../unifiedPanel.js");
}

/** Kurulan sahneyi `state`ten indir (testler arası sızma olmasın). */
export function clearHybridStage() {
  state.scene = null;
  state.camera = null;
  state.controls = null;
  state.renderer = null;
}

/** Sis faktörü (0 = net, 1 = tamamen sisli). Zarf yoksa 0. */
export function fogFactorAt(distance, fog) {
  if (!fog) return 0;
  const near = Number(fog.near) || 0;
  const far = Number(fog.far) || 0;
  if (!(far > near)) return 0;
  return Math.min(1, Math.max(0, (distance - near) / (far - near)));
}

/**
 * Kamerayı verilen çeyreğe taşı (içeriğin merkezine bakarak) — operatör
 * sahneyi döndürdüğünde kameraya bağlı yerleşimlerin yeniden kurulması için.
 */
export function moveCameraToQuarter(camera, quarter, center) {
  const offset = camera.position.clone().sub(center);
  camera.position.set(
    center.x + offset.x * quarter.x,
    center.y + offset.y,
    center.z + offset.z * quarter.z,
  );
  camera.lookAt(center);
  camera.updateMatrixWorld();
}
