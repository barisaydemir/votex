/**
 * wallStacks.js — YIĞILMIŞ DUVAR PARÇALARINI BİRLEŞTİRME (üretim kuralı).
 *
 * Sorun: `structureParts.extractWallParts` her YÜKSEK hücre için bir satır
 * koşusu ve bir sütun koşusu yazar. Aynı manyetik şerit birkaç hücre kalın
 * olduğunda, her satır ayrı bir "duvar" parçası olur; ama `structureAssembly`
 * yalnız AYNI hat (`at`) üzerindeki koşuları birleştirir. Bu yüzden komşu
 * hatlardaki parçalar ayrı panel kalır ("yığılma").
 *
 * Kural (hepsi ölçülebilir, uydurma yok):
 *  1. İki koşu ancak AYNI eksende, hatları TAM 1 hücre komşu ise yığılır.
 *  2. Uzantıları en az `MIN_OVERLAP_CELLS` hücre örtüşmelidir.
 *  3. Birleşen panelin hücreleri giren hücrelerin BİRLEŞİMİDİR: araya hücre
 *     eklenmez. Dolu olmayan kutu alanı `filledRatio` olarak ÖLÇÜLÜR.
 *  4. Kalınlık = yığılan hat SAYISI (`thicknessCells`).
 *  5. Aynı hücre kümesini iki eksende okuyan iki panelden uzunu kalır, kısa
 *     olan düşer (aynı blok iki kez sayılmaz). Eşitlikte `x` kalır.
 */

/** Yığılma için uzantı örtüşmesi (hücre). */
const MIN_OVERLAP_CELLS = 1;

const overlapCells = (a, b) =>
  Math.min(Number(a.to), Number(b.to)) - Math.max(Number(a.from), Number(b.from)) + 1;

const round3 = (value) => Number(value.toFixed(3));

/**
 * Bir hücrenin metre karşılığı (eksene göre: `x` → çerçeve genişliği).
 * Adım okunamıyorsa `null` — metre uydurulmaz.
 *
 * @param {"x"|"z"} axis
 * @param {{frame?:object|null, gridRes?:number}} input
 * @returns {number|null}
 */
export function cellStepMOf(axis, { frame = null, gridRes = 0 } = {}) {
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  if (!(res > 0)) return null;
  const span = Number(axis === "x" ? frame?.widthM : frame?.lengthM);
  return Number.isFinite(span) && span > 0 ? span / res : null;
}

/** Aynı eksende 1 hücre komşu ve örtüşen koşuları kümele (union-find). */
function clusterOf(walls) {
  const parent = walls.map((_, index) => index);
  const find = (index) => {
    let cursor = index;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor]];
      cursor = parent[cursor];
    }
    return cursor;
  };
  for (let i = 0; i < walls.length; i += 1) {
    for (let j = i + 1; j < walls.length; j += 1) {
      const a = walls[i];
      const b = walls[j];
      if (Math.abs(Number(a.at) - Number(b.at)) !== 1) continue;
      if (overlapCells(a, b) < MIN_OVERLAP_CELLS) continue;
      const ra = find(i);
      const rb = find(j);
      if (ra !== rb) parent[rb] = ra;
    }
  }
  const groups = new Map();
  walls.forEach((wall, index) => {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(wall);
  });
  return [...groups.values()];
}

/** Eksenin hücre adımı: sayı ya da `(axis) => number|null`. */
function stepFor(stepM, axis) {
  const value = typeof stepM === "function" ? stepM(axis) : stepM;
  const n = Number(value);
  return n > 0 ? n : null;
}

/** Kümedeki koşulardan tek panel üret (hücreler birleşim, kalınlık hat sayısı). */
function panelOf(cluster, { stepM }) {
  const ats = [...new Set(cluster.map((wall) => Number(wall.at)))].sort((a, b) => a - b);
  const from = Math.min(...cluster.map((wall) => Number(wall.from)));
  const to = Math.max(...cluster.map((wall) => Number(wall.to)));
  const cells = new Map();
  for (const wall of cluster) {
    for (const [gx, gy] of wall.cells || []) cells.set(`${gx},${gy}`, [gx, gy]);
  }
  // Ölçüm noktası: en uzun koşunun kendi merkezi (uydurma orta nokta değil).
  const longest = cluster.reduce((best, wall) =>
    (Number(wall.lengthCells) > Number(best.lengthCells) ? wall : best));
  const step = stepFor(stepM, longest.axis);
  const lengthCells = to - from + 1;
  const thicknessCells = ats.length;
  const areaCells = lengthCells * thicknessCells;
  return {
    kind: "wall",
    axis: longest.axis,
    at: ats[0],
    from,
    to,
    lengthCells,
    // Adım varsa uzunluk yığılan yaydan yeniden hesaplanır (en uzun koşudan değil).
    lengthM: step ? round3(lengthCells * step) : (longest.lengthM ?? null),
    thicknessCells,
    cells: [...cells.values()],
    // ÖLÇÜ: birleşim gerçekten dolu mu? 1 = tam dikdörtgen, <1 = eksik satır.
    filledRatio: areaCells > 0 ? round3(cells.size / areaCells) : null,
    depthM: longest.depthM ?? null,
    depthKnown: longest.depthKnown === true,
    // Konum: panelin EN UZUN koşusunun ölçülen merkezi (iki hat arası orta
    // nokta uydurulmaz). Sahne metresi koşudan aynen taşınır.
    x: longest.x ?? null,
    z: longest.z ?? null,
    source: longest.source ?? "grid",
  };
}

const coversAll = (big, small) => {
  const cells = new Set((big.cells || []).map(([gx, gy]) => `${gx},${gy}`));
  return (small.cells || []).every(([gx, gy]) => cells.has(`${gx},${gy}`));
};

/**
 * Yığılmış parçaları birleştir. Girdi değişmez.
 *
 * @param {Array} walls ham duvar parçaları (`structureParts.extractWallParts`)
 * @param {{stepM?:number|((axis:"x"|"z")=>number|null)|null}} options
 * @returns {{walls:Array, stacksBeforeDrop:number, rawInStacks:number, axisDropped:number}}
 */
export function mergeStackedParts(walls = [], { stepM = null } = {}) {
  const list = (Array.isArray(walls) ? walls : []).filter((wall) =>
    wall && (wall.axis === "x" || wall.axis === "z")
    && Number.isFinite(Number(wall.from)) && Number.isFinite(Number(wall.to))
    && Number.isFinite(Number(wall.at)));
  const panels = [];
  let stacksBeforeDrop = 0;
  let rawInStacks = 0;
  for (const axis of ["x", "z"]) {
    const axisWalls = list.filter((wall) => wall.axis === axis);
    for (const cluster of clusterOf(axisWalls)) {
      const panel = panelOf(cluster, { stepM });
      if (panel.thicknessCells > 1) {
        stacksBeforeDrop += 1;
        rawInStacks += cluster.length;
      }
      panels.push(panel);
    }
  }
  // Aynı bloğu iki eksende okuma: uzun eksen kalır, kısa düşer (eşitlikte x).
  const dropped = new Set();
  panels.forEach((a, i) => {
    panels.forEach((b, j) => {
      if (i === j || a.axis === b.axis) return;
      if (!coversAll(b, a)) return;
      const shorter = a.lengthCells < b.lengthCells
        || (a.lengthCells === b.lengthCells && b.axis === "x");
      if (shorter) dropped.add(i);
    });
  });
  return {
    walls: panels.filter((_, index) => !dropped.has(index)),
    stacksBeforeDrop,
    rawInStacks,
    axisDropped: dropped.size,
  };
}
