/**
 * shotCard.js — TEK ÇEKİM kartının saf mantığı (DOM'suz, testli).
 *
 * Neden ayrı modül: bu cihaz tek noktada durup tek çekim alıyor (yürüyüş
 * ızgarası yok, konum kanalı yok). Harita çizilemez, ama çekim BOŞ değildir:
 * |B| ölçülmüştür ve tutuş (eğim açısı yayılımı) ölçülmüştür. Kart bu ikisini
 * yazar; KARAR CÜMLESİ KURMAZ ("metal var" demek için eşik gerekir — etiketli
 * örneklerle kalibre edilmeden eşik uydurulmaz).
 *
 * Açı yayılımı DAİRESEL SD'dir (`√(−2 ln R)`): aritmetik SD 0° ile 359°'yi
 * komşu sayamaz. Pusula iddiası YOKTUR: açı cihaz çerçevesine göredir
 * (kuzey değil) ve yalnız tutuş kalitesini anlatır.
 */

import { MAG_UNIT_LABEL } from "../device/magUnit.js";

/** Tutuş yayılımı için asgari açı örneği (altında hüküm verilmez). */
export const SHOT_MIN_ANGLES = 2;

/** Sayıyı kısa yazar (binlik ayırıcı yok, ondalık Türkçe — okunur ad tek biçim). */
function shortNum(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const text = Math.abs(n) >= 100 ? String(Math.round(n)) : n.toFixed(1);
  return text.replace(".", ",");
}

/**
 * Dairesel yayılım (derece): açıların birim çemberdeki bileşke uzunluğundan.
 *
 * @param {Array<number>} anglesDeg — derece açı dizisi
 * @returns {number|null} dairesel SD (derece) ya da ölçülemedi (`null`)
 */
export function circularSpreadDeg(anglesDeg) {
  const list = (Array.isArray(anglesDeg) ? anglesDeg : [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
  if (list.length < SHOT_MIN_ANGLES) return null;
  let sin = 0;
  let cos = 0;
  for (const deg of list) {
    const rad = (deg * Math.PI) / 180;
    sin += Math.sin(rad);
    cos += Math.cos(rad);
  }
  const resultant = Math.min(1, Math.hypot(sin, cos) / list.length);
  // Bileşke kaybolduysa (karşıt açılar / düzgün dağılım) yayılım tanımsızdır;
  // kayan nokta artığı (sin π ≈ 1e-16) "ölçüldü" sayılmaz.
  if (!(resultant > 1e-9)) return null;
  return (Math.sqrt(-2 * Math.log(resultant)) * 180) / Math.PI;
}

/**
 * Tek çekimin özeti: ölçülen |B| istatistiği + tutuş yayılımı.
 *
 * @param {{values?:Array<number>, anglesDeg?:Array<number>}} [input]
 *   `values`: ölçülen |B| dizisi (ölçüm sırasıyla) ·
 *   `anglesDeg`: eğim çifti açısı dizisi (derece; yoksa tutuş ölçülmez)
 * @returns {{count:number, min:number|null, mean:number|null, max:number|null,
 *   spreadDeg:number|null}}
 */
export function shotSummary({ values = [], anglesDeg = [] } = {}) {
  const list = (Array.isArray(values) ? values : [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
  const count = list.length;
  if (!count) return { count: 0, min: null, mean: null, max: null, spreadDeg: null };
  let min = list[0];
  let max = list[0];
  let sum = 0;
  for (const v of list) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return {
    count,
    min,
    mean: sum / count,
    max,
    spreadDeg: circularSpreadDeg(anglesDeg),
  };
}

/**
 * Kartın tek satırı — panel cümle KURMAZ.
 *
 * @param {ReturnType<shotSummary>|null} summary
 * @param {{origin?:string}} [options] — `kayıt` ya da `canlı`
 */
export function shotCardText(summary, { origin = "kayıt" } = {}) {
  if (!summary || summary.count <= 0) return "";
  const unit = String(MAG_UNIT_LABEL || "birim").trim() || "birim";
  const range = summary.max - summary.min > 0
    ? `${shortNum(summary.min)}–${shortNum(summary.max)} (ort ${shortNum(summary.mean)}) ${unit}`
    : `sabit ${shortNum(summary.min)} ${unit}`;
  const bits = [
    `Tek çekim (${origin}): ${summary.count} ölçüm · |B| ${range}`,
  ];
  // Tutuş YALNIZ ölçüldüyse yazılır (ölçülmeyen açı "sabit tutuş" sayılmaz).
  if (Number.isFinite(summary.spreadDeg)) {
    bits.push(`eğim yayılımı ±${shortNum(summary.spreadDeg)}° (${summary.count} ölçüm)`);
  }
  return bits.join(" · ");
}
