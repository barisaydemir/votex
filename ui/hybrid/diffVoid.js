/**
 * diffVoid.js — BOŞLUK = #10'UN HAT BOYUNCA FARKINDAN KENAR ÇİFTİ (saf, DOM'suz).
 *
 * Neden (2026-12-15):
 *  - Tek eksen prob boşluğu doğrudan ölçmez; boşluk kenarında alan değişir.
 *    Değerin KENDİSİ yerine hat boyunca FARKI okunur: aynı hattın yön ofseti
 *    (tek eksen probun Dünya alanı izdüşümü, 250–1 100), yavaş kayma ve oturum
 *    tabanı farkta kendiliğinden düşer.
 *  - Eski kenar yolu (`vectorEdges`) bx/by/bz = #4–#6 JİROSKOPU okuyordu;
 *    kenarlar dönüş izi çıkıyordu. Jiroskop burada YALNIZ maskedir.
 *  - Yapay saha (Faz 0): kayıt zinciri belirgin boşluğu (−150) hiç bulmuyor,
 *    boş sahada ~10 sahte metal üretiyordu — eşik sahanın KENDİ dağılımına
 *    göreydi. Burada eşik CİHAZIN gürültüsüne bağlıdır (mutlak).
 *
 * Kural:
 *  1. Maske: jiroskop büyüklüğü durağan medyanın `DIFF_MOTION_K` katını
 *     (en az `DIFF_MOTION_MIN`) aşan satır dönmedir; tek satırlık ±255
 *     sıçraması da aynı eşikte düşer. Konumu ilerlemeyen satır (duruş) hatta
 *     girmez.
 *  2. Hat: maskeyle `DIFF_GAP_ROWS`+ satır ayrılan, yürüyen satır koşusu.
 *     Hat boyu konum `s` izden (satır başı konum) birikir.
 *  3. Gürültü: art arda iki okumanın farkının MAD'ı / √2 (σ satır). Boşluk
 *     yavaş değişir, bu farkı etkilemez; ölçek sahadan değil cihazdan gelir.
 *  4. Fark: d(s) = ort(v, [s, s+L]) − ort(v, [s−L, s]); gürültüsü
 *     σ·√(1/n₁+1/n₂). Kenar: |d| ≥ `DIFF_EDGE_K` × bu gürültü.
 *  5. Metal: hat medyanından `DIFF_METAL_JUMP`'tan fazla sapan okuma metaldir;
 *     ±`DIFF_METAL_PAD_M` çevresi kenar aramaz (çift kutup kanatları).
 *  6. Çift: düşen kenar + ilerisinde `DIFF_MIN_WIDTH_M`–`DIFF_MAX_WIDTH_M`
 *     içinde yükselen kenar → hat üstünde boşluk parçası. Tek yanlı basamak
 *     (taban kırılması) çift değildir.
 *  7. Birleşim: komşu hatlardaki (≤ `DIFF_JOIN_M`) parçalar izdüşümü örtüşüyorsa
 *     tek boşluk; en az `DIFF_MIN_LEGS` hatta görülmeyen parça yalnız ADAY.
 *
 * Sınır: konum hatası (yapay sahada 0,5–0,6 m, hat yönüne göre ters) kenarı
 * kaydırır; ters yürünen komşu hatların kenarları bu kadar kayık birleşir.
 * Hatlar arası DEĞER karşılaştırılmaz (yön ofseti) — yalnız kenar KONUMU.
 */

/** Jiroskop eşiği: durağan medyanın katı ve tabanı (trackGrid ile aynı). */
export const DIFF_MOTION_K = 6;
export const DIFF_MOTION_MIN = 100;
/** Hatları ayıran en az maskeli satır (≈ 0,5 s). */
export const DIFF_GAP_ROWS = 9;
/** Fark yarı penceresi (m). */
export const DIFF_HALF_M = 1;
/** Kenar eşiği: farkın kendi gürültüsünün katı. */
export const DIFF_EDGE_K = 5;
/** Metal: hat medyanından sapma eşiği ve çevre payı (m). */
export const DIFF_METAL_JUMP = 400;
export const DIFF_METAL_PAD_M = 1.5;
/** Boşluk parçası genişlik bandı (m). */
export const DIFF_MIN_WIDTH_M = 0.5;
export const DIFF_MAX_WIDTH_M = 8;
/** Komşu hat birleşim mesafesi (m) ve iddia için en az hat. */
export const DIFF_JOIN_M = 2;
export const DIFF_MIN_LEGS = 2;
/** Hat en az bu kadar uzun olmalı (m). */
export const DIFF_MIN_LEG_M = 3;
/**
 * σ tabanı: kanal tamsayı yazar (nicemleme ±0,5); gürültüsüz akışta σ 0
 * çıkar ve her şeyi bölerdi. Taban sahadan değil kanaldan gelir.
 */
export const DIFF_SIGMA_MIN = 2;
/** Konumu bu kadardan az ilerleyen satır duruştur (m / satır). */
const STILL_M = 1e-4;

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = list.length >> 1;
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function mad(values) {
  const m = median(values);
  if (m === null) return null;
  return median(values.map((v) => Math.abs(v - m)));
}

/**
 * Satır başına gürültü σ: ardışık farkların MAD'ı (1,4826 ile σ'ya) / √2.
 * TEKRAR eden okumalar önce teke indirilir: bazı kayıtlarda kanal aynı değeri
 * satırların %75'inde yineliyor (2026-12-14 15:33–16:16 kayıtları); farkların
 * çoğu 0 olunca MAD 0 çıkıp σ tabana düşüyor, eşik gereksiz hassaslaşıyordu.
 * Olağan kayıtta yineleme %1–3 — teke indirmek σ'yı değiştirmez.
 */
export function rowNoiseSigma(values) {
  const diffs = [];
  let prev = null;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (prev !== null && v !== prev) diffs.push(v - prev);
    prev = v;
  }
  // Sabit seri (hiç değişim yok): ölçülebilir gürültü yok → taban.
  if (prev !== null && diffs.length === 0) return DIFF_SIGMA_MIN;
  const m = mad(diffs);
  return m === null ? null : Math.max(DIFF_SIGMA_MIN, (1.4826 * m) / Math.SQRT2);
}

/**
 * Hatları ayır.
 * @param {Array<{value:number, gyro:number|null, x:number|null, y:number|null}>} rows
 * @returns {Array<Array<number>>} satır indeksleri
 */
export function splitLegs(rows) {
  const gyros = rows.map((r) => r.gyro).filter(Number.isFinite);
  const gMed = median(gyros);
  const limit = gMed === null ? Infinity : Math.max(DIFF_MOTION_MIN, DIFF_MOTION_K * gMed);
  const legs = [];
  let current = [];
  let masked = 0;
  const close = () => {
    if (current.length) legs.push(current);
    current = [];
  };
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    const ok = Number.isFinite(r.value) && Number.isFinite(r.x) && Number.isFinite(r.y)
      && !(Number.isFinite(r.gyro) && r.gyro > limit);
    if (!ok) {
      masked += 1;
      if (masked >= DIFF_GAP_ROWS) close();
      continue;
    }
    masked = 0;
    const prev = current.length ? rows[current[current.length - 1]] : null;
    const moved = prev ? Math.hypot(r.x - prev.x, r.y - prev.y) : 1;
    // Duruş (konum ilerlemiyor) hatta girmez ama hattı bölmez.
    if (prev && moved < STILL_M && current.length > 1) continue;
    current.push(i);
  }
  close();
  return legs;
}

/**
 * Tek hattın kenar çiftleri.
 * @returns {{segments:Array<{s0:number,s1:number,a:{x,y},b:{x,y},depth:number}>, sigma:number|null}}
 */
export function legSegments(rows, leg, sigma) {
  const pts = [];
  let s = 0;
  for (let k = 0; k < leg.length; k += 1) {
    const r = rows[leg[k]];
    if (k > 0) {
      const p = rows[leg[k - 1]];
      s += Math.hypot(r.x - p.x, r.y - p.y);
    }
    pts.push({ s, v: r.value, x: r.x, y: r.y });
  }
  const out = { segments: [], lengthM: s };
  if (s < DIFF_MIN_LEG_M || !(sigma > 0)) return out;
  const legMed = median(pts.map((p) => p.v));
  const metalS = pts.filter((p) => Math.abs(p.v - legMed) > DIFF_METAL_JUMP).map((p) => p.s);
  const nearMetal = (at) => metalS.some((m) => Math.abs(m - at) <= DIFF_METAL_PAD_M);

  // Fark profili (0,25 m adımla), iki yarı pencere ortalaması.
  const prof = [];
  let lo = 0;
  for (let at = DIFF_HALF_M; at <= s - DIFF_HALF_M; at += 0.25) {
    while (lo < pts.length && pts[lo].s < at - DIFF_HALF_M) lo += 1;
    let sumA = 0; let nA = 0; let sumB = 0; let nB = 0;
    for (let k = lo; k < pts.length && pts[k].s <= at + DIFF_HALF_M; k += 1) {
      if (pts[k].s < at) { sumA += pts[k].v; nA += 1; } else { sumB += pts[k].v; nB += 1; }
    }
    if (nA < 3 || nB < 3) continue;
    const d = sumB / nB - sumA / nA;
    const noise = sigma * Math.sqrt(1 / nA + 1 / nB);
    prof.push({ at, d, z: d / noise, metal: nearMetal(at) });
  }
  // Kenar tepeleri: |z| ≥ K, yerel uç, metal çevresi değil.
  const edges = [];
  for (let k = 0; k < prof.length; k += 1) {
    const p = prof[k];
    if (p.metal || Math.abs(p.z) < DIFF_EDGE_K) continue;
    const left = prof[k - 1];
    const right = prof[k + 1];
    if ((left && Math.abs(left.z) > Math.abs(p.z)) || (right && Math.abs(right.z) >= Math.abs(p.z))) continue;
    edges.push(p);
  }
  // Çift: düşen (d<0) → ilerisinde yükselen (d>0).
  const at = (target) => {
    let best = pts[0];
    for (const q of pts) if (Math.abs(q.s - target) < Math.abs(best.s - target)) best = q;
    return { x: best.x, y: best.y };
  };
  for (let k = 0; k < edges.length; k += 1) {
    const fall = edges[k];
    if (fall.d >= 0) continue;
    const rise = edges.slice(k + 1).find((e) => e.d > 0);
    if (!rise) continue;
    const width = rise.at - fall.at;
    if (width < DIFF_MIN_WIDTH_M || width > DIFF_MAX_WIDTH_M) continue;
    out.segments.push({ s0: fall.at, s1: rise.at, a: at(fall.at), b: at(rise.at), depth: Math.min(-fall.d, rise.d) });
  }
  return out;
}

function segmentDistance(p, q) {
  // İki parçanın orta noktaları arası dik mesafe yerine basit: uçlar arası en kısa.
  const pts = (g) => [g.a, g.b, { x: (g.a.x + g.b.x) / 2, y: (g.a.y + g.b.y) / 2 }];
  let best = Infinity;
  for (const a of pts(p)) for (const b of pts(q)) best = Math.min(best, Math.hypot(a.x - b.x, a.y - b.y));
  return best;
}

/**
 * Satırlardan boşluk çıkar.
 * @param {Array<{value:number, gyro:number|null, x:number|null, y:number|null}>} rows
 *   satır başı #10 değeri, jiroskop büyüklüğü ve İZ konumu (m)
 * @returns {{voids:Array<{x:number,y:number,widthM:number,lengthM:number,legs:number,
 *   claimed:boolean, x0:number,x1:number,y0:number,y1:number}>, sigma:number|null,
 *   legs:number, segments:number, note:string}}
 */
export function diffVoids(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const sigma = rowNoiseSigma(list.filter((r) => Number.isFinite(r.value)).map((r) => r.value));
  const legs = splitLegs(list);
  const parts = [];
  legs.forEach((leg, legIndex) => {
    for (const seg of legSegments(list, leg, sigma).segments) parts.push({ ...seg, leg: legIndex });
  });
  // Birleşim: farklı hatlardaki yakın parçalar tek grup (birleşim-bul).
  const parent = parts.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < parts.length; i += 1) {
    for (let j = i + 1; j < parts.length; j += 1) {
      if (parts[i].leg === parts[j].leg) continue;
      if (segmentDistance(parts[i], parts[j]) <= DIFF_JOIN_M) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  parts.forEach((p, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(p);
  });
  const voids = [...groups.values()].map((group) => {
    const xs = group.flatMap((g) => [g.a.x, g.b.x]);
    const ys = group.flatMap((g) => [g.a.y, g.b.y]);
    const x0 = Math.min(...xs); const x1 = Math.max(...xs);
    const y0 = Math.min(...ys); const y1 = Math.max(...ys);
    const legCount = new Set(group.map((g) => g.leg)).size;
    return {
      x: (x0 + x1) / 2, y: (y0 + y1) / 2, x0, x1, y0, y1,
      widthM: Math.max(0.5, x1 - x0), lengthM: Math.max(0.5, y1 - y0),
      legs: legCount, claimed: legCount >= DIFF_MIN_LEGS,
    };
  });
  return {
    voids,
    sigma,
    legs: legs.length,
    segments: parts.length,
    note: `fark kenarı: σ ${sigma === null ? "—" : sigma.toFixed(1)} · ${legs.length} hat · ${parts.length} parça · ${voids.filter((v) => v.claimed).length} boşluk`,
  };
}
