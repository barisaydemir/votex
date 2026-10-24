/**
 * liveScene.js — CANLI 3D sahnesi: ölçüm noktalarından büyüyen yüzey.
 *
 * Sahne AYNI metraj çerçevesini kullanır (`frameScale` / `gridRender`): hücreler
 * `gx/gy` konumuna yerleşir, veri olmayan hücre delik kalır. Böylece canlı yüzey
 * HİBRİT analizinin çizdiği yüzeyle aynı ölçekte üst üste oturur.
 *
 * Kurallar:
 *  - Grup `unifiedScene` DEĞİLDİR (`liveScene`) ama aynı dünyada yaşar
 *    (`votexLayer: 'hybrid'`): HİBRİT/CANLI 3D sekmelerinde görünür, öteki
 *    sekmelerde dünya görünürlüğü onu kapatır. Sekmeden çıkışta rail `clearLiveScene`
 *    çağırır — canlı yüzey analiz sahnesine karışmaz.
 *  - KAMERA bu modülden KIPIRDAMAZ (gövdeleri kurar, kadraj HESABINI sunar):
 *    kadraj `liveSurface` uçuşundan (veri artışı) ya da `frameLiveScene`
 *    (anlık) geçer; ikisi de `liveFraming` kuralını okur.
 *  - Ağır analiz YOKTUR: derinlik/yapı tespiti HİBRİT analizinin işidir; burada
 *    yalnız yüzey + güncel konum işareti çizilir.
 *  - Kabartma aralığı VERİDEN seçilir (`robustDisplayRange`), sabit bir nT
 *    aralığı yazılmaz — zayıf sahada yüzey düz, güçlü sahada okunur kalır.
 */

import * as THREE from "three";
import { createMagneticSurface, robustDisplayRange } from "../hybrid/gridRender.js";
import { normaliseFrame } from "../hybrid/frameScale.js";
import { WORLD_HYBRID } from "../app/worldLayers.js";
import { applyFramingRange, contentFraming, PLAN_MIN_ELEVATION_DEG, PLAN_TARGET_FILL, VIEW_DIRECTION } from "../hybrid/viewFit.js";

/** Sahne grubunun adı (temizlik ve testler bunu arar). */
export const LIVE_SCENE_NAME = "liveScene";
/** Manyetik yüzeyin adı. */
export const LIVE_SURFACE_NAME = "liveMagneticSurface";
/** Güncel konum işaretinin adı. */
export const LIVE_LAST_MARK_NAME = "liveLastPoint";

/** Zemin plakasının rengi (yüzey kapalıyken sahne boş görünmesin). */
const GROUND_COLOR = 0x0e141c;
/** Güncel konum işaretinin rengi (sıcak sarı — son ölçüm). */
const MARK_COLOR = 0xffd23f;
/** İşaret topunun yarıçapı (m) — çerçeve boyundan BAĞIMSIZ sabit. */
const MARK_RADIUS_M = 0.22;
/** İşaret direğinin yüksekliği (m): haritanın üstünde okunur kalır. */
const MARK_POLE_M = 1.1;

function disposeObject(object) {
  if (!object) return;
  object.traverse?.((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    }
  });
}

/** Sahne grubunu bul (yoksa null). */
export function liveSceneGroup(scene) {
  return scene?.getObjectByName?.(LIVE_SCENE_NAME) || null;
}

/** Zemin plakası — çerçeveyi gösterir (yüzey henüz yokken sahne boş kalmasın). */
function makeGroundPlane({ widthM, lengthM }) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(widthM, lengthM),
    new THREE.MeshBasicMaterial({ color: GROUND_COLOR }),
  );
  mesh.name = "liveGround";
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.02;
  return mesh;
}

/** Güncel konum işareti: top + direk (tek grup, konumu güncellenir). */
function makeLastMark() {
  const group = new THREE.Group();
  group.name = LIVE_LAST_MARK_NAME;
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(MARK_RADIUS_M, 12, 10),
    new THREE.MeshBasicMaterial({ color: MARK_COLOR }),
  );
  ball.name = `${LIVE_LAST_MARK_NAME}Ball`;
  group.add(ball);
  const pole = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -MARK_POLE_M, 0),
    ]),
    new THREE.LineBasicMaterial({ color: MARK_COLOR, transparent: true, opacity: 0.7 }),
  );
  group.add(pole);
  group.visible = false;
  return group;
}

/** Hücre merkezini sahne konumuna çevir (yapı/yüzey çerçevesiyle AYNI kural). */
export function cellToScenePoint(cell, frameLike) {
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const x = (Number(cell?.x) - 0.5) * widthM;
  const y = (Number(cell?.y) - 0.5) * lengthM;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, z: y };
}

/**
 * Canlı sahneyi kur ya da tazele (her ölçüm turunda bir kez).
 *
 * @param {THREE.Scene} scene
 * @param {{cells?:Array, frame?:Object|number, gridRes?:number, ntRange?:number,
 *   lastCell?:{x:number,y:number}|null, markY?:number}} [input]
 *   `lastCell`: HÜCRE uzayında (0..1) son ölçüm — çevrim `buildDataGrid`ın
 *   origin'iyle YAPILIR (`liveSurface.markCell`); burada metre beklenmez.
 *   Delik hücreye denk gelse de işaret konur (işaret ölçümün kendisidir).
 * @returns {{group:THREE.Group|null, surface:THREE.Mesh|null, cells:number,
 *   ntRange:number, gridRes:number}} — sahne yoksa `group:null`
 */
export function updateLiveScene(scene, {
  cells = [],
  frame = null,
  gridRes = 0,
  ntRange = 0,
  lastCell = null,
  markY = 0,
} = {}) {
  if (!scene) return { group: null, surface: null, cells: 0, ntRange: 0, gridRes: 0 };
  const resolved = normaliseFrame(frame, { fallbackM: 30 });
  const list = Array.isArray(cells) ? cells : [];

  let group = liveSceneGroup(scene);
  if (!group) {
    group = new THREE.Group();
    group.name = LIVE_SCENE_NAME;
    group.userData.votexLayer = "hybrid";
    group.userData.liveFrame = { widthM: resolved.widthM, lengthM: resolved.lengthM };
    group.add(makeGroundPlane(resolved));
    group.add(makeLastMark());
    scene.add(group);
  }

  // Çerçeve değiştiyse zemin plakası yeniden kurulur (ölçek değişimi sahneye
  // eski ölçüyü bırakmasın).
  const previousFrame = group.userData.liveFrame || {};
  if (
    Math.abs(Number(previousFrame.widthM) - resolved.widthM) > 1e-6
    || Math.abs(Number(previousFrame.lengthM) - resolved.lengthM) > 1e-6
  ) {
    const old = group.getObjectByName("liveGround");
    if (old) {
      group.remove(old);
      disposeObject(old);
    }
    group.add(makeGroundPlane(resolved));
    group.userData.liveFrame = { widthM: resolved.widthM, lengthM: resolved.lengthM };
  }

  // Yüzey: ölçüm hücreleri değiştikçe yeniden kurulur (mesh'i yerinde güncellemek
  // `densifyGrid` sözleşmesini ikinci kez yazmak olurdu).
  const values = list.map((c) => Number(c?.magnetic ?? c?.nT)).filter(Number.isFinite);
  const range = Number.isFinite(Number(ntRange)) && Number(ntRange) > 0
    ? Number(ntRange)
    : (values.length > 0 ? robustDisplayRange(values) : 0);
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));

  const oldSurface = group.getObjectByName(LIVE_SURFACE_NAME);
  if (oldSurface) {
    group.remove(oldSurface);
    disposeObject(oldSurface);
  }
  let surface = null;
  if (list.length > 0 && range > 0) {
    surface = createMagneticSurface(list, resolved, range, res);
    surface.name = LIVE_SURFACE_NAME;
    group.add(surface);
  }

  const mark = group.getObjectByName(LIVE_LAST_MARK_NAME);
  if (mark) {
    const point = Number.isFinite(Number(lastCell?.x)) && Number.isFinite(Number(lastCell?.y))
      ? cellToScenePoint({ x: Number(lastCell.x), y: Number(lastCell.y) }, resolved)
      : null;
    if (point) {
      mark.position.set(point.x, Number(markY) || 0, point.z);
      mark.visible = true;
    } else {
      mark.visible = false;
    }
  }

  return {
    group,
    surface,
    cells: list.length,
    ntRange: range,
    gridRes: res,
  };
}

/**
 * CANLI 3D'nin İLK kadraj KURALI: yükseliş ve azimut SABİT DEĞİL, içerikten ve
 * tuvalin en/boy oranından türetilir (`viewFit.planDirectionFor`).
 *
 * Neden: düz bir harita yatık bakışta ekrana geniş bir BANT olarak düşer —
 * 12,39 × 14,67 m harita 513 × 363 px tuvalde 31°'de dikeyde %56 dolduruyordu.
 * Yükseliş hedef dikey doluluğu tutan en yatık açı olarak seçilir; AZİMUT da
 * adaylar arasından seçilir çünkü 45° köşegen bakış haritanın izdüşüm kutusunu
 * 1,41 kat şişiriyor (kare harita köşegeniyle): eksene hizalı bakış aynı tuvalde
 * yatayda +12 puan, mesafede −%29 verdi (ölçüm: 0.4.400). Adaylar yalnız
 * haritanın KENDİ eksenleri ve uygulama varsayılanıdır — keyfî açılar yok;
 * eşitlikte varsayılan kazanır.
 *
 * YALNIZ İLK kadrajda kullanılır: operatör sahneyi döndürdüyse sonraki
 * kadraj tazelemeleri ONUN yönünü korur (`liveSurface` → `viewDirectionOf`).
 * Seçilen yön panelde saklanır (`uiMemory.livePlanAzimuth`) ve sonraki
 * yüklemelerde `pinnedAzimuth` olarak geri verilir — harita kayıtlar arasında
 * dönmez (hedefi tutmuyorsa seçim yine serbest kalır).
 */
export const LIVE_PLAN = Object.freeze({
  azimuths: Object.freeze([
    Object.freeze({ x: VIEW_DIRECTION.x, z: VIEW_DIRECTION.z }),
    Object.freeze({ x: 1, z: 0 }),
    Object.freeze({ x: 0, z: 1 }),
  ]),
  minElevationDeg: PLAN_MIN_ELEVATION_DEG,
  targetFill: PLAN_TARGET_FILL,
});

/**
 * Canlı sahnenin kadraj HESABI (kameraya dokunmaz) — tek kural `viewFit.contentFraming`.
 *
 * Yumuşak uçuş hedefi buradan okunur: hesap bir kez yapılır, ister ANİNDE
 * uygulanır (`applyLiveFraming`) ister kare kare yaklaşılır (`liveSurface` uçuşu).
 *
 * @param {{x:number,y:number,z:number}|null} [direction] — operatörün bakış
 *   yönü (hedeften kameraya); verilmezse yükseliş/azimut içerikten türetilir
 *   (`LIVE_PLAN` → `planDirectionFor`).
 * @param {{pinnedAzimuth?:{x:number,z:number}|null}} [options] — önceki
 *   yüklemede seçilmiş yön; hedefi tutuyorsa AYNEN kullanılır (yön sabitliği).
 */
export function liveFraming(scene, camera, direction = null, { pinnedAzimuth = null } = {}) {
  return contentFraming({
    camera,
    root: scene,
    world: WORLD_HYBRID,
    // Canlı harita DÜZ bir yüzeydir: birleşim kutusunun boş köşeleri (haritanın
    // 1,1 m altındaki işaret direği yüksekliği) kadrajı gereksiz büyütüyordu.
    // Parça köşeleriyle fit, haritayı ekrana oturtur (ölçüm: 0.4.398).
    perPart: true,
    direction: direction || VIEW_DIRECTION,
    // Operatörün yönü varsa plan YOK (onun açısı ezilmez).
    plan: direction ? null : { ...LIVE_PLAN, pinnedAzimuth },
  });
}

/**
 * Hesaplanan kadrajı ANİNDE uygula (kamera + controls + `far`/sis zarfı).
 * @returns {boolean} uygulandı mı
 */
export function applyLiveFraming(scene, camera, controls, framing) {
  if (!camera || !framing?.fitted || !framing.position) return false;
  camera.position.copy(framing.position);
  if (controls?.target) controls.target.copy(framing.center);
  camera.lookAt(framing.center);
  applyFramingRange(scene, camera, framing);
  camera.updateMatrixWorld();
  return true;
}

/**
 * Kadrajı ÇİZİLEN içeriğe göre kur (ANİNDE — canlı kuralı `liveFraming`).
 *
 * Canlı kadrajın TEK yolu `liveFraming` + `applyLiveFraming`tir (parça fiti +
 * canlı plan bakışı); bu sarmalayıcı ikinci bir hesap açmaz, aynı ikisini
 * çağırır. Her ölçüm turunda çağrılırsa kamera saniyede birkaç kez zıplardı —
 * veri artışı `liveSurface` uçuşundan geçer.
 *
 * @param {{x:number,y:number,z:number}|null} [direction] — operatörün bakış
 *   yönü (hedeften kameraya); verilmezse yükseliş içerikten türetilir
 *   (`LIVE_PLAN`).
 * @returns {{fitted:boolean, reason:string|null, span?:number}}
 */
export function frameLiveScene(scene, camera, controls = null, direction = null) {
  const framing = liveFraming(scene, camera, direction);
  if (!applyLiveFraming(scene, camera, controls, framing)) {
    return { fitted: false, reason: framing?.reason || "kadraj kurulamadı" };
  }
  return { fitted: true, reason: null, span: framing.span };
}

/**
 * Canlı sahneyi kaldır (sekmeden çıkış / temizle düğmesi).
 *
 * `resetFogRange` ÇAĞRILMAZ: HİBRİT analiz sahnesi aynı sahnede durabilir ve
 * onun kadrajı sisin zarfını kendi ölçüsüne kurmuştur; buradan sıfırlamak
 * görüntü/CSV sekmelerinin değil, hâlâ açık olan hibrit görünümünün zarfını
 * bozardı (tek kaynak `clearUnifiedScene`).
 *
 * @returns {boolean} bir şey kaldırıldı mı
 */
export function clearLiveScene(scene) {
  const group = liveSceneGroup(scene);
  if (!group) return false;
  scene.remove(group);
  disposeObject(group);
  return true;
}
