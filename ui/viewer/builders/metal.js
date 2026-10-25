import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { state } from "../../app/state.js";
import { syntheticEnabled } from "../measuredScale.js";
import { colorByDepth } from "../colors.js";
import { formatDepthUnit } from "../depthDisplay.js";
import { makeBadgeSprite, makeDetailSprite } from "../labels.js";
import { recordPointToWorld } from "../coords.js";
import { applyTierGhost, makeTierLabel } from "./tierGhost.js";
import { t } from "../../i18n/index.js";
import { metalCueTitle } from "../../i18n/labels.js";
// Bağımsız kırmızı kararı TEK yerde (`ui/hybrid/objectSummary.js`): HİBRİT
// listesi ile DTA 3B'si aynı kaydı aynı dilde göstermeli — burada ikinci bir
// host kuralı yazma.
import { isIndependentRedAnomaly } from "../../hybrid/objectSummary.js";

/** Ek glow zarfı — dekoratif; yalnız decorated kipinde çizilir. */
const METAL_GLOW_ENVELOPE = 1.6;

function cueTitleOf(m) {
  return metalCueTitle(m, { short: true });
}

function fieldMat(color, opacity, wireframe, emissiveI = 0.35) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: wireframe ? emissiveI * 0.5 : emissiveI,
    transparent: true,
    opacity: wireframe ? Math.min(opacity, 0.28) : opacity,
    roughness: 0.55,
    metalness: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
    wireframe: !!wireframe,
  });
}

/**
 * Bağımsız kırmızı anomali gövdesi (host'u geri çekilen metal): AÇIK tel kabuk
 * + 6 yaylı KESİKLİ taban halkası. HİBRİT sahnesiyle aynı dil
 * (`ui/hybrid/structureMeshes.js` → `buildMetal`): kapalı gövde ve sürekli
 * halka "bir yapının içinde" demektir, bu kayıt bağımsızdır.
 *
 * Ölçü ESNETİLMEZ: kabuk/halka ölçülen ayak izine (w × l) ve gösterim
 * yüksekliğine oturur (birim ikosahedron kendi bbox'ından ölçeklenir).
 *
 * @returns {THREE.Group} `userData.independent = true`
 */
export function buildIndependentAnomalyShell({ widthM, lengthM, heightM, color = 0xff5a5a } = {}) {
  const w = Math.max(Number(widthM) || 0, 0.05);
  // En/boy ÖLÇÜLEN değerlerdir: biri diğerine büyütülmez (kare varsayımı yok).
  const l = Number(lengthM) > 0 ? Number(lengthM) : w;
  const h = Math.max(Number(heightM) || 0, 0.05);
  const group = new THREE.Group();
  group.userData.independent = true;

  const unit = new THREE.IcosahedronGeometry(1, 1);
  unit.computeBoundingBox();
  const u = unit.boundingBox.getSize(new THREE.Vector3());
  const shell = new THREE.Mesh(
    unit,
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, wireframe: true }),
  );
  shell.scale.set(w / Math.max(u.x, 1e-6), h / Math.max(u.y, 1e-6), l / Math.max(u.z, 1e-6));
  group.add(shell);

  // Kesikli taban halkası: 6 yay, aralarında boşluk; elips (w × l).
  const ringR = w / 2;
  const arcMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (let i = 0; i < 6; i += 1) {
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(
        ringR * 0.86,
        ringR,
        10,
        1,
        (i * Math.PI * 2) / 6 + 0.18,
        (Math.PI * 2) / 6 - 0.36,
      ),
      arcMat,
    );
    arc.scale.set(1, l / Math.max(w, 1e-6), 1);
    arc.rotation.x = -Math.PI / 2;
    arc.position.y = -h / 2;
    group.add(arc);
  }
  return group;
}

/** Kırmızı = ani renk geçişi / yapı içi dolgu — kendi başına yapı değil. */
export function makeMetal(m, mapW, mapD, vertExag, wireframe, id, num, sideView = false, metricScaleCalibrated = false, depthScaleCalibrated = false) {
  const host = m.hostKind ?? m.host_kind ?? "";
  const inside = !!(m.insideChamber ?? m.inside_chamber);
  // Host yoksa bile çiz — her metal haritada görünsün
  // if (!host || !inside) return null;  // eskisi: sadece chamber içi

  const { x, z } = recordPointToWorld(m, "cx", "cy", mapW, mapD, sideView);
  const dM = Number(m.depthFromSurfaceM ?? m.depth_from_surface_m ?? 1);
  const wM = Math.max(m.widthM ?? m.width_m ?? 1.2, 0.4);
  const lM = Math.max(m.lengthM ?? m.length_m ?? wM, 0.4);
  const spreadM = Math.max(m.spreadM ?? m.spread_m ?? Math.max(wM, lM) * 0.5, 0.3);
  const strength = Number(m.fieldStrength ?? m.field_strength ?? m.intensity ?? 0.5);
  const plumeH = Math.max(m.plumeHeightM ?? m.plume_height_m ?? 0.5, 0.2);
  const bearing = ((m.bearingDeg ?? m.bearing_deg ?? 0) * Math.PI) / 180;
  const hostTitle = cueTitleOf(m);
  const baseColor = colorByDepth(dM, "metal");
  const opCore = Math.min(0.7, Math.max(0.3, 0.35 + strength * 0.35));

  const group = new THREE.Group();
  group.userData.focusId = id;
  group.userData.type = "metal";

  const applyOrient = () => {
    // Yan: döndürme yok — kırmızı haritadaki ayakizinin altında kalsın
    if (sideView) return;
    if (Math.abs(bearing) > 0.02) {
      group.rotation.y = -bearing;
    }
  };

  // Ölçümsel yalnız: dekoratif glow/halo efektlerini kapalı tut, sadece
  // ölçülen yüzeyi boyarla göster. Açıklığa açık ses/ışık alarmı ayrı।
  const showMetalGlow = syntheticEnabled("metalGlow");

  if (host === "shaft") {
    const h = plumeH * vertExag;
    const r = Math.max(Math.min(wM, lM) * 0.5, 0.05);
    const y = -(dM * vertExag);
    // Ana gövde — silindirik plume
    group.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.95, r * 1.05, h, 24, 1, true),
        fieldMat(baseColor, opCore * 0.85, wireframe, 0.3 + strength * 0.5)
      )
    );
    if (showMetalGlow) {
      // Dış glow halka
      group.add(
        new THREE.Mesh(
          new THREE.CylinderGeometry(r * 1.25, r * 1.35, h * 0.92, 20, 1, true),
          fieldMat(0xc04028, opCore * 0.3, false, (0.3 + strength * 0.5) * 0.6)
        )
      );
      // Üst koni — plume ağzı
      const coneH = h * 0.18;
      group.add(
        new THREE.Mesh(
          new THREE.ConeGeometry(r * 1.1, coneH, 20, 1, true),
          fieldMat(baseColor, opCore * 0.5, false, (0.3 + strength * 0.5) * 0.7)
        )
      );
      // Glow küre (güçlü metal için)
      if (strength > 0.5) {
        const glowR = Math.max(wM, lM) * 0.55;
        const glow = new THREE.Mesh(
          new THREE.SphereGeometry(glowR, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0xff4422, emissive: 0xff2200,
            emissiveIntensity: strength * 1.5,
            transparent: true, opacity: 0.12 + strength * 0.1,
            depthWrite: false, side: THREE.DoubleSide,
          })
        );
        group.add(glow);
      }
    }
    group.position.set(x, y, z);
    applyOrient();
  } else if (host === "tunnel") {
    const h = plumeH * vertExag;
    const along = Math.max(lM, 0.05);
    const cross = Math.max(wM, 0.05);
    // Ana yapı — yuvarlatılmış kutu (ölçülen along/cross)
    const coreGeo = new RoundedBoxGeometry(along, h, cross, 3, 0.06);
    group.add(new THREE.Mesh(coreGeo, fieldMat(baseColor, opCore * 0.72, wireframe, 0.3 + strength * 0.5)));
    if (showMetalGlow) {
      // Dış glow — strength orantılı
      const gScale = 1.0 + (0.08 + strength * 0.12);
      group.add(
        new THREE.Mesh(
          new RoundedBoxGeometry(along * gScale, h * 0.7, cross * gScale, 3, 0.06 * 1.2),
          fieldMat(0xc04028, opCore * (sideView ? 0.32 : 0.25), false, (0.3 + strength * 0.5) * 0.5)
        )
      );
      // Glow küre
      if (strength > 0.5) {
        const glowR = Math.max(along, cross) * 0.4;
        group.add(new THREE.Mesh(
          new THREE.SphereGeometry(glowR, 14, 14),
          new THREE.MeshStandardMaterial({
            color: 0xff4422, emissive: 0xff2200,
            emissiveIntensity: strength * 1.2,
            transparent: true, opacity: 0.08 + strength * 0.08,
            depthWrite: false, side: THREE.DoubleSide,
          })
        ));
      }
    }
    group.position.set(x, -(dM * vertExag), z);
    applyOrient();
  } else if (host === "room" || host === "tomb") {
    const h = plumeH * vertExag;
    // Ana yapı — yuvarlatılmış kutu (ölçülen wM, h, lM)
    const coreGeo = new RoundedBoxGeometry(wM, h, lM, 3, 0.06);
    group.add(new THREE.Mesh(coreGeo, fieldMat(baseColor, opCore * 0.7, wireframe, 0.3 + strength * 0.5)));
    if (showMetalGlow) {
      // Dış glow
      const gScale = 1.0 + (0.08 + strength * 0.12);
      group.add(
        new THREE.Mesh(
          new RoundedBoxGeometry(wM * gScale, h * 0.7, lM * gScale, 3, 0.06 * 1.2),
          fieldMat(0xb83820, opCore * 0.25, false, (0.3 + strength * 0.5) * 0.5)
        )
      );
      // Glow küre
      if (strength > 0.5) {
        const glowR = Math.max(wM, lM) * 0.4;
        group.add(new THREE.Mesh(
          new THREE.SphereGeometry(glowR, 14, 14),
          new THREE.MeshStandardMaterial({
            color: 0xff4422, emissive: 0xff2200,
            emissiveIntensity: strength * 1.2,
            transparent: true, opacity: 0.08 + strength * 0.08,
            depthWrite: false, side: THREE.DoubleSide,
          })
        ));
      }
    }
    group.position.set(x, -(dM * vertExag), z);
    applyOrient();
  } else if (isIndependentRedAnomaly(m)) {
    // BAĞIMSIZ KIRMIZI ANOMALİ: host'u geri çekildi — kapalı gövde DEĞİL.
    // Açık tel kabuk + kesikli taban halkası (HİBRİT sahnesiyle aynı dil);
    // parlaklık/hale eklenmez, kayıt "yapı içinde" gibi görünmemeli.
    group.add(
      buildIndependentAnomalyShell({
        widthM: wM,
        lengthM: lM,
        heightM: Math.max(plumeH * vertExag, 0.05),
        color: baseColor,
      }),
    );
    group.position.set(x, -(dM * vertExag), z);
    applyOrient();
  } else {
    // Host kimliği okunamayan eski kayıt — ölçülen havuz çapına göre küre
    // (büyütme yok). Bağımsızlık KANITI olmadığı için ayrı dil kullanılmaz.
    const h = Math.max(plumeH * vertExag, 0.05);
    const s = Math.max(wM, lM, 0.05);
    // Ana küre — metal tespit topu (örüntü tabanlı ölçekle)
    const sphereR = s * 0.45;
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(sphereR, 20, 20),
      fieldMat(baseColor, opCore, wireframe, 0.3 + strength * 0.5)
    );
    sphere.position.y = -h * 0.15;
    group.add(sphere);
    if (showMetalGlow) {
      // Dış glow küre
      group.add(new THREE.Mesh(
        new RoundedBoxGeometry(s, h, s, 3, 0.06),
        fieldMat(0xc04028, opCore * 0.2, false, (0.3 + strength * 0.5) * 0.4)
      ));
      // Ek glow (strength > 0.6)
      if (strength > 0.6) {
        group.add(new THREE.Mesh(
          new THREE.SphereGeometry(sphereR * METAL_GLOW_ENVELOPE, 14, 14),
          new THREE.MeshStandardMaterial({
            color: 0xff4422, emissive: 0xff2200,
            emissiveIntensity: strength * 1.8,
            transparent: true, opacity: 0.1 + strength * 0.1,
            depthWrite: false, side: THREE.DoubleSide,
          })
        ));
      }
    }
    group.position.set(x, -(dM * vertExag), z);
    applyOrient();
  }

  const title = `${num}. ${hostTitle || 'Metal'}`;
  const badge = makeBadgeSprite(num, "#d4a060");
  const badgeY = plumeH * vertExag * 0.55 + 1.0;
  badge.position.set(((num % 3) - 1) * 0.35, badgeY, ((num % 2) * 2 - 1) * 0.25);
  group.add(badge);

  const detailDepth = dM + (Number(state.structureKotM?.[id]) || 0);
  const gpsLines = [];
  try {
    if (window.__gpsMod?.getGpsState()?.active) {
      const gps = window.__gpsMod.localToGps(x, z);
      if (gps) gpsLines.push(`📍 ${gps.lat.toFixed(6)}°N, ${gps.lon.toFixed(6)}°E`);
    }
  } catch(e) {}
  const planUnit = metricScaleCalibrated ? "m" : "render unit";
  const detail = makeDetailSprite(title, [
    `merkez X/Z: ${x.toFixed(2)}, ${z.toFixed(2)} ${planUnit}`,
    ...gpsLines,
    `derinlik ${formatDepthUnit(detailDepth, state.surfaceState)} · genişlik ${wM.toFixed(1)} ${planUnit}`,
    t("msg.fill3d", { pct: Math.round(strength * 100) }) + (hostTitle ? ` · ${hostTitle}` : ""),
  ]);
  detail.position.set(0, badgeY + 1.1, 0);
  group.add(detail);

  state.structureTargets[id] = {
    position: new THREE.Vector3(x, -(dM * vertExag), z),
    object: group,
    detailLabel: detail,
    radius: Math.max(wM, lM, spreadM, plumeH) * 0.55,
    title,
    depthM: depthScaleCalibrated ? detailDepth : null,
    depthUnits: depthScaleCalibrated ? 0 : dM,
    depthScaleCalibrated,
  };

  const tier = Number(m.tier ?? 0);
  if (tier > 0) {
    applyTierGhost(group, tier);
    const tl = makeTierLabel(tier, m.depthEstimateM ?? m.depth_estimate_m, depthScaleCalibrated);
    if (tl) {
      tl.position.set(0, badgeY + 1.7, 0);
      group.add(tl);
    }
  }

  return group;
}

/** 3D mesh yoksa bile (yapı dışı alan) kameranın gideceği nokta. */
export function ensureMetalFocusTarget(m, id, mapW, mapD, vertExag, sideView = false, depthScaleCalibrated = false) {
  if (!m || !id || state.structureTargets[id]) return;
  const { x, z } = recordPointToWorld(m, "cx", "cy", mapW, mapD, sideView);
  const dM = Number(m.depthFromSurfaceM ?? m.depth_from_surface_m ?? 1);
  const wM = Math.max(m.widthM ?? m.width_m ?? 1.2, 0.4);
  const lM = Math.max(m.lengthM ?? m.length_m ?? wM, 0.4);
  const spreadM = Math.max(m.spreadM ?? m.spread_m ?? Math.max(wM, lM) * 0.5, 0.3);
  const title = metalCueTitle(m, { short: true });
  state.structureTargets[id] = {
    position: new THREE.Vector3(x, -(dM * Math.max(Number(vertExag) || 1, 0.15)), z),
    object: null,
    radius: Math.max(wM, lM, spreadM, 1.6) * 0.6,
    title,
    depthM: depthScaleCalibrated ? dM + (Number(state.structureKotM?.[id]) || 0) : null,
    depthUnits: depthScaleCalibrated ? 0 : dM,
    depthScaleCalibrated,
  };
}
