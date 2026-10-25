/**
 * Magnetic shape analysis utilities for anomaly bodies and signal-tier labels.
 *
 * The project removed the 0.4.218-0.4.219 feature set, but the underlying
 * behavior is still a useful pure-analysis layer for magnetic anomaly points.
 * The module intentionally stays dependency-free so it can be tested without
 * the 3D viewer or Tauri runtime.
 */

const DEFAULT_CELL_SIZE = 0.5;
const DEFAULT_MIN_VOLUME = 1;
const DEFAULT_STRENGTH_FACTOR = 1.5;

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function safeNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function toPointStrength(point) {
  if (!point || typeof point !== "object") return 0;
  const value = safeNumber(point.magnetic, safeNumber(point.anomaly, 0));
  return value;
}

function buildStats(points) {
  const values = points.map((point) => Math.abs(toPointStrength(point)));
  if (values.length === 0) {
    return { mean: 0, stddev: 0, min: 0, max: 0, meanAbs: 0, maxAbs: 0 };
  }

  const meanAbs = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - meanAbs) ** 2, 0) / values.length;
  const stddev = Math.sqrt(variance);
  const min = Math.min(...values);
  const max = Math.max(...values);

  return {
    mean: meanAbs,
    stddev,
    min,
    max,
    meanAbs,
    maxAbs: max,
  };
}

function normalizeCellKey(cell) {
  return `${cell.x}|${cell.y}|${cell.z}`;
}

function bucketPoints(points, cellSize = DEFAULT_CELL_SIZE, origin = { x: 0, y: 0, z: 0 }) {
  const buckets = new Map();

  for (const point of points) {
    const x = safeNumber(point.x, 0) - origin.x;
    const y = safeNumber(point.y, 0) - origin.y;
    const z = safeNumber(point.z, 0) - origin.z;
    const cell = {
      x: Math.round(x / cellSize),
      y: Math.round(y / cellSize),
      z: Math.round(z / cellSize),
    };
    const key = normalizeCellKey(cell);

    if (!buckets.has(key)) {
      buckets.set(key, { ...cell, value: 0, count: 0, points: [] });
    }

    const bucket = buckets.get(key);
    const strength = toPointStrength(point);
    bucket.value += strength;
    bucket.count += 1;
    bucket.points.push(point);
  }

  return Array.from(buckets.values()).map((bucket) => ({
    ...bucket,
    average: bucket.count > 0 ? bucket.value / bucket.count : 0,
  }));
}

function collectNeighbors(cell, grid) {
  const neighbors = [];
  const deltas = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];

  for (const [dx, dy, dz] of deltas) {
    const key = normalizeCellKey({
      x: cell.x + dx,
      y: cell.y + dy,
      z: cell.z + dz,
    });
    const neighbor = grid.get(key);
    if (neighbor) neighbors.push(neighbor);
  }

  return neighbors;
}

function clusterCells(cells, threshold) {
  const grid = new Map();
  for (const cell of cells) {
    if (Math.abs(cell.average) >= threshold) {
      const key = normalizeCellKey(cell);
      grid.set(key, cell);
    }
  }

  const visited = new Set();
  const clusters = [];

  for (const cell of grid.values()) {
    const cellKey = normalizeCellKey(cell);
    if (visited.has(cellKey)) continue;

    const queue = [cell];
    const cluster = [];
    visited.add(cellKey);

    while (queue.length > 0) {
      const current = queue.shift();
      cluster.push(current);
      const neighbors = collectNeighbors(current, grid);
      for (const neighbor of neighbors) {
        const key = normalizeCellKey(neighbor);
        if (!visited.has(key)) {
          visited.add(key);
          queue.push(neighbor);
        }
      }
    }

    if (cluster.length > 0) clusters.push(cluster);
  }

  return clusters;
}

function computeBoundingBox(cells) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (const cell of cells) {
    minX = Math.min(minX, cell.x);
    maxX = Math.max(maxX, cell.x);
    minY = Math.min(minY, cell.y);
    maxY = Math.max(maxY, cell.y);
    minZ = Math.min(minZ, cell.z);
    maxZ = Math.max(maxZ, cell.z);
  }

  return {
    minX, maxX, minY, maxY, minZ, maxZ,
    width: maxX - minX,
    height: maxY - minY,
    depth: maxZ - minZ,
  };
}

export function classifyMetalTier(strength, polarity = "positive") {
  const normalized = clamp(Math.abs(safeNumber(strength, 0)), 0, 1);
  const absSign = polarity === "negative" ? "negative" : "positive";

  let label = "Zayıf anomali";
  let tierNumber = 0;

  if (absSign === "positive") {
    if (normalized >= 0.75) {
      label = "Metal Kademe 1";
      tierNumber = 1;
    } else if (normalized >= 0.5) {
      label = "Metal Kademe 2";
      tierNumber = 2;
    } else if (normalized >= 0.25) {
      label = "Metal Kademe 3";
      tierNumber = 3;
    }
  } else {
    if (normalized >= 0.75) {
      label = "Boşluk Adayı Kademe 1";
      tierNumber = 1;
    } else if (normalized >= 0.5) {
      label = "Boşluk Adayı Kademe 2";
      tierNumber = 2;
    } else if (normalized >= 0.25) {
      label = "Boşluk Adayı Kademe 3";
      tierNumber = 3;
    }
  }

  return {
    label,
    tier: tierNumber,
    strength: normalized,
    polarity: absSign,
    isPositive: absSign === "positive",
  };
}

export function estimateSymmetryScore(points, options = {}) {
  const list = Array.isArray(points) ? points.filter((point) => point && typeof point === "object") : [];
  if (list.length === 0) return 0;

  const { axis = "x", center = 0, tolerance = 0.5 } = options;
  const mirrored = [];

  for (const point of list) {
    const valueX = safeNumber(point.x, 0);
    const valueY = safeNumber(point.y, 0);
    const valueZ = safeNumber(point.z, 0);

    if (axis === "x") {
      mirrored.push({ x: -valueX, y: valueY, z: valueZ, strength: toPointStrength(point) });
    } else if (axis === "y") {
      mirrored.push({ x: valueX, y: -valueY, z: valueZ, strength: toPointStrength(point) });
    } else {
      mirrored.push({ x: valueX, y: valueY, z: -valueZ, strength: toPointStrength(point) });
    }
  }

  const matched = list.reduce((count, point) => {
    const px = safeNumber(point.x, 0);
    const py = safeNumber(point.y, 0);
    const pz = safeNumber(point.z, 0);
    const target = mirrored.find((candidate) => {
      const dx = Math.abs(candidate.x - px);
      const dy = Math.abs(candidate.y - py);
      const dz = Math.abs(candidate.z - pz);
      return dx <= tolerance && dy <= tolerance && dz <= tolerance;
    });

    return count + (target ? 1 : 0);
  }, 0);

  return list.length > 0 ? clamp(matched / list.length, 0, 1) : 0;
}

export function deriveAnomalyBodies(points, options = {}) {
  const list = Array.isArray(points) ? points.filter((point) => point && typeof point === "object") : [];
  if (list.length === 0) {
    return { bodies: [], stats: buildStats([]) };
  }

  const {
    cellSize = DEFAULT_CELL_SIZE,
    thresholdFactor = DEFAULT_STRENGTH_FACTOR,
    minVolume = DEFAULT_MIN_VOLUME,
    origin = { x: 0, y: 0, z: 0 },
    symmetryAxis = "x",
  } = options;

  const stats = buildStats(list);
  const relativeStrengthThreshold = Math.max(stats.meanAbs + stats.stddev * thresholdFactor, 0.01);
  const cells = bucketPoints(list, cellSize, origin).filter((cell) => {
    const magnitude = Math.abs(cell.average);
    return Number.isFinite(magnitude) && magnitude >= relativeStrengthThreshold;
  });

  const clusters = clusterCells(cells, relativeStrengthThreshold);
  const bodies = clusters
    .map((cluster) => {
      const box = computeBoundingBox(cluster);
      const avgStrength = cluster.reduce((sum, cell) => sum + cell.average, 0) / cluster.length;
      const symmetry = estimateSymmetryScore(
        cluster.map((cell) => ({
          x: cell.x * cellSize + origin.x,
          y: cell.y * cellSize + origin.y,
          z: cell.z * cellSize + origin.z,
          magnetic: cell.average,
        })),
        { axis: symmetryAxis, tolerance: Math.max(cellSize * 0.8, 0.25) }
      );
      const polarity = avgStrength >= 0 ? "positive" : "negative";
      const tierInfo = classifyMetalTier(Math.abs(avgStrength), polarity);

      return {
        id: `${polarity}-${cluster.length}`,
        polarity,
        averageStrength: avgStrength,
        strength: Math.abs(avgStrength),
        volume: cluster.length,
        centered: {
          x: cluster.reduce((sum, cell) => sum + cell.x, 0) / cluster.length,
          y: cluster.reduce((sum, cell) => sum + cell.y, 0) / cluster.length,
          z: cluster.reduce((sum, cell) => sum + cell.z, 0) / cluster.length,
        },
        bbox: box,
        symmetry,
        tier: tierInfo.label,
        tierNumber: tierInfo.tier,
        tierDetails: tierInfo,
      };
    })
    .filter((body) => body.volume >= minVolume)
    .sort((a, b) => Math.abs(b.averageStrength) - Math.abs(a.averageStrength));

  return { bodies, stats, threshold: relativeStrengthThreshold };
}

export function analyzeMagneticShape(points, options = {}) {
  const list = Array.isArray(points) ? points : [];
  const result = deriveAnomalyBodies(list, options);
  const strongest = result.bodies[0] || null;

  return {
    ...result,
    strongest,
    summary: {
      totalBodies: result.bodies.length,
      strongestTier: strongest ? strongest.tier : null,
      symmetry: strongest ? strongest.symmetry : 0,
      polarity: strongest ? strongest.polarity : null,
      strength: strongest ? strongest.strength : 0,
    },
  };
}

export function analyzeMagneticShapes(points, options = {}) {
  return analyzeMagneticShape(points, options);
}

export function detectMagneticBodies(points, options = {}) {
  return deriveAnomalyBodies(points, options);
}

export const MAGNETIC_SHAPE_TIER_LABELS = {
  0: "Zayıf anomali",
  1: "Metal Kademe 1",
  2: "Metal Kademe 2",
  3: "Metal Kademe 3",
  4: "Boşluk Adayı Kademe 1",
  5: "Boşluk Adayı Kademe 2",
  6: "Boşluk Adayı Kademe 3",
};

export default {
  classifyMetalTier,
  estimateSymmetryScore,
  deriveAnomalyBodies,
  detectMagneticBodies,
  analyzeMagneticShape,
  analyzeMagneticShapes,
  MAGNETIC_SHAPE_TIER_LABELS,
};
