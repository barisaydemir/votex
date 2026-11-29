/**
 * heading.js — GERÇEK BAŞ (yönelim) ölçümü ve kanıt kapısı (saf + testli).
 *
 * Neden ayrı modül: canlı ok bugüne kadar `#2/#3`ün açısını çiziyordu; o çift
 * konum değil, **yerçekimi vektörünün iki bileşeni** (ölçüldü: |#1#2#3| ≈ 1G,
 * 1 035–1 046 sabit, bileşenler cihaz eğilirken dönüyor). Gerçek bir baş, iki
 * referans ister:
 *
 *   - **Yerçekimi** (ivmeölçer üçlüsü): yatay düzlemi kurar (eğim telafisi).
 *   - **Manyetik kuzey** (manyetometre üçlüsü): yatay düzlemde yön verir.
 *
 * Yerçekimi tek başına yaw vermez (yaw'a duyarsızdır); anomali kanalı ise yön
 * veremez çünkü DC bileşeni yoktur. Bu yüzden kapı ÖLÇER, varsaymaz.
 *
 * DÜRÜSTLÜK KAPILARI (hepsi ölçülen sayıyla konuşur):
 *  1. `field` — manyetik üçlünün **DC bileşeni** baskın olmalı: |ort(v)| / SD(v)
 *     ≥ `HEADING_MIN_FIELD_DC` (3). Pusula alanı yavaş değişir; anomali kanalı
 *     sıfır ortalamalıdır. ÖLÇÜLDÜ (arşivdeki 10 gerçek kayıt): oran
 *     **0,029–0,14** → hiçbiri pusula değil.
 *  2. `gravity` — |ivme| sabit olmalı (CV ≤ `HEADING_MAX_GRAVITY_CV`); sabit
 *     değilse o üçlü yerçekimi değildir (eğim referansı uydurulmaz). Üçlü hiç
 *     yoksa (akışta ivmeölçer rolü tanımlı değil) kapı bunu söyler.
 *  3. `samples` — kanıt asgari `HEADING_MIN_SAMPLES` (12) örnek ister: DC/SD
 *     oranı birkaç satırdan okunamaz. Başın tarama boyunca yayılımı ÖLÇÜLÜR
 *     ve raporlanır (`spreadDeg`) — karar eşiği DEĞİLDİR: DC'si baskın bir
 *     alanın yönü zaten tekrarlanabilir (ölçüldü: anomali kanalında 135°,
 *     aralık 360° — o durum `field` kapısında düşüyor).
 *
 * Etiket **yalnız** kuzey iddiasını ve çerçeveyi yazar; kuzey ölçülmediyse ok
 * çizilmez. Uzunluk GÖSTERİM uzunluğudur (metre/mesafe iddiası yok).
 *
 * Çizim burada DEĞİL: geometri `ui/viewer/directionArrow.js`, 3B yerleştirme
 * `liveScene`, 2B ok `live/livePlanMap` + `ui/ui/livePlanView`. İki harita da
 * `headingIndicator`in `ok`/`direction`/`deg`/`label` alanlarını okur — ikinci
 * bir açı ya da eşik yazma.
 */

/** Manyetik DC / gürültü oranı: pusula için asgari (ölçülen 0,03–0,14). */
export const HEADING_MIN_FIELD_DC = 3;

/** Yerçekimi büyüklüğünün değişim sınırı (CV) — eğim referansı geçerli mi? */
export const HEADING_MAX_GRAVITY_CV = 0.15;

/** Kanıt için asgari örnek (tek örnek yayılım/reproducibility taşımaz). */
export const HEADING_MIN_SAMPLES = 12;

/** Ok uzunluğu: çerçeve açıklığına oranı (GÖSTERİM uzunluğu, mesafe değil). */
export const HEADING_LENGTH_SHARE = 0.18;

/** Etiketin çerçeve uyarısı — kuzey ölçüldü ama dünya çerçevesi iddiası yok. */
export const HEADING_FRAME_NOTE = "manyetik kuzey · cihaz çerçevesi";

/**
 * PUSULASIZ CİHAZ — bu akışta pusula kanalı YOKTUR (operatör: "cihazda pusula
 * yok, cihazın baktığı yöne göre ayarla"). Yokluk bir arıza değildir: harita
 * zaten cihazın kendi çerçevesinde kurulur, mutlak kerteriz iddia edilmez.
 */
export const HEADING_DEVICE_FRAME_NOTE =
  "cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok)";

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** `[x,y,z]` üçlüsü (eksik/bozuk bileşen → `null`). */
function vec3(value) {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const out = value.map(num);
  return out.every((v) => v !== null) ? out : null;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);

/** Gösterim uzunluğu: referans yoksa `null` (uydurma uzunluk yok). */
function displayLength(referenceM) {
  const n = num(referenceM);
  if (n === null || n <= 0) return null;
  return Number((n * HEADING_LENGTH_SHARE).toFixed(3));
}

/**
 * Eğim telafili baş: yerçekimi yatay düzlemi kurar, manyetik üçlü o düzlemde
 * yön verir. **Kuzey iddiası yok** — dönen açı cihazın kendi çerçevesindedir.
 *
 * Kural: `xh` cihazın +x ekseninin yatay izdüşümü, `yh = u × xh` (sağ el);
 * baş = `atan2(mag·yh, mag·xh)`, 0° = +x, 0..360 saat yönünde. Bu, haritanın
 * kendi açı diliyle (0° = sağ/D) aynıdır.
 *
 * @param {{acc:number[]|null, mag:number[]|null}} sample
 * @returns {number|null} derece ya da ölçülemiyorsa `null`
 */
export function tiltCompensatedHeading(sample) {
  const acc = vec3(sample?.acc);
  const mag = vec3(sample?.mag);
  if (!acc || !mag) return null;
  const g = norm(acc);
  if (!(g > 0)) return null;
  const u = [acc[0] / g, acc[1] / g, acc[2] / g];
  // +x ekseninin yatay izdüşümü (yerçekimine dik bileşen).
  const axis = [1, 0, 0];
  const along = dot(axis, u);
  const xhRaw = [axis[0] - along * u[0], axis[1] - along * u[1], axis[2] - along * u[2]];
  const xhLen = norm(xhRaw);
  if (!(xhLen > 1e-9)) return null; // yerçekimi +x'e paralel: düzlem tanımsız
  const xh = xhRaw.map((v) => v / xhLen);
  const yh = [
    u[1] * xh[2] - u[2] * xh[1],
    u[2] * xh[0] - u[0] * xh[2],
    u[0] * xh[1] - u[1] * xh[0],
  ];
  const mh = [mag[0] - dot(mag, u) * u[0], mag[1] - dot(mag, u) * u[1], mag[2] - dot(mag, u) * u[2]];
  if (!(norm(mh) > 0)) return null; // manyetik vektör yerçekimine paralel
  const deg = ((Math.atan2(dot(mh, yh), dot(mh, xh)) * 180) / Math.PI + 360) % 360;
  return Math.round(deg * 10) / 10;
}

/** Dairesel SD (derece) — aritmetik SD açıda yanlış (0° ile 359° komşu). */
function circularSpreadDeg(degrees) {
  if (!degrees.length) return null;
  let sx = 0;
  let sy = 0;
  for (const deg of degrees) {
    const rad = (deg * Math.PI) / 180;
    sx += Math.cos(rad);
    sy += Math.sin(rad);
  }
  const r = Math.max(Math.hypot(sx, sy) / degrees.length, 1e-12);
  const variance = -2 * Math.log(r);
  return Math.round((Math.sqrt(Math.max(0, variance)) * 180) / Math.PI);
}

/** Üçlülerin bileşen bazlı ortalaması (`null` bileşen ortalamaya girmez). */
function meanVec(list) {
  const valid = list.filter((v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n)));
  if (!valid.length) return null;
  const out = [0, 0, 0];
  for (const v of valid) {
    out[0] += v[0];
    out[1] += v[1];
    out[2] += v[2];
  }
  return out.map((v) => v / valid.length);
}

/** Bileşenlerin toplam SD'si (üçlü vektörünün yayılımı). */
function vecSd(list, mean) {
  const valid = list.filter((v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n)));
  if (!valid.length || !mean) return null;
  let sum = 0;
  for (const v of valid) {
    for (let i = 0; i < 3; i += 1) sum += (v[i] - mean[i]) ** 2;
  }
  return Math.sqrt(sum / valid.length);
}

/**
 * BAŞ KANITI — ölçülen üç kapı. Karar TEK yerde; çağıran kendi eşiğini yazmaz.
 *
 * @param {Array<{acc?:number[]|null, mag?:number[]|null}>|null} samples
 * @returns {{ok:boolean, reason:string|null, deg:number|null, spreadDeg:number|null,
 *   dcRatio:number|null, gravityCv:number|null, points:number,
 *   gates:{field:boolean, gravity:boolean, stable:boolean}}}
 */
export function headingEvidence(samples) {
  const list = Array.isArray(samples) ? samples : [];
  const mags = list.map((s) => (Array.isArray(s?.mag) ? s.mag.map(num) : null));
  const accs = list.map((s) => (Array.isArray(s?.acc) ? s.acc.map(num) : null));
  const magMean = meanVec(mags);
  const magSd = vecSd(mags, magMean);
  const accMean = meanVec(accs);
  const accSd = vecSd(accs, accMean);
  const dcRatio = magMean && magSd !== null
    ? Number((norm(magMean) / Math.max(magSd, 1e-9)).toFixed(3))
    : null;
  const gravityMag = accMean ? norm(accMean) : null;
  const gravityCv = gravityMag && accSd !== null && gravityMag > 0
    ? Number((accSd / gravityMag).toFixed(3))
    : null;
  const headings = [];
  for (let i = 0; i < list.length; i += 1) {
    const deg = tiltCompensatedHeading({ acc: accs[i], mag: mags[i] });
    if (deg !== null) headings.push(deg);
  }
  const spreadDeg = circularSpreadDeg(headings);
  const gates = {
    field: list.length >= HEADING_MIN_SAMPLES && dcRatio !== null && dcRatio >= HEADING_MIN_FIELD_DC,
    gravity: gravityCv !== null && accMean !== null && norm(accMean) > 0 && gravityCv <= HEADING_MAX_GRAVITY_CV,
  };
  const base = {
    deg: null,
    spreadDeg,
    dcRatio,
    gravityCv,
    points: list.length,
    gates,
    deviceFrame: false,
  };
  if (list.length < HEADING_MIN_SAMPLES) {
    return {
      ok: false,
      reason: `kanıt için örnek yetmiyor (${list.length} < ${HEADING_MIN_SAMPLES})`,
      ...base,
    };
  }
  if (!gates.field) {
    const measured = dcRatio === null
      ? "manyetik üçlü yok"
      : `|ort|/SD ${String(dcRatio).replace(".", ",")} < ${HEADING_MIN_FIELD_DC}`;
    return {
      ok: false,
      // Yokluk ARIZA gibi yazılmaz: bu akışta pusula kanalı yoktur ve harita
      // cihazın kendi çerçevesinde kurulur. Ölçülen oran yine yazılır.
      reason: `${HEADING_DEVICE_FRAME_NOTE} (${measured})`,
      ...base,
      deviceFrame: true,
    };
  }
  if (!gates.gravity) {
    const measured = gravityCv === null
      ? "ivmeölçer üçlüsü yok"
      : `|g| CV %${Math.round(gravityCv * 1000) / 10} > %${HEADING_MAX_GRAVITY_CV * 100}`;
    return { ok: false, reason: `yerçekimi referansı geçersiz (${measured})`, ...base, deviceFrame: false };
  }
  // Kanıt tamam: son örneğin başı raporlanır (açı YENİDEN hesaplanmaz).
  const deg = headings[headings.length - 1];
  return { ok: true, reason: null, deg, ...base, deg };
}

/**
 * CANLI ok modeli — `headingEvidence` kararını çizim diline çevirir.
 *
 * Dönen nesne `liveScene`/`livePlanMap`in `facing` sözleşmesidir: `ok` false ise
 * ne 3B iğne ne 2B ok çizilir, ikisi de AYNI `reason`ı yazar.
 *
 * @param {Array<{acc?:number[]|null, mag?:number[]|null}>|null} samples
 * @param {{referenceM?:number|null}} [options]
 * @returns {{ok:boolean, reason:string|null, deg:number|null,
 *   direction:number[]|null, label:string|null, lengthM:number|null,
 *   spreadDeg:number|null, dcRatio:number|null, gravityCv:number|null}}
 */
export function headingIndicator(samples, options = {}) {
  const referenceM = options && typeof options === "object" ? options.referenceM : null;
  const lengthM = displayLength(referenceM);
  const evidence = headingEvidence(samples);
  if (!evidence.ok) {
    return {
      ok: false,
      reason: evidence.reason,
      deg: null,
      direction: null,
      label: null,
      lengthM,
      spreadDeg: evidence.spreadDeg,
      dcRatio: evidence.dcRatio,
      gravityCv: evidence.gravityCv,
      // true: bu akışta pusula kanalı YOK — harita cihaz çerçevesinde.
      deviceFrame: evidence.deviceFrame === true,
    };
  }
  const rad = (evidence.deg * Math.PI) / 180;
  return {
    ok: true,
    reason: null,
    deviceFrame: false,
    deg: evidence.deg,
    // Harita düzlemi: 0° = +x (sağ/D), 90° = +y (aşağı/G) — cetvelle aynı dil.
    direction: [Math.cos(rad), 0, Math.sin(rad)],
    label: `${Math.round(evidence.deg)}° · ${HEADING_FRAME_NOTE}`,
    lengthM,
    spreadDeg: evidence.spreadDeg,
    dcRatio: evidence.dcRatio,
    gravityCv: evidence.gravityCv,
  };
}
