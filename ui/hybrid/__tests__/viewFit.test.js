import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  DEFAULT_FOG_FAR_M,
  DEFAULT_FOG_NEAR_M,
  FIT_MARGIN,
  FIT_MIN_DISTANCE_M,
  VIEW_DIRECTION,
  applyFogRange,
  applyFramingRange,
  boxExtendsOutside,
  contentBoxForWorld,
  contentFraming,
  contentPartsForWorld,
  elevationDirection,
  fitDistanceForBox,
  fitDistanceForBoxes,
  fogRangeForFit,
  frameHybridContent,
  OUTLIER_P95_FACTOR,
  planDirectionFor,
  projectedFill,
  selectFitBoxes,
  resetFogRange,
} from "../viewFit.js";
import { boxAt as boxOf, boxCornerNdc as cornerNdc } from "./helpers/headlessScene.js";

/**
 * viewFit — kadrajın ÇİZİLEN içerikten ve görüntü oranından türetilmesi.
 *
 * Regresyon: kamera `span × 2` ile kuruluyordu ve ne görüntü oranını (aspect) ne
 * de plan çerçevesinin DIŞINA taşan cetvel/künye yüksekliğini hesaba katıyordu;
 * 10 × 10 m çerçevede künye kadraj dışına taşıyordu.
 *
 * Kutu kurma ve NDC projeksiyonu `helpers/headlessScene.js`'ten okunur (bu
 * testte DOM gerekmez: saf fonksiyonlar ölçülür).
 */

describe("viewFit", () => {
  describe("fitDistanceForBox", () => {
    it("kutu büyüdükçe mesafe artar (kutu çerçeveyi belirler)", () => {
      const small = fitDistanceForBox(boxOf({ x: 10, y: 10, z: 10 }));
      const big = fitDistanceForBox(boxOf({ x: 60, y: 60, z: 60 }));
      expect(big).toBeGreaterThan(small);
    });

    it("DAR görünümde daha uzağa gider, geniş görünümde yaklaşır", () => {
      const wide = fitDistanceForBox(boxOf({ x: 60, y: 10, z: 10 }), { aspect: 2.2 });
      const narrow = fitDistanceForBox(boxOf({ x: 60, y: 10, z: 10 }), { aspect: 0.6 });
      expect(narrow).toBeGreaterThan(wide);
    });

    it("boş kutuda taban mesafeye düşer (uydurma kadraj yok)", () => {
      expect(fitDistanceForBox(new THREE.Box3())).toBe(FIT_MIN_DISTANCE_M);
      expect(fitDistanceForBox(null)).toBe(FIT_MIN_DISTANCE_M);
      expect(fitDistanceForBox(boxOf({ x: 0.001, y: 0.001, z: 0.001 }))).toBe(FIT_MIN_DISTANCE_M);
    });

    it("pay (margin) en az 1 — içerik kadraja tam dayanmaz", () => {
      expect(FIT_MARGIN).toBeGreaterThan(1);
      const tight = fitDistanceForBox(boxOf({ x: 40, y: 40, z: 40 }), { margin: 1 });
      const padded = fitDistanceForBox(boxOf({ x: 40, y: 40, z: 40 }), { margin: 1.2 });
      expect(padded).toBeGreaterThan(tight);
    });

    it("geçersiz sayısal girdiler varsayılana düşer (NaN sızmaz)", () => {
      const d = fitDistanceForBox(boxOf({ x: 30, y: 30, z: 30 }), {
        fovDeg: Number.NaN,
        aspect: 0,
        margin: Number.NaN,
        minDist: -5,
      });
      expect(Number.isFinite(d)).toBe(true);
      expect(d).toBeGreaterThan(0);
    });

    it('varsayılan yön sabittir (izometrik bakış)', () => {
      expect(VIEW_DIRECTION).toEqual({ x: 0.6, y: 0.4, z: 0.5 });
    });
  });

  describe("plan kadrajı (yükseliş içerik + tuval oranından türetilir)", () => {
    /** Düz harita: 12,39 × 14,67 m zemin (canlı sahnenin ölçülen çerçevesi). */
    const flatMap = () => boxOf({ x: 12.39, y: 0.04, z: 14.67 }, { x: 0, y: -0.02, z: 0 });
    const pitchOf = (d) => (Math.asin(d.y / Math.hypot(d.x, d.y, d.z)) * 180) / Math.PI;

    it("elevationDirection: azimut korunur, yükseliş dikleşir (90° = tam üstten)", () => {
      const flat = elevationDirection({ x: 0.6, z: 0.5 }, 0);
      const plan = elevationDirection({ x: 0.6, z: 0.5 }, 60);
      const top = elevationDirection({ x: 0.6, z: 0.5 }, 90);
      expect(Math.hypot(flat.x, flat.y, flat.z)).toBeCloseTo(1, 9);
      expect(flat.y).toBeCloseTo(0, 9);
      expect(Math.atan2(plan.z, plan.x)).toBeCloseTo(Math.atan2(0.5, 0.6), 9);
      expect(pitchOf(plan)).toBeCloseTo(60, 6);
      expect(top.y).toBeCloseTo(1, 9);
      expect(top.x).toBeCloseTo(0, 9);
      // Azimut yok/bozuk → güvenli yön (NaN sızmaz).
      expect(pitchOf(elevationDirection(null, Number.NaN))).toBeCloseTo(60, 6);
    });

    it("projectedFill ÜÇ'ün gerçek projeksiyonuyla aynı sonucu verir (tek kural)", () => {
      const box = flatMap();
      const center = box.getCenter(new THREE.Vector3());
      const direction = elevationDirection({ x: 0.6, z: 0.5 }, 59);
      const distance = 27.19;
      const camera = new THREE.PerspectiveCamera(45, 1.413, 0.1, 500);
      camera.position.copy(center).addScaledVector(
        new THREE.Vector3(direction.x, direction.y, direction.z).normalize(),
        distance,
      );
      camera.lookAt(center);
      camera.updateMatrixWorld(true);
      const corners = cornerNdc(box, camera);
      const realX = (Math.max(...corners.map((c) => c.x)) - Math.min(...corners.map((c) => c.x))) / 2;
      const realY = (Math.max(...corners.map((c) => c.y)) - Math.min(...corners.map((c) => c.y))) / 2;
      const fill = projectedFill([box], { center, direction, distance, fovDeg: 45, aspect: 1.413 });
      expect(fill.width).toBeCloseTo(realX, 6);
      expect(fill.height).toBeCloseTo(realY, 6);
      // Kamera düzleminin gerisinde köşe varsa ölçüm YAPILMAZ.
      expect(projectedFill([box], { center, direction, distance: 1, fovDeg: 45, aspect: 1.413 })).toBeNull();
      expect(projectedFill([], { distance: 10 })).toBeNull();
    });

    it("hedef doluluğu tutan EN YATIK yükseliş seçilir (bir derece aşağısı tutmaz)", () => {
      const box = flatMap();
      const plan = planDirectionFor({
        boxes: [box], aspect: 1.413, targetFill: 0.75, minElevationDeg: 32, stepDeg: 1,
      });
      expect(plan.reached).toBe(true);
      expect(plan.fill.height).toBeGreaterThanOrEqual(0.75);
      expect(plan.elevationDeg).toBeGreaterThan(90 - 40);
      expect(plan.elevationDeg).toBeLessThan(90);
      // Bir derece daha yatık: hedef TUTMUYOR (yoksa daha yatığı seçilirdi).
      const lower = planDirectionFor({
        boxes: [box],
        aspect: 1.413,
        targetFill: 0.75,
        minElevationDeg: plan.elevationDeg - 1,
        maxElevationDeg: plan.elevationDeg - 1,
      });
      expect(lower.reached).toBe(false);
      expect(lower.fill.height).toBeLessThan(0.75);
      // Mesafe ölçülen yönle aynı formülden gelir.
      const direction = plan.direction;
      expect(plan.distance).toBeCloseTo(fitDistanceForBox(box, {
        direction, aspect: 1.413, fovDeg: 45,
      }), 6);
    });

    it("en/boy oranı açıyı değiştirir (dar tuvalde hedef daha dik açı ister)", () => {
      const box = flatMap();
      const wide = planDirectionFor({ boxes: [box], aspect: 1.8, targetFill: 0.75 });
      const tally = planDirectionFor({ boxes: [box], aspect: 0.8, targetFill: 0.75 });
      expect(wide.reached).toBe(true);
      expect(wide.fill.height).toBeGreaterThanOrEqual(0.75);
      // Dar (dikey) tuvalde yatayda taşmamak dikey doluluğu sınırlar → dikleşir.
      expect(tally.elevationDeg).toBeGreaterThan(wide.elevationDeg + 5);
    });

    it("azimut ADAYLARI: hedefi tutanlar arasından yatayda EN DOLU olan seçilir", () => {
      const square = boxOf({ x: 16, y: 0.04, z: 16 });
      const diagonal = planDirectionFor({ boxes: [square], aspect: 1.413, targetFill: 0.75 });
      const axisAligned = planDirectionFor({
        boxes: [square],
        aspect: 1.413,
        targetFill: 0.75,
        azimuths: [{ x: 0.6, z: 0.5 }, { x: 1, z: 0 }, { x: 0, z: 1 }],
      });
      expect(axisAligned.reached).toBe(true);
      expect(axisAligned.fill.height).toBeGreaterThanOrEqual(0.75);
      // Kare harita köşegen bakışta 1,41 kat şişer: eksene hizalı hem daha dolu
      // hem daha yakın olmalı (dönen kare köşegeni kutuyu büyütüyordu).
      expect(axisAligned.fill.width).toBeGreaterThan(diagonal.fill.width + 0.05);
      expect(axisAligned.distance).toBeLessThan(diagonal.distance);
      expect(Math.max(Math.abs(axisAligned.azimuth.x), Math.abs(axisAligned.azimuth.z))).toBeCloseTo(1, 6);
      // Tek aday verilirse yön DEĞİŞMEZ (eski davranış birebir).
      const single = planDirectionFor({ boxes: [square], aspect: 1.413, azimuths: [{ x: 0, z: 1 }] });
      expect(single.azimuth).toEqual({ x: 0, z: 1 });
    });

    it("SABİTLENMİŞ yön kazanır (yatayda daha dolu aday olsa bile)", () => {
      const square = boxOf({ x: 16, y: 0.04, z: 16 });
      const free = planDirectionFor({
        boxes: [square], aspect: 1.413, azimuths: [{ x: 0.6, z: 0.5 }, { x: 1, z: 0 }, { x: 0, z: 1 }],
      });
      const pinned = planDirectionFor({
        boxes: [square],
        aspect: 1.413,
        azimuths: [{ x: 0.6, z: 0.5 }, { x: 1, z: 0 }, { x: 0, z: 1 }],
        pinnedAzimuth: { x: 0, z: 1 },
      });
      expect(pinned.pinned).toBe(true);
      expect(pinned.azimuth).toEqual({ x: 0, z: 1 });
      expect(pinned.fill.height).toBeGreaterThanOrEqual(0.75);
      // Sabit tuttuğunda "düşürüldü" sebebi YOK (satır uydurma gerekçe yazmaz).
      expect(pinned.pinSkipped).toBeNull();
      // Serbest seçim daha dolu bir aday buluyorsa bile sabit yön EZİLMEZ.
      expect(free.pinned).toBe(false);
      expect(pinned.azimuth).not.toEqual(free.azimuth);
      expect(free.fill.width).toBeGreaterThan(0);
    });

    it("sabit yön hedefi TUTAMIYORSA seçim serbest kalır (yön sabitliği hedefin önüne geçmez)", () => {
      const long = boxOf({ x: 40, y: 0.04, z: 8 });
      const pinned = planDirectionFor({
        boxes: [long],
        aspect: 1.413,
        azimuths: [{ x: 0.6, z: 0.5 }, { x: 1, z: 0 }, { x: 0, z: 1 }],
        pinnedAzimuth: { x: 0, z: 1 },
      });
      expect(pinned.pinned).toBe(false);
      expect(pinned.reached).toBe(true);
      expect(pinned.azimuth).not.toEqual({ x: 0, z: 1 });
      // Sebep KAYBOLMAZ: hangi yön sabitlenmişti, orada doluluk ne çıktı, hedef ne.
      expect(pinned.pinSkipped.azimuth).toEqual({ x: 0, z: 1 });
      expect(pinned.pinSkipped.targetFill).toBeCloseTo(0.75, 6);
      expect(pinned.pinSkipped.fill.height).toBeLessThan(0.75);
    });

    it("hedefi tutamayan aday ELENİR (uzun harita köşegen bakışta kalır)", () => {
      const long = boxOf({ x: 40, y: 0.04, z: 8 });
      const plan = planDirectionFor({
        boxes: [long],
        aspect: 1.413,
        targetFill: 0.75,
        azimuths: [{ x: 0.6, z: 0.5 }, { x: 1, z: 0 }, { x: 0, z: 1 }],
      });
      expect(plan.reached).toBe(true);
      // Uzun eksen ekran dikeyine gelirse (x hizalı) yatay doluluk çöker; seçilmez.
      expect(plan.azimuth).toEqual({ x: 0.6, z: 0.5 });
    });

    it("haritanın ŞEKLİ açıyı değiştirir: uzun harita daha yatık açıyla dolar", () => {
      // Aynı tuval (aspect 0,8), iki farklı harita şekli; ikisi de hedefi tutuyor.
      // (Azimut adayları KAPALI: yalnız şeklin yükselişe etkisi ölçülür.)
      const long = planDirectionFor({
        boxes: [boxOf({ x: 40, y: 0.04, z: 8 })], aspect: 0.8, targetFill: 0.75,
      });
      const squat = planDirectionFor({
        boxes: [boxOf({ x: 30, y: 0.04, z: 10 })], aspect: 0.8, targetFill: 0.75,
      });
      expect(long.reached && squat.reached).toBe(true);
      expect(long.elevationDeg).toBeLessThan(squat.elevationDeg);
      // Şekil ölçülen izdüşümden girer: iki harita aynı açıyı almaz.
      expect(long.elevationDeg).not.toBe(squat.elevationDeg);
    });

    it("hedef hiçbir açıda tutmuyorsa EN DOLU açı + reached:false", () => {
      const plan = planDirectionFor({ boxes: [flatMap()], aspect: 0.4, targetFill: 0.75 });
      expect(plan.reached).toBe(false);
      expect(pitchOf(plan.direction)).toBeCloseTo(89, 6); // en dik (tam 90° değil)
      expect(plan.fill.height).toBeLessThan(0.75);
      expect(plan.fill.height).toBeGreaterThan(0.3);
      // Hedef ÖLÇÜLEN dolulukla birlikte geri yazılır: satır "bant neden kaldı"yı
      // bu sayılardan yazar (panel ikinci bir hesap yapmaz).
      expect(plan.targetFill).toBeCloseTo(0.75, 6);
    });

    it("boş içerikte uydurma açı yok (sebep yazılır)", () => {
      const plan = planDirectionFor({ boxes: [], aspect: 1.5 });
      expect(plan.reached).toBe(false);
      expect(plan.fill).toBeNull();
      expect(plan.reason).toBeTruthy();
      expect(plan.distance).toBe(FIT_MIN_DISTANCE_M);
    });

    it("contentFraming({plan}) yönü kendisi seçer ve ölçüyü geri yazar", () => {
      const scene = new THREE.Scene();
      const group = new THREE.Group();
      group.userData.votexLayer = "hybrid";
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(12.39, 14.67));
      ground.rotation.x = -Math.PI / 2;
      group.add(ground);
      scene.add(group);
      const camera = new THREE.PerspectiveCamera(45, 1.413, 0.1, 500);
      const planned = contentFraming({
        camera, root: scene, world: "hybrid", perPart: true, plan: { azimuth: { x: 0.6, z: 0.5 } },
      });
      expect(planned.fitted).toBe(true);
      expect(planned.elevationDeg).toBeGreaterThan(32);
      expect(planned.fill.height).toBeGreaterThanOrEqual(0.75);
      expect(planned.planReached).toBe(true);
      // Hedef tuttu: "tutturulamadı" sebebi YOK.
      expect(planned.planFillShort).toBeNull();
      // Hedef HİÇBİR adayda tutmazsa (dar tuval) en dolu açı + ölçülen değer.
      const narrow = new THREE.PerspectiveCamera(45, 0.4, 0.1, 500);
      const short = contentFraming({ camera: narrow, root: scene, world: "hybrid", perPart: true, plan: {} });
      expect(short.planReached).toBe(false);
      expect(short.planFillShort.fill.height).toBeLessThan(0.75);
      expect(short.planFillShort.fill.height).toBeGreaterThan(0.3);
      expect(short.planFillShort.targetFill).toBeCloseTo(0.75, 6);
      // Poz = merkez + seçilen yön × mesafe.
      const want = planned.center.clone().addScaledVector(
        new THREE.Vector3(planned.direction.x, planned.direction.y, planned.direction.z).normalize(),
        planned.distance,
      );
      expect(planned.position.distanceTo(want)).toBeCloseTo(0, 6);
      // Plan YOKSA yön bildirilmez (operatörün yönü kullanılır).
      const fixed = contentFraming({ camera, root: scene, world: "hybrid" });
      expect(fixed.elevationDeg).toBeNull();
      expect(fixed.fill).toBeNull();
      expect(fixed.position.distanceTo(planned.position)).toBeGreaterThan(0);
    });

    it("SABİT YÜKSELİŞ: açı sabit, 'hedef altı' iddiası YOK, doluluk yine ÖLÇÜLÜ", () => {
      const scene = new THREE.Scene();
      const group = new THREE.Group();
      group.userData.votexLayer = "hybrid";
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(12.39, 14.67));
      ground.rotation.x = -Math.PI / 2;
      group.add(ground);
      scene.add(group);
      const camera = new THREE.PerspectiveCamera(45, 0.4, 0.1, 500);
      const side = contentFraming({
        camera, root: scene, world: "hybrid", perPart: true,
        plan: { elevationDeg: 22, pinnedAzimuth: { x: 1, z: 0 } },
      });
      expect(side.fitted).toBe(true);
      expect(side.planFixedElevation).toBe(true);
      expect(side.elevationDeg).toBeCloseTo(22, 6);
      // Sabit yön AYNEN kullanılır (harita dönmez) ve "düşürüldü" sebebi yok.
      expect(side.planPinned).toBe(true);
      expect(side.azimuth).toEqual({ x: 1, z: 0 });
      expect(side.planPin).toBeNull();
      // Hedef doluluk bu açıda bir ÖLÇÜT DEĞİL: kalıcı "hedef altı" alarmı
      // kurulmaz, ölçülen doluluk yine taşınır (sayı uydurulmaz).
      expect(side.planReached).toBe(false);
      expect(side.planFillShort).toBeNull();
      expect(side.fill.height).toBeGreaterThan(0);
    });
  });

  describe("sis zarfı (fog) kadraja bağlıdır", () => {
    // Sis faktörü = (d − near) / (far − near); içerik d ≤ distance'te durur.
    const fogAt = (d, { near, far }) => Math.min(1, Math.max(0, (d - near) / (far - near)));

    it("kadraj mesafesinde içerik SİS ALMAZ (eski sabit zarf alıyordu)", () => {
      // Ölçülen regresyon: 100 m çerçevede kamera 161.7 m → (161.7−45)/115 = %100.
      const { near, far } = fogRangeForFit(161.7, 100);
      expect(fogAt(161.7, { near, far })).toBe(0);
      expect(fogAt(100, { near, far })).toBe(0);
      // İçeriğin EN UZAK köşesi de sisten muaf (kamera uzaklığı + yarı köşegen).
      expect(fogAt(161.7 + 50, { near, far })).toBe(0);
      // `near` TAM en uzak köşededir: içerik bitene kadar sis yok.
      expect(near).toBeCloseTo(161.7 + 50, 6);
      expect(far).toBeGreaterThan(near);
    });

    it("zarf mesafeyle BÜYÜR (500 m çerçevede harita tek renge dönmez)", () => {
      const small = fogRangeForFit(20, 10);
      const big = fogRangeForFit(790, 500);
      expect(big.far).toBeGreaterThan(small.far);
      expect(big.near).toBeGreaterThan(small.near);
      expect(fogAt(790, big)).toBe(0);
      expect(fogAt(790 + 250, big)).toBe(0);
      expect(fogAt(160, small)).toBeGreaterThan(0); // sis hâlâ çalışıyor
    });

    it("küçük sahnede varsayılan görünüm KORUNUR (far altına inilmez)", () => {
      const { near, far } = fogRangeForFit(7.9, 8);
      expect(near).toBe(DEFAULT_FOG_NEAR_M);
      expect(far).toBe(DEFAULT_FOG_FAR_M);
      expect(far - near).toBe(115);
    });

    it("geçersiz girdide NaN sızmaz", () => {
      const { near, far } = fogRangeForFit(Number.NaN, Number.NaN);
      expect(Number.isFinite(near)).toBe(true);
      expect(Number.isFinite(far)).toBe(true);
      expect(far).toBeGreaterThan(near);
    });

    it("sis yoksa sessizce geçer, varsayılana dönüş değerleri yazar", () => {
      expect(applyFogRange(null, 100, 100)).toBe(null);
      expect(resetFogRange(null)).toBe(null);
      const fog = { near: 1, far: 2 };
      resetFogRange(fog);
      expect(fog).toEqual({ near: DEFAULT_FOG_NEAR_M, far: DEFAULT_FOG_FAR_M });
    });
  });

  describe("boxExtendsOutside (tazeleme kararının saf parçası)", () => {
    const outer = boxOf({ x: 10, y: 10, z: 10 });

    it("içerideki kutu false, taşan kutu true", () => {
      expect(boxExtendsOutside(boxOf({ x: 2, y: 2, z: 2 }), outer)).toBe(false);
      expect(boxExtendsOutside(boxOf({ x: 2, y: 2, z: 2 }, { x: 0, y: 0, z: 3 }), outer)).toBe(false);
      // +y'ye 6 m kayan kutu (y 5…7) kutunun (y −5…5) DIŞINA taşar.
      expect(boxExtendsOutside(boxOf({ x: 2, y: 2, z: 2 }, { x: 0, y: 6, z: 0 }), outer)).toBe(true);
      // Tam sınırda duran kutu taşma sayılmaz (eşitlik yeter).
      expect(boxExtendsOutside(boxOf({ x: 10, y: 10, z: 10 }), outer)).toBe(false);
      expect(boxExtendsOutside(boxOf({ x: 20, y: 2, z: 2 }), outer)).toBe(true);
    });

    it("tolerans küçük taşmayı yok sayar", () => {
      const slightly = boxOf({ x: 10.4, y: 10, z: 10 });
      expect(boxExtendsOutside(slightly, outer)).toBe(true);
      expect(boxExtendsOutside(slightly, outer, 0.5)).toBe(false);
      // Geçersiz tolerans 0 sayılır (NaN sızmaz).
      expect(boxExtendsOutside(slightly, outer, Number.NaN)).toBe(true);
      expect(boxExtendsOutside(slightly, outer, -5)).toBe(true);
    });

    it("boş/eksik kutu: kıpırdatacak içerik yoksa false, kadraj yoksa true", () => {
      expect(boxExtendsOutside(new THREE.Box3(), outer)).toBe(false);
      expect(boxExtendsOutside(null, outer)).toBe(false);
      expect(boxExtendsOutside(boxOf({ x: 2, y: 2, z: 2 }), new THREE.Box3())).toBe(true);
      expect(boxExtendsOutside(boxOf({ x: 2, y: 2, z: 2 }), null)).toBe(true);
    });
  });

  describe("contentBoxForWorld", () => {
    it("yalnız seçili dünyanın katmanını ve ÇOCUKLARINI kapsar", () => {
      const scene = new THREE.Scene();
      const hybrid = new THREE.Group();
      hybrid.userData.votexLayer = "hybrid";
      hybrid.add(new THREE.Mesh(new THREE.BoxGeometry(30, 1, 30)));
      // Çocuk katman etiketi taşımaz: kutu grup kökünden büyütülür.
      hybrid.position.y = 5;
      scene.add(hybrid);
      const csv = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4));
      csv.userData.votexLayer = "csv";
      csv.position.set(200, 0, 0);
      scene.add(csv);

      const box = contentBoxForWorld(scene, "hybrid");
      expect(box.isEmpty()).toBe(false);
      expect(box.max.x).toBeCloseTo(15, 5);
      expect(box.max.y).toBeCloseTo(5.5, 5);
      expect(box.max.x).toBeLessThan(100); // csv dünyası sızmadı

      expect(contentBoxForWorld(scene, "elic").isEmpty()).toBe(true);
      expect(contentBoxForWorld(null, "hybrid").isEmpty()).toBe(true);
    });

    it("görünmeyen katmanı saymaz (kapalı dünya kadrajı belirlemez)", () => {
      const scene = new THREE.Scene();
      const hidden = new THREE.Mesh(new THREE.BoxGeometry(100, 1, 100));
      hidden.userData.votexLayer = "hybrid";
      hidden.visible = false;
      scene.add(hidden);
      expect(contentBoxForWorld(scene, "hybrid").isEmpty()).toBe(true);
    });
  });

  describe("contentPartsForWorld (düz harita: birleşim kutusunun boş köşesi kadrajı büyütmez)", () => {
    /** Düz harita + üstünde küçük işaret: birleşim kutusu kalın, parçalar düz. */
    function flatMapScene() {
      const scene = new THREE.Scene();
      const group = new THREE.Group();
      group.userData.votexLayer = "hybrid";
      const ground = new THREE.Mesh(new THREE.BoxGeometry(12.39, 0, 14.67));
      ground.name = "ground";
      const ball = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44));
      ball.position.set(3.2, 0.2, -3.3);
      // İşaret direği haritanın 1,1 m ALTINA iner → birleşim kutusu kalınlaşır.
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.1, 0.02));
      pole.position.set(3.2, -0.55, -3.3);
      group.add(ground, ball, pole);
      scene.add(group);
      return scene;
    }

    it("parçalar YAPRAK kutulardır (katman etiketi grup kökünde olsa da)", () => {
      const { box, parts } = contentPartsForWorld(flatMapScene(), "hybrid");
      expect(parts.length).toBe(3);
      // Zeminin KENDİ kutusu düzdür; birleşim kutusu işaret yüzünden kalındır.
      const flat = parts.find((p) => p.max.y - p.min.y < 1e-6);
      expect(flat).toBeTruthy();
      expect(box.max.y - box.min.y).toBeGreaterThan(0.4);
    });

    it("gizli katmanın parçaları YOK", () => {
      const scene = flatMapScene();
      scene.children[0].visible = false;
      expect(contentPartsForWorld(scene, "hybrid").parts).toEqual([]);
      expect(contentPartsForWorld(null, "hybrid").parts).toEqual([]);
    });

    it("parça fiti birleşim fitinden YAKIN, her parça kadraj içinde", () => {
      const { box, parts } = contentPartsForWorld(flatMapScene(), "hybrid");
      const camera = new THREE.PerspectiveCamera(45, 1.413, 0.1, 500);
      camera.position.set(13.33, 11.86, 15.38);
      const direction = { x: 0.542, y: 0.5, z: 0.625 };
      const opts = {
        center: box.getCenter(new THREE.Vector3()),
        direction,
        fovDeg: camera.fov,
        aspect: camera.aspect,
        margin: FIT_MARGIN,
        minDist: FIT_MIN_DISTANCE_M,
      };
      const union = fitDistanceForBox(box, opts);
      const perPart = fitDistanceForBoxes(parts, opts);
      expect(perPart).toBeLessThan(union);
      // Her parça köşesi kadrajın içinde kalır (kırpma yok).
      const test = camera.clone();
      test.position.copy(opts.center).addScaledVector(
        new THREE.Vector3(direction.x, direction.y, direction.z).normalize(),
        perPart,
      );
      test.lookAt(opts.center);
      test.updateMatrixWorld(true);
      for (const part of parts) {
        for (const corner of cornerNdc(part, test)) {
          expect(Math.abs(corner.x)).toBeLessThanOrEqual(1);
          expect(Math.abs(corner.y)).toBeLessThanOrEqual(1);
        }
      }
    });

    it("contentFraming({perPart}) düz haritayı DAHA BÜYÜK çizer", () => {
      const scene = flatMapScene();
      const camera = new THREE.PerspectiveCamera(45, 1.413, 0.1, 500);
      camera.position.set(13.33, 11.86, 15.38);
      const direction = { x: 0.542, y: 0.5, z: 0.625 };
      const boxFit = contentFraming({ camera, root: scene, world: "hybrid", direction });
      const partFit = contentFraming({ camera, root: scene, world: "hybrid", direction, perPart: true });
      expect(partFit.distance).toBeLessThan(boxFit.distance);
      // Aynı merkeze bakılır (kamera oynamıyor, yalnız daha yakına gelir).
      expect(partFit.center.distanceTo(boxFit.center)).toBeCloseTo(0, 6);
      const ndcWidth = (framing) => {
        const test = camera.clone();
        test.position.copy(framing.position);
        test.lookAt(framing.center);
        test.updateMatrixWorld(true);
        const { parts } = contentPartsForWorld(scene, "hybrid", direction);
        const ground = parts.find((p) => p.max.y - p.min.y < 1e-6);
        const corners = cornerNdc(ground, test);
        return Math.max(...corners.map((c) => c.x)) - Math.min(...corners.map((c) => c.x));
      };
      expect(ndcWidth(partFit)).toBeGreaterThan(ndcWidth(boxFit) * 1.03);
    });
  });

  describe("contentFraming (kadraj HESABI — kameraya dokunmaz)", () => {
    function sceneWithHybrid({ sizeM = 30, y = 2.5, offsetZ = 17 } = {}) {
      const scene = new THREE.Scene();
      const group = new THREE.Group();
      group.userData.votexLayer = "hybrid";
      const plane = new THREE.Mesh(new THREE.BoxGeometry(sizeM, 1, sizeM));
      const badge = new THREE.Mesh(new THREE.BoxGeometry(sizeM / 2, y, 0.1));
      badge.position.set(0, y, offsetZ);
      group.add(plane, badge);
      scene.add(group);
      return scene;
    }

    it("hedef POZU söyler ama kamerayı kıpırdatmaz (yumuşak uçuşun hedefi)", () => {
      const camera = new THREE.PerspectiveCamera(45, 1.78, 0.1, 500);
      camera.position.set(26, 18, 30);
      const before = camera.position.clone();
      const scene = sceneWithHybrid({ offsetZ: 40 });
      const framing = contentFraming({ camera, root: scene, world: "hybrid" });
      expect(framing.fitted).toBe(true);
      expect(camera.position.distanceTo(before)).toBe(0);
      // Poz = merkez + yön × mesafe (ANİ) uygulamanın koyduğu yerle aynı.
      const immediate = frameHybridContent({ camera, root: scene, world: "hybrid" });
      expect(camera.position.distanceTo(immediate.position)).toBe(0);
      expect(framing.position.distanceTo(immediate.position)).toBe(0);
    });

    it("içerik yoksa poz YOK (uydurma hedef yok)", () => {
      const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 500);
      const framing = contentFraming({ camera, root: new THREE.Scene(), world: "hybrid" });
      expect(framing.fitted).toBe(false);
      expect(framing.position).toBeNull();
      expect(framing.reason).toBeTruthy();
    });

    it("zarf (`far`/sis) kadrajdan kurulur ve `far` geri KISILMAZ", () => {
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 600);
      camera.far = 5000;
      const scene = sceneWithHybrid({ offsetZ: 40 });
      scene.fog = new THREE.Fog(0x080c10, 45, 160);
      const framing = contentFraming({ camera, root: scene, world: "hybrid" });
      applyFramingRange(scene, camera, framing);
      // `far` genişletilir, asla kısılmaz (başka görünümün payı sessizce değişmez).
      expect(camera.far).toBe(5000);
      // Sis: İÇERİK muaf — `near` içeriğin en uzak köşesine kurulur.
      const content = framing.size.length();
      expect(scene.fog.near).toBeCloseTo(framing.distance + content / 2, 6);
      expect(scene.fog.far).toBeGreaterThan(framing.distance + content);
    });
  });

  describe("frameHybridContent", () => {
    function sceneWithHybrid({ sizeM = 30, y = 2.5, offsetZ = 17 } = {}) {
      const scene = new THREE.Scene();
      const group = new THREE.Group();
      group.userData.votexLayer = "hybrid";
      const plane = new THREE.Mesh(new THREE.BoxGeometry(sizeM, 1, sizeM));
      const ruler = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.6, 0.4));
      ruler.position.set(0, 1.2, sizeM / 2);
      const badge = new THREE.Mesh(new THREE.BoxGeometry(sizeM / 2, y, 0.1));
      badge.position.set(0, y, offsetZ);
      group.add(plane, ruler, badge);
      scene.add(group);
      return scene;
    }

    it("fit sonrası İÇERİK KUTUSUNUN TÜM KÖŞLERİ kadraj içinde olur", () => {
      for (const aspect of [0.6, 1, 1.78, 2.4]) {
        const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 500);
        const scene = sceneWithHybrid({ offsetZ: 40 });
        const controls = { target: new THREE.Vector3() };
        const info = frameHybridContent({ camera, controls, root: scene, world: "hybrid" });
        expect(info.fitted).toBe(true);
        const box = contentBoxForWorld(scene, "hybrid");
        for (const p of cornerNdc(box, camera)) {
          expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
          expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
          expect(p.z).toBeGreaterThanOrEqual(-1);
          expect(p.z).toBeLessThanOrEqual(1);
        }
        // Kamera içeriğin merkezine bakar (controls.target da orada).
        expect(controls.target.distanceTo(info.center)).toBeLessThan(1e-6);
      }
    });

    it("içerik yoksa kamera KIPIRDAMAZ (uydurma kadraj yok)", () => {
      const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 500);
      camera.position.set(26, 18, 30);
      const before = camera.position.clone();
      const info = frameHybridContent({
        camera,
        controls: { target: new THREE.Vector3() },
        root: new THREE.Scene(),
        world: "hybrid",
      });
      expect(info.fitted).toBe(false);
      expect(info.reason).toBeTruthy();
      expect(camera.position.distanceTo(before)).toBe(0);
    });

    it("sahne/kamera yoksa güvenli döner", () => {
      expect(frameHybridContent({}).fitted).toBe(false);
      expect(frameHybridContent({ world: "hybrid" }).fitted).toBe(false);
    });

    it("kendi içeriğini kırpmaz: `far` içeriği kapsayacak kadar uzar", () => {
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
      const scene = sceneWithHybrid({ offsetZ: 400 });
      const info = frameHybridContent({
        camera,
        controls: { target: new THREE.Vector3() },
        root: scene,
        world: "hybrid",
      });
      expect(info.fitted).toBe(true);
      expect(info.distance + info.size.length()).toBeGreaterThan(500);
      expect(camera.far).toBeGreaterThan(info.distance + info.size.length());
    });

    it("kadraj kurulunca sahnenin SİS zarfı içeriğe göre kurulur", () => {
      const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 500);
      const scene = sceneWithHybrid({ offsetZ: 40 });
      scene.fog = new THREE.Fog(0x080c10, 45, 160);
      const info = frameHybridContent({
        camera,
        controls: { target: new THREE.Vector3() },
        root: scene,
        world: "hybrid",
      });
      expect(info.fitted).toBe(true);
      const expected = fogRangeForFit(info.distance, info.size.length());
      expect(scene.fog.near).toBeCloseTo(expected.near, 6);
      expect(scene.fog.far).toBeCloseTo(expected.far, 6);
      // Çizilen içerik sisten MUAF: kamera ve en uzak köşe 0 sisle çizilir.
      const fogAt = (d) => (d - scene.fog.near) / (scene.fog.far - scene.fog.near);
      expect(fogAt(info.distance + info.size.length() / 2)).toBeLessThanOrEqual(0);
    });

    it("içerik yoksa SİS zarfına dokunulmaz (kamera gibi)", () => {
      const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 500);
      const scene = new THREE.Scene();
      scene.fog = new THREE.Fog(0x080c10, 45, 160);
      const info = frameHybridContent({
        camera,
        controls: { target: new THREE.Vector3() },
        root: scene,
        world: "hybrid",
      });
      expect(info.fitted).toBe(false);
      expect(scene.fog.near).toBe(DEFAULT_FOG_NEAR_M);
      expect(scene.fog.far).toBe(DEFAULT_FOG_FAR_M);
    });

    it("könne bakış yönü korunur (operatörün çeyreği ezilmez)", () => {
      const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 500);
      const scene = sceneWithHybrid();
      const info = frameHybridContent({
        camera,
        controls: { target: new THREE.Vector3() },
        root: scene,
        world: "hybrid",
      });
      const dir = camera.position.clone().sub(info.center).normalize();
      const expected = new THREE.Vector3(VIEW_DIRECTION.x, VIEW_DIRECTION.y, VIEW_DIRECTION.z).normalize();
      expect(dir.distanceTo(expected)).toBeLessThan(1e-6);
    });
  });
});

describe("selectFitBoxes (aykırı parça süzgeci — eşik VERİDEN)", () => {
  const boxesAt = (xs, size = 0.5) => xs.map((x) => boxOf({ x: size, y: size, z: size }, { x, y: 0, z: 0 }));

  it("dar dağılımda hiçbir parça kırpılmaz", () => {
    const boxes = boxesAt([0, 1, 2, 3, 4, 5]);
    const sel = selectFitBoxes(boxes);
    expect(sel.outliers).toHaveLength(0);
    expect(sel.fit).toHaveLength(boxes.length);
  });

  it("tek uzak parça ayrılır, çekirdek kadrajda kalır", () => {
    const xs = [];
    for (let i = 0; i < 40; i += 1) xs.push(i * 0.2);
    xs.push(60);
    const boxes = boxesAt(xs);
    const sel = selectFitBoxes(boxes);
    expect(sel.outliers).toHaveLength(1);
    expect(sel.fit).toHaveLength(xs.length - 1);
  });

  it("kitle kırpma yok: aykırı payı tavanı aşarsa süzgeç kapanır", () => {
    const xs = [];
    for (let i = 0; i < 10; i += 1) xs.push(i * 0.2);
    xs.push(40, 50, 60);
    const sel = selectFitBoxes(boxesAt(xs));
    expect(sel.outliers).toHaveLength(0);
    expect(sel.fit).toHaveLength(xs.length);
  });

  it("3'ten az parçada süzgeç kapalı (uydurma aykırı yok)", () => {
    const boxes = boxesAt([0, 1, 60]);
    const sel = selectFitBoxes(boxes);
    expect(sel.outliers).toHaveLength(0);
    expect(sel.fit).toHaveLength(3);
  });

  it("eşik ölçülen gerçek en kötü oranın üstünde (sabit uydurma değil)", () => {
    // Gerçek kayıtlarda max/p95 = 1,87 · 1,76 · 1,79 ölçüldü; eşik bunun
    // üstünde olmalı ki gerçek saha kırpılmasın.
    expect(OUTLIER_P95_FACTOR).toBeGreaterThan(1.87);
  });

  it("contentFraming: aykırı parça mesafeyi şişirmez, sayısı bildirilir", () => {
    const scene = new THREE.Scene();
    // Gerçek harita gibi çok parçalı çekirdek: süzgeç payı tavanda kalsın.
    for (let i = 0; i < 40; i += 1) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial());
      mesh.position.set(i * 0.1, 0, 0);
      mesh.userData.votexLayer = "hybrid";
      scene.add(mesh);
    }
    const far = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    far.position.set(60, 0, 0);
    far.userData.votexLayer = "hybrid";
    scene.add(far);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000);
    const trimmed = contentFraming({
      camera, root: scene, world: "hybrid", perPart: true, trimOutliers: true, direction: VIEW_DIRECTION,
    });
    const untrimmed = contentFraming({
      camera, root: scene, world: "hybrid", perPart: true, direction: VIEW_DIRECTION,
    });
    expect(trimmed.fitted).toBe(true);
    expect(trimmed.outliers).toBe(1);
    expect(trimmed.distance).toBeLessThan(untrimmed.distance * 0.5);
    // Kırpılan parça kadraj kutusunun DIŞINDA (silinmedi, sadece kadraja girmedi).
    expect(trimmed.fitBox.max.x).toBeLessThan(10);
  });
});
