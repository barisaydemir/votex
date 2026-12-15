/**
 * sensorHeight.js — LİDAR + EĞİMDEN SENSÖR YÜKSEKLİĞİ (saf, DOM'suz, testli).
 *
 * ÖLÇÜMLER (2026-12-15, `reports/cihaz-kimlik/lidar-duvar-testi.md`):
 *  - #12 lidar: A4 ile 29,7 / 59,4 / 89,1 cm → #12 = 1,027 × cm + 9,0
 *    (R² 0,9992, artık ≤ 1); şeritle 0,5 m → 61 bağımsız doğrular.
 *  - Lidar cihazın ön ekseni boyunca bakar: duvar testinde (cihaz yerde,
 *    lidar yatay) eğim 4°.
 *  - EĞİM = atan2(#3, #2) (ivmeölçer): operatörün okuduğu 31° ile canlı veri
 *    31,0° birebir.
 *
 * GEOMETRİ: cihaz `eğim` kadar aşağı bakarken lidar ışını boyunca `d` cm
 * ölçerse, ışının çarptığı nokta camın `d × sin(eğim)` cm ALTINDADIR. Düz
 * zeminde bu sensörün yerden yüksekliğidir.
 *
 * KAPILAR (uydurma yok — geçmezse "bilinmiyor" + sebep):
 *  - eğim ≥ `MIN_TILT_DEG`: daha yatayken ışın zemine çok uzakta/hiç düşmez;
 *  - yükseklik `MIN_HEIGHT_CM`–`MAX_HEIGHT_CM`: daha kısası masa/sehpa/gövde
 *    (kayıtların çoğunda lidar 20 cm'den yakın bir yüzey görür);
 *  - kayan pencerede satırların en az yarısı geçerli olmalı; değer medyandır.
 *
 * Derinlik hesabına BAĞLANMAZ: canlı derinlik modeli kalibre değil; gömülü
 * hedefle (bilinen derinlik) test yapılınca bağlanır.
 */

/** #12 = LIDAR_SLOPE × cm + LIDAR_OFFSET (duvar testi). */
export const LIDAR_SLOPE = 1.027;
export const LIDAR_OFFSET = 9.0;
/** Bu eğimin altında yükseklik hesaplanmaz (derece). */
export const MIN_TILT_DEG = 20;
/** Geçerli yükseklik aralığı (cm). */
export const MIN_HEIGHT_CM = 20;
export const MAX_HEIGHT_CM = 200;
/** Kayan pencere (satır; ≈ 18 satır/s → ≈ 2 s). */
export const HEIGHT_WINDOW_ROWS = 36;

const ACCEL_Y = 1; // #2
const ACCEL_Z = 2; // #3
const LIDAR = 11; // #12

/** Lidar ham değerinden ışın boyunca mesafe (cm). */
export function lidarRangeCm(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return (n - LIDAR_OFFSET) / LIDAR_SLOPE;
}

/** Aşağı eğim (derece): atan2(#3, #2). */
export function tiltDeg(values) {
  const y = Number(values?.[ACCEL_Y]);
  const z = Number(values?.[ACCEL_Z]);
  if (!Number.isFinite(y) || !Number.isFinite(z) || (y === 0 && z === 0)) return null;
  return (Math.atan2(z, y) * 180) / Math.PI;
}

/**
 * Tek satırdan yükseklik.
 * @returns {{ok:boolean, heightCm:number|null, tiltDeg:number|null, rangeCm:number|null, reason:string}}
 */
export function sensorHeightOfRow(values) {
  const tilt = tiltDeg(values);
  const range = lidarRangeCm(values?.[LIDAR]);
  if (tilt === null || range === null) return { ok: false, heightCm: null, tiltDeg: tilt, rangeCm: range, reason: "no_data" };
  if (tilt < MIN_TILT_DEG) return { ok: false, heightCm: null, tiltDeg: tilt, rangeCm: range, reason: "flat" };
  const height = Math.max(0, range) * Math.sin((Math.min(tilt, 90) * Math.PI) / 180);
  if (height < MIN_HEIGHT_CM) return { ok: false, heightCm: height, tiltDeg: tilt, rangeCm: range, reason: "near" };
  if (height > MAX_HEIGHT_CM) return { ok: false, heightCm: height, tiltDeg: tilt, rangeCm: range, reason: "far" };
  return { ok: true, heightCm: height, tiltDeg: tilt, rangeCm: range, reason: "ok" };
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Kayan pencereli izleyici: `push(values)` · `state()`. */
export function createSensorHeightTracker({ windowRows = HEIGHT_WINDOW_ROWS } = {}) {
  let rows = [];
  return {
    push(values) {
      rows.push(sensorHeightOfRow(values));
      if (rows.length > windowRows) rows = rows.slice(-windowRows);
    },
    reset() {
      rows = [];
    },
    state() {
      if (!rows.length) return { ok: false, heightCm: null, reason: "no_data", rows: 0 };
      const valid = rows.filter((r) => r.ok);
      if (valid.length * 2 >= rows.length) {
        return { ok: true, heightCm: Math.round(median(valid.map((r) => r.heightCm))), reason: "ok", rows: rows.length };
      }
      // En sık sebep yazılır.
      const counts = new Map();
      for (const r of rows) if (!r.ok) counts.set(r.reason, (counts.get(r.reason) || 0) + 1);
      const reason = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "no_data";
      return { ok: false, heightCm: null, reason, rows: rows.length };
    },
  };
}

const REASON_TEXT = Object.freeze({
  flat: "cihaz yeterince eğik değil",
  near: "lidar 20 cm'den yakın bir yüzey görüyor",
  far: "lidar zemini 2 m'den uzakta görüyor",
});

/** Canlı satır metni; veri yoksa boş. */
export function sensorHeightText(state) {
  if (!state || state.reason === "no_data") return "";
  if (state.ok) return `yükseklik ${state.heightCm} cm (lidar)`;
  return `yükseklik bilinmiyor — ${REASON_TEXT[state.reason] || "ölçülemedi"}`;
}
