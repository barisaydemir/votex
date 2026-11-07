/**
 * signedScale.js — ÖLÇÜM ÇUBUĞU ile HARİTA RENGİNİN **TEK KAYNAĞI**.
 *
 * Operatör isteği (0.4.42x): "Cihazın ölçüm çubuğunu yap: tek kaynak renk
 * skalası, sol kenarda dikey çubuk ve sayılar; **sıfır yeşil** olsun ve çubukla
 * harita aynı ölçeği okusun."
 *
 * Cihazın kendi ekranında (Proton ELIC) sol kenarda dikey bir şerit + ~21 sayı
 * kolonu var; üst maksimum, alt minimum; renk sırası **kırmızı → sarı →
 * yeşil (nötr) → camgöbeği → mavi**. Sıfır barın ortasında DEĞİL: ölçülen
 * aralık asimetrikse sıfır da kayar (`ev.jpg` üstten %19, `oda2.jpg` %9).
 *
 * Bu modül üç şeyi birden üretir ve hepsi AYNI fonksiyondan gelir:
 *   1. `colorFor(value)` — hücre/nokta rengi (2B harita, kutup kipi),
 *   2. `ticks` + `zeroFrac` — çubuğun sayıları ve sıfır çizgisi,
 *   3. `gradient()` — çubuğun kendisi (`colorFor`dan ÖRNEKLENİR).
 * Böylece "çubukta yeşil görünen değer haritada kırmızı çıkıyor" sınıfı hata
 * yapısal olarak imkânsızdır; ikinci bir eşik/rampa yazılmaz.
 *
 * Ölçek kipleri:
 *   · `measured` (VARSAYILAN) — verinin KENDİ `min..max`'ı (cihaz gibi):
 *     kırpma yok, sıfır gerektiği yere kayar.
 *   · `robust` — simetrik `±p90(|v|)`, taban `fallback × floorRatio`
 *     (`gridRender.robustDisplayRange`nin eski davranışı; 3B yüzey ve ısı
 *     görünümü bu kipte kalır).
 *
 * Uydurma yok: ölçüm yoksa `ok:false` döner ve çubuk çizilmez; tek değer varsa
 * (aralık sıfır) ölçek o değerin çevresine simetrik açılır ve sebep yazılır.
 */

import { MAG_UNIT_LABEL } from "../device/magUnit.js";

/** Veri olmayan hücrenin rengi (0..1 RGB) — haritanın zemini bu rengi korur. */
export const SCALE_HOLE_RGB = Object.freeze([0.16, 0.18, 0.21]);

/** Çubuktaki sayı adedi — cihazın ekranındaki ~21 çentiğin karşılığı. */
export const SIGNED_SCALE_TICK_COUNT = 21;

/** Ölçek kipleri (dize tek kaynak; panel/künye bu değerleri okur). */
export const SIGNED_SCALE_MODE_MEASURED = "measured";
export const SIGNED_SCALE_MODE_ROBUST = "robust";

/**
 * Simetrik kipin varsayılan yarıçapı — ±500 **birim**.
 *
 * Ad `_NT` tarihseldir: kayıtlarda nT'ye götüren ölçek YOK
 * (`reports/cihaz-kimlik/cerceve-ve-birimler.md`); sayı bir ARALIK, birim değil.
 * Künyeye yazılacak ad `magUnit.MAG_UNIT_LABEL`dır.
 */
export const SIGNED_SCALE_FALLBACK_NT = 500;

/**
 * Iraksayan (diverging) rampanın durakları — **sıfır YEŞİL**.
 *
 * Cihazın renk sırası: mavi (min) → camgöbeği → **yeşil (0)** → sarı → kırmızı
 * (max). Eski rampa sıfırda kırmızıydı (`rgb(204,0,51)`); nötr bir saha bu
 * yüzden "her yer kırmızı" okunuyordu (ölçüm: `reports/olcum-cubugu/latest.md`).
 */
export const SIGNED_SCALE_STOPS = Object.freeze({
  min: [0.15, 0.25, 0.95],
  cool: [0.0, 0.72, 0.78],
  zero: [0.06, 0.62, 0.34],
  warm: [0.95, 0.84, 0.22],
  max: [0.92, 0.16, 0.13],
});

const clamp01 = (value) => (value <= 0 ? 0 : value >= 1 ? 1 : value);
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (from, to, t) => [
  lerp(from[0], to[0], t),
  lerp(from[1], to[1], t),
  lerp(from[2], to[2], t),
];

/**
 * Pozitif yarı: yeşil → sarı → kırmızı. `t` = value / max (0..1).
 * @param {number} t
 * @returns {[number, number, number]}
 */
function rampPositive(t) {
  const { zero, warm, max } = SIGNED_SCALE_STOPS;
  return t <= 0.5 ? mix(zero, warm, t / 0.5) : mix(warm, max, (t - 0.5) / 0.5);
}

/**
 * Negatif yarı: yeşil → camgöbeği → mavi. `t` = |value| / |min| (0..1).
 * @param {number} t
 * @returns {[number, number, number]}
 */
function rampNegative(t) {
  const { zero, cool, min } = SIGNED_SCALE_STOPS;
  return t <= 0.5 ? mix(zero, cool, t / 0.5) : mix(cool, min, (t - 0.5) / 0.5);
}

/**
 * Iraksayan renk — **harita ve çubuk aynı fonksiyonu okur**.
 *
 * Sıfır her zaman yeşildir; aralık asimetrikse (cihaz gibi) iki yarı kendi
 * uzunluğuna göre ölçeklenir, yani +100 ile −100 farklı renk şiddeti verebilir.
 *
 * @param {number} value — ölçülen değer (nT)
 * @param {number} min — ölçeğin alt ucu (≤ 0)
 * @param {number} max — ölçeğin üst ucu (≥ 0)
 * @returns {[number, number, number]} 0..1 RGB
 */
export function divergingColor(value, min, max) {
  const v = Number(value);
  const lo = Number(min);
  const hi = Number(max);
  if (!Number.isFinite(v)) return [...SCALE_HOLE_RGB];
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return [...SCALE_HOLE_RGB];
  if (v >= 0) {
    const t = hi > 0 ? clamp01(v / hi) : 0;
    return rampPositive(t);
  }
  const t = lo < 0 ? clamp01(v / lo) : 0;
  return rampNegative(t);
}

/**
 * Sayıyı okunur biçimde yaz: binlik ayırıcı `.`, işaret korunur.
 * (`toLocaleString` ICU'ya bağlı — çubuk sayısı her makinede aynı olsun.)
 * @param {number} value
 * @returns {string}
 */
export function formatScaleValue(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const rounded = Math.round(n);
  const sign = rounded < 0 ? "−" : "";
  const digits = String(Math.abs(rounded));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${grouped}`;
}

/** `p90(|v|)` — simetrik kipin yarıçapı (eski `robustDisplayRange` kuralı). */
function robustHalfRange(values, { fallback, percentile, floorRatio }) {
  const base = Number.isFinite(fallback) && fallback > 0 ? fallback : SIGNED_SCALE_FALLBACK_NT;
  const nums = values
    .map((v) => Math.abs(Number(v)))
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (nums.length === 0) return base;
  const p = Math.max(0, Math.min(1, Number(percentile)));
  const idx = Math.min(nums.length - 1, Math.max(0, Math.ceil(p * nums.length) - 1));
  return Math.max(base * Math.max(0, Number(floorRatio) || 0), nums[idx]);
}

/**
 * Ölçüm çubuğunun ölçeği — çubuk, harita ve künye bunu okur.
 *
 * @param {Iterable<number>} values — ölçülen değerler (nT)
 * @param {{mode?:string, fallback?:number, percentile?:number, floorRatio?:number,
 *   tickCount?:number, unit?:string}} [options]
 * @returns {{
 *   ok: boolean, reason: string|null, mode: string, unit: string,
 *   min: number, max: number, span: number, zeroFrac: number, count: number,
 *   ticks: Array<{value:number, frac:number, percent:number, text:string}>,
 *   colorFor: (value:number)=>number[],
 *   gradient: (steps?:number)=>string,
 *   note: string
 * }}
 */
export function signedScale(values, options = {}) {
  const {
    mode = SIGNED_SCALE_MODE_MEASURED,
    fallback = SIGNED_SCALE_FALLBACK_NT,
    percentile = 0.9,
    floorRatio = 0.05,
    tickCount = SIGNED_SCALE_TICK_COUNT,
    unit = MAG_UNIT_LABEL,
  } = options;
  const list = (values ? [...values] : [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
  const count = list.length;
  const empty = {
    ok: false,
    reason: "ölçüm yok — ölçek çizilmedi",
    mode,
    unit,
    min: 0,
    max: 0,
    span: 0,
    zeroFrac: 0,
    count: 0,
    ticks: [],
    colorFor: () => [...SCALE_HOLE_RGB],
    gradient: () => "transparent",
    note: "ölçüm yok — ölçek çizilmedi",
  };
  if (count === 0) return empty;

  let min;
  let max;
  if (mode === SIGNED_SCALE_MODE_ROBUST) {
    const half = robustHalfRange(list, { fallback, percentile, floorRatio });
    min = -half;
    max = half;
  } else {
    min = Math.min(...list);
    max = Math.max(...list);
  }

  // Aralık sıfırsa (tek değer / tüm hücreler aynı) ölçek UYDURULMAZ: o değerin
  // çevresine simetrik açılır ve sebep künyede yazar.
  let degenerate = false;
  if (!(max - min > 0)) {
    degenerate = true;
    const base = Number.isFinite(fallback) && fallback > 0 ? fallback : SIGNED_SCALE_FALLBACK_NT;
    const reach = Math.max(Math.abs(min), base * Math.max(0, Number(floorRatio) || 0));
    min = -reach;
    max = reach;
  }

  const span = max - min;
  const zeroFrac = span > 0 ? clamp01((0 - min) / span) : 0;
  const colorFor = (value) => divergingColor(value, min, max);

  const steps = Math.max(2, Math.round(Number(tickCount) || SIGNED_SCALE_TICK_COUNT));
  const ticks = [];
  for (let i = 0; i < steps; i += 1) {
    const value = max - (span * i) / (steps - 1);
    const frac = span > 0 ? (value - min) / span : 1;
    ticks.push({
      value,
      frac,
      percent: frac * 100,
      text: formatScaleValue(value),
    });
  }

  const gradient = (sampleCount = 33) => {
    const n = Math.max(2, Math.round(Number(sampleCount) || 33));
    const stops = [];
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1); // 0 = alt (min), 1 = üst (max)
      const value = min + span * t;
      const [r, g, b] = colorFor(value);
      stops.push(
        `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}) ${(t * 100).toFixed(1)}%`
      );
    }
    return `linear-gradient(to top, ${stops.join(", ")})`;
  };

  const noteParts = [
    `${formatScaleValue(min)} … ${formatScaleValue(max)} ${unit}`,
    `${count} örnek`,
    mode === SIGNED_SCALE_MODE_ROBUST ? "ölçek: simetrik p90" : "ölçek: ölçülen min..max",
  ];
  if (degenerate) noteParts.push("tek değer — ölçek çevresine açıldı");

  return {
    ok: true,
    reason: null,
    mode,
    unit,
    min,
    max,
    span,
    zeroFrac,
    count,
    ticks,
    colorFor,
    gradient,
    note: noteParts.join(" · "),
  };
}
