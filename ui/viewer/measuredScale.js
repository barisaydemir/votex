/**
 * measuredScale.js — Votex çizimlerinin tek ölçek politikası.
 *
 * İki kip vardır:
 *   "measured"  (varsayılan) — yalnızca ölçülen geometri çizilir; dekoratif
 *                              halo/glow/parıltı/pürüz kapalıdır.
 *   "decorated"             — eski dekoratif efektler geri açılır (sunum/denetim
 *                              amaçlı); ölçülen gövde yine değişmez.
 *
 * Kayıt bazlı açık istekler (ör. surface.terrainNoise === true) "measured"
 * kipinde de tek başına çalışır; "decorated" kipi hepsini açar.
 */
import * as THREE from "three";
import { state } from "../app/state.js";

export const MEASURED_MODE = "measured";
export const DECORATED_MODE = "decorated";

/** Denetim kutusunda gösterilebilen sentetik öğeler. */
export const SYNTHETIC_ITEMS = Object.freeze([
  { key: "metalGlow", label: "Metal halo / glow" },
  { key: "terrainNoise", label: "Sentetik arazi pürüzü" },
  { key: "chamberRoughness", label: "Oda yüzey pürüzü" },
  { key: "chamberSparkles", label: "İç parıltı noktaları" },
  { key: "shaftSparkles", label: "Su damlacık parıltısı" },
  { key: "alarmDecorations", label: "Alarm halo / gölge halkası" },
  { key: "csvMetalHalo", label: "CSV metal halo" },
]);

export function decorationMode() {
  return state.measuredScaleMode === DECORATED_MODE ? DECORATED_MODE : MEASURED_MODE;
}

export function setDecorationMode(mode) {
  const next = String(mode) === DECORATED_MODE ? DECORATED_MODE : MEASURED_MODE;
  state.measuredScaleMode = next;
  return next;
}

export function toggleDecorationMode() {
  return setDecorationMode(decorationMode() === MEASURED_MODE ? DECORATED_MODE : MEASURED_MODE);
}

export function decorationsEnabled() {
  return decorationMode() === DECORATED_MODE;
}

/**
 * Tek bir sentetik öğe çizilsin mi?
 * @param {string} _name - tanılama için (SYNTHETIC_ITEMS anahtarı)
 * @param {boolean} explicit - kayıt/surface seviyesinde açıkça istenmiş mi
 */
export function syntheticEnabled(_name, explicit = false) {
  return decorationsEnabled() || explicit === true;
}

/** Ölçülen metal/tünel/oda boyutları (render unit). */
export function measuredSizeOfShape(shape) {
  const width = Number(shape?.widthM ?? shape?.width_m ?? (Number(shape?.rx) || 0) * 2);
  const length = Number(shape?.lengthM ?? shape?.length_m ?? (Number(shape?.ry) || 0) * 2);
  const height = Number(shape?.heightM ?? shape?.height_m ?? Math.max(
    (Number(shape?.bottomDepthM ?? shape?.bottom_depth_m) || 0)
      - (Number(shape?.topDepthM ?? shape?.top_depth_m) || 0),
    0,
  ));
  return {
    x: Math.max(Number.isFinite(width) ? width : 0, 0),
    y: Math.max(Number.isFinite(height) ? height : 0, 0),
    z: Math.max(Number.isFinite(length) ? length : 0, 0),
  };
}

const box = new THREE.Box3();

function extentOf(object) {
  box.setFromObject(object);
  const size = new THREE.Vector3();
  box.getSize(size);
  return { x: size.x, y: size.y, z: size.z };
}

function unionInto(target, extent) {
  target.x = Math.max(target.x, extent.x);
  target.y = Math.max(target.y, extent.y);
  target.z = Math.max(target.z, extent.z);
}

function ratio(drawn, measured) {
  if (!(measured > 1e-6)) return drawn > 1e-6 ? null : 1;
  return drawn / measured;
}

/**
 * Sahnedeki her tespit için "ölçülen" ve "çizilen" boyutu karşılaştırır.
 *
 * Gövde (visualRole "shape") ve kılavuz (visualRole "guide") ayrı gruplanır;
 * sinyal katmanı (kabuk/plume) ölçüm karşılaştırmasına girmez çünkü zaten
 * ölçüm değil sinyaldir. Yüzeydeki ayak izi halkası da kılavuzdadır.
 *
 * @returns {{rows:Array, worstRatio:number, flagCount:number}}
 */
export function collectScaleAudit(group, flagThreshold = 1.001) {
  const shapes = new Map();
  if (!group?.traverse) return { rows: [], worstRatio: 1, flagCount: 0 };

  group.traverse((object) => {
    if (!object.visible) return;
    if (!object.isMesh && !object.isLine && !object.isPoints) return;
    const data = object.userData || {};
    const detectionId = data.legacyDetectionId || data.focusId || null;
    if (detectionId == null) return;
    const role = data.legacyVisualRole || "shape";
    const measured = measuredSizeOfShape(data.legacyShape || {});
    if (!(measured.x > 0 || measured.y > 0 || measured.z > 0)) return;
    const key = String(detectionId);
    let entry = shapes.get(key);
    if (!entry) {
      entry = { id: key, measured, shape: { x: 0, y: 0, z: 0 }, guide: { x: 0, y: 0, z: 0 } };
      shapes.set(key, entry);
    }
    unionInto(entry[role === "guide" ? "guide" : "shape"], extentOf(object));
  });

  const rows = [];
  let worstRatio = 1;
  let flagCount = 0;
  for (const entry of shapes.values()) {
    for (const role of ["shape", "guide"]) {
      const drawn = entry[role];
      const axes = [
        ["x", drawn.x, entry.measured.x],
        ["z", drawn.z, entry.measured.z],
        ["y", drawn.y, entry.measured.y],
      ];
      for (const [axis, drawnValue, measuredValue] of axes) {
        if (!(measuredValue > 1e-6) || !(drawnValue > 1e-6)) continue;
        const r = ratio(drawnValue, measuredValue);
        const flagged = r > flagThreshold;
        if (flagged) flagCount += 1;
        if (r > worstRatio) worstRatio = r;
        rows.push({
          id: entry.id,
          role,
          axis,
          measured: measuredValue,
          drawn: drawnValue,
          ratio: r,
          flagged,
        });
      }
    }
  }
  rows.sort((a, b) => b.ratio - a.ratio);
  return { rows, worstRatio, flagCount };
}
