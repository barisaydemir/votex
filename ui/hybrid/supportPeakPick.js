/**
 * supportPeakPick.js — ısı görünümünün ZİRVE halkalarını tıklanabilir yapar.
 *
 * Neden: ısı görünümü en yüksek destekli hücreleri halkayla işaretler
 * (`targetMarks.buildSupportPeakMarkers`) ama operatör "bu hücrede tam olarak
 * kaç ölçüm var?" sorusunu ancak paneli/lejantı okuyarak yanıtlayabiliyordu.
 * Burada yalnız SEÇİM yapılır: ray `THREE.Points` grubuna çarpar, hücrenin
 * kayıtlı ölçümü döner. Kamera odaklama ve kart basımı panelin işidir.
 *
 * Sözleşme:
 *   - Seçim YALNIZ görünür zirve grubunda çalışır: ısı kapalıyken ya da dünya
 *     katmanı gizliyken (ata zinciri) null.
 *   - Tıklama toleransı hücre boyuna oranlıdır (`pickRadiusM`) — sabit piksel
 *     varsayımı yok, çerçeve ölçeğiyle birlikte büyür/küçülür.
 *   - Hücre verisi grubun `userData.cells` dizisinden okunur (nokta sırası =
 *     hücre sırası); eşleşme yoksa null — uydurma hücre üretilmez.
 *   - Kart satırları saf `peakCardFields`ten gelir (panel yalnız basar):
 *     hücre koordinatı · ÖLÇÜLEN destek · yüzey kaynağı.
 */

import * as THREE from "three";
import { state } from "../app/state.js";
import { SUPPORT_PEAKS_GROUP } from "./gridRender.js";
import { SURFACE_SOURCE_LABELS } from "./sceneScale.js";

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _point = new THREE.Vector3();

/** Nesne ve ATA zinciri görünür mü (dünya/katman gizliliği dahil)? */
function isDrawn(obj) {
  for (let node = obj; node; node = node.parent) {
    if (node.visible === false) return false;
  }
  return true;
}

/**
 * Ekran noktasındaki zirve hücresini çöz.
 *
 * @param {number} clientX
 * @param {number} clientY
 * @param {{scene?:THREE.Object3D, camera?:THREE.Camera,
 *   renderer?:{domElement?:HTMLElement}}} [ctx] — başsız testte açıkça verilir
 * @returns {{index:number, gx:number, gy:number, support:number,
 *   value:number|null, point:THREE.Vector3, cellM:number, distance:number}|null}
 */
export function peakAtPointer(clientX, clientY, {
  scene = state.scene,
  camera = state.camera,
  renderer = state.renderer,
} = {}) {
  const dom = renderer?.domElement;
  const peaks = scene?.getObjectByName?.(SUPPORT_PEAKS_GROUP) || null;
  // Isı kapalıyken grup gizlidir: tıklama seçim yapmaz (görünmeyen noktaya
  // odaklanmak yanlış olurdu). Ata zinciri de okunur: dünya katmanı gizliyken
  // (ör. görünüm ELIC dünyasına geçtiğinde) grup kendi bayrağıyla görünür
  // kalır ama sahnede ÇİZİLMEZ.
  if (!dom || !camera || !peaks || peaks.visible !== true || !isDrawn(peaks)) return null;
  const rect = dom.getBoundingClientRect?.();
  if (!rect || !(Number(rect.width) > 0) || !(Number(rect.height) > 0)) return null;
  const x = Number(clientX);
  const y = Number(clientY);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  // Matrisler bayat olabilir (kamera bu karede oynamış, analiz yeni kurmuş):
  // ray ve nokta konumları güncel dünya uzayında okunmalı.
  camera.updateMatrixWorld?.();
  peaks.updateWorldMatrix?.(true, false);
  _ndc.set(
    ((x - rect.left) / rect.width) * 2 - 1,
    -((y - rect.top) / rect.height) * 2 + 1,
  );
  _raycaster.setFromCamera(_ndc, camera);
  // Tolerans hücre boyundan gelir (`buildSupportPeakMarkers` yazar): halka
  // ne kadar büyükse tıklama da o kadar kolaydır.
  _raycaster.params.Points.threshold = Math.max(0.01, Number(peaks.userData?.pickRadiusM) || 0.3);
  const hits = _raycaster.intersectObject(peaks, false);
  if (hits.length === 0) return null;

  const hit = hits[0];
  const cell = peaks.userData?.cells?.[hit.index] || null;
  const positions = peaks.geometry?.attributes?.position;
  if (!cell || !positions) return null;
  _point.set(positions.getX(hit.index), positions.getY(hit.index), positions.getZ(hit.index));
  peaks.localToWorld(_point);
  return {
    index: hit.index,
    gx: Number(cell.gx),
    gy: Number(cell.gy),
    support: Number(cell.support),
    value: Number.isFinite(Number(cell.value)) ? Number(cell.value) : null,
    point: _point.clone(),
    cellM: Number(peaks.userData?.cellM) || 0,
    distance: hit.distance,
  };
}

/**
 * Zirve hücresinin kart satırları (saf + testli).
 *
 * Ölçüm yoksa sayı UYDURULMAZ ("destek okunamadı"); yüzey kaynağı
 * tanınmıyorsa "kaynak okunamadı" denir. Koordinatlar operatöre 1 tabanlı
 * gösterilir (sütun/satır).
 *
 * @param {{gx?:number, gy?:number, support?:number}} hit
 * @param {{surfaceSource?:string|null}} [opts]
 * @returns {Array<{label:string, value:string}>}
 */
export function peakCardFields(hit = {}, { surfaceSource = null } = {}) {
  const gx = Number(hit?.gx);
  const gy = Number(hit?.gy);
  const support = Number(hit?.support);
  const cellText = Number.isFinite(gx) && Number.isFinite(gy)
    ? `sütun ${gx + 1} · satır ${gy + 1}`
    : "koordinat okunamadı";
  const supportText = Number.isFinite(support) && support >= 0
    ? `${Math.round(support)} ölçüm`
    : "destek okunamadı";
  return [
    { label: "Hücre", value: cellText },
    { label: "Destek", value: supportText },
    { label: "Yüzey", value: SURFACE_SOURCE_LABELS[surfaceSource] || "kaynak okunamadı" },
  ];
}
