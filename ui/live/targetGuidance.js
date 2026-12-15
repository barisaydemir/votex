/**
 * targetGuidance.js — "HEDEFE NASIL GİDERİM" yönlendirmesi (saf, DOM'suz).
 *
 * Neden ayrı modül: operatör "cihaz yönü şu saniyede şunu buldu · cihaz–obje
 * mesafesi · sağa dön / çok yavaş sola dön / hedef arka solunda" cümlesini tek
 * satırda okumak istedi. Ölçümün kendisi BURADA YAPILMAZ — ikinci bir menzil/
 * açı hesabı yazılmaz:
 *   - menzil + kerteriz tespitin `range`idir (`hybrid/targetRange`,
 *     `liveAnalysis.withTargetRange`): 0° = haritanın sağı (+x), 90° = aşağı (+y).
 *   - cihazın BAKTIĞI yön ölçülmüş baştır (`ui/live/heading.js` kapıları,
 *     `directionIndicator.facingPlaneVector`): kanıt yoksa `ok:false` gelir ve
 *     dönüş cümlesi YAZILMAZ (uydurma "sağa dön" yok).
 *
 * Tek hesap: hedefin harita çerçevesindeki kerterizi (`bearingDeg`) ile cihazın
 * düzlem yönü (`ux,uy`) arasındaki İŞARETLİ açı. Sağ/sol kararı harita diliyle
 * aynıdır (y aşağı): işaretli açı POZİTİFSE hedef cihazın SAĞINDA.
 *
 * Dürüstlük kapıları:
 *   1. Tespit yoksa satır YOK.
 *   2. Menzil ölçülmediyse sayı uydurulmaz — tespitin kendi `reason` cümlesi
 *      yazılır (varsa) ya da "menzil ölçülmedi".
 *   3. Cihaz yönü ölçülmediyse dönüş cümlesi YOK; sebep satırda yazar.
 *   4. Dönüş bantları GÖSTERİM POLİTİKASIDIR (ölçüm değil) ve TEK yerde
 *      (`GUIDANCE_BANDS`); bu bantlar tespit eşiği değildir.
 *   5. "Cihazı sabit tut" uyarısı ÖLÇÜLEN baş salınımından gelir (`swingDegPerSec`);
 *      eşik yine gösterim politikasıdır (`GUIDANCE_SWING_LIMIT_DEG_PER_SEC`).
 */

import { facingPlaneVector } from "../hybrid/directionIndicator.js";
import { proximityText } from "./sensorRay.js";

/** Satırın DOM kimliği (index.html + CSS aynı kimliği okur). */
export const GUIDANCE_ID = "live-target-guidance";

/** Cihaz yönü ölçülmediğinde yazılan sebep (tek kaynak). */
export const GUIDANCE_NO_HEADING = "cihaz yönü ölçülmedi — dönüş yazılmadı";

/**
 * Elle girilen yönle yönlendirme yapıldığında başlık (tek kaynak).
 * "cihaz yönüne göre" YAZILMAZ: elle yön operatör girdisidir, ölçüm değildir.
 */
export const GUIDANCE_MANUAL_HEADING = "elle yön (doğrulanmadı)";

/** Menzil de yoksa yazılan sebep. */
export const GUIDANCE_NO_RANGE = "menzil ölçülmedi";

/** Cihazın "yakın" sayıldığı mesafe (m): yakında "çok yavaş" denir. */
export const GUIDANCE_NEAR_M = 2;

/**
 * Baş salınımı sınırı (°/s) — GÖSTERİM POLİTİKASI. Üstünde "cihazı sabit tut"
 * uyarısı çıkar; bu bir tespit eşiği değildir.
 */
export const GUIDANCE_SWING_LIMIT_DEG_PER_SEC = 25;

/**
 * VARSAYILAN bant sınırları (°, mutlak): düz · hafif · dön · yan.
 *
 * GÖSTERİM POLİTİKASIDIR (tespit eşiği değil) ama operatör sahada daraltıp
 * genişletebilsin diye TEK kaynak burasıdır: panel ve `uiMemory` yalnız bu
 * listeyi normalize eder, ikinci bir bant tablosu yazmaz. 140°'ye kadar
 * "yanda", üstü "arkada" (operatörün "hedef arka solunda kaldı" örneği).
 */
export const DEFAULT_GUIDANCE_BANDS = Object.freeze([12, 35, 110, 140]);

/** Bant sınırlarının izinli aralığı (ilk sınır >=1, son sınır <=179). */
export const GUIDANCE_BAND_LIMITS = Object.freeze({ minDeg: 1, maxDeg: 179 });

/** Bant anahtarları — sıra sabit (düz -> hafif -> dön -> yan -> arka). */
export const GUIDANCE_BAND_KEYS = Object.freeze(["duz", "hafif", "don", "yan", "arka"]);

/** Bantların ekranda yazılan adı (tek kaynak). */
export const GUIDANCE_BAND_LABELS = Object.freeze({
  duz: "düz",
  hafif: "hafif",
  don: "dön",
  yan: "yan",
  arka: "arka",
});

/**
 * Operatörün girdiği sınırları GÜVENLİ hâle getir.
 *
 * Dört sayı · tam sayı · ilk >=1 · son <=179 (arka bandı kalmalı) · KESİNLİKLE
 * artan. Kural tutmazsa VARSAYILAN döner — bozuk girdiyle "hedef hep arkanda"
 * gibi bir tabloya düşülmez.
 *
 * @param {unknown} value
 * @returns {number[]} dört sınır
 */
export function normaliseGuidanceBands(value) {
  const fallback = [...DEFAULT_GUIDANCE_BANDS];
  const raw = Array.isArray(value) ? value : null;
  if (!raw || raw.length !== fallback.length) return fallback;
  const out = [];
  for (let index = 0; index < raw.length; index += 1) {
    const n = finite(raw[index]);
    if (n === null) return fallback;
    const rounded = Math.round(n);
    const min = index === 0 ? GUIDANCE_BAND_LIMITS.minDeg : out[index - 1] + 1;
    if (rounded < min || rounded > GUIDANCE_BAND_LIMITS.maxDeg) return fallback;
    out.push(rounded);
  }
  return out;
}

/**
 * Sınır listesinden bant tablosunu kur (saf).
 *
 * @param {number[]} [limits] — `DEFAULT_GUIDANCE_BANDS` biçimi (artan)
 * @returns {Array<{maxAbsDeg:number, key:string}>}
 */
export function guidanceBandsFromLimits(limits = DEFAULT_GUIDANCE_BANDS) {
  const list = normaliseGuidanceBands(limits);
  return [
    { maxAbsDeg: list[0], key: "duz" },
    { maxAbsDeg: list[1], key: "hafif" },
    { maxAbsDeg: list[2], key: "don" },
    { maxAbsDeg: list[3], key: "yan" },
    { maxAbsDeg: 180, key: "arka" },
  ];
}

/** Varsayılan bant tablosu (sabit). */
export const GUIDANCE_BANDS = Object.freeze(guidanceBandsFromLimits(DEFAULT_GUIDANCE_BANDS));

/**
 * Ayar kutusunun alt satırı: hangi bant kaç kez çalıştı + son açı.
 *
 * Bu bir ÖLÇÜMdür (oturum içi sayaç), kalibrasyon iddiası değildir: operatör
 * bantları buna bakarak daraltır/genişletir.
 *
 * @param {{hits?:Object|null, lastDeg?:number|null}} [input]
 * @returns {string}
 */
export function guidanceTuneNoteText({ hits = null, lastDeg = null } = {}) {
  const counts = GUIDANCE_BAND_KEYS.map(
    (key) => GUIDANCE_BAND_LABELS[key] + " " + (Number(hits?.[key]) || 0),
  );
  const total = GUIDANCE_BAND_KEYS.reduce((sum, key) => sum + (Number(hits?.[key]) || 0), 0);
  if (total === 0) return "bu oturumda henüz bant çalışmadı — tek obje seç, cihazı çevir";
  const last = finite(lastDeg);
  const lastText = last === null
    ? ""
    : " · son açı " + String(Math.abs(last)).replace(".", ",") + "° " + (last >= 0 ? "sağda" : "solda");
  return "bu oturumda: " + counts.join(" · ") + lastText;
}

/**
 * Ölçüm halkasının boyu: son N yönlendirme saklanır.
 *
 * Neden sınırlı: her analiz turu bir örnek üretir; sınırsız dizi localStorage'ı
 * şişirir. Eski örnekler düşer, en yeni N kalır.
 */
export const GUIDANCE_SAMPLE_LIMIT = 400;

/** Öneri için gereken en az örnek — GÖSTERİM POLİTİKASI (ölçüm değil). */
export const GUIDANCE_SUGGEST_MIN_SAMPLES = 30;

/** Öneri kuralı: sınırlar ölçülen yüzdeliklerden gelir (tek yerde). */
export const GUIDANCE_SUGGEST_QUANTILES = Object.freeze([0.25, 0.5, 0.85, 0.95]);

/**
 * Kayıtlı örnek halkasını GÜVENLİ hâle getir.
 *
 * Örnek: `{deg, at, distanceM}` — `deg` işaretli açı (−180..180), `at` zaman
 * damgası (ms), `distanceM` metre kanıtlıysa mesafe (yoksa `null`). Bozuk
 * satırlar DÜŞER (uydurma 0 yazılmaz), sonuç en yeni `GUIDANCE_SAMPLE_LIMIT`
 * tanedir.
 *
 * @param {unknown} value
 * @returns {Array<{deg:number, at:number, distanceM:number|null}>}
 */
export function normaliseGuidanceSamples(value) {
  const list = Array.isArray(value) ? value : [];
  const out = [];
  for (const item of list) {
    const deg = finite(item?.deg);
    const at = finite(item?.at);
    if (deg === null || at === null) continue;
    if (Math.abs(deg) > 180) continue;
    const distanceM = finite(item?.distanceM);
    out.push({
      deg: round1(deg),
      at: Math.round(at),
      distanceM: distanceM === null || distanceM < 0 ? null : distanceM,
    });
  }
  return out.slice(-GUIDANCE_SAMPLE_LIMIT);
}

/** Sıralı dizide doğrusal ara değerli yüzdelik. */
function quantileSorted(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const low = Math.floor(pos);
  const high = Math.ceil(pos);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (pos - low);
}

/**
 * Ölçüm dağılımı: bant payları + |açı| yüzdelikleri.
 *
 * @param {Array} samples — `normaliseGuidanceSamples` biçimi (ya da ham)
 * @param {Array<{maxAbsDeg:number,key:string}>} [bands]
 * @returns {{n:number, counts:Object, shares:Object,
 *   quantiles:{p25:number|null,p50:number|null,p85:number|null,p95:number|null}}}
 */
export function bandDistribution(samples, bands = GUIDANCE_BANDS) {
  const list = normaliseGuidanceSamples(samples);
  const table = Array.isArray(bands) && bands.length > 0 ? bands : GUIDANCE_BANDS;
  const counts = {};
  for (const key of GUIDANCE_BAND_KEYS) counts[key] = 0;
  const abs = [];
  for (const sample of list) {
    const a = Math.abs(sample.deg);
    abs.push(a);
    const band = table.find((candidate) => a <= candidate.maxAbsDeg) || table[table.length - 1];
    counts[band.key] = (counts[band.key] || 0) + 1;
  }
  abs.sort((a, b) => a - b);
  const n = abs.length;
  const shares = {};
  for (const key of GUIDANCE_BAND_KEYS) shares[key] = n > 0 ? counts[key] / n : 0;
  const [q25, q50, q85, q95] = GUIDANCE_SUGGEST_QUANTILES;
  return {
    n,
    counts,
    shares,
    quantiles: {
      p25: quantileSorted(abs, q25),
      p50: quantileSorted(abs, q50),
      p85: quantileSorted(abs, q85),
      p95: quantileSorted(abs, q95),
    },
  };
}

/**
 * Ölçülen yüzdeliklerden VARSAYILAN ÖNERİSİ (operatör onayıyla uygulanır).
 *
 * Kural tek yerde (`GUIDANCE_SUGGEST_QUANTILES`): düz = p25, hafif = p50,
 * dön = p85, yan = p95. Sonuç yine `normaliseGuidanceBands`ten geçer; artan
 * çıkmazsa (örn. dağılım tek noktada toplandı) ÖNERİ YOKTUR — varsayılan
 * değiştirilmez.
 *
 * @param {{p25?:number|null,p50?:number|null,p85?:number|null,p95?:number|null}} quantiles
 * @param {{samples?:number}} [input] — örnek sayısı (eşik `GUIDANCE_SUGGEST_MIN_SAMPLES`)
 * @returns {{ok:boolean, limits:number[], reason:string|null}}
 */
export function bandLimitsFromQuantiles(quantiles, { samples = 0 } = {}) {
  const fallback = [...DEFAULT_GUIDANCE_BANDS];
  const n = Math.max(0, Math.floor(Number(samples) || 0));
  if (n < GUIDANCE_SUGGEST_MIN_SAMPLES) {
    return {
      ok: false,
      limits: fallback,
      reason: `öneri için en az ${GUIDANCE_SUGGEST_MIN_SAMPLES} örnek gerekir (şu an ${n})`,
    };
  }
  const raw = [quantiles?.p25, quantiles?.p50, quantiles?.p85, quantiles?.p95].map((value) => finite(value));
  if (raw.some((value) => value === null)) {
    return { ok: false, limits: fallback, reason: "ölçülen yüzdelikler okunamadı — öneri yok" };
  }
  const rounded = raw.map((value) => Math.round(value));
  const valid = normaliseGuidanceBands(rounded);
  if (valid.join(",") !== rounded.join(",")) {
    return { ok: false, limits: fallback, reason: "ölçülen sınırlar artan çıkmadı — öneri yok" };
  }
  return { ok: true, limits: valid, reason: null };
}

/**
 * Ölçüm satırı: kaç örnek, yüzdelikler ve bant payları.
 *
 * Sayı yoksa cümle sayı uydurmaz.
 *
 * @param {{n?:number, shares?:Object, quantiles?:Object}|null} dist
 * @returns {string}
 */
export function distributionText(dist) {
  const n = Math.max(0, Math.floor(Number(dist?.n) || 0));
  if (n === 0) {
    return `ölçüm yok — dönüş cümlesi yazıldıkça örnek birikir (öneri için ${GUIDANCE_SUGGEST_MIN_SAMPLES})`;
  }
  const fmt = (value) => {
    const v = finite(value);
    return v === null ? "—" : String(Number(v.toFixed(1))).replace(".", ",");
  };
  const shares = GUIDANCE_BAND_KEYS
    .map((key) => `${GUIDANCE_BAND_LABELS[key]} %${Math.round((Number(dist?.shares?.[key]) || 0) * 100)}`)
    .join(" · ");
  const q = dist?.quantiles || {};
  const tail = n < GUIDANCE_SUGGEST_MIN_SAMPLES
    ? ` · öneri için ${GUIDANCE_SUGGEST_MIN_SAMPLES} örnek gerekir (şu an ${n})`
    : "";
  return `ölçüm: ${n} örnek · p25 ${fmt(q.p25)}° · p50 ${fmt(q.p50)}° · p85 ${fmt(q.p85)}° · p95 ${fmt(q.p95)}° · pay: ${shares}${tail}`;
}

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Açıyı okunur tek ondalığa yuvarla (metin satırıyla aynı okunurluk). */
function round1(value) {
  const n = finite(value);
  return n === null ? null : Math.round(n * 10) / 10;
}

/** Dereceyi −180..180 aralığına indirger. */
function wrapDeg(value) {
  const n = finite(value);
  if (n === null) return null;
  return ((((n + 180) % 360) + 360) % 360) - 180;
}

/**
 * Hedefin cihaza GÖRE işaretli açısı (derece, −180..180).
 *
 * Pozitif = hedef cihazın SAĞINDA (harita y'si aşağı olduğu için saat yönü),
 * negatif = SOLUNDA. `0` tam önünde, `±180` tam arkasında.
 *
 * @param {Object|null} facing — `headingIndicator` çıktısı (ölçülmüş baş)
 * @param {number|null} bearingDeg — tespitin harita çerçevesindeki kerterizi
 * @returns {number|null} yön ölçülmediyse `null` (uydurma 0 yok)
 */
export function relativeBearingDeg(facing, bearingDeg) {
  const bearing = finite(bearingDeg);
  if (bearing === null) return null;
  const plane = facingPlaneVector(facing);
  if (plane.ok !== true) return null;
  const rad = (bearing * Math.PI) / 180;
  const tx = Math.cos(rad);
  const ty = Math.sin(rad);
  const dot = plane.ux * tx + plane.uy * ty;
  const cross = plane.ux * ty - plane.uy * tx;
  const deg = (Math.atan2(cross, dot) * 180) / Math.PI;
  return round1(wrapDeg(deg));
}

/**
 * Baş salınımı (°/s) — ÖLÇÜLEN iki ba arasındaki fark.
 *
 * Açı farkı 360° sarmasına duyarlıdır (350° → 10° = 20°, 340° değil).
 *
 * @param {{fromDeg?:number|null, toDeg?:number|null, dtMs?:number|null}} [input]
 * @returns {number|null} iki uçtan biri ya da süre okunamazsa `null`
 */
export function swingDegPerSec({ fromDeg = null, toDeg = null, dtMs = null } = {}) {
  const from = finite(fromDeg);
  const to = finite(toDeg);
  const dt = finite(dtMs);
  if (from === null || to === null || dt === null || !(dt > 0)) return null;
  const delta = wrapDeg(to - from);
  if (delta === null) return null;
  return round1((Math.abs(delta) / dt) * 1000);
}

/**
 * Dönüş cümlesi — bant + sağ/sol.
 *
 * @param {{relativeDeg?:number|null, distanceM?:number|null}} [input]
 *   `distanceM`: metre kanıtlıysa hedef mesafesi; yakında "çok yavaş" denir.
 *   Birim kanıtsızsa `null` geçilir — "çok yavaş" yakınlık iddiası kurulmaz.
 * @returns {{key:string, side:string|null, text:string}|null}
 */
export function turnInstruction({ relativeDeg = null, distanceM = null, bands = GUIDANCE_BANDS } = {}) {
  const deg = finite(relativeDeg);
  if (deg === null) return null;
  const abs = Math.abs(deg);
  const side = deg >= 0 ? "sağ" : "sol";
  const table = Array.isArray(bands) && bands.length > 0 ? bands : GUIDANCE_BANDS;
  const band = table.find((candidate) => abs <= candidate.maxAbsDeg) || table[table.length - 1];
  const near = finite(distanceM) !== null && Number(distanceM) < GUIDANCE_NEAR_M;
  switch (band.key) {
    case "duz":
      return { key: "duz", side: null, text: "hedef tam önünde — düz git" };
    case "hafif":
      return {
        key: "hafif",
        side,
        text: near ? `çok yavaş ${side}a dön` : `hafif ${side}a dön`,
      };
    case "don":
      return {
        key: "don",
        side,
        text: near ? `çok yavaş ${side}a dön` : `${side}a dön`,
      };
    case "yan":
      return { key: "yan", side, text: `hedef ${side} yanında — ${side}a dön` };
    default:
      return {
        key: "arka",
        side,
        text: side === "sağ" ? "hedef arkanda, arka sağında" : "hedef arkanda, arka solunda",
      };
  }
}

/**
 * Satır modeli: "12:34:05'te bulundu · bana 4,2 m · 53° · cihaz yönüne göre 35°
 * sağda — sağa dön" + uyarı satırı.
 *
 * Metinlerin hiçbiri burada YENİDEN biçimlenmez: menzil/kerteriz tespitin
 * `range.text`idir, saat panelden metin olarak gelir.
 *
 * @param {{detection?:Object|null, facing?:Object|null, atText?:string|null,
 *   headingPrevDeg?:number|null, headingNowDeg?:number|null, dtMs?:number|null}} [input]
 * @returns {{visible:boolean, text:string, alert:string|null,
 *   relativeDeg:number|null, turn:Object|null, swingDegPerSec:number|null}}
 */
export function guidanceModel({
  detection = null,
  facing = null,
  atText = null,
  headingPrevDeg = null,
  headingNowDeg = null,
  dtMs = null,
  bands = GUIDANCE_BANDS,
  // CİHAZ–OBJE UZAKLIĞI (ÖLÇÜLMÜŞ sahne noktaları, `sensorRay`): menzil RF
  // ölçümü yoksa satır "menzil ölçülmedi"de susmak yerine bunu yazar.
  proximityM = null,
} = {}) {
  const hidden = { visible: false, text: "", alert: null, relativeDeg: null, turn: null, swingDegPerSec: null, manual: false };
  if (!detection || typeof detection !== "object") return { ...hidden };
  const range = detection.range && typeof detection.range === "object" ? detection.range : null;
  const rangeText = typeof range?.text === "string" ? range.text.trim() : "";
  const rangeReason = typeof range?.reason === "string" ? range.reason.trim() : "";
  const relative = relativeBearingDeg(facing, range?.bearingDeg ?? null);
  // ELLE YÖN: çizimi besleyen operatör girdisi; cümle "cihaz yönüne göre" demez.
  const manual = facing?.manual === true;
  // MENZİL önce ÖLÇÜLEN RF menzilidir; yoksa cihaz–obje uzaklığı (`sensorRay`,
  // ölçülmüş iki sahne noktası) kullanılır — TEK sayı, uydurma yok.
  const proximity = proximityText(proximityM);
  const measured = finite(range?.rangeM) ?? finite(proximityM);
  const turn = turnInstruction({ relativeDeg: relative, distanceM: measured, bands });
  const parts = [];
  const when = typeof atText === "string" ? atText.trim() : "";
  if (when) parts.push(`${when}'te bulundu`);
  // Menzil satırı: RF menzili → cihaz–obje uzaklığı (+ RF sebebi) → sebep.
  const rangeLine = rangeText
    || (proximity && rangeReason ? `${proximity} · ${rangeReason}` : proximity)
    || rangeReason
    || GUIDANCE_NO_RANGE;
  parts.push(rangeLine);
  if (relative !== null && turn) {
    const headingWords = manual ? GUIDANCE_MANUAL_HEADING : "cihaz yönüne göre";
    parts.push(`${headingWords} ${String(Math.abs(relative)).replace(".", ",")}° ${relative >= 0 ? "sağda" : "solda"} — ${turn.text}`);
  } else {
    parts.push(GUIDANCE_NO_HEADING);
  }
  const swing = swingDegPerSec({ fromDeg: headingPrevDeg, toDeg: headingNowDeg, dtMs });
  const alert = swing !== null && swing > GUIDANCE_SWING_LIMIT_DEG_PER_SEC
    ? `cihazı sabit tut — yön saniyede ${String(swing).replace(".", ",")}° değişiyor`
    : null;
  return {
    visible: true,
    text: parts.join(" · "),
    alert,
    // Ölçüm halkasına yazılan mesafe (metre kanıtlı değilse null).
    distanceM: measured,
    relativeDeg: relative,
    manual,
    turn,
    // Bant anahtarı ölçüm sayacının da okuduğu alandır (panel kendi sınıfını
    // yeniden hesaplamaz).
    band: turn ? turn.key : null,
    swingDegPerSec: swing,
  };
}

/**
 * Cihaza GÖRE YÖN sözcükleri — TEK tablo.
 *
 * Sekiz sektör: `relativeBearingDeg` işaretli açısı (sağ = +) bu tabloyu okur.
 * `maxDeg` mutlak açı sınırıdır; 180'den büyüğü yoktur (tam arka = 180).
 */
export const DEVICE_DIRECTION_SECTORS = Object.freeze([
  { maxDeg: 22.5, key: "onde", text: "önde" },
  { maxDeg: 67.5, key: "onde-sagda", text: "önde sağda" },
  { maxDeg: 112.5, key: "sagda", text: "sağda" },
  { maxDeg: 157.5, key: "arkada-sagda", text: "arkada sağda" },
  { maxDeg: 180, key: "arkada", text: "arkada" },
]);

/**
 * Hedefin cihaza göre yatay yön sözcüğü ("önde · önde sağda · sağda …").
 *
 * Açı ölçülmediyse `null` — "önde" varsayılmaz. İşaret sağ/sol'u seçer:
 * tablo TEK, ikinci bir eşleme yazılmaz.
 *
 * @param {number|null} relativeDeg — `relativeBearingDeg` çıktısı
 * @returns {string|null}
 */
export function deviceDirectionWord(relativeDeg) {
  const deg = finite(relativeDeg);
  if (deg === null) return null;
  const abs = Math.min(180, Math.abs(deg));
  const sector = DEVICE_DIRECTION_SECTORS.find((item) => abs <= item.maxDeg)
    || DEVICE_DIRECTION_SECTORS[DEVICE_DIRECTION_SECTORS.length - 1];
  if (sector.key === "onde" || sector.key === "arkada") return sector.text;
  return deg >= 0 ? sector.text : sector.text.replace("sağda", "solda");
}

/** Dikey sözcüğün en küçük ölçülmüş farkı (m) — gösterim politikası. */
export const DEVICE_VERTICAL_MIN_M = 0.5;

/**
 * Hedefin cihaza göre DİKEY yönü ("üstünde" | "altında" | `null`).
 *
 * Yalnız ÖLÇÜLMÜŞ fark `DEVICE_VERTICAL_MIN_M`i geçerse yazılır; iki uçtan
 * biri okunamıyorsa `null` (uydurma "üstünde" yok).
 *
 * @param {number|null} offsetM — `targetLock.verticalOffsetM` (pozitif = üstte)
 * @param {{minM?:number}} [options]
 * @returns {string|null}
 */
export function deviceVerticalWord(offsetM, { minM = DEVICE_VERTICAL_MIN_M } = {}) {
  const offset = finite(offsetM);
  if (offset === null) return null;
  const limit = finite(minM) ?? DEVICE_VERTICAL_MIN_M;
  if (Math.abs(offset) < limit) return null;
  return offset > 0 ? "üstünde" : "altında";
}

/** Hedef kilidi yokken rozetin yazdığı sebep — tek kaynak. */
export const TARGET_BADGE_NO_TARGET = "hedef kilidi yok — obje seçilmedi";

/**
 * CANLI 3D'nin SAĞ ÜST rozeti: kilit durumu + cihaza göre yön oku + yazısı.
 *
 * Ölçüm YAPILMAZ: açı `guidanceModel`in `relativeDeg`i, mesafe onun
 * `distanceM`i, dikey fark `targetLock.verticalOffsetM`sidir. Rozet yalnız
 * sözcüğü seçer (tablo yukarıda) — ikinci bir atan2/menzil hesabı yoktur.
 *
 * @param {{model?:Object|null, lock?:Object|null, verticalOffsetM?:number|null}} [input]
 * @returns {{visible:boolean, deg:number|null, locked:boolean, words:string,
 *   vertical:string|null, text:string, reason:string|null}}
 *   `deg`: okun dönüşü (0 = önde) — ölçüm yoksa `null` (ok çizilmez)
 */
export function targetLockBadge({ model = null, lock = null, verticalOffsetM = null, proximityM = null } = {}) {
  const locked = lock?.ok === true;
  // Kilit BIRAKILDIYSA rozet bunu saklamaz: "hedef kayboldu" bilgisi sağ üstte
  // kalır (yoksa operatör kilidin düştüğünü yalnız yokluktan anlardı).
  const released = !locked && lock?.released === true;
  const prefix = locked ? "kilitli · " : released ? "kilit bırakıldı · " : "";
  const lockReason = typeof lock?.reason === "string" && lock.reason ? lock.reason : null;
  if (!model || model.visible !== true) {
    return {
      visible: false,
      deg: null,
      locked,
      words: "",
      vertical: null,
      text: "",
      reason: lockReason || (lock === null ? TARGET_BADGE_NO_TARGET : null),
    };
  }
  const deg = finite(model.relativeDeg);
  if (deg === null) {
    return {
      visible: true,
      deg: null,
      locked,
      words: "",
      vertical: null,
      text: `${prefix}${GUIDANCE_NO_HEADING}`,
      released,
      reason: lockReason,
    };
  }
  const word = deviceDirectionWord(deg);
  const vertical = deviceVerticalWord(verticalOffsetM);
  const parts = [];
  if (locked) parts.push("kilitli");
  else if (released) parts.push("kilit bırakıldı");
  // Elle yönle kurulan rozet de ölçüm gibi okunmasın: sözcük satırda yazar.
  parts.push(`hedef ${word}${vertical ? ` · ${vertical}` : ""}${model.manual === true ? " · elle yön" : ""}`);
  const dist = finite(model.distanceM);
  if (dist !== null) parts.push(`${String(round1(dist)).replace(".", ",")} m`);
  else {
    // Menzil okunamadıysa rozet SAYI UYDURMAZ: ölçülmüş cihaz–obje uzaklığını
    // "cihaz–obje 3,4 m · yakın" diye yazar (`sensorRay` — tek kaynak).
    const prox = proximityText(proximityM);
    if (prox) parts.push(prox);
  }
  return {
    visible: true,
    deg,
    locked,
    released,
    words: word,
    vertical,
    text: parts.join(" · "),
    reason: lockReason,
  };
}
