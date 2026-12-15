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
 *  3. Gürültü: `DIFF_DECOR_ROWS` satır aralıklı İKİNCİ farkın MAD'ı / √6 (σ) ve
 *     ardışık ilinti ρ = 1 − (σ₁/σ)² (σ₁ ardışık farktan). Gerçek #10
 *     gürültüsü örnekten örneğe İLİŞKİLİ (2026-12-15, 202 durgun blok: ardışık
 *     √(D/2) 16, 0,5 s'de 29'a doyar → ρ≈0,7): yalnız ardışık farktan σ almak
 *     gürültüyü yarıya indiriyor, pencere ortalamasını da bağımsız sayınca
 *     5σ eşik gerçekte ~1,6σ kalıyordu (ölçülmüş gürültülü yapay boş sahada
 *     tarama başına 0,6–0,8 sahte boşluk).
 *  4. Fark: d(s) = ort(v, [s, s+L]) − ort(v, [s−L, s]); n okumalık ortalamanın
 *     varyansı σ²·min(1, g/n), g = (1+ρ)/(1−ρ). Kenar: |d| ≥ `DIFF_EDGE_K` ×
 *     √(bu iki varyansın toplamı). Seyrek noktada ρ≈0 → eski σ·√(1/n₁+1/n₂).
 *  5. Metal: hat medyanından `DIFF_METAL_JUMP`'tan fazla sapan okuma metaldir;
 *     ±`DIFF_METAL_PAD_M` çevresi kenar aramaz (çift kutup kanatları).
 *  6. Çift: düşen kenar + ilerisinde `DIFF_MIN_WIDTH_M`–`DIFF_MAX_WIDTH_M`
 *     içinde yükselen kenar → hat üstünde boşluk parçası. Tek yanlı basamak
 *     (taban kırılması) çift değildir.
 *  7. Birleşim: komşu hatlardaki (≤ `DIFF_JOIN_M`) parçalar izdüşümü örtüşüyorsa
 *     tek boşluk; en az `DIFF_MIN_LEGS` hatta görülmeyen parça yalnız ADAY.
 *  8. ARTI YAPI (`ridges`): aynı profilde TERS çift — yükselen + ilerisinde
 *     `DIFF_RIDGE_MIN_WIDTH_M`–`DIFF_MAX_WIDTH_M` içinde düşen kenar. Örgü
 *     duvar/tonoz (pişmiş tuğla) toprağa göre ARTI iz verir (Gemlik ileri
 *     modeli 2026-12-15: Roma tuğla+taş beşik tonoz, sırt 1 m → +3…+12 nT,
 *     yarı genişlik ~3,5 m, merkez üstünde). Boşlukla aynı birleşim/iddia
 *     kuralı, AYRI liste: boşluk sayısına karışmaz. Dar tepe (metal kanadı,
 *     tek taş) genişlik alt sınırıyla dışarıda.
 *
 * KONUM ÖLÇÜLMÜŞ OLMALI (2026-12-15, 779 gerçek kayıt): iz ızgarasında (adım
 * izi, satır damgalı) 222 kayıt → 0 boşluk; sıra ızgarasında (konum DEĞİL,
 * adım sırası) 557 kayıt → 101 kayıtta 280 sahte boşluk. Sıra ızgarasında
 * "ileride" zamandır, mekân değil: cihazın yavaş dalgalanması (el, eğim,
 * ısınma) kenar çifti gibi görünür. Bu yüzden `diffVoidsFromPoints` yalnız
 * satır damgalı (`row`) ölçülmüş noktada koşar; adım sırası reddedilir.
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
/**
 * Kenar eşiği: farkın kendi gürültüsünün katı (ilintili gürültü modeliyle).
 * 2026-12-15 ölçülmüş gürültülü yapay saha, 20 tohum: K 2 → boş/metal sahada
 * 2 sahte, belirgin boşluk 19/20; 2,5 → 0 sahte, 14/20 (tüm kusurlarla 5/20);
 * 3 → 0 sahte, 8/20. Eski 5 (bağımsız örnek varsayımı) gerçekte ~1,6–2σ idi.
 * Gürültü yalnız hat satırlarından (dönüş/metal dışı) ölçülünce: boşluk 12/20
 * (tüm kusurlarla 13/20), tonoz artı yapı 17/20 (16/20), sahte 0. İkinci
 * farkla: boşluk 17/20 (15/20), tonoz 16/20 (16/20), karma 11/20 (8/20), sahte 0.
 */
export const DIFF_EDGE_K = 2.5;
/** Metal: hat medyanından sapma eşiği ve çevre payı (m). */
export const DIFF_METAL_JUMP = 400;
export const DIFF_METAL_PAD_M = 1.5;
/** Boşluk parçası genişlik bandı (m). */
export const DIFF_MIN_WIDTH_M = 0.5;
export const DIFF_MAX_WIDTH_M = 8;
/** Artı yapı en dar genişliği (m): örgü izi pencereden geniş; dar tepe metal/taş. */
export const DIFF_RIDGE_MIN_WIDTH_M = 1.5;
/** Komşu hat birleşim mesafesi (m) ve iddia için en az hat. */
export const DIFF_JOIN_M = 2;
export const DIFF_MIN_LEGS = 2;
/** Hattı bölen yön değişimi (derece) ve konum sıçraması (m). */
export const DIFF_TURN_DEG = 60;
export const DIFF_JUMP_M = 2.5;
/** Yön ölçmek için en az yer değiştirme (m) — satır gürültüsü yön sayılmaz. */
const DIR_MIN_M = 0.3;
/** Pencerede yarı başına en az okuma; seyrek noktada pencere 3 aralığa genişler. */
export const DIFF_MIN_SIDE = 2;
export const DIFF_WINDOW_SPACINGS = 3;
/** Hat en az bu kadar uzun olmalı (m). */
export const DIFF_MIN_LEG_M = 3;
/**
 * σ tabanı: kanal tamsayı yazar (nicemleme ±0,5); gürültüsüz akışta σ 0
 * çıkar ve her şeyi bölerdi. Taban sahadan değil kanaldan gelir.
 */
export const DIFF_SIGMA_MIN = 2;
/** İlişkisiz sayılan satır aralığı (18 Hz'de 0,5 s; gürültü ~0,3 s'de çözülür). */
export const DIFF_DECOR_ROWS = 9;
/** ρ üst sınırı: g en çok 19 — kısa/sabit seride ρ tahmini 1'e kaçmasın. */
const DIFF_RHO_MAX = 0.9;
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
 * Gürültü modeli: ilişkisiz σ + ardışık ilinti ρ (bkz. kural 3).
 * Yinelenen okumalar `rowNoiseSigma`daki gibi teke indirilir.
 * @returns {{sigma:number, rho:number}|null}
 */
export function rowNoiseModel(values) {
  return rowNoiseModelOfRuns([values]);
}

/**
 * `rowNoiseModel`in koşu listesi hâli: farklar yalnız aynı koşu (hat) içinde
 * alınır — hatlar arası basamak (yön ofseti) gürültü sayılmaz.
 * @param {number[][]} runs
 */
export function rowNoiseModelOfRuns(runs) {
  const lists = (Array.isArray(runs) ? runs : []).filter(Array.isArray);
  const lag1 = [];
  const lagDiffs = [];
  let any = false;
  for (const values of lists) {
    const seq = [];
    for (const v of values) if (Number.isFinite(v) && v !== seq[seq.length - 1]) seq.push(v);
    if (seq.length) any = true;
    for (let k = 1; k < seq.length; k += 1) lag1.push(seq[k] - seq[k - 1]);
    // İKİNCİ fark (x[k+L] − 2x[k] + x[k−L], ilişkisiz gürültüde varyans 6σ²):
    // doğrusal eğim düşer. Tek fark metalin ±1,5 m dışına taşan yavaş kanadını
    // (−80…−20, 5 m'ye kadar) gürültü sayıyordu: metal + boşluk sahasında
    // σ/ρ şişip isabet 4–6/20'ye iniyordu (ikinci farkla 8–11/20).
    const L = DIFF_DECOR_ROWS;
    for (let k = L; k + L < seq.length; k += 1) lagDiffs.push(seq[k + L] - 2 * seq[k] + seq[k - L]);
  }
  if (!any) return null;
  const m1 = mad(lag1);
  const sigma1 = m1 === null ? DIFF_SIGMA_MIN : Math.max(DIFF_SIGMA_MIN, (1.4826 * m1) / Math.SQRT2);
  const m = lagDiffs.length >= 20 ? mad(lagDiffs) : null;
  const sigmaL = m === null ? sigma1 : Math.max(sigma1, (1.4826 * m) / Math.sqrt(6));
  const rho = Math.min(DIFF_RHO_MAX, Math.max(0, 1 - (sigma1 / sigmaL) ** 2));
  return { sigma: sigmaL, rho };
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
  // Yön: son "yön çapası"ndan DIR_MIN_M uzaklaşınca ölçülür. Serpantin
  // dönüşü jiroskopta görünmese de (sıra ızgarası dönüş satırlarını zaten
  // atmış olabilir) yön 60°+ döner → yeni hat. Farkı dönüşün iki yanından
  // almak iki ayrı hattı karıştırırdı.
  let anchor = null; // satır numarası
  let heading = null;
  const close = () => {
    if (current.length) legs.push(current);
    current = [];
    anchor = null;
    heading = null;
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
    if (prev && moved > DIFF_JUMP_M) close();
    // Duruş (konum ilerlemiyor) hatta girmez ama hattı bölmez.
    else if (prev && moved < STILL_M && current.length > 1) continue;
    if (anchor === null) anchor = i;
    const base = rows[anchor];
    if (Math.hypot(r.x - base.x, r.y - base.y) >= DIR_MIN_M) {
      const h = Math.atan2(r.y - base.y, r.x - base.x);
      if (heading !== null) {
        let turn = Math.abs(h - heading) % (2 * Math.PI);
        if (turn > Math.PI) turn = 2 * Math.PI - turn;
        if ((turn * 180) / Math.PI > DIFF_TURN_DEG) {
          // Dönüş noktası (çapa) yeni hattın başıdır.
          const keep = current.filter((idx) => idx >= anchor);
          current = current.filter((idx) => idx < anchor);
          close();
          current = keep;
        }
      }
      heading = h;
      anchor = i;
    }
    current.push(i);
  }
  close();
  return legs;
}

/**
 * Tek hattın kenar çiftleri.
 * @returns {{segments:Array<{s0:number,s1:number,a:{x,y},b:{x,y},depth:number}>, sigma:number|null}}
 */
export function legSegments(rows, leg, noiseModel) {
  // Sayı da kabul edilir (ilişkisiz gürültü, ρ 0).
  const sigma = typeof noiseModel === "number" ? noiseModel : noiseModel?.sigma;
  const rho = typeof noiseModel === "number" ? 0 : (noiseModel?.rho ?? 0);
  const g = (1 + rho) / (1 - rho);
  const pts = [];
  let s = 0;
  for (let k = 0; k < leg.length; k += 1) {
    const r = rows[leg[k]];
    if (k > 0) {
      const p = rows[leg[k - 1]];
      s += Math.hypot(r.x - p.x, r.y - p.y);
    }
    pts.push({ s, v: r.value, x: r.x, y: r.y, order: Number.isFinite(r.order) ? r.order : leg[k] });
  }
  const out = { segments: [], lengthM: s };
  if (s < DIFF_MIN_LEG_M || !(sigma > 0)) return out;
  const legMed = median(pts.map((p) => p.v));
  const metalS = pts.filter((p) => Math.abs(p.v - legMed) > DIFF_METAL_JUMP).map((p) => p.s);
  const nearMetal = (at) => metalS.some((m) => Math.abs(m - at) <= DIFF_METAL_PAD_M);

  // Yarı pencere: en az DIFF_HALF_M; seyrek noktada (adım ızgarası ~0,65 m)
  // DIFF_WINDOW_SPACINGS aralığa genişler ki her yanda okuma olsun.
  const gaps = [];
  for (let k = 1; k < pts.length; k += 1) if (pts[k].s > pts[k - 1].s) gaps.push(pts[k].s - pts[k - 1].s);
  const half = Math.max(DIFF_HALF_M, DIFF_WINDOW_SPACINGS * (median(gaps) ?? 0));
  if (s < 2 * half + DIFF_MIN_WIDTH_M) return out;
  // Fark profili (0,25 m adımla), iki yarı pencere ortalaması.
  const prof = [];
  let lo = 0;
  for (let at = half; at <= s - half; at += 0.25) {
    while (lo < pts.length && pts[lo].s < at - half) lo += 1;
    let sumA = 0; let nA = 0; let sumB = 0; let nB = 0;
    for (let k = lo; k < pts.length && pts[k].s <= at + half; k += 1) {
      if (pts[k].s < at) { sumA += pts[k].v; nA += 1; } else { sumB += pts[k].v; nB += 1; }
    }
    if (nA < DIFF_MIN_SIDE || nB < DIFF_MIN_SIDE) continue;
    const d = sumB / nB - sumA / nA;
    const noise = sigma * Math.sqrt(Math.min(1, g / nA) + Math.min(1, g / nB));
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
  const nearest = (target) => {
    let best = pts[0];
    for (const q of pts) if (Math.abs(q.s - target) < Math.abs(best.s - target)) best = q;
    return best;
  };
  const at = (target) => {
    const best = nearest(target);
    return { x: best.x, y: best.y };
  };
  for (let k = 0; k < edges.length; k += 1) {
    const fall = edges[k];
    if (fall.d >= 0) continue;
    const rise = edges.slice(k + 1).find((e) => e.d > 0);
    if (!rise) continue;
    const width = rise.at - fall.at;
    if (width < DIFF_MIN_WIDTH_M || width > DIFF_MAX_WIDTH_M) continue;
    // Sıra: parçanın ölçümü bitirdiği okuma (yükselen kenarın penceresi
    // dolduğunda) — oynatma bu sıraya varınca kutuyu gösterir.
    const done = nearest(Math.min(s, rise.at + half)).order;
    out.segments.push({ kind: "void", s0: fall.at, s1: rise.at, a: at(fall.at), b: at(rise.at), depth: Math.min(-fall.d, rise.d), order: done });
  }
  // Artı yapı: yükselen (d>0) → ilerisinde düşen (d<0).
  for (let k = 0; k < edges.length; k += 1) {
    const rise = edges[k];
    if (rise.d <= 0) continue;
    const fall = edges.slice(k + 1).find((e) => e.d < 0);
    if (!fall) continue;
    const width = fall.at - rise.at;
    if (width < DIFF_RIDGE_MIN_WIDTH_M || width > DIFF_MAX_WIDTH_M) continue;
    const done = nearest(Math.min(s, fall.at + half)).order;
    out.segments.push({ kind: "ridge", s0: rise.at, s1: fall.at, a: at(rise.at), b: at(fall.at), depth: Math.min(rise.d, -fall.d), order: done });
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
 * Parçaları komşu hatlar arasında birleştir (birleşim-bul) → iddia/aday kutular.
 * Boşluk ve artı yapı AYRI çağrılır: türler birbirine bağlanmaz.
 */
function groupParts(parts) {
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
  return [...groups.values()].map((group) => {
    const xs = group.flatMap((g) => [g.a.x, g.b.x]);
    const ys = group.flatMap((g) => [g.a.y, g.b.y]);
    const x0 = Math.min(...xs); const x1 = Math.max(...xs);
    const y0 = Math.min(...ys); const y1 = Math.max(...ys);
    const legCount = new Set(group.map((g) => g.leg)).size;
    // Boşluk İKİNCİ hattın parçası ölçülünce iddia olur: sıra = parçaların
    // sıralı listesinde DIFF_MIN_LEGS'inci hattın sırası.
    const orders = [...group].sort((p, q) => p.order - q.order);
    const legsSeen = new Set();
    let lastOrder = orders.at(-1)?.order ?? null;
    for (const part of orders) {
      legsSeen.add(part.leg);
      if (legsSeen.size >= DIFF_MIN_LEGS) {
        lastOrder = part.order;
        break;
      }
    }
    return {
      lastOrder,
      x: (x0 + x1) / 2, y: (y0 + y1) / 2, x0, x1, y0, y1,
      widthM: Math.max(0.5, x1 - x0), lengthM: Math.max(0.5, y1 - y0),
      legs: legCount, claimed: legCount >= DIFF_MIN_LEGS,
    };
  });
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
  const legs = splitLegs(list);
  // Gürültü YALNIZ hat satırlarından: dönüş satırları (maske) tek eksen probun
  // yön ofseti rampasını taşır (±300); tüm seriden ölçülünce σ %10, ρ 0,67 →
  // 0,73 şişip eşiği %15 yükseltiyor, yapay sahada isabeti yarıya indiriyordu.
  // Hat başına AYRI fark: hatlar arası sabit ofset farka girmez. Hat yoksa tüm seri.
  // Metal çevresi (hat medyanından DIFF_METAL_JUMP sapan okumanın
  // ±DIFF_METAL_PAD_M'si) da dışarıda: metalin kendi izi gürültü sayılınca σ
  // 30 → 47 çıkıyor, metal + boşluk sahasında isabet yarıya iniyordu. Metal
  // çevresinin dışı ayrı koşu olur (fark koşu içinde alınır).
  const legValues = [];
  for (const leg of legs) {
    const rowsOf = leg.map((i) => list[i]).filter((r) => Number.isFinite(r.value));
    if (!rowsOf.length) continue;
    const legMed = median(rowsOf.map((r) => r.value));
    const sAt = [];
    let s = 0;
    rowsOf.forEach((r, k) => {
      if (k > 0 && [r.x, r.y, rowsOf[k - 1].x, rowsOf[k - 1].y].every(Number.isFinite)) {
        s += Math.hypot(r.x - rowsOf[k - 1].x, r.y - rowsOf[k - 1].y);
      }
      sAt.push(s);
    });
    const metalS = sAt.filter((_, k) => Math.abs(rowsOf[k].value - legMed) > DIFF_METAL_JUMP);
    let run = [];
    rowsOf.forEach((r, k) => {
      if (metalS.some((m) => Math.abs(m - sAt[k]) <= DIFF_METAL_PAD_M)) {
        if (run.length) legValues.push(run);
        run = [];
      } else run.push(r.value);
    });
    if (run.length) legValues.push(run);
  }
  const model = legValues.length
    ? rowNoiseModelOfRuns(legValues)
    : rowNoiseModel(list.filter((r) => Number.isFinite(r.value)).map((r) => r.value));
  const sigma = model?.sigma ?? null;
  const parts = [];
  legs.forEach((leg, legIndex) => {
    for (const seg of legSegments(list, leg, model).segments) parts.push({ ...seg, leg: legIndex });
  });
  const voids = groupParts(parts.filter((p) => p.kind !== "ridge"));
  const ridges = groupParts(parts.filter((p) => p.kind === "ridge"));
  return {
    voids,
    ridges,
    sigma,
    rho: model?.rho ?? null,
    legs: legs.length,
    segments: parts.length,
    note: `fark kenarı: σ ${sigma === null ? "—" : sigma.toFixed(1)} · ρ ${model ? model.rho.toFixed(2) : "—"} · ${legs.length} hat · ${parts.length} parça · ${voids.filter((v) => v.claimed).length} boşluk · ${ridges.filter((v) => v.claimed).length} artı yapı`,
  };
}

/** Konumu ölçülmemiş noktada boşluk çizilmez — durum satırı bu sebebi yazar. */
export const DIFF_NEEDS_POSITION = "konum ölçülmedi (sıra ızgarası adım sırasıdır, mekân değil)";

/**
 * KAYIT yolu: ham satırlar (#10 değeri + jiroskop) + ölçülmüş konum düğümleri
 * (`{row, x, y}`, iz ızgarasının ara değersiz noktaları). Satır konumu iki
 * düğüm arasında satır numarasıyla doğrusal ara değerdir; ilk düğümden önce
 * ve son düğümden sonra konum YOKTUR (uydurulmaz). İki düğüm arası
 * `DIFF_JUMP_M`'den uzaksa o aralık da konumsuz kalır.
 *
 * @param {{values:number[], gyros?:Array<number|null>, knots:Array<{row:number,x:number,y:number}>}} input
 */
export function diffVoidsFromKnots({ values = [], gyros = [], knots = [] } = {}) {
  const list = (Array.isArray(knots) ? knots : [])
    .filter((k) => Number.isInteger(k?.row) && Number.isFinite(k?.x) && Number.isFinite(k?.y))
    .sort((a, b) => a.row - b.row);
  const rows = values.map((value, row) => ({ value, gyro: gyros[row] ?? null, x: null, y: null, order: row }));
  for (let k = 0; k + 1 < list.length; k += 1) {
    const a = list[k];
    const b = list[k + 1];
    if (b.row <= a.row || Math.hypot(b.x - a.x, b.y - a.y) > DIFF_JUMP_M) continue;
    for (let row = a.row; row <= b.row && row < rows.length; row += 1) {
      const t = (row - a.row) / (b.row - a.row);
      rows[row].x = a.x + (b.x - a.x) * t;
      rows[row].y = a.y + (b.y - a.y) * t;
    }
  }
  return diffVoids(rows);
}

/**
 * NOKTA yolu (canlı yüzey / oynatma): çizilen noktalar satır sırasıyla
 * (`row`) satır yerine geçer. Yalnız satır damgalı nokta (iz ızgarası) girer;
 * ara değerle doldurulmuş nokta (`filled`) girmez — ölçülmemiş değer kenar
 * üretmesin. Satır damgası yoksa (sıra ızgarası, canlı akış) sonuç boştur ve
 * `blocked` sebebi taşır. Jiroskop noktanın `mag`ından (rolü bx/by/bz =
 * #4–#6) yalnız maske olarak okunur.
 *
 * @param {Array<{x:number,y:number,magnetic:number,mag?:number[],row?:number,filled?:boolean}>} points
 */

export function diffVoidsFromPoints(points = []) {
  const list = (Array.isArray(points) ? points : [])
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => p && p.filled !== true && Number.isFinite(Number(p.magnetic)));
  // Yalnız SATIR DAMGALI nokta (iz ızgarası) konum taşır; adım sırasıyla
  // dizilmiş sıra ızgarası noktası boşluk üretmez (bkz. dosya başı).
  const measured = list.filter(({ p }) => Number.isInteger(p.row));
  if (measured.length === 0) {
    return { voids: [], ridges: [], sigma: null, legs: 0, segments: 0, blocked: DIFF_NEEDS_POSITION, note: `fark kenarı: ${DIFF_NEEDS_POSITION}` };
  }
  measured.sort((a, b) => a.p.row - b.p.row || a.index - b.index);
  return diffVoids(measured.map(({ p }) => ({
    value: Number(p.magnetic),
    gyro: Array.isArray(p.mag) && p.mag.length >= 3 ? Math.hypot(...p.mag.slice(0, 3).map(Number)) : null,
    x: Number(p.x),
    y: Number(p.y),
    order: p.row,
  })));
}

/**
 * Oynatma süzgeci: yalnız sırası (`lastOrder`) çizilen son okumaya varmış
 * boşluklar. `maxOrder` null ise hepsi.
 */
export function diffVoidsUpTo(result, maxOrder = null) {
  if (!result || !Array.isArray(result.voids)) return result;
  if (!Number.isFinite(maxOrder)) return result;
  const reached = (v) => !Number.isFinite(v.lastOrder) || v.lastOrder <= maxOrder;
  const voids = result.voids.filter(reached);
  const ridges = Array.isArray(result.ridges) ? result.ridges.filter(reached) : [];
  return { ...result, voids, ridges };
}

/**
 * Sahne kutuları (`liveScene` `vectorGaps` biçimi): x/z = ızgara tabanından
 * metre (`buildDataGrid` `stats.origin` ile AYNI çevrim; hücre gx ← x, gy ← y).
 * Yalnız İDDİA edilen (≥ DIFF_MIN_LEGS hat) boşluk çizilir; aday çizilmez.
 */
export function diffVoidSceneGaps(result, origin = null) {
  const ox = Number(origin?.x);
  const oy = Number(origin?.y);
  if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Array.isArray(result?.voids)) return [];
  const box = (kind) => (v) => ({ x: v.x - ox, z: v.y - oy, widthM: v.widthM, lengthM: v.lengthM, legs: v.legs, source: "diffVoid", kind });
  return [
    ...result.voids.filter((v) => v.claimed).map(box("void")),
    ...(Array.isArray(result.ridges) ? result.ridges : []).filter((v) => v.claimed).map(box("ridge")),
  ];
}

/** Durum satırı: sayı ve gürültü tek kaynaktan (`diffVoids`). */
export function diffVoidSummaryText(result) {
  if (!result || !Array.isArray(result.voids)) return "";
  if (result.blocked) return `boşluk (fark kenarı): çizilmez — ${result.blocked}`;
  const claimed = result.voids.filter((v) => v.claimed).length;
  const candidates = result.voids.length - claimed;
  const sigma = Number.isFinite(result.sigma) ? ` · σ ${Math.round(result.sigma)}` : "";
  const cand = candidates > 0 ? ` · ${candidates} tek hat adayı` : "";
  const ridgeCount = Array.isArray(result.ridges) ? result.ridges.filter((v) => v.claimed).length : 0;
  const ridge = ridgeCount > 0 ? ` · ${ridgeCount} artı yapı (örgü/duvar)` : "";
  return `boşluk (fark kenarı): ${claimed}${cand}${ridge}${sigma}`;
}
