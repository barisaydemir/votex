/**
 * levelOffsets.js — TARAMA GEÇİŞLERİNİ ORTAK TABANA SEVİYELE (saf, DOM'suz).
 *
 * Neden: cihaz aynı geçişte tutarlı (0,1 m'de 5–43 nT) ama aynı yeri BAŞKA
 * geçişte ölçtüğünde 100–1 100 nT sapabiliyor (`reports/canli-bosluk/latest.md`).
 * İki geçişin birleştiği hücrelerde bu sapma haritayı anlamsız kılar: eşik
 * oradan geçer ve yapı/boşluk iddiası iki ölçümün ortalaması olur.
 *
 * KARAR BURADA, TEK YERDE. İki giriş var, tek kural: `levelPoints` KAYIT yolu
 * (liste bir kez, tamamı bilinir) · `createLiveLeveler` CANLI akış (liste büyür,
 * kapanan blok donar). İkisi de aynı 1 cm hücre bağını ve %30 p90 kapısını okur;
 * üçüncü bir seviyeleme yolu (panel, `drawSurface`) yazma.
 *
 * Seviyeleme "geçiş" listesine bağlı DEĞİL: canlı
 * kayıtlarda serpantin hat yok (`detectScanPasses` 8/8 kayıtta güvenilmez),
 * o yüzden geçişler ZAMAN PENCERESİ olarak okunur (kayıtta zaman damgası yok;
 * örnek sırası zamanın tek taşıyıcısıdır).
 *
 * KANIT (gerçek kayıtlar, 26.10.2026 — aynı hücre = 1 cm):
 *  - Kısa aralıklı tekrar (Δi ≤ 10) **0 nT**, 11–500 arası **6–9 nT**: aynı 1 cm
 *    hücre gerçekten aynı yerdir; ölçüt gradyanla kirlenmiyor.
 *  - Uzun aralıklı tekrarın kuyruğu büyük: `…145804-380` p90 **312 nT**
 *    (max 774), `…113624-846` p90 337 nT.
 *  - Aynı pencere ÇİFTİ içindeki tekrarlar tutarlı (yayılım 15 nT) ama pencere
 *    çiftleri arasındaki farkı medyanı 140–400 nT → sapma **geçiş başına sabit
 *    ofset**tir, yani düzeltilebilir. Kaymasız kayıtta (`…150159-582`) ofset
 *    medyanı 4 nT.
 *  - Bu yüzden yöntem: her pencere için bir ofset; aynı hücrenin farklı
 *    pencerelerdeki MEDYAN değerleri arasındaki fark bağ olur; en küçük kareler
 *    + hafif ridge (desteği olmayan pencereyi 0'a çeker, ölçü uydurmaz).
 *  - KAPI: düzeltme yalnız TUTULAN KONAKLARIN bağlarında p90 sapmasını ≥%30
 *    azaltıyorsa uygulanır (aynı pencere çiftini yarıya bölmek doğrulama
 *    değildir: iki yarı aynı ofseti paylaşır). Kaymasız kayıtta kazanç yok →
 *    noktalar bit-bit aynı kalır (ölçüldü: p90 25 → 23 nT, kapı altı).
 *
 * Sınır: ofset TEK bir sabittir — geçiş içinde değişen (eğim/ölçek) sapmayı
 * düzeltmez; `…113624-846`'da bu yüzden p90 337 → 329 nT'de kalır ve kapı
 * düzeltmeyi REDDEDER (uydurma kazanç yazılmaz).
 *
 * SEYREK TEKRAR: canlı yolda blok boyunu değiştirmek ÇARE DEĞİL — ölçüldü
 * (8 gerçek kayıt, 26.10.2026). Yarı-bölme (blok 200) desteği yarıya indirdiği
 * için kanıtlı blokları da kaybediyor (391 → 391 nT, düzeltilen 3 → 0);
 * geri-bakış (iki blokluk birikim, blok 800) geçişi bir bloğa yayıp ofseti
 * seyreltiyor (391 → 310, düzeltilen 3 → 1). Destek eşiğini düşürmek (12 →
 * 396 nT) ya da bağların kendi yayılımını kapı yapmak (≤100 nT yayılım
 * gerçek −347 nT ofsetini de reddediyor) kazandırmıyor. Bağlayıcı sınır
 * PENCERE DEĞİL KANITTIR: aynı hücreye dönüş yoksa ofset ölçülemez.
 */

/** "Aynı yer" hücresi (m). Ölçüldü: 1 cm hücrede kısa aralıklı tekrar 0 nT. */
import { MAG_UNIT_LABEL } from "../device/magUnit.js";

export const LEVEL_CELL_M = 0.01;

/**
 * Zaman penceresi sayısı. Ölçüldü (`…145804-380`, aynı hücre tekrarı p90):
 * 20 pencere 507 → 168 · **30 pencere 507 → 120** · 40 pencere 507 → 139 ·
 * 60 pencere 507 → 131 nT. Kaymasız kayıtta (`…150159-582`) dördü de kapıyı
 * kapatıyor (%15–22 kazanç), yani ayar kaymasız veriyi bozmuyor. 30 seçildi.
 */
export const LEVEL_WINDOWS = 30;

/** Tutulan bağ sayısı bu kadardan azsa kazanç ölçülemez (kapı kapanır). */
export const LEVEL_MIN_HOLDOUT = 20;

/** Kapı: tutulan bağlarda p90 sapma en az bu oranda azalmalı. */
export const LEVEL_MIN_P90_GAIN = 0.3;

/**
 * Ridge (blok başına): desteği olmayan pencereyi 0'da tutar ve ölçeği (gauge)
 * sabitler. Bağ sayısı yüzlerle ölçüldüğü için küçük değer yeterli.
 */
export const LEVEL_RIDGE = 0.5;

/**
 * CANLI blok boyu (ÖRNEK sayısı — zaman değil).
 *
 * Canlı akışta liste büyüdükçe eşit-zamanlı pencere sınırları KAYAR: aynı
 * noktanın düzeltmesi her turda değişir, yani eski veri yerinde durmaz. Sabit
 * örnek-sayılı blokta sınırlar veri büyüdükçe değişmez; kapanan blok DONAR.
 * Sınır `LEVEL_BLOCK_SAMPLES`in tek katıdır (blok = floor(i / N)).
 *
 * ÖLÇÜLDÜ (8 gerçek kayıt, aynı 1 cm hücrenin Δi≥100 tekrarı p90; kayma olan
 * kayıtta ham 391 nT): blok 200 → 209 · 300 → 113 · 350 → 119 · **400 → 114** ·
 * 450 → 207 · 500 → 112 · 600 → 310. 400 seçildi çünkü kaymasız/kayması
 * dağınık kayıtlarda da tek kazanç orada çıktı (`…113624-846` 358 → 329) ve
 * hiçbir kayıtta kötüleşme olmadı; 600 iki kayıtta kötüleştiriyor.
 */
export const LEVEL_BLOCK_SAMPLES = 400;

/**
 * Blok ofseti için gereken en küçük ORTAK HÜCRE sayısı.
 *
 * ÖLÇÜLDÜ: 12 ortak hücreyle ölçülen bir ofset (blok 400) kayıtta p90'ı
 * 358 → 396 nT KÖTÜLEŞTİRDİ; 16 ve üzerinde aynı blok 358 → 329 verdi ve
 * kayma olan kayıtta üç ardışık blok −347/−353/−349 nT (tutarlı) çıktı. Eşik
 * bu yüzden 20'de: 24'e çıkarınca tutarlı ofsetin bir ayağı (23 ortak hücre)
 * düşüyor ve kayma olan kayıt 114 → 311'e geri dönüyor.
 */
export const LEVEL_BLOCK_MIN_SHARED = 20;

/** Blok ofsetinin sınanacağı en küçük tutulan hücre (sınama yarısı). */
export const LEVEL_BLOCK_MIN_HOLDOUT = 4;

function valueOf(point) {
  const value = Number(point?.magnetic ?? point?.nT);
  return Number.isFinite(value) ? value : null;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Yüzdelik — sıralı dizide `p` yüzdesi (0–100). */
function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[index];
}

/** Hücre anahtarı: aynı 1 cm kutu = aynı yer. */
function cellKey(x, y) {
  return `${Math.round(x / LEVEL_CELL_M)}|${Math.round(y / LEVEL_CELL_M)}`;
}

/** Örnek sırası → zaman penceresi (kayıtta zaman damgası yok). */
function windowOf(index, count, windows) {
  return Math.min(windows - 1, Math.floor((index / count) * windows));
}

/**
 * Aynı hücrenin pencere başına medyan değeri → pencere çifti farkları.
 *
 * Bağlar HÜCREye göre ayrılır: ofset bir grup konağın tekrarlarından çözülür,
 * TUTULAN KONAKLARIN tekrarlarında sınanır. Aynı pencere çiftinin bağlarını
 * yarıya bölmek doğrulama DEĞİLDİR (iki yarı aynı ofseti paylaşır → döngüsel).
 *
 * @returns {{train:Array<{a:number,b:number,delta:number}>,
 *   holdout:Array<{a:number,b:number,delta:number}>, cells:number}}
 */
function windowPairs(points, windows) {
  const count = points.length;
  const cells = new Map();
  points.forEach((point, index) => {
    const x = Number(point?.x);
    const y = Number(point?.y);
    const value = valueOf(point);
    if (!Number.isFinite(x) || !Number.isFinite(y) || value === null) return;
    const key = cellKey(x, y);
    if (!cells.has(key)) cells.set(key, new Map());
    const byWindow = cells.get(key);
    const win = windowOf(index, count, windows);
    if (!byWindow.has(win)) byWindow.set(win, []);
    byWindow.get(win).push(value);
  });
  const train = [];
  const holdout = [];
  let cellIndex = 0;
  for (const byWindow of cells.values()) {
    if (byWindow.size < 2) continue;
    const entries = [...byWindow.entries()]
      .map(([win, values]) => [win, median(values)])
      .filter(([, value]) => value !== null)
      .sort((a, b) => a[0] - b[0]);
    // Sırayla ayır: çift konaklar eğitim, tek konaklar sınama.
    const bucket = cellIndex % 2 === 0 ? train : holdout;
    cellIndex += 1;
    for (let a = 0; a < entries.length; a += 1) {
      for (let b = a + 1; b < entries.length; b += 1) {
        bucket.push({ a: entries[a][0], b: entries[b][0], delta: entries[b][1] - entries[a][1] });
      }
    }
  }
  return { train, holdout, cells: cells.size };
}

/**
 * Pencere ofsetlerini en küçük karelerle çöz (ridge + Gauss eleme).
 *
 * @param {Array<{a:number,b:number,delta:number}>} pairs
 * @param {number} windows
 * @returns {Float64Array}
 */
function solveWindowOffsets(pairs, windows) {
  const A = Array.from({ length: windows }, () => new Float64Array(windows));
  const rhs = new Float64Array(windows);
  for (const pair of pairs) {
    if (pair.a === pair.b) continue;
    // delta = off_b − off_a
    A[pair.a][pair.a] += 1;
    A[pair.b][pair.b] += 1;
    A[pair.a][pair.b] -= 1;
    A[pair.b][pair.a] -= 1;
    rhs[pair.a] -= pair.delta;
    rhs[pair.b] += pair.delta;
  }
  for (let i = 0; i < windows; i += 1) A[i][i] += LEVEL_RIDGE;
  const M = A.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < windows; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < windows; row += 1) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) continue;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let row = 0; row < windows; row += 1) {
      if (row === col) continue;
      const factor = M[row][col] / M[col][col];
      if (!factor) continue;
      for (let c = col; c <= windows; c += 1) M[row][c] -= factor * M[col][c];
    }
  }
  const offsets = new Float64Array(windows);
  for (let i = 0; i < windows; i += 1) {
    offsets[i] = Math.abs(M[i][i]) < 1e-12 ? 0 : M[i][windows] / M[i][i];
  }
  return offsets;
}

/**
 * CANLI akış için ARTIMLI seviyeleyici — eski veri KAYMAZ.
 *
 * Kayıt yolundan farkı (bilinçli): kayıt bir kez çözülür ve `levelPoints`
 * pencere sınırlarını tüm listenin uzunluğundan kurar. Canlı akışta liste her
 * turda büyür; eşit-zamanlı pencere yeniden çözülseydi GEÇMİŞ noktaların
 * düzeltmesi de değişirdi (harita tarama boyunca renk değiştirir).
 *
 * Bu yüzden pencere = SABİT örnek sayılı blok (`LEVEL_BLOCK_SAMPLES`):
 *  - blok sınırları yalnız indeksten gelir (`floor(i / N)`), veri büyüse de
 *    aynı yerde kalır;
 *  - blok DOLUNCA ofseti bir kez ölçülür ve DONAR — kapanmış hiçbir nokta
 *    sonraki turlarda değişmez;
 *  - ofset, bloğun hücre medyanlarının önceki blokların DÜZELTİLMİŞ
 *    referanslarından farkından çıkar; eğitim/sınama hücre bazında ayrılır ve
 *    aynı kapı (%30 p90 kazancı) uygulanır — kanıt yoksa ofset 0'dır.
 *  - ofset yalnız `LEVEL_BLOCK_MIN_SHARED` (20) ortak hücre varsa ölçülür:
 *    az desteğin medyanı gürültüdür (ölçüldü: 12 hücreyle kayıt kötüleşti).
 *
 * AÇIK (henüz dolmamış) blok önceki bloğun ofsetini ÖDÜNÇ alır: kendi ofseti
 * ancak blok dolunca ölçülebilir. Blok kapanınca ödünç geri alınır — kanıt
 * yoksa blok ham seviyeye döner. Yani her nokta EN ÇOK BİR kez (blok kapanışı)
 * yer değiştirir; kapanmış bloklar bir daha dokunulmaz.
 *
 * Veri KÜÇÜLÜR ya da geçmiş yeniden yazılırsa (birim/eşleme değişimi) önbellek
 * geçersizdir: seviyeleyici sıfırlanır, eski ofsetler yeni veriye taşınmaz.
 *
 * @returns {{level: (points:Array) => Array, reset: () => void,
 *   summary: () => {blocks:number, correctedBlocks:number,
 *     offsetRange:number, samples:number,
 *     detail:Array<{block:number, shared:number, offset:number, gain:number|null}>}}}
 *   `detail`: blok başına kapı kararı — KANIT (panel basmaz, ölçüm/test okur).
 */
export function createLiveLeveler({
  blockSamples = LEVEL_BLOCK_SAMPLES,
  minShared = LEVEL_BLOCK_MIN_SHARED,
  minHoldout = LEVEL_BLOCK_MIN_HOLDOUT,
  minGain = LEVEL_MIN_P90_GAIN,
} = {}) {
  const size = Math.max(2, Math.floor(Number(blockSamples) || LEVEL_BLOCK_SAMPLES));
  const needShared = Math.max(1, Math.floor(Number(minShared) || LEVEL_BLOCK_MIN_SHARED));
  const needHoldout = Math.max(1, Math.floor(Number(minHoldout) || LEVEL_BLOCK_MIN_HOLDOUT));
  const gate = Number.isFinite(Number(minGain)) ? Number(minGain) : LEVEL_MIN_P90_GAIN;

  let offsets = [];
  let cells = new Map();
  let out = [];
  let open = new Map();
  let openBlock = 0;
  let closed = 0;
  let corrected = 0;
  let detail = [];

  function reset() {
    offsets = [];
    cells = new Map();
    out = [];
    open = new Map();
    openBlock = 0;
    closed = 0;
    corrected = 0;
    detail = [];
  }

  function shifted(point, value, offset) {
    if (!offset || value === null) return point;
    const next = { ...point, magnetic: value - offset };
    if (point?.nT !== undefined) next.nT = next.magnetic;
    return next;
  }

  /** Önbellek hâlâ aynı geçmişi mi anlatıyor? (indeks · konum · ham değer) */
  function prefixHolds(list) {
    for (let i = 0; i < out.length; i += 1) {
      const entry = out[i];
      const point = list[i];
      if (!point) return false;
      if (!Object.is(Number(point.x), entry.x) || !Object.is(Number(point.y), entry.y)) return false;
      if (!Object.is(valueOf(point), entry.raw)) return false;
    }
    return true;
  }

  /**
   * Açık bloğu kapat: ofseti ÖLÇ, dondu ve önbellekteki değerleri BİR KEZ yaz.
   * Referanslar bu bloğun düzeltilmiş medyanlarıdır (sonraki blok onlarla
   * karşılaştırılır).
   */
  function closeBlock() {
    const shared = [];
    for (const [key, values] of open) {
      const reference = cells.get(key);
      if (reference === undefined) continue;
      const value = median(values);
      if (value === null) continue;
      shared.push({ delta: value - reference, value });
    }
    let offset = 0;
    let gain = null;
    // Eğitim/sınama HÜCRE bazında ayrılır: aynı hücrenin iki yarısı aynı
    // ofseti paylaştığı için onları bölmek doğrulama değildir.
    const train = [];
    const holdout = [];
    shared.forEach((item, index) => (index % 2 === 0 ? train : holdout).push(item));
    if (shared.length >= needShared && holdout.length >= needHoldout) {
      const candidate = median(train.map((item) => item.delta));
      const before = percentile(holdout.map((item) => Math.abs(item.delta)), 90);
      const after = percentile(
        holdout.map((item) => Math.abs(item.delta - (candidate ?? 0))),
        90,
      );
      if (candidate !== null && before !== null && after !== null && before > 0) {
        gain = 1 - after / before;
        if (gain >= gate) offset = candidate;
      }
    }
    offsets[openBlock] = offset;
    closed += 1;
    detail.push({ block: openBlock, shared: shared.length, offset, gain });
    if (offset) {
      corrected += 1;
      for (let i = openBlock * size; i < out.length; i += 1) {
        const entry = out[i];
        if (entry.raw === null) continue;
        entry.point = shifted(entry.src, entry.raw, offset);
      }
    }
    for (const [key, values] of open) {
      const value = median(values);
      if (value === null) continue;
      cells.set(key, value - offset);
    }
    open = new Map();
  }

  /**
   * Listeyi seviyelenmiş hâliyle döndür (liste büyüdükçe yalnız YENİ noktalar
   * işlenir; kapanmış blokların değerleri değişmez).
   */
  function level(points = []) {
    const list = Array.isArray(points) ? points : [];
    if (list.length < out.length || !prefixHolds(list)) reset();
    for (let index = out.length; index < list.length; index += 1) {
      const point = list[index];
      const block = Math.floor(index / size);
      if (block !== openBlock) {
        closeBlock();
        openBlock = block;
      }
      const x = Number(point?.x);
      const y = Number(point?.y);
      const value = valueOf(point);
      if (value !== null && Number.isFinite(x) && Number.isFinite(y)) {
        const key = cellKey(x, y);
        if (!open.has(key)) open.set(key, []);
        open.get(key).push(value);
      }
      const offset = offsets[block] ?? offsets[block - 1] ?? 0;
      out.push({ src: point, x, y, raw: value, point: shifted(point, value, offset) });
    }
    return out.map((entry) => entry.point);
  }

  return {
    level,
    reset,
    summary: () => {
      const values = offsets.filter((value) => Number.isFinite(value));
      return {
        blocks: closed,
        correctedBlocks: corrected,
        offsetRange: values.length ? Math.max(...values) - Math.min(...values) : 0,
        samples: out.length,
        // Blok başına karar — kapının NE dediği ölçülebilir olsun (panel basmaz).
        detail: detail.map((item) => ({ ...item })),
      };
    },
  };
}

/**
 * CANLI seviyeleyicinin O ANKİ kararı — tek satır (panel cümle KURMAZ).
 *
 * Sayılar `createLiveLeveler().summary()`ten gelir; ölçüm yokken sayı/karar
 * UYDURULMAZ. `blocks` KAPANMIŞ blok sayısıdır (açık blok henüz ofset üretmez),
 * `correctedBlocks` kapıyı geçip ofseti DONMUŞ blok sayısıdır. `detail` yoksa
 * yalnız sayımlar yazılır — "en büyük kayma" iddiası ölçüsüz kurulmaz.
 *
 * Neden `gain`e bakılıyor: alan `null` ise blok ORTAK HÜCRE/SINAMA eşiğine hiç
 * ulaşmamıştır (kanıt yok); dolu ise kanıt vardı ve düzeltme %30 kapısının
 * altında kaldı. İki durumu tek cümlede karıştırmak "cihaz kaymıyor" gibi
 * yanlış bir okumaya yol açardı.
 *
 * @param {{blocks?:number, correctedBlocks?:number, samples?:number,
 *   detail?:Array<{block:number, shared:number, offset:number, gain:number|null}>}|null} summary
 * @returns {string} boş dize = henüz işlenmiş örnek yok (ya da özet okunamadı)
 */
export function liveLevelingText(summary = null) {
  if (!summary || typeof summary !== "object") return "";
  const samples = Math.max(0, Math.floor(Number(summary.samples) || 0));
  // Hiç örnek yokken "0 blok · 0 düzeltme" demek ölçüm iddiası olurdu.
  if (samples === 0) return "";
  const blocks = Math.max(0, Math.floor(Number(summary.blocks) || 0));
  const corrected = Math.max(0, Math.floor(Number(summary.correctedBlocks) || 0));
  if (blocks === 0) {
    return `seviyeleme: ilk blok dolmadı — henüz kanıt yok (${samples} örnek)`;
  }
  if (corrected === 0) {
    const detail = Array.isArray(summary.detail) ? summary.detail : [];
    const judged = detail.some((item) => item && item.gain !== null && item.gain !== undefined);
    return judged
      ? `seviyeleme: ${blocks} blok · düzeltme yok — kazanç %30 kapısının altında`
      : `seviyeleme: ${blocks} blok · düzeltme yok — aynı hücre tekrarı yetersiz`;
  }
  const offsets = (Array.isArray(summary.detail) ? summary.detail : [])
    .map((item) => Math.abs(Number(item?.offset)))
    .filter((value) => Number.isFinite(value) && value > 0);
  const largest = offsets.length ? Math.round(Math.max(...offsets)) : null;
  return `seviyeleme: ${blocks} blok · ${corrected} düzeltildi`
    + (largest === null ? "" : ` · en büyük kayma ${largest} ${MAG_UNIT_LABEL}`);
}

/**
 * Noktaların seviyesini ölçüp düzelt (KAYIT yolu: liste bir kez, tamamı bilinir).
 *
 * `applied:false` ise `points` GİRDİ DİZİSİDİR (bit-bit aynı; düzeltme yok).
 *
 * @param {Array<{x:number,y:number,magnetic?:number,nT?:number}>} points
 * @param {{windows?:number, ridge?:number, minHoldout?:number, minGain?:number}} [options]
 * @returns {{points:Array, applied:boolean, reason:string,
 *   summary:{windows:number, cells:number, pairs:number, train:number,
 *     holdout:number, before:number|null, after:number|null, gain:number|null,
 *     offsetRange:number|null, correctedWindows:number}}}
 */
export function levelPoints(points = [], options = {}) {
  const list = Array.isArray(points) ? points : [];
  const windows = Math.max(2, Math.floor(Number(options.windows) || LEVEL_WINDOWS));
  const minHoldout = Math.max(1, Math.floor(Number(options.minHoldout) || LEVEL_MIN_HOLDOUT));
  const minGain = Number.isFinite(Number(options.minGain)) ? Number(options.minGain) : LEVEL_MIN_P90_GAIN;
  const summary = {
    windows,
    cells: 0,
    pairs: 0,
    train: 0,
    holdout: 0,
    before: null,
    after: null,
    gain: null,
    offsetRange: null,
    correctedWindows: 0,
  };
  const skip = (reason) => ({ points: list, applied: false, reason, summary });

  if (list.length < windows * 2) {
    return skip(`seviyeleme için en az ${windows * 2} nokta gerekli (ölçülen ${list.length})`);
  }

  const { train, holdout, cells } = windowPairs(list, windows);
  summary.cells = cells;
  summary.pairs = train.length + holdout.length;
  summary.train = train.length;
  summary.holdout = holdout.length;
  if (train.length === 0) {
    return skip("seviyeleme yok — aynı hücreyi gören ikinci pencere yok");
  }
  if (holdout.length < minHoldout) {
    return skip(`seviyeleme yok — sınama için ${minHoldout} bağ gerekli (ölçülen ${holdout.length})`);
  }

  const offsets = solveWindowOffsets(train, windows);
  const before = [];
  const after = [];
  for (const pair of holdout) {
    before.push(Math.abs(pair.delta));
    after.push(Math.abs(pair.delta - (offsets[pair.b] - offsets[pair.a])));
  }
  summary.before = percentile(before, 90);
  summary.after = percentile(after, 90);
  if (summary.before === null || summary.after === null || !(summary.before > 0)) {
    return skip("seviyeleme yok — sınama bağında ölçülebilir sapma yok");
  }
  summary.gain = 1 - summary.after / summary.before;
  summary.correctedWindows = [...offsets].filter((value) => Math.abs(value) > 1e-9).length;
  const values = [...offsets];
  summary.offsetRange = values.length ? Math.max(...values) - Math.min(...values) : 0;
  if (!(summary.gain >= minGain)) {
    // Kaymasız kayıtta ofset sokmak haritayı bozar: kapı kapanır, nokta değişmez.
    return skip(
      `seviyeleme uygulanmadı — düzeltme sınamada kazandırmıyor (p90 ${summary.before.toFixed(0)} → ${summary.after.toFixed(0)} ${MAG_UNIT_LABEL} · kazanç %${Math.round(summary.gain * 100)} < %${Math.round(minGain * 100)})`,
    );
  }

  const count = list.length;
  const leveled = list.map((point, index) => {
    const shift = offsets[windowOf(index, count, windows)];
    if (!shift) return point;
    const value = valueOf(point);
    if (value === null) return point;
    const next = { ...point, magnetic: value - shift };
    if (point?.nT !== undefined) next.nT = next.magnetic;
    return next;
  });
  return {
    points: leveled,
    applied: true,
    reason: `seviyeleme: ${summary.correctedWindows} pencere · kayma ${summary.offsetRange.toFixed(0)} ${MAG_UNIT_LABEL} · tekrar p90 ${summary.before.toFixed(0)} → ${summary.after.toFixed(0)} ${MAG_UNIT_LABEL}`,
    summary,
  };
}
