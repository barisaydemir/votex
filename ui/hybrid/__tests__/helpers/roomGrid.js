/**
 * Sentetik 4 duvarlı oda fikstürü — montaj testlerinin TEK kaynağı.
 *
 * Duvar hücreleri yüksek manyetik (varsayılan 400), içi düşük (20), dışı
 * arka plan (100). Halka 16 × 16 hücre (12 m çerçevede 0,5 m hücre → 8 × 8 m).
 * `missing` verilirse o kenarın duvarı YOKTUR (kırpılmış kontrol).
 *
 * Derinlik ızgarası: tüm hücreler 2,0 m (duvar kaynağının derinliği).
 */

export const ROOM_FRAME = Object.freeze({ widthM: 12, lengthM: 12 });
export const ROOM_RES = 24;
export const ROOM_DEPTH_M = 2;
export const ROOM_MIN = 4;
export const ROOM_MAX = 19;

function onRing(gx, gy) {
  return ((gy === ROOM_MIN || gy === ROOM_MAX) && gx >= ROOM_MIN && gx <= ROOM_MAX)
    || ((gx === ROOM_MIN || gx === ROOM_MAX) && gy >= ROOM_MIN && gy <= ROOM_MAX);
}

function sideOf(gx, gy) {
  if (gy === ROOM_MIN) return "bottom";
  if (gy === ROOM_MAX) return "top";
  if (gx === ROOM_MIN) return "left";
  if (gx === ROOM_MAX) return "right";
  return null;
}

function inside(gx, gy) {
  return gx > ROOM_MIN && gx < ROOM_MAX && gy > ROOM_MIN && gy < ROOM_MAX;
}

export function roomCells({ missing = null } = {}) {
  const cells = [];
  for (let gy = 0; gy < ROOM_RES; gy += 1) {
    for (let gx = 0; gx < ROOM_RES; gx += 1) {
      const ring = onRing(gx, gy);
      const removed = ring && missing !== null && sideOf(gx, gy) === missing;
      const magnetic = ring && !removed ? 400 : inside(gx, gy) ? 20 : 100;
      cells.push({
        gx,
        gy,
        x: (gx + 0.5) / ROOM_RES,
        y: (gy + 0.5) / ROOM_RES,
        magnetic,
        nT: magnetic,
      });
    }
  }
  return cells;
}

export function roomDepthGrid() {
  const cells = [];
  for (let gy = 0; gy < ROOM_RES; gy += 1) {
    for (let gx = 0; gx < ROOM_RES; gx += 1) {
      cells.push({ gx, gy, depth: ROOM_DEPTH_M });
    }
  }
  return cells;
}

/** Aynı hücre kümesini deterministik olarak karıştır (kontrol). */
export function shuffledCells(cells, seed = 12345) {
  const values = cells.map((cell) => cell.magnetic);
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return cells.map((cell, index) => ({ ...cell, magnetic: values[index], nT: values[index] }));
}
