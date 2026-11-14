/**
 * liveScenePlacement.test.js — tespit gövdeleri ÇERÇEVE MERKEZLİ sahne uzayında.
 *
 * Hata (ölçüldü): gövdeler mutlak metreyle (`det.x/det.z`) yerleştirilirken
 * hücreler `cellToScenePoint` ile çerçeve merkezine göre çiziliyordu; ızgara
 * `origin`e çakılı olduğu için nesneler yüzeyin sağına/soluna düşüyordu.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  LIVE_PLACEMENT_ARROW_NAME,
  LIVE_STRUCTURES_NAME,
  frameFieldCenter,
  liveSceneGroup,
  placementNoteText,
  showLiveStructures,
  updateLiveScene,
  updatePlacementArrow,
} from "../liveScene.js";
import { LIVE_LEADERS_NAME } from "../structureLeader.js";

const FRAME = { widthM: 10, lengthM: 10 };

function sceneWithHost() {
  const scene = new THREE.Scene();
  updateLiveScene(scene, { cells: [], frame: FRAME });
  return scene;
}

/** Sahnedeki gövde grubu (yoksa null). */
function structuresOf(scene) {
  return liveSceneGroup(scene)?.getObjectByName?.(LIVE_STRUCTURES_NAME) || null;
}

describe("frameFieldCenter — harita merkezinin SAHA koordinatı", () => {
  it("merkez = ızgara tabanı + çerçevenin yarısı", () => {
    expect(frameFieldCenter({ frame: FRAME, origin: { x: 2, y: 1 } })).toEqual({ x: 7, z: 6 });
    // Simetrik veri (taban = -boyut/2) → merkez 0: sahne uzayıyla aynı.
    expect(frameFieldCenter({ frame: FRAME, origin: { x: -5, y: -5 } })).toEqual({ x: 0, z: 0 });
  });

  it("çerçeve/taban yoksa null (merkez uydurulmaz)", () => {
    expect(frameFieldCenter({ frame: null, origin: { x: 0, y: 0 } })).toBeNull();
    expect(frameFieldCenter({ frame: FRAME, origin: null })).toBeNull();
    expect(frameFieldCenter({ frame: { widthM: 0, lengthM: 0 }, origin: { x: 0, y: 0 } })).toBeNull();
  });
});

describe("placementNoteText — teşhis satırı", () => {
  it("EN KISA ek: yalnız kayma, Türkçe ondalıkla", () => {
    // Çerçeve yazılmaz — çerçeve notu aynı satırda zaten var (satır bütçesi korunur).
    // Gövde sayısı ve boşluklu "/" 320 px'te bile eki alt satıra düşürüyordu
    // (ölçüldü: 25,4 px → 5,6 px). Bu yüzden ek yalnız kaymayı yazar.
    expect(placementNoteText({ frame: FRAME, origin: { x: 2, y: 1 } })).toBe("merkez 7/6 m");
    // Ondalık: nokta değil virgül (kart satırı dili); tam değerlerle ölçülür
    // (3,05 gibi ikili gösterim kenarına yuvarlama testi bulandırırdı).
    expect(placementNoteText({ frame: { widthM: 5, lengthM: 3 }, origin: { x: 0.5, y: -1.25 } }))
      .toBe("merkez 3/0,3 m");
  });

  it("taban/çerçeve yoksa satır BOŞ (kayma 0 yazmak hizalanmış gibi okunurdu)", () => {
    expect(placementNoteText({})).toBe("");
    expect(placementNoteText({ frame: FRAME, origin: null, bodies: 4 })).toBe("");
    expect(placementNoteText({ frame: null, origin: { x: 0, y: 0 }, bodies: 4 })).toBe("");
    expect(placementNoteText({ frame: { widthM: 0, lengthM: 0 }, origin: { x: 0, y: 0 } })).toBe("");
  });

  it("uzun ek YOK: gövde sayısı, çerçeve ve taban yazılmaz", () => {
    // ÖLÇÜLDÜ (gerçek `index.html` satırı, 320 px): `· 3 gövde` eki ve boşluklu
    // "/" eki satırı ALT SATIRA düşürüyordu (fazla 25,4 px → 5,6 px). Ek yalnız
    // kaymayı yazar; sayıyı satır kendi taşır.
    const text = placementNoteText({ frame: FRAME, origin: { x: 2, y: 1 } });
    expect(text).toBe("merkez 7/6 m");
    expect(text).not.toContain("gövde");
    expect(text).not.toContain("çerçeve");
    expect(text).not.toContain("taban");
  });

  it("simetrik veride kayma 0 (eski yerleşimle aynı)", () => {
    expect(placementNoteText({ frame: FRAME, origin: { x: -5, y: -5 } })).toContain("merkez 0/0 m");
  });
});

describe("updatePlacementArrow — kayma oku", () => {
  it("kayma vektörünü çizer: uzunluk ÖLÇÜLEN kayma, metin tek kaynaktan", () => {
    const scene = sceneWithHost();
    const group = updatePlacementArrow(scene, { frame: FRAME, origin: { x: 2, y: 1 } });
    expect(group).toBeTruthy();
    expect(group.name).toBe(LIVE_PLACEMENT_ARROW_NAME);
    expect(group.userData.offset).toEqual({ x: 7, z: 6 });
    // Uzunluk = √(7²+6²) ≈ 9,22 m; KIRPILMAZ (yanlış büyüklük iddiası olmasın).
    expect(group.userData.lengthM).toBeCloseTo(Math.hypot(7, 6), 6);
    expect(group.userData.note).toBe("merkez 7/6 m");
    expect(group.getObjectByName(`${LIVE_PLACEMENT_ARROW_NAME}-shaft`)).toBeTruthy();
    // BİLEŞEN ETİKETLERİ: uçtaki sayı eksenlere ayrılır (aynı biçimden).
    expect(group.userData.axis).toEqual({ x: "x 7 m", y: "y 6 m" });
  });

  it("bileşen etiketleri ondalığı virgülle yazar (tek biçim)", () => {
    const scene = sceneWithHost();
    const group = updatePlacementArrow(scene, {
      frame: { widthM: 5, lengthM: 3 },
      origin: { x: 0.5, y: -1.25 },
    });
    // Kayma 3 / 0,25 m → "x 3 m" · "y 0,3 m" (gereksiz ,0 atılır).
    expect(group.userData.axis).toEqual({ x: "x 3 m", y: "y 0,3 m" });
    // Uç etiketleri okun ucundan geri kalmaz: konum oktan okunur.
    const axisX = group.getObjectByName(`${LIVE_PLACEMENT_ARROW_NAME}-axis-x`);
    const axisY = group.getObjectByName(`${LIVE_PLACEMENT_ARROW_NAME}-axis-y`);
    if (axisX) expect(axisX.position.x).toBeCloseTo(3.3, 6);
    if (axisY) expect(axisY.position.z).toBeCloseTo(0.55, 6);
  });

  it("kayma 0 ya da taban yok → ok ÇİZİLMEZ (uydurma yön yok)", () => {
    const scene = sceneWithHost();
    expect(updatePlacementArrow(scene, { frame: FRAME, origin: { x: -5, y: -5 } })).toBeNull();
    expect(updatePlacementArrow(scene, { frame: FRAME, origin: null })).toBeNull();
    expect(updatePlacementArrow(scene, { frame: null, origin: { x: 2, y: 1 } })).toBeNull();
    expect(liveSceneGroup(scene).getObjectByName(LIVE_PLACEMENT_ARROW_NAME)).toBeFalsy();
  });

  it("anahtar kapalıyken ok KALDIRILIR, açılınca geri gelir", () => {
    const scene = sceneWithHost();
    updatePlacementArrow(scene, { frame: FRAME, origin: { x: 2, y: 1 } });
    expect(updatePlacementArrow(scene, { frame: FRAME, origin: { x: 2, y: 1 }, visible: false })).toBeNull();
    expect(liveSceneGroup(scene).getObjectByName(LIVE_PLACEMENT_ARROW_NAME)).toBeFalsy();
    expect(updatePlacementArrow(scene, { frame: FRAME, origin: { x: 2, y: 1 }, visible: true })).toBeTruthy();
  });

  it("yeniden çağrı oku ÇOĞALTMAZ (tek grup)", () => {
    const scene = sceneWithHost();
    updatePlacementArrow(scene, { frame: FRAME, origin: { x: 2, y: 1 } });
    updatePlacementArrow(scene, { frame: FRAME, origin: { x: 2, y: 1 } });
    const host = liveSceneGroup(scene);
    expect(host.children.filter((child) => child.name === LIVE_PLACEMENT_ARROW_NAME)).toHaveLength(1);
  });

  it("uç haritanın dışına çıkınca KENARDA yön göstergesi doğar", () => {
    const scene = sceneWithHost();
    // 7 / 6 m kayma, 10 × 10 m harita: tam ok (9,22 m) haritanın dışına taşar.
    const group = updatePlacementArrow(scene, { frame: FRAME, origin: { x: 2, y: 1 } });
    expect(group.userData.clipped).toBe(true);
    const edge = group.getObjectByName(`${LIVE_PLACEMENT_ARROW_NAME}-edge`);
    expect(edge).toBeTruthy();
    // Gösterge haritanın İÇİNDE kalır (yarı-en/yarı-boy 5 m) ve yönü korur.
    expect(Math.abs(edge.position.x)).toBeLessThanOrEqual(5);
    expect(Math.abs(edge.position.z)).toBeLessThanOrEqual(5);
    expect(Math.abs(edge.position.x) + Math.abs(edge.position.z)).toBeGreaterThan(5);
    expect(edge.userData.edge.x).toBeCloseTo(group.userData.edge.x, 6);
    // Tam ok KIRPILMAZ: uzunluk hâlâ ölçülen kayma.
    expect(group.getObjectByName(`${LIVE_PLACEMENT_ARROW_NAME}-shaft`)).toBeTruthy();
    expect(group.userData.lengthM).toBeCloseTo(Math.hypot(7, 6), 6);
  });

  it("kayma haritanın içinde kalıyorsa kenar göstergesi ÇİZİLMEZ", () => {
    const scene = sceneWithHost();
    // 20 × 20 m harita, taban (−9,−9) → kayma 1 / 1 m (uç haritanın içinde).
    const group = updatePlacementArrow(scene, {
      frame: { widthM: 20, lengthM: 20 },
      origin: { x: -9, y: -9 },
    });
    expect(group.userData.clipped).toBe(false);
    expect(group.userData.edge).toBeNull();
    expect(group.getObjectByName(`${LIVE_PLACEMENT_ARROW_NAME}-edge`)).toBeFalsy();
  });
});

describe("showLiveStructures — yerleşim", () => {
  it("gövdeyi tespitin KENDİ sahne koordinatına koyar (ikinci öteleme YOK)", () => {
    const scene = sceneWithHost();
    showLiveStructures(
      scene,
      [{ type: "metal", x: 5, y: -1, z: 4, widthM: 0.6, lengthM: 0.5 }],
      { frame: FRAME, origin: { x: 2, y: 1 } },
    );
    const placed = structuresOf(scene).children.find((child) => child.userData?.structure);
    // `buildStructureDetections` zaten çerçeve merkezli metre yazar; çerçeve/
    // taban verilmesi konumu DEĞİŞTİRMEMELİ (0.4.544'te değiştiriyordu → gövde
    // haritanın dışına düştü, "tespitler gitti").
    expect(placed.position.x).toBeCloseTo(5, 6);
    expect(placed.position.z).toBeCloseTo(4, 6);
    // Satır bağı KAYNAK tespitle kurulu kalır (kopya kimlik yazılmaz).
    expect(placed.userData.structure.x).toBe(5);
  });

  it("taban büyüklüğü gövde konumunu DEĞİŞTİRMEZ (ikinci ötelеme kilidi)", () => {
    // 0.4.544 HATASI: `origin + çerçeve/2` gövdeden çıkarılınca tespitler
    // haritanın dışına düştü (operatör: "tespitler gitti"). Tespit koordinatı
    // zaten sahne uzayında — taban ne olursa olsun konum AYNI kalmalı.
    const near = sceneWithHost();
    const far = sceneWithHost();
    const det = [{ type: "metal", x: 2, y: -1, z: -3, widthM: 0.6, lengthM: 0.5 }];
    showLiveStructures(near, det, { frame: FRAME, origin: { x: 0, y: 0 } });
    showLiveStructures(far, det, { frame: FRAME, origin: { x: 120, y: -80 } });
    const a = structuresOf(near).children.find((child) => child.userData?.structure);
    const b = structuresOf(far).children.find((child) => child.userData?.structure);
    expect(a.position.x).toBeCloseTo(2, 6);
    expect(b.position.x).toBeCloseTo(2, 6);
    expect(a.position.z).toBeCloseTo(-3, 6);
    expect(b.position.z).toBeCloseTo(-3, 6);
  });

  it("çerçeve/taban verilmezse eski yerleşim (kayma yok) korunur", () => {
    const scene = sceneWithHost();
    showLiveStructures(scene, [{ type: "metal", x: 5, y: -1, z: 4, widthM: 0.6, lengthM: 0.5 }]);
    const placed = structuresOf(scene).children.find((child) => child.userData?.structure);
    expect(placed.position.x).toBe(5);
    expect(placed.position.z).toBe(4);
  });

  it("birleşik gövde ve giriş işareti de aynı kaymayı taşır", () => {
    const scene = sceneWithHost();
    const detections = [{ type: "void", x: 5, y: 0, z: 4, widthM: 2, lengthM: 2 }];
    showLiveStructures(scene, detections, {
      frame: FRAME,
      origin: { x: 2, y: 1 },
      bodies: [{
        merged: true,
        x: 5,
        y: -2,
        z: 4,
        widthM: 2,
        lengthM: 2,
        members: [0],
        entrance: { x: 5.5, z: 4.5 },
      }],
    });
    const group = structuresOf(scene);
    const merged = group.children.find((child) => child.userData?.merged === true);
    expect(merged.position.x).toBeCloseTo(5, 6);
    expect(merged.position.z).toBeCloseTo(4, 6);
    const marker = group.children.find((child) => child.userData?.entrance);
    expect(marker.position.x).toBeCloseTo(5.5, 6);
    expect(marker.position.z).toBeCloseTo(4.5, 6);
  });

  it("bağ çizgisi gövdeyle AYNI sahne noktasından başlar", () => {
    const scene = sceneWithHost();
    showLiveStructures(
      scene,
      [{ type: "chamber", x: 5, y: -3, z: 4, depth: 3, depthKnown: true, widthM: 2, lengthM: 2 }],
      { frame: FRAME, origin: { x: 2, y: 1 } },
    );
    const body = structuresOf(scene).children.find((child) => child.userData?.structure);
    const leaders = liveSceneGroup(scene).getObjectByName(LIVE_LEADERS_NAME);
    const line = leaders.getObjectByName(`${LIVE_LEADERS_NAME}-line-1`);
    const pos = line.geometry.getAttribute("position");
    expect(pos.getX(0)).toBeCloseTo(body.position.x, 6);
    expect(pos.getZ(0)).toBeCloseTo(body.position.z, 6);
  });
});
