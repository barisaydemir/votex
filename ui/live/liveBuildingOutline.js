/**
 * liveBuildingOutline.js — ÖLÇÜLEN BİNA AYAK İZİNİN 3B SAHNE ÇİZİMİ.
 *
 * Neden: 2B haritada CAD planı vardı ama operatörün baktığı yer 3B ekran;
 * "bina çizimi 3B'de görünmüyor" geri bildirimi üzerine plan aynı geometriden
 * 3B sahneye de çizilir. Geometri YENİDEN HESAPLANMAZ: duvar/köşe/kılavuz
 * `buildingCorners.planBuildingOutline`tan gelir; burada yalnız saha metre →
 * sahne metre çevrimi ve çizim vardır (ikinci bir plan kuralı yok).
 *
 * Koordinat sözleşmesi TEK: tespit sahaya `liveAnalysis.withScanPosition` ile
 * yazılır (`scanX = origin.x + widthM/2 + det.x`). Geri çevrim de aynıdır:
 * `sahne = tespit − (origin + çerçeve/2)`. Böylece plan çizimi, 3B gövdeler ve
 * manyetik yüzey AYNI yerde üst üste oturur.
 *
 * DÜRÜSTLÜK: ölçülen kutu yoksa, çerçeve/origin okunamazsa ya da halka
 * kapanmıyorsa ÇİZİM YOKTUR (sebep döner) — uydurma duvar/boş zemin çizilmez.
 * Kılavuzlar montaj ipucudur, yapı doğrulaması değildir.
 */

import * as THREE from "three";
import { buildingOutlineText } from "./buildingCorners.js";
import { makeTextSprite } from "../hybrid/targetMarks.js";

/** 3B plan grubunun adı (temizlik ve testler bunu arar). */
export const LIVE_BUILDING_OUTLINE_NAME = "liveBuildingOutline";

/**
 * İKİNCİ PLAN (adım ızgarası yolu) grubunun adı.
 *
 * Ayrı ad şart: aynı sahnede iki plan birlikte durabilir; temizlik ve testler
 * hangi planın kalktığını addan ayırır.
 */
export const LIVE_STEP_GRID_OUTLINE_NAME = "liveStepGridOutline";

/** Duvarların zemin üstü kotu (m) — manyetik yüzeyin altında kalmasın diye düşük. */
const WALL_Y = 0.06;
/** Kılavuz çizgilerinin kotu: duvarlardan biraz aşağıda. */
const GUIDE_Y = 0.045;
/** Ayak izi dolgusunun kotu: zemin plakasının hemen üstü. */
const FILL_Y = 0.015;

/**
 * İki çizim biçimi. Renk SEÇİM değildir: hangi nokta kümesinden geldiğini
 * operatör renkten ayırt eder (konum yolu camgöbeği · adım ızgarası turuncu).
 * Geometri, kalınlık ve ölçü kuralı ikisinde AYNI.
 */
const OUTLINE_VARIANTS = {
  position: {
    name: LIVE_BUILDING_OUTLINE_NAME,
    wall: 0x94e2ff,
    halo: 0x040a10,
    guide: 0x94e2ff,
    corner: 0xf2f7fa,
    fill: 0x1f9eff,
    bodyOpacity: 0.96,
    bandOpacity: 0.85,
  },
  stepgrid: {
    name: LIVE_STEP_GRID_OUTLINE_NAME,
    wall: 0xffc46b,
    halo: 0x120b03,
    guide: 0xffc46b,
    corner: 0xffe6b8,
    fill: 0xff9f43,
    bodyOpacity: 0.82,
    bandOpacity: 0.6,
  },
};

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Plan metresini SAHNE metresine çevir (saf).
 *
 * Çerçeve ya da origin okunamazsa `null`: çizim yeri ölçülmemiş haritada
 * uydurulmaz. Duvarlar halkanın ardışık köşeleridir.
 *
 * @param {object|null} outline — `buildingCorners.planBuildingOutline` çıktısı
 * @param {{frame?:object|null, origin?:{x:number,y:number}|null}} [input]
 * @returns {{loop:Array<{x:number,z:number}>, walls:Array<{x1,z1,x2,z2,lengthM}>,
 *   corners:Array<{x:number,z:number}>, guides:Array<{x1,z1,x2,z2}>,
 *   closed:boolean, widthM:number|null, lengthM:number|null, spanM:number}|null}
 */
export function outlineSceneSpots(outline = null, { frame = null, origin = null } = {}) {
  if (!outline || outline.ok !== true) return null;
  if (!Array.isArray(outline.loop) || outline.loop.length < 4) return null;
  const widthM = num(frame?.widthM);
  const lengthM = num(frame?.lengthM);
  const ox = num(origin?.x);
  const oy = num(origin?.y);
  if (!(widthM > 0) || !(lengthM > 0) || ox === null || oy === null) return null;
  const cx = ox + widthM / 2;
  const cy = oy + lengthM / 2;
  const at = (point) => ({ x: Number(point.x) - cx, z: Number(point.y) - cy });
  const loop = [];
  for (const point of outline.loop) {
    const x = num(point?.x);
    const y = num(point?.y);
    if (x === null || y === null) return null;
    loop.push(at({ x, y }));
  }
  const walls = [];
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const side = Number(outline.segments?.[i]?.lengthM);
    walls.push({
      x1: a.x,
      z1: a.z,
      x2: b.x,
      z2: b.z,
      lengthM: Number.isFinite(side) ? side : Math.hypot(b.x - a.x, b.z - a.z),
    });
  }
  const corners = [];
  for (const corner of outline.corners || []) {
    const x = num(corner?.x);
    const y = num(corner?.y);
    if (x === null || y === null) continue;
    const spot = at({ x, y });
    corners.push({ x: spot.x, z: spot.z });
  }
  const guides = [];
  for (const guide of outline.guides || []) {
    const x1 = num(guide?.x1);
    const y1 = num(guide?.y1);
    const x2 = num(guide?.x2);
    const y2 = num(guide?.y2);
    if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
    const a = at({ x: x1, y: y1 });
    const b = at({ x: x2, y: y2 });
    guides.push({ x1: a.x, z1: a.z, x2: b.x, z2: b.z });
  }
  const xs = loop.map((p) => p.x);
  const zs = loop.map((p) => p.z);
  const spanM = Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...zs) - Math.min(...zs),
  );
  return {
    loop,
    walls,
    corners,
    guides,
    closed: outline.closed === true,
    widthM: num(outline.widthM),
    lengthM: num(outline.lengthM),
    spanM: Number.isFinite(spanM) ? spanM : 0,
  };
}

/**
 * Halka → KALIN DUVAR ŞERİDİ (dünya metresi).
 *
 * Neden çizgi değil şerit: `LineBasicMaterial.linewidth` çoğu sürücüde 1 px'e
 * düşer (Windows/ANGLE) ve plan 3B'de ince bir tel gibi kalır. Şerit gerçek
 * genişlik taşır; köşelerde miter (normallerin ortalaması) ile birleşir.
 */
function wallBandGeometry(loop, width) {
  const points = Array.isArray(loop) ? loop : [];
  const n = points.length;
  const half = Math.max(0.01, Number(width) || 0.05) / 2;
  if (n < 3) return null;
  const positions = [];
  const indices = [];
  for (let i = 0; i < n; i += 1) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const d1x = cur.x - prev.x;
    const d1z = cur.z - prev.z;
    const d2x = next.x - cur.x;
    const d2z = next.z - cur.z;
    const l1 = Math.hypot(d1x, d1z) || 1;
    const l2 = Math.hypot(d2x, d2z) || 1;
    const n1x = -d1z / l1;
    const n1z = d1x / l1;
    const n2x = -d2z / l2;
    const n2z = d2x / l2;
    let nx = n1x + n2x;
    let nz = n1z + n2z;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    // Dar köşede şerit aşırı büyümesin (miter sınırı).
    const cosHalf = Math.max(0.4, nx * n1x + nz * n1z);
    const k = half / cosHalf;
    positions.push(cur.x + nx * k, 0, cur.z + nz * k, cur.x - nx * k, 0, cur.z - nz * k);
  }
  for (let i = 0; i < n; i += 1) {
    const a = 2 * i;
    const b = a + 1;
    const c = 2 * ((i + 1) % n);
    const d = c + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Yatay halka → dolgu geometrisi (XZ düzlemi; kapalı değilse `null`). */
function footprintFill(loop) {
  if (!Array.isArray(loop) || loop.length < 3) return null;
  try {
    const shape = new THREE.Shape();
    shape.moveTo(loop[0].x, loop[0].z);
    for (let i = 1; i < loop.length; i += 1) shape.lineTo(loop[i].x, loop[i].z);
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape);
    // Yerel (x, y) → dünya (x, 0, y): yerel y sahne z'sidir.
    geometry.rotateX(Math.PI / 2);
    return geometry;
  } catch {
    return null;
  }
}

/**
 * Sahne planından çizim grubu kur (sahne eklenmez; çağıran ekler).
 *
 * Sıra: dolgu → kılavuzlar → duvarlar (koyu hale + açık çizgi) → köşe halkaları
 * → kenar ölçüleri. Çizgiler `depthTest:false` + yüksek `renderOrder` taşır:
 * manyetik yüzeyin tepeleri planı gölgelemez (CAD kılavuzu her zaman okunur).
 *
 * @param {object|null} spots — `outlineSceneSpots` çıktısı
 * @param {{text?:string}} [options] — künye metni (`group.userData`ta saklanır)
 * @returns {THREE.Group|null}
 */
export function buildBuildingOutlineGroup(spots = null, {
  text = "",
  // "position" = konum yolu (varsayılan) · "stepgrid" = adım ızgarası yolu.
  variant = "position",
  // Planın üstüne yazılan kısa künye (ör. hangi yoldan geldiği).
  title = "",
} = {}) {
  if (!spots || !Array.isArray(spots.loop) || spots.loop.length < 4) return null;
  const palette = OUTLINE_VARIANTS[variant] || OUTLINE_VARIANTS.position;
  const span = Math.max(Number(spots.spanM) || 0, 0.5);
  const group = new THREE.Group();
  group.name = palette.name;
  // Kadraj girdisi DEĞİL: plan bir kılavuzdur, kamera ölçüsünü büyütmez.
  group.userData = {
    votexLayer: "hybrid",
    live: true,
    fitExclude: true,
    buildingOutline: true,
    outlineText: String(text || ""),
    outlineVariant: variant,
    outlineTitle: String(title || ""),
  };

  const fillGeometry = spots.closed ? footprintFill(spots.loop) : null;
  if (fillGeometry) {
    const fill = new THREE.Mesh(
      fillGeometry,
      new THREE.MeshBasicMaterial({
        color: palette.fill,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    fill.name = `${palette.name}-fill`;
    fill.position.y = FILL_Y;
    fill.renderOrder = 9;
    group.add(fill);
  }

  // 1) KILAVUZLAR: kesikli, soluk — köşelerin yatay/dikey uzantısı (mimari ipucu).
  if (spots.guides.length > 0) {
    const guidePoints = [];
    for (const guide of spots.guides) {
      guidePoints.push(
        new THREE.Vector3(guide.x1, GUIDE_Y, guide.z1),
        new THREE.Vector3(guide.x2, GUIDE_Y, guide.z2),
      );
    }
    const guideLines = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(guidePoints),
      new THREE.LineDashedMaterial({
        color: palette.guide,
        transparent: true,
        opacity: 0.45,
        dashSize: Math.max(0.12, span * 0.03),
        gapSize: Math.max(0.09, span * 0.022),
        depthTest: false,
        depthWrite: false,
      }),
    );
    guideLines.name = `${palette.name}-guides`;
    guideLines.computeLineDistances();
    guideLines.renderOrder = 12;
    group.add(guideLines);
  }

  // 2) DUVARLAR: kapalı halka. Önce KALIN ŞERİT (koyu hale + açık gövde), sonra
  // keskin orta çizgi — şerit sürücüden bağımsız görünürlük verir.
  const bandWidth = Math.max(0.03, Math.min(0.14, span * 0.012));
  const bandHaloGeometry = wallBandGeometry(spots.loop, bandWidth * 2.4);
  const band = wallBandGeometry(spots.loop, bandWidth);
  if (bandHaloGeometry) {
    const bandHalo = new THREE.Mesh(
      bandHaloGeometry,
      new THREE.MeshBasicMaterial({
        color: palette.halo,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
      }),
    );
    bandHalo.name = `${palette.name}-wall-halo`;
    bandHalo.position.y = WALL_Y - 0.001;
    bandHalo.renderOrder = 13;
    group.add(bandHalo);
  }
  if (band) {
    const bandBody = new THREE.Mesh(
      band,
      new THREE.MeshBasicMaterial({
        color: palette.wall,
        transparent: true,
        opacity: palette.bodyOpacity,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
      }),
    );
    bandBody.name = `${palette.name}-wall-band`;
    bandBody.position.y = WALL_Y;
    bandBody.renderOrder = 14;
    group.add(bandBody);
  }
  const wallPoints = spots.walls.map((wall) => new THREE.Vector3(wall.x1, WALL_Y, wall.z1));
  wallPoints.push(wallPoints[0].clone());
  const wallGeometry = new THREE.BufferGeometry().setFromPoints(wallPoints);
  const halo = new THREE.Line(
    wallGeometry,
    new THREE.LineBasicMaterial({
      color: palette.halo,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      depthWrite: false,
    }),
  );
  halo.name = `${palette.name}-halo`;
  halo.renderOrder = 13;
  group.add(halo);
  const wallLine = new THREE.Line(
    wallGeometry.clone(),
    new THREE.LineBasicMaterial({
      color: palette.wall,
      transparent: true,
      opacity: Math.min(1, palette.bodyOpacity + 0.02),
      depthTest: false,
      depthWrite: false,
    }),
  );
  wallLine.name = `${palette.name}-walls`;
  wallLine.renderOrder = 14;
  group.add(wallLine);

  // 3) KÖŞELER: dolu halka — 90° birleşim 3B'de gözle seçilir.
  const ringOuter = Math.max(0.08, Math.min(0.35, span * 0.035));
  const ringInner = ringOuter * 0.55;
  for (let index = 0; index < spots.corners.length; index += 1) {
    const corner = spots.corners[index];
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ringInner, ringOuter, 20),
      new THREE.MeshBasicMaterial({
        color: palette.corner,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
      }),
    );
    ring.name = `${palette.name}-corner-${index + 1}`;
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(corner.x, WALL_Y + 0.01, corner.z);
    ring.renderOrder = 15;
    group.add(ring);
  }

  // 4) KENAR ÖLÇÜLERİ: yalnız 1,5 m ve üstü (kısa kenarda yazı planı yutar).
  // Tuval yoksa (başsız koşum) çizim yine kurulur, etiket atlanır.
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const heightM = Math.max(0.22, Math.min(0.7, span * 0.05));
    // Etiket DUVARIN DIŞINA yazılır (halkanın merkezinden uzağa): yazı duvarın
    // üstüne binmez, iki uzun kenarın ölçüsü birbirine karışmaz.
    const cx = spots.loop.reduce((sum, p) => sum + p.x, 0) / spots.loop.length;
    const cz = spots.loop.reduce((sum, p) => sum + p.z, 0) / spots.loop.length;
    const offsetM = Math.max(0.35, heightM * 0.9);
    for (const wall of spots.walls) {
      if (!(wall.lengthM >= 1.5)) continue;
      try {
        const label = makeTextSprite(
          `${wall.lengthM.toFixed(1).replace(".", ",")} m`,
          { color: "#c6eeff", heightM },
        );
        if (!label) continue;
        label.name = `${palette.name}-measure`;
        const midX = (wall.x1 + wall.x2) / 2;
        const midZ = (wall.z1 + wall.z2) / 2;
        const dx = wall.x2 - wall.x1;
        const dz = wall.z2 - wall.z1;
        const len = Math.hypot(dx, dz) || 1;
        let nx = -dz / len;
        let nz = dx / len;
        // Dışa bakan normal: merkezden uzağa.
        if (nx * (midX - cx) + nz * (midZ - cz) < 0) {
          nx = -nx;
          nz = -nz;
        }
        label.position.set(midX + nx * offsetM, WALL_Y + heightM * 0.9, midZ + nz * offsetM);
        group.add(label);
      } catch {
        // 2B bağlam yok — etiket atlanır, duvar yine çizilir.
      }
    }
    // KÜNYE: hangi nokta kümesinden geldiği planın üstünde yazar (iki plan
    // birlikte çizilince operatör hangisinin hangisi olduğunu ayırt eder).
    const heading = String(title || "").trim();
    if (heading) {
      try {
        const headingSprite = makeTextSprite(heading, {
          color: variant === "stepgrid" ? "#ffd79a" : "#c6eeff",
          heightM: Math.max(0.3, Math.min(0.9, span * 0.07)),
        });
        if (headingSprite) {
          headingSprite.name = `${palette.name}-title`;
          headingSprite.position.set(cx, WALL_Y + Math.max(0.6, span * 0.16), cz);
          group.add(headingSprite);
        }
      } catch {
        // 2B bağlam yok — künye atlanır, plan yine çizilir.
      }
    }
  }
  return group;
}

/**
 * Plan metnini hazırla — `buildingCorners.buildingOutlineText` tek kaynak.
 * Çizim yoksa boş dize (sahne "0 köşe" yazmaz).
 */
export function buildingOutlineSceneText(outline = null) {
  return buildingOutlineText(outline);
}
