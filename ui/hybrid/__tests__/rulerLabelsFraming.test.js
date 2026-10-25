import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { state } from "../../app/state.js";
import { HYBRID_MARKS_GROUP, renderHybridMarks } from "../targetMarks.js";
import { frameHybridContent } from "../viewFit.js";
import { DEPTH_AXIS_LABEL, depthRulerCorner, depthRulerTicks, rulerFacing } from "../sceneScale.js";
import { DEFAULT_DEPTH_M, FRAME_MAX_M, FRAME_MIN_M } from "../frameScale.js";
import { invalidate } from "../../viewer/scene.js";
import {
  billboardNdc,
  clearHybridStage,
  expectNdcInside,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  moveCameraToQuarter,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * rulerLabelsFraming.test.js — cetvel ETİKETLERİ nin (metre tikleri, eksen
 * adları, ölçek çubuğu ve dikey derinlik cetveli) kadrajda kaldığı ve hangi
 * tarafta yazıldığı başsız sahneye ölçülür.
 *
 * Neden gerekli: künye kadrajı ayrı bir testte ölçülüyor
 * (`surfaceBadgeFraming.test.js`, tek plaka) ama cetvelin kendi etiketleri
 * ölçülmüyordu. Etiketler `depthTest:false` sprite'lardır ve artık TAMAMEN
 * sprite ayak iziyle kutuya girer (`viewFit.contentBoxForWorld` →
 * `expandByBillboard`), yani kadraj kararı onlara bağlıdır: bir etiket kadraj
 * dışında kalırsa operatör sayıları okuyamaz. Ölçülen kurallar:
 *   1. Metre cetvelinin etiketleri YALNIZ yakın iki kenarın dışına yazılır —
 *      hiçbiri uzak kenarın ötesinde değil (`buildMetreRuler`'ın kenar kapısı;
 *      uzak kenar etiketleri haritanın üstüne basıyordu).
 *   2. Dikey derinlik cetveli `sceneScale.depthRulerCorner` köşesine kurulur
 *      (kameraya EN YAKIN köşe değil) ve etiket kolonu cetvelin HARİTA
 *      tarafında kalır; iç kenarları hizalı tek kolondur.
 *   3. Hepsı görünüm oranı × çeyrek × çerçeve boyutu matrisinde kadrajın (NDC)
 *      içinde kalır — dar görünümde kırpılmaz.
 *
 * Sınır (dürüstçe): etiket genişlikleri canvas metin ölçümü taklit edilerek
 * bulunur (Node'da 2D bağlam yok) — bkz. `helpers/headlessScene.js`. Ölçüm
 * genişliğe duyarlıdır: geniş metin kadrajı büyütür, sabit piksel varsayılmaz.
 */

const RULER_FRAME_NAME = "hybridRulerFrame";
const METRE_GROUP = "hybridMetreRuler";
const DEPTH_GROUP = "hybridDepthRuler";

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

/** Çerçeve matrisi: girdi sözleşmesinin alt/üst ucu ve ara ölçüler. */
const FRAME_CASES = Object.freeze([
  { label: "en küçük kare", widthM: FRAME_MIN_M, lengthM: FRAME_MIN_M },
  { label: "küçük kare (6 m)", widthM: 6, lengthM: 6 },
  { label: "küçük dikdörtgen", widthM: 10, lengthM: 15 },
  { label: "havuz (kare)", widthM: 30, lengthM: 30 },
  { label: "uzun ince", widthM: 100, lengthM: 8 },
  { label: "dik ince", widthM: 8, lengthM: 100 },
  { label: "en büyük kare", widthM: FRAME_MAX_M, lengthM: FRAME_MAX_M },
]);

const SURFACE = Object.freeze({
  source: "elic",
  filled: 2143,
  extent: { widthM: 100, lengthM: 60 },
});

/** Çerçeveyi/görünümü/çeyreği başsız çiz ve kadrajı kur. */
function renderCase({ frame, viewport, quarter }) {
  const { scene, camera } = makeHybridStage({ width: viewport.width, height: viewport.height });
  renderHybridMarks(scene, {
    widthM: frame.widthM,
    lengthM: frame.lengthM,
    depthM: DEFAULT_DEPTH_M,
    surface: { ...SURFACE, frame: { widthM: frame.widthM, lengthM: frame.lengthM } },
  });
  flushFrames();

  const fit = frameHybridContent({
    camera,
    controls: state.controls,
    root: scene,
    world: "hybrid",
  });
  expect(fit.fitted, `kadraj kurulmadı (${frame.widthM}×${frame.lengthM} m)`).toBe(true);

  moveCameraToQuarter(camera, quarter, fit.center);
  invalidate();
  flushFrames();
  return { scene, camera, fit };
}

/** Sahnedeki cetvel çerçevesi (kamera çeyreği değişince yeniden kurulur). */
function rulerFrame(scene) {
  return scene.getObjectByName(HYBRID_MARKS_GROUP)?.getObjectByName(RULER_FRAME_NAME) || null;
}

/** Grubun doğrudan çocukları olan etiket plakaları. */
function labelSprites(group) {
  return group ? group.children.filter((child) => child.isSprite) : [];
}

const worldPos = (sprite) => sprite.getWorldPosition(new THREE.Vector3());

/** Dikey derinlik cetvelinin gövde çizgisinin uçları (ilk çizgi: 0 → −dip). */
function depthLine(depthGroup) {
  const vertical = depthGroup?.children.find((child) => child.isLine);
  if (!vertical) return null;
  const attr = vertical.geometry.attributes.position;
  return {
    top: new THREE.Vector3(attr.getX(0), attr.getY(0), attr.getZ(0)),
    bottom: new THREE.Vector3(attr.getX(1), attr.getY(1), attr.getZ(1)),
  };
}

describe("cetvel etiketleri kadrajı (başsız sahne)", () => {
  beforeEach(() => {
    installDomStubs();
  });

  afterEach(() => {
    restoreDomStubs();
    clearHybridStage();
  });

  describe.each(FRAME_CASES)("çerçeve $label ($widthM × $lengthM m)", (frame) => {
    it("etiketler her görünüm oranında ve çeyrekte kadraj içinde kalır", () => {
      for (const viewport of VIEWPORTS) {
        for (const quarter of QUARTERS) {
          const context = `${frame.widthM}×${frame.lengthM} m · ${viewport.label} · çeyrek ${quarter.label}`;
          const { scene, camera } = renderCase({ frame, viewport, quarter });
          const ruler = rulerFrame(scene);
          expect(ruler, `${context} · cetvel çerçevesi çizilmedi`).toBeTruthy();

          const metre = ruler.getObjectByName(METRE_GROUP);
          const depth = ruler.getObjectByName(DEPTH_GROUP);
          const metreLabels = labelSprites(metre);
          const depthLabels = labelSprites(depth);
          expect(metreLabels.length, `${context} · metre etiketi yok`).toBeGreaterThan(0);
          expect(depthLabels.length, `${context} · derinlik etiketi yok`).toBeGreaterThan(0);

          // 1) Kadraj: her etiket plakasının TÜM billboard köşeleri görünür hacimde.
          for (const [i, sprite] of [...metreLabels, ...depthLabels].entries()) {
            const p = worldPos(sprite);
            expectNdcInside(
              billboardNdc(sprite, camera),
              `${context} · etiket #${i} (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`,
            );
          }
        }
      }
    });

    it("tik yazıları YALNIZ yakın iki kenara yazılır, hiçbir etiket haritanın üstüne basmaz", () => {
      for (const viewport of VIEWPORTS) {
        for (const quarter of QUARTERS) {
          const context = `${frame.widthM}×${frame.lengthM} m · ${viewport.label} · çeyrek ${quarter.label}`;
          const { scene, camera } = renderCase({ frame, viewport, quarter });
          const ruler = rulerFrame(scene);
          const metre = ruler?.getObjectByName(METRE_GROUP);
          expect(metre, `${context} · metre cetveli yok`).toBeTruthy();
          const { widthM, lengthM } = metre.userData.frame;
          const halfW = widthM / 2;
          const halfL = lengthM / 2;
          const facing = rulerFacing(camera.position);

          // Tür konum/ölçüden TAHMİN edilmez: plaka ne olduğunu kendi taşır
          // (`targetMarks` → `userData.labelKind`).
          const tagged = [...labelSprites(metre), ...labelSprites(ruler?.getObjectByName(DEPTH_GROUP))]
            .map((sprite) => ({ sprite, kind: sprite.userData.labelKind, p: worldPos(sprite) }));
          expect(
            tagged.filter((entry) => !entry.kind).length,
            `${context} · tür etiketi olmayan cetvel plakası`,
          ).toBe(0);

          // Hiçbir etiket plakasının MERKEZİ havuzun üzerinde değil: haritanın
          // içine yazılan etiket manyetik yüzeyi örterdi.
          for (const { p, kind } of tagged) {
            expect(
              Math.abs(p.x) > halfW || Math.abs(p.z) > halfL,
              `${context} · ${kind} etiketi haritanın üstünde (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`,
            ).toBe(true);
          }

          // Tik yazıları yalnız kameraya bakan iki kenarın DIŞINDA; uzak kenar
          // (kameranın arkası) etiket almaz — oradaki yazılar haritanın üstüne
          // basıyor, dik/uzak bakışta kadraj dışına taşıyordu.
          const ticks = tagged.filter((entry) => entry.kind === "tick");
          expect(ticks.length, `${context} · tik yazısı yok`).toBeGreaterThan(0);
          for (const { p } of ticks) {
            expect(
              p.z * facing.labelZ > halfL || p.x * facing.labelX > halfW,
              `${context} · tik yazısı yakın kenarın dışında değil (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`,
            ).toBe(true);
          }
          // İki yakın kenarda da tik yazısı var — "hiç yazmamak" kuralı geçemez.
          expect(
            ticks.filter(({ p }) => p.z * facing.labelZ > halfL).length,
            `${context} · yakın z kenarında tik yazısı yok`,
          ).toBeGreaterThan(0);
          expect(
            ticks.filter(({ p }) => p.x * facing.labelX > halfW).length,
            `${context} · yakın x kenarında tik yazısı yok`,
          ).toBeGreaterThan(0);
          // Uzak kenarların tiki var ama YAZISI yok: kenar başına yazı sayısı
          // çizilen kenar sayısının yarısıdır (4 kenar → 2 yazılı kenar).
          const xEdgeLabels = ticks.filter(({ p }) => Math.abs(p.z) > halfL);
          const zEdgeLabels = ticks.filter(({ p }) => Math.abs(p.x) > halfW);
          expect(xEdgeLabels.length + zEdgeLabels.length, `${context} · sınıflanamayan tik`).toBe(ticks.length);
          for (const { p } of xEdgeLabels) {
            expect(Math.sign(p.z), `${context} · uzak z kenarında tik yazısı`).toBe(facing.labelZ);
          }
          for (const { p } of zEdgeLabels) {
            expect(Math.sign(p.x), `${context} · uzak x kenarında tik yazısı`).toBe(facing.labelX);
          }
        }
      }
    });

    it("derinlik cetveli yan köşede durur ve etiketleri harita tarafında tek kolondur", () => {
      for (const viewport of VIEWPORTS) {
        for (const quarter of QUARTERS) {
          const context = `${frame.widthM}×${frame.lengthM} m · ${viewport.label} · çeyrek ${quarter.label}`;
          const { scene, camera } = renderCase({ frame, viewport, quarter });
          const ruler = rulerFrame(scene);
          const metre = ruler?.getObjectByName(METRE_GROUP);
          const depth = ruler?.getObjectByName(DEPTH_GROUP);
          expect(depth, `${context} · derinlik cetveli yok`).toBeTruthy();
          const { widthM, lengthM } = metre.userData.frame;
          const facing = rulerFacing(camera.position);
          const corner = depthRulerCorner(facing);
          const body = depthLine(depth);
          expect(body, `${context} · cetvel gövdesi çizilmedi`).toBeTruthy();

          // Köşe kararı tek kaynaktan: kameraya en yakın köşe DEĞİL, yan köşe.
          expect(Math.sign(body.top.x), `${context} · cetvel x köşesi`).toBe(corner.x);
          expect(Math.sign(body.top.z), `${context} · cetvel z köşesi`).toBe(corner.z);
          // Kameraya EN YAKIN köşe `facing` yönüdür: cetvel oraya kurulmaz
          // (orada tik yazıları haritanın ortasına yığılıyordu).
          expect(
            Math.sign(body.top.z),
            `${context} · cetvel kameraya en yakın köşeye kurulmuş`,
          ).not.toBe(facing.labelZ);
          // Havuzun dışında, kenardan ~2 m uzakta durur (haritayı örtmez).
          expect(Math.abs(body.top.x), `${context} · cetvel havuz eninin içinde`).toBeGreaterThan(widthM / 2);
          expect(Math.abs(body.top.z), `${context} · cetvel havuz boyunun içinde`).toBeGreaterThan(lengthM / 2);
          expect(body.top.y).toBeCloseTo(0, 6); // yüzey (0 m) tepeden başlar
          expect(body.bottom.y).toBeLessThan(0); // derinliğe iner

          // Etiket kolonu HARİTA tarafında (tiklerin ötesinde): cetvelin dışı dar
          // ekranda kadraj dışına taşıyordu. İç kenarlar tek kolon gibi hizalıdır.
          const labels = labelSprites(depth);
          const offsets = labels.map((sprite) => {
            const p = worldPos(sprite);
            expect(
              p.x * corner.x,
              `${context} · derinlik etiketi cetvelin dış tarafına yazılmış`,
            ).toBeLessThan(body.top.x * corner.x);
            return Math.abs(body.top.x - p.x) - sprite.scale.x / 2;
          });
          for (const offset of offsets) {
            expect(
              offset,
              `${context} · iç kenarlar hizalı değil (${offset.toFixed(3)} ≠ ${offsets[0].toFixed(3)})`,
            ).toBeCloseTo(offsets[0], 6);
          }
          // Kolon eksiksiz: her tik bir etiket yazar, cetvelin adı (`derinlik (m)`)
          // da aynı kolonda durur — tik başına iki/eksik etiket olmaz.
          const ticks = depthRulerTicks(Math.abs(body.bottom.y)).ticks;
          expect(
            labels.filter((sprite) => sprite.userData.labelKind === "depth").length,
            `${context} · derinlik tik etiketi sayısı`,
          ).toBe(ticks.length);
          expect(
            labels.filter((sprite) => sprite.userData.labelKind === "depthTitle").length,
            `${context} · cetvel adı eksik/çift`,
          ).toBe(1);
          expect(DEPTH_AXIS_LABEL.length).toBeGreaterThan(0);
        }
      }
    });
  });

  it("cetvel en derin İŞARETİ de kapsar (havuz ekseninden derin obje okunur)", () => {
    const viewport = VIEWPORTS[0];
    const { scene, camera } = makeHybridStage({ width: viewport.width, height: viewport.height });
    const drawn = renderHybridMarks(scene, {
      widthM: 30,
      lengthM: 30,
      depthM: DEFAULT_DEPTH_M,
      marks: [{ n: 1, x: 0, y: -42, z: 0, source: "csv" }],
      surface: { ...SURFACE, frame: { widthM: 30, lengthM: 30 } },
    });
    flushFrames();
    // Ölçülen dibi DERİN işaret belirler: 10 m'lik metraj çerçevesi 42 m'lik
    // objeyi kırpmaz.
    expect(drawn.depthM).toBeGreaterThanOrEqual(42);
    const body = depthLine(rulerFrame(scene)?.getObjectByName(DEPTH_GROUP));
    expect(body).toBeTruthy();
    expect(body.bottom.y).toBeCloseTo(-drawn.depthM, 6);

    frameHybridContent({ camera, controls: state.controls, root: scene, world: "hybrid" });
    moveCameraToQuarter(camera, QUARTERS[0], new THREE.Vector3(0, 0, 0));
    invalidate();
    flushFrames();
    for (const sprite of labelSprites(rulerFrame(scene)?.getObjectByName(DEPTH_GROUP))) {
      expectNdcInside(billboardNdc(sprite, camera), "derin işaretli sahne · derinlik etiketi");
    }
  });
});
