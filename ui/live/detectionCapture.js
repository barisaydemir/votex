/**
 * detectionCapture.js — "OBJEYİ NE ZAMAN, NEREDE YAKALADIM?" etiketi (saf).
 *
 * Operatör sorusu: yakalanan obje için (1) yakalama ZAMANI, (2) objenin
 * SAHADAKİ yeri, (3) o anda CİHAZIN konumu tek satırda görünsün.
 *
 * Dürüstlük kapıları:
 *  1. Zaman yoksa (geçersiz `atMs`) etiket ÜRETİLMEZ — "şimdi" uydurulmaz.
 *  2. Objenin yeri yalnız ÖLÇÜLMÜŞ tarama koordinatından (`scanX`/`scanY`)
 *     yazılır; çerçeve-göreli `x`/`z` "sahadaki yer" diye sunulmaz.
 *  3. Cihaz konumu yalnız ölçülmüş iz noktasından (`device/positionTrack`)
 *     yazılır; iz yoksa cihaz kısmı atlanır (0/0 yazmak sahte konum olurdu).
 *  4. Birim kanıtı yoksa sayı yazılır ama "m" DENMEZ (`birim`).
 *
 * Etiket DEĞİŞMEZdir: obje yeniden ölçüldükçe kutu tazelenir, yakalama
 * zamanı/yeri İLK turda kalır (defter/iz satırı bunu taşır).
 *
 * @module detectionCapture
 */

/** Satır başı — tek kaynak. */
export const CAPTURE_PREFIX = "yakalandı";

/** Birim kanıtsızken yazılan sözcük (metre iddiası yok). */
export const CAPTURE_UNIT_UNKNOWN = "birim";

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const round2 = (value) => Math.round(value * 100) / 100;

/** Okunur tek ondalık, Türkçe virgül (etiketlerle aynı dil). */
const fmt1 = (value) => String(Math.round(value * 10) / 10).replace(".", ",");

/**
 * Yerel saat `HH:MM:SS` — yakalama damgasının okunur hâli.
 *
 * @param {number} atMs — epoch ms
 * @returns {string} boş dize (geçersiz damga) ya da "14:03:22"
 */
export function captureClockText(atMs) {
  const at = finite(atMs);
  if (at === null || at <= 0) return "";
  const date = new Date(at);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Yakalama etiketi.
 *
 * @param {{atMs?:number, scanX?:number, scanY?:number,
 *   devicePoint?:{x:number,y:number}|null, unit?:string|null}} [input]
 * @returns {{atMs:number, clock:string, scanX:number|null, scanY:number|null,
 *   deviceX:number|null, deviceY:number|null, unit:string}|null}
 *   `null`: zaman okunamadı (uydurma "şimdi" yok).
 */
export function captureTag({ atMs = null, scanX = null, scanY = null, devicePoint = null, unit = null } = {}) {
  const at = finite(atMs);
  if (at === null || at <= 0) return null;
  const x = finite(scanX);
  const y = finite(scanY);
  const deviceX = finite(devicePoint?.x);
  const deviceY = finite(devicePoint?.y);
  return {
    atMs: at,
    clock: captureClockText(at),
    // Yer ve cihaz konumu BAĞIMSIZ: biri yoksa diğeri yine yazılır.
    scanX: x === null ? null : round2(x),
    scanY: y === null ? null : round2(y),
    deviceX: deviceX === null ? null : round2(deviceX),
    deviceY: deviceY === null ? null : round2(deviceY),
    unit: unit === "m" ? "m" : CAPTURE_UNIT_UNKNOWN,
  };
}

/**
 * Etiketin okunur cümlesi: "yakalandı 14:03:22 · obje x 12,4 · y 3,1 m ·
 * cihaz x 11,0 · y 2,8 m".
 *
 * @param {object|null} capture — `captureTag` çıktısı
 * @returns {string} boş dize (etiket yok / okunamadı)
 */
export function captureCaption(capture) {
  if (!capture || typeof capture !== "object") return "";
  const clock = typeof capture.clock === "string" && capture.clock
    ? capture.clock
    : captureClockText(capture.atMs);
  if (!clock) return "";
  const unit = capture.unit === "m" ? " m" : ` ${CAPTURE_UNIT_UNKNOWN}`;
  const parts = [`${CAPTURE_PREFIX} ${clock}`];
  const scanX = finite(capture.scanX);
  const scanY = finite(capture.scanY);
  if (scanX !== null && scanY !== null) {
    parts.push(`obje x ${fmt1(scanX)} · y ${fmt1(scanY)}${unit}`);
  }
  const deviceX = finite(capture.deviceX);
  const deviceY = finite(capture.deviceY);
  if (deviceX !== null && deviceY !== null) {
    parts.push(`cihaz x ${fmt1(deviceX)} · y ${fmt1(deviceY)}${unit}`);
  }
  return parts.join(" · ");
}
