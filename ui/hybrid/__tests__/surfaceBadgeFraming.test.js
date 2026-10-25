import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { state } from "../../app/state.js";
import { HYBRID_MARKS_GROUP, refreshSurfaceBadge, renderHybridMarks } from "../targetMarks.js";
import { frameHybridContent } from "../viewFit.js";
import { rulerFacing } from "../sceneScale.js";
import { DEFAULT_DEPTH_M, FRAME_MAX_M, FRAME_MIN_M } from "../frameScale.js";
import { invalidate } from "../../viewer/scene.js";
import {
  billboardNdc,
  clearHybridStage,
  expectNdcInside,
  flushFrames,
  fogFactorAt,
  installDomStubs,
  makeHybridStage,
  moveCameraToQuarter,
  pendingFrames,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * surfaceBadgeFraming.test.js — HİBRİT sahnesi BAŞSIZ çizilir ve sahne içi
 * manyetik yüzey künyesinin kadrajda kaldığı doğrulanır.
 *
 * Neden: künye kameraya bakan kenarın DIŞINDA, cetvel düzlemine oranlı bir
 * satır yüksekliğiyle çizilir; kamera ise eskiden yalnız plan çerçevesine göre
 * kuruluyordu. Ölçüldü (bu testin ölçtüğü zincir): 10 × 10 m çerçevede künyenin
 * yarısı kadrajın solundan taşıyordu (NDC x −1.23…−0.48), 2 × 2 m'de cetvel
 * çerçevesinin 17 sprite'ından 14'ü kadraj dışındaydı. Kadraj artık çizilen
 * içerikten ve görüntü oranından türetilir (`viewFit.frameHybridContent`).
 *
 * Test NE yapar (gerçek kod yolları):
 *   1. `renderHybridMarks` gerçek HİBRİT içeriğini (manyetik yüzey + cetvel +
 *      hedef işaretleri + künye) THREE sahnesine çizer,
 *   2. `frameHybridContent` kameralı kadrajı kurar (analiz sonrası panelin
 *      çağırdığı fonksiyon),
 *   3. kamera başka ÇEYREĞE taşınır ve `invalidate()` ile GERÇEK kare döngüsü
 *      koşar (`scene.js` tick'i; künyeyi yeni yakın kenara taşıyan kanca orada
 *      çalışır),
 *   4. künyenin BILLBOARD köşeleri sahne kamerasıyla projeksiyona sokulur ve
 *      kadraj içinde kalması ölçülür.
 *
 * Sınır (dürüstçe): canvas metin ölçümü taklit edilir (Node'da 2D bağlam yok),
 * bu yüzden künye genişliği yaklaşıktır. Ölçüm kadraja göre YAPILIR, sabit
 * piksele göre değil: geniş metin künyeyi genişletir, fit kamerayı geri çeker.
 * Sahnenin sis zarfı (45–160 m) bu testin konusu DEĞİL demek yanlış olur: kadraj
 * içeriğe göre kurulunca kamera büyük çerçevelerde sisin ARKASINA geçiyor ve
 * harita tek renge dönüyordu (ölçüldü: 100 m çerçevede sis faktörü %100).
 * Bu yüzden burada hem "kadraj dışına taşmıyor" hem "çizilen içerik sisten
 * MUAF" ölçülür: sis faktörü = (d − near) / (far − near) ve içeriğin en uzak
 * köşesi (kamera uzaklığı + yarı köşegen) 0 sisle çizilmelidir.
 */

// Canvas/DOM taklidi, kare döngüsü kuyruğu ve projeksiyon yardımcıları
// `helpers/headlessScene.js`'te TEK kaynaktır (bu dosya yalnız senaryoyu kurar).

const RULER_FRAME_NAME = "hybridRulerFrame";

const VIEWPORTS = Object.freeze([
  { label: "4:3", width: 640, height: 480 },
  { label: "16:9", width: 1600, height: 900 },
  { label: "1:1", width: 800, height: 800 },
  { label: "3:4 (dar)", width: 600, height: 800 },
]);

/** Kameranın durabileceği dört çeyrek (operatör sahneyi döndürünce). */
const QUARTERS = Object.freeze([
  { label: "+x+z", x: 1, z: 1 },
  { label: "-x+z", x: -1, z: 1 },
  { label: "+x-z", x: 1, z: -1 },
  { label: "-x-z", x: -1, z: -1 },
]);

/** Metraj çerçevesi matrisi: girdi sözleşmesinin alt/üst ucu ve ara ölçüler. */
const FRAME_CASES = Object.freeze([
  { label: "en küçük kare", widthM: FRAME_MIN_M, lengthM: FRAME_MIN_M },
  { label: "küçük kare", widthM: 2, lengthM: 2 },
  { label: "küçük kare (6 m)", widthM: 6, lengthM: 6 },
  { label: "küçük dikdörtgen", widthM: 10, lengthM: 15 },
  { label: "havuz (kare)", widthM: 30, lengthM: 30 },
  { label: "saha 44 × 22", widthM: 44, lengthM: 22 },
  { label: "geniş saha", widthM: 60, lengthM: 40 },
  { label: "uzun ince", widthM: 100, lengthM: 8 },
  { label: "dik ince", widthM: 8, lengthM: 100 },
  { label: "en büyük dikdörtgen", widthM: FRAME_MAX_M, lengthM: 4 },
  { label: "en büyük kare", widthM: FRAME_MAX_M, lengthM: FRAME_MAX_M },
]);

const SURFACE = Object.freeze({
  source: "elic",
  filled: 2143,
  extent: { widthM: 100, lengthM: 60 },
  // Isı görünümü açıkken künye bir satır daha taşır (destek aralığı): kadraj
  // kontrolü EN UZUN plakayla koşar — satır eklendiğinde de kadraj içinde
  // kalmalı. Görünüm kapalıyken satır üretilmez (`sceneScale.test.js`).
  heat: Object.freeze({ active: true, summary: Object.freeze({ min: 1, max: 9, missing: 0 }) }),
});

/** Sahneyi/`state`i sıfırla ve künye modelini kur. */
function setupScene(viewport) {
  return makeHybridStage({ width: viewport.width, height: viewport.height });
}

function badgeOf(scene) {
  const marks = scene.getObjectByName(HYBRID_MARKS_GROUP);
  const frame = marks?.getObjectByName(RULER_FRAME_NAME);
  if (!frame) return null;
  return frame.children.find((child) => child.userData?.surfaceBadge) || null;
}

/** Sahnedeki künye plakalarının sayısı (sızan/eskiyen plaka olmamalı). */
function badgeCount(scene) {
  let count = 0;
  scene.traverse((obj) => {
    if (obj.isSprite && obj.userData?.surfaceBadge) count += 1;
  });
  return count;
}

/**
 * Bir çerçeve/görünüm/çeyrek kombinasyonunu başsız çiz ve künyeyi ölç.
 * @returns {{ndc:Object, badge:THREE.Sprite, frameWidthM:number, cameraQuarter:Object}}
 */
function renderCase({ frame, viewport, quarter }) {
  const { scene, camera } = setupScene(viewport);
  const surface = { ...SURFACE, frame: { widthM: frame.widthM, lengthM: frame.lengthM } };
  const drawn = renderHybridMarks(scene, {
    widthM: frame.widthM,
    lengthM: frame.lengthM,
    depthM: DEFAULT_DEPTH_M,
    surface,
  });
  expect(drawn.ruler).toBe(true);
  expect(drawn.surfaceLines.length).toBeGreaterThan(0);
  // Isı satırı künyenin parçası (plaka 4 satır) — kadraj bununla ölçülür.
  expect(drawn.surfaceLines.some((line) => line.includes("ısı: destek 1–9 ölçüm"))).toBe(true);
  flushFrames();

  const fit = frameHybridContent({
    camera,
    controls: state.controls,
    root: scene,
    world: "hybrid",
  });
  expect(fit.fitted).toBe(true);

  moveCameraToQuarter(camera, quarter, fit.center);
  invalidate();
  flushFrames();

  const badge = badgeOf(scene);
  expect(badge, `künye çizilmedi (${frame.widthM}×${frame.lengthM})`).toBeTruthy();
  expect(badgeCount(scene), "sahnede tek künye plakası olmalı").toBe(1);
  return { ndc: billboardNdc(badge, camera), badge, scene, camera, fit };
}

describe("HİBRİT yüzey künyesi kadrajı (başsız sahne)", () => {
  beforeEach(() => {
    installDomStubs();
  });

  afterEach(() => {
    restoreDomStubs();
    clearHybridStage();
  });

  it("sahne gerçekten çizilir (kare döngüsü koşar)", () => {
    const { frames } = setupScene(VIEWPORTS[0]);
    renderHybridMarks(state.scene, {
      widthM: 30,
      lengthM: 30,
      depthM: DEFAULT_DEPTH_M,
      surface: { ...SURFACE, frame: { widthM: 30, lengthM: 30 } },
    });
    flushFrames();
    expect(frames()).toBeGreaterThan(0);
    // Render-on-demand: çizim gerekmiyorken döngü KENDİNİ durdurur (kuyruk boşalır).
    expect(pendingFrames()).toBe(0);
  });

  describe.each(FRAME_CASES)("çerçeve $label ($widthM × $lengthM m)", (frame) => {
    it("her görünüm oranında ve her çeyrekte kadraj içinde kalır", () => {
      for (const viewport of VIEWPORTS) {
        for (const quarter of QUARTERS) {
          const context = `${frame.widthM}×${frame.lengthM} m · ${viewport.label} · çeyrek ${quarter.label}`;
          const { ndc, badge, camera, scene, fit } = renderCase({ frame, viewport, quarter });
          const facing = rulerFacing(camera.position);

          // Yerleşim sözleşmesi: yakın kenarın DIŞINDA, haritanın üstünde.
          expect(Math.abs(badge.position.x), `${context} · künye kenar ortasında değil`).toBeLessThan(1e-9);
          expect(
            Math.sign(badge.position.z),
            `${context} · künye kameraya bakan kenara taşınmadı`,
          ).toBe(facing.labelZ);
          expect(
            Math.abs(badge.position.z),
            `${context} · künye çerçeve kenarının dışında değil`,
          ).toBeGreaterThan(frame.lengthM / 2);
          expect(
            badge.position.y,
            `${context} · künye cetvel düzleminin üstünde değil`,
          ).toBeGreaterThan(1);

          expectNdcInside(ndc, context);

          // Sis: kamera ve ÇİZİLEN içerik sisin arkasında kalmamalı. Zarf
          // kadrajdan türetilmezse büyük çerçevelerde harita tek renk olurdu
          // (eski sabit zarf: 500 m çerçevede kamera 441 m → sis %100).
          expect(
            fogFactorAt(fit.distance, scene.fog),
            `${context} · kamera sisin arkasında (sis ${(fogFactorAt(fit.distance, scene.fog) * 100).toFixed(0)}%)`,
          ).toBe(0);
          expect(
            fogFactorAt(fit.distance + fit.size.length() / 2, scene.fog),
            `${context} · içeriğin en uzak köşesi sisli`,
          ).toBe(0);
          expect(
            scene.fog.far,
            `${context} · sis içeriğin ötesinde çalışmıyor`,
          ).toBeGreaterThan(fit.distance + fit.size.length() / 2);
        }
      }
    });
  });

  it("kamera çeyrek değiştirince künye YENİ kenara kurulur (eski plaka bırakılmaz)", () => {
    const { scene, camera } = setupScene(VIEWPORTS[0]);
    renderHybridMarks(scene, {
      widthM: 30,
      lengthM: 30,
      depthM: DEFAULT_DEPTH_M,
      surface: { ...SURFACE, frame: { widthM: 30, lengthM: 30 } },
    });
    flushFrames();
    const fit = frameHybridContent({ camera, controls: state.controls, root: scene, world: "hybrid" });
    expect(fit.fitted).toBe(true);

    const seen = new Set();
    for (const quarter of QUARTERS) {
      moveCameraToQuarter(camera, quarter, fit.center);
      invalidate();
      flushFrames();
      const badge = badgeOf(scene);
      expect(badge).toBeTruthy();
      expect(badgeCount(scene)).toBe(1);
      expect(badge.position.z).toBeCloseTo(rulerFacing(camera.position).labelZ * Math.abs(badge.position.z), 1e-9);
      // Her çeyrekte YENİ plaka: eski plaka kadrajda kalmıyor.
      expect(seen.has(badge)).toBe(false);
      seen.add(badge);
      expectNdcInside(billboardNdc(badge, camera), `çeyrek ${quarter.label}`);
    }
    expect(seen.size).toBe(QUARTERS.length);
  });

  it("aynı çeyrekte kare yeniden çizilince künye yeniden KURULMAZ (boşa iş yok)", () => {
    const { scene, camera } = setupScene(VIEWPORTS[0]);
    renderHybridMarks(scene, {
      widthM: 30,
      lengthM: 30,
      depthM: DEFAULT_DEPTH_M,
      surface: { ...SURFACE, frame: { widthM: 30, lengthM: 30 } },
    });
    flushFrames();
    frameHybridContent({ camera, controls: state.controls, root: scene, world: "hybrid" });
    const before = badgeOf(scene);
    invalidate();
    flushFrames();
    invalidate();
    flushFrames();
    expect(badgeOf(scene)).toBe(before);
  });

  it("temsili sahnede künye okunur boyutta kalır (kadrajı küçülterek geçemez)", () => {
    const viewport = VIEWPORTS[0];
    const { ndc } = renderCase({
      frame: { widthM: 30, lengthM: 30 },
      viewport,
      quarter: QUARTERS[0],
    });
    const heightPx = ((ndc.y[1] - ndc.y[0]) / 2) * viewport.height;
    const widthPx = ((ndc.x[1] - ndc.x[0]) / 2) * viewport.width;
    expect(heightPx).toBeGreaterThanOrEqual(16);
    // Künye haritayı kaplamaz: ekran genişliğinin yarısından azı.
    expect(widthPx).toBeLessThan(viewport.width * 0.5);
  });

  it("ısı satırı SONRADAN eklenince künye kadrajda kalır, kamera kıpırdamaz", () => {
    const heat = { active: true, summary: { min: 1, max: 9, missing: 0 } };
    for (const frame of [{ widthM: 2, lengthM: 2 }, { widthM: 10, lengthM: 15 }, { widthM: 30, lengthM: 30 }, { widthM: 100, lengthM: 8 }]) {
      for (const viewport of VIEWPORTS) {
        const context = `${frame.widthM}×${frame.lengthM} m · ${viewport.label} · ısı sonradan açık`;
        const { scene, camera } = setupScene(viewport);
        const surface = { ...SURFACE, heat: undefined, frame: { widthM: frame.widthM, lengthM: frame.lengthM } };
        renderHybridMarks(scene, {
          widthM: frame.widthM,
          lengthM: frame.lengthM,
          depthM: DEFAULT_DEPTH_M,
          surface,
        });
        flushFrames();
        const fit = frameHybridContent({ camera, controls: state.controls, root: scene, world: "hybrid" });
        expect(fit.fitted).toBe(true);
        const cameraBefore = camera.position.clone();
        const before = badgeOf(scene);
        expect(before).toBeTruthy();

        // Isı geçişi yalnız plakayı değiştirir; kadraj TAZELENMEZ.
        refreshSurfaceBadge({ ...surface, heat });
        flushFrames();

        const badge = badgeOf(scene);
        expect(badge, context).toBeTruthy();
        expect(badge).not.toBe(before);
        expect(badgeCount(scene), `${context} · sahneye ek künye sızdı`).toBe(1);
        expect(camera.position.equals(cameraBefore), `${context} · kamera oynadı`).toBe(true);
        expectNdcInside(billboardNdc(badge, camera), context);
      }
    }
  });

  it("künye modeli yoksa plaka ÜRETİLMEZ (uydurma etiket yok)", () => {
    const { scene, camera } = setupScene(VIEWPORTS[0]);
    const drawn = renderHybridMarks(scene, {
      widthM: 30,
      lengthM: 30,
      depthM: DEFAULT_DEPTH_M,
      surface: { source: "elic", filled: 0, frame: { widthM: 30, lengthM: 30 } },
    });
    flushFrames();
    expect(drawn.surfaceLines).toEqual([]);
    expect(badgeOf(scene)).toBeNull();
    frameHybridContent({ camera, controls: state.controls, root: scene, world: "hybrid" });
    invalidate();
    flushFrames();
    expect(badgeOf(scene)).toBeNull();
  });
});
