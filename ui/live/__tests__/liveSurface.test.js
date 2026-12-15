import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import {
  cancelFramingGlide,
  drawSurface,
  emptySurface,
  reflowSurface,
  refitIfContentChanged,
  returnToAutoPose,
  offFrameNote,
  refitSurface,
  autoPoseHeld,
} from "../liveSurface.js";
import * as THREE from "three";
import {
  LIVE_LAST_MARK_NAME,
  LIVE_SURFACE_NAME,
  liveFraming,
  liveSceneGroup,
} from "../liveScene.js";
import { FRAME_FALLBACK_M } from "../../hybrid/frameScale.js";
import { buildDataGrid } from "../../hybrid/dataGrid.js";
import { LOW_FIELD_RGB } from "../../hybrid/lowField.js";
import { createRecording, recordingSlice } from "../liveRecording.js";
import { scanUpRotation } from "../scanUp.js";
import { releaseScanUp } from "../liveSurface.js";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

/**
 * EKRANIN tek çizim yolu: çerçeve → ızgara → sahne → kadraj.
 *
 * Burada ölçülen: CANLI ve OYNATMA yolunun AYNI çizimden geçtiği, çerçevenin
 * hangi kaynaktan geldiğinin kutuya yazıldığı, ızgara çözünürlüğünün turdan
 * tura kaymadığı, kadrajın ilk dolan yüzeyde ve pencere BÜYÜDÜĞÜNDE kurulduğu
 * (küçülmede kıpırdamadığı) ve sahne yokken kutunun yine yazıldığı.
 */
const point = (x, y, magnetic = 120) => ({ x, y, magnetic });
const operator = () => ({ widthM: 20, lengthM: 10 });

/** Kadraj uçuşu `requestAnimationFrame` ister: kare kuyruğu kurulur. */
beforeEach(() => installDomStubs());

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("drawSurface", () => {
  it("gürültü tabanı VERİLİRSE o okunur (ham ölçüm), verilmezse listeden ölçülür", () => {
    const surface = emptySurface();
    const raw = [...Array(8).keys()].map((i) => point(1, 1, 100 + (i % 2 ? 3 : -3)));
    // Canlı tur HAM ölçümün özetini geçer: seviyelenmiş değerler cihaz
    // gürültüsünü temsil etmez (ölçüldü: 10,3 → 14,1 nT'ye şişiyordu).
    const noise = { measured: true, floor: 7.5, runs: 1, readings: 8 };
    const out = drawSurface({ surface, points: raw.map((p) => ({ ...p, magnetic: p.magnetic + 500 })), noise });
    expect(out.noiseFloor).toBe(noise);
    expect(surface.noiseFloor).toBe(noise);
    // Verilmezse liste ölçülür (kayıt yolu böyle davranıyor).
    const fallback = drawSurface({ surface, points: raw });
    expect(fallback.noiseFloor).not.toBe(noise);
    expect(fallback.noiseFloor.measured).toBe(true);
  });

  it("birim → metre geçişi kafes sıfırını SAYAR; aynı pencerede sayaç artmaz", () => {
    const surface = emptySurface();
    const unit = [...Array(64).keys()].map((i) => point((i % 8) + 0.5, Math.floor(i / 8) + 0.5));
    drawSurface({ surface, points: unit, frame: { widthM: 62, lengthM: 62 }, source: "measured" });
    expect(surface.gridResets.count).toBe(0);
    // Metraj geldi: aynı ölçümler 12 m'lik çerçevede 0,125 m aralıkla yerleşir.
    const meters = [...Array(64).keys()].map((i) => point(
      ((i % 8) + 0.5) * 0.125,
      (Math.floor(i / 8) + 0.5) * 0.125,
    ));
    drawSurface({ surface, points: meters, frame: { widthM: 12, lengthM: 12 }, source: "measured" });
    // Sayaç YÜZEYDE durur (panel `panel.scene.gridResets`i okur; dönüşte kopya yok).
    expect(surface.gridResets.count).toBe(1);
    expect(surface.gridResets.last.fromWidthM).toBeCloseTo(62, 6);
    expect(surface.gridResets.last.widthM).toBeCloseTo(12, 6);
    // Aynı pencerede yeni tur sıfırlama DEĞİLDİR.
    drawSurface({ surface, points: meters, frame: { widthM: 12, lengthM: 12 }, source: "measured" });
    expect(surface.gridResets.count).toBe(1);
  });

  it("CANLI yol: ölçülen pencere çizilir, kaynağı kutuya yazılır", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    const invalidate = vi.fn();
    const out = drawSurface({
      surface,
      stage: { scene, camera, controls },
      points: [point(0, 0), point(5, 5)],
      frame: { widthM: 7, lengthM: 7 },
      source: "measured",
      invalidate,
    });
    expect(out.source).toBe("measured");
    expect(surface.source).toBe("measured");
    expect(surface.frame).toEqual({ widthM: 7, lengthM: 7, square: true });
    expect(surface.gridRes).toBeGreaterThan(0);
    expect(surface.cells.length).toBeGreaterThan(0);
    expect(surface.stats.points).toBe(2);
    expect(liveSceneGroup(scene).getObjectByName(LIVE_SURFACE_NAME)).toBeTruthy();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("çerçeve verilmezse operatörün çerçevesi okunur (veri yokken)", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    drawSurface({
      surface,
      stage: { scene, camera, controls },
      points: [point(1, 1)],
      liveFrame: operator,
      source: "operator",
    });
    expect(surface.frame).toEqual({ widthM: 20, lengthM: 10, square: false });
    expect(surface.source).toBe("operator");
  });

  it("çerçeve okuyucusu da yoksa varsayılan kare kenarı kullanılır (tek kaynak)", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    drawSurface({ surface, stage: { scene, camera, controls }, points: [point(1, 1)] });
    expect(surface.frame).toEqual({
      widthM: FRAME_FALLBACK_M,
      lengthM: FRAME_FALLBACK_M,
      square: true,
    });
  });

  it("pencere değişmedikçe ızgara çözünürlüğü korunur (hücre boyu kaymaz)", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0)], liveFrame: operator });
    const res = surface.gridRes;
    // Nokta sayısı artıyor, pencere aynı: ızgara kaymamalı.
    drawSurface({ surface, stage, points: [point(0, 0), point(9, 9), point(15, 4)], liveFrame: operator });
    expect(surface.gridRes).toBe(res);
  });

  it("pencere büyüyünce ızgara YENİ pencereye göre çözülür (hücre kabalaşmaz)", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    // Ölçüm aralığı 1 m: küçük pencerede hücre ~1 m, büyük pencerede de öyle.
    const grid = (n) => Array.from({ length: n }, (_, i) => point(i, i % 2));
    drawSurface({ surface, stage, points: grid(3), frame: { widthM: 3, lengthM: 3 }, source: "measured" });
    drawSurface({ surface, stage, points: grid(30), frame: { widthM: 30, lengthM: 30 }, source: "measured" });
    // Pencere 10× büyüdü, ölçüm aralığı 1 m: hücre yine ~1 m. Çözünürlük
    // yeniden çözülmeseydi 30 / 12 (en küçük ızgara) = 2,5 m olurdu.
    expect(surface.stats.cellWidthM).toBeLessThan(1.5);
  });

  it("güncel konum işareti HARİTANIN İÇİNDE kalır (metre ↔ hücre birimi karışmaz)", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    // Ölçülen tarama 12,3 × 14,6 m ve pencere 15 × 15 m: işaret birkaç metre
    // içeride olmalı. Metre sanılıp hücre gibi çarpılsaydı yüzlerce metre uzağa
    // düşer, kadraj da onu içine almak için haritayı küçücük bırakırdı.
    const points = [point(0.9, 0), point(13.19, 12.47)];
    drawSurface({
      surface,
      stage: { scene, camera, controls },
      points,
      frame: { widthM: 15, lengthM: 15 },
      source: "measured",
    });
    const mark = liveSceneGroup(scene).getObjectByName(LIVE_LAST_MARK_NAME);
    expect(mark.visible).toBe(true);
    expect(Math.abs(mark.position.x)).toBeLessThanOrEqual(15);
    expect(Math.abs(mark.position.z)).toBeLessThanOrEqual(15);
    // Son nokta (13,19 · 12,47) sağ-üst köşede: merkeze göre pozitif tarafta.
    expect(mark.position.x).toBeGreaterThan(0);
    expect(mark.position.z).toBeGreaterThan(0);
    // Kadraj içeriği (işaret dahil) haritayla sınırlıdır.
    flushFrames(4, performance.now() + 5000);
    expect(camera.position.distanceTo(controls.target)).toBeLessThan(60);
  });

  it("OYNATMA yolu: planın çerçevesi/ızgarası ve kaynağı kullanılır", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    const out = drawSurface({
      surface,
      stage: { scene, camera, controls },
      points: [point(0, 0), point(11, 13)],
      // CANLI pencere 20 × 10 m; kayıt daha büyük → plan 12,4 × 14,7 m getirir.
      frame: { widthM: 12.4, lengthM: 14.7 },
      gridRes: 96,
      source: "recording",
      liveFrame: operator,
    });
    expect(out.source).toBe("recording");
    expect(surface.source).toBe("recording");
    expect(surface.frame).toEqual({ widthM: 12.4, lengthM: 14.7, square: false });
    expect(surface.gridRes).toBe(96);
    // Çizilen zemin plakası da PLANIN ölçüsünü taşır.
    const ground = liveSceneGroup(scene).getObjectByName("liveGround");
    ground.geometry.computeBoundingBox();
    expect(ground.geometry.boundingBox.max.x - ground.geometry.boundingBox.min.x).toBeCloseTo(12.4);
  });

  it("kadraj ilk dolan yüzeyde YUMUŞAK kurulur (sıçrama yok)", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    const start = camera.position.clone();
    drawSurface({ surface, stage, points: [point(0, 0), point(4, 4)], frame: { widthM: 7, lengthM: 7 }, source: "measured" });
    expect(surface.framed).toBe(true);
    // Çizim kamerayı kıpırdatmaz: ilk kare çizilene kadar eski pozda kalır.
    expect(camera.position.distanceTo(start)).toBe(0);
    expect(surface.flight).not.toBeNull();
    const t0 = performance.now();
    flushFrames(1, t0 + 60);
    const moved = camera.position.distanceTo(start);
    expect(moved).toBeGreaterThan(0);
    flushFrames(4, t0 + 5000);
    expect(surface.flight).toBeNull();
    // 60 ms'de yolun tamamı alınmaz: ilk kareler adımlıdır, tek karede sıçrama yok.
    expect(moved).toBeLessThan(camera.position.distanceTo(start));
  });

  it("kadraj kurulduktan sonra pencere aynıyken kamera kıpırdamaz", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(4, 4)], frame: { widthM: 7, lengthM: 7 }, source: "measured" });
    expect(surface.framed).toBe(true);
    flushFrames(4, performance.now() + 5000);
    const afterFirst = camera.position.clone();
    drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(6, 3), point(6.5, 6.5)],
      frame: { widthM: 7, lengthM: 7 },
      source: "measured",
    });
    expect(camera.position.equals(afterFirst)).toBe(true);
  });

  it("tuval ORANI değişince kadraj tazelenir (harita kırpılmaz)", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(6, 6)], frame: { widthM: 7, lengthM: 7 }, source: "measured" });
    expect(surface.framedAspect).toBeCloseTo(camera.aspect, 3);
    flushFrames(4, performance.now() + 5000);
    // Pencere AYNI kalır, yalnız panel daralır (mini kart açıldı / pencere yeniden boyutlandı).
    camera.aspect = 0.62;
    camera.updateProjectionMatrix();
    const out = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(6, 6)],
      frame: { widthM: 7, lengthM: 7 },
      source: "measured",
    });
    expect(out.reframed).toBe(true);
    expect(surface.framedAspect).toBeCloseTo(0.62, 3);
    // Geniş orana DÖNÜŞ de tazeler (tek yönlü kilit yok).
    camera.aspect = 1.78;
    camera.updateProjectionMatrix();
    const back = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(6, 6)],
      frame: { widthM: 7, lengthM: 7 },
      source: "measured",
    });
    expect(back.reframed).toBe(true);
  });

  it("İLK kadraj yükselişi İÇERİKTEN türetilir, büyüme o yönü korur", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 513, height: 363 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(12, 14)], frame: { widthM: 12.39, lengthM: 14.67 }, source: "measured" });
    flushFrames(4, performance.now() + 5000); // ilk kadraj otursun
    const done = camera.position.clone().sub(controls.target).normalize();
    // Hedef: dikey doluluk ≥ %75 (kameranın GERÇEK projeksiyonuyla ölçülür).
    const ys = [];
    for (const x of [-6.195, 6.195]) {
      for (const z of [-7.335, 7.335]) ys.push(new THREE.Vector3(x, -0.02, z).project(camera).y);
    }
    const fillY = (Math.max(...ys) - Math.min(...ys)) / 2;
    expect(fillY).toBeGreaterThanOrEqual(0.75);
    // İlk kadraj = plan kuralının kendisi (ikinci bir yön kararı yok).
    const planned = liveFraming(scene, camera, null).direction;
    const want = new THREE.Vector3(planned.x, planned.y, planned.z).normalize();
    expect(done.dot(want)).toBeGreaterThan(0.999);
    // Pencere büyüyünce operatörün (artık plan bakışı olan) yönü KORUNUR.
    drawSurface({ surface, stage, points: [point(0, 0), point(16, 14)], frame: { widthM: 17, lengthM: 15 }, source: "measured" });
    flushFrames(4, performance.now() + 12000);
    const after = camera.position.clone().sub(controls.target).normalize();
    expect(after.dot(done)).toBeCloseTo(1, 3);
  });

  it("sabitlenmiş yön ilk kadrajda kullanılır ve seçilen yön geri bildirilir", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 513, height: 363 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    const out = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(12, 14)],
      frame: { widthM: 12.39, lengthM: 14.67 },
      source: "measured",
      pinnedAzimuth: { x: 0, z: 1 },
    });
    expect(out.planAzimuth).toEqual({ x: 0, z: 1 });
    flushFrames(4, performance.now() + 5000);
    const dir = camera.position.clone().sub(controls.target);
    expect(Math.atan2(dir.z, dir.x)).toBeCloseTo(Math.PI / 2, 2);
    // Plan koşmayan tazelemede yön BİLDİRİLMEZ (saklanacak yeni seçim yok).
    const again = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(16, 14)],
      frame: { widthM: 17, lengthM: 15 },
      source: "measured",
    });
    expect(again.planAzimuth).toBeNull();
    // Sabit tuttuğu için "düşürüldü" sebebi YOK.
    expect(out.pinSkipped).toBeNull();
    expect(surface.pinSkipped).toBeNull();
  });

  it("sabit yön yan görünümde KORUNUR: 'düştü' sebebi yazılmaz, doluluk ÖLÇÜLÜR", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 513, height: 363 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    // 40 × 8 m ince harita + uzun eksene bakan sabit yön. Eski kural bu yönde
    // düşük doluluk görüp haritayı DÖNDÜRÜYORDU; 22° yan görünümde yön
    // bağlayıcıdır — harita dönmez, ölçü yazılır.
    const out = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(40, 8)],
      frame: { widthM: 40.1, lengthM: 8.1 },
      source: "recording",
      pinnedAzimuth: { x: 0, z: 1 },
    });
    expect(out.planAzimuth).toEqual({ x: 0, z: 1 });
    expect(out.pinSkipped).toBeNull();
    expect(surface.pinSkipped).toBeNull();
    // Sabit açıda hedef bir ölçüt değil: kalıcı "hedef altı" iddiası kurulmaz...
    expect(out.fillShort).toBeNull();
    // ...ama ÖLÇÜLEN doluluk taşınır (kadraj satırı "dikey %…" yazar).
    expect(out.fill.height).toBeGreaterThan(0);
    expect(out.fill.height).toBeLessThan(0.75);
    expect(surface.fill).toEqual(out.fill);
    // Sahne yeniden kurulsa da sabit yön korunur (kayıtlar arasında dönmez).
    reflowSurface(surface);
    expect(surface.pinSkipped).toBeNull();
    expect(surface.fillShort).toBeNull();
    const again = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(40, 8)],
      frame: { widthM: 40.1, lengthM: 8.1 },
      source: "recording",
      pinnedAzimuth: { x: 0, z: 1 },
    });
    expect(again.planAzimuth).toEqual({ x: 0, z: 1 });
    expect(again.pinSkipped).toBeNull();
    // 🎯 operatörün yönüyle kuruldu: eski kipte kalan sebep YOK.
    expect(refitSurface({ surface, stage })).toBe(true);
    expect(surface.pinSkipped).toBeNull();
    expect(surface.fillShort).toBeNull();
  });

  it("ince tuvalde de hedef iddiası kurulmaz, ÖLÇÜLEN doluluk kutuya yazılır", () => {
    // İnce tuval (300 × 700 → oran ~0,43): 22° yan görünümde dikey doluluk
    // hedefin altında kalır ama hedef bu kipte ölçüt değildir — sayı saklanır.
    const { scene, camera, controls } = makeHybridStage({ width: 300, height: 700 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    const out = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(12, 14)],
      frame: { widthM: 12.4, lengthM: 14.7 },
      source: "recording",
      pinnedAzimuth: { x: 1, z: 0 },
    });
    expect(out.fillShort).toBeNull();
    expect(out.pinSkipped).toBeNull();
    expect(out.planAzimuth).toEqual({ x: 1, z: 0 });
    expect(out.fill.height).toBeLessThan(0.75);
    expect(out.fill.height).toBeGreaterThan(0);
    expect(surface.fill).toEqual(out.fill);
    // 🎯 operatörün yönüyle kurar: kutu yine temiz kalır.
    refitSurface({ surface, stage });
    expect(surface.fillShort).toBeNull();
    expect(surface.pinSkipped).toBeNull();
  });

  it("pencere BÜYÜYÜNCE kadraj YUMUŞAK tazelenir (ani zoom-out yok)", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(1, 1)], frame: { widthM: 2, lengthM: 2 }, source: "measured" });
    flushFrames(4, performance.now() + 5000); // ilk kadraj otursun
    const near = camera.position.distanceTo(controls.target);
    const direction = camera.position.clone().sub(controls.target).normalize();
    const out = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(12, 14)],
      frame: { widthM: 15, lengthM: 15 },
      source: "measured",
    });
    expect(out.reframed).toBe(true);
    expect(surface.framedFrame).toEqual({ widthM: 15, lengthM: 15 });
    // Uçuş KURULDU ama kamera henüz kıpırmadı: ilk karede sıçrama yok.
    expect(surface.flight).not.toBeNull();
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(near, 6);
    // İlk kare (60 ms): biraz uzaklaşır, hedefe varmaz.
    const t0 = performance.now();
    flushFrames(1, t0 + 60);
    const mid = camera.position.distanceTo(controls.target);
    expect(mid).toBeGreaterThan(near);
    expect(surface.flight).not.toBeNull();
    // Uçuş sonu: tüm tarama kadraja girer ve bakış YÖNÜ korunur.
    flushFrames(4, t0 + 5000);
    expect(surface.flight).toBeNull();
    expect(camera.position.distanceTo(controls.target)).toBeGreaterThan(mid);
    const after = camera.position.clone().sub(controls.target).normalize();
    expect(after.dot(direction)).toBeCloseTo(1, 6);
  });

  it("uçuş sırasında pencere bir daha büyürse ŞU ANKİ pozdan yeniden hedeflenir", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(1, 1)], frame: { widthM: 2, lengthM: 2 }, source: "measured" });
    flushFrames(4, performance.now() + 5000); // ilk kadraj otursun
    drawSurface({ surface, stage, points: [point(0, 0), point(6, 7)], frame: { widthM: 7, lengthM: 7 }, source: "measured" });
    const t0 = performance.now();
    flushFrames(1, t0 + 120);
    const midFlight = camera.position.clone();
    drawSurface({ surface, stage, points: [point(0, 0), point(12, 14)], frame: { widthM: 15, lengthM: 15 }, source: "measured" });
    // Yeniden hedefleme kamerayı geri sıçratmaz: aynı pozdan devam eder.
    expect(camera.position.distanceTo(midFlight)).toBe(0);
    expect(surface.flight).not.toBeNull();
    flushFrames(4, t0 + 5000);
    expect(surface.flight).toBeNull();
  });

  it("temizlik uçuşu durdurur (kamera eski hedefe taşınmaya devam etmez)", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(1, 1)], frame: { widthM: 2, lengthM: 2 }, source: "measured" });
    drawSurface({ surface, stage, points: [point(0, 0), point(12, 14)], frame: { widthM: 15, lengthM: 15 }, source: "measured" });
    expect(surface.flight).not.toBeNull();
    expect(cancelFramingGlide(surface)).toBe(true);
    expect(cancelFramingGlide(surface)).toBe(false);
    const parked = camera.position.clone();
    flushFrames(4, performance.now() + 5000);
    expect(camera.position.distanceTo(parked)).toBe(0);
    // Yeniden çizim ızgarayı/kadrajı yeniden çözerken uçuş bırakmaz.
    reflowSurface(surface);
    expect(surface.flight).toBeNull();
  });

  it("pencere KÜÇÜLÜNCE kadraj kıpırdamaz (operatörün zoom'u ezilmez)", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(12, 12)], frame: { widthM: 15, lengthM: 15 }, source: "measured" });
    flushFrames(4, performance.now() + 5000); // kadraj otursun
    const wide = camera.position.clone();
    const out = drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(1, 1)],
      frame: { widthM: 2, lengthM: 2 },
      source: "operator",
    });
    expect(out.reframed).toBe(false);
    expect(camera.position.equals(wide)).toBe(true);
  });

  it("sahne yoksa kutu yazılır ama çizim atlanır (sayaç ölçüleni söyler)", () => {
    const surface = emptySurface();
    const invalidate = vi.fn();
    const out = drawSurface({
      surface,
      stage: null,
      points: [point(0, 0), point(3, 3)],
      frame: { widthM: 5, lengthM: 5 },
      source: "measured",
      invalidate,
    });
    expect(out.cells.length).toBeGreaterThan(0);
    expect(surface.stats.points).toBe(2);
    expect(surface.framed).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("boş nokta listesi yüzey ve kadraj kurmaz (uydurma düzlem yok)", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    drawSurface({ surface, stage: { scene, camera, controls }, points: [], liveFrame: operator });
    expect(surface.cells).toEqual([]);
    expect(liveSceneGroup(scene).getObjectByName(LIVE_SURFACE_NAME)).toBeUndefined();
    expect(surface.framed).toBe(false);
  });
});

describe("seviyeleme (kaydın sahibinde, sahneye dilimle gelir)", () => {
  /**
   * Üç zaman dilimi, aynı konumlar: bloklar 0 / +400 / +150 nT kaymış.
   * `windows` = 30 → her blok 10 pencere; aynı hücre üç blokta da ölçülür.
   */
  const drifted = (shifts = [0, 400, 150]) => {
    const points = [];
    for (const shift of shifts) {
      for (let i = 0; i < 160; i += 1) {
        const pos = i % 40;
        const x = (pos % 8) * 0.6;
        const y = Math.floor(pos / 8) * 0.6;
        const field = 250 + 40 * Math.sin(pos * 0.9);
        points.push(point(x, y, field + shift));
      }
    }
    return points;
  };

  it("kayıt seviyelenir, oynatma dilimi sahneye düzeltilmiş değerlerle gider", () => {
    const points = drifted();
    const frame = { widthM: 5, lengthM: 5 };
    const recording = createRecording({ points, liveFrame: frame });
    expect(recording.leveling.applied).toBe(true);
    const slice = recordingSlice(recording, points.length);
    const drawn = drawSurface({ surface: emptySurface(), stage: null, points: slice, frame, source: "recording" });
    const leveled = buildDataGrid({ points: recording.points, frame });
    const raw = buildDataGrid({ points, frame });
    // Sahne DÜZELTİLMİŞ değerleri alır; hücre kümesi/konum değişmez.
    expect(drawn.cells.map((cell) => cell.nT)).toEqual(leveled.cells.map((cell) => cell.nT));
    expect(drawn.cells.map((cell) => `${cell.gx}|${cell.gy}`)).toEqual(raw.cells.map((cell) => `${cell.gx}|${cell.gy}`));
    expect(drawn.cells.map((cell) => cell.nT)).not.toEqual(raw.cells.map((cell) => cell.nT));
  });

  it("canlı çizim seviyeleme YAPMAZ (pencere sınırı her karede kayar)", () => {
    const points = drifted();
    const frame = { widthM: 5, lengthM: 5 };
    const live = drawSurface({ surface: emptySurface(), stage: null, points, frame, source: "measured" });
    const raw = buildDataGrid({ points, frame });
    expect(live.cells.map((cell) => cell.nT)).toEqual(raw.cells.map((cell) => cell.nT));
  });
});

describe("reflowSurface", () => {
  it("ızgara ve kadrajı sıfırlar: sonraki çizim ikisini de yeniden çözer", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(1, 0)], liveFrame: operator });
    const before = surface.gridRes;
    reflowSurface(surface);
    expect(surface.gridRes).toBe(0);
    expect(surface.framed).toBe(false);
    expect(surface.framedFrame).toBeNull();
    // Yeni pencere çok daha büyük: ızgara yeniden çözüldüğü için çözünürlük artar.
    drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(1, 0)],
      frame: { widthM: 60, lengthM: 60 },
      source: "measured",
    });
    expect(surface.gridRes).toBeGreaterThan(before);
    expect(surface.framed).toBe(true);
  });

  it("kutu yoksa sessizce geçer", () => {
    expect(() => reflowSurface(null)).not.toThrow();
  });
});

describe("refitSurface", () => {
  it("kadrajı yeniden kurar (🎯 düğmesi) ve kare ister", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    drawSurface({
      surface,
      stage: { scene, camera, controls },
      points: [point(0, 0), point(5, 5)],
      frame: { widthM: 7, lengthM: 7 },
      source: "measured",
    });
    const invalidate = vi.fn();
    expect(refitSurface({ surface, stage: { scene, camera, controls }, invalidate })).toBe(true);
    expect(surface.framed).toBe(true);
    expect(surface.framedFrame).toEqual({ widthM: 7, lengthM: 7 });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("sahne yoksa false döner (uydurma kadraj yok)", () => {
    expect(refitSurface({ surface: emptySurface(), stage: null })).toBe(false);
  });
});

describe("HARİTA ÜSTÜ = ÇEKİM EKSENİ (3B azimut)", () => {
  /** Yatay yürüyüş (D–B ekseni): 12 adım, y sabit. */
  const walk = (n = 12) => Array.from({ length: n }, (_, index) => point(index * 0.5, 0));
  const directionOf = (camera, controls) => camera.position.clone()
    .sub(controls.target)
    .normalize();

  it("seçenek açıkken kamera eksene (ters tarafına) kurulur, yükseliş korunur", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const before = directionOf(camera, controls);
    drawSurface({
      surface,
      stage: { scene, camera, controls },
      points: walk(),
      frame: { widthM: 10, lengthM: 4 },
      source: "measured",
      scanUp: true,
      // KANIT panelden: haritanın çizdiği liste (burada aynı liste verilir).
      scanUpEvidence: scanUpRotation(walk(), { enabled: true }),
    });
    flushFrames(4, performance.now() + 5000);
    const after = directionOf(camera, controls);
    // Yatay gidiş (0°) → kamera −x tarafında, eksen ekranda dikey.
    expect(after.x).toBeLessThan(-0.5);
    expect(Math.abs(after.z)).toBeLessThan(0.05);
    // Yükseliş KORUNDU: dikey bileşen sıfıra düşmedi (yan görünüm ezilmedi).
    expect(after.y).toBeGreaterThan(0.1);
    expect(before.y).toBeGreaterThan(0.1);
  });

  it("azimut KANITTAN gelir: çizilen liste başka olsa bile verilen eksen uygulanır", () => {
    // 2B harita manyetik yola düşüp başka liste çizse bile eksen TEK nesneden
    // gelir; 3B ikinci kez hesaplasaydı köşegen yürüyüşe dönerdi.
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const diagonal = Array.from({ length: 12 }, (_, index) => point(index * 0.5, index * 0.5));
    drawSurface({
      surface,
      stage: { scene, camera, controls },
      points: diagonal,
      frame: { widthM: 8, lengthM: 8 },
      source: "measured",
      scanUp: true,
      scanUpEvidence: scanUpRotation(walk(), { enabled: true }),
    });
    flushFrames(4, performance.now() + 5000);
    const after = directionOf(camera, controls);
    expect(after.x).toBeLessThan(-0.5);
    expect(Math.abs(after.z)).toBeLessThan(0.05);
  });

  it("seçenek KAPANINCA kamera ÖNCEKİ yöne döner, açıkken kamera eksende kalır", () => {
    // Kural: 2B harita kapanınca kendi çerçevesine döner; 3B de açılmadan
    // önceki (ÖLÇÜLÜP saklanan) yöne döner — iki görünüm aynı çerçeveyi anlatır.
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    const first = drawSurface({
      surface,
      stage,
      points: walk(),
      frame: { widthM: 10, lengthM: 4 },
      source: "measured",
    });
    flushFrames(4, performance.now() + 5000);
    const previous = directionOf(camera, controls);
    // Açık: eksene kurulur (yatay yürüyüş → kamera −x'te).
    const evidence = scanUpRotation(walk(), { enabled: true });
    expect(refitSurface({ surface, stage, scanUp: true, scanUpEvidence: evidence })).toBe(true);
    const onAxis = directionOf(camera, controls);
    expect(onAxis.x).toBeLessThan(-0.5);
    expect(Math.abs(onAxis.z)).toBeLessThan(0.05);
    // Kapat: ÖNCEKİ yön geri gelir.
    expect(releaseScanUp({ surface, stage })).toBe(true);
    const restored = directionOf(camera, controls);
    expect(restored.x).toBeCloseTo(previous.x, 6);
    expect(restored.y).toBeCloseTo(previous.y, 6);
    expect(restored.z).toBeCloseTo(previous.z, 6);
    // Kayıt tüketildi: ikinci kapatma hiçbir şey yazmaz.
    expect(releaseScanUp({ surface, stage })).toBe(false);
    expect(first.reframed).toBe(true);
  });

  it("kanıt hiç uygulanmadıysa kapatmak kameraya dokunmaz (uydurma yön yok)", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(1, 0)],
      frame: { widthM: 7, lengthM: 3 },
      source: "measured",
    });
    flushFrames(4, performance.now() + 5000);
    const position = camera.position.clone();
    // Eksen kadrajı hiç kurulmadı → kayıt yok → `false`, kamera aynı.
    expect(releaseScanUp({ surface, stage })).toBe(false);
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
  });

  it("operatör açıkken ELLE döndürdüyse kapatmak onun yönünü EZMEZ", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({
      surface,
      stage,
      points: walk(),
      frame: { widthM: 10, lengthM: 4 },
      source: "measured",
    });
    flushFrames(4, performance.now() + 5000);
    const evidence = scanUpRotation(walk(), { enabled: true });
    refitSurface({ surface, stage, scanUp: true, scanUpEvidence: evidence });
    // Operatör sahneyi ellesin: kamera kendi kurduğumuz yönden ayrıldı.
    camera.position.set(controls.target.x, 8, controls.target.z + 6);
    camera.lookAt(controls.target);
    const manual = directionOf(camera, controls);
    expect(releaseScanUp({ surface, stage })).toBe(false);
    const after = directionOf(camera, controls);
    expect(after.x).toBeCloseTo(manual.x, 6);
    expect(after.y).toBeCloseTo(manual.y, 6);
    expect(after.z).toBeCloseTo(manual.z, 6);
  });

  it("kanıt yoksa 3B KENDİ ÇERÇEVESİNDE kalır (kamera kıpırdamaz)", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    drawSurface({
      surface,
      stage: { scene, camera, controls },
      points: [point(0, 0), point(1, 0)],
      frame: { widthM: 7, lengthM: 3 },
      source: "measured",
    });
    flushFrames(4, performance.now() + 5000);
    const position = camera.position.clone();
    const before = directionOf(camera, controls);
    // Üç nokta: eksen kanıtı yok → `false`, kamera pozu DEĞİŞMEZ.
    const thin = [point(0, 0), point(1, 0), point(2, 0)];
    expect(refitSurface({
      surface,
      stage: { scene, camera, controls },
      scanUp: true,
      scanUpEvidence: scanUpRotation(thin, { enabled: true }),
    })).toBe(false);
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
    expect(directionOf(camera, controls).equals(before)).toBe(true);
  });
});

describe("düşük alan (mavi tarama)", () => {
  /** 9×9 düz zemin + üç düşük hücre: eşiğin altındakiler mavi taranmalı. */
  const field = () => {
    const points = [];
    for (let ix = 0; ix < 9; ix += 1) {
      for (let iy = 0; iy < 9; iy += 1) {
        points.push(point(ix * 0.8, iy * 0.8, 300 + ((ix * 7 + iy * 3) % 11) * 4));
      }
    }
    points.push(point(2.4, 3.2, 40), point(2.4, 4.0, 45), point(3.2, 3.2, 30));
    return points;
  };

  it("kutu ölçülen eşiği ve mavi hücre sayısını taşır (sahne olmasa da)", () => {
    const surface = emptySurface();
    const out = drawSurface({ surface, stage: null, points: field(), frame: { widthM: 8, lengthM: 8 }, source: "measured" });
    expect(out.lowField.measured).toBe(true);
    expect(out.lowField.sigma).toBeGreaterThan(0);
    expect(out.lowField.cells).toBeGreaterThanOrEqual(3);
    expect(out.lowField.cells).toBeLessThan(out.lowField.total);
    expect(surface.lowField).toEqual(out.lowField);
    expect(out.lowField.threshold).toBeCloseTo(out.lowField.median - 1.75 * out.lowField.sigma, 6);
  });

  it("3B yüzeyde tam olarak o hücreler mavi boyanır", () => {
    const { scene, camera, controls } = makeHybridStage();
    const surface = emptySurface();
    const out = drawSurface({
      surface,
      stage: { scene, camera, controls },
      points: field(),
      frame: { widthM: 8, lengthM: 8 },
      source: "measured",
    });
    const mesh = liveSceneGroup(scene).getObjectByName(LIVE_SURFACE_NAME);
    expect(mesh).toBeTruthy();
    expect(mesh.userData.surfaceView.lowThreshold).toBeCloseTo(out.lowField.threshold, 6);
    const colors = mesh.geometry.attributes.color.array;
    let blue = 0;
    for (let i = 0; i < colors.length; i += 3) {
      if (Math.abs(colors[i] - LOW_FIELD_RGB[0]) < 1e-6
        && Math.abs(colors[i + 1] - LOW_FIELD_RGB[1]) < 1e-6
        && Math.abs(colors[i + 2] - LOW_FIELD_RGB[2]) < 1e-6) blue += 1;
    }
    expect(blue).toBe(out.lowField.cells);
    expect(blue).toBeGreaterThanOrEqual(3);
  });

  it("temizlik düşük alan özetini de sıfırlar", () => {
    const surface = emptySurface();
    drawSurface({ surface, stage: null, points: field(), frame: { widthM: 8, lengthM: 8 }, source: "measured" });
    expect(surface.lowField).not.toBeNull();
    reflowSurface(surface);
    expect(surface.lowField).toBeNull();
  });
});

describe("refitIfContentChanged (iki yönlü kadraj)", () => {
  /** Kadrajdan SONRA eklenen, kutunun dışına taşan gerçek sahne parçası. */
  const addFarBox = (scene, { x = 60, y = 0, z = 0 } = {}) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial(),
    );
    mesh.position.set(x, y, z);
    mesh.userData.votexLayer = "hybrid";
    liveSceneGroup(scene).add(mesh);
    return mesh;
  };

  /** Kadrajı kurulmuş ve uçuşu OTURMUŞ düz sahne — büyüme kuralı buradan ölçülür. */
  const framedStage = () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({
      surface,
      stage,
      points: [point(0, 0), point(4, 0), point(0, 4), point(4, 4)],
      frame: { widthM: 7, lengthM: 7 },
    });
    flushFrames(4, performance.now() + 5000);
    return { stage, surface, scene, camera, controls };
  };

  it("içerik sonradan büyürse YUMUŞAK tazelenir: ilk karede sıçrama yok, hedefe oturur", () => {
    const { stage, surface, scene, camera } = framedStage();
    expect(autoPoseHeld(surface, stage)).toBe(true);
    const start = camera.position.clone();
    addFarBox(scene);
    expect(refitIfContentChanged({ surface, stage })).toBe(true);
    // Uçuş başlar, kamera HENÜZ kıpıramadı (pencere büyümesiyle AYNI yol).
    expect(surface.flight).not.toBeNull();
    expect(camera.position.distanceTo(start)).toBe(0);
    // Uçuş sırasında aynı içerik ikinci kez tazelemez (hedef "bizim poz"dur).
    expect(refitIfContentChanged({ surface, stage })).toBe(false);
    const t0 = performance.now();
    flushFrames(1, t0 + 60);
    const moved = camera.position.distanceTo(start);
    expect(moved).toBeGreaterThan(0);
    flushFrames(4, t0 + 5000);
    const total = camera.position.distanceTo(start);
    expect(surface.flight).toBeNull();
    // Yolun tamamı 60 ms'de alınmaz: uçuş adımlıdır, tek kare sıçraması yok.
    expect(moved).toBeLessThan(total);
    expect(autoPoseHeld(surface, stage)).toBe(true);
    expect(refitIfContentChanged({ surface, stage })).toBe(false);
  });

  it("yalnız DERİNLİK (aşağı) yönünde büyüme de tazeler ve kadraja sığar", () => {
    const { stage, surface, scene, camera } = framedStage();
    const start = camera.position.clone();
    // Ölçülen derinlik çubuğu gibi AŞAĞI uzanan içerik: x/z sınırı değişmez.
    const deep = addFarBox(scene, { x: 2, y: -8, z: 2 });
    expect(refitIfContentChanged({ surface, stage })).toBe(true);
    flushFrames(4, performance.now() + 5000);
    expect(camera.position.distanceTo(start)).toBeGreaterThan(1);
    // Oturmuş kadrajda derinlik kutusunun 8 köşesi de ekranın içinde.
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const box = new THREE.Box3().setFromObject(deep);
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          const ndc = new THREE.Vector3(x, y, z).project(camera);
          expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
          expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
          expect(ndc.z).toBeGreaterThanOrEqual(0);
          expect(ndc.z).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("operatörün elle oynattığı kamera korunur (içerik büyüse de dokunulmaz)", () => {
    const { stage, surface, scene, camera, controls } = framedStage();
    // Operatör orbit/zoom yaptı: poz artık bizim değil.
    camera.position.x += 6;
    controls.target.set(2, 0, 1);
    camera.lookAt(controls.target);
    const before = camera.position.clone();
    addFarBox(scene);
    expect(refitIfContentChanged({ surface, stage })).toBe(false);
    expect(camera.position.distanceTo(before)).toBe(0);
  });

  it("içerik KÜÇÜLÜNCE yumuşak geri yaklaşır; salınım yok", () => {
    const { stage, surface, scene, camera, controls } = framedStage();
    // Kadrajın dışına taşan ama AYKIRI OLMAYAN parça: kamera geri çekilsin.
    const wide = addFarBox(scene, { x: 12 });
    expect(refitIfContentChanged({ surface, stage })).toBe(true);
    flushFrames(4, performance.now() + 5000);
    const wideDist = camera.position.distanceTo(controls.target);
    // Parça silindi: kutu BELİRGİN küçüldü → geri yaklaşma (aynı yumuşak yol).
    wide.removeFromParent();
    expect(refitIfContentChanged({ surface, stage })).toBe(true);
    expect(surface.flight).not.toBeNull();
    flushFrames(4, performance.now() + 5000);
    const backDist = camera.position.distanceTo(controls.target);
    expect(backDist).toBeLessThan(wideDist);
    // HİSTEREZİS: tazelenen kutu kaydedildi → aynı içerik ikinci kez uçurmaz.
    expect(refitIfContentChanged({ surface, stage })).toBe(false);
  });

  it("elle oynatılmış pozda KÜÇÜLME de büyüme de kameraya dokunmaz", () => {
    const { stage, surface, scene, camera, controls } = framedStage();
    camera.position.x += 6;
    controls.target.set(2, 0, 1);
    camera.lookAt(controls.target);
    const before = camera.position.clone();
    // Küçülme: parça ekleyip siliyoruz (kutu değişir) — yine de dokunulmaz.
    const wide = addFarBox(scene, { x: 12 });
    expect(refitIfContentChanged({ surface, stage })).toBe(false);
    wide.removeFromParent();
    expect(refitIfContentChanged({ surface, stage })).toBe(false);
    expect(camera.position.distanceTo(before)).toBe(0);
  });

  it("uçuş sırasında operatör `start` olayı uçuşu ANINDA iptal eder, kamera kalır", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const handlers = {};
    controls.addEventListener = (type, fn) => {
      (handlers[type] = handlers[type] || []).push(fn);
    };
    controls.removeEventListener = (type, fn) => {
      handlers[type] = (handlers[type] || []).filter((entry) => entry !== fn);
    };
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(4, 0), point(0, 4), point(4, 4)], frame: { widthM: 7, lengthM: 7 } });
    flushFrames(4, performance.now() + 5000);
    // İkinci kadraj uzaklaşır → YUMUŞAK uçuş (anında değil).
    drawSurface({ surface, stage, points: [point(0, 0), point(12, 0), point(0, 12), point(12, 12)], frame: { widthM: 18, lengthM: 18 } });
    expect(surface.flight).not.toBeNull();
    // Programatik yazım `start` YAYMAZ: kanca duruyor, uçuş ayakta.
    expect((handlers.start || []).length).toBe(1);
    const parked = camera.position.clone();
    for (const fn of [...(handlers.start || [])]) fn({ type: "start" });
    expect(surface.flight).toBeNull();
    // Kamera iptal ANINDA kaldığı yerde: sonraki kareler onu taşımaz.
    const atCancel = camera.position.clone();
    flushFrames(4, performance.now() + 5000);
    expect(surface.flight).toBeNull();
    expect(camera.position.distanceTo(atCancel)).toBe(0);
    // Dinleyici söküldü (iptal edilen uçuşun kancası kalmaz).
    expect((handlers.start || []).length).toBe(0);
    expect(parked.distanceTo(atCancel)).toBeLessThan(0.5);
  });

  it("returnToAutoPose: kilitten sonra otomatik poza uçar, zaten otomatik pozda false", () => {
    const { stage, surface, camera } = framedStage();
    expect(returnToAutoPose({ surface, stage })).toBe(false);
    const auto = surface.autoPose.position.clone();
    camera.position.set(auto.x + 5, auto.y + 2, auto.z + 5);
    camera.lookAt(stage.controls.target);
    expect(returnToAutoPose({ surface, stage })).toBe(true);
    expect(surface.flight).not.toBeNull();
    flushFrames(4, performance.now() + 5000);
    expect(camera.position.distanceTo(auto)).toBeLessThan(0.2);
  });

  it("aykırı süzgeci: tek uzak parça kadrajı itmez, \"kadraj dışı: 1\" der", () => {
    const { scene, camera, controls } = makeHybridStage({ width: 1280, height: 720 });
    const surface = emptySurface();
    const stage = { scene, camera, controls };
    drawSurface({ surface, stage, points: [point(0, 0), point(4, 0), point(0, 4), point(4, 4)], frame: { widthM: 7, lengthM: 7 } });
    flushFrames(4, performance.now() + 5000);
    // Gerçek harita gibi DAR bir küme (24 parça) — aykırı payı tavanda kalır.
    for (let i = 0; i < 24; i += 1) {
      addFarBox(scene, { x: (i % 5) * 0.4, z: Math.floor(i / 5) * 0.4 });
    }
    refitIfContentChanged({ surface, stage });
    flushFrames(4, performance.now() + 5000);
    const near = camera.position.distanceTo(controls.target);
    const stray = addFarBox(scene, { x: 60 });
    // Kutu büyümedi → tazeleme yok; aykırı parça kadraj DIŞINDA kalır.
    expect(refitIfContentChanged({ surface, stage })).toBe(false);
    expect(surface.offFrameCount).toBe(1);
    expect(offFrameNote(surface.offFrameCount)).toBe("kadraj dışı: 1");
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(near, 5);
    stray.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const ndc = new THREE.Vector3(60, 0, 0).project(camera);
    expect(Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1).toBe(true);
  });
});

describe("offFrameNote", () => {
  it("yalnız pozitif sayıda satır yazar", () => {
    expect(offFrameNote(1)).toBe("kadraj dışı: 1");
    expect(offFrameNote(0)).toBe("");
    expect(offFrameNote(null)).toBe("");
    expect(offFrameNote(undefined)).toBe("");
  });
});
