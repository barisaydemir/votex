/**
 * vaultProfile.js — TÜNEL KESİTİ (D-kemer) tek kaynağı.
 *
 * Neden ayrı modül: aynı kemer kuralı iki yerde çiziliyor — legacy ELIC sahnesi
 * (`ui/viewer/builders/tunnel.js`) ve HİBRİT sahnesi
 * (`ui/hybrid/structureMeshes.js`). İki ayrı `THREE.Shape` yazmak, ölçülen
 * kesitin iki sahnede farklı görünmesi demekti. Bu modül saf THREE'dur
 * (state/DOM/label yok), bu yüzden başsız testlerde de güvenle koşar.
 *
 * Geometri kuralı: taban düz, üstü YARIM DAİRE; yarıçap = yarı genişlik,
 * kemer yüksekliği = verilen yükseklik. Yükseklik ≠ yarı genişlik olabilir
 * (ölçülen kesit eliptik kemer olur) — bu yüzden daire değil, elips yayı
 * çizilir.
 */

import * as THREE from "three";

/**
 * Birim kemer: taban y=0'da, tepe y=height'ta; genişlik 2·halfW.
 * @param {number} halfW — yarı genişlik (m)
 * @param {number} height — kemer yüksekliği (m)
 * @returns {THREE.Shape}
 */
export function unitVaultShape(halfW, height) {
  const hw = Math.max(Number(halfW) || 0.5, 0.05);
  const hh = Math.max(Number(height) || 1, 0.05);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI;
    shape.lineTo(Math.cos(a) * hw, Math.sin(a) * hh);
  }
  return shape;
}

/**
 * Kemer profilini ÖRNEK NOKTALAR olarak ver (test/rapor için; çizim yok).
 * @returns {Array<{x:number, y:number}>}
 */
export function vaultProfilePoints(halfW, height, segments = 32) {
  const hw = Math.max(Number(halfW) || 0.5, 0.05);
  const hh = Math.max(Number(height) || 1, 0.05);
  const n = Math.max(2, Math.floor(Number(segments) || 32));
  const points = [{ x: -hw, y: 0 }];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    points.push({ x: Math.cos(a) * hw, y: Math.sin(a) * hh });
  }
  return points;
}
