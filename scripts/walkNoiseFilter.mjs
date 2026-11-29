/**
 * walkNoiseFilter.mjs — yürüyüş probları için saf gürültü filtresi (salt okunur analiz).
 *
 * İki aşama:
 *  1. deadband: son TUTULAN noktadan `deadband` (m) kadar uzaklaşmayan örnek atılır.
 *     Sabit bir cihazda titreşen konum adım sayısını şişirir; bu aşama onu keser.
 *  2. medyan (isteğe bağlı, tek sayı pencere): x ve y ayrı ayrı medyanla düzeltilir;
 *     tek örneklik sıçramaları (spike) söndürür.
 *
 * Girdi/çıktı: [[x, y], ...] (metre). Girdi dizisi değiştirilmez.
 */

export const DEFAULT_DEADBAND_M = 0.02;

export function deadbandFilter(points, deadband = DEFAULT_DEADBAND_M) {
  const out = [];
  for (const p of points) {
    if (!out.length) {
      out.push([p[0], p[1]]);
      continue;
    }
    const last = out[out.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= deadband) out.push([p[0], p[1]]);
  }
  return out;
}

export function medianFilter(points, window = 3) {
  if (!Number.isInteger(window) || window < 1 || window % 2 === 0) {
    throw new RangeError("medianFilter: window tek ve pozitif tam sayı olmalı");
  }
  const half = (window - 1) / 2;
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  return points.map((_, i) => {
    const lo = Math.max(0, i - half);
    const hi = Math.min(points.length - 1, i + half);
    const xs = [];
    const ys = [];
    for (let k = lo; k <= hi; k++) {
      xs.push(points[k][0]);
      ys.push(points[k][1]);
    }
    return [median(xs), median(ys)];
  });
}

/**
 * Filtreleri sırayla uygular. options: { deadband?: number (m, 0 = kapalı), medianWindow?: number (1 = kapalı) }
 */
export function filterWalkPoints(points, options = {}) {
  const deadband = options.deadband ?? 0;
  const medianWindow = options.medianWindow ?? 1;
  let out = points.map((p) => [p[0], p[1]]);
  if (medianWindow > 1) out = medianFilter(out, medianWindow);
  if (deadband > 0) out = deadbandFilter(out, deadband);
  return out;
}

/** Ortak özet: yol, net, adım ve yön değişimi sayıları. */
export function walkStats(points, reversalFloor = 0) {
  let path = 0;
  let reversals = 0;
  let prev = null;
  let significant = 0;
  for (let k = 1; k < points.length; k++) {
    const dx = points[k][0] - points[k - 1][0];
    const dy = points[k][1] - points[k - 1][1];
    const len = Math.hypot(dx, dy);
    path += len;
    if (len > reversalFloor) {
      significant++;
      if (prev && dx * prev.dx + dy * prev.dy < 0) reversals++;
      prev = { dx, dy };
    }
  }
  const net = points.length > 1
    ? Math.hypot(points[points.length - 1][0] - points[0][0], points[points.length - 1][1] - points[0][1])
    : 0;
  return { path: +path.toFixed(3), net: +net.toFixed(3), significantSteps: significant, reversals };
}
