/**
 * breakLeveling.js — KIRILMA ANINDA TABAN SÜREKLİLİĞİ (saf, DOM'suz, testli).
 *
 * Neden (ölçüldü 2026-12-15):
 *  - Kaşık testi (`cihaz-ble-20261215-085922-249`, cihaz kıpırdamadan): kaşık
 *    proba yaklaşıp uzaklaşınca #10 tabanı ESKİ YERİNE DÖNMEDİ — 35 → −68,
 *    sonra −35 → +160. Gürültü sd ≈ 30.
 *  - Eski kimlik pencereleri: mıknatıstan sonra taban çoğu kez ~30 içinde
 *    dönüyor, ama 18.11'de −100 kaldı ve mıknatıssız "background" adımında
 *    da sürdü.
 *  - 81 saha kaydında 127 büyük olay (|Δ| > 400); 93'ünün öncesi/sonrası
 *    taban farkı > 80, 77'sinin > 150. Kaymalar metal geçişinden ve dönüşten
 *    (tek eksenli prob — Dünya alanının izdüşümü yönle değişir) geliyor.
 *  - #10'u pusula (#7–#9) ile regresyonla düzeltmek DENENDİ: kaydın yarısında
 *    öğrenilen ağırlık öbür yarıda tutmadı (bazı kayıtlarda sd 211 → 1763).
 *    Bu yüzden model kurulmaz; yalnız SÜREKLİLİK varsayılır.
 *
 * Kural: kırılma = (a) dönme yüzünden atılan ardışık ≥ `BREAK_GAP_ROWS` satır
 * (tek satırlık jiroskop bayt sıçraması — ±255, ~1/1000 satır — kırılma
 * DEĞİL), (b) metal: pusula sapması ya da yürüyen medyandan > `BREAK_EVENT_JUMP`
 * sapan okumalar. Kırılmanın çevresinde, iki yanındaki SAKİN okuma
 * medyanlarının farkı en büyük olan nokta basamaktır; fark ≥ `BREAK_MIN_SHIFT`
 * ise basamaktan sonraki bütün okumalar farkı kadar geri kaydırılır (birikimli). Aynı yer kırılmanın
 * iki yanında aynı alanı vermeli; vermiyorsa fark cihazındır.
 *
 * Sınır (notta yazılır): gerçek bir yapı sınırı TAM bir metal geçişinin ya da
 * dönüşün üstüne denk gelirse o sınırın basamağı da silinir. Kapatmak için
 * `trackGridPoints({ breakLeveling: false })` (A/B).
 */

/** Dönme kırılması için ardışık atılan en az satır (≈18 satır/s → 0,5 s). */
export const BREAK_GAP_ROWS = 9;
/** Yürüyen medyan penceresi ve kırılma yanı ölçüm penceresi (okuma, ≈3 s). */
export const BREAK_WINDOW = 54;
/** Olay eşiği: yürüyen medyandan bu kadar sapan okuma olaydır (gürültü sd ≈ 30). */
export const BREAK_EVENT_JUMP = 400;
/** Bu kadar yakın olaylar tek kırılmadır (okuma, ≈3 s). */
export const BREAK_MERGE = 54;
/** Basamağın aranacağı yarıçap (okuma, ≈12 s): kaşık testinde taban sıçramadan
 * 7–14 s önce, kaşık yaklaşırken kaydı. */
export const BREAK_SEARCH = 216;
/** Bir yanda en az bu kadar sakin okuma yoksa kırılma seviyelenmez. */
export const BREAK_MIN_SIDE = 18;
/** Bundan küçük fark seviyelenmez (kaşık testinde kalıcı kayma 100–200). */
export const BREAK_MIN_SHIFT = 80;

function mean(values) {
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Kırılmaları bul ve birikimli ofseti hesapla.
 *
 * @param {Array<{row:number, value:number, metal?:boolean}>} samples satır sırasında
 * @returns {{offsetAt:(row:number)=>number, breaks:Array<{fromRow:number,
 *   toRow:number, kind:string, shift:number|null, applied:boolean, reason:string}>,
 *   applied:number}}
 */
export function breakLevelOffsets(samples = []) {
  const list = (Array.isArray(samples) ? samples : [])
    .filter((s) => Number.isFinite(s?.row) && Number.isFinite(s?.value))
    .sort((a, b) => a.row - b.row);
  const n = list.length;
  const none = { offsetAt: () => 0, breaks: [], applied: 0 };
  if (n < 2 * BREAK_MIN_SIDE) return none;

  // 1) Olay okumaları: metal bayrağı ya da yürüyen medyandan büyük sapma.
  //    Medyan TÜM önceki okumalardan: kalıcı bir basamakta yarım pencere sonra
  //    yeni seviyeye geçer, olay kendiliğinden biter.
  const event = new Array(n).fill(false);
  for (let i = 0; i < n; i += 1) {
    if (list[i].metal) {
      event[i] = true;
      continue;
    }
    if (i < BREAK_MIN_SIDE) continue;
    const ref = median(list.slice(Math.max(0, i - BREAK_WINDOW), i).map((s) => s.value));
    if (ref !== null && Math.abs(list[i].value - ref) > BREAK_EVENT_JUMP) event[i] = true;
  }

  // 2) Kırılma aralıkları (okuma indeksi): olay koşuları + dönme boşlukları.
  const spans = [];
  const push = (a, b, kind) => {
    const last = spans[spans.length - 1];
    if (last && a - last.b <= BREAK_MERGE) {
      last.b = Math.max(last.b, b);
      if (!last.kinds.includes(kind)) last.kinds.push(kind);
    } else {
      spans.push({ a, b, kinds: [kind] });
    }
  };
  for (let i = 0; i < n; i += 1) {
    if (i > 0 && list[i].row - list[i - 1].row - 1 >= BREAK_GAP_ROWS) push(i - 1, i, "dönme");
    if (event[i]) push(i, i, list[i].metal ? "metal" : "sıçrama");
  }
  if (!spans.length) return none;

  // 3) Her kırılmanın çevresinde (±`BREAK_SEARCH` okuma) BASAMAĞIN gerçek yeri
  //    aranır: kaşık testinde taban sıçramadan 7–14 s ÖNCE, yaklaşırken kaydı.
  //    Aday c için sonraki W sakin okumanın ortalaması − önceki W'ninki;
  //    en büyük |fark| basamaktır, boyu iki yanın medyan farkıdır. Komşu kırılmaların bölgesine taşmaz.
  // Kırılma aralığının İÇİ (eşiği aşmayan ara okumalar dahil) sakin sayılmaz:
  // kaşık salınımının arasındaki −300'lük okumalar seviyeyi yanıltıyordu.
  for (const span of spans) for (let i = span.a; i <= span.b; i += 1) event[i] = true;
  const calmIdx = [];
  for (let i = 0; i < n; i += 1) if (!event[i]) calmIdx.push(i);
  const lowerBound = (idx) => {
    let lo = 0;
    let hi = calmIdx.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (calmIdx[mid] < idx) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const breaks = [];
  let offset = 0;
  let leftLimit = 0; // önceki kırılmanın basamağı (okuma indeksi)
  const steps = []; // { row, offset } — bu satırdan itibaren geçerli ofset
  for (let k = 0; k < spans.length; k += 1) {
    const span = spans[k];
    const nextStart = k + 1 < spans.length ? spans[k + 1].a : n;
    const kind = span.kinds.join("+");
    const fromRow = list[span.a].row;
    const toRow = list[span.b].row;
    const from = Math.max(leftLimit, span.a - BREAK_SEARCH);
    const to = Math.min(nextStart, span.b + 1 + BREAK_SEARCH);
    const cFrom = lowerBound(from);
    const cTo = lowerBound(to);
    // Olayın iki yanında da sakin okuma şart: biri yoksa seviye bilinemez.
    const calmBefore = lowerBound(span.a) - lowerBound(leftLimit);
    const calmAfter = cTo - lowerBound(span.b + 1);
    let best = null;
    if (calmBefore < BREAK_MIN_SIDE || calmAfter < BREAK_MIN_SIDE) {
      breaks.push({ fromRow, toRow, kind, shift: null, applied: false, reason: "yanında yeterli sakin okuma yok" });
      continue;
    }
    for (let c = cFrom + BREAK_MIN_SIDE; c <= cTo - BREAK_MIN_SIDE; c += 1) {
      const leftStart = Math.max(lowerBound(leftLimit), c - BREAK_WINDOW);
      const left = calmIdx.slice(leftStart, c).map((i) => list[i].value);
      const right = calmIdx.slice(c, Math.min(cTo, c + BREAK_WINDOW)).map((i) => list[i].value);
      if (left.length < BREAK_MIN_SIDE || right.length < BREAK_MIN_SIDE) continue;
      // YER ortalama farkıyla (basamakta keskin tepe verir — medyan farkı yarım
      // pencere boyunca düz kalır ve basamağı erken koyar); BOY medyanla.
      const score = Math.abs(mean(right) - mean(left));
      if (!best || score > best.score) best = { score, shift: median(right) - median(left), at: calmIdx[c] };
    }
    if (!best) {
      breaks.push({ fromRow, toRow, kind, shift: null, applied: false, reason: "yanında yeterli sakin okuma yok" });
      continue;
    }
    if (Math.abs(best.shift) < BREAK_MIN_SHIFT) {
      breaks.push({ fromRow, toRow, kind, shift: best.shift, applied: false, reason: "fark küçük" });
      continue;
    }
    offset += best.shift;
    steps.push({ row: list[best.at].row, offset });
    leftLimit = best.at;
    breaks.push({ fromRow, toRow, kind, shift: best.shift, applied: true, reason: "", stepRow: list[best.at].row });
  }
  const offsetAt = (row) => {
    let value = 0;
    for (const step of steps) {
      if (row >= step.row) value = step.offset;
      else break;
    }
    return value;
  };
  return { offsetAt, breaks, applied: steps.length };
}
