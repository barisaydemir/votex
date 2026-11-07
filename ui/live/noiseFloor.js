/**
 * noiseFloor.js — DURGUNLUK TESTİ: cihaz kıpırdamazken okumaların yayılımı
 * (saf, DOM'suz, testli).
 *
 * Neden: sahada 10–15 cm aralıklı iki okuma arasında 100–230 nT fark ölçüldü
 * (8 gerçek kayıt, `reports/canli-bosluk/latest.md`) ve 1 hücre gecikmeli
 * korelasyon 0,17–0,47'ye düşüyor. Gerçek bir manyetik alan bu ölçekte
 * yumuşaktır. Yani sinyal-gürültü oranı, boşluk tespitinin önündeki tek kapı:
 * bir hedefin beklenen katkısı (1–2 m derinlikte birkaç on nT) cihazın kendi
 * gürültü tabanının altında kalıyorsa o sahada boşluk ÖLÇÜLEMEZ — eşik/simetri
 * ayarı bunu değiştirmez.
 *
 * ÖLÇÜM (kayıtta zaman damgası yok): konum tekrarından okunur. Operatör durup
 * beklediğinde ardışık okumalar AYNI konumda gelir; ardışık noktalar
 * `radiusM` (5 cm) içinde kalıyorsa bu bir "durgun durak"tur. Durağın içindeki
 * değerlerin sağlam yayılımı (1,4826·MAD) o durağın gürültüsüdür; taban
 * durakların MEDYANIdır (tek bir sıçrayan durak tabanı şişirmez).
 *
 * Sınır: konum tekrarı "durdu" demektir, "manyetik olarak sessiz" demek
 * DEĞİLDİR — market/soğutucu gibi ortam kaynakları tam da dururken görünür,
 * yani bu ölçüm ortam gürültüsünü de içerir (istenen de bu: sahada ölçülebilir
 * taban). Durgun durak yoksa sayı ÜRETİLMEZ (`measured:false`).
 */

/** Durgun durağın en az okuma sayısı (tek/çift okuma yayılım ölçmez). */
import { MAG_UNIT_LABEL } from "../device/magUnit.js";

/** Yeni okuma sayısı alt sınırı. */
export const NOISE_MIN_READINGS = 5;

/**
 * "Aynı konum" yarıçapı (m) — ölçüm aralığının (~0.1 m) ALTINDA, konum
 * titremesinin üstünde. Ölçüldü (8 gerçek kayıt): 2 cm'de duraklar neredeyse
 * hiç oluşmuyor (operatör tam sabit durmuyor), 5 cm'de 0–44 durak ve taban
 * 3,5–10,3 nT; 10 cm'de taban 6,4–25,3 nT'ye çıkıyor (artık gerçek alan
 * değişimi de karışıyor). 5 cm ikisinin arasını tutar.
 */
export const NOISE_STATIONARY_RADIUS_M = 0.05;

/** Değer (nT) — okunamayan nokta ölçüme girmez. */
function valueOf(point) {
  const value = Number(point?.magnetic ?? point?.nT);
  return Number.isFinite(value) ? value : null;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Sağlam yayılım: 1,4826 · MAD (medyan mutlak sapma). */
function robustSigma(values) {
  const centre = median(values);
  if (centre === null) return null;
  const mad = median(values.map((v) => Math.abs(v - centre)));
  return mad === null ? null : 1.4826 * mad;
}

/**
 * Durgun durakları bul: ardışık noktalar `radiusM` içinde kalıyorsa aynı durak.
 *
 * @param {Array<{x:number,y:number,magnetic?:number,nT?:number}>} points
 * @param {{radiusM?:number, minReadings?:number}} [options]
 * @returns {Array<Array<number>>} her durağın ölçülen değerleri
 */
export function stationaryRuns(points = [], {
  radiusM = NOISE_STATIONARY_RADIUS_M,
  minReadings = NOISE_MIN_READINGS,
} = {}) {
  const list = Array.isArray(points) ? points : [];
  const radius = Number.isFinite(Number(radiusM)) && radiusM > 0 ? Number(radiusM) : NOISE_STATIONARY_RADIUS_M;
  const need = Math.max(2, Math.floor(Number(minReadings) || NOISE_MIN_READINGS));
  const runs = [];
  let current = [];
  let anchorX = null;
  let anchorY = null;
  const flush = () => {
    if (current.length >= need) runs.push(current);
    current = [];
    anchorX = null;
    anchorY = null;
  };
  for (const point of list) {
    const x = Number(point?.x);
    const y = Number(point?.y);
    const value = valueOf(point);
    if (!Number.isFinite(x) || !Number.isFinite(y) || value === null) continue;
    if (anchorX === null || Math.hypot(x - anchorX, y - anchorY) > radius) {
      flush();
      anchorX = x;
      anchorY = y;
      current = [value];
      continue;
    }
    current.push(value);
  }
  flush();
  return runs;
}

/**
 * Gürültü tabanını ölç.
 *
 * @param {Array} points — ölçüm noktaları (sıralı; canlı akış ya da kayıt)
 * @param {{radiusM?:number, minReadings?:number}} [options]
 * @returns {{measured:boolean, floor:number|null, runs:number, readings:number,
 *   worst:number|null, why:string}} — `floor` = durakların medyan sağlam σ'sı (nT)
 */
export function noiseFloor(points = [], options = {}) {
  const runs = stationaryRuns(points, options);
  const sigmas = [];
  let readings = 0;
  for (const run of runs) {
    readings += run.length;
    const sigma = robustSigma(run);
    if (sigma !== null) sigmas.push(sigma);
  }
  if (sigmas.length === 0) {
    return {
      measured: false,
      floor: null,
      runs: 0,
      readings: 0,
      worst: null,
      why: "durgun durak yok (cihazı 2–3 sn sabit tutun, en az 5 okuma)",
    };
  }
  return {
    measured: true,
    floor: median(sigmas),
    runs: runs.length,
    readings,
    worst: Math.max(...sigmas),
    why: "",
  };
}

/**
 * Tek satır metin (panel bu cümleyi KURMAZ — sayılar ölçümden gelir).
 *
 * Ölçüm yoksa sayı uydurulmaz; sebebi yazılır.
 *
 * @param {{measured?:boolean, floor?:number|null, runs?:number, readings?:number,
 *   worst?:number|null, why?:string}|null} summary
 * @returns {string}
 */
export function noiseFloorText(summary) {
  if (!summary) return "";
  if (summary.measured !== true) {
    return `gürültü tabanı ölçülemedi — ${summary.why || "durgun durak yok"}`;
  }
  // `Number(null) === 0` TUZAĞI: ölçülmemiş taban "0.0 nT" diye yazılırsa
  // "gürültüsüz saha" iddiası uydurulur. Önce yokluk, sonra sayı.
  if (summary.floor === null || summary.floor === undefined || summary.floor === "") {
    return "gürültü tabanı ölçülemedi — sayı okunamadı";
  }
  const floor = Number(summary.floor);
  const readings = Math.max(0, Math.floor(Number(summary.readings) || 0));
  const runs = Math.max(0, Math.floor(Number(summary.runs) || 0));
  if (!Number.isFinite(floor)) return "gürültü tabanı ölçülemedi — sayı okunamadı";
  return `gürültü tabanı ${floor.toFixed(1)} ${MAG_UNIT_LABEL} · ${runs} durgun durak · ${readings} okuma`;
}
