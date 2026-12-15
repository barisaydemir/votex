/**
 * globalAssign.js — KÜRESEL VERİ İLİŞKİLENDİRME (saf, testli).
 *
 * Neden: defter eşleştirmesi AÇGÖZLÜydü (`updateDetectionLedger` her tespiti
 * sırayla en iyi boş satıra bağlar). Ölçüm (0.4.521–0.4.531) kimlik kaybının
 * ana kaynağını "hareket" buldu; ama tespitler kesiştiğinde açgözlü seçim
 * sonraki tespitin tek adayını yiyebiliyor: iki örtüşen satırda açgözlü 1 çift
 * kurarken en büyük eşleşme 2 çift kurar. Küresel atama, eşleşme KAPISINI
 * (aynı kutup + kutu örtüşmesi > 0) DEĞİŞTİRMEZ; yalnız hangi çiftlerin
 * seçildiğini en iyiler.
 *
 * Sıra: (1) en çok eşleşme (kardinalite), (2) en büyük toplam örtüşme.
 * Bu yüzden her geçerli kenara büyük bir bonus eklenir (`MATCH_BONUS`); bonus
 * toplam örtüşmeden çok büyüktür, böylece bir çifti bırakmak asla daha iyi
 * olamaz. Sonuç: eşleşme sayısı açgözlüden AZ OLAMAZ (churn artmaz).
 *
 * Deterministik: eşitliklerde satır/sütun indeksi küçük olan seçilir (Macar
 * algoritması ilk minimumu korur); aynı girdi her koşuda aynı çiftleri verir.
 */

/** Bir çifti bırakmanın bedelini bastıran bonus (örtüşmeden çok büyük). */
export const MATCH_BONUS = 1e9;

const finite = (value) => Number.isFinite(Number(value));

/**
 * Macar algoritması (min-cost, dikdörtgen destekli).
 * @param {number[][]} cost — n×m maliyet matrisi (satır ≤ sütun)
 * @returns {Array<{row:number, col:number}>}
 */
function hungarian(cost) {
  const n = cost.length;
  const m = cost[0].length;
  const u = new Array(n + 1).fill(0);
  const v = new Array(m + 1).fill(0);
  const p = new Array(m + 1).fill(0);
  const way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i += 1) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(Infinity);
    const used = new Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j += 1) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        // Eşitlikte İLK sütun korunur → deterministik eşleşme.
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j += 1) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const out = [];
  for (let j = 1; j <= m; j += 1) {
    if (p[j]) out.push({ row: p[j] - 1, col: j - 1 });
  }
  return out;
}

/**
 * Küresel atama: `gains[row][col]` > 0 ise kenar vardır (0/null = kenar yok).
 *
 * @param {Array<Array<number|null>>} gains — satır: tespit, sütun: defter satırı
 * @param {{minGain?:number}} [options] — eşik varsayılan 0 (geçerli kenar > 0)
 * @returns {Array<{row:number, col:number, score:number}>} satır sırasına göre
 */
export function assignGlobal(gains = [], { minGain = 0 } = {}) {
  const rows = (Array.isArray(gains) ? gains : []).map((line) => (Array.isArray(line) ? line : []));
  const n = rows.length;
  const m = n ? Math.max(...rows.map((line) => line.length)) : 0;
  if (!n || !m) return [];
  const threshold = finite(minGain) ? Number(minGain) : 0;
  const scores = rows.map((line) => Array.from({ length: m }, (_, j) => {
    const value = line[j];
    return finite(value) && Number(value) > threshold ? Number(value) : 0;
  }));
  const hasEdge = scores.some((line) => line.some((value) => value > 0));
  if (!hasEdge) return [];
  // Macar algoritması satır ≤ sütun ister; gerekirse matrisi çevir.
  const transposed = n > m;
  const matrix = transposed
    ? Array.from({ length: m }, (_, j) => Array.from({ length: n }, (_, i) => scores[i][j]))
    : scores;
  const cost = matrix.map((line) => line.map((value) => (value > 0 ? -(value + MATCH_BONUS) : 0)));
  const pairs = hungarian(cost)
    .map((pair) => (transposed
      ? { row: pair.col, col: pair.row }
      : pair))
    .map((pair) => ({ ...pair, score: scores[pair.row][pair.col] }))
    .filter((pair) => pair.score > 0)
    .sort((a, b) => a.row - b.row || a.col - b.col);
  return pairs;
}
