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
 *  - Burada HESAP YOKTUR: yüzey + güncel konum işareti + (operatör analiz
 *    istediyse) analiz gövdeleri çizilir. Tespit/derinlik kararı `liveAnalysis`
 *    içinde, HİBRİT'in kendi motoruyla alınır; bu modül yalnız gövdeleri kurar.
 *  - Kabartma aralığı VERİDEN seçilir (`robustDisplayRange`), sabit bir nT
 *    aralığı yazılmaz — zayıf sahada yüzey düz, güçlü sahada okunur kalır.
 */

import * as THREE from "three";
import {
  SURFACE_PALETTE_GREEN,
  createMagneticSurface,
  robustDisplayRange,
} from "../hybrid/gridRender.js";
import { buildStructureMesh, detectionBodyColor } from "../hybrid/structureMeshes.js";
import { objectSceneLabel } from "../hybrid/objectSummary.js";
import { makeTextSprite } from "../hybrid/targetMarks.js";
import { normaliseFrame } from "../hybrid/frameScale.js";
import { WORLD_HYBRID } from "../app/worldLayers.js";
import { applyFramingRange, contentFraming, PLAN_MIN_ELEVATION_DEG, PLAN_TARGET_FILL, VIEW_DIRECTION } from "../hybrid/viewFit.js";
import { SIDE_VIEW_ELEVATION_DEG } from "./liveViewAngle.js";
import { buildDirectionArrow } from "../viewer/directionArrow.js";
import { LABEL_POLICY_NOTE, structureLabelPolicy } from "./structureLabelPolicy.js";
import {
  VIRTUAL_PROBE_NAME,
  RADAR_DISK_NAME,
  PROBE_VIEW_MODES,
  createVirtualProbeGroup,
  updateVirtualProbe,
  createRadarDiskGroup,
  updateRadarSweep,
  clearRadarDisk,
  probeBeamDepthM,
  setProbeBeamDepth,
} from "./probeRadarView.js";
import { LIVE_LEADERS_NAME, buildStructureLeaders } from "./structureLeader.js";

export { VIRTUAL_PROBE_NAME, RADAR_DISK_NAME, PROBE_VIEW_MODES };

/** Sahne grubunun adı (temizlik ve testler bunu arar). */
export const LIVE_SCENE_NAME = "liveScene";
/** Manyetik yüzeyin adı. */
export const LIVE_SURFACE_NAME = "liveMagneticSurface";
/** Güncel konum işaretinin adı. */
export const LIVE_LAST_MARK_NAME = "liveLastPoint";
/** Analiz gövdelerinin grubu (🔎 Analiz'in çıktısı). */
export const LIVE_STRUCTURES_NAME = "liveStructures";
/**
 * İstikamet iğnesinin adı: KONUM YÖNÜ (prob yönü değil) — SON ÖLÇÜM NOKTASINA takılır.
 *
 * Ölçüm değil GÖSTERİMDİR (açı ölçülür, mesafe ölçülmez); rengi kutupluluk
 * değil, ölçüm noktasının sarısıdır (kırmızı "pozitif anomali" demekti).
 */
export const LIVE_FACING_NAME = "liveFacing";

/** Gövde etiketinin rengi (soğuk beyaz — gövde renkleriyle karışmaz). */
const STRUCTURE_LABEL_COLOR = "#e8f4ff";

/** Gövde görünümü: normal ve SEÇİLİ (odak) hâli — tek kaynak. */
const BODY_EMISSIVE = 0.35;
const BODY_OPACITY = 0.55;
/** Seçili gövdenin payı: parlama + saydamlık ARTAR (taban değeri gövde kurucusu yazar). */
const BODY_HIGHLIGHT_EMISSIVE = 0.85;
const BODY_HIGHLIGHT_OPACITY = 0.35;

/** Gövdenin tüm materyallerini gez (grup: tel kabuk + hale + çekirdek). */
function eachMaterial(object, fn) {
  object?.traverse?.((part) => {
    const material = part.material;
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    for (const mat of list) if (mat) fn(mat);
  });
}

/** Gövde kurulurken TABAN görünümünü yaz (vurgu bunun üzerine eklenir). */
function recordBaseStyle(object) {
  eachMaterial(object, (mat) => {
    mat.userData = {
      ...(mat.userData || {}),
      liveBaseOpacity: mat.opacity,
      liveBaseEmissiveIntensity: mat.emissiveIntensity,
    };
  });
}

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
    const materials = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of materials) {
      // Etiket sprite'ları tuval dokusu taşır: doku da bırakılır (yoksa her
      // analiz turu GPU belleğinde bir doku bırakırdı).
      mat.map?.dispose?.();
      mat.dispose?.();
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
 *   lastCell?:{x:number,y:number}|null, markY?:number,
 *   lowThreshold?:number|null, lowColor?:Array<number>|null,
 *   facing?:{ok:boolean, direction?:number[], lengthM?:number|null,
 *     label?:string|null, reason?:string|null}|null}} [input]
 *   `facing`: KONUM YÖNÜNÜN gösterimi (`hybrid/directionIndicator`
 *   çıkar); karar orada verilir, burada yalnız gövde kurulur.
 *   `lastCell`: HÜCRE uzayında (0..1) son ölçüm — çevrim `buildDataGrid`ın
 *   origin'iyle YAPILIR (`liveSurface.markCell`); burada metre beklenmez.
 *   Delik hücreye denk gelse de işaret konur (işaret ölçümün kendisidir).
 *   `lowThreshold`/`lowColor`: ÖLÇÜLEN düşük alan eşiği ve mavi tonu
 *   (`lowField` — karar orada verilir); verilmezse yüzey bugünkü manyetik
 *   renkleriyle çizilir.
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
  lowThreshold = null,
  lowColor = null,
  facing = null,
  // null = klasik ızgara modu (mevcut testler için geriye dönük uyumluluk);
  // PROBE_VIEW_MODES.PROBE_RADAR = sanal prob + zemin radar (panel geçirir).
  viewMode = null,
  probeOrientation = null,
} = {}) {
  if (!scene) {
    return { group: null, surface: null, cells: 0, ntRange: 0, gridRes: 0, facing: false, facingNote: null };
  }
  const resolved = normaliseFrame(frame, { fallbackM: 30 });
  const list = Array.isArray(cells) ? cells : [];
  const isRadarMode = viewMode === PROBE_VIEW_MODES.PROBE_RADAR;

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

  // 1. Sanal 3B Prob ve Zemin Radar Diski yönetimi (Prob & Radar Modu)
  let probe = group.getObjectByName(VIRTUAL_PROBE_NAME);
  let radar = group.getObjectByName(RADAR_DISK_NAME);

  if (isRadarMode) {
    if (!probe) {
      probe = createVirtualProbeGroup();
      group.add(probe);
    }
    probe.visible = true;

    if (!radar) {
      const radiusM = Math.max(3, Math.min(resolved.widthM / 2, resolved.lengthM / 2));
      radar = createRadarDiskGroup({ radiusM });
      group.add(radar);
    }
    radar.visible = true;

    if (probeOrientation) {
      updateVirtualProbe(probe, probeOrientation);
      updateRadarSweep(radar, probeOrientation);
    }
  } else {
    if (probe) probe.visible = false;
    if (radar) radar.visible = false;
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
  const groundMesh = group.getObjectByName("liveGround");
  if (groundMesh) {
    groundMesh.visible = !isRadarMode;
  }

  // Yüzey: klasik şerit modunda ölçüm hücreleri değiştikçe yeniden kurulur;
  // radar modunda ise kavisli şerit gizlenir.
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
  if (!isRadarMode && list.length > 0 && range > 0) {
    surface = createMagneticSurface(list, resolved, range, res, {
      lowThreshold,
      lowColor,
      palette: SURFACE_PALETTE_GREEN,
    });
    surface.name = LIVE_SURFACE_NAME;
    group.add(surface);
  }

  const mark = group.getObjectByName(LIVE_LAST_MARK_NAME);
  const markY3D = Number(markY) || 0;
  const markPoint = Number.isFinite(Number(lastCell?.x)) && Number.isFinite(Number(lastCell?.y))
    ? cellToScenePoint({ x: Number(lastCell.x), y: Number(lastCell.y) }, resolved)
    : null;
  if (mark) {
    if (markPoint && !isRadarMode) {
      mark.position.set(markPoint.x, markY3D, markPoint.z);
      mark.visible = true;
    } else {
      mark.visible = false;
    }
  }

  // ── İstikamet iğnesi (konum yönü · cihaz çerçevesi) ──
  // Karar `hybrid/directionIndicator.js`te: `#2/#3` okunamıyorsa iğne
  // ÇİZİLMEZ ve sebep saklanır (`liveFacingState`) — sessizce eski yön
  // gösterilmez. İğne son ölçüm noktasına takılır: ölçüm yoksa takılacak yer de
  // yoktur (uydurma konum yazılmaz).
  const oldFacing = group.getObjectByName(LIVE_FACING_NAME);
  let facingShown = false;
  if (facing?.ok === true && markPoint) {
    // GÖVDE YALNIZ ÖLÇÜM DEĞİŞİNCE kurulur: etiket plakası tuval+texture ister
    // ve canlı tur 250 ms'de bir koşar — her turda yeniden kurmak GPU/bellek
    // çöpü üretirdi. Anahtar açı/uzunluk/metinden türer (ikinci bir "aynı mı"
    // kuralı yok).
    const key = [
      String(facing.label || ""),
      (facing.direction || []).map((v) => Number(v).toFixed(3)).join(","),
      Number(facing.lengthM || 0).toFixed(3),
    ].join("|");
    if (oldFacing && oldFacing.userData?.facingKey === key) {
      oldFacing.position.set(markPoint.x, markY3D, markPoint.z);
      facingShown = true;
    } else {
      if (oldFacing) {
        group.remove(oldFacing);
        disposeObject(oldFacing);
      }
      const arrow = buildDirectionArrow({
        kind: "facing",
        direction: facing.direction,
        lengthM: facing.lengthM,
        label: facing.label,
        // Renk kutupluluk DEĞİL: iğne ölçüm noktasının sarı diliyle konuşur.
        color: MARK_COLOR,
      });
      if (arrow) {
        arrow.name = LIVE_FACING_NAME;
        arrow.position.set(markPoint.x, markY3D, markPoint.z);
        arrow.userData = { ...arrow.userData, votexLayer: "hybrid", live: true, facingKey: key };
        group.add(arrow);
        facingShown = true;
      }
    }
  } else if (oldFacing) {
    group.remove(oldFacing);
    disposeObject(oldFacing);
  }
  const facingNote = facingShown
    ? null
    : (facing && facing.ok !== true
      ? String(facing.reason || "istikamet ölçülemedi")
      : (markPoint ? "gösterim uzunluğu ölçülemedi" : "ölçüm noktası yok"));
  group.userData.facingNote = facingNote;
  group.userData.facingShown = facingShown;

  return {
    group,
    surface,
    cells: list.length,
    ntRange: range,
    gridRes: res,
    facing: facingShown,
    facingNote,
  };
}

/**
 * Sahnedeki istikamet iğnesinin durumu: çizildi mi, çizilmediyse sebebi ne?
 * * Sebep metni kararı veren modülün cümlesidir
 * (`directionIndicator`); panel kendi cümlesini kurmaz.
 *
 * @returns {{shown:boolean, note:string|null}}
 */
export function liveFacingState(scene) {
  const group = liveSceneGroup(scene);
  if (!group) return { shown: false, note: null };
  return {
    shown: group.userData?.facingShown === true,
    note: group.userData?.facingNote ?? null,
  };
}

/**
 * Sahne etiketinin yüksekliği (m) — çerçeve açıklığından türer.
 *
 * Sabit metre yazmılmaz: 20 m'lik sahada 0,6 m, 2 m'lik saha parçasında 0,25 m
 * (okunur ama gövdeyi yutmaz).
 */
function structureLabelHeight(frameLike) {
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const span = Math.min(widthM, lengthM);
  return Math.max(0.3, Math.min(1.1, span * 0.04));
}

/** Sahne açıklığı (m) — etiket genişliği buradan sınırlanır. */
function frameSpanM(frameLike) {
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  return Math.min(widthM, lengthM);
}

/** Gövdenin etiket sprite'ı (yoksa null) — TEK arayıcı. */
function structureLabelOf(body) {
  return body?.children?.find?.((child) => child.userData?.structureLabel === true) || null;
}

/** Etiket sprite'ının dokusunu bırak (yoksa her seçimde GPU belleğinde doku kalır). */
function disposeStructureLabel(sprite) {
  if (!sprite) return;
  const materials = Array.isArray(sprite.material) ? sprite.material : [sprite.material];
  for (const mat of materials) {
    if (!mat) continue;
    mat.map?.dispose?.();
    mat.dispose?.();
  }
}

/**
 * Gövdenin ÜSTÜNE etiket koy: tür + ÖLÇÜLEN derinlik (`objectSceneLabel`).
 *
 * Etiket gövdenin ÇOCUĞUDUR: gövdeyle birlikte taşınır, seçim/vurgu onu da
 * aydınlatır; `group.children` yalnız GÖVDELER kalır (seçim indeksleri kaymaz).
 * Metin kararı `objectSummary.objectSceneLabel`te — burada sözcük üretilmez.
 * BASILIP BASILMAYACAĞI `structureLabelPolicy`te: yalnız seçili ve 0,6 m'den
 * büyük gövde etiket taşır (34 küçük metale plaka basmak haritayı kapatıyordu).
 */
function addStructureLabel(mesh, det, frameLike, options = {}) {
  const label = objectSceneLabel(det);
  if (!label?.ok || !label.text) return null;
  if (!structureLabelPolicy(det, { selected: options.selected === true }).ok) return null;
  // MENZİL/YÖN: tespit `liveAnalysis`te `rangeText` taşıyorsa etikete eklenir
  // (mesafe/açı orada hesaplanır — sahne kendi geometrisini yazmaz).
  const rangeText = typeof det.rangeText === "string" && det.rangeText ? ` · ${det.rangeText}` : "";
  const text = `${label.text}${rangeText}`;
  // Etiket TUVAL ister (`makeTextSprite` yazıyı canvas'a çizer). Tuval yoksa
  // (DOM'suz/çizimsiz koşum) gövde yine kurulur, etiket sessizce ATLANMAZ:
  // sebep grupta yazılır — "etiket var" denmez.
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  // Gövde DÜNYA uzayında ölçülür, etiket GÖVDENİN YEREL uzayına yazılır
  // (çocuk sprite ana gövdenin konumunu miras alır): `worldToLocal` ile
  // çevrilmezse etiket derinlik kadar iki kez kayardı.
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  if (!Number.isFinite(box.max.y) || !Number.isFinite(box.min.y)) return null;
  const heightM = structureLabelHeight(frameLike);
  let sprite = null;
  try {
    sprite = makeTextSprite(text, { color: STRUCTURE_LABEL_COLOR, heightM });
  } catch {
    // 2B bağlam yok (canvas taklidi): etiket çizilemez — gövde yine kurulur.
    return null;
  }
  if (!sprite) return null;
  sprite.name = `${LIVE_STRUCTURES_NAME}-label`;
  sprite.position.copy(mesh.worldToLocal(new THREE.Vector3(
    (box.min.x + box.max.x) / 2,
    box.max.y + heightM * 0.9,
    (box.min.z + box.max.z) / 2,
  )));
  // UZUN etiket haritayı kaplamasın: genişlik sahne açıklığının yarısıyla
  // sınırlanır (oran korunur — yazı küçülür, bozulmaz).
  const maxWidth = frameSpanM(frameLike) * 0.5;
  if (sprite.scale.x > maxWidth) {
    const k = maxWidth / sprite.scale.x;
    sprite.scale.set(maxWidth, sprite.scale.y * k, 1);
  }
  // Metin sprite'ın userData'sında: tuval dokusuna yazılan yazı başka türlü
  // okunamaz (`makeTextSprite` metni saklamaz).
  sprite.userData = { structureLabel: true, live: true, votexLayer: "hybrid", text };
  mesh.add(sprite);
  return sprite;
}

/**
 * Etiketleri SEÇİME göre eşitle: seçili olmayan gövdenin etiketi kalkar,
 * seçili olanınki (politika izin veriyorsa) eklenir.
 *
 * Tek yol: gövde kurulumu (`showLiveStructures`) ve seçim (`markBodiesSelected`)
 * aynı fonksiyonu çağırır — panel/overlay kendi etiket kuralını yazmaz.
 *
 * @param {THREE.Group|null} group — `liveStructures` grubu
 * @param {Array} selectedBodies — seçili gövde nesneleri
 * @returns {{shown:number, denied:number}}
 */
export function syncStructureLabels(group, selectedBodies = []) {
  if (!group?.children) return { shown: 0, denied: 0 };
  const chosen = new Set((Array.isArray(selectedBodies) ? selectedBodies : []).filter(Boolean));
  const frameLike = group.userData?.labelFrame || null;
  let shown = 0;
  let denied = 0;
  for (const body of group.children) {
    const det = body?.userData?.structure;
    if (!det) continue;
    const wanted = chosen.has(body);
    const existing = structureLabelOf(body);
    if (!wanted) {
      if (existing) {
        body.remove(existing);
        disposeStructureLabel(existing);
      }
      continue;
    }
    if (existing) {
      shown += 1;
      continue;
    }
    if (addStructureLabel(body, det, frameLike, { selected: true })) shown += 1;
    else denied += 1;
  }
  group.userData.labelsShown = shown;
  group.userData.labelsNote = LABEL_POLICY_NOTE;
  return { shown, denied };
}

/** Analiz gövdeleri grubu (yoksa null). */
export function liveStructuresGroup(scene) {
  const host = liveSceneGroup(scene);
  return host?.getObjectByName?.(LIVE_STRUCTURES_NAME) || null;
}

/**
 * Analiz sonucunu sahneye koy: her tespit ÖLÇÜLEN ayak izi ve derinliğinde bir
 * gövdedir (`structureMeshes.buildStructureMesh` — HİBRİT'le AYNI gövde).
 *
 * Karar burada verilmez: hangi tespitin çizileceği `liveAnalysis`ten gelir
 * (aynı motor, aynı eşik). Tek ölçü kuralı: ayak izi esnetilmez, derinlik
 * ölçülmemişse tespit zaten `depthKnown=false` taşır ve gövde o derinliğe
 * konmaz — yerleşim `det.y`den okunur (uydurma derinlik yok).
 *
 * Gövde grubu canlı sahnenin İÇİNDEdir: sekmeden çıkışta `clearLiveScene`
 * hepsini birlikte kaldırır (yarım kalan gövdeler öteki dünyada görünmesin).
 *
 * ETİKET KURALI (`structureLabelPolicy`): gövde kurulurken HİÇ etiket
 * basılmaz; etiket yalnız SEÇİLİ ve 0,6 m'den büyük gövdeye, seçim anında
 * eklenir. Ölçüldü (gerçek kayıt, 34 metal): her gövdeye plaka basmak 34 m²
 * yazı üretiyordu (gövdeler 0,96 m²) ve harita okunmuyordu. Sözcük kararı
 * `objectSummary.objectSceneLabel`te, "basılsın mı" kararı politikada.
 *
 * @param {THREE.Scene} scene
 * @param {Array} detections — `structureTiers` çıktısı ({type,shape,x,y,z,widthM,lengthM,…})
 * @returns {{group:THREE.Group|null, bodies:number, labels:number}}
 */
/** Giriş adayı işaret rengi (amber) — yalnız ÖLÇÜLMÜŞ girişte çizilir. */
const ENTRANCE_MARKER_COLOR = 0xffd166;

export function showLiveStructures(scene, detections = [], { bodies = [] } = {}) {
  const host = liveSceneGroup(scene);
  if (!host) return { group: null, bodies: 0, labels: 0 };
  clearLiveStructures(scene);
  // Etiket ölçeği EKRANDAKİ çerçeveden: sabit metre yazılmaz.
  const labelFrame = host.userData?.liveFrame || null;
  const list = (Array.isArray(detections) ? detections : []).filter((d) => d && typeof d === "object");
  const group = new THREE.Group();
  group.name = LIVE_STRUCTURES_NAME;
  group.userData.votexLayer = "hybrid";
  list.forEach((det, index) => {
    // Renk TEK kuraldan: ölçülen kutupluluk varsa o (negatif MAVİ / pozitif
    // KIRMIZI), yoksa tür rengi (`detectionBodyColor`).
    const color = detectionBodyColor(det);
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: BODY_EMISSIVE,
      transparent: true,
      opacity: BODY_OPACITY,
    });
    const mesh = buildStructureMesh({
      shape: det.shape || "unknown",
      widthM: det.widthM ?? null,
      lengthM: det.lengthM ?? null,
      heightM: det.heightM ?? null,
      material,
      metalClass: det.metalClass ?? null,
      metalSpread: det.metalSpread ?? null,
      independent: det.independent === true,
      x0: det.x0,
      z0: det.z0,
      x1: det.x1,
      z1: det.z1,
    });
    mesh.name = `${LIVE_STRUCTURES_NAME}-${index + 1}`;
    mesh.position.set(Number(det.x) || 0, Number(det.y) || 0, Number(det.z) || 0);
    // Satır ↔ gövde bağı kaynak tespitle kurulur (kopya nesne değil).
    mesh.userData = { structure: det, live: true, highlighted: false };
    recordBaseStyle(mesh);
    group.add(mesh);
  });
  // BİRLEŞİK GÖVDELER (`structureMerge`): üyelerin toplamı DEĞİL, ÖLÇÜLEN
  // birleşim ayak izi çizilir; tür tekrar eden birimden okunmuş biçimdir.
  // Gövde daha saydam ve camgöbeği kenarlıdır: tek tespitlerle karışmaz.
  // GİRİŞ ADAYI yalnız ölçülmüşse işaretlenir (`entrance`), uydurma işaret yok.
  const mergedBodies = (Array.isArray(bodies) ? bodies : []).filter((body) => body && body.merged === true);
  mergedBodies.forEach((body, index) => {
    const color = detectionBodyColor({ type: "void", sign: -1 });
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: BODY_EMISSIVE * 0.6,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    });
    const mesh = buildStructureMesh({
      shape: body.shape || "unknown",
      widthM: body.widthM ?? null,
      lengthM: body.lengthM ?? null,
      heightM: null,
      material,
      x0: body.x0,
      z0: body.z0,
      x1: body.x1,
      z1: body.z1,
    });
    mesh.name = `${LIVE_STRUCTURES_NAME}-merged-${index + 1}`;
    mesh.position.set(Number(body.x) || 0, Number(body.y) || 0, Number(body.z) || 0);
    // Seçim kimliği ÜYENİN kendisidir: liste satırı tespit indeksiyle seçer
    // (`livePanel.applySelection`) — gövdeye ikinci bir kimlik şeması yazma.
    const firstMember = Array.isArray(body.members) ? detections[body.members[0]] : null;
    mesh.userData = { structure: firstMember ?? body, body, merged: true, live: true, highlighted: false };
    recordBaseStyle(mesh);
    group.add(mesh);
    if (body.entrance && Number.isFinite(Number(body.entrance.x))) {
      const markerMat = new THREE.MeshStandardMaterial({
        color: ENTRANCE_MARKER_COLOR,
        emissive: ENTRANCE_MARKER_COLOR,
        emissiveIntensity: 0.7,
      });
      const marker = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 8), markerMat);
      marker.name = `${LIVE_STRUCTURES_NAME}-entrance-${index + 1}`;
      marker.position.set(
        Number(body.entrance.x) || 0,
        Number(body.y) || 0,
        Number(body.entrance.z) || 0,
      );
      marker.userData = { entrance: body.entrance, merged: true, live: true };
      group.add(marker);
    }
  });
  // Etiket ölçeği grupta saklanır: seçim değişince etiket AYNI çerçeveyle kurulur.
  group.userData.labelFrame = labelFrame;
  host.add(group);
  // SEÇİM YOKKEN ETİKET YOK (operatör kuralı): 34 küçük metale 2,20 m'lik plaka
  // basmak haritayı kapatıyordu (ölçüldü: 34 m² yazı, 0,96 m² gövde). Seçim
  // gelince `markBodiesSelected` etiketi `structureLabelPolicy` ile ekler.
  syncStructureLabels(group, []);
  // Tarama huzmesi YAPININ BULUNDUĞU SINIRA kadar uzar (ızgara + şeffaf);
  // sınır en derin gövdeden okunur, tespit yoksa taban uzunluk kalır.
  const probe = host.getObjectByName(VIRTUAL_PROBE_NAME);
  if (probe) setProbeBeamDepth(probe, probeBeamDepthM(list));
  // YÜZEYDEN YAPIYA BAĞ ÇİZGİSİ + YÜZEY İŞARETİ: yalnız ÖLÇÜLMÜŞ derinlikli
  // tespitler için (uydurma çizgi yok). Ayrı grup: gövde sayısı/testler ve
  // seçim vurgusu değişmez, temizlik `clearLiveStructures`ta birlikte koşar.
  const leaders = buildStructureLeaders(list, { colorFor: detectionBodyColor });
  host.add(leaders);
  return { group, bodies: group.children.length, labels: group.userData.labelsShown || 0 };
}

/**
 * Gövdeleri seçili (vurgulu) yap — listede olmayanlar normal görünüme döner.
 *
 * Vurgu TEK yerde: parlama + saydamlık. Yeni bir "seçim" kuralı yazma; gövde
 * seçimi de tespit kimliğiyle yapılır (`userData.structure`). Çoklu seçim bu
 * fonksiyonun bir kopyasını doğurmaz: seçili GÖVDE KÜMESİ verilir.
 *
 * @returns {number} vurgulanan gövde sayısı
 */
function markBodiesSelected(scene, selectedBodies) {
  const group = liveStructuresGroup(scene);
  if (!group) return 0;
  const chosen = new Set((Array.isArray(selectedBodies) ? selectedBodies : []).filter(Boolean));
  let found = 0;
  for (const body of group.children) {
    const on = chosen.has(body);
    if (on) found += 1;
    // Gövde grup olabilir (tel kabuk + hale + çekirdek): vurgu TÜM parçalara
    // uygulanır, taban değerleri kayıttan okunur.
    eachMaterial(body, (mat) => {
      const baseOpacity = Number.isFinite(mat.userData?.liveBaseOpacity)
        ? mat.userData.liveBaseOpacity
        : mat.opacity;
      const baseEmissive = mat.userData?.liveBaseEmissiveIntensity;
      mat.opacity = on ? Math.min(1, Number(baseOpacity) + BODY_HIGHLIGHT_OPACITY) : baseOpacity;
      if (Number.isFinite(baseEmissive)) {
        mat.emissiveIntensity = on ? baseEmissive + BODY_HIGHLIGHT_EMISSIVE : baseEmissive;
      }
    });
    body.userData = { ...body.userData, highlighted: on };
  }
  group.userData.selected = group.children
    .map((body, index) => (chosen.has(body) ? index : -1))
    .filter((index) => index >= 0);
  // ETİKET SEÇİME BAĞLI: seçili olmayan gövdenin yazısı kalkar (kalabalık
  // üretmez), seçilinin yazısı `structureLabelPolicy` izin veriyorsa eklenir.
  syncStructureLabels(group, [...chosen]);
  return found;
}

/**
 * Analiz gövdesine odaklan: gövdeyi bul, vurgula ve kamera için çapa ver.
 *
 * Kamera hareketi BURADAN yapılmaz (sahne modülü state'e dokunmaz): çağıran
 * çapayı uygulamanın kendi uçuş kuralına verir (`viewer/labels.flyCameraTo` —
 * HİBRİT satır odaklanmasıyla AYNI yol).
 *
 * @param {THREE.Scene} scene
 * @param {Object} detection — `liveAnalysis`in ürettiği tespit (gövde userData'sındaki nesne)
 * @returns {{mesh:THREE.Object3D, position:THREE.Vector3, radiusM:number, index:number}|null}
 *   gövde yoksa `null` (uydurma odak yok)
 */
export function focusLiveStructure(scene, detection) {
  const group = liveStructuresGroup(scene);
  if (!group || !detection) return null;
  const index = group.children.findIndex((body) => body?.userData?.structure === detection);
  if (index < 0) return null;
  const mesh = group.children[index];
  markBodiesSelected(scene, [mesh]);
  const width = Number(detection.widthM);
  const length = Number(detection.lengthM);
  const span = Math.max(Number.isFinite(width) ? width : 0, Number.isFinite(length) ? length : 0);
  return {
    mesh,
    position: mesh.position.clone(),
    // Yarıçap ÖLÇÜLEN ayak izinden (kamera mesafesi bununla ölçeklenir).
    radiusM: Math.max(0.6, span / 2),
    index,
  };
}

/**
 * BİRDEN ÇOK analiz gövdesini birlikte vurgula ve kamera için TEK çapa ver.
 *
 * Kamera "seçilenlerin tamamı görünsün" kuralını uygular: çapa seçilen
 * gövdelerin ÖLÇÜLEN ayak izlerinden gelen sınır kutusunun merkezi, yarıçap da
 * bu kutunun yatay köşegeninin yarısıdır (kamera mesafesi `flyCameraTo`da bu
 * yarıçapla ölçeklenir). Ayak izinin DÖNDÜRMESİ bilinmediği için her gövde
 * kare kabul edilir — ölçü büyütülür, küçültülmez (hiçbir seçili gövde kadraj
 * dışında kalmasın).
 *
 * @param {THREE.Scene} scene
 * @param {Array<Object>} detections — `liveAnalysis` tespitleri (kimlikle eşleşir)
 * @returns {{meshes:Array, position:THREE.Vector3, radiusM:number, count:number}|null}
 */
export function focusLiveStructures(scene, detections) {
  const group = liveStructuresGroup(scene);
  const list = (Array.isArray(detections) ? detections : []).filter(Boolean);
  if (!group || list.length === 0) return null;
  const byStructure = new Map();
  for (const body of group.children) {
    const key = body?.userData?.structure;
    if (key && !byStructure.has(key)) byStructure.set(key, body);
  }
  const meshes = [];
  for (const detection of list) {
    const mesh = byStructure.get(detection);
    if (mesh && !meshes.includes(mesh)) meshes.push(mesh);
  }
  if (meshes.length === 0) return null;
  markBodiesSelected(scene, meshes);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let sumY = 0;
  for (const mesh of meshes) {
    const det = mesh.userData.structure || {};
    const width = Number(det.widthM);
    const length = Number(det.lengthM);
    const span = Math.max(Number.isFinite(width) ? width : 0, Number.isFinite(length) ? length : 0) / 2;
    const position = mesh.position;
    minX = Math.min(minX, position.x - span);
    maxX = Math.max(maxX, position.x + span);
    minZ = Math.min(minZ, position.z - span);
    maxZ = Math.max(maxZ, position.z + span);
    sumY += position.y;
  }
  return {
    meshes,
    position: new THREE.Vector3((minX + maxX) / 2, sumY / meshes.length, (minZ + maxZ) / 2),
    radiusM: Math.max(0.6, Math.hypot((maxX - minX) / 2, (maxZ - minZ) / 2)),
    count: meshes.length,
  };
}

/** Gövde vurgusunu temizle (grup yoksa `false`). */
export function clearLiveStructureFocus(scene) {
  if (!liveStructuresGroup(scene)) return false;
  markBodiesSelected(scene, []);
  return true;
}

/**
 * Analiz gövdelerini kaldır (yeni analiz / sahne temizliği).
 * @returns {boolean} kaldırılacak gövde var mıydı
 */
export function clearLiveStructures(scene) {
  const host = liveSceneGroup(scene);
  if (!host) return false;
  // Gövdeler VE onlara ait yüzey bağ çizgileri/işaretleri birlikte kalkar.
  let removed = false;
  for (const name of [LIVE_STRUCTURES_NAME, LIVE_LEADERS_NAME]) {
    const group = host.getObjectByName?.(name);
    if (!group) continue;
    host.remove(group);
    disposeObject(group);
    removed = true;
  }
  return removed;
}

/** Aday havuz grubunun adı (temizlik ve testler bunu arar). */
export const LIVE_POOL_NAME = "livePool";
/** Aday havuz çizgi rengi (camgöbeği — hibrit yeşil havuzla karışmaz). */
const POOL_EDGE_COLOR = 0x35d0ff;
/** Aday boşluk dolgusu: tür paletindeki void mavisi, düşük saydamlık. */
const POOL_FILL_COLOR = 0x1f5eff;
const POOL_FILL_OPACITY = 0.12;
/** Havuzun sahnedeki gösterim boyu (şematik — eksenler ham cihaz birimidir). */
const POOL_DISPLAY_M = 8;

/** Ham eksen aralığını sahne ölçüsüne vuran ölçek (0 = kutu kurulamaz). */
function poolDisplayScale(frame) {
  const sx = Math.abs(Number(frame.x1) - Number(frame.x0));
  const sy = Math.abs(Number(frame.y1) - Number(frame.y0));
  const span = Math.max(sx, sy);
  if (!Number.isFinite(span) || span <= 0) return 0;
  return POOL_DISPLAY_M / span;
}

/** Aday havuz grubu (yoksa null). */
export function livePoolGroup(scene) {
  const host = liveSceneGroup(scene);
  return host?.getObjectByName?.(LIVE_POOL_NAME) || null;
}

/**
 * Aday havuzu sahneye koy: ana kutu (ölçülen #12 × #10 aralığı) + içi mavi
 * aday boşluk dolgusu + ölçüm sırası pencerelerinden küçük havuz telleri.
 *
 * ŞEMATİKTİR: eksenler ham cihaz birimidir, metre değildir — künye bunu
 * `livePool.poolNoteText` ile söyler. Metal varsa mevcut analiz gövdeleri
 * (`showLiveStructures`) kırmızıyı zaten çizer; burası metal ÜRETMEZ.
 * Grup canlı sahnenin İÇİNDEDIR: `clearLiveScene` hepsini kaldırır.
 *
 * @param {THREE.Scene} scene
 * @param {object} frame — `poolFrameFromDeviceAxes` çıktısı
 * @param {Array} subs — `subPoolFrames` çıktısı
 * @returns {{group:THREE.Group|null, ok:boolean, subs:number}}
 */
export function showLivePool(scene, frame, subs = []) {
  const host = liveSceneGroup(scene);
  if (!host || !frame || frame.ok !== true) return { group: null, ok: false, subs: 0 };
  const s = poolDisplayScale(frame);
  if (!(s > 0)) return { group: null, ok: false, subs: 0 };
  clearLivePool(scene);
  const w = Math.max(Math.abs(Number(frame.x1) - Number(frame.x0)) * s, 0.05);
  const d = Math.max(Math.abs(Number(frame.y1) - Number(frame.y0)) * s, 0.05);
  const zSpan = Math.abs(Number(frame.z1) - Number(frame.z0));
  const h = Number.isFinite(zSpan) && zSpan > 0 ? Math.max(zSpan * s, 0.05) : 0.15;
  const group = new THREE.Group();
  group.name = LIVE_POOL_NAME;
  group.userData.votexLayer = "hybrid";
  group.userData.aday = true;
  const fill = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({
      color: POOL_FILL_COLOR, transparent: true, opacity: POOL_FILL_OPACITY, depthWrite: false,
    }),
  );
  fill.position.y = -h / 2;
  group.add(fill);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
    new THREE.LineBasicMaterial({ color: POOL_EDGE_COLOR, transparent: true, opacity: 0.8 }),
  );
  edges.position.y = -h / 2;
  group.add(edges);
  const ox = Math.min(Number(frame.x0), Number(frame.x1));
  const oy = Math.min(Number(frame.y0), Number(frame.y1));
  let subCount = 0;
  for (const sub of Array.isArray(subs) ? subs : []) {
    const sx0 = Number(sub?.x0);
    const sx1 = Number(sub?.x1);
    const sy0 = Number(sub?.y0);
    const sy1 = Number(sub?.y1);
    if (![sx0, sx1, sy0, sy1].every(Number.isFinite)) continue;
    const sw = Math.max(Math.abs(sx1 - sx0) * s, 0.02);
    const sd = Math.max(Math.abs(sy1 - sy0) * s, 0.02);
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(sw, h, sd)),
      new THREE.LineBasicMaterial({ color: POOL_EDGE_COLOR, transparent: true, opacity: 0.35 }),
    );
    wire.position.set(
      (Math.min(sx0, sx1) - ox) * s - w / 2 + sw / 2,
      -h / 2,
      (Math.min(sy0, sy1) - oy) * s - d / 2 + sd / 2,
    );
    group.add(wire);
    subCount += 1;
  }
  host.add(group);
  return { group, ok: true, subs: subCount };
}

/** Aday havuzu kaldır (yoksa `false`). */
export function clearLivePool(scene) {
  const host = liveSceneGroup(scene);
  const group = host?.getObjectByName?.(LIVE_POOL_NAME);
  if (!host || !group) return false;
  host.remove(group);
  disposeObject(group);
  return true;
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
  // AÇILIŞ YAN GÖRÜNÜM (operatör isteği): yükseliş SABİT — plan yalnız azimutu
  // seçer. Sabit yükselişte %75 hedefi bir ölçüt değildir (o açıda ulaşılamaz);
  // sabitlenmiş harita yönü AYNEN korunur (harita kayıtlar arasında dönmez) ve
  // ölçülen doluluk satırda yazılır (`viewFit.planDirectionFor`).
  elevationDeg: SIDE_VIEW_ELEVATION_DEG,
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
  // Panel bu sinyalle çizim modunu kapatır (yörünge kilidi sekmeden çıkarken
  // asılı kalmasın) — sahne kaldırmayı bilen TEK yer burasıdır.
  // Başsız testte `document`/`CustomEvent` kısmi taklit edilir: sinyal yoksa
  // sahne kaldırma yine tamamdır (bildirim, temizliğin önkoşulu değil).
  if (
    typeof document !== "undefined"
    && typeof document.dispatchEvent === "function"
    && typeof CustomEvent === "function"
  ) {
    document.dispatchEvent(new CustomEvent("votex:live-scene-cleared"));
  }
  return true;
}
