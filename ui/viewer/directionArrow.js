/**
 * directionArrow.js — ölçülen istikametin 3B OK geometrisi (tek çizim sahibi).
 *
 * Neden ayrı: aynı oku iki harita çiziyor — CSV VERİ 3B haritası (küre yön
 * taraması) ve CANLI 3D haritası (konum yönü). Geometriyi iki yerde
 * yazmak, birinde düzeltilen okun ötekinde eski kalması demekti.
 *
 * Karar BURADA DEĞİL: hangi okun çizileceği, etiketi ve uzunluğu
 * `ui/hybrid/directionIndicator.js`ten gelir (saf + testli); burası yalnız
 * gövdeyi kurar. Renk de tek kaynaktan: `ANOMALY_SIGN_COLORS` (pozitif KIRMIZI ·
 * negatif MAVİ) — operatörün kutupluluk kuralı.
 *
 * Ok bir GÖSTERİMDİR: uzunluk ölçüm değil, verilen gösterim uzunluğudur
 * (`userData.nominalLength = true`). Metre/mesafe iddiası bu modülden çıkmaz.
 */

import * as THREE from "three";
import { ANOMALY_SIGN_COLORS } from "../hybrid/structureMeshes.js";
import { makeDetailSprite } from "./labels.js";

/** Ok grubunun adı — iki harita da temizlerken bunu arar. */
export const DIRECTION_ARROW_GROUP = "directionArrows";

/** Şaft, ok başının dibinde biter (gövde başı ok başının içine girmez). */
const SHAFT_END_SHARE = 0.78;
/** Ok başı: yarıçap ve boy, ok uzunluğuna orandır. */
const HEAD_RADIUS_SHARE = 0.07;
const HEAD_LENGTH_SHARE = 0.22;
/** Etiket plakası yüksekliği: ok uzunluğuna oranı. */
const LABEL_HEIGHT_SHARE = 0.16;
/** `makeDetailSprite` plakası 3,0 × 0,85 birimdir — etiket boyu buna göre ölçeklenir. */
const DETAIL_SPRITE_ASPECT = 3.0 / 0.85;

/**
 * Etiket plakası — metin çizimi 2B tuval bağlamı ister.
 *
 * Bağlam yoksa (başsız koşum, tuval ayrılamadı) PLAKA çizilmez; etiket metni
 * `userData.label`da KALIR — bilgi kaybolmaz, yalnız 3B yazı çizilmez. Kapı
 * bilinçli: tek bir tuval hatası canlı turu (250 ms) düşürürdü, okun kendisi
 * ise geometridir.
 *
 * @returns {THREE.Sprite|null}
 */
function directionLabel(text, accentHex) {
  const canvas = typeof document?.createElement === "function" ? document.createElement("canvas") : null;
  if (!canvas || typeof canvas.getContext !== "function") return null;
  return makeDetailSprite(text, [], { accentHex });
}

/** Renk anahtarı → hex (tek kaynak `ANOMALY_SIGN_COLORS`). */
export function indicatorColor(colorKey) {
  const color = ANOMALY_SIGN_COLORS?.[colorKey];
  return Number.isFinite(color) ? color : 0xffffff;
}

/** Hex → `#rrggbb` (etiket çerçevesi için). */
function cssHex(hex) {
  return `#${Number(hex).toString(16).padStart(6, "0")}`;
}

/** Yön listesini birim THREE vektörüne çevir (geçersizse `null`). */
function unitVector(direction) {
  const list = Array.isArray(direction) ? direction.map(Number) : [];
  if (list.length !== 3 || !list.every((v) => Number.isFinite(v))) return null;
  const v = new THREE.Vector3(list[0], list[1], list[2]);
  if (!(v.length() > 0)) return null;
  return v.normalize();
}

/**
 * Tek yön oku: şaft + ok başı + derece etiketi.
 *
 * @param {{direction:number[], lengthM:number|null, colorKey?:string, label:string,
 *   kind?:string, color?:number}} spec — `directionIndicator` çıktısı; `color`
 *   verilirse `colorKey` yerine O kullanılır (kutupluluk değil, bağlam rengi:
 *   canlı istikamet iğnesi ölçüm noktasının sarısıdır)
 * @param {{lengthM?:number}} [options] — `spec.lengthM` yoksa kullanılacak uzunluk
 * @returns {THREE.Group|null} — yön ya da uzunluk yoksa `null` (uydurma ok yok)
 */
export function buildDirectionArrow(spec, options = {}) {
  const dir = unitVector(spec?.direction);
  const given = Number(spec?.lengthM ?? options?.lengthM);
  const lengthM = Number.isFinite(given) && given > 0 ? given : null;
  if (!dir || lengthM === null) return null;

  const explicitColor = Number(spec?.color);
  const color = Number.isFinite(explicitColor) ? explicitColor : indicatorColor(spec?.colorKey);
  const group = new THREE.Group();
  group.name = `directionArrow-${spec?.kind || "dir"}`;
  group.userData = {
    kind: spec?.kind || null,
    colorKey: spec?.colorKey || null,
    label: spec?.label || "",
    direction: [dir.x, dir.y, dir.z],
    lengthM,
    // Gösterim uzunluğu — ölçülen mesafe DEĞİL.
    nominalLength: true,
  };

  const shaftEnd = lengthM * SHAFT_END_SHARE;
  const shaft = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, shaftEnd, 0)]),
    new THREE.LineBasicMaterial({ color }),
  );
  shaft.name = "directionArrowShaft";
  group.add(shaft);

  const head = new THREE.Mesh(
    new THREE.ConeGeometry(lengthM * HEAD_RADIUS_SHARE, lengthM * HEAD_LENGTH_SHARE, 16),
    new THREE.MeshBasicMaterial({ color }),
  );
  head.name = "directionArrowHead";
  // Koni varsayılan olarak +Y'ye bakar: şaftın ucuna yönlendirilir.
  head.position.set(0, lengthM - (lengthM * HEAD_LENGTH_SHARE) / 2, 0);
  group.add(head);

  // Ok +Y'de kurulur; grup yöne döndürülür (tek dönüş, tüm parçalar birlikte).
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

  if (spec?.label) {
    const labelHeightM = Math.max(0.05, lengthM * LABEL_HEIGHT_SHARE);
    const label = directionLabel(String(spec.label), cssHex(color));
    if (label) {
      label.name = "directionArrowLabel";
      label.visible = true;
      label.scale.set(labelHeightM * DETAIL_SPRITE_ASPECT, labelHeightM, 1);
      // Etiket ok ucunun biraz ötesinde ve üstünde durur (ok başını örtmez).
      const tip = dir.clone().multiplyScalar(lengthM * 1.02);
      label.position.set(
        tip.x,
        tip.y + labelHeightM * 0.62,
        tip.z,
      );
      group.add(label);
    }
  }

  return group;
}

/**
 * Birden çok oku TEK grupta kur (haritalar bu grubu ekler/kaldırır).
 *
 * @param {Array} indicators — `directionIndicator` çıktısı (`indicators`)
 * @param {{fallbackLengthM?:number}} [options]
 * @returns {THREE.Group|null} — hiç ok kurulamadıysa `null` (boş grup eklenmez)
 */
export function buildDirectionArrows(indicators, options = {}) {
  const list = Array.isArray(indicators) ? indicators : [];
  const group = new THREE.Group();
  group.name = DIRECTION_ARROW_GROUP;
  for (const spec of list) {
    const arrow = buildDirectionArrow(spec, { lengthM: options?.fallbackLengthM });
    if (arrow) group.add(arrow);
  }
  if (group.children.length === 0) {
    group.traverse?.((obj) => {
      obj.geometry?.dispose?.();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m?.dispose?.());
      }
    });
    return null;
  }
  return group;
}

/** Grubu ve tüm GPU kaynaklarını bırak (temizlik tek yerden). */
export function disposeDirectionArrows(group) {
  if (!group) return;
  group.traverse?.((obj) => {
    obj.geometry?.dispose?.();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        mat?.map?.dispose?.();
        mat?.dispose?.();
      }
    }
  });
  group.parent?.remove?.(group);
}
