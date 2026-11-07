/**
 * liveVoidDraw.js — CANLI 3D'de ELLE BOŞLUK ÇİZME (operatör işareti).
 *
 * Neden ayrı modül: canlı ekranda motor bir boşluğu bulamadığında/yanlış
 * bulduğunda operatörün eliyle "burada boşluk var" diyebilmesi gerekiyordu.
 * CSV VERİ sekmesindeki boşluk dilimi kartı CSV'nin yer altı hacmine bağlıdır;
 * CANLI 3D ise cihaz akışının YÜZEYİNİ çizer ve ayrı bir dünyadır. Bu yüzden
 * burada yeni bir kural yazılmaz; yalnız operatörün kendi işaretleri tutulur.
 *
 * DÜRÜSTLÜK KURALLARI:
 *  - İşaret **tespit değildir**: analiz listesine, sayaçlara, "N yapı" satırına
 *    girmez. Gövde rengi ve metni bunu söyler (`LIVE_VOID_NOTE`).
 *  - İşaret bir SORGUDUR: içine düşen ölçülmüş hücreler cihazın kendi düşük-alan
 *    eşiğiyle karşılaştırılır (`liveVoidEvidence`); veri düşüş gösteriyorsa gövde
 *    mavi çizilir ve sağ panelin 2B haritasında da mavi işaretlenir
 *    (`ui/livePlanView.planMarkStyle` aynı maviyi okur). Karar modüldedir —
 *    burada eşik/medyan HESAPLANMAZ.
 *  - Derinlik çubuğu **girilen** değerdir; karşılaştırıldığı sayı ise cihazın
 *    ölçümü DEĞİL `analyzeDepth` MODELİNİN tahminidir — gelen veride z yok
 *    (12 alan, konum yalnız #2/#3 · `reports/cihaz-alanlari/latest.md`). Satır
 *    ikisini ayrı yazar: "girilen … m" ↔ "tahmini derinlik … m"; tahmin yoksa
 *    "tahmini derinlik yok" denir. "Ölçülen derinlik" yazma.
 *  - Konum HÜCRE uzayında (0..1) saklanır: metraj çerçevesi büyüdüğünde işaret
 *    yüzeyde aynı yerde kalır (dünya koordinatı dondurulsaydı kayardı).
 *  - Veri/çerçeve yokken çizim AÇILMAZ; boş sahada uydurma yere işaret konmaz.
 *
 * Tek kaynaklar (paralel kural yazma):
 *   çerçeve  → `ui/hybrid/frameScale.js` (`normaliseFrame`)
 *   sahne    → `ui/live/liveScene.js` (`liveSceneGroup` — sekmeden çıkışta
 *              `clearLiveScene` işaretleri de kaldırır)
 *   kamera   → panelin verdiği `stage()` (scene/camera/controls)
 */
import * as THREE from "three";
import { normaliseFrame } from "../hybrid/frameScale.js";
import { LOW_FIELD_RGB } from "../hybrid/lowField.js";
import { liveSceneGroup } from "./liveScene.js";

/**
 * İşaretin ne olduğunu söyleyen metin — arayüz bunu aynen basar.
 *
 * 0.4.406: işaret artık SORGUYA çevrilir — içine düşen hücreler cihazın kendi
 * düşük-alan ölçümüyle karşılaştırılır (`liveVoidEvidence`). "Tespit değildir"
 * kuralı KORUNUR: hüküm listeye/sayaca girmez, yalnız kartta ve 3B renkte
 * görünür (veriyle desteklenen işaret mavi çizilir).
 */
export const LIVE_VOID_NOTE = "Operatör işareti — tespit değil; cihaz verisiyle karşılaştırılır.";
/** Derinlik operatör girdisidir; TAHMİNİ derinlikle karşılaştırılır. */
export const LIVE_VOID_DEPTH_NOTE = "Girilen derinlik (tahmini derinlikle karşılaştırılır)";

export const LIVE_VOID_DEPTH_MIN = 0.3;
export const LIVE_VOID_DEPTH_MAX = 12;
export const LIVE_VOID_DEPTH_DEFAULT = 1.5;

export const LIVE_VOID_RADIUS_MIN = 0.15;
export const LIVE_VOID_RADIUS_MAX = 2.5;
export const LIVE_VOID_RADIUS_DEFAULT = 0.5;

/** Kalem adımı: yeni işaret, son işaretten bu oran kadar uzaklaşınca konur. */
export const LIVE_VOID_STEP_SHARE = 0.6;
/** Sahne yükünü sınırla (her işaret bir gövde). */
export const LIVE_VOID_MAX_MARKS = 400;
/** Sahne grubunun adı (temizlik ve testler bunu arar). */
export const LIVE_VOID_GROUP_NAME = "liveVoidMarks";

const VOID_COLOR = 0x0d1720;
const VOID_EMISSIVE = 0x2f7d9e;
const VOID_LINE_COLOR = 0x63b7d6;
// Veriyle DESTEKLENEN işaret: düşük alan katmanının mavisi — "cihaz burada
// düşük alan ölçtü" demek. Renk TEK kaynaktan (`lowField.LOW_FIELD_RGB`):
// 3B yüzey taraması, bu gövde ve sağ panel 2B haritası aynı sayıyı okur.
const rgbHex = ([r, g, b]) =>
  (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
const VOID_SUPPORTED_COLOR = 0x0b2440;
const VOID_SUPPORTED_EMISSIVE = rgbHex(LOW_FIELD_RGB);

let _seq = 0;
let _strokes = [];
let _depth = LIVE_VOID_DEPTH_DEFAULT;
let _radius = LIVE_VOID_RADIUS_DEFAULT;
let _mode = false;
let _painting = false;
let _strokeStarted = false;
let _binding = null;
let _layerKey = "";
let _shared = null;

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function clampLiveVoidDepth(value) {
  return Number(clampNumber(value, LIVE_VOID_DEPTH_MIN, LIVE_VOID_DEPTH_MAX, LIVE_VOID_DEPTH_DEFAULT).toFixed(2));
}

export function clampLiveVoidRadius(value) {
  return Number(clampNumber(value, LIVE_VOID_RADIUS_MIN, LIVE_VOID_RADIUS_MAX, LIVE_VOID_RADIUS_DEFAULT).toFixed(2));
}

export function liveVoidDepth() {
  return _depth;
}

export function liveVoidRadius() {
  return _radius;
}

export function setLiveVoidDepth(value) {
  _depth = clampLiveVoidDepth(value);
  return _depth;
}

export function setLiveVoidRadius(value) {
  _radius = clampLiveVoidRadius(value);
  return _radius;
}

/**
 * Metraj çerçevesi (m) — geçersiz/verilmezse null.
 *
 * Girdi ÖNCE doğrulanır: `normaliseFrame`nın 30 m'lik yedeğine düşmek, boş
 * sahnede 30 m'lik bir çerçeve UYDURMAK olurdu (işaret yanlış yere oturur).
 */
export function frameMeters(frame) {
  if (!frame || typeof frame !== "object") return null;
  const widthM = Number(frame.widthM);
  const lengthM = Number(frame.lengthM);
  if (!(widthM > 0) || !(lengthM > 0)) return null;
  // Ölçek kararı tek kaynaktan geçsin (yuvarlama/kırpma aynı kural).
  const f = normaliseFrame({ widthM, lengthM }, { fallbackM: Math.max(widthM, lengthM) });
  return { widthM: Number(f.widthM), lengthM: Number(f.lengthM) };
}

/**
 * Sahne noktasını (x, z) HÜCRE uzayına çevir; çerçeve dışı → null.
 */
export function cellFromScenePoint(point, frame) {
  const f = frameMeters(frame);
  if (!f || !point) return null;
  const x = Number(point.x);
  const z = Number(point.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const cellX = x / f.widthM + 0.5;
  const cellY = z / f.lengthM + 0.5;
  if (cellX < 0 || cellX > 1 || cellY < 0 || cellY > 1) return null;
  return { cellX, cellY };
}

/** Hücre uzayındaki noktanın sahne karşılığı (y = −derinlik). */
export function scenePointForMark(mark, frame) {
  const f = frameMeters(frame);
  if (!f || !mark) return null;
  const cellX = Number(mark.cellX);
  const cellY = Number(mark.cellY);
  if (!Number.isFinite(cellX) || !Number.isFinite(cellY)) return null;
  return {
    x: (cellX - 0.5) * f.widthM,
    z: (cellY - 0.5) * f.lengthM,
    y: -Math.max(0, Number(mark.depthM) || 0),
  };
}

/**
 * Yeni işaret kaydı (saf): konum hücre uzayında, derinlik/yarıçap operatör girdisi.
 */
export function markFromPlan({ cellX, cellY, depthM, radiusM, id, createdAt } = {}) {
  const x = Number(cellX);
  const y = Number(cellY);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  _seq += 1;
  return {
    id: String(id || `live-void-${_seq}`),
    cellX: x,
    cellY: y,
    depthM: clampLiveVoidDepth(depthM),
    radiusM: clampLiveVoidRadius(radiusM),
    createdAt: createdAt ?? null,
  };
}

/** Tüm işaretler (düz liste, kopya). */
export function liveVoidMarks() {
  return _strokes.flat().map((m) => ({ ...m }));
}

/** Vuruş grupları (geri al tek vuruşu kaldırır). */
export function liveVoidStrokes() {
  return _strokes.map((stroke) => stroke.map((m) => ({ ...m })));
}

export function liveVoidMarkCount() {
  return _strokes.reduce((sum, stroke) => sum + stroke.length, 0);
}

/** Son vuruşu kaldır; kalan sayıyı döndür. */
export function undoLiveVoidStroke() {
  if (_strokes.length === 0) return 0;
  _strokes = _strokes.slice(0, -1);
  return liveVoidMarkCount();
}

export function clearLiveVoidMarks() {
  _strokes = [];
  return 0;
}

/** Oturum/oturum-arası geri yükleme için (test ve ileride kayıt yolu). */
export function setLiveVoidStrokes(strokes) {
  if (!Array.isArray(strokes)) {
    _strokes = [];
    return 0;
  }
  _strokes = strokes
    .filter(Array.isArray)
    .map((stroke) => stroke
      .map((m) => (m && Number.isFinite(Number(m.cellX)) && Number.isFinite(Number(m.cellY))
        ? markFromPlan({ ...m })
        : null))
      .filter(Boolean))
    .filter((stroke) => stroke.length > 0);
  return liveVoidMarkCount();
}

function fmtM(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return String(Math.round(n * 10) / 10).replace(".", ",");
}

/** Panel satırı: kaç işaret, hangi girilen derinliklerde. */
export function liveVoidSummary(strokes = _strokes) {
  const flat = (Array.isArray(strokes) ? strokes : []).flat();
  if (flat.length === 0) return "boşluk işareti yok";
  const depths = [...new Set(flat.map((m) => fmtM(m.depthM)))];
  const depthText = depths.length === 1
    ? `${depths[0]} m derinlik`
    : `${depths[0]}–${depths[depths.length - 1]} m derinlik`;
  const strokeCount = (Array.isArray(strokes) ? strokes : []).filter((s) => s?.length).length;
  return `${flat.length} boşluk işareti · ${strokeCount} vuruş · ${depthText} · ${LIVE_VOID_DEPTH_NOTE}`;
}

// ── Sahne ──

function sharedGeometry() {
  if (_shared) return _shared;
  _shared = {
    sphere: new THREE.SphereGeometry(1, 12, 8),
    material: new THREE.MeshStandardMaterial({
      color: VOID_COLOR,
      emissive: VOID_EMISSIVE,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      roughness: 0.9,
      metalness: 0,
    }),
    supportedMaterial: new THREE.MeshStandardMaterial({
      color: VOID_SUPPORTED_COLOR,
      emissive: VOID_SUPPORTED_EMISSIVE,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      roughness: 0.85,
      metalness: 0,
    }),
    lineMaterial: new THREE.LineDashedMaterial({
      color: VOID_LINE_COLOR,
      transparent: true,
      opacity: 0.6,
      dashSize: 0.25,
      gapSize: 0.18,
      depthWrite: false,
    }),
  };
  return _shared;
}

/** `supported` kimlik kümesi (Set/dizi) — verilemezse hiçbir işaret destekli sayılmaz. */
function supportedSet(supported) {
  if (supported instanceof Set) return supported;
  if (Array.isArray(supported)) return new Set(supported);
  return new Set();
}

export function liveVoidGroup(scene) {
  return liveSceneGroup(scene)?.getObjectByName?.(LIVE_VOID_GROUP_NAME) || null;
}

/**
 * İşaretleri sahneye çiz: her işaret = koyu gövde (derinlikte) + yüzeyden inen
 * KESİKLİ hiza çizgisi. Grup canlı sahnenin İÇİNDEDİR (sekmeden çıkışta kalkar).
 *
 * @returns {THREE.Group|null} sahne yoksa null
 */
export function drawLiveVoidMarks(scene, marks = [], frame = null, { supported = null } = {}) {
  const host = liveSceneGroup(scene);
  const f = frameMeters(frame);
  if (!host || !f) return null;
  const geo = sharedGeometry();
  const measured = supportedSet(supported);
  const group = new THREE.Group();
  group.name = LIVE_VOID_GROUP_NAME;
  group.userData.votexLayer = "hybrid";
  group.userData.operatorMarks = true;

  const points = [];
  for (const mark of marks) {
    const at = scenePointForMark(mark, f);
    if (!at) continue;
    const backed = measured.has(mark.id);
    // Rengi VERİ belirler: cihaz aynı yerde düşüş ölçtüyse işaret mavidir.
    const body = new THREE.Mesh(geo.sphere, backed ? geo.supportedMaterial : geo.material);
    const r = Math.max(LIVE_VOID_RADIUS_MIN, Number(mark.radiusM) || LIVE_VOID_RADIUS_DEFAULT);
    body.scale.set(r, r * 0.7, r);
    body.position.set(at.x, at.y, at.z);
    body.userData = { liveVoidMark: true, operatorMark: true, markId: mark.id, measuredBacked: backed };
    group.add(body);
    points.push(new THREE.Vector3(at.x, 0, at.z), new THREE.Vector3(at.x, at.y, at.z));
  }

  if (points.length > 0) {
    const lines = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(points),
      geo.lineMaterial,
    );
    lines.name = `${LIVE_VOID_GROUP_NAME}Lines`;
    lines.computeLineDistances?.();
    group.add(lines);
  }

  host.add(group);
  return group;
}

export function clearLiveVoidLayer(scene) {
  const host = liveSceneGroup(scene);
  const group = host?.getObjectByName?.(LIVE_VOID_GROUP_NAME);
  if (group) host.remove(group);
  _layerKey = "";
}

/**
 * Katmanı sahneyle eşitle: işaret yoksa grubu kaldır, varsa çerçeve/işaret
 * değiştiyse yeniden kur. Her turda yeniden kurmamak için anahtar tutulur.
 */
export function syncLiveVoidLayer(scene, frame = null, { supported = null } = {}) {
  const marks = liveVoidMarks();
  const f = frameMeters(frame);
  const host = liveSceneGroup(scene);
  const measured = supportedSet(supported);
  if (!host || !f || marks.length === 0) {
    const existing = host?.getObjectByName?.(LIVE_VOID_GROUP_NAME);
    if (existing) host.remove(existing);
    _layerKey = "";
    return null;
  }
  // Anahtar DESTEKLİ işaret sayısını da taşır: yeni veri rengi değiştirebilir.
  const key = [
    `${f.widthM}x${f.lengthM}`,
    marks.length,
    marks[marks.length - 1]?.id || "",
    marks.filter((mark) => measured.has(mark.id)).length,
  ].join("|");
  const existing = host.getObjectByName(LIVE_VOID_GROUP_NAME);
  if (existing && _layerKey === key) return existing;
  if (existing) host.remove(existing);
  const group = drawLiveVoidMarks(scene, marks, f, { supported: measured });
  _layerKey = key;
  return group;
}

// ── Etkileşim ──

export function isLiveVoidMode() {
  return _mode;
}

/** Kamera ışınını seçilen derinlikteki YATAY düzleme indirir. */
function planePointAt(ev) {
  const b = _binding;
  if (!b?.viewer) return null;
  const camera = b.stage?.()?.camera;
  if (!camera) return null;
  const rect = typeof b.viewer.getBoundingClientRect === "function"
    ? b.viewer.getBoundingClientRect()
    : null;
  const width = Number(rect?.width) || Number(b.viewer.clientWidth) || 0;
  const height = Number(rect?.height) || Number(b.viewer.clientHeight) || 0;
  if (!(width > 0) || !(height > 0)) return null;
  const left = Number(rect?.left) || 0;
  const top = Number(rect?.top) || 0;
  const ndcX = ((Number(ev.clientX) - left) / width) * 2 - 1;
  const ndcY = -((Number(ev.clientY) - top) / height) * 2 + 1;
  if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return null;
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  // Düzlem y = −derinlik (gövdenin oturduğu seviye).
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), _depth);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, hit)) return null;
  return hit;
}

function frameNow() {
  const frame = _binding?.getFrame?.() || null;
  return frameMeters(frame) ? frame : null;
}

function markAtEvent(ev) {
  const frame = frameNow();
  if (!frame) {
    _binding?.onChange?.({ refused: "frame" });
    return null;
  }
  const point = planePointAt(ev);
  const cell = point ? cellFromScenePoint(point, frame) : null;
  if (!cell) {
    // Çerçeve dışı sessizce yutulmaz: operatör neden işaret konmadığını okur.
    _binding?.onChange?.({ refused: "outside" });
    return null;
  }
  if (liveVoidMarkCount() >= LIVE_VOID_MAX_MARKS) {
    _binding?.onChange?.({ refused: "cap" });
    return null;
  }
  const mark = markFromPlan({
    cellX: cell.cellX,
    cellY: cell.cellY,
    depthM: _depth,
    radiusM: _radius,
  });
  if (!mark) return null;
  const stroke = _strokes[_strokes.length - 1];
  if (!_strokeStarted || !stroke) {
    _strokes.push([mark]);
    _strokeStarted = true;
  } else {
    const last = stroke[stroke.length - 1];
    const f = frameMeters(frame);
    const dx = (mark.cellX - last.cellX) * f.widthM;
    const dz = (mark.cellY - last.cellY) * f.lengthM;
    const step = Math.max(LIVE_VOID_STEP_SHARE * Math.max(mark.radiusM, LIVE_VOID_RADIUS_MIN), 0.05);
    if (Math.hypot(dx, dz) < step) return null;
    stroke.push(mark);
  }
  _binding?.onChange?.({ mark });
  return mark;
}

function onPointerDown(ev) {
  if (!_mode) return;
  if (ev?.button != null && ev.button !== 0) return;
  ev?.preventDefault?.();
  ev?.stopImmediatePropagation?.();
  _painting = true;
  _strokeStarted = false;
  if (!markAtEvent(ev)) {
    _painting = false;
  } else {
    _binding?.invalidate?.();
  }
}

function onPointerMove(ev) {
  if (!_mode || !_painting) return;
  ev?.preventDefault?.();
  ev?.stopImmediatePropagation?.();
  if (markAtEvent(ev)) _binding?.invalidate?.();
}

function onPointerUp(ev) {
  if (!_mode) return;
  ev?.preventDefault?.();
  ev?.stopImmediatePropagation?.();
  _painting = false;
  _strokeStarted = false;
}

/** Çizim modu açıkken kamera/araç girişlerini susturur. */
export function setLiveVoidMode(on) {
  _mode = !!on;
  _painting = false;
  _strokeStarted = false;
  const controls = _binding?.stage?.()?.controls;
  if (controls) {
    if (_mode) {
      _binding._controlsWasEnabled = controls.enabled !== false;
      controls.enabled = false;
    } else {
      controls.enabled = _binding._controlsWasEnabled !== false;
    }
  }
  const viewer = _binding?.viewer;
  if (viewer?.style) viewer.style.cursor = _mode ? "crosshair" : "";
  return _mode;
}

/**
 * CANLI 3D girişini bağla (panel bir kez çağırır).
 *
 * @param {{viewer:HTMLElement, stage?:Function, getFrame?:Function,
 *          invalidate?:Function, onChange?:Function}} options
 */
export function bindLiveVoidDraw({ viewer, stage, getFrame, invalidate, onChange } = {}) {
  if (!viewer) return null;
  if (_binding?.viewer === viewer) {
    _binding = { ..._binding, stage, getFrame, invalidate, onChange };
    return _binding;
  }
  if (_binding?.viewer) unbindLiveVoidDraw();
  _binding = { viewer, stage, getFrame, invalidate, onChange, _controlsWasEnabled: true };
  if (typeof viewer.addEventListener !== "function") return _binding;
  // CAPTURE: çizim modunda yörünge/ölçüm/seçim dinleyicileri olayı görmesin.
  viewer.addEventListener("pointerdown", onPointerDown, true);
  viewer.addEventListener("pointermove", onPointerMove, true);
  viewer.addEventListener("pointerup", onPointerUp, true);
  viewer.addEventListener("pointercancel", onPointerUp, true);
  return _binding;
}

export function unbindLiveVoidDraw() {
  const viewer = _binding?.viewer;
  if (typeof viewer?.removeEventListener === "function") {
    viewer.removeEventListener("pointerdown", onPointerDown, true);
    viewer.removeEventListener("pointermove", onPointerMove, true);
    viewer.removeEventListener("pointerup", onPointerUp, true);
    viewer.removeEventListener("pointercancel", onPointerUp, true);
  }
  _binding = null;
  _mode = false;
  _painting = false;
}

/** Test yardımcısı: sahne paylaşılan geometriyi bırakmasın. */
export function resetLiveVoidDraw() {
  unbindLiveVoidDraw();
  _strokes = [];
  _depth = LIVE_VOID_DEPTH_DEFAULT;
  _radius = LIVE_VOID_RADIUS_DEFAULT;
  _layerKey = "";
  _shared = null;
}
