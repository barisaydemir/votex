/**
 * recordingScene.js — KAYIT ANALİZİ: hükümleri GERÇEKTEN çizer.
 *
 * Görsel dil TEK kaynaktan (`recordingStyle.js`): "çiz" dolu, "aday" soluk ve
 * kesikli, "ele" hiç çizilmez. 3B ve 2B aynı tabloyu okur — ikinci bir
 * renk/kesik kuralı yazılmaz.
 *
 *   3B → `hybrid/unifiedAnalysis.drawStructures` (üretim çizicisi) kendi
 *        grubuna; adaylarda gövde opaklığı çarpılır ve `LineDashedMaterial`
 *        kenarları eklenir (kesik deseni `edgeDashM`).
 *   2B → panel tuvali; adaylarda dolgu soluk, kontur `setLineDash(dashPx)`.
 *
 * "Ele" hükmündeki tespitler HİÇBİR yüzeye girmez; sayıları panelde yazılır.
 */

import * as THREE from "three";
import { state } from "../app/state.js";
import { drawStructures } from "../hybrid/unifiedAnalysis.js";
import { detectionBodyColor } from "../hybrid/structureMeshes.js";
import { createMagneticSurface, robustDisplayRange } from "../hybrid/gridRender.js";
import { createVirtualProbeGroup } from "../live/probeRadarView.js";
import { invalidate } from "../viewer/scene.js";
import { applyPlanDash, styleOf } from "./recordingStyle.js";
import {
  clampTransportM,
  normaliseTransportSpeed,
  transportDurationS,
} from "./sessionPlayback.js";

/** Kayıt analizinin TEK sahne kökü (yüzey + gövdeler + sensör izi). */
export const RECORDING_ROOT_NAME = "recordingAnalysis";
/** Gövdelerin grup adı (temizlik ve test aynı adı okur). */
export const RECORDING_GROUP_NAME = "recordingStructures";
/** Ölçülen manyetik yüzeyin grup adı. */
export const RECORDING_SURFACE_NAME = "recordingSurface";
/** Cihaz izinin (yol + hareketli prob) grup adı. */
export const RECORDING_DEVICE_NAME = "recordingDevice";
/** Cihaz animasyonunun varsayılan yürüyüş hızı (m/s) — gösterim hızı. */
export const RECORDING_DEVICE_SPEED_MPS = 2.4;
/**
 * Animasyon kare sınırı (fps).
 *
 * Sahne render-on-demand çalışır (`viewer/scene.invalidate`): animasyon her
 * karede `invalidate()` çağırdığı için 60 Hz ekranda saniyede 60 tam sahne
 * çizimi yapılıyordu ve kayıt sekmesi açıkken GPU hiç boşa çıkmıyordu. Kare
 * en fazla bu sıklıkta istenir; aradaki kareler yalnız rAF bekler, ÇİZİM YOK.
 */
export const RECORDING_DEVICE_FPS = 30;
/** 2B plan tuvali için kenar payı (px). */
export const PLAN_PAD_PX = 12;

/** 2B dolgu saydamlığı (kontur her zaman tam) — adayda `style.opacity` ile çarpılır. */
export const PLAN_FILL_ALPHA = 0.35;

/**
 * TABLO SEÇİMİNİN rengi (2B plan konturu + 3B gövde çerçevesi) — TEK değer.
 *
 * Hüküm rengi DEĞİLDİR: seçim yalnız "hangi satır?" sorusunu işaretler;
 * `recordingStyle`teki çiz/aday/ele dili ve amber en-güçlü vurgusu değişmez.
 */
export const RECORDING_SELECTION_COLOR = 0x7dd3fc;

/** 2B planda tespit numarası punto (px) — gösterim kararı, ölçüm değil. */
export const PLAN_NUMBER_PX = 9;

/** Seçili tespitin 3B işaret grubunun adı (temizlik ve test aynı adı okur). */
export const RECORDING_HIGHLIGHT_NAME = "recordingHighlight";

/**
 * Ölçülen manyetik yüzeyin dünya yüksekliği (m).
 *
 * TEK KAYNAK `gridRender.createMagneticSurface` → `mesh.position.y = 0.1`;
 * gömülme bağlamı çizgileri yüzeye bu değerden oturur (ikinci sayı yazma).
 */
export const RECORDING_SURFACE_Y = 0.1;

/** Cihaz probu yapının yanından geçmeden önceki okunurluk çarpanı (gösterim). */
export const REVEAL_DIM_FACTOR = 0.35;

/** Derinlik ölçeği grubunun adı (sahne temizliği ve test aynı adı okur). */
export const RECORDING_DEPTH_SCALE_NAME = "recordingDepthScale";

/** 2B ölçek çubuğu: okunur uzunluk aralığı (px) — gösterim kararı, ölçüm değil. */
export const PLAN_BAR_MIN_PX = 36;
export const PLAN_BAR_MAX_PX = 96;

/**
 * Boş hücre iskeleti için üst sınır (hücre).
 *
 * Ölçülmeyen hücrelerin yalnız kenarı çizilir; çok seyrek bir ızgarada binlerce
 * kutu okunmaz bir örgüye dönüşür. Sınır aşılırsa iskelet HİÇ çizilmez —
 * "boş alan" iddiası zaten notta SAYIYLA yazar (gösterim sınırı, ölçüm değil).
 */
export const EMPTY_CELL_SKELETON_MAX = 4000;

/** Operatörün yüzey görünürlük tercihi — analizler arası korunur (gösterim). */
let _surfaceVisible = true;

function disposeGroup(group) {
  group.traverse((obj) => {
    obj.geometry?.dispose?.();
    const material = obj.material;
    if (Array.isArray(material)) material.forEach((m) => m?.dispose?.());
    else material?.dispose?.();
  });
}

/** Sahne kökü (yoksa null). */
function recordingRootOf(scene) {
  return scene?.getObjectByName?.(RECORDING_ROOT_NAME) || null;
}

/**
 * Gövde grubu (yoksa null).
 *
 * Ortak gövde seçicisi (`liveBodyPick.pickBodyAt`) bu grubu tarar; KAYIT
 * ANALİZİ kendi ışın/ıskarta kuralını YAZMAZ. Gövdeler `userData.structure`
 * (tespit nesnesi) taşır — kimlik `unifiedAnalysis.drawStructures`ta kurulur.
 */
export function recordingStructuresGroup({ scene = state.scene } = {}) {
  return recordingRootOf(scene)?.getObjectByName?.(RECORDING_GROUP_NAME) || null;
}

/** Sahne kökünü kur (yoksa) — yüzey/gövde/cihaz aynı kökte yaşar. */
function ensureRecordingRoot(scene) {
  const existing = recordingRootOf(scene);
  if (existing) return existing;
  const root = new THREE.Group();
  root.name = RECORDING_ROOT_NAME;
  // KAMERA PRESETLERİ İÇİN İŞARET: `viewEnhancements.visibleObjects` yalnız
  // tanıdığı sahne köklerini çerçeveler; bu işaret olmadan KAYIT ANALİZİ'nde
  // "Görünür nesne yok" deniyor ve Üst/Ön/Yan/3D düğmeleri hiçbir şey yapmıyordu.
  root.userData.analysisRoot = "recording";
  scene.add(root);
  return root;
}

/** Kökten tek bir katmanı kaldır (diğerleri kalır). */
function removeRecordingChild(root, name) {
  const child = root?.getObjectByName?.(name);
  if (!child) return false;
  root.remove(child);
  disposeGroup(child);
  return true;
}

/**
 * Kayıt analizinin TÜM sahne çıktısını kaldır (yüzey + gövdeler + cihaz) ve
 * animasyonu durdur. Yeni girdi/sekme çıkışı bu tek kapıdan geçer.
 * @returns {boolean} kaldırılacak kök var mıydı
 */
export function clearRecordingStructures({ scene = state.scene } = {}) {
  stopRecordingDevice();
  const root = recordingRootOf(scene);
  if (!root) return false;
  scene.remove(root);
  disposeGroup(root);
  invalidate();
  return true;
}

/** Grubun gövde mesh'lerini topla (traverse sırasında çocuk eklememek için). */
function meshesOf(group) {
  const meshes = [];
  group.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });
  return meshes;
}

/** Aday gövdesine kesik kenar ekle — desen `recordingStyle`ten (metre). */
function addDashedEdges(mesh, style) {
  if (!style.edgeDashM || !mesh.geometry) return;
  const color = mesh.material?.color ?? new THREE.Color(0x8899aa);
  const line = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry),
    new THREE.LineDashedMaterial({
      color,
      dashSize: style.edgeDashM[0],
      gapSize: style.edgeDashM[1],
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    }),
  );
  line.computeLineDistances();
  line.position.copy(mesh.position);
  line.rotation.copy(mesh.rotation);
  line.scale.copy(mesh.scale);
  mesh.parent?.add(line);
}

/**
 * Yapının ANA gövde mesh'i (kesikli kenarın sahibi).
 *
 * Dekoratif parçalar (döküntü/göçük/girinti/çıkıntı/moloz) hiçbir zaman ana
 * gövde değildir; aralarından HACİMCE en büyük mesh seçilir (kabuk, gövde,
 * duvar). Böylece her yapı tek bir kesikli kenar taşır.
 */
function primaryMeshOf(object) {
  let best = null;
  let bestVolume = -1;
  object?.traverse?.((node) => {
    if (!node.isMesh || !node.geometry) return;
    if (node.userData?.debris || node.userData?.relief || node.userData?.rubble) return;
    // Ayak izi halkası ayrı bir işarettir; gövdenin parçası sayılmaz.
    if (node.userData?.footprintRing) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    const box = node.geometry.boundingBox;
    if (!box) return;
    const size = box.getSize(new THREE.Vector3());
    const volume = Math.max(0, size.x) * Math.max(0, size.y) * Math.max(0, size.z);
    if (volume > bestVolume) {
      best = node;
      bestVolume = volume;
    }
  });
  return best;
}

/**
 * Bir hüküm grubuna görsel dili uygula (opaklık + adayda kesik kenar).
 *
 * KESİKLİ KENAR YAPI BAŞINA BİR TANE (0.4.660): eski geçiş her mesh'e kenar
 * ekliyordu; tünel gövdesi kabuk + döküntü + göçük + girinti/çıkıntı olduğu
 * için tek tespitte 7 ayrı kesikli çizgi seti doğuyordu (gerçek kayıtta
 * ölçüldü). Kenar HÜKMÜN işaretidir, parçaların değil: her yapının ana
 * gövdesine bir kez eklenir.
 *
 * @param {THREE.Group} group
 * @param {"draw"|"candidate"|"strongest"} verdict
 */
export function applyVerdictStyle(group, verdict) {
  const style = styleOf(verdict);
  let count = 0;
  // PAYLAŞILAN MALZEME BİR KEZ: bir gövdenin 9 mesh'i aynı malzemeyi
  // kullanıyor; mesh başına çarpmak 0,95 → 0,95·0,55^9 (≈0,004) yapıyor ve
  // en güçlü aday neredeyse görünmez oluyordu (görsel kontrolde ölçüldü).
  const styled = new Set();
  for (const child of group.children) {
    const meshes = meshesOf(child);
    for (const mesh of meshes) {
      const material = mesh.material;
      const apply = (mat) => {
        if (!mat || styled.has(mat)) return;
        styled.add(mat);
        mat.transparent = true;
        mat.opacity = Math.max(0, Math.min(1, (mat.opacity ?? 1) * style.opacity));
        // VURGU (en güçlü aday): gövde rengi değişmez, ışıması amber'e çekilir —
        // tür rengi (ölçülen kutupluluk) korunur, ikinci bir renk kuralı yok.
        if (style.accent && mat.emissive && typeof mat.emissive.setHex === "function") {
          mat.emissive.setHex(style.accent);
          if ("emissiveIntensity" in mat) mat.emissiveIntensity = 0.9;
        }
      };
      if (Array.isArray(material)) material.forEach(apply);
      else apply(material);
      count += 1;
    }
    if (style.edgeDashM) {
      const primary = primaryMeshOf(child);
      if (primary) addDashedEdges(primary, style);
    }
  }
  return count;
}

/**
 * GÖMÜLME BAĞLAMI: yüzeyin altındaki gövdeyi yüzeye bağlayan düşey kılavuz.
 *
 * Neden çizgi, hacim değil: ölçülmemiş toprak hacmi çizilmez (oturmuş kural);
 * gövdenin yüzeyin ALTINDA olduğunu söylemek için ayak izi köşelerinden yüzeye
 * inen dört ince çizgi + yüzeyde ayak izi çerçevesi yeterlidir. Gövde yüzeyin
 * üstündeyse hiçbir şey eklenmez (boşluk yoksa bağlam da yok).
 */
function addBurialContext(sub, verdict) {
  const style = styleOf(verdict);
  for (const child of sub.children) {
    const drawn = child.userData?.drawn;
    if (!drawn) continue;
    const x = Number(drawn.x);
    const z = Number(drawn.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const w = Math.max(0.2, Number(drawn.widthM) || 0.2);
    const l = Math.max(0.2, Number(drawn.lengthM) || 0.2);
    const height = Number(child.userData?.heightM) || 0;
    const topY = Number(drawn.y) + height / 2;
    const gap = RECORDING_SURFACE_Y - topY;
    if (!(gap > 0)) continue;
    const color = detectionBodyColor(drawn);
    const lineMat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: Math.max(0.05, 0.22 * style.opacity),
      depthWrite: false,
    });
    const corners = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        corners.push(
          new THREE.Vector3(x + (sx * w) / 2, topY, z + (sz * l) / 2),
          new THREE.Vector3(x + (sx * w) / 2, RECORDING_SURFACE_Y, z + (sz * l) / 2),
        );
      }
    }
    const drop = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(corners), lineMat);
    drop.userData.burial = true;
    // Sahibi: reveal çarpanı bu çizgilere de uygulanır (yapının görsel parçası).
    drop.userData.burialFor = child;
    sub.add(drop);
    // Yüzeyde ayak izi çerçevesi: gövdenin hangi noktanın altında olduğu.
    const outlinePts = [
      new THREE.Vector3(x - w / 2, RECORDING_SURFACE_Y + 0.01, z - l / 2),
      new THREE.Vector3(x + w / 2, RECORDING_SURFACE_Y + 0.01, z - l / 2),
      new THREE.Vector3(x + w / 2, RECORDING_SURFACE_Y + 0.01, z + l / 2),
      new THREE.Vector3(x - w / 2, RECORDING_SURFACE_Y + 0.01, z + l / 2),
    ];
    const outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(outlinePts),
      lineMat.clone(),
    );
    outline.userData.burial = true;
    outline.userData.burialFor = child;
    sub.add(outline);
  }
}

/**
 * Hüküm listelerini 3B sahneye çiz (önceki çizim kaldırılır).
 *
 * @param {{draw?:Array, candidate?:Array}|Array} groups — dizi verilirse hepsi "çiz"
 * @param {{scene?:object|null, poolSizeM?:number}} [options]
 * @returns {{drawn:number, objects:number, draw:number, candidate:number, reason:string}}
 */
export function drawRecordingStructures(groups = {}, {
  scene = state.scene,
  poolSizeM = 30,
} = {}) {
  const input = Array.isArray(groups) ? { draw: groups, candidate: [] } : (groups || {});
  const draw = (Array.isArray(input.draw) ? input.draw : []).filter((s) => s && typeof s === "object");
  const candidate = (Array.isArray(input.candidate) ? input.candidate : []).filter((s) => s && typeof s === "object");
  // EN GÜÇLÜ ADAY ayrı grup: aday listesinden çıkarıldığı için çift çizilmez.
  const strongest = (Array.isArray(input.strongest) ? input.strongest : []).filter((s) => s && typeof s === "object");
  if (!scene || typeof scene.add !== "function") {
    return { drawn: 0, objects: 0, draw: draw.length, candidate: candidate.length, strongest: strongest.length, reason: "sahne yok" };
  }
  // Yalnız GÖVDELER yenilenir: yüzey ve sensör izi aynı kökte kalır.
  removeRecordingChild(recordingRootOf(scene), RECORDING_GROUP_NAME);
  // SEÇİM İŞARETİ gövdelere bağlıdır: bayat kutu yeniden çizimde KALMAZ
  // (panel seçimi korursa işareti yeniden kurar).
  removeRecordingChild(recordingRootOf(scene), RECORDING_HIGHLIGHT_NAME);
  if (draw.length + candidate.length + strongest.length === 0) {
    return { drawn: 0, objects: 0, draw: 0, candidate: 0, strongest: 0, reason: "çizilecek yapı yok" };
  }

  const group = new THREE.Group();
  group.name = RECORDING_GROUP_NAME;
  const pool = Number.isFinite(Number(poolSizeM)) && Number(poolSizeM) > 0 ? Number(poolSizeM) : 30;

  let objects = 0;
  for (const [verdict, list] of [["draw", draw], ["candidate", candidate], ["strongest", strongest]]) {
    if (list.length === 0) continue;
    const sub = new THREE.Group();
    sub.name = `recordingStructures:${verdict}`;
    drawStructures(sub, list, pool);
    applyVerdictStyle(sub, verdict);
    addBurialContext(sub, verdict);
    objects += sub.children.length;
    group.add(sub);
  }

  ensureRecordingRoot(scene).add(group);
  invalidate();
  return {
    drawn: draw.length + candidate.length + strongest.length,
    objects,
    draw: draw.length,
    candidate: candidate.length,
    strongest: strongest.length,
    reason: "",
  };
}

/**
 * TABLO SEÇİMİ → 3B GÖVDE İŞARETİ (kamera oynamaz, hüküm/ölçüm değişmez).
 *
 * Gövde, çizim grubundaki `userData.drawn` KİMLİĞİYLE bulunur: konum/ölçü
 * ikinci kez hesaplanmaz, `drawStructures`ın ölçtüğü kutudan türetilir. İşaret
 * gövdenin sınır kutusunun çevresine parlak tel çerçevedir; gövdenin içinden de
 * görünür (`depthTest: false`) — bu bir işarettir, örtü değil. Seçim değişince
 * önceki çerçeve kaldırılır.
 *
 * @param {object|null} detection — tablo satırının tespit nesnesi
 * @param {{scene?:object|null}} [options]
 * @returns {{marked:boolean, parts:number, center:object|null,
 *   size:object|null, reason:string}}
 */
export function highlightRecordingStructure(detection, { scene = state.scene } = {}) {
  const empty = { marked: false, parts: 0, center: null, size: null, reason: "" };
  if (!scene || typeof scene.add !== "function") return { ...empty, reason: "sahne yok" };
  const root = recordingRootOf(scene) || null;
  removeRecordingChild(root, RECORDING_HIGHLIGHT_NAME);
  if (!detection) return { ...empty, reason: "seçim yok" };
  const structures = root?.getObjectByName?.(RECORDING_GROUP_NAME) || null;
  if (!structures) return { ...empty, reason: "gövde çizili değil" };
  const box = new THREE.Box3();
  let parts = 0;
  for (const bucket of structures.children) {
    for (const child of bucket.children || []) {
      if (child.userData?.drawn !== detection) continue;
      box.expandByObject(child);
      parts += 1;
    }
  }
  if (parts === 0) return { ...empty, reason: "gövde bulunamadı" };
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  // Gövdeye yapışmasın: en büyük kenarın %6'sı kadar pay (gösterim).
  const pad = Math.max(size.x, size.y, size.z) * 0.06;
  const geometry = new THREE.BoxGeometry(
    Math.max(size.x, 0.05) + pad,
    Math.max(size.y, 0.05) + pad,
    Math.max(size.z, 0.05) + pad,
  );
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({
      color: RECORDING_SELECTION_COLOR,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      // Gövdenin içinde kalsa da okunur: işaret gizlenmez.
      depthTest: false,
    }),
  );
  geometry.dispose();
  frame.position.copy(center);
  frame.name = RECORDING_HIGHLIGHT_NAME;
  frame.userData.recordingHighlight = true;
  ensureRecordingRoot(scene).add(frame);
  invalidate();
  return {
    marked: true,
    parts,
    center: { x: center.x, y: center.y, z: center.z },
    size: { x: size.x, y: size.y, z: size.z },
    reason: "",
  };
}

/** Seçim işaretini kaldır (satır seçimi temizlendi / yeni girdi). */
export function clearRecordingHighlight({ scene = state.scene } = {}) {
  return removeRecordingChild(recordingRootOf(scene), RECORDING_HIGHLIGHT_NAME);
}

/**
 * HOVER VURGUSU — CANLI 3B'nin ışıma payıyla AYNI görsel dil.
 *
 * YALNIZ `emissiveIntensity` tazelenir: gövde opaklığı NAKİL (reveal)
 * kanalınındır — `applyRevealProgress` onu her turda kendi tabanından yeniden
 * yazar (`recordingScene.js:991`), hover'ın opaklık artışı ölçümde eziliyordu
 * (0.4.719'da gerçek uygulamada görüldü: ışıma 0,8 → 1,65, opaklık sabit).
 * İki kanalı tek değişkende yarıştırmak yerine hover yalnız ışımayı kullanır;
 * sayı CANLI 3B'nin `BODY_HIGHLIGHT_EMISSIVE` değeridir (yeni eşik değil).
 * Seçim gövdenin içinde kalır: `highlightRecordingStructure` çerçevesi
 * KALDIRILMAZ; hover bitince TABAN ışıma geri yazılır.
 */
export const RECORDING_HOVER_EMISSIVE_ADD = 0.85;

/** Malzemenin hover öncesi ışıması (geri dönüşün tek kaynağı). */
const HOVER_BASE_KEY = "recordingHoverBase";

/** Gövde alt ağacındaki malzemeler (dizi malzeme dahil, paylaşan tek kez). */
function eachBodyMaterial(body, fn) {
  const seen = new Set();
  body?.traverse?.((node) => {
    const material = node?.material;
    const list = Array.isArray(material) ? material : (material ? [material] : []);
    for (const mat of list) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      fn(mat);
    }
  });
}

/** Tüm hover vurgularını TABAN değerlere döndür (yeni analiz/silinme/hover bitti). */
export function clearRecordingHover({ scene = state.scene } = {}) {
  const structures = recordingRootOf(scene)?.getObjectByName?.(RECORDING_GROUP_NAME) || null;
  let restored = 0;
  for (const bucket of structures?.children || []) {
    for (const child of bucket.children || []) {
      eachBodyMaterial(child, (mat) => {
        const base = mat.userData?.[HOVER_BASE_KEY];
        if (!base) return;
        if (Number.isFinite(base.emissiveIntensity)) mat.emissiveIntensity = base.emissiveIntensity;
        delete mat.userData[HOVER_BASE_KEY];
        restored += 1;
      });
    }
  }
  if (restored) invalidate();
  return restored;
}

/**
 * İMLECİN ÜSTÜNDEKİ gövdeyi vurgula (tıklanabilirlik önizlemesi).
 *
 * Kimlik TEK kuraldan: `userData.drawn` (seçim çerçevesiyle aynı). Konum/ölçü
 * hesaplanmaz. `null` hover'ı kaldırır; seçim çerçevesine dokunulmaz — seçili
 * gövde zaten çerçevesiyle işaretlidir (çağıran onu hover'a vermez).
 *
 * @param {object|null} detection
 * @param {{scene?:object|null}} [options]
 * @returns {{hovered:boolean, parts:number, reason:string}}
 */
export function hoverRecordingStructure(detection, { scene = state.scene } = {}) {
  const structures = recordingRootOf(scene)?.getObjectByName?.(RECORDING_GROUP_NAME) || null;
  if (!structures) return { hovered: false, parts: 0, reason: "gövde çizili değil" };
  clearRecordingHover({ scene });
  if (!detection) return { hovered: false, parts: 0, reason: "hover yok" };
  let parts = 0;
  for (const bucket of structures.children) {
    for (const child of bucket.children || []) {
      if (child.userData?.drawn !== detection) continue;
      parts += 1;
      eachBodyMaterial(child, (mat) => {
        if (mat.userData?.[HOVER_BASE_KEY]) return;
        const baseEmissive = Number(mat.emissiveIntensity);
        // Işıması olmayan malzeme (kesik kenar) dokunulmadan kalır.
        if (!Number.isFinite(baseEmissive)) return;
        mat.userData = {
          ...mat.userData,
          [HOVER_BASE_KEY]: { emissiveIntensity: baseEmissive },
        };
        mat.emissiveIntensity = baseEmissive + RECORDING_HOVER_EMISSIVE_ADD;
      });
    }
  }
  if (parts > 0) invalidate();
  return { hovered: parts > 0, parts, reason: parts > 0 ? "" : "gövde bulunamadı" };
}

/**
 * Yüzeyi göster/gizle (gösterim tercihi) — mevcut yüzeye hemen uygulanır.
 *
 * Kapatınca yalnız ölçülen manyetik yüzey gizlenir; gövdeler/sensör izi kalır.
 * Tercih modülde tutulur ki sonraki analizde yüzey aynı durumda doğsun.
 *
 * @param {boolean} visible
 * @param {{scene?:object|null}} [options]
 * @returns {boolean} uygulanan görünürlük
 */
export function setRecordingSurfaceVisible(visible, { scene = state.scene } = {}) {
  _surfaceVisible = visible !== false;
  const mesh = recordingRootOf(scene)?.getObjectByName?.(RECORDING_SURFACE_NAME);
  if (mesh) {
    mesh.visible = _surfaceVisible;
    invalidate();
  }
  return _surfaceVisible;
}

/** Yüzey görünürlük tercihi (salt okuma). */
export function recordingSurfaceVisible() {
  return _surfaceVisible;
}

/**
 * BOŞ HÜCRE İSKELETİ: ölçülmeyen hücrelerin yalnız KENARINI yüzeye ekler.
 *
 * "Boş alan çizilmez" kuralı (0.4.660) korunur — dolu yüzey yalnız ölçülen
 * hücrelerden kurulur. İskelet, ölçümün NEREDE olmadığını gösterir: dolgu yok,
 * yalnız ince soluk çerçeve. Kutu sayısı sınırı aşarsa hiç çizilmez.
 *
 * @returns {{empty:number, drawn:boolean}}
 */
function addEmptyCellSkeleton(mesh) {
  const view = mesh?.userData?.surfaceView;
  if (!view || !mesh.geometry) return { empty: 0, drawn: false };
  const res = Number(view.res) || 0;
  const filled = view.filled;
  if (!(res > 0) || !filled) return { empty: 0, drawn: false };
  const empty = filled.reduce((n, flag) => n + (flag ? 0 : 1), 0);
  if (empty === 0 || empty > EMPTY_CELL_SKELETON_MAX) return { empty, drawn: false };
  const params = mesh.geometry.parameters || {};
  const widthM = Number(params.width) || 0;
  const lengthM = Number(params.height) || 0;
  if (!(widthM > 0) || !(lengthM > 0)) return { empty, drawn: false };
  const stepW = widthM / res;
  const stepL = lengthM / res;
  const halfW = widthM / 2;
  const halfL = lengthM / 2;
  const points = [];
  for (let iy = 0; iy < res; iy += 1) {
    for (let ix = 0; ix < res; ix += 1) {
      const i = iy * res + ix;
      if (filled[i]) continue;
      // Hücre merkezi = yüzey vertex'i (aynı ızgara); köşeler ondan türetilir.
      const cx = -halfW + (ix + 0.5) * stepW;
      const cz = -halfL + (iy + 0.5) * stepL;
      const x0 = cx - stepW / 2;
      const x1 = cx + stepW / 2;
      const z0 = cz - stepL / 2;
      const z1 = cz + stepL / 2;
      const y = 0.004; // yüzeyin hemen üstü (z-fighting yok)
      points.push(
        x0, y, z0, x1, y, z0,
        x1, y, z0, x1, y, z1,
        x1, y, z1, x0, y, z1,
        x0, y, z1, x0, y, z0,
      );
    }
  }
  if (points.length === 0) return { empty, drawn: false };
  const skeleton = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3)),
    new THREE.LineBasicMaterial({
      color: 0x6b7a86,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  skeleton.name = "recordingSurfaceEmptyCells";
  skeleton.userData.emptyCellSkeleton = true;
  mesh.add(skeleton);
  return { empty, drawn: true };
}

/**
 * ÖLÇÜLEN manyetik yüzeyi 3B'ye çiz (2B plan + gövdelerle AYNI hücreler).
 *
 * Hücreler `buildDataGrid` çıktısıdır (`gx/gy` + `magnetic`); yüzey görseli
 * HİBRİT/CANLI 3D ile AYNI üreticiden gelir (`createMagneticSurface`) — ikinci
 * bir yüzey/kabartma kuralı yazılmaz. Renk aralığı ölçülen değerlerden seçilir
 * (`robustDisplayRange`), sabit bir nT aralığı uydurulmaz.
 *
 * @param {Array} cells — `radarDepthFromRecording().built.cells`
 * @param {{frame?:object|null, gridRes?:number, scene?:object|null,
 *   range?:number|null}} [options] `frame`: metraj varsa OPERATÖR çerçevesi
 *   (gövdeler metre uzayındaysa yüzey de metre uzayındadır).
 * @returns {{drawn:number, cells:number, measured:number, total:number,
 *   coverage:number|null, emptySkeleton:boolean, range:number|null, reason:string}}
 */
export function drawRecordingSurface(cells = [], {
  frame = null, gridRes = 0, scene = state.scene, range = null,
} = {}) {
  const list = (Array.isArray(cells) ? cells : []).filter((cell) => cell && typeof cell === "object");
  if (!scene || typeof scene.add !== "function") {
    return {
      drawn: 0, cells: 0, measured: 0, total: 0, coverage: null,
      emptySkeleton: false, range: null, reason: "sahne yok",
    };
  }
  removeRecordingChild(recordingRootOf(scene), RECORDING_SURFACE_NAME);
  if (list.length === 0) {
    return {
      drawn: 0, cells: 0, measured: 0, total: 0, coverage: null,
      emptySkeleton: false, range: null, reason: "yüzey hücresi yok",
    };
  }
  const values = list
    .map((cell) => Number(cell.magnetic ?? cell.nT))
    .filter((value) => Number.isFinite(value));
  const wanted = Number(range);
  const resolvedRange = Number.isFinite(wanted) && wanted > 0 ? wanted : robustDisplayRange(values);
  const mesh = createMagneticSurface(
    list,
    frame || 30,
    resolvedRange,
    Math.max(0, Math.floor(Number(gridRes) || 0)),
    // Yalnız ÖLÇÜLEN hücreye değen dörtgenler çizilir: veri olmayan alan
    // "boş cam tepsi" gibi tüm çerçeveyi kaplamaz (0.4.660).
    { measuredOnly: true },
  );
  mesh.name = RECORDING_SURFACE_NAME;
  // ALTINDAKİ GÖVDELER GÖRÜNSÜN: yüzey derinlik yazarsa gövdeler yüzeyin
  // altında kalır ve "obje çizilmiyor" okunur (CANLI 3D portesinin aynı
  // gerekçesi). Opaklık da bir tık düşürülür; ölçülen renkler DEĞİŞMEZ.
  if (mesh.material) {
    mesh.material.depthWrite = false;
    mesh.material.opacity = Math.min(Number(mesh.material.opacity) || 0.7, 0.55);
    mesh.material.needsUpdate = true;
  }
  // BOŞ HÜCRE İSKELETİ + KAPSAMA: dolgu değişmez, yalnız ölçümün olmadığı
  // hücrelerin çerçevesi ve sayısal kapsama panelde okunur.
  const skeleton = addEmptyCellSkeleton(mesh);
  const view = mesh.userData.surfaceView || {};
  // `filled` bir Uint8Array'dir (Array DEĞİL): `Array.isArray` burada false
  // döner ve kapsama sessizce 0 olurdu — tip değil, `reduce` yeteneği sorulur.
  const filledCount = view.filled && typeof view.filled.reduce === "function"
    ? view.filled.reduce((n, flag) => n + (flag ? 1 : 0), 0)
    : 0;
  const total = (Number(view.res) || 0) ** 2 || (Number(view.values?.length) || 0);
  mesh.visible = _surfaceVisible;
  ensureRecordingRoot(scene).add(mesh);
  invalidate();
  return {
    drawn: 1,
    cells: list.length,
    measured: filledCount,
    total,
    coverage: total > 0 ? filledCount / total : null,
    emptySkeleton: skeleton.drawn,
    range: resolvedRange,
    reason: "",
  };
}

/**
 * Derinlik ölçeğinin çentik aralığı (birim) — okunur sayıda çentik için.
 *
 * GÖSTERİM kararıdır: derinliği 2–10 aralığa böler; ölçüm değildir.
 * @param {number} depthM — ölçülen derinlik (pozitif)
 * @returns {number}
 */
export function depthTickStep(depthM) {
  const depth = Number(depthM);
  if (!(depth > 0)) return 1;
  for (const step of [0.5, 1, 2, 5, 10, 20, 50]) {
    if (depth / step <= 10) return step;
  }
  return 100;
}

/**
 * DERİNLİK ÖLÇEĞİ: yüzeyden en derin tespit merkezine inen düşey cetvel.
 *
 * Neden gerekli: 3B'de derinlik ekseni perspektifle okunamaz; "ne kadar
 * derinde?" sorusunun sahnede bir karşılığı yoktu. Cetvel ölçülen y
 * merkezlerinden kurulur (uydurma derinlik yok), çentik aralığı gösterimdir.
 * Yüzeyin altında tespit yoksa çizilmez.
 *
 * @param {Array} structures — çizilen tespitler (ölçülen y)
 * @param {{scene?:object|null, unit?:string}} [options]
 * @returns {{drawn:boolean, depthM:number, tickM:number, ticks:number, reason:string}}
 */
export function drawRecordingDepthScale(structures = [], {
  scene = state.scene, unit = "",
} = {}) {
  const empty = { drawn: false, depthM: 0, tickM: 0, ticks: 0, reason: "" };
  if (!scene || typeof scene.add !== "function") return { ...empty, reason: "sahne yok" };
  const root = recordingRootOf(scene);
  removeRecordingChild(root, RECORDING_DEPTH_SCALE_NAME);
  const ys = (Array.isArray(structures) ? structures : [])
    .map((structure) => Number(structure?.y))
    .filter((value) => Number.isFinite(value));
  if (ys.length === 0) return { ...empty, reason: "ölçülen derinlik yok" };
  const deepest = Math.min(...ys);
  if (!(deepest < -0.05)) return { ...empty, reason: "yüzey altında tespit yok" };
  const bounds = planBoundsOf(structures);
  // Cetvel planın sol-ön köşesinin 1 birim dışında durur: gövdelerin üstüne
  // binmez, kadrajda kalır (gösterim yerleşimi).
  const x = bounds.minX - 1;
  const z = bounds.minZ;
  const tickM = depthTickStep(Math.abs(deepest));
  const tickLen = 0.45;
  const points = [
    new THREE.Vector3(x, 0, z), new THREE.Vector3(x, deepest, z),
  ];
  for (let y = 0; y >= deepest - 1e-9; y -= tickM) {
    points.push(
      new THREE.Vector3(x, y, z),
      new THREE.Vector3(x + tickLen, y, z),
    );
  }
  const gauge = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({
      color: 0xe2eeff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  gauge.name = RECORDING_DEPTH_SCALE_NAME;
  gauge.userData.depthScale = true;
  // Birim yalnız künyede okunur (panel notu); geometri birim-nötrdür.
  gauge.userData.unit = unit || "";
  ensureRecordingRoot(scene).add(gauge);
  invalidate();
  return {
    drawn: true,
    depthM: Math.abs(deepest),
    tickM,
    ticks: Math.floor(Math.abs(deepest) / tickM) + 1,
    reason: "",
  };
}

// Tek animasyon: yeni çizim öncekini durdurur (çift hız/çift prob olmaz).
let _deviceRaf = null;
let _devicePlay = null;
// Oynatma hızı çarpanı OPERATÖR TERCİHİDİR: yeni analizde sıfırlanmaz
// (0,5×/1×/2× yalnız gösterim hızıdır, ölçümü değiştirmez).
let _transportSpeedScale = 1;

/** Cihaz animasyonunu durdur (yeni çizim, temizlik, sekme çıkışı). */
export function stopRecordingDevice() {
  if (_deviceRaf != null && typeof globalThis.cancelAnimationFrame === "function") {
    globalThis.cancelAnimationFrame(_deviceRaf);
  }
  _deviceRaf = null;
  _devicePlay = null;
}

/**
 * Yol üzerinde `travelled` metresinin SEGMENTİ (tek yer).
 * Segment her çağrıda baştan taranır: geri/ileri sarma segment durumu
 * tutmadan da doğru çalışır (iz en fazla `maxPoints` = 4000 nokta).
 */
function locateOnTrack(stateOf, travelled) {
  const { distances } = stateOf;
  let segment = 0;
  while (segment < distances.length - 2 && travelled > distances[segment + 1]) segment += 1;
  const span = distances[segment + 1] - distances[segment];
  const t = span > 0 ? (travelled - distances[segment]) / span : 0;
  return { segment, t: Math.max(0, Math.min(1, t)) };
}

/** İz noktalarının SATIR ORANI (0..1) — `row`/`rows` varsa gerçek satır, yoksa indeks. */
function rowFractionsOf(points, count) {
  return points.map((point, i) => {
    const row = Number(point?.row);
    const rows = Number(point?.rows);
    if (Number.isFinite(row) && rows > 1) return Math.max(0, Math.min(1, row / (rows - 1)));
    return count > 1 ? i / (count - 1) : 0;
  });
}

/**
 * Saatin İLERLEME ORANI (0..1) — eksen sahnenin `progressMode`udur.
 *
 * `distance`: oynatma konumu / toplam yol (bugüne kadarki davranış).
 * `index`: ulaşılan noktanın SATIR ORANI — ÖLÇÜLEN x/y yokken (iz göreli
 * yürüyüş izi ya da tarama sırası ızgarasıdır) mesafe oranı adım varsayımına/
 * ızgara yuvarlamasına bağlı kalıyordu; satır sırası zaman kadansına yakındır
 * (sondayla ölçüldü: `scripts/clockArrivalProbe.mjs`).
 */
/**
 * Kare indeksi — ÇİZİLEN iz noktası (0..n−1): geçilmiş son nokta.
 *
 * Kare adımı bu indeksten yürür: düzensiz aralıklı izde "eşit mesafe"
 * varsayımı yok; her adım bir ÖLÇÜLEN konuma oturur.
 */
function frameIndexOf(stateOf, travelled = stateOf?.travelled) {
  const distances = stateOf?.distances;
  if (!Array.isArray(distances) || distances.length === 0) return 0;
  const reached = Math.max(0, Number(travelled) || 0);
  let index = 0;
  while (index + 1 < distances.length && reached + 1e-9 >= distances[index + 1]) index += 1;
  return index;
}

function progressAt(stateOf, travelled) {
  if (stateOf.progressMode !== "index") {
    return stateOf.total > 0 ? Math.max(0, Math.min(1, travelled / stateOf.total)) : 0;
  }
  const { segment, t } = locateOnTrack(stateOf, travelled);
  const from = stateOf.rowFractions[segment] ?? 0;
  const to = stateOf.rowFractions[segment + 1] ?? from;
  return Math.max(0, Math.min(1, from + (to - from) * t));
}

/** Probu yol üzerinde `travelled` metresine koy (tek yerleştirme kuralı). */
function placeProbe(stateOf, travelled) {
  const { positions } = stateOf;
  const { segment, t } = locateOnTrack(stateOf, travelled);
  const from = positions[segment];
  const to = positions[segment + 1] || from;
  stateOf.probe.position.set(
    from.x + (to.x - from.x) * t,
    1.15,
    from.z + (to.z - from.z) * t,
  );
  applyReveal(stateOf, travelled);
}

/**
 * CİHAZ İZİYLE EŞ ZAMANLI BULUNTU: her yapı, probun iz üzerinde ona EN YAKIN
 * geçtiği mesafede "açılır".
 *
 * Saf hesap: iz noktaları + yapı merkezleri → yapı başına mesafe (m). İz yoksa
 * boş liste döner (hiçbir yapı kısılmaz).
 *
 * @param {Array<{x:number,z:number}>} structures
 * @param {Array<{x:number,z:number}>} track
 * @returns {Array<{index:number, atM:number}>}
 */
export function revealSpec(structures = [], track = []) {
  const points = (Array.isArray(track) ? track : [])
    .map((point) => ({ x: Number(point?.x), z: Number(point?.z) }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.z));
  if (points.length === 0) return [];
  const distances = [0];
  for (let i = 1; i < points.length; i += 1) {
    distances.push(distances[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }
  return (Array.isArray(structures) ? structures : []).map((structure, index) => ({
    index,
    atM: distanceAlongTrack(Number(structure?.x), Number(structure?.z), points, distances),
  }));
}

/**
 * İz üzerinde yapıya EN YAKIN noktanın yürüyüş mesafesi (m).
 *
 * Nokta yalnız örneklenmiş bir köşedir; iki köşe arasındaki geçiş bu yüzden
 * SEGMENTE izdüşümle bulunur (yalnız en yakın köşeyi seçmek düz hatta ikiye
 * bölünen mesafede yanlış — 0 — mesafe veriyordu).
 */
function distanceAlongTrack(x, z, points, distances) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  let bestDistance = Infinity;
  let atM = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const ax = points[i].x;
    const az = points[i].z;
    const dx = points[i + 1].x - ax;
    const dz = points[i + 1].z - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0
      ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2))
      : 0;
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d = Math.hypot(px - x, pz - z);
    if (d < bestDistance) {
      bestDistance = d;
      atM = distances[i] + t * Math.sqrt(len2);
    }
  }
  return atM;
}

/**
 * Bir nesnenin opaklık taşıyan TÜM malzemeleri (mesh · çizgi · halka).
 *
 * Eski toplayıcı yalnız `isMesh` geziyordu: kesikli kenar (`LineSegments`),
 * gömülme kılavuzları ve ayak izi halkası reveal'de SOLMUYORDU (operatör
 * bildirimi). Görsel parça ayrımı yapılmaz — hangi düğüm opaklık taşıyorsa
 * çarpana girer. Malzeme başına TEK kayıt (paylaşılan malzeme iki kez
 * çarpılırsa kare kare sönerdi).
 */
function opacityMaterialsOf(object) {
  const materials = [];
  const seen = new Set();
  object?.traverse?.((node) => {
    if (!node.material) return;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of list) {
      if (!mat || typeof mat.opacity !== "number" || seen.has(mat)) continue;
      seen.add(mat);
      materials.push({ mat, base: mat.opacity });
    }
  });
  return materials;
}

/**
 * Sahnede çizili yapıları ve onların "açılma" mesafelerini topla.
 * Malzemelerin TABAN opaklığı bir kez saklanır; her karede çarpan uygulanır.
 */
function collectRevealTargets(scene, positions, distances) {
  const structures = recordingRootOf(scene)?.getObjectByName?.(RECORDING_GROUP_NAME);
  if (!structures) return [];
  const targets = new Map();
  for (const bucket of structures.children) {
    for (const child of bucket.children || []) {
      const drawn = child.userData?.drawn;
      if (!drawn) continue;
      const x = Number(drawn.x);
      const z = Number(drawn.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const atM = distanceAlongTrack(x, z, positions, distances);
      const materials = opacityMaterialsOf(child);
      if (materials.length > 0) targets.set(child, { atM, materials });
    }
    // Yapının DIŞINDA yaşayan görsel parçalar (gömülme kılavuzu + yüzey
    // çerçevesi, ayak izi halkası) sahibiyle aynı çarpanı alır.
    for (const child of bucket.children || []) {
      const owner = child.userData?.burialFor || child.userData?.footprintRingFor;
      if (!owner) continue;
      const target = targets.get(owner);
      if (!target) continue;
      target.materials.push(...opacityMaterialsOf(child));
    }
  }
  return [...targets.values()];
}

/**
 * Geçilmiş yapılar tam okunur, geçilmemişler `REVEAL_DIM_FACTOR` ile soluk kalır.
 * Hiçbir yapı GİZLENMEZ: analiz sonucu kaybolmaz, yalnız "henüz geçilmedi"
 * durumu okunur. İz yoksa (reveal boş) hiçbir malzemeye dokunulmaz.
 */
function applyReveal(stateOf, travelled) {
  const targets = stateOf?.reveal;
  if (!targets?.length) return;
  const reached = Number(travelled) || 0;
  for (const target of targets) {
    const factor = reached + 1e-9 >= target.atM ? 1 : REVEAL_DIM_FACTOR;
    for (const item of target.materials) item.mat.opacity = item.base * factor;
  }
}

/** Probun yanından geçtiği yapı sayısı (reveal ilerlemesi). */
function revealedCountOf(stateOf, travelled = 0) {
  const targets = stateOf?.reveal;
  if (!Array.isArray(targets) || targets.length === 0) return 0;
  const reached = Number(travelled) || 0;
  let count = 0;
  for (const target of targets) {
    if (reached + 1e-9 >= target.atM) count += 1;
  }
  return count;
}

/**
 * Taşıma durumunun panel için salt-okunur kopyası.
 * `ready:false` → çizilmiş sensör izi yok (taşıma düğmeleri kapalı).
 */
export function recordingDeviceState() {
  const stateOf = _devicePlay;
  if (!stateOf) {
    return {
      ready: false,
      playing: false,
      travelledM: 0,
      totalM: 0,
      durationS: 0,
      speedMps: RECORDING_DEVICE_SPEED_MPS,
      speedScale: _transportSpeedScale,
      progressMode: null,
      progress: 0,
      // Reveal ilerlemesi: çizili iz yoksa "geçilen 0/0 yapı" denmez —
      // panel `ready` kapısını okur.
      revealed: 0,
      structures: 0,
    };
  }
  return {
    ready: true,
    playing: !!stateOf.playing,
    travelledM: stateOf.travelled,
    totalM: stateOf.total,
    // KARE = çizilen iz noktası (kayıt satırı değil): adım görünür konumlar
    // arasında atar, düzgün-aralık varsayımı yok.
    frameIndex: frameIndexOf(stateOf, stateOf.travelled),
    frameCount: stateOf.positions.length,
    durationS: stateOf.durationS,
    // Efektif hız = taban hız × çarpan (saat bu hızdan türetilir).
    speedMps: stateOf.speed * stateOf.speedScale,
    speedScale: stateOf.speedScale,
    // Saatin ekseni ve o andaki oranı: panel ikinci bir hesap yazmaz.
    progressMode: stateOf.progressMode,
    progress: progressAt(stateOf, stateOf.travelled),
    // EŞ ZAMANLI BULUNTU İLERLEMESİ: kaç yapının yanından geçildi / kaç yapı
    // var. Reveal çarpanıyla AYNI hedeften sayılır — ikinci bir eşik yok.
    revealed: revealedCountOf(stateOf, stateOf.travelled),
    structures: stateOf.reveal?.length || 0,
  };
}

function emitTransport(stateOf) {
  if (typeof stateOf?.onProgress === "function") stateOf.onProgress(recordingDeviceState());
}

/**
 * Oynatma döngüsü — 30 fps kare kapısı ve TEK geçiş.
 * Kare atlanırken `invalidate()` çağrılmaz; yol bitince döngü kapanır.
 */
function frameLoop(now) {
  const stateOf = _devicePlay;
  if (!stateOf || !stateOf.playing) return;
  const frameMs = 1000 / RECORDING_DEVICE_FPS;
  if (stateOf.last !== null && now - stateOf.last < frameMs) {
    _deviceRaf = requestAnimationFrame(frameLoop);
    return;
  }
  const dt = stateOf.last === null ? 0 : now - stateOf.last;
  stateOf.last = now;
  stateOf.travelled = clampTransportM(
    stateOf.travelled + (dt / 1000) * stateOf.speed * stateOf.speedScale,
    stateOf.total,
  );
  placeProbe(stateOf, stateOf.travelled);
  invalidate();
  emitTransport(stateOf);
  if (stateOf.travelled >= stateOf.total) {
    stateOf.playing = false;
    stateOf.last = null;
    _deviceRaf = null;
    return;
  }
  _deviceRaf = requestAnimationFrame(frameLoop);
}

/** Cihaz izini oynat (sondaysa baştan). Çizilmiş iz yoksa `false`. */
export function playRecordingDevice() {
  const stateOf = _devicePlay;
  if (!stateOf) return false;
  if (stateOf.playing) return true;
  if (stateOf.travelled >= stateOf.total) {
    stateOf.travelled = 0;
    placeProbe(stateOf, 0);
  }
  stateOf.playing = true;
  stateOf.last = null;
  _deviceRaf = requestAnimationFrame(frameLoop);
  emitTransport(stateOf);
  return true;
}

/** Oynatmayı duraklat — prob bulunduğu yerde kalır. */
export function pauseRecordingDevice() {
  if (_deviceRaf != null && typeof globalThis.cancelAnimationFrame === "function") {
    globalThis.cancelAnimationFrame(_deviceRaf);
  }
  _deviceRaf = null;
  const stateOf = _devicePlay;
  if (!stateOf) return false;
  stateOf.playing = false;
  stateOf.last = null;
  emitTransport(stateOf);
  return true;
}

/** Durdur: oynatmayı kes ve izin BAŞINA dön. */
export function resetRecordingDevice() {
  const stateOf = _devicePlay;
  if (!stateOf) return false;
  pauseRecordingDevice();
  stateOf.travelled = 0;
  placeProbe(stateOf, 0);
  invalidate();
  emitTransport(stateOf);
  return true;
}

/** Zaman akışında bir mesafeye sar; oynatma sürüyorsa sürer. */
export function seekRecordingDevice(distanceM) {
  const stateOf = _devicePlay;
  if (!stateOf) return false;
  stateOf.travelled = clampTransportM(distanceM, stateOf.total);
  // Oynatma sürüyorsa bir sonraki kare bu noktadan devam eder (zıplama yok).
  stateOf.last = null;
  placeProbe(stateOf, stateOf.travelled);
  invalidate();
  emitTransport(stateOf);
  return true;
}

/**
 * Kare adımı: çizilen izde bir ÖNCEKİ/SONRAKİ noktaya otur.
 *
 * Kare = ölçülen konum; adım mesafesi noktalar arasındaki GERÇEK uzunluktur
 * (düzensiz aralıkta düzgün varsayım yok). Oynatma sürüyorsa durdurulmaz —
 * panel kare adımında duraklatır.
 *
 * @param {number} direction -1 geri · +1 ileri
 * @returns {boolean} taşıma hazır değilse `false`
 */
export function stepRecordingDeviceFrame(direction) {
  const stateOf = _devicePlay;
  if (!stateOf) return false;
  const step = Number(direction) < 0 ? -1 : 1;
  const target = Math.max(
    0,
    Math.min(stateOf.positions.length - 1, frameIndexOf(stateOf, stateOf.travelled) + step),
  );
  return seekRecordingDevice(stateOf.distances[target]);
}

/** Geri/ileri sar: `seconds` GÖSTERİM saniyesi (iz hızıyla metreye çevrilir). */
export function stepRecordingDevice(seconds) {
  const stateOf = _devicePlay;
  if (!stateOf) return false;
  const delta = Number(seconds);
  if (!Number.isFinite(delta)) return false;
  return seekRecordingDevice(stateOf.travelled + delta * stateOf.speed * stateOf.speedScale);
}

/**
 * Oynatma hızını değiştir (0,5× · 1× · 2×).
 *
 * Hız yalnız GÖSTERİM hızıdır: süre/saat yeniden türetilir, ölçüm değişmez.
 * Tercih yeni analizde de korunur (`_transportSpeedScale`).
 *
 * @param {number} multiplier
 * @returns {number} uygulanan çarpan
 */
export function setRecordingDeviceSpeed(multiplier) {
  const scale = normaliseTransportSpeed(multiplier);
  _transportSpeedScale = scale;
  const stateOf = _devicePlay;
  if (!stateOf) return scale;
  stateOf.speedScale = scale;
  stateOf.durationS = transportDurationS(stateOf.total, stateOf.speed * scale);
  // Hız bir sonraki karede uygulanır; birikmiş `last` farkı zıplama yapmasın.
  stateOf.last = null;
  emitTransport(stateOf);
  return scale;
}

/**
 * CİHAZ İZİ: kaydın yürüyüş yolunu çiz ve sanal probu yol boyunca yürüt.
 *
 * Gövde ÜRETİM modelidir (`live/probeRadarView.createVirtualProbeGroup`) —
 * ikinci bir cihaz modeli yazılmaz. İz noktaları `recordingTrackOf`tan gelir;
 * yani işaret tespitlerle AYNI sahne uzayındadır (metraj varsa metre).
 *
 * @param {Array<{x:number,z:number}>} track — sahne uzayında sıralı iz
 * @param {{scene?:object|null, speedMps?:number, autoplay?:boolean,
 *   onProgress?:(state:object)=>void, progressMode?:"distance"|"index"}} [options]
 *   `autoplay`: yeni analizde iz kendiliğinden yürür (taşıma düğmeleri devralır);
 *   `onProgress`: çizilen her karede taşıma durumu — panelin gösterim saati
 *   buradan tazelenir; `progressMode`: saatin ekseni — `index` YALNIZ ölçülen
 *   x/y yokken kullanılır (göreli yürüyüş izi ya da tarama sırası ızgarası).
 * @returns {{drawn:boolean, points:number, lengthM:number, durationS:number,
 *   reason:string}}
 */
export function drawRecordingDevice(track = [], {
  scene = state.scene,
  speedMps = RECORDING_DEVICE_SPEED_MPS,
  autoplay = true,
  onProgress = null,
  progressMode = "distance",
} = {}) {
  const mode = progressMode === "index" ? "index" : "distance";
  // `row`/`rows` KORUNUR: satır ekseni buradan kurulur (tekrar atılsa da
  // noktanın ham satır numarası kaybolmaz).
  const points = (Array.isArray(track) ? track : [])
    .map((point) => ({
      x: Number(point?.x),
      z: Number(point?.z),
      row: Number(point?.row),
      rows: Number(point?.rows),
    }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.z));
  if (!scene || typeof scene.add !== "function") {
    return { drawn: false, points: points.length, lengthM: 0, durationS: 0, reason: "sahne yok" };
  }
  stopRecordingDevice();
  removeRecordingChild(recordingRootOf(scene), RECORDING_DEVICE_NAME);
  if (points.length < 2) {
    return { drawn: false, points: points.length, lengthM: 0, durationS: 0, reason: "sensör izi yok" };
  }

  // Yol yüzeyin KABARTMA TAVANININ (`gridRender.SURFACE_RISE_M` = 0,8 m)
  // üstünde yürür: tepe hücrelerinde çizgi kaybolmaz.
  const positions = points.map((point) => new THREE.Vector3(point.x, 0.95, point.z));
  const distances = [0];
  let total = 0;
  for (let i = 1; i < positions.length; i += 1) {
    total += positions[i].distanceTo(positions[i - 1]);
    distances.push(total);
  }
  if (!(total > 0)) {
    return { drawn: false, points: points.length, lengthM: 0, durationS: 0, reason: "iz uzunluğu yok" };
  }

  const group = new THREE.Group();
  group.name = RECORDING_DEVICE_NAME;
  const path = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(positions),
    new THREE.LineBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  path.name = "recordingDevicePath";
  group.add(path);
  // ÜRETİM prob gövdesi; tutuş yüksekliği modelin kendi değeridir (1,15 m).
  const probe = createVirtualProbeGroup();
  // Geniş metraj çerçevesinde (10–30 m) cihaz gövdesi küçük kalıyordu:
  // gösterim ölçeği büyütülür — ölçüm değil, görünürlük.
  probe.scale.setScalar(1.5);
  probe.position.set(positions[0].x, 1.15, positions[0].z);
  group.add(probe);
  ensureRecordingRoot(scene).add(group);
  invalidate();

  const speed = Number(speedMps) > 0 ? Number(speedMps) : RECORDING_DEVICE_SPEED_MPS;
  _devicePlay = {
    probe,
    positions,
    distances,
    // Saatin ekseni: `index` → ulaşılan noktanın satır oranı.
    progressMode: mode,
    rowFractions: rowFractionsOf(points, points.length),
    total,
    speed,
    speedScale: _transportSpeedScale,
    durationS: transportDurationS(total, speed * _transportSpeedScale),
    travelled: 0,
    playing: false,
    last: null,
    // Cihaz iziyle eş zamanlı buluntu: yapı başına açılma mesafesi + taban
    // opaklıklar (çizim bittikten sonra burada bir kez toplanır).
    reveal: collectRevealTargets(scene, positions, distances),
    onProgress: typeof onProgress === "function" ? onProgress : null,
  };
  // İLK KARE DETERMİNİSTİK: reveal çarpanı ÇİZİM ANINDA uygulanır. Eskiden
  // yalnız prob hareket edince uygulanıyordu; ilk kare tam opak doğuyor, ilk
  // taşıma adımında soluklaşıyordu (gözlemlenen sıra/yarış). Artık çizimden
  // sonraki ilk kare "henüz geçilmedi" durumunu SÖYLER.
  applyReveal(_devicePlay, 0);
  if (autoplay) playRecordingDevice();
  return {
    drawn: true,
    points: points.length,
    lengthM: Number(total.toFixed(2)),
    durationS: _devicePlay.durationS,
    progressMode: mode,
    reason: "",
  };
}

/**
 * 3B KADRAJ çerçevesi: çizilen tespitlerin ÖLÇÜLEN kutusu (x/z ayak izi +
 * derinlik y). Kamera yalnız 2B plana odaklanırsa derindeki gövdeler (ör.
 * KAYIT ANALİZİ'nde 13 m'deki tünel) görünür alanın DIŞINDA kalır — "dar
 * alan" geri bildirimi (0.4.658). Ölçü yoksa o eksende katkı yapılmaz.
 *
 * @returns {{cx:number, cy:number, cz:number, radiusM:number}|null}
 */
export function structureFrame3D(structures = [], { track = [] } = {}) {
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const list = (Array.isArray(structures) ? structures : []).filter((s) => s && typeof s === "object");
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let seen = false;
  for (const s of list) {
    const x = num(s.x);
    const z = num(s.z);
    if (x === null || z === null) continue;
    const w = Math.max(0, num(s.widthM) ?? 0);
    const l = Math.max(0, num(s.lengthM) ?? 0);
    const y = num(s.y) ?? 0;
    const h = Math.max(0, num(s.heightM) ?? 0);
    minX = Math.min(minX, x - w / 2); maxX = Math.max(maxX, x + w / 2);
    minZ = Math.min(minZ, z - l / 2); maxZ = Math.max(maxZ, z + l / 2);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y + h);
    seen = true;
  }
  // CİHAZ İZİ DE KADRAJA GİRER (operatör: "cihaz ve obje nerede duruyorsa orada
  // görünsün"): iz yapıların dışına taşarsa yalnız yapıya oturan kamera cihazı
  // ekran dışında bırakıyordu (ölçüm: yapı kutusu r≈6,7 m, iz 22×15 m).
  // İz noktaları zaten yapı/track AYNI sahne uzayındadır; ikinci öteleme yok.
  for (const p of (Array.isArray(track) ? track : [])) {
    const x = num(p?.x);
    const z = num(p?.z);
    if (x === null || z === null) continue;
    // Cihaz yolu yüzeyin üstünde yürür (`drawRecordingDevice` y=0,95); dikey
    // kadraj da bu yüksekliği içerir, uydurma derinlik eklenmez.
    const y = num(p?.y) ?? 0.95;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    minY = Math.min(minY, 0); maxY = Math.max(maxY, y);
    seen = true;
  }
  if (!seen) return null;
  const dx = maxX - minX;
  const dy = Math.max(0, maxY - minY);
  const dz = maxZ - minZ;
  if (!(dx > 0) && !(dz > 0) && !(dy > 0)) return null;
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    cz: (minZ + maxZ) / 2,
    // Yarıçap: plan köşegeni + dikey aralık (hipotenüs DEĞİL — derinlik
    // baskın çıkıp planı küçültmesin). Gösterim kararı, ölçüm değil.
    radiusM: (Math.hypot(dx, dz) + dy) / 2,
  };
}

/**
 * KAYIT ANALİZİ kadraj KARARI — otomatik mi, hiç mi (tek yer).
 *
 * Varsayılan OTOMATİKTİR (0.4.658 "dar alan" düzeltmesi): her yeni analizde
 * kamera çizilen yapılara oturur. Operatör anahtarı kapattığında `null` döner
 * ve kamera YERİNDE kalır — elle döndürülen görünüm yeni analizde bozulmaz.
 * Tek seferlik `⛶ Tümünü sığdır` düğmesi `autoFrame: true` ile çağırır.
 *
 * @param {Array} structures — çizilen tespitler (ölçülen kutu)
 * @param {{autoFrame?:boolean, track?:Array<{x:number,z:number}>}} [options]
 *   `false` → kadraj kurulmaz; `track` → sensör izi de kadraja girer (cihaz ve
 *   objeler AYNI sahnede, gerçek yerlerinde görünür)
 * @returns {{cx:number, cy:number, cz:number, radiusM:number}|null}
 */
export function recordingFramePlan(structures = [], { autoFrame = true, track = [] } = {}) {
  if (autoFrame === false) return null;
  return structureFrame3D(structures, { track });
}

/**
 * Ölçülen ayak izlerinin sınırları (2B plan ölçeği).
 * @returns {{minX:number,maxX:number,minZ:number,maxZ:number,widthM:number,lengthM:number}}
 */
export function planBoundsOf(structures = []) {
  const list = (Array.isArray(structures) ? structures : []).filter((s) => s && typeof s === "object");
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of list) {
    const x = num(s.x);
    const z = num(s.z);
    if (x === null || z === null) continue;
    const w = num(s.widthM) ?? 0;
    const l = num(s.lengthM) ?? 0;
    minX = Math.min(minX, x - w / 2);
    maxX = Math.max(maxX, x + w / 2);
    minZ = Math.min(minZ, z - l / 2);
    maxZ = Math.max(maxZ, z + l / 2);
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 0, minZ: 0, maxZ: 0, widthM: 0, lengthM: 0 };
  }
  return { minX, maxX, minZ, maxZ, widthM: maxX - minX, lengthM: maxZ - minZ };
}

/**
 * 2B plan tuvalinde piksel → plan koordinatı (tespit uzayı).
 *
 * Tuval, ÖLÇÜLEN ayak izlerinin sınırlarına oturur (`planBoundsOf`);
 * operatörün plandan referans seçebilmesi için ters eşleme TEK yerde burada
 * durur — panel kendi ölçek hesabını yazmaz.
 *
 * @param {{width:number, height:number}} size — tuval pikseli
 * @param {number} px
 * @param {number} py
 * @param {{minX:number,maxX:number,minZ:number,maxZ:number,widthM:number,lengthM:number}} bounds
 * @param {{padPx?:number}} [options]
 * @returns {{x:number, z:number}|null} tuval/ölçek okunamazsa `null`
 */
export function planPointAt({ width = 0, height = 0 } = {}, px = 0, py = 0, bounds = null, { padPx = PLAN_PAD_PX } = {}) {
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0) || !(h > 0) || !bounds) return null;
  const pad = Math.max(4, Number(padPx) || PLAN_PAD_PX);
  const spanX = Math.max(Number(bounds.widthM) || 0, 0.5);
  const spanZ = Math.max(Number(bounds.lengthM) || 0, 0.5);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
  if (!(scale > 0)) return null;
  return {
    x: Number(bounds.minX) + (Number(px) - pad) / scale,
    // Çizimde +Z yukarıdır (`toPy`); ters eşleme aynı yönü korur.
    z: Number(bounds.minZ) + (h - pad - Number(py)) / scale,
  };
}

const hexOf = (value) => (
  Number.isFinite(Number(value))
    ? `#${Number(value).toString(16).padStart(6, "0")}`
    : "#8899aa"
);

/**
 * 2B plan: ölçülen ayak izleri (+Y yukarı — canlı 2B haritayla aynı yön).
 * Görsel dil `recordingStyle`ten: aday soluk dolgu + kesikli kontur.
 *
 * @param {object|null} canvas
 * @param {{draw?:Array, candidate?:Array}|Array} groups
 * Şekiller TABLO numarasıyla numaralanır ve seçili satırın şekli ayrı konturla
 * işaretlenir: operatör "tablodaki #3 hangi şekil?" sorusunu sayıdan yanıtlar.
 * Numara kaynağı çağırandır (tablo indeksi) — plan kendi sırasını numaralamaz.
 *
 * @param {{ctx?:object|null, padPx?:number, reference?:{x:number,z:number}|null,
 *   unit?:string, numbers?:Map<object,number>|null, selected?:object|null}} [options]
 *   `reference`: seçili referans noktası (tespitlerle AYNI birim) — artı işareti
 *   olarak çizilir; verilmezse hiçbir şey eklenmez (varsayılan ilk ölçüm de
 *   yalnız notta yazar, planda ayrı işaret istemez).
 *   `numbers`: tespit nesnesi → TABLO numarası (1 tabanlı) haritası; yoksa sayı
 *   çizilmez (eski davranış). `selected`: seçili tespit nesnesi (kimlik) —
 *   çevresine kalın `RECORDING_SELECTION_COLOR` kontur çizilir.
 * @returns {{drawn:number, draw:number, candidate:number, strongest:number,
 *   numbers:number, highlighted:number|null, bounds:object}}
 */
export function paintRecordingPlan(canvas, groups = {}, {
  ctx = null, padPx = PLAN_PAD_PX, reference = null, unit = "",
  numbers = null, selected = null,
} = {}) {
  const input = Array.isArray(groups) ? { draw: groups, candidate: [] } : (groups || {});
  const draw = (Array.isArray(input.draw) ? input.draw : []).filter((s) => s && typeof s === "object");
  const candidate = (Array.isArray(input.candidate) ? input.candidate : []).filter((s) => s && typeof s === "object");
  // EN GÜÇLÜ ADAY: planda da ayrı liste, amber kontur (`accent`).
  const strongest = (Array.isArray(input.strongest) ? input.strongest : []).filter((s) => s && typeof s === "object");
  const all = [...draw, ...candidate, ...strongest];
  const bounds = planBoundsOf(all);
  const g = ctx || canvas?.getContext?.("2d") || null;
  const width = Number(canvas?.width) || 0;
  const height = Number(canvas?.height) || 0;
  const result = {
    drawn: 0, draw: 0, candidate: 0, strongest: 0, numbers: 0, highlighted: null, bounds,
  };
  if (!g || width <= 0 || height <= 0) return result;
  g.clearRect(0, 0, width, height);
  if (all.length === 0) return result;

  const pad = Math.max(4, Number(padPx) || PLAN_PAD_PX);
  const spanX = Math.max(bounds.widthM, 0.5);
  const spanZ = Math.max(bounds.lengthM, 0.5);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanZ);
  const toPx = (x) => pad + (x - bounds.minX) * scale;
  const toPy = (z) => height - pad - (z - bounds.minZ) * scale;

  for (const [verdict, list] of [["draw", draw], ["candidate", candidate], ["strongest", strongest]]) {
    const style = styleOf(verdict);
    const accent = Number.isInteger(style.accent)
      ? `#${style.accent.toString(16).padStart(6, "0")}`
      : null;
    for (const s of list) {
      const x = Number(s.x);
      const z = Number(s.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const w = Math.max(0.2, Number(s.widthM) || 0.2) * scale;
      const l = Math.max(0.2, Number(s.lengthM) || 0.2) * scale;
      const px = toPx(x) - w / 2;
      const py = toPy(z) - l / 2;
      const color = hexOf(detectionBodyColor(s));
      g.fillStyle = accent || color;
      g.globalAlpha = PLAN_FILL_ALPHA * style.opacity;
      g.fillRect(px, py, w, l);
      g.globalAlpha = 1;
      g.strokeStyle = accent || color;
      // Vurgu kalın kontur: plan küçük, amber ince çizgi kayboluyor.
      g.lineWidth = accent ? 2 : 1;
      applyPlanDash(g, verdict);
      g.strokeRect(px, py, w, l);
      applyPlanDash(g, "draw");
      // TABLO NUMARASI: plandaki şekil tablodaki satırla AYNI sayıyı taşır.
      const label = numbers?.get?.(s);
      // SEÇİM: seçili satırın şekli kalın parlak konturla işaretlenir (hüküm
      // ve ölçü değişmez — yalnız ikinci bir kontur).
      if (selected && s === selected) {
        g.strokeStyle = hexOf(RECORDING_SELECTION_COLOR);
        g.lineWidth = 2.5;
        applyPlanDash(g, "draw");
        g.strokeRect(px - 2.5, py - 2.5, w + 5, l + 5);
        result.highlighted = Number.isFinite(label) ? label : null;
      }
      if (Number.isFinite(label) && typeof g.fillText === "function") {
        const text = String(label);
        const cx = px + w / 2;
        const cy = py + l / 2;
        g.font = `bold ${PLAN_NUMBER_PX}px sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        const textW = typeof g.measureText === "function" ? g.measureText(text).width : 0;
        // Okunurluk: koyu zemin + açık sayı (her şeklin rengi farklı).
        g.fillStyle = "rgba(9,13,18,0.75)";
        g.fillRect(cx - textW / 2 - 2, cy - PLAN_NUMBER_PX / 2 - 1, textW + 4, PLAN_NUMBER_PX + 2);
        g.fillStyle = "#e8f4ff";
        g.fillText(text, cx, cy);
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        result.numbers += 1;
      }
      if (verdict === "draw") result.draw += 1;
      else if (verdict === "strongest") result.strongest += 1;
      else result.candidate += 1;
      result.drawn += 1;
    }
  }
  // REFERANS İŞARETİ: seçilen nokta (artı + halka) — operatör neyi referans
  // aldığını planda görür. Varsayılanda `reference` verilmez.
  const rx = Number(reference?.x);
  const rz = Number(reference?.z);
  if (Number.isFinite(rx) && Number.isFinite(rz)) {
    const cx = toPx(rx);
    const cy = toPy(rz);
    g.strokeStyle = "#c4b5fd";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(cx - 7, cy); g.lineTo(cx + 7, cy);
    g.moveTo(cx, cy - 7); g.lineTo(cx, cy + 7);
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, 4, 0, Math.PI * 2);
    g.stroke();
  }
  // ÖLÇEK ÇUBUĞU: planın kendi ölçeğinden türetilir (ikinci ölçek hesabı yok).
  // Birim çağırandan gelir: metraj yoksa "birim" — metre iddiası yazılmaz.
  const bar = planScaleBar({ scale, unit });
  if (bar && typeof g.beginPath === "function" && typeof g.fillText === "function") {
    const bx = width - pad - bar.px;
    const by = height - pad - 4;
    g.strokeStyle = "rgba(226,238,255,0.9)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(bx, by - 4);
    g.lineTo(bx, by);
    g.lineTo(bx + bar.px, by);
    g.lineTo(bx + bar.px, by - 4);
    g.stroke();
    g.fillStyle = "rgba(226,238,255,0.92)";
    g.font = "10px sans-serif";
    g.textAlign = "right";
    g.fillText(bar.label, bx + bar.px, by - 6);
    g.textAlign = "left";
  }
  return result;
}

/**
 * 2B plan ölçek çubuğu — okunur uzunluk (px) aralığından "yuvarlak" birim.
 *
 * Ölçüm değil GÖSTERİM kararıdır: çubuk yalnız "bu uzunluk kaç birim" der;
 * birim metraj varsa metredir, yoksa "birim"dir (çağıran söyler).
 *
 * @param {{scale?:number, unit?:string}} [options] `scale`: px / birim
 * @returns {{length:number, px:number, label:string}|null}
 */
export function planScaleBar({ scale = 0, unit = "" } = {}) {
  const pxPerUnit = Number(scale);
  if (!(pxPerUnit > 0)) return null;
  const steps = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
  let length = null;
  for (const step of steps) {
    const px = step * pxPerUnit;
    if (px >= PLAN_BAR_MIN_PX && px <= PLAN_BAR_MAX_PX) {
      length = step;
      break;
    }
  }
  if (length === null) {
    // Hiçbir adım aralığa girmiyorsa en yakını seçilir (plan çok dar/geniş).
    length = steps.reduce((best, step) => (
      Math.abs(step * pxPerUnit - PLAN_BAR_MAX_PX) < Math.abs(best * pxPerUnit - PLAN_BAR_MAX_PX)
        ? step
        : best
    ), steps[0]);
  }
  return {
    length,
    px: length * pxPerUnit,
    label: `${String(length).replace(".", ",")} ${unit || "birim"}`,
  };
}

/**
 * Derinlik ARALIĞI ipucu (panel notu) — çizilen tespitlerin ölçülen y
 * merkezleri. Birim çağırandan gelir (metre yalnız operatör metrajı varsa);
 * aralık yoksa boş dize (uydurma değer yazılmaz).
 */
export function recordingDepthRangeText(structures = [], { unit = "" } = {}) {
  const ys = (Array.isArray(structures) ? structures : [])
    .map((structure) => Number(structure?.y))
    .filter((value) => Number.isFinite(value));
  if (ys.length === 0) return "";
  const f = (value) => value.toFixed(2).replace(".", ",");
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  const span = min === max ? f(min) : `${f(min)} … ${f(max)}`;
  return `tespit derinliği ${span}${unit ? ` ${unit}` : ""} (merkez)`;
}

/** Panel durum cümlesi (tek sözcük kaynağı). */
export function recordingDrawText({ drawn = 0, draw = 0, candidate = 0, strongest = 0, dropped = 0 } = {}) {
  const parts = [
    `${Number(drawn) || 0} yapı çizildi`,
    `${Number(draw) || 0} dolu`,
    `${Number(candidate) || 0} soluk/kesikli`,
  ];
  if (Number(strongest) > 0) parts.push(`${Number(strongest)} en güçlü aday (vurgulu)`);
  if (Number(dropped) > 0) parts.push(`${Number(dropped)} ele (çizilmedi)`);
  return parts.join(" · ");
}
