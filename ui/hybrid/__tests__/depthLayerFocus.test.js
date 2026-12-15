import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import {
  HYBRID_DEPTH_LAYERS_GROUP,
  HYBRID_MARKS_GROUP,
  highlightDepthLayerFor,
  renderHybridMarks,
  setDepthLayersVisible,
} from "../targetMarks.js";
import {
  depthLayerPlanes,
  depthRulerCorner,
  facingKey,
  focusLevelY,
  rulerFacing,
} from "../sceneScale.js";
import { contentBoxForWorld, frameHybridContent } from "../viewFit.js";
import { invalidate } from "../../viewer/scene.js";
import {
  billboardNdc,
  boxAt,
  boxNdc,
  clearHybridStage,
  expectNdcInside,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  moveCameraToQuarter,
  preloadUnifiedPanel,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * depthLayerFocus.test.js — derinlik katmanları ↔ cetvel etkileşimini BAŞSIZ
 * ölçer: obje seçilince kamera objenin derinlik hizasına inerken cetvel/katman
 * vurgusu bozuluyor mu, kart kapanınca baz görünüm geri geliyor mu.
 *
 * Neden gerekli: iki mekanizma aynı sahneyi paylaşır ve ayrı ayrı testlidir
 * (`sceneScale` saf kurallar, `rulerLabelsFraming` matrisi) ama ARASINDAKİ
 * etkileşim ölçülmüyordu. Riskli yol ölçüldü: uçuş kamerayı objenin çeyreğine
 * taşır (obje −x/−z'de, kamera oraya döner) → kamera çeyreği değişince cetvel
 * çerçevesi yeniden KURULUR ve eskisi dispose edilir. Katman grubu cetvelin
 * İÇİNDE olsaydı vurgu her inişte silinirdi; panel bunu ancak yeniden analizle
 * geri getirebilirdi.
 *
 * Ölçülen sözleşmeler:
 *   1. Odak noktası objenin ÖLÇÜLEN derinliğidir (`sceneScale.focusLevelY`) ve
 *      bakış neredeyse yataydır (`FOCUS_LEVEL_HEIGHT_SCALE`) — üstten bakan
 *      kamera derinliği göstermez.
 *   2. İniş sonrası cetvelin yön anahtarı kameranın GERÇEK çeyreğiyle aynıdır,
 *      çerçeve gerçekten yeniden kurulmuştur ve tik yazıları yine yalnız yakın
 *      kenarların dışındadır (eski yön etiketleri kalmaz).
 *   3. Vurgu cetvel yeniden kurulurken kaybolmaz: katman grubu AYNI nesnedir ve
 *      objenin katmanını çevreleyen düzlemler (tek kaynak `depthLayerPlanes`)
 *      belirgin, ötekiler baz görünümde kalır.
 *   4. Kart kapanınca (`closeObjectCard`) baz görünüm geri gelir ve sonraki
 *      çeyrek değişimi vurguyu diriltmez.
 *   5. Katmanlar kullanıcı tercihiyle gizliyken vurgu düzlemleri ZORLA
 *      göstermez (`visible:false` dürüstçe bildirilir).
 *   6. Yeni analiz grubu yeniden kurunca vurgu baz görünüme döner.
 *   7. Derinlik ÖLÇÜLMEDİYSE uydurma iniş ve katman iddiası olmaz; önceki
 *      seçimden kalan vurgu TEMİZLENİR.
 *   8. KAMERAYA BAĞLI derinlik hizası künyesi ("hangi katman, hangi iki düzlem,
 *      kaç metre?") odak uçuşunda sahneye gelir; künye her kamera durumunda
 *      kadraj İÇİNDE ve bakılan objenin sağında kalır ("hep okunur kalsın"),
 *      kadraj girdisi DEĞİLDİR, kart kapanınca/yeni analizde kalkar ve
 *      katmanlar gizliyken bunu kendi metninde söyler.
 *
 * Gerçek kod yolları koşar: obje satırı odağı ve kart kapatma panelin kendi
 * fonksiyonlarıdır (`ui/hybrid/unifiedPanel.js` → `focusObjectRow` /
 * `closeObjectCard`), uçuş `labels.flyCameraTo`, vurgu `targetMarks`, kadraj
 * `viewFit.frameHybridContent`. Kare döngüsü/senkron rAF SÜRELİ uçuşu ilerletmez
 * (bkz. `helpers/headlessScene.js` → `flushFrames(maxRounds, now)`).
 *
 * Sınır (dürüstçe): panelin "satır başka bir 3B dünyada çiziliyorsa görünümü o
 * dünyaya geçir" dalı burada koşmaz — testte modül `image`dir ve obje çizilen
 * hibrit dünyadadır (`worldLayers` testleri o kararı ayrıca ölçer). Uçuş sonrası
 * kamera YÖNÜ `flyCameraTo`da OrbitControls ile güncellenir; başsız koşumda
 * kontrolcü sahte olduğu için ölçüm konum/çeyrek üzerinden yapılır, NDC
 * projeksiyonu üzerinden değil (kadraj iddiaları kendi testlerinde).
 */

const RULER_FRAME_NAME = "hybridRulerFrame";
const METRE_GROUP = "hybridMetreRuler";
const DEPTH_GROUP = "hybridDepthRuler";

const VIEWPORT = Object.freeze({ width: 960, height: 540 });

// Ölçüm sahnesi: 30 × 20 m metraj çerçevesi, 20 m derinlik ekseni → katmanlar
// 5 · 10 · 15 · 20 m. Obje (−12, −7, −9) m'de çizilir ve ÖLÇÜLEN derinliği
// 7 m'dir → 5–10 m katmanı (5 ve 10 m düzlemleri vurgulanır, 15 ve 20 m baz).
const FRAME = Object.freeze({ widthM: 30, lengthM: 20 });
const AXIS_BOTTOM_M = 20;
const DEPTH_M = 7;

const OBJECT_SPEC = Object.freeze({ ref: { id: "obj-1" }, x: -12, y: -DEPTH_M, z: -9 });
/** Derinliği ölçülmemiş satırın nesnesi: nötr y'de durur (uydurma derinlik yok). */
const NEUTRAL_SPEC = Object.freeze({ ref: { id: "obj-2" }, x: 4, y: -2.5, z: 5 });

const MARKS = Object.freeze([{ n: 1, x: OBJECT_SPEC.x, y: OBJECT_SPEC.y, z: OBJECT_SPEC.z, source: "elic" }]);

const DEFAULT_MARKS = MARKS;

let panel = null;

// Panel ön yüklemesi — gerekçe/ölçüm: helpers/headlessScene.js → preloadUnifiedPanel.
const panelModule = await preloadUnifiedPanel();

/** Panel modülleri yüklemede `localStorage`/`#status` ister → stub'lar önce. */
beforeEach(async () => {
  installDomStubs();
  setDepthLayersVisible(true);
  panel = panel || panelModule;
});

afterEach(() => {
  setDepthLayersVisible(true);
  flushFrames(8, performance.now() + 5000);
  restoreDomStubs();
  clearHybridStage();
});

/** Obje satırı: sahne nesnesi `ref` referansıyla bulunur (`objectSummary` sözleşmesi). */
function objectRow(ref, extra = {}) {
  return { ref, label: "Tünel", widthM: 4, lengthM: 3, source: "elic", depthM: DEPTH_M, ...extra };
}

/**
 * Gerçek sahneyi kur: cetvel + derinlik katmanları + çizilen objeler, sonra
 * analiz sonundaki kadraj (`viewFit.frameHybridContent`).
 */
function buildScene({ marks = DEFAULT_MARKS, objects = [OBJECT_SPEC] } = {}) {
  const stage = makeHybridStage(VIEWPORT);
  const drawn = renderHybridMarks(stage.scene, {
    widthM: FRAME.widthM,
    lengthM: FRAME.lengthM,
    depthM: AXIS_BOTTOM_M,
    marks,
  });
  const root = new THREE.Group();
  root.name = "unifiedScene";
  root.userData.votexLayer = "hybrid";
  for (const spec of objects) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
    mesh.userData.structure = spec.ref;
    mesh.position.set(spec.x, spec.y, spec.z);
    root.add(mesh);
  }
  stage.scene.add(root);
  flushFrames();

  const fit = frameHybridContent({
    camera: stage.camera,
    controls: stage.controls,
    root: stage.scene,
    world: "hybrid",
  });
  expect(fit.fitted, "kadraj kurulmadı").toBe(true);
  flushFrames();
  return { ...stage, drawn, fit, root };
}

/** Odak uçuşu 650 ms sürer: kareyi İLERİ bir zaman damgasıyla koştur. */
function settleFlight(maxRounds = 8) {
  flushFrames(maxRounds, performance.now() + 5000);
}

/** Obje satırını seç: GERÇEK panel odak yolu + uçuşun tamamlanması. */
function selectRow(row, index = 0) {
  const info = panel.focusObjectRow(row, index);
  settleFlight();
  return info;
}

/** Katman grubu (cetvel çerçevesinin DIŞINDA, kamera çeyreğinden bağımsız). */
function layerGroup(scene) {
  return scene.getObjectByName(HYBRID_DEPTH_LAYERS_GROUP) || null;
}

/** Düzlemlerin DERİNLİK sırasıyla ölçülen görünümü (stil sözleşmesi). */
function planeEntries(scene) {
  const group = layerGroup(scene);
  if (!group) return [];
  return group.children
    .filter((child) => child.isLine || child.isLineSegments)
    .map((lines) => ({
      depthM: Number(lines.userData.depthM),
      y: lines.position.y,
      opacity: Number(lines.material.opacity),
      color: lines.material.color.getHex(),
      highlighted: !!lines.userData.highlighted,
      visible: lines.visible !== false,
    }))
    .sort((a, b) => a.depthM - b.depthM);
}

function horizontalDistance(camera, controls) {
  return (
    Math.hypot(camera.position.x - controls.target.x, camera.position.z - controls.target.z) || 1
  );
}

/** Bakışın dikey açısı (konumdan; başsız koşumda kontrolcü kamera yönünü kurmaz). */
function pitchOf(camera, controls) {
  return Math.abs(camera.position.y - controls.target.y) / horizontalDistance(camera, controls);
}

/**
 * Sahnedeki kameraya bağlı derinlik hizası künyesi PLAKASI (yoksa `null`).
 * Künye kendi kapsayıcı grubunda durur (`userData.fitExclude`; kadraj girdisi
 * değildir) — plakayı o kapsayıcıdan okuruz.
 */
function depthBadge(scene) {
  const holder = scene.getObjectByName("hybridDepthLevelBadge");
  return holder?.children.find((child) => child.isSprite) || null;
}

/**
 * Kamerayı yerleştir, çizilen kareleri koştur ve künyeyi projeksiyona sok.
 *
 * Bakış yönü gerçek uygulamada OrbitControls'ta kurulur; başsız koşumda
 * kontrolcü sahte olduğu için `lookAt` elle yapılır (ölçüm konum/çeyrek ve
 * projeksiyon üzerinden yapılır).
 */
function badgeNdc(scene, camera, controls) {
  camera.lookAt(controls.target);
  camera.updateMatrixWorld();
  return billboardNdc(depthBadge(scene), camera);
}

/** Derinlik cetvelinin gövde çizgisinin üst ucu (yerleştiği köşe). */
function depthBodyTop(depthGroup) {
  const vertical = depthGroup?.children.find((child) => child.isLine);
  if (!vertical) return null;
  const attr = vertical.geometry.attributes.position;
  return { x: attr.getX(0), y: attr.getY(0), z: attr.getZ(0) };
}

describe("objeye odak: derinlik hizası künyesi (kameraya bağlı plaka)", () => {
  it("odakta sahneye gelir, okunur yuvaya oturur ve bakılan objeyi örtmez", () => {
    const { scene, camera, controls } = buildScene();
    const info = selectRow(objectRow(OBJECT_SPEC.ref));

    expect(info.layer?.badge?.placed, "künye yerleştirilemedi").toBe(true);
    const lines = info.layer.badge.lines.join(" · ");
    expect(lines).toContain("ölçülen derinlik 7 m");
    expect(lines).toContain("katman 5–10 m");
    expect(lines).toContain("düzlemler 5 m · 10 m");

    const badge = depthBadge(scene);
    expect(badge).toBeTruthy();
    // Plaka ne yazdığını kendi taşır (panel/test metni kopyalamaz).
    expect(badge.userData.lines).toEqual(info.layer.badge.lines);
    expect(badge.userData.depthM).toBe(DEPTH_M);

    const ndc = badgeNdc(scene, camera, controls);
    expectNdcInside(ndc, "derinlik künyesi (odak)");
    // Yatayda objenin SAĞINDA: bakılan objeyi örtmez.
    const objNdc = boxNdc(
      boxAt({ x: 2, y: 2, z: 2 }, new THREE.Vector3(OBJECT_SPEC.x, OBJECT_SPEC.y, OBJECT_SPEC.z)),
      camera,
    );
    expect(ndc.x[0], "künye objeyi örtüyor").toBeGreaterThan(objNdc.x[1]);

    // Kameraya bağlı olduğu için kadraj GİRDİSİ DEĞİL: içerik kutusunu değiştirmez
    // (yoksa kamera → plaka → kutu → kamera döngüsü operatörün zoom'unu ezerdi).
    // Ölçüm anlamlı olsun diye kamera uzaklaştırılır: künye artık harita
    // kutusunun DIŞINDA durur, yani sayılsaydı kutuyu büyütürdü.
    const far = new THREE.Vector3(0.6, 0.4, 0.5).normalize();
    camera.position.copy(controls.target).addScaledVector(far, 80);
    camera.lookAt(controls.target);
    invalidate();
    settleFlight();
    // Kapsayıcıyı gizlemek ölçümü kirletmez: bayrak taşıyan düğüm o.
    const holder = scene.getObjectByName("hybridDepthLevelBadge");
    const withBadge = contentBoxForWorld(scene, "hybrid");
    holder.visible = false;
    const withoutBadge = contentBoxForWorld(scene, "hybrid");
    holder.visible = true;
    // Önce ÖLÇÜMÜN anlamlı olduğunu kanıtla: künye harita kutusunun DIŞINDA
    // duruyor, yani sayılsaydı kutuyu büyütürdü.
    expect(
      withoutBadge.containsPoint(badge.position),
      "ölçüm anlamsız: künye harita kutusunun içinde",
    ).toBe(false);
    expect(withBadge.equals(withoutBadge), "künye kadraj girdisi oldu (kamera→plaka→kutu döngüsü)").toBe(true);
  });

  it("kamera döndüğünde/uzaklaştığında künye okunur yuvada kalır (hep okunur)", () => {
    const { scene, camera, controls } = buildScene();
    selectRow(objectRow(OBJECT_SPEC.ref));
    const badge = depthBadge(scene);
    expect(badge).toBeTruthy();

    // Odak uçuşunun bıraktığı kamera + operatörün döndürme/zoom durumları.
    const cameraStates = [
      { label: "odak uçuşu", dist: null },
      { label: "uzaklaşmış (80 m)", dist: 80, dir: { x: 0.6, y: 0.4, z: 0.5 } },
      { label: "karşı çeyrek (25 m)", dist: 25, dir: { x: -0.6, y: 0.4, z: -0.5 } },
      { label: "yakın takip (7 m)", dist: 7, dir: { x: 0.5, y: -0.3, z: 0.6 } },
      { label: "üstten (30 m)", dist: 30, dir: { x: 0.1, y: 0.98, z: 0.05 } },
    ];
    for (const state_ of cameraStates) {
      if (state_.dist !== null) {
        const dir = new THREE.Vector3(state_.dir.x, state_.dir.y, state_.dir.z).normalize();
        camera.position.copy(controls.target).addScaledVector(dir, state_.dist);
        camera.lookAt(controls.target);
        invalidate();
        settleFlight();
      }
      const ndc = badgeNdc(scene, camera, controls);
      expectNdcInside(ndc, `künye · ${state_.label}`);
      // Yuva SABİT (açısal boyut sabit): plaka her kamera durumunda aynı
      // ekran bölgesinde — "hep okunur kalsın".
      expect(ndc.x[0], `künye yuvası kaydı · ${state_.label}`).toBeCloseTo(0.44, 3);
      expect(ndc.y[0], `künye yuvası kaydı · ${state_.label}`).toBeCloseTo(-0.94, 3);
      expect(ndc.x[1]).toBeLessThanOrEqual(0.93);
    }
  });

  it("künye kart kapanınca ve yeni analizde kalkar; gizli katmanı metninde söyler", () => {
    const { scene } = buildScene();
    selectRow(objectRow(OBJECT_SPEC.ref));
    expect(depthBadge(scene)).toBeTruthy();

    // Katmanlar gizlenince künye KALIR (bilgi düzlem değildir) ve durumu yazar.
    setDepthLayersVisible(false);
    expect(depthBadge(scene), "künye gizli katmanla birlikte kayboldu").toBeTruthy();
    expect(depthBadge(scene).userData.lines.at(-1)).toBe("düzlemler gizli (🗂)");
    setDepthLayersVisible(true);
    expect(depthBadge(scene).userData.lines).not.toContain("düzlemler gizli (🗂)");

    // Kart kapanınca künye sahneden kalkar.
    panel.closeObjectCard();
    expect(depthBadge(scene), "kart kapanınca künye kaldı").toBeNull();

    // Yeni analiz grubu da künyeyi taşımaz.
    selectRow(objectRow(OBJECT_SPEC.ref));
    expect(depthBadge(scene)).toBeTruthy();
    renderHybridMarks(scene, {
      widthM: FRAME.widthM,
      lengthM: FRAME.lengthM,
      depthM: AXIS_BOTTOM_M,
      marks: DEFAULT_MARKS,
    });
    settleFlight();
    expect(depthBadge(scene), "yeni analiz eski künyeyi taşıdı").toBeNull();
  });
});

describe("objeye odak: derinlik hizası + cetvel/katman etkileşimi (başsız sahne)", () => {
  it("kamera objenin ÖLÇÜLEN derinlik hizasına iner ve bakış neredeyse yatay olur", () => {
    const { camera, controls } = buildScene();
    const beforeY = camera.position.y;
    const beforePitch = pitchOf(camera, controls);
    expect(beforeY, "analiz sonrası kamera yüzeyin üstünde").toBeGreaterThan(0);

    const info = selectRow(objectRow(OBJECT_SPEC.ref));

    expect(info.focused).toBe(true);
    expect(info.reason).toBeNull();
    // Odak noktası ölçülen derinliktir (y = −derinlik): uydurma y yok.
    expect(controls.target.y).toBeCloseTo(focusLevelY(DEPTH_M), 6);
    expect(controls.target.y).toBeCloseTo(OBJECT_SPEC.y, 6);
    expect(controls.target.x).toBeCloseTo(OBJECT_SPEC.x, 6);
    expect(controls.target.z).toBeCloseTo(OBJECT_SPEC.z, 6);
    // Kamera yüzeyin ALTINA indi ve objenin hizasının hemen üstünde durur
    // (varsayılan uçuş yükseklik ölçeği ~5.3 m yukarı çıkardı).
    expect(camera.position.y).toBeLessThan(0);
    const lift = camera.position.y - controls.target.y;
    expect(lift).toBeGreaterThan(0);
    expect(lift, `odak yüksekliği ${lift.toFixed(2)} m — hizaya inilmedi`).toBeLessThan(1.3);
    const pitch = pitchOf(camera, controls);
    expect(pitch, "bakış neredeyse yatay olmalı (üstten bakış derinliği göstermez)").toBeLessThan(0.2);
    expect(pitch).toBeLessThan(beforePitch);
  });

  it("iniş cetveli bozmaz: çeyrek değişince çerçeve yeniden kurulur, yazılar yakın kenarda kalır", () => {
    const { scene, camera } = buildScene();
    const group = scene.getObjectByName(HYBRID_MARKS_GROUP);
    expect(group).toBeTruthy();
    const frameBefore = group.getObjectByName(RULER_FRAME_NAME);
    const facingBefore = rulerFacing(camera.position);
    expect(group.userData.rulerFacingKey).toBe(facingKey(facingBefore));

    selectRow(objectRow(OBJECT_SPEC.ref));

    const facingAfter = rulerFacing(camera.position);
    // Ön koşul: uçuş çeyreği GERÇEKTEN değiştirir (obje −x/−z'de, kamera oraya
    // bakar). Değişmiyorsa bu test yön kuralını ölçmez.
    expect(
      facingKey(facingAfter),
      "uçuş çeyrek değiştirmedi — ölçüm senaryosu yön kuralını kapsamıyor",
    ).not.toBe(facingKey(facingBefore));

    // Sözleşme: çerçevenin yön anahtarı kameranın ŞU ANKİ çeyreğiyle aynı.
    expect(group.userData.rulerFacingKey).toBe(facingKey(facingAfter));
    const frameAfter = group.getObjectByName(RULER_FRAME_NAME);
    expect(frameAfter, "cetvel çerçevesi kayboldu").toBeTruthy();
    expect(frameAfter, "çerçeve yeniden kurulmadı (eski yön etiketleri kaldı)").not.toBe(frameBefore);

    // Yeniden kurulan çerçeve YENİ yöne göre serilir (metre çerçevesi + derinlik
    // cetveli köşesi tek kaynaktan: `rulerFacing` / `depthRulerCorner`).
    const metre = frameAfter.getObjectByName(METRE_GROUP);
    expect(metre?.userData?.frame).toEqual({ widthM: FRAME.widthM, lengthM: FRAME.lengthM });
    const body = depthBodyTop(frameAfter.getObjectByName(DEPTH_GROUP));
    const corner = depthRulerCorner(facingAfter);
    expect(Math.sign(body.x)).toBe(corner.x);
    expect(Math.sign(body.z)).toBe(corner.z);

    // Tik yazıları yine YALNIZ yakın kenarların dışında (tam kenar kapısı
    // matrisi `rulerLabelsFraming.test.js`te; burada iniş sonrası yön ölçülür).
    const halfW = FRAME.widthM / 2;
    const halfL = FRAME.lengthM / 2;
    const ticks = metre.children
      .filter((child) => child.isSprite && child.userData.labelKind === "tick")
      .map((sprite) => sprite.getWorldPosition(new THREE.Vector3()));
    expect(ticks.length, "tik yazısı yok").toBeGreaterThan(0);
    for (const p of ticks) {
      expect(
        p.z * facingAfter.labelZ > halfL || p.x * facingAfter.labelX > halfW,
        `tik yazısı yakın kenarın dışında değil (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`,
      ).toBe(true);
    }
  });

  it("katman vurgusu cetvel yeniden kurulurken kaybolmaz (grup kimliği korunur)", () => {
    const { scene } = buildScene();
    const layersBefore = layerGroup(scene);
    const base = planeEntries(scene);
    expect(base.map((p) => p.depthM)).toEqual([5, 10, 15, 20]);
    expect(base.map((p) => p.y)).toEqual([-5, -10, -15, -20]);
    expect(base.filter((p) => p.highlighted).length, "seçim yokken vurgu olmamalı").toBe(0);

    const info = selectRow(objectRow(OBJECT_SPEC.ref));

    // Vurgulanacak düzlemler TEK kaynaktan okunur (sınır mantığı burada yazılmaz).
    const expected = depthLayerPlanes(DEPTH_M, base.map((p) => p.depthM));
    expect(info.layer?.applied).toBe(true);
    expect(info.layer?.planes).toEqual(expected.planes);
    expect(info.layer?.planes).toEqual([5, 10]);

    // Cetvel çerçevesi yeniden kuruldu; katman grubu AYNI nesne kaldı (yeniden
    // kurulsaydı vurgu silinir ve operatör paneli yeniden açmak zorunda kalırdı).
    expect(layerGroup(scene)).toBe(layersBefore);

    const after = planeEntries(scene);
    const highlighted = after.filter((p) => p.highlighted);
    expect(highlighted.map((p) => p.depthM)).toEqual([5, 10]);
    for (const p of highlighted) {
      expect(p.opacity, `${p.depthM} m düzlemi vurgulanmadı`).toBeGreaterThan(base[0].opacity);
      expect(p.color, `${p.depthM} m düzlemi rengi değişmedi`).not.toBe(base[0].color);
      expect(p.visible, `${p.depthM} m düzlemi çizilmiyor`).toBe(true);
    }
    // Öteki düzlemler baz görünümde kalır (vurgu hepsini boyamaz).
    for (const p of after.filter((p) => !p.highlighted)) {
      expect(p.opacity).toBeCloseTo(base[0].opacity, 6);
      expect(p.color).toBe(base[0].color);
    }
    expect(layerGroup(scene).visible).toBe(true);
  });

  it("kart kapanınca baz görünüm geri gelir; sonraki çeyrek değişimi vurguyu diriltmez", () => {
    const { scene, camera, fit } = buildScene();
    const base = planeEntries(scene)[0];

    selectRow(objectRow(OBJECT_SPEC.ref));
    expect(planeEntries(scene).filter((p) => p.highlighted).length).toBe(2);

    panel.closeObjectCard();

    for (const p of planeEntries(scene)) {
      expect(p.highlighted, `${p.depthM} m düzleminde vurgu kaldı`).toBe(false);
      expect(p.opacity).toBeCloseTo(base.opacity, 6);
      expect(p.color).toBe(base.color);
    }

    // Kamera başka bir çeyreğe geçince cetvel yeniden kurulur: vurgu geri gelmez.
    moveCameraToQuarter(camera, { x: -1, z: 1 }, fit.center);
    invalidate();
    settleFlight();
    const group = scene.getObjectByName(HYBRID_MARKS_GROUP);
    expect(group.userData.rulerFacingKey).toBe(facingKey(rulerFacing(camera.position)));
    expect(planeEntries(scene).every((p) => !p.highlighted)).toBe(true);
    for (const p of planeEntries(scene)) expect(p.opacity).toBeCloseTo(base.opacity, 6);
  });

  it("katmanlar gizliyken vurgu düzlemleri zorla göstermez", () => {
    const { scene } = buildScene();
    expect(setDepthLayersVisible(false).visible).toBe(false);
    expect(layerGroup(scene).visible).toBe(false);

    const info = selectRow(objectRow(OBJECT_SPEC.ref));

    // Sahnede katman VAR (applied) ama kullanıcı tercihiyle gizli → dürüstçe bildirilir.
    expect(info.layer?.applied).toBe(true);
    expect(info.layer?.visible).toBe(false);
    expect(layerGroup(scene).visible, "vurgu gizli katmanları zorla gösterdi").toBe(false);

    panel.closeObjectCard();
    expect(layerGroup(scene).visible).toBe(false);
    expect(planeEntries(scene).every((p) => !p.highlighted)).toBe(true);
  });

  it("yeni analiz grubu yeniden kurunca vurgu baz görünüme döner", () => {
    const { scene } = buildScene();
    const base = planeEntries(scene)[0];
    const before = layerGroup(scene);

    selectRow(objectRow(OBJECT_SPEC.ref));
    expect(planeEntries(scene).filter((p) => p.highlighted).length).toBe(2);

    // Yeni analiz: işaret grubu (katmanlarıyla) baştan çizilir.
    renderHybridMarks(scene, {
      widthM: FRAME.widthM,
      lengthM: FRAME.lengthM,
      depthM: AXIS_BOTTOM_M,
      marks: DEFAULT_MARKS,
    });
    settleFlight();

    expect(layerGroup(scene)).not.toBe(before);
    for (const p of planeEntries(scene)) {
      expect(p.highlighted, `${p.depthM} m düzleminde eski vurgu kaldı`).toBe(false);
      expect(p.opacity).toBeCloseTo(base.opacity, 6);
      expect(p.color).toBe(base.color);
    }
  });

  it("derinlik ÖLÇÜLMEDİYSE uydurma iniş ve katman iddiası olmaz (eski vurgu temizlenir)", () => {
    const { scene, camera, controls } = buildScene({ objects: [OBJECT_SPEC, NEUTRAL_SPEC] });
    const measured = selectRow(objectRow(OBJECT_SPEC.ref));
    expect(measured.layer?.planes).toEqual([5, 10]);
    expect(depthBadge(scene), "ölçülü derinlikte künye kurulmadı").toBeTruthy();

    const unknown = selectRow(objectRow(NEUTRAL_SPEC.ref, { depthM: undefined }), 1);

    expect(unknown.focused).toBe(true);
    expect(unknown.layer, "ölçülmemiş derinliğe katman iddiası").toBeNull();
    // Ölçülmemiş derinlikte künye de YOK: hangi katmanda olduğu söylenemez.
    expect(depthBadge(scene), "ölçülmemiş derinlikte künye kaldı").toBeNull();
    // Katman API'si de kendi başına dürüst: ölçümsüz derinliğe künye KURMAZ.
    expect(highlightDepthLayerFor(null).badge.placed).toBe(false);
    expect(depthBadge(scene)).toBeNull();
    for (const p of planeEntries(scene)) {
      expect(p.highlighted, `${p.depthM} m düzleminde eski vurgu kaldı`).toBe(false);
    }
    // Kamera hizaya İNMEZ: hedef y nesnenin çizildiği y'dir (fallback) ve
    // varsayılan uçuş yüksekliği korunur — uydurma derinliğe inilmez.
    expect(controls.target.y).toBeCloseTo(NEUTRAL_SPEC.y, 6);
    const lift = camera.position.y - controls.target.y;
    expect(lift, "ölçülmemiş derinlikte hizaya inilmiş").toBeGreaterThan(4);
    expect(pitchOf(camera, controls)).toBeGreaterThan(0.3);
  });
});
