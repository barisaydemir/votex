/**
 * liveSelectionFrame.js — SEÇİLİ GÖVDELERİN EKRAN ÇERÇEVESİ (saf).
 *
 * Neden: canlı 3B'de "hangi gövde seçili?" sorusu gövde parlaklığı + kimlik
 * çipinden okunuyordu; kalabalıkta bu iki işaret gövdeyi ayırt etmeye
 * yetmiyordu. Operatörün gösterdiği nişangâh ekranı hedefi TAM KUTUYLA değil
 * DÖRT KÖŞE PARANTEZİYLE işaretliyor: gövde görünür kalır, çerçeve yalnız
 * sınırı söyler. Aynı dil burada uygulanır.
 *
 * SINIRLAR (uydurma yok):
 *  - Çerçeve gövdenin GERÇEK sınır kutusundan (`Box3.setFromObject`) türer.
 *  - Kamera gövdenin içindeyse ya da bir köşe kameranın arkasındaysa çerçeve
 *    ÇİZİLMEZ (izdüşüm yanlış olurdu; `null`).
 *  - Tamamen ekran dışındaki gövde için de `null` — kırpık çerçeve yok.
 *  - En küçük kenar yalnız GÖRÜNÜRLÜK payıdır (`SELECTION_FRAME_MIN_PX`), ölçüm
 *    değildir: uzaktaki gövdede parantezler seçilebilir kalsın diye.
 */

import * as THREE from "three";

/** Çerçevenin gövde sınırından dışa payı (px) — çizgi gövdeye değmez. */
export const SELECTION_FRAME_PAD_PX = 8;

/** Çok uzaktaki gövdede parantez görünür kalsın diye en küçük kenar (px). */
export const SELECTION_FRAME_MIN_PX = 18;

const _box = new THREE.Box3();
const _point = new THREE.Vector3();
const _view = new THREE.Vector3();

/** Kutunun sekiz köşesi: 1 = max ekseni. */
const CORNERS = Object.freeze([
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
]);

/**
 * Gövdenin ekran sınırı (CSS px, sol-üst orijinli).
 *
 * @param {THREE.Object3D} body
 * @param {THREE.Camera} camera
 * @param {number} width — tuval genişliği (px)
 * @param {number} height — tuval yüksekliği (px)
 * @returns {{left:number, top:number, width:number, height:number}|null}
 */
export function bodyScreenRect(body, camera, width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!body || !camera || !(w > 0) || !(h > 0)) return null;
  if (!camera.matrixWorldInverse) return null;
  // Kutu gövdenin TÜM parçalarını kapsar (tel kabuk + hale + çekirdek).
  _box.setFromObject(body);
  if (_box.isEmpty()) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [cx, cy, cz] of CORNERS) {
    _point.set(
      cx ? _box.max.x : _box.min.x,
      cy ? _box.max.y : _box.min.y,
      cz ? _box.max.z : _box.min.z,
    );
    _view.copy(_point).applyMatrix4(camera.matrixWorldInverse);
    // Kamera kutunun içinde/köşe arkada: izdüşüm taşar, çerçeve yanlış olur.
    if (!(_view.z < -0.001)) return null;
    _point.project(camera);
    const x = (_point.x * 0.5 + 0.5) * w;
    const y = (0.5 - _point.y * 0.5) * h;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  // Tamamen tuval dışında: çizilecek çerçeve yok.
  if (maxX < 0 || minX > w || maxY < 0 || minY > h) return null;

  minX -= SELECTION_FRAME_PAD_PX;
  minY -= SELECTION_FRAME_PAD_PX;
  maxX += SELECTION_FRAME_PAD_PX;
  maxY += SELECTION_FRAME_PAD_PX;
  // Uzak gövde: parantezler seçilebilir boyuta çekilir (yalnız çizim payı).
  const growX = Math.max(0, SELECTION_FRAME_MIN_PX - (maxX - minX));
  const growY = Math.max(0, SELECTION_FRAME_MIN_PX - (maxY - minY));
  minX -= growX / 2;
  maxX += growX / 2;
  minY -= growY / 2;
  maxY += growY / 2;

  return {
    left: Math.round(minX * 10) / 10,
    top: Math.round(minY * 10) / 10,
    width: Math.round((maxX - minX) * 10) / 10,
    height: Math.round((maxY - minY) * 10) / 10,
  };
}

/**
 * Seçili gövdelerin çerçeveleri — çizilemeyen gövde listede yer almaz.
 *
 * @param {Array<THREE.Object3D>} bodies
 * @param {THREE.Camera} camera
 * @param {number} width
 * @param {number} height
 * @returns {Array<{left:number, top:number, width:number, height:number}>}
 */
export function selectionScreenRects(bodies, camera, width, height) {
  if (!Array.isArray(bodies) || bodies.length === 0) return [];
  if (!camera || typeof camera.updateMatrixWorld === "function") {
    camera?.updateMatrixWorld?.();
  }
  const rects = [];
  for (const body of bodies) {
    const rect = bodyScreenRect(body, camera, width, height);
    if (rect) rects.push(rect);
  }
  return rects;
}
