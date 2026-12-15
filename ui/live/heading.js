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

/**
 * Baş örneği halkasının boyu (satır). `HEADING_MIN_SAMPLES` KAPI eşiğidir; bu
 * sayı canlı akışta tutulan pencere: kapı 12 örnekle karar verir, halka
 * titremeyi yumuşatmak için birkaç katını saklar (ikinci bir eşik değildir).
 */
export const HEADING_SAMPLE_LIMIT = 40;

/**
 * BÜYÜK AÇI SIÇRAMASI — ardışık örnek başları bu kadar dönerse halka SIFIRLANIR.
 *
 * Neden: pencere 40 örnektir ve karışık pencere `field` kapısından (DC/SD) düşer;
 * cihaz 53°→233° döndüğünde iğne, pencere tamamen boşalana kadar (40 örnek)
 * eski açıda kalıyordu (ölçüldü: 29,7 s). Sıçrama ölçülürse pencere atılır ve
 * kanıt yalnız YENİ yönde birikir — 40 değil, `HEADING_JUMP_MIN_SAMPLES` örnek.
 */
export const HEADING_JUMP_DEG = 60;

/**
 * Sıçrama sonrası hızlı kanıt eşiği (örnek). ALAN/YERÇEKİMİ kapıları DEĞİŞMEZ:
 * DC/SD ≥ 3 ve |g| CV ≤ %15 aynen koşar; yalnız ÖRNEK SAYISI düşer, çünkü
 * pencere artık tek yönlüdür (karışık pencere yok). 12 örnek 4 Hz'lik köprü
 * yolunda 4,8 s, 10 Hz'lik cihaz yolunda 1,2 s sürüyordu; sıçramadan sonra
 * 6 örnek köprüde ~1,5 s, cihazda ~0,6 s.
 */
export const HEADING_JUMP_MIN_SAMPLES = 6;

/**
 * İki baş arasındaki en kısa açı farkı (0..180). Ölçüm yoksa `null` —
 * "0° döndü" DENMEZ (`Number(null) === 0` tuzağı).
 *
 * @param {number|null} previous
 * @param {number|null} next
 * @returns {number|null}
 */
export function headingStepDeg(previous, next) {
  const a = num(previous);
  const b = num(next);
  if (a === null || b === null) return null;
  const diff = Math.abs(((b - a) % 360 + 540) % 360 - 180);
  return Math.round(diff * 10) / 10;
}

/**
 * 12 kanallı HAM satırdan baş örneği: #1–#3 ivme (yerçekimi), #7–#9 pusula.
 *
 * Sıra BELGELENMİŞ akış sırasıdır (`ui/device/channelRoles.js` →
 * `MONITOR_ROLE_PRESET`; AGENTS: "#1–#3 ivme · #7–#9 yön"). Bu sıra
 * değişirse örnek ÜRETİLMEZ (`null`) — yanlış sütunu pusula sayıp uydurma
 * baş yazmak yerine kapı "örnek yetmiyor" der.
 *
 * @param {Array<number>|null} row — en az 9 sayısal alan
 * @returns {{acc:number[], mag:number[]}|null}
 */
export function headingSampleFromRow(row) {
  const list = Array.isArray(row) ? row : [];
  if (list.length < 9) return null;
  const acc = vec3([list[0], list[1], list[2]]);
  const mag = vec3([list[6], list[7], list[8]]);
  if (!acc || !mag) return null;
  return { acc, mag };
}

/**
 * TEK EKSEN SABİTİ — cihazın GÖSTERİM YÖNÜ hangi ekseni?
 *
 * Prob/pusula ölçümü cihazın +x eksenine göre bir açı verir. Cihazın İŞARET
 * ETTİĞİ eksen +y'dir (operatörün baktığı yön; sabit tutuşlu gerçek
 * kayıtlarda ivmeölçerin eğim azimutu `α = atan2(acc_y, acc_x)` 89,0–92,0° —
 * yani sensör ucu +y'ye yatıyor). Bu yüzden ekran/ok/radar açısı = pusula
 * açısı + 90°. Değer TEK yerde; başka bir modülde ikinci bir montaj ofseti
 * yazma.
 */
export const HEADING_DEVICE_AXIS_DEG = 90;

/** Etiket çerçevesi — açı cihazın kendi yönüdür, mutlak kerteriz iddiası yok. */
export const HEADING_FRAME_NOTE = "cihaz yönü · manyetik referans";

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
 * Eğim telafili baş — TEK KURAL (canlı baş · pusula başı · radar aynı işaret).
 *
 * Yerçekimi yatay düzlemi kurar, manyetik üçlü o düzlemde yön verir. **Kuzey
 * iddiası yok** — dönen açı cihazın kendi çerçevesindedir.
 *
 * Kural: `acc` üçlüsü kayıtta YERÇEKİMİNİ (aşağı yönü) verir — ölçüldü
 * (`0.4.532`: sensör aşağı → `acc = [0,0,1]`; 0.4.802 kayıtlarında düz tutuş
 * `#3 ≈ +g`). Modele giren `u` bunun TERSİDİR (yukarı). `xh` cihazın +x
 * ekseninin yatay izdüşümü, `yh = u × xh` (sağ el); baş =
 * `atan2(mag·yh, mag·xh)`, 0° = +x, 0..360. İvme "yukarı" sayılırsa pusula
 * aynalanır: ψ=30° cihaz 330° okunur (kinematik tablo, `0.4.803`). Bu, haritanın kendi açı diliyle
 * (0° = sağ/D) aynıdır. **Bu formül tek yerde durur**: `ui/device/magneticPosition`
 * (pusula başı) ve `ui/live/heading` (canlı baş) AYNI işareti okumak zorunda —
 * ters işaret `reports/canli-sinyal/yon-tersligi.md`'de ölçülen "obje ters
 * tarafta" hatasının kaynağıydı.
 *
 * @param {{acc:number[]|null, mag:number[]|null}} sample
 * @returns {{deg:number|null, horizontalShare:number|null, reason:string}}
 *   `deg`: 0..360 (ondalık 1) ya da ölçülemiyorsa `null`; `horizontalShare`:
 *   yatay manyetik bileşenin toplama oranı (tanı; kapı çağıranda)
 */
export function tiltCompensatedHeadingModel(sample) {
  const fail = (reason, horizontalShare = null) => ({ deg: null, horizontalShare, reason });
  const acc = vec3(sample?.acc);
  const mag = vec3(sample?.mag);
  if (!acc || !mag) return fail("ivme/manyetik üçlüsü eksik ya da sayı değil");
  const g = norm(acc);
  if (!(g > 0)) return fail("yerçekimi büyüklüğü sıfır");
  // YUKARI = ölçülen yerçekiminin tersi (kayıt AŞAĞI yönünü verir).
  const u = [-acc[0] / g, -acc[1] / g, -acc[2] / g];
  // +x ekseninin yatay izdüşümü (yerçekimine dik bileşen).
  const axis = [1, 0, 0];
  const along = dot(axis, u);
  const xhRaw = [axis[0] - along * u[0], axis[1] - along * u[1], axis[2] - along * u[2]];
  const xhLen = norm(xhRaw);
  if (!(xhLen > 1e-9)) return fail("yerçekimi +x'e paralel — yatay düzlem tanımsız"); // düzlem tanımsız
  const xh = xhRaw.map((v) => v / xhLen);
  const yh = [
    u[1] * xh[2] - u[2] * xh[1],
    u[2] * xh[0] - u[0] * xh[2],
    u[0] * xh[1] - u[1] * xh[0],
  ];
  const magLength = norm(mag);
  const mh = [mag[0] - dot(mag, u) * u[0], mag[1] - dot(mag, u) * u[1], mag[2] - dot(mag, u) * u[2]];
  const mhLen = norm(mh);
  const share = magLength > 0 ? mhLen / magLength : null;
  if (!(mhLen > 0)) return fail("manyetik vektör yerçekimine paralel", share); // yatay bileşen yok
  const deg = ((Math.atan2(dot(mh, yh), dot(mh, xh)) * 180) / Math.PI + 360) % 360;
  return { deg: Math.round(deg * 10) / 10, horizontalShare: share, reason: "" };
}

/**
 * ÇİZİM ANAHTARI — ölçülen baş "görünürde ne değiştirir"in TEK imzası.
 *
 * Neden: `runLiveTurn` yalnız NOKTA sayısı/imzası değişince yüzeyi yeniden
 * çiziyordu. Cihaz durup yönünü değiştirdiğinde noktalar birebir aynı kalıyor,
 * yani iğne bir sonraki içerik değişimine kadar ESKİ açıda donuyordu (ölçüldü:
 * iğne 53°, gerçek baş 233°). Anahtar aynı kapıda karşılaştırılır: baş
 * değişmediyse çizim YOK (fırtına yok), değiştiyse aynı turda tazelenir.
 *
 * Anahtar yalnız KARAR alanlarından kurulur (`ok` · ölçülen açı · kapı sebebi);
 * ok uzunluğu/etiket çerçevesi turda değişmez.
 *
 * @param {{ok?:boolean, deg?:number|null, reason?:string|null}|null} facing
 * @returns {string} — `none` (ölçüm yok) · `ok:<açı>` · `no:<sebep>`
 */
export function headingDrawKey(facing) {
  if (!facing || typeof facing !== "object") return "none";
  // DIKKAT: `Number(null) === 0` — ölçü yokken 0° anahtarı üretilmemeli.
  const raw = facing.deg;
  const deg = raw === null || raw === undefined || raw === "" ? Number.NaN : Number(raw);
  if (facing.ok === true && Number.isFinite(deg)) return `ok:${deg.toFixed(1)}`;
  return `no:${String(facing.reason ?? "")}`;
}

/**
 * Eğim telafili baş (sayı) — `tiltCompensatedHeadingModel`in kısa yüzü.
 *
 * @param {{acc:number[]|null, mag:number[]|null}} sample
 * @returns {number|null} derece ya da ölçülemiyorsa `null`
 */
export function tiltCompensatedHeading(sample) {
  return tiltCompensatedHeadingModel(sample).deg;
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

/** Etkin örnek eşiği: verilen sayı geçerliyse o, değilse üretim varsayılanı. */
function effectiveMinSamples(value) {
  const n = num(value);
  if (n === null || n < 1) return HEADING_MIN_SAMPLES;
  return Math.floor(n);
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
 * @param {{minSamples?:number|null}} [options] — sıçrama sonrası hızlı kanıt
 *   (`HEADING_JUMP_MIN_SAMPLES`); verilmezse `HEADING_MIN_SAMPLES`.
 * @returns {{ok:boolean, reason:string|null, deg:number|null, spreadDeg:number|null,
 *   dcRatio:number|null, gravityCv:number|null, points:number, minSamples:number,
 *   gates:{field:boolean, gravity:boolean, stable:boolean}}}
 */
export function headingEvidence(samples, options = {}) {
  const list = Array.isArray(samples) ? samples : [];
  const minSamples = effectiveMinSamples(options?.minSamples);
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
    field: list.length >= minSamples && dcRatio !== null && dcRatio >= HEADING_MIN_FIELD_DC,
    gravity: gravityCv !== null && accMean !== null && norm(accMean) > 0 && gravityCv <= HEADING_MAX_GRAVITY_CV,
  };
  const base = {
    deg: null,
    spreadDeg,
    dcRatio,
    gravityCv,
    points: list.length,
    minSamples,
    gates,
    deviceFrame: false,
  };
  if (list.length < minSamples) {
    return {
      ok: false,
      reason: `kanıt için örnek yetmiyor (${list.length} < ${minSamples})`,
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
  const minSamples = options && typeof options === "object" ? options.minSamples : null;
  const lengthM = displayLength(referenceM);
  const evidence = headingEvidence(samples, { minSamples });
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
  // CİHAZ YÖNÜ = pusula açısı + işaret ettiği eksen (TEK sabit).
  const shownDeg = (((evidence.deg + HEADING_DEVICE_AXIS_DEG) % 360) + 360) % 360;
  const rad = (shownDeg * Math.PI) / 180;
  return {
    ok: true,
    reason: null,
    deviceFrame: false,
    deg: shownDeg,
    // Pusula açısı (ham) — sıçrama/kanıt karşılaştırmaları bunu okur.
    compassDeg: evidence.deg,
    // Harita düzlemi: 0° = +x (sağ/D), 90° = +y (aşağı/G) — cetvelle aynı dil.
    direction: [Math.cos(rad), 0, Math.sin(rad)],
    label: `${Math.round(shownDeg)}° · ${HEADING_FRAME_NOTE}`,
    lengthM,
    spreadDeg: evidence.spreadDeg,
    dcRatio: evidence.dcRatio,
    gravityCv: evidence.gravityCv,
  };
}

/**
 * ELLE CİHAZ YÖNÜ — operatörün verdiği açı (DOĞRULANMADI).
 *
 * Neden: pusula kanalı suskun/bayatken ya da cihazda pusula yokken operatör
 * cihazın baktığı yönü bilir. Bu açı ÇİZİM içindir, ÖLÇÜM DEĞİLDİR: kayıt
 * kanıtına (`cues.headings.measuredDeg`) ve yönlendirme cümlesine girmez;
 * etiketi de "doğrulanmadı" der. `headingIndicator` çıktısının şeklini taşır
 * (3B iğne ve 2B ok aynı sözleşmeyi okur).
 *
 * @param {number|string|null} deg — 0..360 (dışı normalize edilir)
 * @param {{referenceM?:number|null}} [options]
 * @returns {{ok:true, manual:true, deg:number, direction:number[],
 *   label:string, lengthM:number|null, reason:null}|null}
 */
export function manualDeviceFacing(deg, options = {}) {
  if (deg === null || deg === undefined || deg === "") return null;
  const value = Number(deg);
  if (!Number.isFinite(value)) return null;
  const shown = ((value % 360) + 360) % 360;
  const rad = (shown * Math.PI) / 180;
  const referenceM = options && typeof options === "object" ? options.referenceM : null;
  return {
    ok: true,
    reason: null,
    deviceFrame: false,
    manual: true,
    deg: shown,
    compassDeg: null,
    direction: [Math.cos(rad), 0, Math.sin(rad)],
    label: `${Math.round(shown)}° · elle girildi — doğrulanmadı`,
    lengthM: displayLength(referenceM),
    spreadDeg: null,
    dcRatio: null,
    gravityCv: null,
  };
}

/**
 * BAŞ HALKASI — TEK akış durumu (panel · sonda · test aynı kuralı koşar).
 *
 * Panel bu mantığı kendi içinde tutuyordu; kayıt sondası da aynı davranışı
 * (sıçramada pencereyi at, hızlı kanıt eşiği, 40 örnek tavanı, son ölçülebilir
 * açı referansı) koşmak zorunda olduğu için buraya taşındı — ikinci bir kopya
 * yazma.
 */
export function createHeadingTracker() {
  return { samples: [], lastDeg: null, jump: false };
}

/**
 * Bir örneği halkaya verir ve güncel kararı döner.
 *
 * @param {{samples:Array, lastDeg:number|null, jump:boolean}} tracker
 * @param {{acc:number[], mag:number[]}|null} sample — `headingSampleFromRow`
 * @param {{referenceM?:number|null}} [options]
 * @returns {{facing:object|null, jumped:boolean, minSamples:number}}
 */
export function headingTrackerFeed(tracker, sample, { referenceM = null } = {}) {
  const state = tracker && typeof tracker === "object" ? tracker : null;
  if (!state) return { facing: null, jumped: false, minSamples: HEADING_MIN_SAMPLES };
  const samples = Array.isArray(state.samples) ? state.samples : (state.samples = []);
  if (!sample || typeof sample !== "object") {
    return { facing: null, jumped: false, minSamples: HEADING_MIN_SAMPLES };
  }
  // BÜYÜK AÇI SIÇRAMASI → PENCEREYİ AT: karışık pencere alan kapısından düşer.
  // Yalnız KARAR verebilen halkadan sıfırlanır — gürültülü kanalda her satırda
  // sıfırlanıp sayaç hiç dolmasın diye; sıçramadan sonra hızlı kanıt eşiği.
  const visible = state.jump ? HEADING_JUMP_MIN_SAMPLES : HEADING_MIN_SAMPLES;
  // Karşılaştırma SON ÖLÇÜLEBİLİR başla yapılır: pusula kanalı bir süre
  // susarsa (alan 0) aradaki örneklerde açı YOKTUR ve sıçrama gizlenirdi.
  const currentDeg = tiltCompensatedHeading(sample);
  const step = headingStepDeg(state.lastDeg, currentDeg);
  let jumped = false;
  if (samples.length >= visible && step !== null && step > HEADING_JUMP_DEG) {
    samples.length = 0;
    state.jump = true;
    jumped = true;
  } else if (samples.length >= HEADING_MIN_SAMPLES) {
    state.jump = false;
  }
  samples.push(sample);
  if (samples.length > HEADING_SAMPLE_LIMIT) samples.splice(0, samples.length - HEADING_SAMPLE_LIMIT);
  if (currentDeg !== null) state.lastDeg = currentDeg;
  const minSamples = state.jump ? HEADING_JUMP_MIN_SAMPLES : HEADING_MIN_SAMPLES;
  return { facing: headingIndicator(samples, { referenceM, minSamples }), jumped, minSamples };
}
