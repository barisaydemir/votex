import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { state } from "../../app/state.js";
import { colorByDepth, edgeColorByDepth } from "../colors.js";
import { formatDepthUnit } from "../depthDisplay.js";
import { makeBadgeSprite, makeDetailSprite } from "../labels.js";
import { recordSegmentToWorld } from "../coords.js";
import { applyTierGhost, makeTierLabel } from "./tierGhost.js";

// Kemer profili TEK kaynaktan gelir: `ui/viewer/vaultProfile.js`. HİBRİT
// sahnesi aynı fonksiyonu okur — iki ayrı kemer kuralı yazma.
import { unitVaultShape } from "../vaultProfile.js";

/**
 * Kısa tünel UZATILMAZ: yalnızca sıfır uzunluklu (çizilemeyen) segmentlere
 * görünürlük için asgari 0.45 birim pay verilir.
 * @returns {{p1:{x:number,z:number}, len:number}}
 */
export function resolveTunnelSegmentLength(p0, p1) {
  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dz);
  if (len >= 0.08) return { p1: { x: p1.x, z: p1.z }, len };
  const bump = 0.45;
  if (len < 1e-5) return { p1: { x: p0.x + bump, z: p0.z }, len: bump };
  return {
    p1: { x: p0.x + (dx / len) * bump, z: p0.z + (dz / len) * bump },
    len: bump,
  };
}

/**
 * Ölçümsel çizim ölçüleri: zorla büyütme yok.
 * @param {{floorM:number, crownM:number, hM:number, wM:number, vertExag:number, len:number}} m
 */
export function tunnelDrawDims({ floorM, crownM, hM, wM, vertExag, len }) {
  const widthDraw = Math.max(Number(wM) || 0, 0.05);
  const heightDraw = Math.max((Number(hM) || 0) * vertExag, 0.05);
  const floorY = -Math.max(floorM, crownM + 0.15) * vertExag;
  const aspect = len / (Number(wM) || 1);
  return {
    widthDraw,
    heightDraw,
    floorY,
    len: Math.max(Number(len) || 0, 0),
    isShortTunnel: aspect < 2.5,
  };
}

/**
 * Tünel: üstü kemerli D-profil; uçlar path (x0,y0)–(x1,y1).
 * Ölçümsel sadakat: genişlik/yükseklik/uzunluk gerçek ölçülerden gelir,
 * kısa tüneller uzatılmaz, dekoratif ışık noktaları eklenmez.
 */
export function makeTunnel(t_, mapW, mapD, vertExag, wireframe, id, num, sideView = false, metricScaleCalibrated = false, depthScaleCalibrated = false) {
  const floorM = Number(t_.floorFromSurfaceM ?? t_.floor_from_surface_m ?? 2);
  const crownM = Number(t_.crownFromSurfaceM ?? t_.crown_from_surface_m ?? 0.5);
  const spanM = Math.max(Math.abs(floorM - crownM), 0.4);
  const hM = Math.max(Number(t_.heightM ?? t_.height_m ?? spanM), 0.4);
  const segment = recordSegmentToWorld(t_, mapW, mapD, sideView);
  if (!segment) return null;
  const a = segment.a;
  const b = segment.b;
  const wM = Math.max(Number(t_.widthM ?? t_.width_m ?? hM), 0.05);

  // Tünel gerçek derinliğinde: kemer üstü crownM, taban floorM derinliğinde
  // (ölçümsel ölçüler, zorla büyütme yok)
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const tunnelLen = Math.hypot(dx, dz);
  const dims = tunnelDrawDims({ floorM, crownM, hM, wM, vertExag, len: tunnelLen });
  const floorY = dims.floorY;
  const heightDraw = dims.heightDraw;
  const widthDraw = dims.widthDraw;
  const isShortTunnel = dims.isShortTunnel;

  const p0 = new THREE.Vector3(a.x, floorY, a.z);
  const p1 = new THREE.Vector3(b.x, floorY, b.z);
  const resolved = resolveTunnelSegmentLength(p0, p1);
  p1.x = resolved.p1.x;
  p1.z = resolved.p1.z;
  const len = resolved.len;

  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  const wallColor = colorByDepth(Math.min(crownM, floorM), "tunnel");
  const edgeColor = edgeColorByDepth(Math.min(crownM, floorM), "tunnel");

  const zAxis = new THREE.Vector3().subVectors(p1, p0).normalize();
  let xAxis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), zAxis);
  if (xAxis.lengthSq() < 1e-8) xAxis.set(1, 0, 0);
  xAxis.normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  const quat = new THREE.Quaternion().setFromRotationMatrix(basis);

  const group = new THREE.Group();
  group.userData.focusId = id;
  group.userData.type = "tunnel";

  if (isShortTunnel) {
    // ── Kısa tünel: ölçülen genişlik × yükseklik × uzunluk ──
    const corridorH = heightDraw;
    const corridorW = widthDraw;
    const rBox = Math.min(0.06, Math.min(corridorW, corridorH) * 0.15);
    const corridorGeo = new RoundedBoxGeometry(corridorW, corridorH, len, 3, rBox);
    const corridorMat = new THREE.MeshStandardMaterial({
      color: wallColor, emissive: wallColor, emissiveIntensity: 0.2,
      transparent: true, opacity: 0.5,
      roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide, depthWrite: false,
    });
    const corridor = new THREE.Mesh(corridorGeo, corridorMat);
    corridor.position.copy(mid);
    corridor.quaternion.copy(quat);
    group.add(corridor);

    // İç karanlık gövde — aynı ölçülerde, dekoratif ışık noktası yok
    const inner = new THREE.Mesh(
      new RoundedBoxGeometry(corridorW * 0.9, corridorH * 0.9, len * 0.98, 2, rBox * 0.5),
      new THREE.MeshStandardMaterial({
        color: 0x080e14, transparent: true, opacity: 0.45,
        roughness: 0.95, side: THREE.BackSide, depthWrite: false,
      })
    );
    inner.position.copy(mid);
    inner.quaternion.copy(quat);
    group.add(inner);

    // Kenar çizgisi (ölçülen kesiti gösterir)
    const edgeLine = new THREE.LineSegments(
      new THREE.EdgesGeometry(corridorGeo),
      new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.7 })
    );
    edgeLine.position.copy(mid);
    edgeLine.quaternion.copy(quat);
    group.add(edgeLine);
  } else {
    // ── Uzun tünel: ölçümsel D kemer ──
    const shape = unitVaultShape(widthDraw * 0.5, heightDraw);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: len,
      bevelEnabled: false,
      curveSegments: 28,
      steps: Math.max(1, Math.floor(len / 1.2)),
    });
    geo.translate(0, 0, -len * 0.5);

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: wallColor,
        transparent: true,
        opacity: wireframe ? 0.35 : sideView ? 0.5 : 0.55,
        roughness: 0.7,
        metalness: 0.05,
        side: THREE.DoubleSide,
        wireframe: !!wireframe,
        depthWrite: false,
      })
    );
    mesh.position.copy(mid);
    mesh.quaternion.copy(quat);
    group.add(mesh);

    const inner = new THREE.Mesh(
      geo.clone(),
      new THREE.MeshStandardMaterial({
        color: 0x0a1216,
        transparent: true,
        opacity: 0.5,
        roughness: 0.95,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    inner.position.copy(mid);
    inner.position.y += heightDraw * 0.02;
    inner.quaternion.copy(quat);
    group.add(inner);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(widthDraw * 0.98, len * 0.98),
      new THREE.MeshStandardMaterial({
        color: 0x1a3038,
        transparent: true,
        opacity: 0.55,
        roughness: 0.95,
        depthWrite: false,
      })
    );
    floor.position.copy(mid);
    floor.position.y += 0.02;
    floor.quaternion.copy(quat);
    floor.rotateX(-Math.PI / 2);
    group.add(floor);
  } // else (uzun tünel kemer bloğu sonu)

  // Kemer kaburga çerçeveleri
  const frameMat = new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.8 });
  const hw = widthDraw * 0.5;
  for (let i = 1; i <= 4; i++) {
    const tt = i / 5;
    const pos = new THREE.Vector3().lerpVectors(p0, p1, tt);
    const pts = [new THREE.Vector3(-hw, 0, 0)];
    for (let s = 0; s <= 24; s++) {
      const ang = (s / 24) * Math.PI;
      pts.push(new THREE.Vector3(Math.cos(ang) * hw, Math.sin(ang) * heightDraw, 0));
    }
    pts.push(new THREE.Vector3(-hw, 0, 0));
    const frame = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), frameMat);
    frame.position.copy(pos);
    frame.quaternion.copy(quat);
    group.add(frame);
  }

  const direction = t_.direction || t_.heading || "?";
  const bearing = Math.round(t_.bearingDeg ?? t_.bearing_deg ?? 0);
  const heading = t_.heading || "";
  const linkLabel = t_.geometry?.label || t_.geometry?.Label || "";
  const isLink = String(linkLabel).toLowerCase().includes("bağlantı");
  const title = isLink ? `${num}. Bağlantı` : `${num}. Tünel · ${direction}`;

  const badge = makeBadgeSprite(num, isLink ? "#9ec8a8" : "#4ec0d4");
  badge.position.copy(mid);
  badge.position.y += heightDraw + 1.1;
  badge.position.x += ((num % 3) - 1) * 0.4;
  group.add(badge);

  const kotM = Number(state.structureKotM?.[id]) || 0;
  const coverShow = Math.min(crownM, floorM) + kotM;
  const planUnit = metricScaleCalibrated ? "m" : "render unit";
  const detail = makeDetailSprite(title, [
    `merkez noktası: ${mid.x.toFixed(1)}, ${(-coverShow).toFixed(1)}, ${mid.z.toFixed(1)} ${planUnit}`,
    isLink
      ? `oda bağlantısı · ${heading} ${bearing}°`
      : `${heading} ${bearing}° · ${widthDraw.toFixed(2)}×${hM.toFixed(2)} ${planUnit}`,
    `derinlik ${formatDepthUnit(coverShow, state.surfaceState)} · ölçülen kesit`,
  ]);
  detail.position.copy(mid);
  detail.position.y += heightDraw + 2.4;
  group.add(detail);

  const coverLen = Math.max(coverShow, 0) * vertExag;
  if (coverLen > 0.05) {
    group.add(
      new THREE.ArrowHelper(
        new THREE.Vector3(0, -1, 0),
        new THREE.Vector3(mid.x + widthDraw * 0.55, kotM * vertExag + 0.02, mid.z),
        coverLen,
        0xa8e0a0,
        0.28,
        0.16
      )
    );
  }
  group.add(
    new THREE.ArrowHelper(
      zAxis,
      mid.clone().add(new THREE.Vector3(0, heightDraw * 0.3, 0)),
      Math.min(len * 0.35, 3.2),
      0xffd27a,
      0.4,
      0.25
    )
  );

  state.structureTargets[id] = {
    position: mid.clone().add(new THREE.Vector3(0, heightDraw * 0.5, 0)),
    object: group,
    detailLabel: detail,
    radius: Math.max(widthDraw, heightDraw, len * 0.25, 2),
    title,
    depthM: depthScaleCalibrated ? coverShow : null,
    depthUnits: depthScaleCalibrated ? 0 : coverShow,
    depthScaleCalibrated,
  };

  const tier = Number(t_.tier ?? 0);
  if (tier > 0) {
    applyTierGhost(group, tier);
    const tl = makeTierLabel(tier, t_.depthEstimateM ?? t_.depth_estimate_m, depthScaleCalibrated);
    if (tl) {
      tl.position.copy(mid);
      tl.position.y += heightDraw + 2.6;
      group.add(tl);
    }
  }

  return group;
}

export function tunnelVaultShape(halfW, height) {
  return unitVaultShape(halfW, height);
}
