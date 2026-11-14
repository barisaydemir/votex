/**
 * buildUp.js — CANLI 3D "ÜZERİNE İNŞA": boşluk ayak izinden kontur/köşe çıkarır,
 * üç köşesi ölçülmüş bir dikdörtgenin dördüncü köşesini YALNIZ ÖNERİ olarak
 * tamamlar (saf, DOM'suz, testli).
 *
 * Neden ayrı: mevcut `structureMerge` birleşik gövdeyi ölçülen ayak izinden
 * kurar; `structureTiers` ise her boşluğa AABB (dört köşe) verir. Bu modül
 * AABB'yi "ölçülmüş dört köşe" saymaz: önce düşük-alan hücrelerinden gerçek
 * maskeyi, sonra maskenin konturunu ve köşelerini çıkarır. Ancak üç köşe
 * destekliyorsa dördüncüyü `D = A + C − B` dikdörtgen varsayımıyla hayalet
 * olarak önerir.
 *
 * DEĞİŞMEZLER:
 *  - Öneri TESPİT DEĞİLDİR: `measured:false`, `status:"proposal"`. Tespit
 *    listesine, sayaçlara, rapora girmez; yalnız hayalet çizgi olarak görünür.
 *  - Ölçü uydurulmaz: dikdörtgen ölçüsü maskenin kendi noktalarından gelir.
 *  - Düşük-alan eşiği YENİ DEĞİL: `lowField.lowFieldSummary` (mevcut tek
 *    kaynak). Eşik ölçülemiyorsa öneri üretilmez.
 *  - Dikey katman YOKTUR: bu modül yalnız yatay ayak izi köşesi tamamlar.
 *  - L/U biçimi dikdörtgene KAPATILMAZ: öneri yalnız dışbükey zarfı TAM ÜÇ
 *    köşe olan ayak izinde doğar. Dört ve daha fazla köşeli zarf (dolu
 *    dikdörtgen, L/U, kesik köşe) "üç köşe" kanıtı taşımaz; kapatılmaz.
 */

import { isLowFieldValue, lowFieldSummary } from "../hybrid/lowField.js";
import { detectionBox } from "./structureMerge.js";

/** Geometrik kanıt eşikleri — ölçü değil, "kaç hücre/köşe destek var" kapıları. */
export const BUILD_UP = Object.freeze({
  /** Öneri için en az bu kadar düşük-alan hücresi gerekir. */
  MIN_CELLS: 6,
  /** Köşe desteği sayılırken merkezden bu hücre yarıçapındaki noktalar. */
  CORNER_RADIUS_CELLS: 1.5,
  /** Dikdörtgenin doluluk oranı bunun altındaysa "eksik köşe" değil, başka biçim. */
  MIN_FILL: 0.45,
  /** Kenar örneklerinin bu oranı desteklenmelidir. */
  MIN_EDGE_SUPPORT: 0.35,
  /** Kenar desteği için örnek sayısı. */
  EDGE_SAMPLES: 9,
  /** Kenar örneği bu hücre yarıçapında bir nokta bulursa destekli sayılır. */
  EDGE_TOLERANCE_CELLS: 1.25,
  /** Izgara merdivenlerini köşe saymamak için küçük üçgen alanı kapısı (ızgara birimi²). */
  SIMPLIFY_AREA: 1.8,
});

/** Hayalet önerinin arayüzdeki tek etiketi. */
export const BUILD_UP_LABEL = "DÖRDÜNCÜ KÖŞE ÖNERİSİ";
/** Önerinin ölçüm olmadığını söyleyen tek cümle. */
export const BUILD_UP_NOTE = "Dördüncü köşe önerisi — ölçüm değil; dikdörtgen varsayımı.";

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const positive = (value) => {
  const n = num(value);
  return n !== null && n > 0 ? n : null;
};

const round = (value, digits = 2) => Number(Number(value).toFixed(digits));
const fmt = (value) => String(round(value, 1)).replace(".", ",");
const pointKey = (point) => `${point.x},${point.z}`;

/** Ölçülen çerçeve (m) — geçersizse null. */
function frameDims(frame) {
  const widthM = positive(frame?.widthM);
  const lengthM = positive(frame?.lengthM);
  if (widthM === null || lengthM === null) return null;
  return { widthM, lengthM };
}

/** Hücrenin sahne koordinatı (tespitlerle AYNI uzay: merkez 0). */
function cellPoint(cell, frame) {
  const x = num(cell?.x);
  const y = num(cell?.y);
  if (x === null || y === null) return null;
  return {
    x: (x - 0.5) * frame.widthM,
    z: (y - 0.5) * frame.lengthM,
  };
}

/**
 * Dışbükey zarf (monoton zincir). Noktalar `{x,z}`; aynı noktalar tekilleşir.
 * @param {Array<{x:number,z:number}>} points
 */
export function convexHull(points = []) {
  const list = (Array.isArray(points) ? points : [])
    .map((p) => ({ x: num(p?.x), z: num(p?.z) }))
    .filter((p) => p.x !== null && p.z !== null)
    .sort((a, b) => (a.x - b.x) || (a.z - b.z));
  const unique = [];
  for (const p of list) {
    const last = unique[unique.length - 1];
    if (!last || last.x !== p.x || last.z !== p.z) unique.push(p);
  }
  if (unique.length <= 1) return unique;
  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lower = [];
  for (const p of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = unique.length - 1; i >= 0; i -= 1) {
    const p = unique[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Noktaları saran EN KÜÇÜK ALANLI dikdörtgen (döndürülmüş olabilir).
 *
 * Her zarf kenarı bir aday eksendir; noktalar o eksene yansıtılır ve en küçük
 * alan seçilir. Döndürülmüş mezar/koridor AABB'den daha doğru temsil edilir.
 *
 * @param {Array<{x:number,z:number}>} points
 * @returns {{corners:Array<{x:number,z:number}>, widthM:number, lengthM:number,
 *   area:number, angleDeg:number}|null}
 */
export function minimumAreaRectangle(points = []) {
  const hull = convexHull(points);
  if (hull.length < 3) return null;
  let best = null;
  for (let i = 0; i < hull.length; i += 1) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (!(len > 1e-9)) continue;
    const ux = dx / len;
    const uz = dz / len;
    const vx = -uz;
    const vz = ux;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of hull) {
      const u = p.x * ux + p.z * uz;
      const v = p.x * vx + p.z * vz;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    const widthM = maxU - minU;
    const lengthM = maxV - minV;
    const area = widthM * lengthM;
    if (!(area > 0) || (best && area >= best.area)) continue;
    const corner = (u, v) => ({
      x: ux * u + vx * v,
      z: uz * u + vz * v,
    });
    best = {
      corners: [
        corner(minU, minV),
        corner(maxU, minV),
        corner(maxU, maxV),
        corner(minU, maxV),
      ],
      widthM,
      lengthM,
      area,
      angleDeg: (Math.atan2(uz, ux) * 180) / Math.PI,
    };
  }
  if (!best) return null;
  return {
    ...best,
    widthM: round(best.widthM),
    lengthM: round(best.lengthM),
    area: round(best.area),
    angleDeg: round(best.angleDeg, 1),
    corners: best.corners.map((p) => ({ x: round(p.x), z: round(p.z) })),
  };
}

/**
 * Hücre MERKEZLERİNE oturan dikdörtgeni gerçek HÜCRE SINIRINA taşı.
 *
 * `minimumAreaRectangle` noktaların (hücre merkezlerinin) sınırını verir; bu
 * yüzden gövde bir hücre kadar küçük görünür. Her kenar yarım hücre dışa
 * taşınır. Döndürülmüş dikdörtgende pay, yerel eksene düşen hücre izdüşümüdür
 * (x/z adımları eksen hizalıdır; u/v eksenine projeksiyon kullanılır).
 *
 * @param {object|null} rectangle — `minimumAreaRectangle` çıktısı
 * @param {{stepX?:number, stepZ?:number}} [steps] — hücre adımları (m)
 * @returns {object|null} köşeleri hücre sınırında dikdörtgen
 */
export function expandRectangleToCellBounds(rectangle, { stepX = 0, stepZ = 0 } = {}) {
  if (!rectangle || !Array.isArray(rectangle.corners) || rectangle.corners.length !== 4) return null;
  const sx = positive(stepX);
  const sz = positive(stepZ);
  if (sx === null && sz === null) return rectangle;
  const xStep = sx ?? sz;
  const zStep = sz ?? sx;
  const angle = (Number(rectangle.angleDeg) * Math.PI) / 180;
  const ux = Math.cos(angle);
  const uz = Math.sin(angle);
  const vx = -uz;
  const vz = ux;
  const padU = 0.5 * (Math.abs(ux) * xStep + Math.abs(uz) * zStep);
  const padV = 0.5 * (Math.abs(vx) * xStep + Math.abs(vz) * zStep);
  const center = rectangle.corners.reduce(
    (sum, corner) => ({ x: sum.x + corner.x / 4, z: sum.z + corner.z / 4 }),
    { x: 0, z: 0 },
  );
  const halfU = rectangle.widthM / 2 + padU;
  const halfV = rectangle.lengthM / 2 + padV;
  const at = (su, sv) => ({
    x: round(center.x + ux * halfU * su + vx * halfV * sv),
    z: round(center.z + uz * halfU * su + vz * halfV * sv),
  });
  const corners = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
  return {
    ...rectangle,
    corners,
    widthM: round(halfU * 2),
    lengthM: round(halfV * 2),
    area: round(halfU * 2 * halfV * 2),
    cellPadded: true,
    paddingM: { u: round(padU), v: round(padV) },
  };
}

/** Kapalı halkadaki ardışık aynı ve collinear noktaları at. */
function cleanLoop(loop) {
  let points = loop.filter((p, i) => i === 0 || p.x !== loop[i - 1].x || p.z !== loop[i - 1].z);
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first.x === last.x && first.z === last.z) points.pop();
  }
  let changed = true;
  while (changed && points.length >= 3) {
    changed = false;
    for (let i = 0; i < points.length; i += 1) {
      const prev = points[(i + points.length - 1) % points.length];
      const cur = points[i];
      const next = points[(i + 1) % points.length];
      const ax = cur.x - prev.x;
      const az = cur.z - prev.z;
      const bx = next.x - cur.x;
      const bz = next.z - cur.z;
      if (Math.abs(ax * bz - az * bx) <= 1e-9) {
        points.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return points;
}

/**
 * Küçük ızgara merdivenlerini at (Visvalingam benzeri): en küçük üçgen alanı
 * eşiğin altındaysa o köşe gerçek köşe değildir. Böylece çapraz basamaklar
 * üçgen biçimini 3 köşe olarak bırakır; L biçiminin büyük içe dönük köşesi kalır.
 */
function simplifyLoop(points, threshold = BUILD_UP.SIMPLIFY_AREA) {
  const list = [...points];
  let changed = true;
  while (changed && list.length > 3) {
    changed = false;
    let smallest = null;
    let smallestArea = Infinity;
    for (let i = 0; i < list.length; i += 1) {
      const prev = list[(i + list.length - 1) % list.length];
      const cur = list[i];
      const next = list[(i + 1) % list.length];
      const area = Math.abs(
        (cur.x - prev.x) * (next.z - prev.z) - (cur.z - prev.z) * (next.x - prev.x),
      ) / 2;
      if (area < smallestArea) {
        smallestArea = area;
        smallest = i;
      }
    }
    if (smallest !== null && smallestArea <= threshold) {
      list.splice(smallest, 1);
      changed = true;
    }
  }
  return list;
}

function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum / 2;
}

/**
 * Rasterizasyon basamakları yüzünden 5 köşe veren bir zarfı, alan kaybı
 * sınırlıysa üç baskın köşeye indir (yalnız GÖLGE ölçümü için).
 *
 * En büyük üçgeni seçer; kalan alan oranı `maxLoss`u aşarsa null döner.
 * Böylece L/U gibi gerçekten dörtgen olmayan biçimler, üçgene zorlanmaz.
 */
function triangleCandidate(hull) {
  if (!Array.isArray(hull) || hull.length < 3) return null;
  if (hull.length === 3) return { points: hull.map((p) => ({ ...p })), loss: 0 };
  const hullArea = Math.abs(signedArea(hull));
  if (!(hullArea > 0)) return null;
  let best = null;
  for (let i = 0; i < hull.length - 2; i += 1) {
    for (let j = i + 1; j < hull.length - 1; j += 1) {
      for (let k = j + 1; k < hull.length; k += 1) {
        const points = [hull[i], hull[j], hull[k]];
        const area = Math.abs(signedArea(points));
        if (!best || area > best.area) best = { points, area };
      }
    }
  }
  if (!best) return null;
  const loss = Math.max(0, (hullArea - best.area) / hullArea);
  return { points: best.points.map((p) => ({ ...p })), loss: round(loss, 3) };
}

/**
 * İkili maskeden kapalı kontur halkaları ve köşe sınıfları.
 *
 * `mask[z][x]` 1/true ise hücre dolu. Dönen noktalar hücre köşesi koordinatıdır
 * (ızgara birimi); panel metresi gerekmiyor. `concave > 0` ise biçim L/U'dur:
 * dikdörtgene kapatılmamalıdır.
 *
 * @param {Array<Array<number|boolean>>} mask
 * @returns {{loops:Array<{points:Array<{x:number,z:number}>, area:number,
 *   convex:number, concave:number, turns:Array}>, convex:number, concave:number}}
 */
export function traceMaskContour(mask = []) {
  const rows = (Array.isArray(mask) ? mask : []).filter(Array.isArray);
  const height = rows.length;
  const width = height ? Math.max(...rows.map((row) => row.length)) : 0;
  const filled = (x, z) => x >= 0 && z >= 0 && x < width && z < height && Boolean(rows[z]?.[x]);
  if (!height || !width) return { loops: [], convex: 0, concave: 0 };

  const edges = [];
  const addEdge = (ax, az, bx, bz) => edges.push({
    a: { x: ax, z: az },
    b: { x: bx, z: bz },
    id: edges.length,
  });
  for (let z = 0; z < height; z += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!filled(x, z)) continue;
      if (!filled(x, z - 1)) addEdge(x, z, x + 1, z);
      if (!filled(x + 1, z)) addEdge(x + 1, z, x + 1, z + 1);
      if (!filled(x, z + 1)) addEdge(x + 1, z + 1, x, z + 1);
      if (!filled(x - 1, z)) addEdge(x, z + 1, x, z);
    }
  }

  const outgoing = new Map();
  for (const edge of edges) {
    const key = pointKey(edge.a);
    if (!outgoing.has(key)) outgoing.set(key, []);
    outgoing.get(key).push(edge);
  }
  const used = new Set();
  const loops = [];
  for (const start of edges) {
    if (used.has(start.id)) continue;
    const points = [start.a, start.b];
    used.add(start.id);
    let current = start.b;
    let guard = 0;
    while (pointKey(current) !== pointKey(start.a) && guard <= edges.length + 1) {
      guard += 1;
      const next = (outgoing.get(pointKey(current)) || []).find((edge) => !used.has(edge.id));
      if (!next) break;
      used.add(next.id);
      current = next.b;
      points.push(current);
    }
    if (points.length < 4) continue;
    const cleaned = simplifyLoop(cleanLoop(points));
    if (cleaned.length < 3) continue;
    const area = signedArea(cleaned);
    const ordered = area < 0 ? [...cleaned].reverse() : cleaned;
    const turns = [];
    let convex = 0;
    let concave = 0;
    for (let i = 0; i < ordered.length; i += 1) {
      const prev = ordered[(i + ordered.length - 1) % ordered.length];
      const cur = ordered[i];
      const next = ordered[(i + 1) % ordered.length];
      const ax = cur.x - prev.x;
      const az = cur.z - prev.z;
      const bx = next.x - cur.x;
      const bz = next.z - cur.z;
      const cross = ax * bz - az * bx;
      const dot = ax * bx + az * bz;
      if (Math.abs(cross) <= 1e-9) continue;
      const angle = Math.atan2(cross, dot);
      // Temizlenmiş halka saat yönünün tersine çevrildi: pozitif dönüş dışbükey.
      const isConvex = cross > 0;
      turns.push({ x: cur.x, z: cur.z, angle, convex: isConvex });
      if (isConvex) convex += 1;
      else concave += 1;
    }
    loops.push({ points: ordered, area: Math.abs(area), convex, concave, turns });
  }
  loops.sort((a, b) => b.area - a.area);
  return {
    loops,
    convex: loops.reduce((sum, loop) => sum + loop.convex, 0),
    concave: loops.reduce((sum, loop) => sum + loop.concave, 0),
  };
}

/** Düşük-alan hücrelerinden en büyük 4-komşu topluluğu. */
function largestComponent(points, keyOf, connectivity = 4) {
  const byKey = new Map();
  for (const p of points) {
    const key = keyOf(p);
    if (!byKey.has(key)) byKey.set(key, p);
  }
  const seen = new Set();
  let best = [];
  for (const [key, point] of byKey) {
    if (seen.has(key)) continue;
    const group = [];
    const stack = [key];
    seen.add(key);
    while (stack.length) {
      const at = stack.pop();
      const current = byKey.get(at);
      if (!current) continue;
      group.push(current);
      const [gx, gy] = at.split(",").map(Number);
      const directions = connectivity === 8
        ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
        : [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dy] of directions) {
        const next = `${gx + dx},${gy + dy}`;
        if (!byKey.has(next) || seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    if (group.length > best.length) best = group;
  }
  return best;
}

/** Boşluk tespitinin kutusuna düşen düşük hücreler → yerel ikili maske. */
function maskForDetection(detection, { points, frame, gridRes, threshold, minCells = BUILD_UP.MIN_CELLS, connectivity = 4, stats = null }) {
  const box = detectionBox(detection);
  const res = Math.floor(Number(gridRes));
  if (stats) {
    stats.box = box ? { ...box } : null;
    stats.gridRes = res;
    stats.threshold = threshold;
  }
  if (!box || !(res > 0)) return null;
  const stepX = frame.widthM / res;
  const stepZ = frame.lengthM / res;
  const marginX = stepX * 0.55;
  const marginZ = stepZ * 0.55;
  const inBox = points.filter((point) => (
    point.x >= box.x0 - marginX && point.x <= box.x1 + marginX
    && point.z >= box.z0 - marginZ && point.z <= box.z1 + marginZ
  ));
  const inside = inBox.filter((point) => (
    point.cellValue === null
    || isLowFieldValue(point.cellValue, threshold)
  ));
  if (stats) {
    stats.boxCells = inBox.length;
    stats.lowCells = inside.length;
    const values = inBox.map((point) => point.cellValue).filter((value) => Number.isFinite(value));
    if (values.length) {
      const sorted = [...values].sort((a, b) => a - b);
      stats.boxValueMin = round(sorted[0]);
      stats.boxValueMax = round(sorted[sorted.length - 1]);
      stats.boxValueMedian = round(sorted[Math.floor(sorted.length / 2)]);
    }
  }
  if (inside.length < minCells) return null;
  const withGrid = inside.map((point) => {
    const gx = Number.isFinite(Number(point.gx)) ? Math.floor(Number(point.gx)) : Math.floor(point.cell.x * res);
    const gy = Number.isFinite(Number(point.gy)) ? Math.floor(Number(point.gy)) : Math.floor(point.cell.y * res);
    return { ...point, gx, gy };
  });
  const component = largestComponent(withGrid, (p) => `${p.gx},${p.gy}`, connectivity);
  if (stats) stats.componentCells = component.length;
  if (component.length < minCells) return null;
  const minX = Math.min(...component.map((p) => p.gx));
  const maxX = Math.max(...component.map((p) => p.gx));
  const minZ = Math.min(...component.map((p) => p.gy));
  const maxZ = Math.max(...component.map((p) => p.gy));
  const width = maxX - minX + 3;
  const height = maxZ - minZ + 3;
  const mask = Array.from({ length: height }, () => new Array(width).fill(0));
  for (const p of component) mask[p.gy - minZ + 1][p.gx - minX + 1] = 1;
  return { mask, component, stepX, stepZ };
}

function cornerSupport(rectangle, points, stepM, radiusCells = BUILD_UP.CORNER_RADIUS_CELLS) {
  const radius = radiusCells * stepM;
  return rectangle.corners.map((corner, index) => {
    const count = points.reduce((sum, point) => (
      Math.hypot(point.x - corner.x, point.z - corner.z) <= radius ? sum + 1 : sum
    ), 0);
    return { index, count, supported: count > 0, corner };
  });
}

function edgeCoverage(rectangle, points, stepM) {
  const tolerance = BUILD_UP.EDGE_TOLERANCE_CELLS * stepM;
  const corners = rectangle.corners;
  const coverage = [];
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    let hits = 0;
    for (let s = 0; s < BUILD_UP.EDGE_SAMPLES; s += 1) {
      const t = (s + 0.5) / BUILD_UP.EDGE_SAMPLES;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      if (points.some((point) => Math.hypot(point.x - x, point.z - z) <= tolerance)) hits += 1;
    }
    coverage.push(hits / BUILD_UP.EDGE_SAMPLES);
  }
  return coverage;
}

function proposalText(widthM, lengthM) {
  return `${BUILD_UP_LABEL} · ${fmt(widthM)} × ${fmt(lengthM)} m · 3 köşe ölçüldü, 1 köşe hayalet`;
}

/**
 * Boşluk tespitlerinden dördüncü köşe ÖNERİLERİ üret.
 *
 * `options` YALNIZ gölge ölçümü içindir; canlı çağrı vermez ve varsayılanlar
 * üretim kuralını birebir korur (`minCells` 6, `cornerRadiusCells` 1.5,
 * `hullMode` "strict").
 *
 * `maskFromDetection` yalnız aday ölçümünde kullanılır: maske alt sınırını
 * tespit kümesinin kendi `area` değerine bağlar; üretimde varsayılan false.
 *
 * @param {{detections?:Array, cells?:Array, frame?:object|null, gridRes?:number,
 *   low?:object|null, diagnostics?:boolean,
 *   options?:{minCells?:number, cornerRadiusCells?:number, hullMode?:string,
 *   maxHullLoss?:number, connectivity?:4|8, maskFromDetection?:boolean}}} [input]
 * @returns {{proposals:Array, note:string, low:object|null, checked:number,
 *   diagnostics:Array}}
 */
export function buildUpProposals({
  detections = [],
  cells = [],
  frame = null,
  gridRes = 0,
  low = null,
  diagnostics = false,
  options = {},
} = {}) {
  const minCells = positive(options.minCells) ?? BUILD_UP.MIN_CELLS;
  const cornerRadiusCells = positive(options.cornerRadiusCells) ?? BUILD_UP.CORNER_RADIUS_CELLS;
  const hullMode = options.hullMode === "simplify" ? "simplify" : "strict";
  const maxHullLoss = Number.isFinite(Number(options.maxHullLoss)) && Number(options.maxHullLoss) >= 0
    ? Number(options.maxHullLoss)
    : 0.2;
  const connectivity = Number(options.connectivity) === 8 ? 8 : 4;
  const maskFromDetection = options.maskFromDetection === true;
  const f = frameDims(frame);
  const res = Math.floor(Number(gridRes));
  const list = (Array.isArray(cells) ? cells : []).filter((cell) => cell && typeof cell === "object");
  const base = {
    proposals: [],
    note: "inşa önerisi yok — çerçeve/ızgara okunamadı",
    low: null,
    checked: 0,
    diagnostics: [],
  };
  if (!f || !(res > 0)) return base;

  const lowSummary = low && typeof low === "object" ? low : lowFieldSummary(list);
  const threshold = num(lowSummary?.threshold);
  if (lowSummary?.measured !== true || threshold === null) {
    return {
      ...base,
      low: lowSummary,
      note: "inşa önerisi yok — düşük-alan eşiği ölçülmedi",
    };
  }

  const points = [];
  for (const cell of list) {
    const point = cellPoint(cell, f);
    const value = num(cell?.magnetic ?? cell?.nT);
    if (!point || value === null) continue;
    points.push({
      ...point,
      cell,
      gx: cell?.gx,
      gy: cell?.gy,
      cellValue: value,
    });
  }
  const proposals = [];
  const diag = [];
  const detList = (Array.isArray(detections) ? detections : []).filter((det) => det && typeof det === "object");
  detList.forEach((detection, detectionIndex) => {
    // Yalnız ÖLÇÜLEN düşük alan (boşluk) adayı; metal/oda biçim tamamlaması yok.
    if (String(detection.type) !== "void") return;
    const detectionArea = Math.floor(Number(detection.area));
    const effectiveMinCells = maskFromDetection && detectionArea > 0
      ? Math.min(minCells, Math.max(3, detectionArea))
      : minCells;
    const entry = diagnostics
      ? {
        index: detectionIndex,
        type: detection.type,
        reason: null,
        detectionArea: Number.isFinite(Number(detection.area)) ? Number(detection.area) : null,
        detectionWidthM: num(detection.widthM),
        detectionLengthM: num(detection.lengthM),
        maskMinCells: effectiveMinCells,
      }
      : null;
    if (entry) diag.push(entry);
    const built = maskForDetection(detection, {
      points,
      frame: f,
      gridRes: res,
      threshold,
      minCells: effectiveMinCells,
      connectivity,
      stats: entry,
    });
    if (!built) {
      if (entry) {
        if (!entry.box) entry.reason = "tespit kutusu yok";
        else if (!(entry.gridRes > 0)) entry.reason = "ızgara çözünürlüğü yok";
        else if (!entry.boxCells) entry.reason = "kutuda hücre yok";
        else if (entry.lowCells < effectiveMinCells) {
          entry.reason = `düşük hücre ${entry.lowCells}/${entry.boxCells} < ${effectiveMinCells}`;
        } else if (entry.componentCells < effectiveMinCells) {
          entry.reason = `bitişik düşük bileşen ${entry.componentCells} < ${effectiveMinCells}`;
        } else entry.reason = "maske kurulamadı";
      }
      return;
    }
    const rectangle = expandRectangleToCellBounds(
      minimumAreaRectangle(built.component),
      { stepX: built.stepX, stepZ: built.stepZ },
    );
    if (!rectangle) {
      if (entry) entry.reason = "dikdörtgen kurulamadı";
      return;
    }
    // "Üç köşe" kanıtı: dışbükey zarfın ÜÇ köşesi olmalı. Dört köşeli bir zarf
    // (dolu dikdörtgen, L/U ya da kesik köşe) dördüncü köşe önerisi ÜRETMEZ;
    // L biçimini dikdörtgene kapatma riski böylece kapıda kesilir.
    const hull = convexHull(built.component);
    if (entry) entry.connectivity = connectivity;
    const hullCandidate = hullMode === "simplify" ? triangleCandidate(hull) : null;
    const hullUse = hullCandidate && hullCandidate.loss <= maxHullLoss ? hullCandidate : null;
    if (entry) entry.maskRows = built.mask.map((row) => row.map((cell) => (cell ? "#" : ".")).join("")).join(" / ");
    if (!(hull.length === 3 || (hullMode === "simplify" && hullUse))) {
      if (entry) {
        entry.hullCorners = hull.length;
        entry.hullMode = hullMode;
        if (hullMode === "simplify") entry.hullLoss = hullCandidate?.loss ?? null;
        const trace = traceMaskContour(built.mask);
        entry.convexCorners = trace.loops[0]?.convex ?? null;
        entry.concaveCorners = trace.loops[0]?.concave ?? null;
        entry.reason = hullMode === "simplify" && hullCandidate
          ? `zarf ${hull.length} · üçgen kaybı %${round(hullCandidate.loss * 100)} > %${round(maxHullLoss * 100)}`
          : `dışbükey zarf ${hull.length} köşe`;
      }
      return;
    }
    const trace = traceMaskContour(built.mask);
    const loop = trace.loops[0] || null;
    if (entry) {
      entry.hullCorners = hull.length;
      entry.hullMode = hullMode;
      if (hullMode === "simplify") entry.hullLoss = hullCandidate?.loss ?? null;
      entry.convexCorners = loop?.convex ?? null;
      entry.concaveCorners = loop?.concave ?? null;
      entry.hullUsed = hullMode === "simplify" ? hullUse.points.length : hull.length;
    }
    const stepM = (built.stepX + built.stepZ) / 2;
    const support = cornerSupport(rectangle, built.component, stepM, cornerRadiusCells);
    const supported = support.filter((corner) => corner.supported);
    if (entry) entry.supported = supported.length;
    // Dört köşesi de destekliyse zaten tamam; iki ve altındaysa kanıt yok.
    if (supported.length !== 3) {
      if (entry) entry.reason = `${supported.length} köşe destekli`;
      return;
    }
    const cellArea = built.stepX * built.stepZ;
    // Dikdörtgen artık HÜCRE SINIRINDA: beklenen hücre sayısı doğrudan alan /
    // hücre alanıdır; ikinci bir hücre payı EKLENMEZ.
    const expected = rectangle.area / cellArea;
    const fillRatio = expected > 0 ? built.component.length / expected : 0;
    if (entry) entry.fillRatio = round(fillRatio, 3);
    if (fillRatio < BUILD_UP.MIN_FILL) {
      if (entry) entry.reason = `doluluk ${round(fillRatio, 3)} < ${BUILD_UP.MIN_FILL}`;
      return;
    }
    const coverage = edgeCoverage(rectangle, built.component, stepM);
    const edgeMean = coverage.reduce((sum, value) => sum + value, 0) / coverage.length;
    if (entry) entry.edgeCoverage = round(edgeMean, 3);
    if (edgeMean < BUILD_UP.MIN_EDGE_SUPPORT) {
      if (entry) entry.reason = `kenar desteği ${round(edgeMean, 3)} < ${BUILD_UP.MIN_EDGE_SUPPORT}`;
      return;
    }
    const missingIndex = support.findIndex((corner) => !corner.supported);
    if (missingIndex < 0) {
      if (entry) entry.reason = "eksik köşe yok";
      return;
    }
    const missing = support[missingIndex];
    // Eksik köşenin iki komşusu da destekli olmalı: köşe, iki ölçülmüş kenarın
    // uzantısıdır; aksi hâlde "üç köşe" hikâyesi kurulmaz.
    const left = support[(missingIndex + support.length - 1) % support.length];
    const right = support[(missingIndex + 1) % support.length];
    if (!left.supported || !right.supported) {
      if (entry) entry.reason = "eksik köşenin komşusu destekli değil";
      return;
    }
    if (entry) entry.reason = "öneri";
    proposals.push({
      id: `build-up-${detectionIndex + 1}`,
      kind: "fourth-corner",
      status: "proposal",
      measured: false,
      label: BUILD_UP_LABEL,
      note: BUILD_UP_NOTE,
      detectionIndex,
      x: missing.corner.x,
      y: num(detection.y) ?? 0,
      z: missing.corner.z,
      depthKnown: detection.depthKnown === true,
      missingCorner: { x: missing.corner.x, z: missing.corner.z },
      corners: rectangle.corners.map((corner) => ({ ...corner })),
      measuredCorners: supported.map((corner) => ({ ...corner.corner })),
      widthM: rectangle.widthM,
      lengthM: rectangle.lengthM,
      angleDeg: rectangle.angleDeg,
      cellPadded: rectangle.cellPadded === true,
      fillRatio: round(fillRatio, 3),
      edgeCoverage: coverage.map((value) => round(value, 3)),
      edgeCoverageMean: round(edgeMean, 3),
      convexCorners: loop ? loop.convex : null,
      concaveCorners: loop ? loop.concave : null,
      hullCorners: hull.length,
      hullUsed: hullMode === "simplify" ? 3 : hull.length,
      hullMode,
      hullLoss: hullMode === "simplify" ? hullUse?.loss ?? 0 : 0,
      why: "3 köşe ölçüldü; dördüncü köşe dikdörtgen varsayımıyla hayalet öneri",
      text: proposalText(rectangle.widthM, rectangle.lengthM),
    });
  });

  return {
    proposals,
    note: proposals.length
      ? `inşa önerisi: ${proposals.length} dördüncü köşe (hayalet) — ölçüm değil`
      : "inşa önerisi yok — dört köşe tamamlanmış ya da üç köşe kanıtı yok",
    low: lowSummary,
    checked: detList.filter((det) => String(det.type) === "void").length,
    diagnostics: diag,
  };
}

/** Arayüz notu — öneri yoksa da nedenini söyler (sessiz eksiklik yok). */
export function buildUpNoteText(summary = {}) {
  const proposals = Array.isArray(summary?.proposals) ? summary.proposals : [];
  if (proposals.length > 0) {
    return `inşa önerisi: ${proposals.length} dördüncü köşe (hayalet) — ölçüm değil`;
  }
  return String(summary?.note || "inşa önerisi yok — dört köşe tamamlanmış ya da üç köşe kanıtı yok");
}
