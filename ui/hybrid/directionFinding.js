/**
 * directionFinding.js — KÜRE BiÇİMLİ yön taramasından hedefe giden istikamet.
 *
 * Neden ayrı ve saf modül: cihazın programı tek istasyonda algılayıcıyı binlerce
 * yöne çevirip her yön için bir büyüklük yazıyor (gerçek dosya: 16 386 yön,
 * |(X,Y,Z)| her satırda tam 300, yön aralığı ortanca 1,44°). Bu veride X/Y/Z
 * konum DEĞİL yön vektörüdür; derinlik (metre) çıkarılamaz, **açı** çıkarılabilir.
 *
 * TEK KURAL: yön bağımlılığı ÖLÇÜLÜR (`R²`), tepe yönünün kontrastı GÜRÜLTÜYLE
 * karşılaştırılır (`kontrast / kalan RMSE`) ve noktaların gerçekten bir küre
 * kabuğunda olup olmadığı denetlenir. Bu kapılardan biri geçilmezse **açı
 * YAZILMAZ** — "veri zayıf" denir ve sebebi ölçülen sayılarla söylenir.
 * Uydurma açı, uydurma güven, uydurma metre yok.
 *
 * Çerçeve: dönen açı **prob çerçevesindedir** (X/Y/Z algılayıcının kendi
 * eksenleri). Pusula kuzeyine çevirmek için ayrı bir yönelim ölçümü gerekir;
 * bu modül öyle bir iddiada bulunmaz ve metin bunu söyler.
 *
 * Birim: "nT" YAZILMAZ — kayıtta ölçek yok, etiket `magUnit`ten gelir.
 * KUTUPLULUK (operatör kuralı): ölçülen büyüklük **ANOMALİ** verisidir
 * (`magnetic` = dosyanın `Data` sütunu); X/Y/Z yalnız YÖNDÜR ve hiçbir yerde
 * ölçü sayılmaz — yön, büyüklükten bağımsız olarak yalnız birim vektöre girer.
 * Bir boşluk alan ÜRETMEZ: tersine o yönde anomali NEGATİF ya da sıfıra yakın
 * çıkar; metal tepesi POZİTİF tepe verir. Bu yüzden modelin iki ucu AYRI
 * raporlanır — `peakDirection` (pozitif/tepe) ve `troughDirection`
 * (negatif/boşluk) — ve iki uç aynı kanıt kapılarından geçer (kontrast /
 * kalan gürültü). Çukur satırı ÖLÇÜLEN değeri sıfırın hangi yanında olduğuyla
 * birlikte yazar; "sıfıra yakın" diye uydurma bir eşik konmaz.
 */

import { MAG_UNIT_LABEL } from "../device/magUnit.js";

/** İstikamet iddiası için asgari yön sayısı. */
export const DIRECTION_MIN_POINTS = 60;

/** Yön bağımlılığı asgarisi (sabit modele göre açıklanan varyans). */
export const DIRECTION_MIN_R2 = 0.5;

/** Tepe kontrastının kalan gürültüye oranı asgarisi. */
export const DIRECTION_MIN_SNR = 2;

/** Kontrast konisi (derece): tepe yönü çevresinde ölçülen ortalama. */
export const DIRECTION_CONE_DEG = 20;

/** Küre kabuğu sayılması için yarıçap yayılımı üst sınırı (göreli). */
export const DIRECTION_MAX_RADIUS_SPREAD = 0.25;

/** Tepe araması çözünürlüğü: kaba küre + yerel inceltme adımları (derece). */
const COARSE_DIRECTIONS = 1500;
const REFINE_STEPS_DEG = [6, 2, 0.7];

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export const DIRECTION_MISSING = "İstikamet yazılmadı";

/**
 * Sayı okuma — `Number(null) = 0` TUZAĞI kapalı.
 *
 * Ölçüm yoksa (`null`/`undefined`/nesne) değer ÜRETİLMEZ; "0 ölçüm" gibi
 * davranıp noktayı kümeye katmak yarıçap yayılımını ve R²'yi bozar.
 */
function numeric(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Yön listesi: `{ ux, uy, uz, r, magnitude }` (birim vektör + ölçülen büyüklük). */
export function sphereDirections(points) {
  const list = Array.isArray(points) ? points : [];
  const out = [];
  for (const p of list) {
    const x = numeric(p?.x);
    const y = numeric(p?.y);
    const z = numeric(p?.z);
    const m = numeric(p?.magnetic);
    if (x === null || y === null || z === null || m === null) continue;
    const r = Math.hypot(x, y, z);
    if (!(r > 0)) continue; // merkez noktası yön taşımaz
    out.push({ ux: x / r, uy: y / r, uz: z / r, r, magnitude: m });
  }
  return out;
}

/** Yarıçap yayılımı (max−min)/ortalama — küre kabuğu denetimi. */
export function radiusSpread(samples) {
  const list = Array.isArray(samples) ? samples : [];
  if (list.length < 2) return null;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const s of list) {
    if (s.r < min) min = s.r;
    if (s.r > max) max = s.r;
    sum += s.r;
  }
  const mean = sum / list.length;
  if (!(mean > 0)) return null;
  return (max - min) / mean;
}

/**
 * Yön bağımlılık modeli (en küçük kareler):
 *   Data ≈ c + B·n + nᵀGn
 *
 * Doğrusal tek vektör modeli gerçek dosyada verinin ancak %43'ünü açıklıyordu;
 * ikinci derece terimler %65'e çıkarıyor. Baz TEK: köşegen ikinci derece
 * terimler İZSİZ yazılır — küre üzerinde `nx²+ny²+nz² = 1` olduğu için
 * `[1, nx², ny², nz²]` doğrusal BAĞIMLIDIR (normal denklem tekil olur, gerçek
 * veride yalnız sayısal jitter kurtarıyordu). İzsiz baz aynı model ailesini
 * taşır, tekilliği kaldırır: `nx²−nz²`, `ny²−nz²`.
 */
export function fitDirectionalResponse(samples) {
  const list = Array.isArray(samples) ? samples : [];
  if (list.length < 9) return null;
  const basis = (s) => {
    const nz2 = s.uz * s.uz;
    return [
      1, s.ux, s.uy, s.uz,
      s.ux * s.ux - nz2, s.uy * s.uy - nz2,
      s.ux * s.uy, s.ux * s.uz, s.uy * s.uz,
    ];
  };
  const m = 9;
  const A = Array.from({ length: m }, () => new Float64Array(m));
  const b = new Float64Array(m);
  let sum = 0;
  const rows = [];
  for (const s of list) {
    const row = basis(s);
    rows.push(row);
    sum += s.magnitude;
    for (let i = 0; i < m; i++) {
      b[i] += row[i] * s.magnitude;
      for (let j = 0; j < m; j++) A[i][j] += row[i] * row[j];
    }
  }
  const mean = sum / list.length;

  // Gauss eleme (kısmi pivot). Tekil sistem → çözüm yok.
  const M = A.map((row, i) => Float64Array.from([...row, b[i]]));
  for (let i = 0; i < m; i++) {
    let p = i;
    for (let r = i + 1; r < m; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    if (Math.abs(M[p][i]) < 1e-12) return null;
    if (p !== i) { const t = M[i]; M[i] = M[p]; M[p] = t; }
    const d = M[i][i];
    for (let j = i; j <= m; j++) M[i][j] /= d;
    for (let r = 0; r < m; r++) {
      if (r === i) continue;
      const f = M[r][i];
      if (!f) continue;
      for (let j = i; j <= m; j++) M[r][j] -= f * M[i][j];
    }
  }
  const coef = Array.from({ length: m }, (_, i) => M[i][m]);

  let ss = 0;
  let sst = 0;
  for (let k = 0; k < list.length; k++) {
    const row = rows[k];
    let pred = 0;
    for (let i = 0; i < m; i++) pred += coef[i] * row[i];
    ss += (list[k].magnitude - pred) ** 2;
    sst += (list[k].magnitude - mean) ** 2;
  }
  const rmse = Math.sqrt(ss / list.length);
  const sigma = Math.sqrt(sst / list.length);
  const r2 = sst > 0 ? 1 - ss / sst : 0;
  return { coef, r2, rmse, sigma, mean, count: list.length };
}

/** Modelin bir yöndeki tahmini. */
export function predictAt(coef, u) {
  if (!Array.isArray(coef) || coef.length < 9) return NaN;
  const [c, bx, by, bz, qx, qy, qxy, qxz, qyz] = coef;
  const nz2 = u[2] * u[2];
  return c + bx * u[0] + by * u[1] + bz * u[2]
    + qx * (u[0] * u[0] - nz2) + qy * (u[1] * u[1] - nz2)
    + qxy * u[0] * u[1] + qxz * u[0] * u[2] + qyz * u[1] * u[2];
}

/** Eşit dağılı küre yönleri (deterministik Fibonacci). */
function fibonacciDirections(count) {
  const out = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const z = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const theta = golden * i;
    out.push([Math.cos(theta) * r, Math.sin(theta) * r, z]);
  }
  return out;
}

/** Yöne dik iki taban (yerel inceltme için). */
function tangents(u) {
  const ref = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const a = [
    u[1] * ref[2] - u[2] * ref[1],
    u[2] * ref[0] - u[0] * ref[2],
    u[0] * ref[1] - u[1] * ref[0],
  ];
  const an = Math.hypot(...a) || 1;
  const t1 = [a[0] / an, a[1] / an, a[2] / an];
  const t2 = [
    u[1] * t1[2] - u[2] * t1[1],
    u[2] * t1[0] - u[0] * t1[2],
    u[0] * t1[1] - u[1] * t1[0],
  ];
  return [t1, t2];
}

function normalise(v) {
  const n = Math.hypot(...v);
  if (!(n > 0)) return null;
  return [v[0] / n, v[1] / n, v[2] / n];
}

/**
 * Modelin küre üzerindeki UCU (deterministik): kaba tarama + yerel inceltme.
 *
 * `sign = +1` TEPE (en yüksek cevap — metal) · `sign = -1` ÇUKUR (en düşük
 * cevap — boşluk/negatif anomali). Tek arama kodu, tek çözünürlük: iki uç
 * için ayrı bir tarama yazılmaz.
 *
 * @param {number[]} coef — `fitDirectionalResponse.coef`
 * @param {1|-1} [sign=1]
 * @returns {{u:number[], value:number}|null}
 */
export function extremeDirection(coef, sign = 1) {
  const s = sign === -1 ? -1 : 1;
  const better = (v, best) => (s === 1 ? v > best + 1e-9 : v < best - 1e-9);
  let bestU = null;
  let bestV = 0;
  for (const u of fibonacciDirections(COARSE_DIRECTIONS)) {
    const v = predictAt(coef, u);
    if (bestU === null || better(v, bestV)) { bestV = v; bestU = u; }
  }
  if (!bestU) return null;
  for (const deg of REFINE_STEPS_DEG) {
    const step = deg * DEG;
    const [t1, t2] = tangents(bestU);
    let improved = true;
    while (improved) {
      improved = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cand = normalise([
          bestU[0] + step * (dx * t1[0] + dy * t2[0]),
          bestU[1] + step * (dx * t1[1] + dy * t2[1]),
          bestU[2] + step * (dx * t1[2] + dy * t2[2]),
        ]);
        if (!cand) continue;
        const v = predictAt(coef, cand);
        if (better(v, bestV)) {
          bestV = v;
          bestU = cand;
          improved = true;
        }
      }
    }
  }
  return { u: bestU, value: bestV };
}

/** Modelin TEPESİ — pozitif cevap (metal) yönü. */
export function peakDirection(coef) { return extremeDirection(coef, 1); }

/** Modelin ÇUKURU — negatif cevap (boşluk) yönü. */
export function troughDirection(coef) { return extremeDirection(coef, -1); }

/** Tepe yönünün açısı: yatay 0…360° (X=0°), düşey −90…+90° (Z=+90°). */
export function directionalBearing(u) {
  if (!Array.isArray(u) || u.length < 3) return null;
  const [x, y, z] = u;
  if (![x, y, z].every((v) => Number.isFinite(v))) return null;
  const horizontalDeg = ((Math.atan2(y, x) * RAD) % 360 + 360) % 360;
  const verticalDeg = Math.asin(Math.max(-1, Math.min(1, z))) * RAD;
  return { horizontalDeg, verticalDeg };
}

/** Tepe yönü çevresinde ölçülen ortalama (kontrast için). */
function coneMean(samples, u, coneDeg) {
  const cosLimit = Math.cos(coneDeg * DEG);
  let sum = 0;
  let n = 0;
  for (const s of samples) {
    if (s.ux * u[0] + s.uy * u[1] + s.uz * u[2] >= cosLimit) {
      sum += s.magnitude;
      n += 1;
    }
  }
  return n ? { mean: sum / n, count: n } : null;
}

const round = (v, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

/**
 * Bir ucun (tepe/çukur) ÖLÇÜLEN kanıtı: yön çevresindeki koni ortalaması,
 * kontrast ve kontrast/gürültü oranı.
 *
 * Kontrast her iki uçta da POZİTİF anlamlıdır: tepe "ortalamanın üstünde",
 * çukur "ortalamanın altında"dır — karşılaştırma `sign` ile yapılır. Kapı
 * ikisinde aynıdır (`DIRECTION_MIN_SNR`); boşluk için ayrı eşik uydurulmaz.
 */
function evaluateExtreme({ samples, fit, extreme, sign, noise }) {
  const cone = coneMean(samples, extreme.u, DIRECTION_CONE_DEG);
  if (!cone) {
    const name = sign < 0 ? "çukur yönü" : "tepe yönü";
    return { ok: false, u: extreme.u, reason: `${name} çevresinde ±${DIRECTION_CONE_DEG}° ölçüm yok` };
  }
  const contrast = sign < 0 ? fit.mean - cone.mean : cone.mean - fit.mean;
  const snr = noise > 0 ? contrast / noise : Infinity;
  if (!(contrast > 0) || snapCompare(snr) < DIRECTION_MIN_SNR) {
    const detail = `kontrast ${round(contrast)} · kalan gürültü ${round(noise)} = ${round(snr, 1)}× < ${DIRECTION_MIN_SNR}×`;
    return {
      ok: false,
      u: extreme.u,
      coneMean: cone.mean,
      contrast,
      snr,
      reason: sign < 0
        ? `çukur yönü gürültüden ayırt edilemiyor (${detail})`
        : `kontrast gürültüden ayırt edilemiyor (${detail})`,
    };
  }
  return { ok: true, u: extreme.u, coneMean: cone.mean, contrast, snr };
}

/**
 * Küre yön taramasından hedef istikameti çıkarır.
 *
 * @param {Array<{x:number,y:number,z:number,magnetic:number}>} points
 * @returns {{ok:boolean, reason?:string, network?:string, bearing?:{horizontalDeg:number,verticalDeg:number},
 *            direction?:number[], r2?:number, contrast?:number, noise?:number, snr?:number, count?:number}}
 */
export function findTargetDirection(points) {
  const samples = sphereDirections(points);
  if (!samples.length) {
    return { ok: false, reason: "yön taşıyan nokta yok (koordinat ya da ölçü okunamadı)" };
  }
  if (samples.length < DIRECTION_MIN_POINTS) {
    return {
      ok: false,
      reason: `yön sayısı ${samples.length} < ${DIRECTION_MIN_POINTS}`,
      count: samples.length,
    };
  }
  const spread = radiusSpread(samples);
  if (spread === null || spread > DIRECTION_MAX_RADIUS_SPREAD) {
    return {
      ok: false,
      reason: spread === null
        ? "yarıçap ölçülemedi"
        : `noktalar küre kabuğunda değil (yarıçap yayılımı %${round(spread * 100)})`,
      count: samples.length,
    };
  }
  const fit = fitDirectionalResponse(samples);
  if (!fit) {
    return { ok: false, reason: "yön modeli kurulamadı (tekil sistem)", count: samples.length };
  }
  if (fit.r2 < DIRECTION_MIN_R2) {
    return {
      ok: false,
      reason: `yön bağımlılığı zayıf (R² ${round(fit.r2, 2)} < ${round(DIRECTION_MIN_R2, 2)})`,
      r2: fit.r2,
      count: samples.length,
    };
  }
  // Gürültü = modelin AÇIKLAYAMADIĞI kalan (rmse). Sigması kullanılmaz: model
  // verinin tamamını açıklıyorsa "gürültü yok" demektir, ölçeğin kendisi
  // gürültü sayılırsa temiz veri cezalandırılırdı.
  const noise = fit.rmse;
  const peak = peakDirection(fit.coef);
  if (!peak) {
    return { ok: false, reason: "tepe yönü bulunamadı", r2: fit.r2, count: samples.length };
  }
  const peakEval = evaluateExtreme({ samples, fit, extreme: peak, sign: 1, noise });
  // BOŞLUK (negatif) YÖNÜ aynı modelden ve AYNI kanıt kapılarından okunur;
  // ölçü ANOMALİDİR (`magnetic`), X/Y/Z yalnız yöndür. Bir boşluk alan
  // üretmediği için o uçta anomali negatif/sıfıra yakın çıkar — yani aranan
  // şey TEPE değil ÇUKURdur.
  const trough = troughDirection(fit.coef);
  const voidEval = trough
    ? evaluateExtreme({ samples, fit, extreme: trough, sign: -1, noise })
    : { ok: false, reason: "çukur yönü bulunamadı" };
  const voidDirection = voidEval.ok
    ? {
      ok: true,
      bearing: directionalBearing(voidEval.u),
      direction: voidEval.u,
      coneMean: voidEval.coneMean,
      contrast: voidEval.contrast,
      noise,
      snr: voidEval.snr,
      // ÖLÇÜLEN değerin sıfıra göre yeri (uydurma "yakın" eşiği YOK).
      zeroSide: voidEval.coneMean < 0 ? "below" : (voidEval.coneMean === 0 ? "zero" : "above"),
    }
    : { ok: false, reason: voidEval.reason };

  if (!peakEval.ok) {
    // Tepe ölçülemedi ama boşluk yönü kanıtlı olabilir: o iddia yine taşınır.
    return {
      ok: false,
      reason: peakEval.reason,
      r2: fit.r2,
      contrast: peakEval.contrast,
      noise,
      snr: peakEval.snr,
      count: samples.length,
      voidDirection,
    };
  }
  const bearing = directionalBearing(peak.u);
  if (!bearing) {
    return { ok: false, reason: "açı hesaplanamadı", r2: fit.r2, count: samples.length, voidDirection };
  }
  return {
    ok: true,
    bearing,
    direction: peak.u,
    r2: fit.r2,
    contrast: peakEval.contrast,
    noise,
    snr: peakEval.snr,
    count: samples.length,
    spread,
    voidDirection,
  };
}

/** snr karşılaştırması: Infinity de eşiği geçer, NaN geçmez. */
function snapCompare(snr) {
  return Number.isFinite(snr) ? snr : (snr === Infinity ? Infinity : -Infinity);
}

/**
 * Çukur değerinin sıfıra göre yeri — ölçülen değer söylenir, "sıfıra yakın"
 * diye uydurma bir eşik konmaz; sıfırın üstündeki çukur açıkça söylenir.
 */
const ZERO_SIDE_TEXT = Object.freeze({
  below: "sıfırın altında",
  zero: "tam sıfır",
  above: "sıfırın üstünde · negatif alan ölçülmedi",
});

/**
 * BOŞLUK (negatif) yönü satırı — kanıt yoksa sebep, varsa ÖLÇÜLEN değer.
 *
 * Boşluk alan üretmediği için aranan cevap ÇUKURdur; satır çukur ortalamasının
 * sıfırın hangi yanında olduğunu yazar (operatörün kuralı: negatif ya da sıfıra
 * yakın değer).
 */
export function formatVoidDirectionNote(voidDirection) {
  if (!voidDirection) return "";
  if (!voidDirection.ok) {
    return `Boşluk istikameti yazılmadı — ${voidDirection.reason || "kanıt yok"}`;
  }
  const bearing = voidDirection.bearing;
  if (!bearing) return "Boşluk istikameti yazılmadı — açı hesaplanamadı";
  const sign = bearing.verticalDeg >= 0 ? "+" : "−";
  return [
    `Boşluk (negatif) istikameti: yatay ${round(bearing.horizontalDeg)}° · düşey ${sign}${round(Math.abs(bearing.verticalDeg))}°`,
    `çukur ortalaması ${round(voidDirection.coneMean)} ${MAG_UNIT_LABEL} (${ZERO_SIDE_TEXT[voidDirection.zeroSide] || ZERO_SIDE_TEXT.above})`,
    `kontrast ${round(voidDirection.contrast)} · kalan gürültü ${round(voidDirection.noise)} (${round(voidDirection.snr, 1)}×)`,
  ].join(" · ");
}

/**
 * Panel satırları — tek kaynak. Kanıt yoksa AÇI YAZILMAZ, sebep yazılır.
 *
 * İKİ uç ayrı satırdır: TEPE (pozitif — metal) ve ÇUKUR (negatif — boşluk).
 * Tepe ölçülemezse ama çukur kanıtlıysa yalnız çukur satırı yazılır (ve tersi
 * yönde iddia uydurulmaz).
 *
 * @param {ReturnType<typeof findTargetDirection>} result
 * @returns {string}
 */
export function formatDirectionNote(result) {
  const voidLine = formatVoidDirectionNote(result?.voidDirection);
  if (!result || !result.ok) {
    const reason = result?.reason ? result.reason : "küre yön taraması yok";
    const head = `${DIRECTION_MISSING} — ${reason}`;
    return voidLine && result?.voidDirection?.ok ? `${head}\n${voidLine}` : head;
  }
  const { horizontalDeg, verticalDeg } = result.bearing;
  const sign = verticalDeg >= 0 ? "+" : "−";
  const head = [
    `Hedef istikameti (prob çerçevesi): yatay ${round(horizontalDeg)}° · düşey ${sign}${round(Math.abs(verticalDeg))}°`,
    `tepe kontrastı ${round(result.contrast)} · kalan gürültü ${round(result.noise)} (${round(result.snr, 1)}×)`,
    `R² ${round(result.r2, 2)} · ${result.count.toLocaleString("tr-TR")} yön`,
  ].join(" · ");
  return voidLine ? `${head}\n${voidLine}` : head;
}
