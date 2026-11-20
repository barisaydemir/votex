/**
 * structureLeader.js — YÜZEYDEN YAPIYA BAĞ ÇİZGİSİ + YÜZEY İŞARETİ.
 *
 * Neden: canlı 3D'de gövde kendi derinliğinde duruyor, ama "hangi yüzey
 * noktasının altında?" sorusu listeden okunmak zorundaydı. Bu modül her
 * ÖLÇÜLMÜŞ tespit için yüzeyden (Y=0) gövdeye inen DİK bir çizgi ve yüzeyde
 * bir halka+nokta işareti kurar — operatör haritada noktayı görüp altındaki
 * yapıyı bulur.
 *
 * SINIR (AGENTS kuralı): derinlik yalnız `depthKnown === true` iken ölçülmüş
 * sayılır (`structureTiers` sözleşmesi). Ölçülmemiş tespit için çizgi/işaret
 * ÜRETİLMEZ — eski kod `det.depth = 5` varsayılanını taşıyabilir, o değer
 * "ölçüm" diye çizilirse uydurma derinlik olur.
 *
 * Grup canlı sahnenin İÇİNDE durur (temizlik tek yerden: `clearLiveStructures`).
 */

import * as THREE from "three";

/** Bağ çizgileri grubunun adı (temizlik ve testler bunu arar). */
export const LIVE_LEADERS_NAME = "liveStructureLeaders";

/** Çizgi saydamlığı (gövde rengini taşır, haritayı kapatmaz). */
export const LEADER_LINE_OPACITY = 0.72;
/** Yüzey halkası: iç/dış yarıçap (m) ve saydamlık. */
export const LEADER_RING_INNER_M = 0.15;
export const LEADER_RING_OUTER_M = 0.26;
export const LEADER_RING_OPACITY = 0.9;
/** Yüzey noktası işareti (halkanın ortasındaki küçük nokta). */
export const LEADER_DOT_RADIUS_M = 0.05;
/** Yüzeyden yapıya inen çizginin rengi (gövde rengi yoksa). */
export const LEADER_DEFAULT_COLOR = 0xffd27a;

/**
 * Bir tespitten bağ çizgisi künyesini çıkar (saf).
 *
 * @param {object} det — `structureTiers` tespiti
 * @returns {{x:number,z:number,targetY:number,depthM:number}|null}
 *   ölçülmüş derinlik yoksa null
 */
export function leaderSpec(det) {
  if (!det || typeof det !== "object") return null;
  if (det.depthKnown !== true) return null;
  const x = Number(det.x);
  const z = Number(det.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  // Gövdenin SAHNEDEKİ y'si esastır (çizgi gövdeye değmeli); yoksa ölçülen
  // derinlikten türetilir.
  const sceneY = Number(det.y);
  const measured = [det.depthM, det.depth].map((value) => Number(value))
    .find((value) => Number.isFinite(value) && value > 0);
  const depthM = Number.isFinite(sceneY) && sceneY < 0 ? Math.abs(sceneY) : (measured ?? null);
  if (!(depthM > 0)) return null;
  const targetY = Number.isFinite(sceneY) && sceneY < 0 ? sceneY : -depthM;
  return { x, z, targetY, depthM };
}

/**
 * Ölçülmüş tespitler için yüzey→yapı bağ çizgileri ve yüzey işaretleri kurar.
 *
 * @param {Array} detections — tespit listesi
 * @param {{colorFor?:(det:object)=>number}} [options]
 * @returns {THREE.Group} çizgi grubu (tespit yoksa boş grup)
 */
export function buildStructureLeaders(detections = [], { colorFor = null } = {}) {
  const group = new THREE.Group();
  group.name = LIVE_LEADERS_NAME;
  group.userData = { votexLayer: "hybrid", leaders: 0, skipped: 0 };

  const list = Array.isArray(detections) ? detections : [];
  list.forEach((det, index) => {
    const spec = leaderSpec(det);
    if (!spec) {
      group.userData.skipped += 1;
      return;
    }
    const color = typeof colorFor === "function"
      ? (colorFor(det) ?? LEADER_DEFAULT_COLOR)
      : LEADER_DEFAULT_COLOR;
    // DERİNLİK RAMPASI: yakın bağ belirgin, uzak bağ silik. Ölçülmemiş
    // derinlikte `stemOpacity` yoktur → sabit varsayılan kullanılır.
    const cueOpacity = Number(det?.depthCue?.stemOpacity);
    const stemOpacity = Number.isFinite(cueOpacity)
      ? Math.max(0, Math.min(1, cueOpacity))
      : LEADER_LINE_OPACITY;

    // 1. Yüzeyden yapıya inen çizgi.
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(spec.x, 0, spec.z),
      new THREE.Vector3(spec.x, spec.targetY, spec.z),
    ]);
    const line = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: stemOpacity,
        depthWrite: false,
      }),
    );
    line.name = `${LIVE_LEADERS_NAME}-line-${index + 1}`;
    line.userData = { leader: spec, structure: det };
    group.add(line);

    // 2. Yüzey işareti: yere yatık halka + merkez noktası.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(LEADER_RING_INNER_M, LEADER_RING_OUTER_M, 24),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: Math.min(LEADER_RING_OPACITY, stemOpacity + 0.08),
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.name = `${LIVE_LEADERS_NAME}-ring-${index + 1}`;
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(spec.x, 0.012, spec.z);
    ring.userData = { leader: spec, structure: det };
    group.add(ring);

    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(LEADER_DOT_RADIUS_M, 10, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: LEADER_RING_OPACITY, depthWrite: false }),
    );
    dot.name = `${LIVE_LEADERS_NAME}-dot-${index + 1}`;
    dot.position.set(spec.x, 0.012, spec.z);
    dot.userData = { leader: spec, structure: det };
    group.add(dot);

    group.userData.leaders += 1;
  });

  return group;
}
