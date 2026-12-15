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
  createLowFieldOverlay,
  createMagneticSurface,
  robustDisplayRange,
} from "../hybrid/gridRender.js";
import { STRUCTURE_COLORS, buildStructureMesh, detectionBodyColor } from "../hybrid/structureMeshes.js";
import { makeAssembledBody } from "../viewer/builders/assembled.js";
import { objectSceneLabel } from "../hybrid/objectSummary.js";
import { makeTextSprite } from "../hybrid/targetMarks.js";
import { SENSOR_RAY_NAME, sensorRayModel } from "./sensorRay.js";
import { normaliseFrame } from "../hybrid/frameScale.js";
import { WORLD_HYBRID } from "../app/worldLayers.js";
import { applyFramingRange, contentFraming, PLAN_MIN_ELEVATION_DEG, PLAN_TARGET_FILL, VIEW_DIRECTION } from "../hybrid/viewFit.js";
import { SIDE_VIEW_ELEVATION_DEG } from "./liveViewAngle.js";
import { radarDiskRadiusM } from "./liveRadarFocus.js";
import { buildDirectionArrow } from "../viewer/directionArrow.js";
import { LABEL_POLICY_NOTE, structureLabelPolicy } from "./structureLabelPolicy.js";
import { LEDGER_RETRACT_PASSES } from "./liveDetectionLedger.js";
import {
  VIRTUAL_PROBE_NAME,
  RADAR_DISK_NAME,
  PROBE_VIEW_MODES,
  createVirtualProbeGroup,
  updateVirtualProbe,
  PROBE_HOLD_HEIGHT_M,
  RADAR_DISK_LIFT_M,
  createRadarDiskGroup,
  updateRadarSweep,
  clearRadarDisk,
  probeBeamDepthM,
  setProbeBeamDepth,
} from "./probeRadarView.js";
import { LIVE_LEADERS_NAME, buildStructureLeaders } from "./structureLeader.js";
// 3B BİNA AYAK İZİ PLANI: ölçülen kutulardan duvar/köşe/kılavuz. Geometri
// `buildingCorners`ta; burada yalnız sahneye kurulur ve temizlenir.
import { planBuildingOutline, structureFootprintRects } from "./buildingCorners.js";
import {
  LIVE_BUILDING_OUTLINE_NAME,
  LIVE_STEP_GRID_OUTLINE_NAME,
  buildBuildingOutlineGroup,
  buildingOutlineSceneText,
  outlineSceneSpots,
} from "./liveBuildingOutline.js";
// ADIM IZGARASI YOLU PLANI: ikinci çıktı (aynı kaydın tarama sırası ölçümü).
import { STEP_GRID_PLAN_LABEL } from "./liveStepGridPlan.js";
import { depthCueFor, depthRangeOf } from "./liveDepthCue.js";
import { sortByFootprintDesc } from "../hybrid/objectSizeOrder.js";

export { VIRTUAL_PROBE_NAME, RADAR_DISK_NAME, PROBE_VIEW_MODES };

/** Sahne grubunun adı (temizlik ve testler bunu arar). */
export const LIVE_SCENE_NAME = "liveScene";
/**
 * ARAÇ ETİKETİ (2026-12-12): sanal prob + radar diskinin TESPİT olmadığını
 * sahnede yazar. Operatör silindiri yapı sanıyordu.
 */
export const PROBE_ROLE_LABEL_NAME = "probeRoleLabel";
export const PROBE_ROLE_LABEL_TEXT = "PROB · RADAR";
/** Manyetik yüzeyin adı. */
export const LIVE_SURFACE_NAME = "liveMagneticSurface";
/** Radar kipinde görünen mavi düşük-alan (boşluk) katmanının adı. */
export const LIVE_LOW_FIELD_NAME = "liveLowFieldOverlay";
/** bx/by/bz vektör değişiminden çıkan boşluk KENARI çizgileri. */
export const LIVE_VECTOR_EDGES_NAME = "liveVectorEdges";
export const LIVE_VECTOR_GAPS_NAME = "liveVectorGaps";
/** Güncel konum işaretinin adı. */
export const LIVE_LAST_MARK_NAME = "liveLastPoint";
/**
 * CİHAZ etiketi: son ölçüm işareti (sarı top) etiketsizdi; operatör "hangi
 * nokta cihaz?" sorusunu 3B'de okuyamıyordu. Etiket topun ÜSTÜNDE durur.
 */
export const LIVE_DEVICE_LABEL = "CİHAZ";
/** Analiz gövdelerinin grubu (🔎 Analiz'in çıktısı). */
export const LIVE_STRUCTURES_NAME = "liveStructures";
/** "Üzerine inşa" hayalet önerilerinin grubu — tespit gövdesi DEĞİLDİR. */
export const LIVE_BUILDUP_NAME = "liveBuildUp";
/** Ölçülen alanın sınır çizgisi (radar kipinde mekân referansı). */
export const FRAME_OUTLINE_NAME = "liveFrameOutline";
export const SURVEY_BOX_NAME = "liveSurveyBox";
const SURVEY_CORNER_LABEL_GROUP_NAME = "liveSurveyCornerLabels";
const FRAME_OUTLINE_COLOR = 0x38e8a0;
const FRAME_OUTLINE_LIFT_M = 0.01;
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
/** Birleşik gövde çerçevesi: tek tespitlerin arasında kaybolmasın. */
const MERGED_EDGE_COLOR = 0x1f5eff;
const MERGED_BODY_OPACITY = 0.4;
/** Üye sayısı arttıkça birleşik gövde belirginleşir (2 → 0, 6+ → 1). */
function mergedEmphasis(memberCount) {
  const count = Math.max(1, Math.floor(Number(memberCount) || 1));
  return Math.max(0, Math.min(1, (count - 1) / 4));
}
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

/**
 * Materyalin GPU KAYNAĞINI bırak — GÖLGELENDİRİCİ PROGRAMI YAŞATARAK.
 *
 * `material.dispose()` ÇAĞRILMAZ: three programı `usedTimes` 0'a inince siler
 * ve canlı sahne her girişte/analiz turunda yeniden kurulduğu için programlar
 * her seferinde yeniden derleniyordu — ÖLÇÜLDÜ: sıcak girişte tek kare
 * 781–1 047 ms (LoAF blocking 762–1 031 ms), 11 yeni program; materyal elde
 * tutulunca aynı giriş 67 ms ve 0 yeni program. Doku (`map`) bırakılır:
 * etiket tuvalleri oturum boyunca GPU belleğinde birikmesin.
 *
 * TEK KURAL: `disposeObject` de `disposeStructureLabel` de buradan geçer —
 * ikinci bir bırakma yolu (ya da doğrudan `material.dispose()`) YAZMA.
 */
function releaseMaterialTexture(material) {
  if (!material) return;
  material.map?.dispose?.();
}

function disposeObject(object) {
  if (!object) return;
  object.traverse?.((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    const materials = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of materials) {
      // Doku bırakılır, materyal (dolayısıyla gölgelendirici programı) YAŞAR.
      // Gerekçe ve ölçüm `releaseMaterialTexture` başlığında.
      releaseMaterialTexture(mat);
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
  // CİHAZ yazısı (3B): tuval yoksa (başsız koşum) top yine çizilir, etiket atlanır.
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    try {
      const label = makeTextSprite(LIVE_DEVICE_LABEL, { color: "#ffd23f", heightM: 0.5 });
      if (label) {
        label.name = `${LIVE_LAST_MARK_NAME}Label`;
        label.position.set(0, MARK_RADIUS_M + 0.3, 0);
        group.add(label);
      }
    } catch {
      // 2B bağlam yok — etiket çizilemedi; işaret yine görünür.
    }
  }
  group.visible = false;
  return group;
}

/**
 * ÖLÇÜLEN ALANIN SINIRI (radar kipinde tek mekân referansı).
 *
 * Radar kipinde zemin plakası gizlenir; sınır çizgisi kalınca operatör
 * gövde kümelerinin hangi alana ait olduğunu ve kendi konumunu okuyabilir.
 * Çizgi zeminin 1 cm üstünde ve `depthWrite:false` — z-fighting yok.
 */
function makeFrameOutline(frameLike) {
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const hx = widthM / 2;
  const hz = lengthM / 2;
  const y = FRAME_OUTLINE_LIFT_M;
  const points = [
    new THREE.Vector3(-hx, y, -hz),
    new THREE.Vector3(hx, y, -hz),
    new THREE.Vector3(hx, y, hz),
    new THREE.Vector3(-hx, y, hz),
  ];
  const line = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({
      color: FRAME_OUTLINE_COLOR,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  line.name = FRAME_OUTLINE_NAME;
  // `fitExclude`: kadraj ölçümünün GİRDİSİ değildir (süs çizgisi). Alanı
  // zaten zemin plakası tarif ediyor; çizgi ölçüye girerse doluluk sayısı
  // veriden değil süs çizgisinden türer (0.4.548 ölçümü: 2 test düştü).
  line.userData = { votexLayer: "hybrid", live: true, fitExclude: true };
  return line;
}

/**
 * Anket kutusu çizgisi (4 nokta ile tanımlanan tarama alanı). `box` metre
 * cinsindedir; hücre uzayına (`(m − origin)/frame`, `markCell` ile AYNI kural)
 * çevrilip `cellToScenePoint` ile sahneye konur. Geçersizse `null`.
 */
function makeSurveyBoxOutline(box, frameLike, origin) {
  if (!box || !origin) return null;
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const corners = [
    [box.minX, box.minY],
    [box.maxX, box.minY],
    [box.maxX, box.maxY],
    [box.minX, box.maxY],
  ].map(([mx, my]) => {
    const cell = {
      x: (mx - origin.x) / widthM,
      y: (my - origin.y) / lengthM,
    };
    return cellToScenePoint(cell, { widthM, lengthM });
  });
  if (corners.some((p) => !p)) return null;
  const y = FRAME_OUTLINE_LIFT_M * 2;
  const points = corners.map((p) => new THREE.Vector3(p.x, y, p.z));
  const line = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({
      color: FRAME_OUTLINE_COLOR,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  line.name = SURVEY_BOX_NAME;
  line.userData = { votexLayer: "hybrid", live: true, fitExclude: true };
  return line;
}

/**
 * Anket köşe etiketleri ("1"–"4"). `corners` = [{index,x,y}] (metre); kutu ile
 * AYNI kökene/çerçeveye çevrilir. Geçersiz ya da eksikse `null`.
 */
function makeSurveyCornerLabels(corners, frameLike, origin) {
  if (!Array.isArray(corners) || corners.length === 0 || !origin) return null;
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const group = new THREE.Group();
  group.name = SURVEY_CORNER_LABEL_GROUP_NAME;
  group.userData = { votexLayer: "hybrid", live: true, fitExclude: true };
  for (const corner of corners) {
    const x = Number(corner?.x);
    const y = Number(corner?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const p = cellToScenePoint(
      { x: (x - origin.x) / widthM, y: (y - origin.y) / lengthM },
      { widthM, lengthM },
    );
    if (!p) continue;
    const sprite = makeTextSprite(String(corner.index), {
      color: FRAME_OUTLINE_COLOR,
      heightM: 0.45,
    });
    if (!sprite) continue;
    sprite.position.set(p.x, FRAME_OUTLINE_LIFT_M * 2 + 0.6, p.z);
    group.add(sprite);
  }
  return group.children.length > 0 ? group : null;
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
  edgeSegments = [],
  // bx/by/bz ile birleşen boşluk grupları (`vectorEdgeGaps`): her grup mavi
  // dış çerçeve olarak çizilir. Boşsa footprint birleşimi (fallback) aynen kalır.
  vectorGaps = [],
  facing = null,
  // null = klasik ızgara modu (mevcut testler için geriye dönük uyumluluk);
  // PROBE_VIEW_MODES.PROBE_RADAR = sanal prob + zemin radar (panel geçirir).
  viewMode = null,
  probeOrientation = null,
  // Anket kutusu (metre, minX/minY/maxX/maxY) ve ızgara kökeni (`stats.origin`).
  // Null ise kutu çizgisi kaldırılır.
  box = null,
  origin = null,
  // Anket köşe noktaları ([{index,x,y}] metre): sahnede "1"–"4" etiketi.
  corners = null,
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
    group.add(makeFrameOutline(resolved));
    group.add(makeLastMark());
    scene.add(group);
  }

  // CİHAZ KONUMU TEK KAYNAK: sarı top, sanal prob ve radar diski AYNI ölçüm
  // noktasına oturur (`lastCell` → `cellToScenePoint`, yüzeyle aynı çevrim).
  const markY3D = Number(markY) || 0;
  const markPoint = Number.isFinite(Number(lastCell?.x)) && Number.isFinite(Number(lastCell?.y))
    ? cellToScenePoint({ x: Number(lastCell.x), y: Number(lastCell.y) }, resolved)
    : null;

  // 1. Sanal 3B Prob ve Zemin Radar Diski yönetimi (Prob & Radar Modu)
  let probe = group.getObjectByName(VIRTUAL_PROBE_NAME);
  let radar = group.getObjectByName(RADAR_DISK_NAME);

  if (isRadarMode) {
    if (!probe) {
      probe = createVirtualProbeGroup();
      group.add(probe);
    }
    probe.visible = true;

    // Yarıçap TEK kuraldan (`liveRadarFocus.radarDiskRadiusM`): hedef-kilit
    // kadraj ölçümü de aynı sayıyı okur, ikinci bir tavan yazılmaz.
    const radiusM = radarDiskRadiusM(resolved);
    // ÇERÇEVE DEĞİŞTİYSE DİSK DE DEĞİŞİR: kilit kurulunca/bırakılınca alan
    // büyür/küçülür; disk eski yarıçapta kalırsa radar başka alanı gösterir.
    if (radar && Number(radar.userData?.radiusM) !== radiusM) {
      group.remove(radar);
      disposeObject(radar);
      radar = null;
    }
    if (!radar) {
      radar = createRadarDiskGroup({ radiusM });
      group.add(radar);
    }
    radar.visible = true;

    // CİHAZ TEK TEMSİL (operatör: "2 ayrı cihaz gösterimi var — gerçek cihaz
    // nerede?"): prob ve radar diski çerçeve kökenine (0,0) çivilenmişti; veri
    // nereye gitse model aynı yerde — haritanın solunda — kalıyordu. Artık
    // ikisi de ÖLÇÜLEN son noktaya oturur; ölçüm noktası yoksa köken korunur
    // (uydurma konum yazılmaz).
    const deviceAt = markPoint || { x: 0, z: 0 };
    probe.position.set(deviceAt.x, markY3D + PROBE_HOLD_HEIGHT_M, deviceAt.z);
    radar.position.set(deviceAt.x, markY3D + RADAR_DISK_LIFT_M, deviceAt.z);
    // TESPİT ↔ ARAÇ AYRIMI (2026-12-12): operatör sahne silindirini tespit
    // sandı. Prob/radar ARAÇTIR: ikisi de `role:"probe"` taşır ve tek bir
    // "PROB · RADAR" etiketi görünür (tespit gövdesi etiketi tür/biçim yazar).
    probe.userData = { ...(probe.userData || {}), role: "probe", instrument: true };
    radar.userData = { ...(radar.userData || {}), role: "radar", instrument: true };
    if (!probe.getObjectByName(PROBE_ROLE_LABEL_NAME)) {
      // Tuval yoksa (başsız koşum) etiket atlanır — prob yine çizilir.
      try {
        const label = makeTextSprite(PROBE_ROLE_LABEL_TEXT, { color: "#7ec8e8", heightM: 0.45 });
        if (label) {
          label.name = PROBE_ROLE_LABEL_NAME;
          label.position.set(0, 1.05, 0);
          probe.add(label);
        }
      } catch {
        // etiket üretilemedi: sahne ve ölçümler etkilenmez
      }
    }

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
    const oldOutline = group.getObjectByName(FRAME_OUTLINE_NAME);
    if (oldOutline) {
      group.remove(oldOutline);
      disposeObject(oldOutline);
    }
    group.add(makeFrameOutline(resolved));
    group.add(makeGroundPlane(resolved));
    group.userData.liveFrame = { widthM: resolved.widthM, lengthM: resolved.lengthM };
  }
  const groundMesh = group.getObjectByName("liveGround");
  if (groundMesh) {
    groundMesh.visible = !isRadarMode;
  }

  // Anket kutusu: her turda yeniden kurulur (kutu ve köken değişebilir).
  const oldBox = group.getObjectByName(SURVEY_BOX_NAME);
  if (oldBox) {
    group.remove(oldBox);
    disposeObject(oldBox);
  }
  const boxLine = makeSurveyBoxOutline(box, resolved, origin);
  if (boxLine) group.add(boxLine);
  const oldCorners = group.getObjectByName(SURVEY_CORNER_LABEL_GROUP_NAME);
  if (oldCorners) {
    group.remove(oldCorners);
    disposeObject(oldCorners);
  }
  const cornerLabels = makeSurveyCornerLabels(corners, resolved, origin);
  if (cornerLabels) group.add(cornerLabels);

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
  // RADAR KİPİ: manyetik yüzey kurulmaz, ama ÖLÇÜLEN DÜŞÜK ALAN (boşluk)
  // mavi kalmalıdır — operatör "boşluk çizilmiyor" diyordu. Ayrı katman
  // yalnız eşiğin altındaki hücreleri kaplar; eşik/renk yüzeyle AYNI
  // kaynaktan (`liveSurface.lowField` + `LOW_FIELD_RGB`) gelir.
  const oldLowField = group.getObjectByName(LIVE_LOW_FIELD_NAME);
  if (oldLowField) {
    group.remove(oldLowField);
    disposeObject(oldLowField);
  }
  if (isRadarMode && list.length > 0) {
    const lowField = createLowFieldOverlay(list, resolved, res, {
      lowThreshold,
      lowColor,
    });
    if (lowField) {
      lowField.name = LIVE_LOW_FIELD_NAME;
      group.add(lowField);
    }
  }

  // BOŞLUK KENARI: düşük |B| değil, bx/by/bz vektörünün komşu hücreler arası
  // değişiminden gelen kesim çizgileri. Segmentler hücre uzayındadır (0..1);
  // çerçeveyle metreye çevrilir. Vektör yoksa dizi boştur → katman kurulmaz.
  const oldEdges = group.getObjectByName(LIVE_VECTOR_EDGES_NAME);
  if (oldEdges) {
    group.remove(oldEdges);
    disposeObject(oldEdges);
  }
  if (Array.isArray(edgeSegments) && edgeSegments.length > 0) {
    const points = [];
    for (const segment of edgeSegments) {
      const x1 = Number(segment?.x1);
      const y1 = Number(segment?.y1);
      const x2 = Number(segment?.x2);
      const y2 = Number(segment?.y2);
      if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
      points.push(
        new THREE.Vector3((x1 - 0.5) * resolved.widthM, 0.035, (y1 - 0.5) * resolved.lengthM),
        new THREE.Vector3((x2 - 0.5) * resolved.widthM, 0.035, (y2 - 0.5) * resolved.lengthM),
      );
    }
    if (points.length > 0) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineBasicMaterial({
        color: 0x1f5eff,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        // KENAR KATMANI YÜZEYİN ÜSTÜNDE: manyetik yüzeyin tepe noktaları
        // 0,035 m'lik düz çizgiyi gölgeliyordu (katman sırası). Derinlik testi
        // kapalı + yüksek renderOrder → kenar her zaman görünür.
        depthTest: false,
      });
      const lines = new THREE.LineSegments(geometry, material);
      lines.name = LIVE_VECTOR_EDGES_NAME;
      lines.renderOrder = 12;
      lines.userData = { votexLayer: "hybrid", live: true, voidEdges: true };
      group.add(lines);
    }
  }

  // VEKTÖR BOŞLUK GRUPLARI: her grup (x, z merkez; widthM × lengthM) bir mavi
  // dikdörtgen. Sahne uzayı merkezli olduğu için x − W/2, z − L/2 (kenarlarla aynı).
  // Kutular gövde çizimine de verilir: içinde kalan footprint birleşimi çerçevesi
  // çizilmez (yalnız vektör grubu gösterilir).
  const oldGaps = group.getObjectByName(LIVE_VECTOR_GAPS_NAME);
  if (oldGaps) {
    group.remove(oldGaps);
    disposeObject(oldGaps);
  }
  const gapBoxes = [];
  for (const gap of Array.isArray(vectorGaps) ? vectorGaps : []) {
    const gx = Number(gap?.x);
    const gz = Number(gap?.z);
    const w = Number(gap?.widthM);
    const l = Number(gap?.lengthM);
    if (![gx, gz, w, l].every(Number.isFinite) || !(w > 0) || !(l > 0)) continue;
    gapBoxes.push({
      ridge: gap?.kind === "ridge",
      x0: gx - resolved.widthM / 2 - w / 2,
      x1: gx - resolved.widthM / 2 + w / 2,
      z0: gz - resolved.lengthM / 2 - l / 2,
      z1: gz - resolved.lengthM / 2 + l / 2,
    });
  }
  if (gapBoxes.length > 0) {
    const gapGroup = new THREE.Group();
    gapGroup.name = LIVE_VECTOR_GAPS_NAME;
    gapGroup.userData = { votexLayer: "hybrid", live: true, vectorGaps: true };
    for (const box of gapBoxes) {
      const width = box.x1 - box.x0;
      const length = box.z1 - box.z0;
      // Boşluk mavi; artı yapı (örgü/duvar izi, `diffVoid` ridges) turuncu.
      const tint = box.ridge ? 0xff8a1f : 0x1f5eff;
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(width, length),
        new THREE.MeshBasicMaterial({
          color: tint,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      plane.rotation.x = -Math.PI / 2;
      plane.position.set((box.x0 + box.x1) / 2, 0.03, (box.z0 + box.z1) / 2);
      plane.renderOrder = 11;
      const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(plane.geometry),
        new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.95, depthTest: false }),
      );
      outline.rotation.x = -Math.PI / 2;
      outline.position.copy(plane.position);
      outline.position.y = 0.035;
      outline.renderOrder = 12;
      gapGroup.add(plane, outline);
    }
    group.add(gapGroup);
  }
  group.userData.vectorGapBoxes = gapBoxes;
  const mark = group.getObjectByName(LIVE_LAST_MARK_NAME);
  if (mark) {
    // Radar kipinde de görünür: son ölçüm noktası operatörün KONUMUDUR;
    // gizlenince "bana göre nerede" sorusunun ekranda cevabı kalmıyordu.
    if (markPoint) {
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
 * İSTİKAMET SATIRI — iğne çizilemediyse SEBEBİ (tek metin kaynağı).
 *
 * Sarı top KONUM işaretidir (`LIVE_LAST_MARK_NAME`): "son ölçüm noktası".
 * Cihazın BAKTIĞI yön ayrı iğnedir; iğne kanıt yetmediği için çizilmediğinde
 * sebep ekranda yazılmazsa operatör topu "baktığı yer" sanıyor (ölçüldü:
 * 0.4.667'de sahadaki okuma buydu). Sebep cümlesi kararı veren modülden
 * (`heading` / `directionIndicator`) gelir; burada yalnız çerçeve kurulur.
 *
 * @param {{shown?:boolean, note?:string|null}|null} state — `liveFacingState`
 * @returns {string} — iğne çizildiyse BOŞ dize (açı zaten okun üzerinde yazar)
 */
export function facingStatusText(state) {
  if (!state || state.shown === true) return "";
  const note = String(state.note ?? "").trim();
  if (!note) return "";
  // "Ölçülemedi" demek pusulasız cihazda arıza imasıydı; cümle ne olduğunu
  // söyler (iğne yok) ve sebebi kararı veren modülden alır.
  return `baktığı yön gösterilmedi — ${note}`;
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

/** Etiket sprite'ının DOKUSUNU bırak — materyali bırakma (tek kural: `releaseMaterialTexture`). */
function disposeStructureLabel(sprite) {
  if (!sprite) return;
  const materials = Array.isArray(sprite.material) ? sprite.material : [sprite.material];
  for (const mat of materials) {
    if (!mat) continue;
    releaseMaterialTexture(mat);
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

/** Sensör ucu → hedef ışınının rengi (prob/radar paletiyle aynı amber). */
const SENSOR_RAY_COLOR = 0xffd23f;

/**
 * Sanal probun SENSÖR UCU (sahne metre) — ışının başlangıcı.
 *
 * Uç, probun LED gövdesidir (`probeRadarView.createVirtualProbeGroup` →
 * "probeLed" sensör ucu). Prob sahnede yoksa (ızgara kipi) `null` döner —
 * uydurma uç yazılmaz. Konum İKİNCİ kez hesaplanmaz: sahne matrisi okunur.
 *
 * @param {THREE.Scene} scene
 * @returns {{x:number, y:number, z:number}|null}
 */
export function liveSensorTipM(scene) {
  const host = liveSceneGroup(scene);
  const probe = host?.getObjectByName?.(VIRTUAL_PROBE_NAME) || null;
  const led = probe?.getObjectByName?.("probeLed") || null;
  if (!led) return null;
  probe.updateWorldMatrix?.(true, false);
  const point = new THREE.Vector3();
  led.getWorldPosition(point);
  return { x: point.x, y: point.y, z: point.z };
}

/**
 * Seçili tespitin SAHNEDEKİ gövde konumu — ışının hedefi.
 *
 * Gövde konumu `showLiveStructures`ın kurduğu mesh'tir (konum orada TEK
 * yerde yazılır); burada ikinci bir yerleştirme kuralı YOK. Birleşik gövde
 * seçili üyeyi taşıyorsa (üye indeksi `body.members`te) o gövde okunur.
 *
 * @param {THREE.Scene} scene
 * @param {Object} detection — `liveAnalysis`in ürettiği tespit
 * @param {{index?:number|null}} [options] — tespitin `detections` indeksi
 * @returns {THREE.Vector3|null} gövde sahnede yoksa `null`
 */
export function liveStructureBodyPosition(scene, detection, { index = null } = {}) {
  const group = liveStructuresGroup(scene);
  if (!group || !detection) return null;
  const body = group.children.find((child) => (
    child?.userData?.structure === detection
    || (Number.isInteger(index) && Array.isArray(child?.userData?.body?.members)
      && child.userData.body.members.includes(index))
  )) || null;
  return body ? body.position.clone() : null;
}

/**
 * Sensör ucu → seçili hedef IŞINI (kesikli çizgi + metre etiketi).
 *
 * Uzaklık TEK yerden (`sensorRay.sensorRayModel`) gelir; etiket metni de
 * oradandır — sahne ikinci bir mesafe/biçim kuralı yazmaz. Uçlardan biri
 * ölçülmediyse ışın ÇİZİLMEZ (`ok:false` + sebep döner, hayalet çizgi yok).
 *
 * @param {THREE.Scene} scene
 * @param {{probe?:object|null, target?:object|null}} [input]
 * @returns {{ok:boolean, lengthM:number|null, text:string, reason:string|null}}
 */
export function showSensorRay(scene, { probe = null, target = null } = {}) {
  const host = liveSceneGroup(scene);
  if (!host) {
    return { ok: false, from: null, to: null, lengthM: null, word: null, text: "", reason: "canlı sahne yok" };
  }
  clearSensorRay(scene);
  const model = sensorRayModel({ probe, target });
  if (model.ok !== true) return model;
  const group = new THREE.Group();
  group.name = SENSOR_RAY_NAME;
  // Metin de grupta taşınır: saha teşhisi (`liveSensorRay`) etiketi tuvalden
  // okumak zorunda kalmasın (başsız/ölçüm yolu aynı metni görür).
  group.userData = { votexLayer: "hybrid", sensorRay: true, lengthM: model.lengthM, text: model.text };
  const from = new THREE.Vector3(model.from.x, model.from.y, model.from.z);
  const to = new THREE.Vector3(model.to.x, model.to.y, model.to.z);
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([from, to]),
    new THREE.LineDashedMaterial({
      color: SENSOR_RAY_COLOR,
      dashSize: 0.12,
      gapSize: 0.08,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  line.name = `${SENSOR_RAY_NAME}-line`;
  line.computeLineDistances();
  group.add(line);
  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 12, 10),
    new THREE.MeshBasicMaterial({ color: SENSOR_RAY_COLOR }),
  );
  tip.name = `${SENSOR_RAY_NAME}-tip`;
  tip.position.copy(to);
  group.add(tip);
  try {
    const label = makeTextSprite(model.text, { color: "#ffd23f", heightM: 0.26 });
    if (label) {
      label.name = `${SENSOR_RAY_NAME}-label`;
      label.position.set(
        (from.x + to.x) / 2,
        (from.y + to.y) / 2 + 0.16,
        (from.z + to.z) / 2,
      );
      group.add(label);
    }
  } catch {
    // Tuval yoksa (başsız) ışın yine çizilir; metin `lengthM`de taşınır.
  }
  host.add(group);
  return model;
}

/** Sensör ucu ışınını kaldır (seçim bırakıldı / yeni tur / sahne temizliği). */
export function clearSensorRay(scene) {
  const host = liveSceneGroup(scene);
  const group = host?.getObjectByName?.(SENSOR_RAY_NAME) || null;
  if (!host || !group) return false;
  host.remove(group);
  disposeObject(group);
  return true;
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

/** 3B plan grubu (yoksa null). */
export function liveBuildingOutlineGroup(scene) {
  return liveSceneGroup(scene)?.getObjectByName?.(LIVE_BUILDING_OUTLINE_NAME) || null;
}

/**
 * 3B BİNA AYAK İZİ PLANINI ÇİZ — ölçülen tespitlerden duvar + köşe + kılavuz.
 *
 * Çizim 2B haritanın planıyla AYNI geometriden gelir (`buildingCorners`), ama
 * 3B ekranda görünür: operatörün baktığı yer orası. Saha metre → sahne metre
 * çevrimi `liveBuildingOutline.outlineSceneSpots`ta tek yerde yazılır.
 *
 * Çizilemeyen durumlar SEBEBİYLE döner: sahne yok · çerçeve yok · ölçülen
 * ayak izi yok · halka kapanmadı. Boş sahaya duvar uydurulmaz.
 *
 * @param {THREE.Scene} scene
 * @param {Array} detections — `scanX/scanY/widthM/lengthM/type` taşıyan tespitler
 * @param {{frame?:object|null, origin?:{x:number,y:number}|null,
 *   gridRes?:number|null}} [options]
 * @returns {{group:THREE.Group|null, ok:boolean, text:string, reason:string|null}}
 */
export function showBuildingOutline(scene, detections = [], {
  frame = null,
  origin = null,
  gridRes = null,
  // YAPI KAYNAĞI: montaj bileşenleri + birleşik gövdeler (2B haritayla AYNI).
  bodies = [],
  assembly = null,
} = {}) {
  const host = liveSceneGroup(scene);
  if (!host) return { group: null, ok: false, text: "", reason: "canlı sahne yok" };
  clearBuildingOutline(scene);
  const frameLike = frame ?? host.userData?.liveFrame ?? null;
  const widthM = Number(frameLike?.widthM);
  const lengthM = Number(frameLike?.lengthM);
  if (!(widthM > 0) || !(lengthM > 0)) {
    return { group: null, ok: false, text: "", reason: "çizilen çerçeve yok" };
  }
  const res = Number(gridRes);
  // Hücre adımı 2B haritanın KENDİ formülünden (`planMapModel`) — ikinci kural yok.
  const cellM = res > 0 ? (widthM + lengthM) / 2 / res : null;
  const structure = structureFootprintRects({ bodies, assembly, frame: frameLike, origin });
  const outline = planBuildingOutline(detections, {
    cellM,
    rects: structure.rects,
    source: structure.source,
  });
  const text = buildingOutlineSceneText(outline);
  const spots = outlineSceneSpots(outline, { frame: frameLike, origin });
  const group = buildBuildingOutlineGroup(spots, { text });
  if (!group) {
    return { group: null, ok: false, text, reason: outline.note || "sahada çizim yeri yok" };
  }
  host.add(group);
  return { group, ok: true, text, reason: null };
}

/** 3B plan grubunu kaldır (yeni analiz / sahne temizliği). */
export function clearBuildingOutline(scene) {
  const host = liveSceneGroup(scene);
  const group = host?.getObjectByName?.(LIVE_BUILDING_OUTLINE_NAME) || null;
  if (!host || !group) return false;
  host.remove(group);
  disposeObject(group);
  return true;
}

/** İkinci plan (adım ızgarası yolu) grubu — yoksa null. */
export function liveStepGridOutlineGroup(scene) {
  return liveSceneGroup(scene)?.getObjectByName?.(LIVE_STEP_GRID_OUTLINE_NAME) || null;
}

/**
 * İKİNCİ PLANI 3B SAHNEYE ÇİZ — adım ızgarası yolunun ürettiği ayak izi.
 *
 * Neden ayrı çizim: aynı kaydın iki nokta kümesi iki farklı plan veriyor
 * (konum yolu küçük halka, adım ızgarası koridor). İkisi BİRLİKTE görününce
 * fark, ekranda ölçülebilir hâle gelir. Geometri `liveStepGridPlan`tan gelir;
 * burada yalnız sahne çevrimi ve turuncu biçim vardır (ikinci kural yok).
 *
 * @param {THREE.Scene} scene
 * @param {{ok?:boolean, outline?:object|null, frame?:object|null,
 *   origin?:{x:number,y:number}|null, text?:string, note?:string}} plan
 * @returns {{group:THREE.Group|null, ok:boolean, reason:string|null}}
 */
export function showStepGridOutline(scene, plan = null) {
  const host = liveSceneGroup(scene);
  if (!host) return { group: null, ok: false, reason: "canlı sahne yok" };
  clearStepGridOutline(scene);
  if (!plan || plan.ok !== true || !plan.outline?.ok) {
    return { group: null, ok: false, reason: plan?.note || "adım ızgarası planı yok" };
  }
  const spots = outlineSceneSpots(plan.outline, { frame: plan.frame, origin: plan.origin });
  const group = buildBuildingOutlineGroup(spots, {
    text: plan.text || "",
    variant: "stepgrid",
    title: STEP_GRID_PLAN_LABEL,
  });
  if (!group) return { group: null, ok: false, reason: "sahada çizim yeri yok" };
  host.add(group);
  return { group, ok: true, reason: null };
}

/** İkinci planı kaldır (oynatma durunca / yeni kayıt yüklenince). */
export function clearStepGridOutline(scene) {
  const host = liveSceneGroup(scene);
  const group = host?.getObjectByName?.(LIVE_STEP_GRID_OUTLINE_NAME) || null;
  if (!host || !group) return false;
  host.remove(group);
  disposeObject(group);
  return true;
}

/**
 * Defterde KORUNAN tespitin sahne dili (bu turda yeniden bulunmadı).
 *
 * Ölçü değişmez — yalnız gövde soluklaşır ve `userData.stale` işaretlenir:
 * "bu gövde önceki turdan" sahada bir bakışta okunur. Yeni bir renk/sınıf
 * kuralı yazma; sınıf hâlâ `detectionBodyColor`dan gelir.
 */
/**
 * Solma tabanı 0,45 → 0,62 (0.4.790): operatör "çizilen yapı çok hızlı
 * kayboluyor" dedi. Ölçü DEĞİŞMEDİ; yalnız korunan gövde son karede daha
 * okunur kalır (kilitlenirken hedef gözden kaçmaz).
 */
export const STALE_BODY_STYLE = { opacity: 0.62, emissive: 0.4 };

/**
 * KORUNAN tespitin kare kare solma çarpanı (1 → `STALE_BODY_STYLE.opacity`).
 *
 * Ölçü değişmez; eksik kare sayısı arttıkça gövde kademeli solar. Pencere
 * defterin kendi `retractPasses` değeridir — sahne ikinci bir sabit yazmaz.
 * Son görünür karede (retract - 1) tam soluk değere iner; sonraki eksikte
 * defter satırı zaten geri çekilir.
 */
function staleFadeFactor(detection, fallback = LEDGER_RETRACT_PASSES) {
  const misses = Number(detection?.ledger?.misses);
  if (!(misses > 0)) return 1;
  const retract = Math.max(2, Number(detection?.ledger?.retractPasses) || fallback);
  const progress = Math.min(1, misses / (retract - 1));
  return 1 - (1 - STALE_BODY_STYLE.opacity) * progress;
}

/**
 * HARİTA MERKEZİNİN SAHA KOORDİNATI (`origin + çerçeve/2`).
 *
 * **GÖVDE KONUMUNA UYGULANMAZ** — 0.4.544'te bu değer tespitlerden çıkarıldı
 * ve gövdeler haritanın dışına düştü (operatör: "tespitler gitti"). Sebep
 * ölçüldü: `buildStructureDetections` tespiti ZATEN sahne uzayında yazar
 * (`x = (cx − 0,5) × çerçeve`, `ui/hybrid/structureTiers.js`), hücreler de
 * `dataGrid`te normalize (0..1) taşınır; yani tespit ile hücre aynı merkezli
 * uzaydadır. Buradaki değer yalnız SAHA koordinatıdır: `withScanPosition`
 * mutlak konumu `origin + çerçeve/2 + det.x` diye yazar — aynı sayı.
 *
 * @returns {{x:number, z:number}|null} çerçeve/taban yoksa `null`
 */
export function frameFieldCenter({ frame = null, origin = null } = {}) {
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  const x = Number(origin?.x);
  const y = Number(origin?.y);
  if (!(widthM > 0) || !(lengthM > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: x + widthM / 2, z: y + lengthM / 2 };
}

/** Metre metni: Türkçe ondalık virgül, gereksiz `,0` atılır (tek biçim). */
function metreText(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return String(Number(n.toFixed(1))).replace(".", ",");
}

/**
 * YERLEŞİM TEŞHİS EKİ — gövdenin hangi KAYMAYLA konduğunu sayıyla yazar.
 *
 * KISA biçim: bu ek `#live-frame-note`in YANINDA, aynı satırda durur (kart
 * yüksekliği artmasın) — çerçeve/taban tekrar yazılmaz, çerçeveyi çerçeve notu
 * zaten söyler. Sayılar panelin çizdiği sahneden (`scene.frame`,
 * `scene.stats.origin`) gelir, sayı `frameFieldCenter`dan — gövde konumunu
 * **mutlak metre − kayma**. Taban yoksa (harita henüz ölçülmedi) ek BOŞ kalır:
 * "kayma 0" yazmak hizalanmış gibi okunurdu.
 *
 * ÖLÇÜLDÜ (gerçek `index.html` satırı, `verify-row` sondası, 320/262/240/218 px):
 * `kayma 8,2 / 8,3 m · 3 gövde` 320 px'te bile ALT SATIRA düşüyordu; gövde
 * eki atılıp eğik çizgi sıkıştırılınca (`kayma 8,2/8,3 m`) 320 px'te aynı
 * satırda kalıyor (fazla 5,6 px ≈ 0). 262 px'te uzunluk ne olursa olsun ek
 * kendi satırını açıyor (≈ 25 px) — bu metnin değil panel genişliğinin sınırı,
 * o yüzden metin daha da kısaltılmadı.
 *
 * @param {{frame?:{widthM?:number,lengthM?:number}|null,
 *   origin?:{x?:number,y?:number}|null}} [input]
 * @returns {string} boş haritada boş dize
 */
export function placementNoteText({ frame = null, origin = null } = {}) {
  const center = frameFieldCenter({ frame, origin });
  if (!center) return "";
  return `merkez ${metreText(center.x)}/${metreText(center.z)} m`;
}

/** Sahne içi KAYMA oku grubunun adı (teşhis; analiz gövdesi DEĞİLDİR). */
export const LIVE_PLACEMENT_ARROW_NAME = "livePlacementArrow";

/** Ok rengi: gövde (kırmızı/mavi) ve yüzey (yeşil) renkleriyle karışmayan kehribar. */
const PLACEMENT_ARROW_COLOR = 0xf5c542;

/**
 * KAYMA OKU — sahne merkezinden kayma vektörüne uzanan küçük teşhis oku.
 *
 * Neden: satırdaki "kayma 7 / 6 m" sayısı soyuttur; operatör "hangi yöne, ne
 * kadar" sorusunu haritada görmek istiyor. Ok `frameFieldCenter`in KENDİ
 * vektörüdür: gövde konumu = mutlak metre − kayma olduğu için ok, mutlak
 * uzayın sahneye göre nerede kaldığını gösterir.
 *
 * Kurallar:
 *  - Uzunluk ÖLÇÜLEN kaymadır ve KIRPILMAZ: kısaltılmış ok yanlış büyüklük
 *    iddiası olurdu (kadraj dışına taşarsa o kadar taşar).
 *  - Kayma 0 ise ok ÇİZİLMEZ ("0 m oku" hizalanmış izlenimi verirdi), taban
 *    yoksa da çizilmez — ölçülmemiş haritada teşhis iddiası yok.
 *  - Etiket metni TEK kaynaktan (`placementNoteText`); ok gövde sayısı yazmaz
 *    (bu bir kayma teşhisi, liste özeti değil).
 *  - `visible:false` (operatör anahtarı) oku KALDIRIR — gizli teşhis sahnede
 *    kalmaz.
 *
 * @param {THREE.Scene} scene
 * @param {{frame?:object|null, origin?:{x?:number,y?:number}|null,
 *   visible?:boolean}} [options]
 * @returns {THREE.Group|null} ok grubu (çizilmediyse/kaldırıldıysa `null`)
 */
export function updatePlacementArrow(scene, { frame = null, origin = null, visible = true } = {}) {
  const host = liveSceneGroup(scene);
  if (!host) return null;
  const remove = () => {
    const existing = host.getObjectByName?.(LIVE_PLACEMENT_ARROW_NAME) || null;
    if (!existing) return null;
    host.remove(existing);
    disposeObject(existing);
    return null;
  };
  if (visible !== true) return remove();
  const offset = frameFieldCenter({ frame, origin });
  if (!offset) return remove();
  const lengthM = Math.hypot(offset.x, offset.z);
  // Kayma yoksa ok ÇİZİLMEZ: "0 m" oku hizalanmış izlenimi verirdi.
  if (!(lengthM > 0.01)) return remove();
  remove();
  const note = placementNoteText({ frame, origin });
  // BİLEŞEN ETİKETLERİ: uçtaki sayı tek satırda "x 7 m" ve "y 6 m" olarak
  // ayrışır — operatör "hangi eksende ne kadar" sorusunu okun ucunda okur.
  // Metin aynı biçimden (`metreText`): virgül, gereksiz `,0` atılır; ikinci
  // sayı biçimi yazılmaz.
  const axis = {
    x: `x ${metreText(offset.x)} m`,
    y: `y ${metreText(offset.z)} m`,
  };
  const dirX = offset.x / lengthM;
  const dirZ = offset.z / lengthM;
  // HARİTA KENARI: tam ok haritanın dışına çıkıyorsa YÖN KAYBOLMASIN — kenara
  // küçük, sabit boylu bir yön göstergesi konur. Kenar, ÇİZİLEN çerçevenin
  // dikdörtgeni (merkez 0,0; yarı-en yarı-boy) ile ışının kesişmesidir; uzunluk
  // burada ölçü TAŞIMAZ (ölçü tam okta ve etikette): gösterge yalnız yön söyler.
  const halfW = Number(frame?.widthM) / 2;
  const halfL = Number(frame?.lengthM) / 2;
  const toX = dirX !== 0 ? halfW / Math.abs(dirX) : Infinity;
  const toZ = dirZ !== 0 ? halfL / Math.abs(dirZ) : Infinity;
  const edgeDistanceM = Math.min(toX, toZ);
  const clipped = Number.isFinite(edgeDistanceM) && lengthM > edgeDistanceM + 1e-6;
  // Kenarın biraz İÇİ: tam çizgi üzerinde işaret yüzeyle çakışıp kaybolmasın.
  const EDGE_INSET = 0.94;
  const edge = clipped
    ? { x: dirX * edgeDistanceM * EDGE_INSET, z: dirZ * edgeDistanceM * EDGE_INSET }
    : null;
  const group = new THREE.Group();
  group.name = LIVE_PLACEMENT_ARROW_NAME;
  group.userData = { votexLayer: "hybrid", offset: { ...offset }, lengthM, note, axis, clipped, edge };
  const shaft = new THREE.ArrowHelper(
    new THREE.Vector3(dirX, 0, dirZ),
    new THREE.Vector3(0, 0.08, 0),
    lengthM,
    PLACEMENT_ARROW_COLOR,
    Math.min(0.35, lengthM * 0.25),
    Math.min(0.2, lengthM * 0.14),
  );
  shaft.name = `${LIVE_PLACEMENT_ARROW_NAME}-shaft`;
  group.add(shaft);
  if (edge) {
    const markerLength = Math.min(0.6, Math.max(0.35, Math.min(halfW, halfL) * 0.18));
    const marker = new THREE.ArrowHelper(
      new THREE.Vector3(dirX, 0, dirZ),
      new THREE.Vector3(edge.x, 0.14, edge.z),
      markerLength,
      PLACEMENT_ARROW_COLOR,
      0.18,
      0.12,
    );
    marker.name = `${LIVE_PLACEMENT_ARROW_NAME}-edge`;
    marker.userData = { edge };
    group.add(marker);
  }
  try {
    const label = makeTextSprite(note, { color: "#f5c542", heightM: 0.34 });
    if (label) {
      label.name = `${LIVE_PLACEMENT_ARROW_NAME}-label`;
      // Etiket GÖRÜNÜR yerde: kenar göstergesi varsa haritanın kenarında
      // (tam ok kadraj dışına çıksa da sayı okunur), yoksa okun ortasında.
      if (edge) label.position.set(edge.x * 0.86, 0.62, edge.z * 0.86);
      else label.position.set(offset.x / 2, 0.5, offset.z / 2);
      group.add(label);
    }
    // Eksen etiketleri OKUN UCUNDA: x kendi ekseni boyunca, y (harita y = sahne
    // z) kendi ekseni boyunca kaydırılır — üst üste binmesinler.
    const labelX = makeTextSprite(axis.x, { color: "#f5c542", heightM: 0.22 });
    if (labelX) {
      labelX.name = `${LIVE_PLACEMENT_ARROW_NAME}-axis-x`;
      labelX.position.set(offset.x + 0.3, 0.34, offset.z);
      group.add(labelX);
    }
    const labelY = makeTextSprite(axis.y, { color: "#f5c542", heightM: 0.22 });
    if (labelY) {
      labelY.name = `${LIVE_PLACEMENT_ARROW_NAME}-axis-y`;
      labelY.position.set(offset.x, 0.34, offset.z + 0.3);
      group.add(labelY);
    }
  } catch {
    // Etiket tuvali yoksa (headless) ok yine çizilir; metin `userData.note`ta.
  }
  host.add(group);
  return group;
}

export function showLiveStructures(scene, detections = [], {
  bodies = [],
  // ÇİZİLEN çerçeve + ızgara tabanı: verilirse tespitler sahne uzayına çevrilir.
  // Verilmezse eski davranış (kayma yok) AYNEN korunur — kayıt/operatör yolu.
  frame = null,
  origin = null,
  // "ÜZERİNE İNŞA" hayalet önerileri: tespit DEĞİL, ayrı grup (`liveBuildUp`).
  buildUp = [],
  // ÇİZİM SIRASI (operatör seçimi, varsayılan AÇIK): büyük → orta → küçük.
  // Ölçü DEĞİŞMEZ; yalnız gövdelerin kurulma sırası ve `renderOrder`ı bu
  // sırayla yazılır (büyük önce çizilir, küçük üstte kalır).
  sizeOrder = false,
  // MONTAJ (`liveAssembly.assembleStructures`): verilirse KAPALI bileşenler
  // ölçülen parçalardan gövde olur; içlerindeki ham tespit gövdesi ÇİZİLMEZ
  // (çift çizim yok). Verilmezse davranış AYNEN eskisi gibidir.
  assembly = null,
  // Izgara çözünürlüğü: ayak izi planının hücre adımı 2B haritayla AYNI
  // formülden türer (`(genişlik + boy) / 2 / gridRes`). Verilmezse çizim
  // modülü kutuların en küçük kenarından türetir ve kaynağı yazar.
  gridRes = null,
} = {}) {
  const assemblySpecs = Array.isArray(assembly?.specs) ? assembly.specs : [];
  // SAHNEDE ÇİZİLEN montaj gövdeleri: oda (kapalı prizma) + koridor (D-süpürme).
  // Tek duvar paneli tarifi hazırdır (builder testi kilitler) ama canlı yolda
  // ayrıca çizilmez: duvar şeridi zaten tespit gövdesiyle ölçülen ayak izinde
  // duruyor — çift çizim yapmıyoruz.
  const drawnSpecs = assemblySpecs.filter((spec) => spec?.footprint
    && (spec.componentKind === "room" || spec.componentKind === "corridor"));
  const closedSpecs = drawnSpecs.filter((spec) => spec.closed === true);
  const insideClosed = (det) => {
    const x = Number(det?.x);
    const z = Number(det?.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    return closedSpecs.some((spec) => {
      const fp = spec.footprint;
      return x >= fp.x - fp.widthM / 2 && x <= fp.x + fp.widthM / 2
        && z >= fp.z - fp.lengthM / 2 && z <= fp.z + fp.lengthM / 2;
    });
  };
  const host = liveSceneGroup(scene);
  if (!host) return { group: null, bodies: 0, labels: 0 };
  clearLiveStructures(scene);
  clearBuildUpProposals(scene);
  // Etiket ölçeği EKRANDAKİ çerçeveden: sabit metre yazılmaz.
  const labelFrame = frame ?? host.userData?.liveFrame ?? null;
  // TESPİT KOORDİNATI ZATEN SAHNE UZAYINDA (`buildStructureDetections`:
  // `x = (cx − 0,5) × çerçeve`). Burada İKİNCİ bir öteleme UYGULANMAZ —
  // uygulanınca gövdeler haritanın dışına düşüyordu (0.4.544: "tespitler
  // gitti"). `frame`/`origin` yalnız etiket ölçeği ve teşhis satırı içindir.
  const toScene = (mx, mz) => ({ x: Number(mx) || 0, z: Number(mz) || 0 });
  const list = (Array.isArray(detections) ? detections : []).filter((d) => d && typeof d === "object");
  const bySize = (items) => (sizeOrder === true ? sortByFootprintDesc(items) : items);
  const ordered = bySize(list);
  // DERİNLİK ARALIĞI yalnız ÖLÇÜLMÜŞ derinliklerden; ipucu kararı TEK yerde
  // (`liveDepthCue`) — burada ikinci bir renk/opaklık kuralı yazılmaz.
  const depthRange = depthRangeOf(list);
  const group = new THREE.Group();
  group.name = LIVE_STRUCTURES_NAME;
  group.userData.votexLayer = "hybrid";
  group.userData.depthRange = depthRange;
  ordered.forEach((det, index) => {
    // KAPALI BİLEŞENİN İÇİ: gövde montajdan çıkar, ham tespit kutu olarak
    // ikinci kez çizilmez (aynı hacim iki kez görünmez).
    if (insideClosed(det)) return;
    // Renk TEK kuraldan: ölçülen kutupluluk varsa o (negatif MAVİ / pozitif
    // KIRMIZI), yoksa tür rengi (`detectionBodyColor`).
    const color = detectionBodyColor(det);
    // Defterde korunan tespit SOLUK çizilir (ölçü aynı, kanıt yaşı farklı).
    const stale = det.ledger?.stale === true;
    const fade = stale ? staleFadeFactor(det) : 1;
    // DERİNLİK: ayak izi DEĞİŞMEZ; yakın/uzak opaklık + bağ rengiyle okunur.
    const cue = depthCueFor(det, depthRange);
    // İZ OLGUNLUĞI: tentative iz daha saydam, confirmed iz tam parlak. Yaş/güven
    // render'a buradan taşınır (ikinci bir güven kuralı yok).
    const confidence = Number(det.tracking?.confidence);
    const maturity = Number.isFinite(confidence)
      ? 0.55 + 0.45 * Math.max(0, Math.min(1, confidence))
      : 1;
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: BODY_EMISSIVE * (stale ? STALE_BODY_STYLE.emissive : 1) * maturity,
      transparent: true,
      opacity: BODY_OPACITY * fade * cue.opacity * maturity,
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
      // DİKEY GÖVDE: boy ÖLÇÜLEN model derinliğinden (kuyu + dikey metal).
      depthM: (det.type === "shaft" || det.shape === "column") && det.depthKnown === true
        ? det.depth
        : null,
      x0: det.x0,
      z0: det.z0,
      x1: det.x1,
      z1: det.z1,
    });
    mesh.name = `${LIVE_STRUCTURES_NAME}-${index + 1}`;
    const at = toScene(det.x, det.z);
    // DİKEY GÖVDE YÜZEYDEN BAŞLAR: kuyu ve dikey metal çubuk aşağı iner; diğer
    // gövdeler gibi derinlik kotasına oturtulursa ağız yeraltında kalır.
    // Derinlik kotası `det.y`dir; dikey gövde için ağız y=0 (ölçülen yüzey).
    //
    // YATAY GÖVDE YÜZEYE YAPIŞMAZ (2026-12-12): gövdeler ORTADAN yerleştirilir,
    // yani yarı boyu yüzeyin ÜSTÜNE taşıyordu (derinlik 1,1 m + 1,5 m gövde =
    // 0,4 m'si havada). Artık gövdenin ÜSTÜ ölçülen derinlikte durur: kota
    // `-(derinlik) − boy/2`. Bina gövdesi kendi yerelinde yüzeyden aşağı
    // uzandığı için yalnız `-derinlik`. Ölçülen derinlik yoksa `det.y` korunur.
    const heightM = Math.max(0, Number(mesh.userData?.heightM) || 0);
    const verticalBody = det.type === "shaft" || det.shape === "column";
    const depthKnown = det.depthKnown === true && Number.isFinite(Number(det.depth));
    const measuredY = depthKnown ? -Math.abs(Number(det.depth)) : (Number(det.y) || 0);
    const bodyY = verticalBody
      ? 0
      : (det.shape === "building" ? measuredY : measuredY - heightM / 2);
    mesh.position.set(at.x, bodyY, at.z);
    // Sıra çizim sırasıdır: büyük gövde düşük `renderOrder`, küçük gövde üstte.
    if (sizeOrder === true) mesh.renderOrder = index;
    // Satır ↔ gövde bağı kaynak tespitle kurulur (kopya nesne değil).
    mesh.userData = { structure: det, live: true, highlighted: false, stale, depthCue: cue, heightM };
    recordBaseStyle(mesh);
    group.add(mesh);
  });
  // BİRLEŞİK GÖVDELER (`structureMerge`): üyelerin toplamı DEĞİL, ÖLÇÜLEN
  // birleşim ayak izi çizilir; tür tekrar eden birimden okunmuş biçimdir.
  // Gövde daha saydam ve camgöbeği kenarlıdır: tek tespitlerle karışmaz.
  // GİRİŞ ADAYI yalnız ölçülmüşse işaretlenir (`entrance`), uydurma işaret yok.
  const mergedBodies = (Array.isArray(bodies) ? bodies : []).filter((body) => body && body.merged === true);
  const mergedOrdered = bySize(mergedBodies);
  mergedOrdered.forEach((body, index) => {
    const color = detectionBodyColor({ type: "void", sign: -1 });
    // Gövdenin TAMAMI defterde korunan üyelerden ibaretse (hiçbiri bu turda
    // yeniden bulunmadıysa) gövde de soluk çizilir — üye listesi tek kaynak.
    const staleBody = Array.isArray(body.members)
      && body.members.length > 0
      && body.members.every((i) => detections[i]?.ledger?.stale === true);
    const staleFade = staleBody
      ? Math.min(...body.members.map((i) => staleFadeFactor(detections[i])))
      : 1;
    const bodyCue = depthCueFor(body, depthRange);
    // TEKRAR ARTTIKÇA BELİRGİNLEŞ: her yeni üye parlama ve dolgunluğu artırır;
    // böylece "buldukça çizim belirginleşir" (uydurma ölçü eklenmez).
    const emphasis = mergedEmphasis(body.memberCount);
    // Üyelerin iz güveni de parlaklığa girer: tarama tekrarladıkça gövde oturur.
    const memberConfidences = (Array.isArray(body.members) ? body.members : [])
      .map((i) => Number(detections[i]?.tracking?.confidence))
      .filter((value) => Number.isFinite(value));
    const maturity = memberConfidences.length
      ? 0.55 + 0.45 * Math.max(0, Math.min(1, memberConfidences.reduce((sum, value) => sum + value, 0) / memberConfidences.length))
      : 1;
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: BODY_EMISSIVE * (0.6 + 0.6 * emphasis) * maturity,
      transparent: true,
      opacity: (MERGED_BODY_OPACITY + 0.22 * emphasis) * staleFade * bodyCue.opacity * maturity,
      side: THREE.DoubleSide,
      depthWrite: false,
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
    const bodyAt = toScene(body.x, body.z);
    // Vektör boşluk kutusunun İÇİNDEKİ gövdenin footprint çerçevesi çizilmez:
    // o grup zaten mavi vektör çerçevesiyle gösterilir. Kutu yoksa (vektör
    // eksik) eski footprint yolu aynen kalır.
    const vectorBoxes = Array.isArray(host.userData?.vectorGapBoxes) ? host.userData.vectorGapBoxes : [];
    const insideVectorGap = vectorBoxes.some((box) => bodyAt.x >= box.x0 && bodyAt.x <= box.x1
      && bodyAt.z >= box.z0 && bodyAt.z <= box.z1);
    mesh.position.set(bodyAt.x, Number(body.y) || 0, bodyAt.z);
    // 3B GÖRSEL ÇERÇEVESİ: birleşik gövde camgöbeği kenar çizgisiyle çizilir.
    // Üyelerin arasında görünmez kalmasın diye kenar ayrı çizgi nesnesidir
    // (gövde grubu sayısı değişmez: çocuk olarak eklenir).
    try {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry, 20),
        new THREE.LineBasicMaterial({
          color: MERGED_EDGE_COLOR,
          transparent: true,
          opacity: staleBody ? 0.45 : 0.85 + 0.15 * emphasis,
        }),
      );
      edges.name = `${mesh.name}-edge`;
      edges.userData = { mergedEdge: true, live: true };
      if (!insideVectorGap) mesh.add(edges);
    } catch (error) {
      console.warn("[live] birleşik gövde çerçevesi çizilemedi:", error);
    }
    // Seçim kimliği ÜYENİN kendisidir: liste satırı tespit indeksiyle seçer
    // (`livePanel.applySelection`) — gövdeye ikinci bir kimlik şeması yazma.
    const firstMember = Array.isArray(body.members) ? detections[body.members[0]] : null;
    mesh.userData = {
      structure: firstMember ?? body,
      body,
      merged: true,
      live: true,
      highlighted: false,
      stale: staleBody,
      depthCue: bodyCue,
    };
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
      const entranceAt = toScene(body.entrance.x, body.entrance.z);
      marker.position.set(
        entranceAt.x,
        Number(body.y) || 0,
        entranceAt.z,
      );
      marker.userData = { entrance: body.entrance, merged: true, live: true };
      group.add(marker);
    }
  });
  // MONTAJ GÖVDELERİ: oda kapalı prizma, koridor D-süpürme, tek duvar panel.
  // Tarifler `structureGrammar`ten; burada geometri kararı YOK.
  drawnSpecs.forEach((spec, index) => {
    const color = spec.componentKind === "room"
      ? STRUCTURE_COLORS.chamber
      : spec.componentKind === "corridor" ? STRUCTURE_COLORS.tunnel : STRUCTURE_COLORS.trace;
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: BODY_EMISSIVE * 0.8,
      transparent: true,
      opacity: BODY_OPACITY * 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const body = makeAssembledBody(spec, material);
    if (!body) return;
    body.name = `${LIVE_STRUCTURES_NAME}-assembly-${index + 1}`;
    body.userData = { ...body.userData, assembly: spec, assembled: true, live: true, highlighted: false };
    group.add(body);
  });
  group.userData.assembly = {
    closed: closedSpecs.length,
    components: drawnSpecs.length,
    specs: assemblySpecs,
    note: assembly?.note ?? "",
  };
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
  // Bağ çizgileri gövdeyle AYNI sahne uzayında başlar (kopya: kimlik
  // `userData.structure`ta durur, çizgi yalnız konum taşır).
  const leaderList = ordered.map((det) => {
    const at = toScene(det.x, det.z);
    return { ...det, x: at.x, z: at.z, depthCue: depthCueFor(det, depthRange) };
  });
  // Bağ çizgisi/halka DERİNLİK RAMPASINI taşır (yakın camgöbeği → uzak mor);
  // ölçülmemiş derinlikte `colorFor` eski tür rengine döner.
  const leaders = buildStructureLeaders(leaderList, {
    colorFor: (det) => det.depthCue?.color ?? detectionBodyColor(det),
  });
  host.add(leaders);
  // HAYALET ÖNERİ: gövdelerin sayısına/sayacına GİRMEZ; ayrı grupta kesikli çizilir.
  showBuildUpProposals(scene, buildUp);
  // CAD PLANI: ölçülen ayak izlerinden duvarlar, köşeler, kılavuzlar, ölçüler.
  // Gövde sayacına GİRMEZ (ayrı grup); temizlikte gövdeyle birlikte kalkar.
  const outline = showBuildingOutline(scene, list, {
    frame: labelFrame,
    origin,
    gridRes,
    bodies,
    assembly,
  });
  group.userData.buildingOutline = outline.ok === true;
  group.userData.buildingOutlineText = outline.text || "";
  return {
    group,
    bodies: group.children.length,
    labels: group.userData.labelsShown || 0,
    assembly: group.userData.assembly,
  };
}

/**
 * Gövde vurgusunu yaz — SEÇİM ve ÜZERİNE GELME aynı görünüm payını kullanır.
 *
 * Tek vurgu kuralı: ikinci bir parlama/saydamlık formülü yok. Hover, "bu gövde
 * seçilebilir" vaadini gösterir; seçim gelince aynı pay seçim kümesinden
 * yazılır. Yeni bir sayı UYDURULMADI (`BODY_HIGHLIGHT_*` mevcut değerler).
 *
 * @param {THREE.Scene} scene
 * @param {{selected?:Array|null, hovered?:Array|null}} args — `null` = mevcut
 *   durumu koru (seçim yazarken hover, hover yazarken seçim korunur).
 */
function applyBodyEmphasis(scene, { selected = null, hovered = null } = {}) {
  const group = liveStructuresGroup(scene);
  if (!group) return;
  const asSet = (value) => new Set((Array.isArray(value) ? value : []).filter(Boolean));
  const fromIndices = (list) => new Set((Array.isArray(list) ? list : [])
    .map((index) => group.children[index])
    .filter(Boolean));
  const chosen = selected === null ? fromIndices(group.userData.selected) : asSet(selected);
  const hoverSet = hovered === null ? fromIndices(group.userData.hovered) : asSet(hovered);
  for (const body of group.children) {
    const isSelected = chosen.has(body);
    const isHovered = !isSelected && hoverSet.has(body);
    // Gövde grup olabilir (tel kabuk + hale + çekirdek): vurgu TÜM parçalara
    // uygulanır, taban değerleri kayıttan okunur.
    eachMaterial(body, (mat) => {
      const baseOpacity = Number.isFinite(mat.userData?.liveBaseOpacity)
        ? mat.userData.liveBaseOpacity
        : mat.opacity;
      const baseEmissive = mat.userData?.liveBaseEmissiveIntensity;
      const on = isSelected || isHovered;
      mat.opacity = on ? Math.min(1, Number(baseOpacity) + BODY_HIGHLIGHT_OPACITY) : baseOpacity;
      if (Number.isFinite(baseEmissive)) {
        mat.emissiveIntensity = on ? baseEmissive + BODY_HIGHLIGHT_EMISSIVE : baseEmissive;
      }
    });
    body.userData = { ...body.userData, highlighted: isSelected, hovered: isHovered };
  }
  const indicesOf = (bodies) => group.children
    .map((body, index) => (bodies.has(body) ? index : -1))
    .filter((index) => index >= 0);
  group.userData.selected = indicesOf(chosen);
  group.userData.hovered = indicesOf(hoverSet);
  // ETİKET SEÇİME BAĞLI: seçili olmayan gövdenin yazısı kalkar (kalabalık
  // üretmez), seçilinin yazısı `structureLabelPolicy` izin veriyorsa eklenir.
  syncStructureLabels(group, [...chosen]);
}

/**
 * Gövdeleri seçili (vurgulu) yap — listede olmayanlar normal görünüme döner.
 *
 * Vurgu TEK yerde: parlama + saydamlık. Yeni bir "seçim" kuralı yazma; gövde
 * seçimi de tespit kimliğiyle yapılır (`userData.structure`). Çoklu seçim bu
 * fonksiyonun bir kopyasını doğurmaz: seçili GÖVDE KÜMESİ verilir.
 *
 */
function markBodiesSelected(scene, selectedBodies) {
  applyBodyEmphasis(scene, {
    selected: (Array.isArray(selectedBodies) ? selectedBodies : []).filter(Boolean),
  });
}

/**
 * İMLECİN ÜSTÜNDEKİ gövdeyi vurgula (tıklanabilirlik önizlemesi).
 *
 * Seçim vurgusunu EZMEZ: seçim kümesi grupta saklanır ve yeniden uygulanır.
 * Sahne dışındaki nesne veya `null` hover'ı kaldırır.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.Object3D|null} body — `liveStructures` çocuğu
 */
export function hoverLiveStructure(scene, body) {
  const group = liveStructuresGroup(scene);
  if (!group) return;
  const target = body && group.children.includes(body) ? body : null;
  applyBodyEmphasis(scene, { hovered: target ? [target] : [] });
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

/** "Üzerine inşa" hayalet grubunun rengi (camgöbeği — ölçülen gövde mavisi değil). */
const BUILD_UP_GHOST_COLOR = 0x7fe7ff;
const BUILD_UP_MARKER_COLOR = 0xffd166;

/** Hayalet grup (yoksa null). */
export function liveBuildUpGroup(scene) {
  return liveSceneGroup(scene)?.getObjectByName?.(LIVE_BUILDUP_NAME) || null;
}

/**
 * "ÜZERİNE İNŞA" HAYALET ÖNERİLERİ — TESPİT GÖVDESİ DEĞİLDİR.
 *
 * `buildUp.js` yalnız üç köşesi ölçülmüş boşluk için dördüncü köşe önerir.
 * Burada o öneri kesikli camgöbeği çizgi ve eksik köşede küçük bir işaret olarak
 * çizilir; `liveStructures` grubuna GİRMEZ, böylece gövde sayısı, seçim ve
 * rapor yolu değişmez. `fitExclude` — kadraj hesabı hayaleti ölçüye katmaz.
 *
 * @param {THREE.Scene} scene
 * @param {Array} proposals — `buildUp.buildUpProposals().proposals`
 * @returns {{group:THREE.Group|null, proposals:number}}
 */
export function showBuildUpProposals(scene, proposals = []) {
  const host = liveSceneGroup(scene);
  if (!host) return { group: null, proposals: 0 };
  clearBuildUpProposals(scene);
  const list = (Array.isArray(proposals) ? proposals : []).filter((proposal) => (
    proposal && Array.isArray(proposal.corners) && proposal.corners.length === 4
  ));
  if (!list.length) return { group: null, proposals: 0 };

  const group = new THREE.Group();
  group.name = LIVE_BUILDUP_NAME;
  group.userData = {
    votexLayer: "hybrid",
    live: true,
    ghost: true,
    fitExclude: true,
    proposalCount: list.length,
  };

  list.forEach((proposal, index) => {
    const corners = proposal.corners.map((corner) => ({
      x: Number(corner.x),
      z: Number(corner.z),
    })).filter((corner) => Number.isFinite(corner.x) && Number.isFinite(corner.z));
    if (corners.length !== 4) return;
    const y = Number(proposal.y) || 0;
    const lift = 0.035;
    const points = corners.map((corner) => new THREE.Vector3(corner.x, y + lift, corner.z));
    const closed = [...points, points[0]];

    // Tamamlanan dikdörtgenin tamamı soluk kesikli; yalnız eksik köşeye giden
    // iki kenar parlak. Ölçülen gövdeyle karışmaması için dolgu yok.
    const ghostMat = new THREE.LineDashedMaterial({
      color: BUILD_UP_GHOST_COLOR,
      dashSize: 0.16,
      gapSize: 0.12,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      // Gövde kutularının içinde kalmasın: hayalet her zaman üstte okunur.
      depthTest: false,
    });
    const loop = new THREE.Line(new THREE.BufferGeometry().setFromPoints(closed), ghostMat);
    loop.computeLineDistances?.();
    loop.renderOrder = 5;
    loop.name = `${LIVE_BUILDUP_NAME}-outline-${index + 1}`;
    loop.userData = { proposal, ghost: true, inferred: true };
    group.add(loop);

    const missingX = Number(proposal.missingCorner?.x);
    const missingZ = Number(proposal.missingCorner?.z);
    let missingIndex = corners.findIndex((corner) => (
      Math.abs(corner.x - missingX) < 1e-6 && Math.abs(corner.z - missingZ) < 1e-6
    ));
    if (missingIndex < 0) {
      missingIndex = corners.reduce((best, corner, at) => {
        const distance = Math.hypot(corner.x - missingX, corner.z - missingZ);
        return distance < best.distance ? { at, distance } : best;
      }, { at: 0, distance: Infinity }).at;
    }
    const adjacent = [
      (missingIndex + corners.length - 1) % corners.length,
      (missingIndex + 1) % corners.length,
    ];
    adjacent.forEach((at, edge) => {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(corners[missingIndex].x, y + lift, corners[missingIndex].z),
          new THREE.Vector3(corners[at].x, y + lift, corners[at].z),
        ]),
        new THREE.LineDashedMaterial({
          color: BUILD_UP_GHOST_COLOR,
          dashSize: 0.2,
          gapSize: 0.09,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          depthTest: false,
        }),
      );
      line.computeLineDistances?.();
      line.renderOrder = 6;
      line.name = `${LIVE_BUILDUP_NAME}-missing-${index + 1}-${edge + 1}`;
      line.userData = { proposal, ghost: true, inferred: true, missingEdge: true };
      group.add(line);
    });

    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({
        color: BUILD_UP_MARKER_COLOR,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        depthTest: false,
      }),
    );
    marker.renderOrder = 7;
    marker.name = `${LIVE_BUILDUP_NAME}-corner-${index + 1}`;
    marker.position.set(missingX, y + lift + 0.06, missingZ);
    marker.userData = { proposal, ghost: true, inferred: true, missingCorner: true };
    group.add(marker);
  });

  host.add(group);
  return { group, proposals: list.length };
}

/** Hayalet önerileri kaldır (yeni analiz / sahne temizliği). */
export function clearBuildUpProposals(scene) {
  const host = liveSceneGroup(scene);
  const group = host?.getObjectByName?.(LIVE_BUILDUP_NAME) || null;
  if (!host || !group) return false;
  host.remove(group);
  disposeObject(group);
  return true;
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
  let removed = clearBuildUpProposals(scene);
  for (const name of [LIVE_STRUCTURES_NAME, LIVE_LEADERS_NAME, SENSOR_RAY_NAME, LIVE_BUILDING_OUTLINE_NAME]) {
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
    // AYKIRI SÜZGECİ: tek bir uzak/hatalı parça tüm haritayı küçültmesin
    // (kadraj dışında kalır, `framing.outliers` ile bildirilir).
    trimOutliers: true,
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
