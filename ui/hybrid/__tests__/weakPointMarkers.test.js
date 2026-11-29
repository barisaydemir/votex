import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { applyTierVisibility, createTierBuckets, drawStructures } from "../unifiedAnalysis.js";
import { TIER_KEYS, tierKeyFor } from "../tierFilter.js";
import { HYBRID_MARKS_GROUP, renderHybridMarks } from "../targetMarks.js";
import { WEAK_PIN_LIMIT, markPlan, weakDotStyle } from "../sceneScale.js";
import { contentBoxForWorld, frameHybridContent } from "../viewFit.js";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * weakPointMarkers.test.js — ZAYIF (gürültü) kademe noktalarının SAHNEDE
 * hepsinin çizildiğini ve okunurluğun iki kademeyle korunduğunu ölçer:
 *
 *   1. NOKTA: hiçbir zayıf nokta çizimden düşmez (eski 24 nokta sınırı
 *      noktaları gizliyordu, panel ise satırlarını yazıyordu — "liste ile sahne
 *      birebir örtüşsün"). Stil SAYIYA göre kademelenir (`sceneScale.weakDotStyle`)
 *      ve geometri PAYLAŞILIR (yüzlerce nokta tek geometri).
 *   2. İŞARET: numaralı pin bütçesi (`sceneScale.WEAK_PIN_LIMIT`) yalnız zayıf
 *      kademeye uygulanır; bütçeyi aşan zayıf nokta numarasız IŞIKLA çizilir —
 *      işaret yine haritadadır, sayı plakaları üst üste binmez.
 *   3. KADRAJ: 200 zayıf nokta çizildiğinde kadraj (viewFit) veri sınırına
 *      oturur ve noktaların HEPSİ kadraj içinde kalır — "kadraj okunur kalsın"
 *      iddiası ölçülür (nokta soluk/küçük, sis zarfı içerikten türer).
 *
 * Gerçek kod yolları koşar: `unifiedAnalysis.drawStructures` (sahne çizimi) ve
 * `targetMarks.renderHybridMarks` (pin/ışık + iniş çizgisi). Başsız koşum
 * altyapısı `helpers/headlessScene.js`.
 */

const STRONG = (over = {}) => ({
  type: "chamber",
  tier: "confirmed",
  x: 0,
  y: -2,
  z: 0,
  depth: 2,
  depthKnown: true,
  confidence: 0.8,
  widthM: 2,
  lengthM: 2,
  ...over,
});

const WEAK = (i) => ({
  type: i % 3 === 0 ? "metal" : "chamber",
  tier: "noise",
  x: (i % 10) - 5,
  y: -3,
  z: Math.floor(i / 10) - 2,
  depth: 3,
  depthKnown: true,
  confidence: 0.2,
  widthM: 1,
  lengthM: 1,
});

beforeEach(() => {
  installDomStubs();
});

afterEach(() => {
  flushFrames(4, performance.now() + 5000);
  clearHybridStage();
  restoreDomStubs();
});

/** Grup içindeki nokta gövdeleri (zayıf kademe = ufak küre). */
function weakMeshes(group) {
  return group.children.filter((o) => o.isMesh && o.geometry?.type === "SphereGeometry");
}

describe("zayıf kademe noktaları — sahne çizimi", () => {
  it("HEPSİNİ çizer: 40 zayıf nokta 40 küre (eski 24 sınırı yok)", () => {
    const group = new THREE.Group();
    const structures = [STRONG(), STRONG({ x: 4 }), STRONG({ x: -4 }), STRONG({ tier: "candidate", x: 8 })];
    for (let i = 0; i < 40; i += 1) structures.push(WEAK(i));

    drawStructures(group, structures, 30);

    const dots = weakMeshes(group);
    expect(dots).toHaveLength(40);
    // Gövdeli obje sayısı zayıf noktadan etkilenmez (noktalar gövde çizmez).
    // Gövdeler artık türe göre grup/mesh olabilir — "çizilen tespit" ile sayılır.
    const bodies = group.children.filter(
      (o) => o.userData?.drawn && o.userData.drawn.tier !== "noise",
    );
    expect(bodies).toHaveLength(4);
    // Halka yalnız güçlü/orta objede (gürültüde yok)
    const rings = group.children.filter((o) => o.isMesh && o.geometry?.type === "RingGeometry");
    expect(rings).toHaveLength(4);
  });

  it("stil SAYIYA göre kademelenir ve geometri paylaşılır", () => {
    const group = new THREE.Group();
    const structures = [];
    for (let i = 0; i < 200; i += 1) structures.push(WEAK(i));

    drawStructures(group, structures, 30);

    const style = weakDotStyle(200);
    const dots = weakMeshes(group);
    expect(dots).toHaveLength(200);
    // Tek geometri örneği: paylaşılan geometri (nokta başına yeni geometri yok)
    expect(new Set(dots.map((d) => d.geometry)).size).toBe(1);
    // Kademeli stil: yoğun sahada nokta küçülür ve soluklaşır
    expect(dots[0].geometry.parameters.radius).toBe(style.radiusM);
    expect(dots[0].material.opacity).toBe(style.opacity);
    expect(style.radiusM).toBeLessThan(weakDotStyle(WEAK_PIN_LIMIT).radiusM);
  });
});

describe("zayıf kademe işaretleri — numaralı/pin bütçesi", () => {
  it("hiçbir işaret düşmez; bütçeyi aşan zayıf nokta numarasız ışık olur", () => {
    const stage = makeHybridStage({ width: 960, height: 540 });
    const raw = [
      { n: 1, x: -6, y: -2, z: 0, source: "füzyon", weak: false },
      { n: 2, x: 6, y: -2, z: 0, source: "ELIC", weak: false },
    ];
    for (let i = 0; i < WEAK_PIN_LIMIT + 6; i += 1) {
      raw.push({ n: i + 3, x: i % 8, y: -3, z: -i % 6, source: "füzyon", weak: true });
    }
    const plan = markPlan(raw);
    const res = renderHybridMarks(stage.scene, { widthM: 30, lengthM: 30, depthM: 10, marks: plan.marks });

    // Her işaret sahneye girdi: numaralı pin + numarasız ışık = işaret sayısı
    expect(res.placed).toBe(raw.length);
    expect(res.pinned).toBe(plan.pinned);
    expect(res.unnumbered).toBe(plan.unnumbered);
    expect(plan.pinned).toBe(2 + WEAK_PIN_LIMIT);
    expect(plan.unnumbered).toBe(6);

    const marksGroup = stage.scene.getObjectByName(HYBRID_MARKS_GROUP);
    const targetGroup = marksGroup.getObjectByName("hybridTargetMarks");
    const pins = targetGroup.children.filter((o) => o.isSprite && o.userData.markNumber);
    const beacons = targetGroup.children.filter((o) => o.isMesh && o.userData.weakMark === true);
    const drops = targetGroup.children.filter((o) => o.isLine);

    expect(pins).toHaveLength(plan.pinned);
    expect(beacons).toHaveLength(plan.unnumbered);
    // Her işaret için bir iniş çizgisi (derin obje de okunur)
    expect(drops).toHaveLength(raw.length);
    // Pin numaraları LİSTEDEKİ sıradır ve bütçe zayıf kademede harcanır
    expect(pins.map((p) => p.userData.markNumber)).toEqual(
      plan.marks.filter((m) => m.pinned).map((m) => m.n),
    );
    // Numarasız ışıkta sayı YOK (plaka dokusu üretilmez), rengi kaynağı söyler
    expect(beacons.every((b) => b.userData.markNumber === null)).toBe(true);
    expect(beacons.every((b) => !b.material.map)).toBe(true);
    expect(beacons[0].userData.markSource).toBe("füzyon");
  });

  it("zayıf nokta sayısı bütçenin altındaysa hepsi numaralıdır", () => {
    const stage = makeHybridStage();
    const raw = Array.from({ length: 5 }, (_, i) => ({
      n: i + 1,
      x: i,
      y: -2,
      z: 0,
      source: "füzyon",
      weak: true,
    }));
    const plan = markPlan(raw);
    const res = renderHybridMarks(stage.scene, { widthM: 20, lengthM: 20, depthM: 8, marks: plan.marks });
    expect(res.unnumbered).toBe(0);
    expect(res.pinned).toBe(5);
    const targetGroup = stage.scene.getObjectByName(HYBRID_MARKS_GROUP).getObjectByName("hybridTargetMarks");
    expect(targetGroup.children.filter((o) => o.isSprite).length).toBe(5);
    expect(targetGroup.children.filter((o) => o.userData.weakMark === true).length).toBe(0);
  });
});

/**
 * KADRAJ: zayıf noktalar kadrajı bozmaz.
 *
 * "Kadraj okunur kalsın" iddiası ölçülür: 200 zayıf nokta çizildiğinde
 * (a) hepsi çizilir, (b) hepsi kadrajın İÇİNDE kalır — biri bile dışarı
 * taşarsa sınır geri gelmiş/kadraj içeriğe oturmuyor demektir, (c) kamera
 * mesafesi veri sınırıyla birlikte büyür ama nokta kalabalığı onu
 * şişirmez (ölçülen: 4 güçlü obje ± 9 m + 200 nokta ± 15 m → 39.86 m;
 * span 28.77 m; en büyük |NDC| 0.679; nokta yarıçapı 0.137 m / saydamlık 0.059).
 *
 * Kadraj kuralı `ui/hybrid/viewFit.js`tedir; burada YALNIZ zayıf kademenin
 * o kurala uyduğu ölçülür.
 */
describe("zayıf kademe — kadraj okunur kalıyor", () => {
  /** Güçlü objeleri kur, ölç, sonra verilen zayıf kümeyle tekrar ölç. */
  function frameWith(weak) {
    const stage = makeHybridStage({ width: 1280, height: 720 });
    const sceneGroup = new THREE.Group();
    sceneGroup.userData.votexLayer = "hybrid";
    stage.scene.add(sceneGroup);

    const strong = [0, 1, 2, 3].map((i) => STRONG({ x: (i % 2 ? 1 : -1) * 9, z: (i < 2 ? 1 : -1) * 8 }));
    drawStructures(sceneGroup, strong, 30);
    const before = frameHybridContent({
      camera: stage.camera, controls: stage.controls, root: stage.scene, world: "hybrid",
    });
    expect(before.fitted).toBe(true);

    drawStructures(sceneGroup, [...strong, ...weak], 30);
    const after = frameHybridContent({
      camera: stage.camera, controls: stage.controls, root: stage.scene, world: "hybrid",
    });
    expect(after.fitted).toBe(true);
    return { stage, sceneGroup, before, after };
  }

  /** Çizilen zayıf noktaların en büyük |NDC| değeri (kadraj dışı = > 1). */
  function worstNdc(dots, camera) {
    return dots.reduce((worst, dot) => {
      const p = dot.getWorldPosition(new THREE.Vector3()).project(camera);
      return Math.max(worst, Math.abs(p.x), Math.abs(p.y));
    }, 0);
  }

  it("güçlü objelerin ayak izi içindeki 200 nokta kadrajı büyütmez", () => {
    // Noktalar ±8.5 m içinde: güçlü objelerin kutusu (±9 m) değişmemeli.
    // Derinlik de gövdenin İÇİNDE olmalı (y = −2): eski dikey halka y −3,25'e
    // indiği için noktalar (y −3) yanlışlıkla kutunun içinde sayılıyordu;
    // halka yatay olunca noktaların derinliği gerçekten kutuyu büyütüyordu.
    const weak = Array.from({ length: 200 }, (_, i) => ({
      ...WEAK(i),
      x: ((i % 20) - 10) * 0.85,
      z: (Math.floor(i / 20) - 5) * 0.85,
      y: -2,
    }));
    const { stage, sceneGroup, before, after } = frameWith(weak);

    const dots = weakMeshes(sceneGroup);
    expect(dots).toHaveLength(200);
    expect(worstNdc(dots, stage.camera)).toBeLessThan(1);
    // Noktalar kutunun içinde: kadraj noktalar yüzünden uzaklaşmaz.
    expect(after.distance).toBeCloseTo(before.distance, 5);
    // Sis zarfı çizilen içeriğin ÖTESİNDE: harita tek renge dönmez.
    expect(stage.scene.fog.near).toBeGreaterThan(after.distance);
  });

  it("ayak izinin dışına taşan 200 nokta kadrajı şişirmez, hepsi içinde kalır", () => {
    // ±15 m'ye yayılmış gürültü: kadraj veri sınırına oturmalı, patlamamalı.
    const weak = Array.from({ length: 200 }, (_, i) => WEAK(i)).map((w, i) => ({
      ...w,
      x: ((i % 20) - 10) * 1.5,
      z: (Math.floor(i / 20) - 5) * 1.5,
    }));
    const { stage, sceneGroup, after } = frameWith(weak);

    const dots = weakMeshes(sceneGroup);
    expect(dots).toHaveLength(200);
    expect(worstNdc(dots, stage.camera)).toBeLessThan(1);
    // Mesafe veri sınırıyla ölçekli kalır (nokta başına geometri/kalabalık yok).
    expect(after.distance / after.span).toBeLessThan(2);
    expect(stage.scene.fog.near).toBeGreaterThan(after.distance);
  });
});

/**
 * KADEME GRUPLARI: kademe süzgeci (güçlü · orta · zayıf) sahneyi GİZLER,
 * silmez ve kadrajı kıpırdatmaz.
 *
 * Sözleşme (operatör isteği): liste ile sahne birebir örtüşür — kapatılan
 * kademenin satırı listeden düşerken nesnesi de çizilmez, ama hiçbiri
 * sahneden ÇIKARILMAZ (grup görünürlüğü değişir) ve kadraj (kamera) aynı kalır.
 * Kademe eşlemesi tek kaynaktan (`tierFilter.tierKeyFor`); gruplar
 * `unifiedAnalysis.createTierBuckets` ile kurulur (üretim yolu).
 */
describe("kademe grupları — süzgeç sahneyi gizler, silmez", () => {
  /** Üretim yoluyla kurulmuş sahne: kovalar + çizilmiş tespitler. */
  function tieredScene() {
    const stage = makeHybridStage({ width: 960, height: 540 });
    const group = new THREE.Group();
    group.name = "unifiedScene";
    group.userData.votexLayer = "hybrid";
    const buckets = createTierBuckets(group);
    const structures = [
      STRONG(),
      STRONG({ x: 4 }),
      STRONG({ tier: "candidate", x: 8 }),
      WEAK(0),
      WEAK(1),
      WEAK(2),
    ];
    for (const key of TIER_KEYS) {
      const list = structures.filter((s) => tierKeyFor(s) === key);
      if (list.length > 0) drawStructures(buckets[key], list, 30);
    }
    stage.scene.add(group);
    return { stage, buckets, structures };
  }

  it("kapatılan kademe görünmez olur, mesh'leri sahnede kalır; kadraj kıpırdamaz", () => {
    const { stage, buckets } = tieredScene();
    const noiseBefore = buckets.noise.children.length;
    expect(noiseBefore).toBe(3);
    const boxBefore = contentBoxForWorld(stage.scene, "hybrid").clone();

    const res = applyTierVisibility(stage.scene, { noise: false });

    expect(res.applied).toBe(3);
    expect(res.hiddenTiers).toEqual(["noise"]);
    expect(buckets.noise.visible).toBe(false);
    expect(buckets.confirmed.visible).toBe(true);
    expect(buckets.candidate.visible).toBe(true);
    // Hiçbir nesne sahneden çıkarılmadı: aynı mesh'ler yerinde duruyor.
    expect(buckets.noise.children).toHaveLength(noiseBefore);
    // Kadraj kutusu değişmez (kademe kovaları katman kökünün içindedir) →
    // süzgeç aç/kapa operatörün zoom/çeyrek ayarını ezmez.
    expect(contentBoxForWorld(stage.scene, "hybrid").equals(boxBefore)).toBe(true);
  });

  it("kademe geri açılınca aynı nesneler yeniden çizilir (kopya üretilmez)", () => {
    const { stage, buckets } = tieredScene();
    const meshRef = buckets.noise.children[0];
    applyTierVisibility(stage.scene, { noise: false });
    applyTierVisibility(stage.scene, null);
    expect(buckets.noise.visible).toBe(true);
    expect(buckets.noise.children[0]).toBe(meshRef);
    expect(buckets.noise.children).toHaveLength(3);
  });

  it("kademe grubu olmayan sahnede süzgeç sessizce geçer (uydurma grup kurmaz)", () => {
    const stage = makeHybridStage();
    const res = applyTierVisibility(stage.scene, { noise: false });
    expect(res.applied).toBe(0);
    expect(stage.scene.getObjectByName("unifiedTiers") ?? null).toBeNull();
    expect(applyTierVisibility(null, { noise: false }).applied).toBe(0);
  });
});
