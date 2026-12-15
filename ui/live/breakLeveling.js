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
 * KESİNLEŞME (`settledOnly`, canlı yol): bir kırılmanın kararı, arama penceresi
 * (`BREAK_SEARCH` okuma) dolmadan sonraki okumalarla değişebilir — canlı turda
 * çizilmiş noktalar böylece 25 s'ye kadar birkaç kez renk değiştiriyordu
 * (ölçüldü 2026-12-15: 29 kayıt, 488 nokta birden çok kez). `settledOnly`
 * açıkken penceresi dolmamış son kırılma BEKLER (`pending`); karar yalnız
 * kesinleşince uygulanır, yani her kırılma noktaları EN ÇOK BİR kez kaydırır.
 *
 * @param {Array<{row:number, value:number, metal?:boolean}>} samples satır sırasında
 * @param {{settledOnly?:boolean}} [options]
 * @returns {{offsetAt:(row:number)=>number, breaks:Array<{fromRow:number,
 *   toRow:number, kind:string, shift:number|null, applied:boolean, reason:string}>,
 *   applied:number, pending:number}}
 */
export function breakLevelOffsets(samples = [], { settledOnly = false } = {}) {
  const list = (Array.isArray(samples) ? samples : [])
    .filter((s) => Number.isFinite(s?.row) && Number.isFinite(s?.value))
    .sort((a, b) => a.row - b.row);
  const n = list.length;
  const none = { offsetAt: () => 0, breaks: [], applied: 0, pending: 0 };
  if (n < 2 * BREAK_MIN_SIDE) return none;

  // 1) Olay okumaları: metal bayrağı ya da yürüyen medyandan büyük sapma.
  //    Medyan TÜM önceki okumalardan: kalıcı bir basamakta yarım pencere sonra
  //    yeni seviyeye geçer, olay kendiliğinden biter.
  //    Pencere KAYAN SIRALI dizidir (her adımda bir ekle, bir çıkar): her
  //    okumada pencereyi kopyalayıp yeniden sıralamak canlı turda 43 437
  //    satırda 271 ms sürüyordu (ölçüldü 2026-12-15); medyan birebir aynı.
  const event = new Array(n).fill(false);
  const window = [];
  const insertSorted = (value) => {
    let lo = 0;
    let hi = window.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (window[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    window.splice(lo, 0, value);
  };
  const removeSorted = (value) => {
    let lo = 0;
    let hi = window.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (window[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    window.splice(lo, 1);
  };
  for (let i = 0; i < n; i += 1) {
    // Pencere = [max(0, i − BREAK_WINDOW), i) okumaları.
    if (i > 0) {
      insertSorted(list[i - 1].value);
      if (i - 1 - BREAK_WINDOW >= 0) removeSorted(list[i - 1 - BREAK_WINDOW].value);
    }
    if (list[i].metal) {
      event[i] = true;
      continue;
    }
    if (i < BREAK_MIN_SIDE || window.length === 0) continue;
    const mid = window.length >> 1;
    const ref = window.length % 2 ? window[mid] : (window[mid - 1] + window[mid]) / 2;
    if (Math.abs(list[i].value - ref) > BREAK_EVENT_JUMP) event[i] = true;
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
  let pending = 0;
  for (let k = 0; k < spans.length; k += 1) {
    const span = spans[k];
    const nextStart = k + 1 < spans.length ? spans[k + 1].a : n;
    // Kesinleşmemiş: arama penceresi listenin sonunu aşıyor ve onu kesen bir
    // sonraki kırılma yok → karar gelecek okumalarla değişebilir.
    if (settledOnly && k + 1 === spans.length && span.b + 1 + BREAK_SEARCH > n) {
      pending = 1;
      break;
    }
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
      if (!best || score > best.score) {
        const rightLevel = median(right);
        best = { score, shift: rightLevel - median(left), rightLevel, at: calmIdx[c] };
      }
    }
    if (!best) {
      breaks.push({ fromRow, toRow, kind, shift: null, applied: false, reason: "yanında yeterli sakin okuma yok" });
      continue;
    }
    if (Math.abs(best.shift) < BREAK_MIN_SHIFT) {
      breaks.push({ fromRow, toRow, kind, shift: best.shift, applied: false, reason: "fark küçük" });
      continue;
    }
    // ESKİ TABANA DÖNÜŞ: yavaş gelişen gerçek bir anomali olay sayılmaz, içi
    // "sakin" görünür; kırılmadan sonraki seviye arama bölgesinden ÖNCEKİ
    // tabana dönüyorsa basamak anomalinin bitişidir, cihaz kayması değil.
    // Ölçüldü (`…20261213-234656-838`): taban −32, anomali −754'e indi ve
    // döndü; kural dönüşü +734 kayma sanıp kaydın geri kalanını bozuyordu.
    const preTo = lowerBound(from);
    const preFrom = Math.max(lowerBound(leftLimit), preTo - BREAK_WINDOW);
    const pre = calmIdx.slice(preFrom, preTo).map((i) => list[i].value);
    if (pre.length >= BREAK_MIN_SIDE && Math.abs(best.rightLevel - median(pre)) < BREAK_MIN_SHIFT) {
      breaks.push({ fromRow, toRow, kind, shift: best.shift, applied: false, reason: "eski tabana döndü" });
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
  return { offsetAt, breaks, applied: steps.length, pending };
}

/**
 * Pusula (#7–#9) vektörünün satırdan okuyucusu — metal bayrağı için TEK kaynak
 * (kayıt yolu `liveStream` ve canlı yol `deviceLink` aynısını kullanır).
 * Rol eşlemesi yoksa sütun adları `#7`–`#9`. Sütunlardan biri yoksa `null`.
 *
 * @param {string[]} columns sütun adları
 * @param {Record<string,string>|null} roles alan rolleri
 * @returns {((row:Array<unknown>) => unknown[])|null}
 */
export function compassHeadingOf(columns, roles) {
  const names = Array.isArray(columns) ? columns : [];
  const idx = ["heading_x", "heading_y", "heading_z"].map((role, i) => {
    const name = roles?.[role] || `#${7 + i}`;
    return names.indexOf(name);
  });
  return idx.every((i) => i >= 0) ? (row) => idx.map((i) => row?.[i]) : null;
}
