/**
 * structureAssembly.js — PARÇALARI GEÇMEYLE BİRLEŞTİR (lego montajı).
 *
 * Girdi: `structureParts` duvar parçaları (ölçülen yüksek şerit koşuları).
 * Çıktı: köşe ekleri (joint) + kapalı bileşenler + artık (residual).
 *
 * Kurallar (hepsi ölçülebilir, uydurma yok):
 *  1. Aynı eksende, aynı hatta ve aralarında `MERGE_GAP_CELLS`'ten fazla
 *     boşluk olmayan koşular TEK duvara birleşir.
 *  2. İki duvarın UÇLARI aynı hücreye düşerse (mesafe ≤ `CORNER_TOL_CELLS`)
 *     köşe eki doğar. Artık = uç mesafesi (hücre).
 *  3. Kapalı bileşen = 4 (veya daha çok) duvarın döngüsü; her kenar eksen
 *     değiştirir ve dörtgenin DÖRT kenarı da bir duvarla kaplıdır.
 *     Toplam artık `MAX_RING_RESIDUAL_CELLS`i aşarsa kapanma YOKTUR.
 *  4. Kapanmayan paralel iki duvar koridor adayıdır (uçlar ölçülmedi).
 *     Tek duvar ince panel adayıdır (kalınlık ölçülmedi → `oneSided`).
 *
 * Eşik ölÇÜMÜ (sentetik fikstür, `structureAssembly.test.js`): kusursuz
 * 4 duvarlı odada dört köşe TAM hücrede birleşir → artık **0**. Bir duvarı
 * 1 hücre kısaltınca artık 1 olur ve kapanma düşer. Bu yüzden tolerans 0
 * yazıldı: "yaklaşık" kapanma yapı iddiası üretmez (kanıt kadar iddia).
 */

export const ASSEMBLY = Object.freeze({
  /** Aynı duvarın iki koşusu arasında izin verilen boşluk (hücre). */
  MERGE_GAP_CELLS: 0,
  /** Köşe eki için uç mesafesi (hücre). ÖLÇÜLDÜ: fikstürde 0. */
  CORNER_TOL_CELLS: 0,
  /** Kapalı bileşen için en az duvar (dört kenar). */
  MIN_RING_WALLS: 4,
  /** Kapalı bileşen için toplam artık üst sınırı (hücre). ÖLÇÜLDÜ: 0. */
  MAX_RING_RESIDUAL_CELLS: 0,
  /** Kapalı bileşenin içi en az bu kadar hücre olmalı (tek hücre boşluk değil). */
  MIN_RING_AREA_CELLS: 4,
  /** Koridor adayı için iki duvarın en az örtüşen boyu (hücre). */
  MIN_CORRIDOR_CELLS: 3,
});

function endpointDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Duvarın iki ucunun ızgara koordinatı. */
export function wallEndpoints(wall) {
  if (!wall) return [];
  if (wall.axis === "x") {
    return [
      { x: Number(wall.from), y: Number(wall.at) },
      { x: Number(wall.to), y: Number(wall.at) },
    ];
  }
  return [
    { x: Number(wall.at), y: Number(wall.from) },
    { x: Number(wall.at), y: Number(wall.to) },
  ];
}

/**
 * Aynı hat üzerindeki bitişik koşuları birleştir.
 * @returns {Array} yeni duvar parçaları (girdi değişmez)
 */
export function mergeCollinearWalls(walls = [], { gapCells = ASSEMBLY.MERGE_GAP_CELLS } = {}) {
  const gap = Math.max(0, Math.floor(Number(gapCells) || 0));
  const groups = new Map();
  for (const wall of Array.isArray(walls) ? walls : []) {
    if (!wall || (wall.axis !== "x" && wall.axis !== "z")) continue;
    const key = `${wall.axis}:${wall.at}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(wall);
  }
  const merged = [];
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => Number(a.from) - Number(b.from));
    const stepM = Number(sorted[0].lengthM) > 0 && Number(sorted[0].lengthCells) > 0
      ? Number(sorted[0].lengthM) / Number(sorted[0].lengthCells)
      : 0;
    let current = { ...sorted[0], cells: [...(sorted[0].cells || [])] };
    for (let i = 1; i < sorted.length; i += 1) {
      const next = sorted[i];
      if (Number(next.from) - Number(current.to) - 1 <= gap) {
        current.to = Math.max(Number(current.to), Number(next.to));
        current.cells = [...current.cells, ...(next.cells || [])];
        current.lengthCells = Number(current.to) - Number(current.from) + 1;
        // Adım duvardan okunur: sayı ikinci kez türetilmez.
        current.lengthM = Number(current.lengthCells) * stepM;
        // Derinlik iki koşudan biri ölçülmüşse korunur.
        if (current.depthM === null && next.depthM !== null) {
          current.depthM = next.depthM;
          current.depthKnown = true;
        }
      } else {
        merged.push(current);
        current = { ...next, cells: [...(next.cells || [])] };
      }
    }
    merged.push(current);
  }
  return merged.map((wall, index) => ({ ...wall, id: `wall-${index + 1}` }));
}

/**
 * Uçları eşleştir: her uç en yakın BAŞKA duvar ucuna bağlanır (tolerans içinde).
 * @returns {{joints:Array, wallJoints:Map<number,Array>}}
 */
export function joinWallEnds(walls = [], { tolCells = ASSEMBLY.CORNER_TOL_CELLS } = {}) {
  const tol = Math.max(0, Number(tolCells) || 0);
  const list = Array.isArray(walls) ? walls : [];
  const ends = [];
  list.forEach((wall, index) => {
    wallEndpoints(wall).forEach((point, end) => ends.push({ index, end, ...point }));
  });
  const joints = [];
  for (const a of ends) {
    let best = null;
    for (const b of ends) {
      if (a.index === b.index) continue;
      const distance = endpointDistance(a, b);
      if (distance > tol + 1e-9) continue;
      if (!best || distance < best.distance) best = { b, distance };
    }
    if (!best) continue;
    const already = joints.some((joint) =>
      (joint.a.index === a.index && joint.b.index === best.b.index)
      || (joint.a.index === best.b.index && joint.b.index === a.index));
    if (already) continue;
    joints.push({
      a: { index: a.index, x: a.x, y: a.y },
      b: { index: best.b.index, x: best.b.x, y: best.b.y },
      residualCells: Number(best.distance.toFixed(3)),
    });
  }
  const wallJoints = new Map();
  for (const joint of joints) {
    for (const side of [joint.a, joint.b]) {
      if (!wallJoints.has(side.index)) wallJoints.set(side.index, []);
      wallJoints.get(side.index).push(joint);
    }
  }
  return { joints, wallJoints };
}

/** Döngüde ardışık duvarlar eksen değiştiriyor mu? */
function alternates(walls, cycle) {
  for (let i = 0; i < cycle.length; i += 1) {
    const a = walls[cycle[i]];
    const b = walls[cycle[(i + 1) % cycle.length]];
    if (!a || !b || a.axis === b.axis) return false;
  }
  return true;
}

/** Dörtgenin dört kenarı da duvarla kaplı mı? (footprint = duvarların kutusu) */
function ringCoversBox(walls, cycle, box) {
  const sides = { minX: false, maxX: false, minY: false, maxY: false };
  for (const index of cycle) {
    const wall = walls[index];
    if (!wall) return false;
    if (wall.axis === "x") {
      if (Number(wall.at) === box.minY) sides.minY = true;
      if (Number(wall.at) === box.maxY) sides.maxY = true;
    } else {
      if (Number(wall.at) === box.minX) sides.minX = true;
      if (Number(wall.at) === box.maxX) sides.maxX = true;
    }
  }
  return sides.minX && sides.maxX && sides.minY && sides.maxY;
}

/** Basit döngüleri bul (duvar indeksleri). */
function findCycles(walls, joints, { maxLength = 8, minRing = ASSEMBLY.MIN_RING_WALLS } = {}) {
  const adjacency = new Map();
  for (const joint of joints) {
    if (!adjacency.has(joint.a.index)) adjacency.set(joint.a.index, new Set());
    if (!adjacency.has(joint.b.index)) adjacency.set(joint.b.index, new Set());
    adjacency.get(joint.a.index).add(joint.b.index);
    adjacency.get(joint.b.index).add(joint.a.index);
  }
  const cycles = [];
  const seen = new Set();
  const walk = (start, current, path, visited) => {
    if (path.length > maxLength) return;
    for (const next of adjacency.get(current) || []) {
      if (next === start && path.length >= minRing) {
        const canonical = [...path].sort((a, b) => a - b).join(",");
        if (!seen.has(canonical)) {
          seen.add(canonical);
          cycles.push([...path]);
        }
        continue;
      }
      if (visited.has(next) || next < start) continue;
      visited.add(next);
      walk(start, next, [...path, next], visited);
      visited.delete(next);
    }
  };
  for (const start of adjacency.keys()) {
    walk(start, start, [start], new Set([start]));
  }
  return cycles;
}

function boxOf(walls, cellStepM) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const wall of walls) {
    for (const [gx, gy] of wall?.cells || []) {
      minX = Math.min(minX, gx);
      maxX = Math.max(maxX, gx);
      minY = Math.min(minY, gy);
      maxY = Math.max(maxY, gy);
    }
  }
  if (!Number.isFinite(minX)) return null;
  const widthCells = maxX - minX + 1;
  const lengthCells = maxY - minY + 1;
  return {
    minX,
    maxX,
    minY,
    maxY,
    widthCells,
    lengthCells,
    // Sahne metresi: duvarların kendi x/z merkezlerinden okunur (ikinci öteleme yok).
    cx: (minX + maxX + 1) / 2,
    cz: (minY + maxY + 1) / 2,
    cellStepM: Number(cellStepM) || null,
  };
}

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function footprintOfWalls(walls, { gridRes, frame, box }) {
  const res = Math.max(1, Number(gridRes) || 1);
  const stepX = (Number(frame?.widthM) || 0) / res;
  const stepZ = (Number(frame?.lengthM) || 0) / res;
  if (!box) return null;
  return {
    widthM: box.widthCells * stepX,
    lengthM: box.lengthCells * stepZ,
    x: ((box.minX + box.maxX + 1) / 2 / res - 0.5) * (Number(frame?.widthM) || 0),
    z: ((box.minY + box.maxY + 1) / 2 / res - 0.5) * (Number(frame?.lengthM) || 0),
    minX: ((box.minX) / res - 0.5) * (Number(frame?.widthM) || 0),
    maxX: ((box.maxX + 1) / res - 0.5) * (Number(frame?.widthM) || 0),
    minZ: ((box.minY) / res - 0.5) * (Number(frame?.lengthM) || 0),
    maxZ: ((box.maxY + 1) / res - 0.5) * (Number(frame?.lengthM) || 0),
    cellStepM: Math.min(stepX, stepZ) || null,
  };
}

/**
 * Montaj: duvarları birleştir, köşeleri bağla, kapalı bileşenleri çıkar.
 *
 * @param {{walls?:Array, gridRes?:number, frame?:object|null}} input
 * @returns {{components:Array, joints:Array, counts:object}}
 */
export function assembleWalls({ walls = [], gridRes = 0, frame = null, params = ASSEMBLY, cells = null, stats = null } = {}) {
  const rules = params || ASSEMBLY;
  // KORİDOR KANITI: iki paralel duvar arasındaki şerit ÖLÇÜLEN düşük bölge
  // olmalı. Dolu bir tepenin satırları da "paralel duvar" gibi görünür; onları
  // eleyen tek ölçü aradaki alanın düşük olmasıdır (tünelin fiziksel tanımı).
  const valueAt = new Map();
  for (const cell of Array.isArray(cells) ? cells : []) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const magnetic = Number(cell?.magnetic ?? cell?.nT);
    if (Number.isFinite(gx) && Number.isFinite(gy) && Number.isFinite(magnetic)) {
      valueAt.set(`${gx},${gy}`, magnetic);
    }
  }
  const mean = Number(stats?.mean);
  // ODANIN İÇİ DÜŞÜK OLMALI: dolu bir tepenin çevresi de "duvar" gibi
  // görünür; oda iddiasının fiziksel kanıtı içinin BOŞ (düşük) olmasıdır.
  // Ölçü yoksa (birim testi yalnız duvar verir) kapı uygulanmaz.
  const ringInteriorLow = (box) => {
    if (!valueAt.size || !Number.isFinite(mean)) return true;
    const values = [];
    for (let gy = box.minY + 1; gy <= box.maxY - 1; gy += 1) {
      for (let gx = box.minX + 1; gx <= box.maxX - 1; gx += 1) {
        const value = valueAt.get(`${gx},${gy}`);
        if (value !== undefined) values.push(value);
      }
    }
    if (!values.length) return false; // içi okunamadı → oda iddiası yok
    const sorted = values.sort((x, y) => x - y);
    return sorted[Math.floor(sorted.length / 2)] < mean;
  };
  const betweenIsLow = (a, b, from, to) => {
    if (!valueAt.size || !Number.isFinite(mean)) return true; // ölçü yok → kapı uygulanmaz
    const values = [];
    for (let k = from; k <= to; k += 1) {
      const gx = a.axis === "x" ? k : Math.round((Number(a.at) + Number(b.at)) / 2);
      const gy = a.axis === "x" ? Math.round((Number(a.at) + Number(b.at)) / 2) : k;
      const value = valueAt.get(`${gx},${gy}`);
      if (value !== undefined) values.push(value);
    }
    if (!values.length) return true;
    const sorted = values.sort((x, y) => x - y);
    const med = sorted[Math.floor(sorted.length / 2)];
    return med < mean;
  };
  const merged = mergeCollinearWalls(walls, { gapCells: rules.MERGE_GAP_CELLS });
  const { joints } = joinWallEnds(merged, { tolCells: rules.CORNER_TOL_CELLS });
  const res = Math.max(1, Number(gridRes) || 0);
  const stepX = (Number(frame?.widthM) || 0) / (res || 1);
  const stepZ = (Number(frame?.lengthM) || 0) / (res || 1);
  const cellStepM = Math.min(stepX, stepZ) || null;
  const cycles = findCycles(merged, joints, { minRing: rules.MIN_RING_WALLS });
  const components = [];
  const used = new Set();
  const jointOf = (a, b) => joints.filter((joint) =>
    (joint.a.index === a && joint.b.index === b) || (joint.a.index === b && joint.b.index === a));

  for (const cycle of cycles) {
    if (cycle.length < rules.MIN_RING_WALLS) continue;
    if (cycle.some((index) => used.has(index))) continue;
    if (!alternates(merged, cycle)) continue;
    const ringWalls = cycle.map((index) => merged[index]);
    const box = boxOf(ringWalls, cellStepM);
    if (!box) continue;
    if (!ringCoversBox(merged, cycle, box)) continue;
    const areaCells = Math.max(0, (box.widthCells - 2) * (box.lengthCells - 2));
    if (areaCells < rules.MIN_RING_AREA_CELLS) continue;
    if (!ringInteriorLow(box)) continue;
    let residualCells = 0;
    let jointCount = 0;
    for (let i = 0; i < cycle.length; i += 1) {
      const pairs = jointOf(cycle[i], cycle[(i + 1) % cycle.length]);
      for (const joint of pairs) {
        residualCells += Number(joint.residualCells) || 0;
        jointCount += 1;
      }
    }
    const residualMean = jointCount ? residualCells / jointCount : null;
    if (!(residualMean !== null && residualMean <= rules.MAX_RING_RESIDUAL_CELLS)) continue;
    cycle.forEach((index) => used.add(index));
    const depths = ringWalls.map((wall) => (wall.depthKnown ? wall.depthM : null));
    const depthM = median(depths);
    components.push({
      kind: "room",
      closed: true,
      walls: ringWalls.map((wall) => wall.id),
      ring: cycle,
      joints: jointCount,
      residualCells: Number(residualMean.toFixed(3)),
      footprint: footprintOfWalls(ringWalls, { gridRes: res, frame, box }),
      depthM: depthM === null ? null : Number(depthM.toFixed(3)),
      depthKnown: depthM !== null,
    });
  }

  // Koridor: kapanmayan paralel iki duvar (uçlar ölçülmedi).
  const leftover = merged.map((wall, index) => ({ wall, index })).filter(({ index }) => !used.has(index));
  for (let i = 0; i < leftover.length; i += 1) {
    const a = leftover[i];
    if (used.has(a.index)) continue;
    for (let j = i + 1; j < leftover.length; j += 1) {
      const b = leftover[j];
      if (used.has(b.index)) continue;
      if (a.wall.axis !== b.wall.axis) continue;
      const from = Math.max(Number(a.wall.from), Number(b.wall.from));
      const to = Math.min(Number(a.wall.to), Number(b.wall.to));
      if (to - from + 1 < rules.MIN_CORRIDOR_CELLS) continue;
      const gap = Math.abs(Number(a.wall.at) - Number(b.wall.at));
      if (gap < 2) continue;
      // Aradaki şerit DÜŞÜK değilse koridor iddiası yok (dolu tepenin satırları).
      if (!betweenIsLow(a.wall, b.wall, from, to)) continue;
      used.add(a.index);
      used.add(b.index);
      const wallsPair = [a.wall, b.wall];
      const box = boxOf(wallsPair, cellStepM);
      components.push({
        kind: "corridor",
        closed: false,
        endsMeasured: false,
        walls: wallsPair.map((wall) => wall.id),
        residualCells: null,
        footprint: footprintOfWalls(wallsPair, { gridRes: res, frame, box }),
        depthM: median(wallsPair.map((wall) => (wall.depthKnown ? wall.depthM : null))),
        depthKnown: wallsPair.every((wall) => wall.depthKnown === true),
      });
      break;
    }
  }

  for (const { wall, index } of leftover) {
    if (used.has(index)) continue;
    used.add(index);
    const box = boxOf([wall], cellStepM);
    components.push({
      kind: "wall",
      closed: false,
      oneSided: true,
      walls: [wall.id],
      residualCells: null,
      footprint: footprintOfWalls([wall], { gridRes: res, frame, box }),
      depthM: wall.depthKnown ? wall.depthM : null,
      depthKnown: wall.depthKnown === true,
    });
  }

  const closed = components.filter((component) => component.closed === true).length;
  return {
    components,
    joints,
    mergedWalls: merged,
    counts: {
      walls: merged.length,
      joints: joints.length,
      closed,
      components: components.length,
      corridors: components.filter((component) => component.kind === "corridor").length,
      panels: components.filter((component) => component.kind === "wall").length,
      residuals: components.filter((component) => Number.isFinite(component.residualCells)).map((component) => component.residualCells),
    },
  };
}

/** Kısa Türkçe özet — panel/rapor aynı cümleyi okur (ikinci biçim yok). */
export function assemblyNoteText(counts) {
  if (!counts || typeof counts !== "object") return "";
  const closed = Math.max(0, Math.floor(Number(counts.closed) || 0));
  const corridors = Math.max(0, Math.floor(Number(counts.corridors) || 0));
  const panels = Math.max(0, Math.floor(Number(counts.panels) || 0));
  const walls = Math.max(0, Math.floor(Number(counts.walls) || 0));
  if (!walls) return "montaj: duvar parçası yok";
  return `montaj: ${closed} kapalı bileşen · ${corridors} koridor · ${panels} tek duvar`;
}
