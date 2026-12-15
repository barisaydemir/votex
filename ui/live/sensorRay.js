/**
 * sensorRay.js — CANLI 3D: cihaz animasyonundaki SENSÖR UCU ↔ HEDEF ışını ve
 * metre cinsinden cihaz–obje yakınlığı (saf, DOM'suz, three'suz).
 *
 * Neden: operatör "cihaz ile obje yakınlığı yazmıyor — aslında buluyorsun ama
 * yok diyorsun; sensör ucu ile hedef arası bir ışın çiz ve metre ver" dedi.
 * Menzil satırı yalnız ÖLÇÜLEN RF menzilinden geliyordu (`hybrid/targetRange`);
 * menzil okunamayınca satır "menzil ölçülmedi" diyordu — oysa sensör ucunun ve
 * nesnenin ÖLÇÜLMÜŞ sahne noktaları vardı ve aradaki uzaklık bunlardan
 * hesaplanabiliyordu. Bu modül o uzaklığı TEK yerden hesaplar: 3B ışın, sağ üst
 * rozet ve yönlendirme satırı AYNI sayıyı okur (ikinci bir mesafe formülü
 * yazılmaz).
 *
 * Dürüstlük kapıları:
 *  1. İki uçtan biri (sensör ucu ya da hedef) ölçülmediyse ışın YOKTUR:
 *     `lengthM` null döner ve metin "ölçülmedi + sebep" yazar.
 *  2. Bu bir RF menzili ya da derinlik iddiası DEĞİLDİR: yalnız iki ÖLÇÜLMÜŞ
 *     sahne noktası arasındaki uzaklıktır; metin bunu "cihaz–obje" diye söyler.
 *  3. Yakın/orta/uzak sözcükleri GÖSTERİM POLİTİKASIDIR (tespit eşiği değil) ve
 *     TEK yerde (`PROXIMITY_NEAR_M` / `PROXIMITY_MID_M`) durur.
 */

/** Işın grubunun sahnedeki adı (temizlik ve testler bunu arar — tek kaynak). */
export const SENSOR_RAY_NAME = "liveSensorRay";

/** Yakın sayılan mesafe (m) — GÖSTERİM POLİTİKASI (tespit eşiği değil). */
export const PROXIMITY_NEAR_M = 2;

/** Orta sayılan üst sınır (m) — GÖSTERİM POLİTİKASI; üstü "uzak". */
export const PROXIMITY_MID_M = 8;

/** Okunmuş sayı: yokluk/bozuk değer `null` (0 uydurulmaz). */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Okunur tek ondalık (rozet/satır metinleriyle aynı okunurluk). */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/**
 * Metre değeri (tek ondalık); ölçüm yok/negatifse `null`.
 *
 * @param {number|null} distanceM
 * @returns {number|null}
 */
export function proximityMetres(distanceM) {
  const n = finite(distanceM);
  return n === null || n < 0 ? null : round1(n);
}

/**
 * Ölçülen uzaklığın sözcüğü: "yakın" · "orta" · "uzak".
 *
 * Ölçüm yoksa `null` (uydurma "yakın" yazılmaz).
 *
 * @param {number|null} distanceM
 * @returns {"yakın"|"orta"|"uzak"|null}
 */
export function proximityWord(distanceM) {
  const n = proximityMetres(distanceM);
  if (n === null) return null;
  if (n <= PROXIMITY_NEAR_M) return "yakın";
  if (n <= PROXIMITY_MID_M) return "orta";
  return "uzak";
}

/**
 * Rozet/satır metni: "cihaz–obje 3,4 m · yakın".
 *
 * Ölçüm yoksa boş dize — satır kendi sebebini yazar (uydurma sayı yok).
 *
 * @param {number|null} distanceM
 * @returns {string}
 */
export function proximityText(distanceM) {
  const n = proximityMetres(distanceM);
  if (n === null) return "";
  const word = proximityWord(n);
  return `cihaz–obje ${String(n).replace(".", ",")} m${word ? ` · ${word}` : ""}`;
}

/** Okunmuş üçlü nokta (yokluk/bozuk değer `null`; 0 uydurulmaz). */
function point(value) {
  if (!value || typeof value !== "object") return null;
  const x = finite(value.x);
  const y = finite(value.y);
  const z = finite(value.z);
  if (x === null || y === null || z === null) return null;
  return { x, y, z };
}

/**
 * Sensör ucu → hedef ışın modeli (saf; three'suz).
 *
 * @param {{probe?:{x:number,y:number,z:number}|null,
 *   target?:{x:number,y:number,z:number}|null}} [input]
 *   `probe`: sensör ucunun ÖLÇÜLMÜŞ sahne noktası (probun LED'i),
 *   `target`: hedef gövdenin ÖLÇÜLMÜŞ sahne noktası (gövde konumu).
 * @returns {{ok:boolean, from:object|null, to:object|null, lengthM:number|null,
 *   word:string|null, text:string, reason:string|null}}
 */
export function sensorRayModel({ probe = null, target = null } = {}) {
  const from = point(probe);
  const to = point(target);
  if (!from || !to) {
    const reason = !from
      ? "sensör ucu ölçülmedi — ışın çizilmedi"
      : "hedef gövdesi sahnede yok — ışın çizilmedi";
    return { ok: false, from, to, lengthM: null, word: null, text: "", reason };
  }
  const lengthM = round1(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z));
  return {
    ok: true,
    from,
    to,
    lengthM,
    word: proximityWord(lengthM),
    text: proximityText(lengthM),
    reason: null,
  };
}
