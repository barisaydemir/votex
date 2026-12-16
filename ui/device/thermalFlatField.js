/**
 * thermalFlatField.js — 8×8 DİZİNİN PİKSEL BAŞINA SABİT SAPMASI (saf, testli).
 *
 * ÖLÇÜM (2026-12-16 cihaz testi, cihaz-ble-20261216-103807…104426, 2746
 * termal güncelleme): her pikselin karenin medyanına göre oturum boyunca
 * DEĞİŞMEYEN bir sapması var — 10. piksel +4,6 °C (p5–p95 3,2–5,4; cihaz
 * nereye bakarsa baksın en sıcak piksel), 48. piksel −3,9, 55. piksel +3,2,
 * çoğu ±1–2 °C. 8×8 sensörlerde bilinen sabit desen hatası (ya da gövde
 * kenarının görüş alanına girmesi); düzeltilmezse haritada cihazı izleyen
 * yalancı sıcak iz çıkar.
 *
 * KURAL: her taze piksel için (değer − karenin medyanı) örneği tutulur; sapma
 * son `WINDOW` örneğin medyanıdır. Cihaz gezdirildikçe gerçek cisimler
 * pikseller arasında dolaşır ve medyanda söner; sabit sapma kalır. Cihaz uzun
 * süre KIPIRDAMADAN bir cisme bakarsa o cisim de sapma sanılabilir — bu
 * yüzden pencere uzun, sapma ±`MAX_OFFSET` ile sınırlı ve en az `MIN_SAMPLES`
 * örnek olmadan uygulanmaz. Sonuç sensöre ait olduğu için çağıran saklar.
 */

import { cellNumber } from "./deviceUnits.js";
import { THERMAL_SIDE } from "./thermalView.js";

const PIXELS = THERMAL_SIDE * THERMAL_SIDE;
/** Piksel başına tutulan son örnek sayısı (~1–2 dk tarama). */
export const FLAT_WINDOW = 600;
/** Bu kadar örnek birikmeden sapma uygulanmaz. */
export const FLAT_MIN_SAMPLES = 40;
/** Sapma sınırı (ham birim, 0,1 °C): ±8 °C. */
export const FLAT_MAX_OFFSET = 80;
/** Kare medyanı için en az bilinen piksel. */
const MIN_KNOWN = 32;

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * @param {{offsets?: Array<number|null>, counts?: number[]}|null} [saved]
 *   önceki oturumdan saklanan sapmalar (yeni örnek yetince yerini alır)
 */
export function createThermalFlatField(saved = null) {
  const samples = Array.from({ length: PIXELS }, () => []);
  const savedOffsets = Array.isArray(saved?.offsets) && saved.offsets.length === PIXELS
    ? saved.offsets.map(cellNumber)
    : null;
  let offsets = savedOffsets ? [...savedOffsets] : new Array(PIXELS).fill(null);
  let dirty = 0;

  function recompute() {
    for (let k = 0; k < PIXELS; k += 1) {
      if (samples[k].length >= FLAT_MIN_SAMPLES) {
        const m = median(samples[k]);
        offsets[k] = Math.max(-FLAT_MAX_OFFSET, Math.min(FLAT_MAX_OFFSET, m));
      }
    }
    dirty = 0;
  }

  return {
    /**
     * Taze pikselleri öğrenir (kare bileşikse yalnız `age` 0 olanlar).
     * @returns {boolean} bu kare örnek ekledi mi (çağıran kayıt ihtiyacını anlar)
     */
    learn(update) {
      const pixels = Array.isArray(update?.pixels) ? update.pixels : [];
      const age = Array.isArray(update?.age) ? update.age : [];
      const vals = Array.from({ length: PIXELS }, (_, k) => cellNumber(pixels[k]));
      const known = vals.filter((v) => v !== null);
      if (known.length < MIN_KNOWN) return false;
      const m = median(known);
      let added = false;
      for (let k = 0; k < PIXELS; k += 1) {
        const v = vals[k];
        if (v === null) continue;
        if (age.length && Number(age[k]) !== 0) continue;
        const list = samples[k];
        list.push(v - m);
        if (list.length > FLAT_WINDOW) list.shift();
        added = true;
      }
      if (!added) return false;
      dirty += 1;
      if (dirty >= 20) recompute();
      return true;
    },
    /** Sapması bilinen pikselleri düzeltilmiş yeni güncelleme döner (girdi değişmez). */
    apply(update) {
      if (!update || !Array.isArray(update.pixels)) return update;
      // Bozuk sayı (NaN, sayı olmayan metin, boş dizgi) düzeltilmez ve NaN'a
      // çevrilmez: ham değer neyse o kalır (bilinen boş/null davranışıyla aynı).
      const pixels = update.pixels.map((v, k) => {
        const n = offsets[k] == null ? null : cellNumber(v);
        return n === null ? v : Math.round(n - offsets[k]);
      });
      return { ...update, pixels };
    },
    /** Kaç pikselin sapması bu oturumda öğrenildi / saklı değerden geliyor. */
    status() {
      let learned = 0;
      for (const list of samples) if (list.length >= FLAT_MIN_SAMPLES) learned += 1;
      const known = offsets.filter((v) => v != null).length;
      return { learned, known, fromSaved: !!savedOffsets && learned < known };
    },
    /** Saklanacak özet (yalnız bu oturumda öğrenilenler + saklı olanlar). */
    snapshot() {
      if (dirty) recompute();
      return { offsets: [...offsets], counts: samples.map((l) => l.length) };
    },
    offsets: () => [...offsets],
    reset() {
      for (const list of samples) list.length = 0;
      offsets = new Array(PIXELS).fill(null);
      dirty = 0;
    },
  };
}

/** Durum metni (TEK kaynak). */
export function thermalFlatText(status) {
  if (!status) return "";
  if (status.learned >= 48) return "piksel ayarı tamam";
  if (status.known && status.fromSaved) return `piksel ayarı: önceki oturumdan (${status.learned}/64 yenilendi)`;
  return `piksel ayarı öğreniliyor (${status.learned}/64) — cihazı gezdirin`;
}
