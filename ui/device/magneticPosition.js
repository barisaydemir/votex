/**
 * magneticPosition.js — YALNIZ KONUM ÜRETEN AYRI MODÜL (manyetik baş + adım).
 *
 * Neden ayrı: `positionLocator` kalibre edilmiş X/Y sayacına bağlıdır; bu cihazın
 * 12 kanalında öyle bir sayaç yok. Ölçülen imza şudur (gerçek kayıtlar):
 *
 *   #1–#3  ivme · |a| ≈ 1 050, CV %0,2–2,2        → yerçekimi + adım darbesi
 *   #4–#6  manyetik ANOMALİ · |B| 9–416, 5× zirve → metal arama hattı (pusula DEĞİL)
 *   #7–#9  manyetometre · |B| 233–276, CV %0,3–9  → sabit büyüklüklü YÖN vektörü
 *
 * Kuzey bu yüzden `#7–#9`dan okunur. Eski baş kapısı `#4–#6`ya baktığı için
 * "pusula alanı yok" diyordu; yanlış üçlü. Bu modül `#7–#9`u yerçekimiyle eğim
 * telafisinden geçirir, yürüyüş adımlarını `#1–#3` büyüklüğünden sayar ve her
 * adımı o anki başla ilerletir:
 *
 *   x (doğu)  += adım × sin(baş)
 *   y (kuzey) += adım × cos(baş)
 *
 * DÜRÜST SINIRLAR:
 *  - Manyetometre tek başına KONUM vermez; yön (bearing) verir. Konum, adım
 *    algılandığında ve adım boyu kabul edildiğinde oluşur.
 *  - Sonuç GÖRELİdir: başlangıç (0,0), mutlak harita çıpası yoktur. Haritaya
 *    uygularken çerçeve merkezine çapalanır ve künye bunu söyler.
 *  - Adım boyu ölçülmediyse 0,65 m VARSAYIMDIR; `assumedStepLength:true` taşınır.
 *  - Anomali (`#4–#6`) başa karıştırılmaz; demir/metal yakınında baş `#7–#9`dan
 *    okunmaya devam eder (sabit büyüklük bunu destekler).
 *  - Baş, cihazın +X ekseninin manyetik kuzeye göre yönüdür; montaj işareti
 *    veriyle kalibre edilmediği için işaret varsayılandır (`headingSign:1`).
 *  - KALİBRASYON TEK GİRİŞTEN geçer (`createPositionCalibration`): gerçek çıpa
 *    + ölçülmüş adım boyu birlikte verilirse mutlak x/y; yoksa göreli iz.
 *  - Belirsizlik bir MODELDİR (adım/yön hatası birikimi), ölçüm değildir;
 *    künye "belirsizlik ±" olarak yazar ve durum `kalibrasyonsuz` der.
 *  - Dikey kanal (barometre/IMU z) yoktur → çıktı 2B'dir, `verticalAvailable:false`.
 */

// BAŞ KURALI TEK YERDE: açı/işaret/çerçeve `ui/live/heading.js`te. Pusula başı
// aynı formülü okur (ters işaret `yon-tersligi.md`'de ölçülen hataydı).
import { HEADING_DEVICE_AXIS_DEG, tiltCompensatedHeadingModel } from "../live/heading.js";

/** İvme üçlüsü (0 tabanlı sütunlar). */
export const MAG_ACCEL_SLOTS = Object.freeze([0, 1, 2]);
/** Manyetometre üçlüsü — anomali #4–#6 DEĞİL. */
export const MAG_FIELD_SLOTS = Object.freeze([6, 7, 8]);

/** Varsayılan adım boyu (m) — ölçülmediyse varsayım olarak işaretlenir. */
export const MAG_DEFAULT_STEP_M = 0.65;
/** Adım darbesi eşiği (ivme birimi; |a| ≈ 1 050 iken 35 ≈ %3,3). */
export const MAG_STEP_THRESHOLD = 35;
/** İki adım arası en az örnek (8 örnek ≈ 0,3 s @ 25 Hz). */
export const MAG_MIN_STEP_GAP = 8;
/** Yerçekimi taban çizgisi penceresi (örnek). */
export const MAG_BASELINE_SAMPLES = 50;
/** Baş yumuşatma katsayısı (0..1; küçük = daha yumuşak). */
export const MAG_HEADING_ALPHA = 0.25;
/** Konum için gereken en az geçerli satır. */
export const MAG_MIN_ROWS = 30;
/** Yatay manyetik bileşenin toplam alana oranı bunun altındaysa baş yok. */
export const MAG_MIN_HORIZONTAL_SHARE = 0.08;

/** Konum kalibrasyon durumları — arayüz/künye bu üç sözcüğü kullanır. */
export const POSITION_STATUS = Object.freeze({
  CALIBRATED: "calibrated",
  UNCALIBRATED: "uncalibrated",
  INSUFFICIENT: "insufficient",
});

/** KALİBRASYONSUZ varsayılan adım boyu hatası (yolun yüzdesi). */
export const POS_ASSUMED_STEP_ERROR_RATIO = 0.2;
/** KALİBRASYONSUZ baş drifti (derece) — sabit yön sapması. */
export const POS_ASSUMED_HEADING_ERROR_DEG = 10;
/** Kalibreli varsayılan adım hatası (kalibrasyon girdisi vermezse). */
export const POS_CALIBRATED_STEP_ERROR_RATIO = 0.02;
/** Kalibreli varsayılan baş hatası (kalibrasyon girdisi vermezse). */
export const POS_CALIBRATED_HEADING_ERROR_DEG = 1.5;
/** Adım başına RASTGELE yön hatası (derece) — kalibrasyonsuz model. */
export const POS_HEADING_RANDOM_DEG = 3;
/** Adım başına rastgele yön hatası — kalibreli model. */
export const POS_HEADING_RANDOM_CALIBRATED_DEG = 1;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const finite = (v) => typeof v === "number" && Number.isFinite(v);
/** Boş değeri 0 sayma: `Number(null) === 0` kalibrasyon hatasını sıfırlardı. */
const optionalNumber = (value) => (
  value === null || value === undefined || value === "" ? null : Number(value)
);
const norm3 = (v) => Math.hypot(v[0], v[1], v[2]);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * TEK KALİBRASYON GİRİŞİ — gerçek çıpa/ölçülmüş adım verildiğinde buradan geçer.
 *
 * Mutlak konum ancak iki şey birlikte bilinirse üretilir:
 *   1. başlangıç çıpası (`originM.x`, `originM.y`),
 *   2. ölçülmüş adım boyu (`stepLengthM > 0`).
 * Yalnız biri varsa iz GÖRELİ kalır ve durum `uncalibrated` olur; varsayılan
 * adım/çıpa uydurulmaz. `headingOffsetDeg` montaj yönü, `headingSign` eksen
 * işaretidir (varsayılan 0 / +1 — bunlar da kalibrasyonun parçasıdır).
 *
 * @param {{originM?:{x:number,y:number}|null, stepLengthM?:number|null,
 *   headingOffsetDeg?:number, headingSign?:number}} [input]
 */
export function createPositionCalibration({
  originM = null,
  stepLengthM = null,
  headingOffsetDeg = 0,
  headingSign = 1,
  stepLengthErrorRatio = null,
  headingErrorDeg = null,
} = {}) {
  const ox = Number(originM?.x);
  const oy = Number(originM?.y);
  const hasOrigin = Number.isFinite(ox) && Number.isFinite(oy);
  const length = Number(stepLengthM);
  const hasLength = Number.isFinite(length) && length > 0;
  const offset = Number(headingOffsetDeg);
  const reasons = [];
  if (!hasOrigin) reasons.push("mutlak çıpa (originM) yok");
  if (!hasLength) reasons.push("ölçülmüş adım boyu yok");
  const calibrated = hasOrigin && hasLength;
  const ratioValue = optionalNumber(stepLengthErrorRatio);
  const headingValue = optionalNumber(headingErrorDeg);
  const ratioGiven = Number.isFinite(ratioValue) && ratioValue >= 0;
  const headingGiven = Number.isFinite(headingValue) && headingValue >= 0;
  return {
    calibrated,
    status: calibrated ? POSITION_STATUS.CALIBRATED : POSITION_STATUS.UNCALIBRATED,
    originM: hasOrigin ? { x: ox, y: oy } : null,
    stepLengthM: hasLength ? length : MAG_DEFAULT_STEP_M,
    stepLengthSource: hasLength ? "measured" : "default",
    headingOffsetDeg: Number.isFinite(offset) ? offset : 0,
    headingSign: headingSign < 0 ? -1 : 1,
    // Kalibrasyon girdisindeki GERÇEK hata payı; verilmezse kalibreli/kalibrasyonsuz
    // için ayrı varsayılanlar kullanılır (ikisi aynı sayıyı paylaşmaz).
    stepLengthErrorRatio: ratioGiven
      ? ratioValue
      : calibrated
        ? POS_CALIBRATED_STEP_ERROR_RATIO
        : POS_ASSUMED_STEP_ERROR_RATIO,
    headingErrorDeg: headingGiven
      ? headingValue
      : calibrated
        ? POS_CALIBRATED_HEADING_ERROR_DEG
        : POS_ASSUMED_HEADING_ERROR_DEG,
    errorSource: ratioGiven || headingGiven ? "calibration" : "default",
    reasons,
  };
}

/**
 * Birikimli konum belirsizliği (m) — ölçüm değil, açıkça işaretli MODEL.
 *
 * Rastgele yürüyüş: adım boyu hatası + adım başına yön hatası √adım ile
 * büyür; ölçek hatası yolun %1'i kadar eklenir. Kalibrasyon yoksa bu sayı
 * "kesinlik" değildir; arayüz "belirsizlik ±" olarak yazar.
 */
export function positionUncertainty({
  steps = 0,
  stepLengthM = MAG_DEFAULT_STEP_M,
  pathM = 0,
  stepLengthErrorRatio = POS_ASSUMED_STEP_ERROR_RATIO,
  headingErrorDeg = POS_ASSUMED_HEADING_ERROR_DEG,
  headingRandomDeg = POS_HEADING_RANDOM_DEG,
} = {}) {
  const n = Math.max(0, Math.floor(Number(steps) || 0));
  const length = Number(stepLengthM) > 0 ? Number(stepLengthM) : MAG_DEFAULT_STEP_M;
  const path = Math.max(0, Number(pathM) || 0);
  const ratioInput = optionalNumber(stepLengthErrorRatio);
  const headingInput = optionalNumber(headingErrorDeg);
  const randomInput = optionalNumber(headingRandomDeg);
  const ratio = ratioInput !== null && Number.isFinite(ratioInput) && ratioInput >= 0
    ? ratioInput
    : POS_ASSUMED_STEP_ERROR_RATIO;
  const heading = headingInput !== null && Number.isFinite(headingInput) && headingInput >= 0
    ? headingInput
    : POS_ASSUMED_HEADING_ERROR_DEG;
  const randomHeading = randomInput !== null && Number.isFinite(randomInput) && randomInput >= 0
    ? randomInput
    : POS_HEADING_RANDOM_DEG;
  // Adım boyu hatası SİSTEMATİKTİR: yol kadar büyür (√adım değil).
  const stepM = path * ratio;
  // Sabit baş sapması yolu yanlara kaydırır: yol × sin(drift).
  const headingM = path * Math.sin((heading * Math.PI) / 180);
  // Adım başına rastgele yön hatası √adım ile büyür.
  const randomM = Math.sqrt(n) * length * Math.sin((randomHeading * Math.PI) / 180);
  const totalM = Math.hypot(stepM, headingM, randomM);
  const round = (v) => Number(v.toFixed(3));
  return {
    totalM: round(totalM),
    stepM: round(stepM),
    headingM: round(headingM),
    randomM: round(randomM),
    stepLengthErrorRatio: ratio,
    headingErrorDeg: heading,
    headingRandomDeg: randomHeading,
    steps: n,
    pathM: round(path),
  };
}

/** Radyanı dereceye (0..360). */
export function radToDeg(rad) {
  if (!finite(rad)) return null;
  return ((rad * 180) / Math.PI + 360) % 360;
}

/** Dereceyi radyana. */
export function degToRad(deg) {
  return (Number(deg) * Math.PI) / 180;
}

/**
 * Eğim telafili manyetik baş — PUSULA BAŞI.
 *
 * Hesap YENİDEN YAZILMAZ: açı/işaret/çerçeve kuralı TEK yerde,
 * `ui/live/heading.js` → `tiltCompensatedHeadingModel`de durur. Canlı baş, 3B
 * iğne, 2B ok ve bu pusula başı AYNI işareti okumak zorunda — ters işaret
 * `reports/canli-sinyal/yon-tersligi.md`'de ölçülen "obje ters tarafta"
 * hatasının kaynağıydı (aynı girdi iki modülde 53° ↔ 307° çıkıyordu).
 *
 * Fark yalnız ÇAĞIRANIN kapısıdır: burada yatay manyetik pay
 * (`MAG_MIN_HORIZONTAL_SHARE`) ve montaj işareti (`headingSign`) uygulanır.
 *
 * @param {number[]} accel — [ax, ay, az] (ivmeölçer specific force)
 * @param {number[]} magnetic — [mx, my, mz]
 * @param {{headingSign?:number}} [options]
 * @returns {{ok:boolean, headingRad:number|null, headingDeg:number|null,
 *   horizontalShare:number|null, reason:string}}
 */
export function tiltCompensatedHeading(accel, magnetic, { headingSign = 1 } = {}) {
  const out = (reason, extra = {}) => ({
    ok: false,
    headingRad: null,
    headingDeg: null,
    horizontalShare: null,
    reason,
    ...extra,
  });
  if (!Array.isArray(accel) || !Array.isArray(magnetic) || accel.length < 3 || magnetic.length < 3) {
    return out("ivme/manyetik üçlüsü eksik");
  }
  if (![...accel, ...magnetic].every(finite)) return out("ivme/manyetik sayı değil");
  if (!(norm3([magnetic[0], magnetic[1], magnetic[2]]) > 0)) return out("manyetik alan büyüklüğü sıfır");
  const model = tiltCompensatedHeadingModel({ acc: accel, mag: magnetic });
  if (model.deg === null) return out(model.reason || "baş okunamadı", { horizontalShare: model.horizontalShare });
  const share = model.horizontalShare;
  if (!(Number(share) >= MAG_MIN_HORIZONTAL_SHARE)) {
    return out("manyetik alan neredeyse düşey — baş okunamaz", { horizontalShare: share });
  }
  // Montaj işareti: ölçülen başı saat yönünde çevirir (varsayılan +1).
  // 0.4.803: model HAM açıyı (cihaz +x'in azimutu) verir; yürüyüş/baş yönü
  // gösterim eksenidir (+y) → tek sabit `HEADING_DEVICE_AXIS_DEG` eklenir.
  const deg = (((model.deg * Math.sign(headingSign || 1)) + HEADING_DEVICE_AXIS_DEG) % 360 + 360) % 360;
  const headingRad = (deg * Math.PI) / 180;
  return {
    ok: true,
    headingRad,
    headingDeg: radToDeg(headingRad),
    horizontalShare: share,
    reason: "",
  };
}

/** Dairesel fark (-π..π). */
function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Dairesel EMA. */
function smoothAngle(previous, next, alpha) {
  if (!finite(previous)) return next;
  return previous + angleDelta(next, previous) * clamp(alpha, 0, 1);
}

/**
 * CANLI konum izleyici — her satırda baş + adım.
 *
 * @param {{stepLengthM?:number, stepThreshold?:number, minStepGap?:number,
 *   baselineSamples?:number, headingAlpha?:number, headingSign?:number,
 *   maxPoints?:number}} [options]
 */
export function createMagneticPositionTracker(options = {}) {
  // Zaten çözülmüş kalibrasyon nesnesi AYNEN kullanılır: yeniden normalize
  // etmek varsayılan adımı (0,65) "ölçülmüş" sayıp kalibre durumunu yanlış
  // açardı (`stepLengthSource` kaybolurdu).
  const calibration = options.calibration?.status
    ? options.calibration
    : createPositionCalibration(options.calibration || {
      stepLengthM: options.stepLengthM,
      headingOffsetDeg: options.headingOffsetDeg,
      headingSign: options.headingSign,
    });
  const stepLengthM = calibration.stepLengthM;
  const stepThreshold = finite(Number(options.stepThreshold))
    ? Math.abs(Number(options.stepThreshold))
    : MAG_STEP_THRESHOLD;
  const minStepGap = Math.max(2, Math.floor(Number(options.minStepGap) || MAG_MIN_STEP_GAP));
  const baselineSamples = Math.max(4, Math.floor(Number(options.baselineSamples) || MAG_BASELINE_SAMPLES));
  const headingAlpha = finite(Number(options.headingAlpha))
    ? clamp(Number(options.headingAlpha), 0.01, 1)
    : MAG_HEADING_ALPHA;
  const headingSign = calibration.headingSign;
  const headingOffsetRad = (calibration.headingOffsetDeg * Math.PI) / 180;
  const maxPoints = Math.max(2, Math.floor(Number(options.maxPoints) || 4000));

  let rows = 0;
  let headingRad = null;
  let headingDeg = null;
  let lastHeadingReason = "";
  let magneticNorm = null;
  let baselineSum = 0;
  const baseline = [];
  let previousDeviation = 0;
  let previousMagnitude = null;
  let lastStepAt = -Infinity;
  let steps = 0;
  let x = calibration.originM?.x ?? 0;
  let y = calibration.originM?.y ?? 0;
  let pathM = 0;
  const points = [{ x, y, step: 0, headingDeg: null }];

  function reset() {
    rows = 0;
    headingRad = null;
    headingDeg = null;
    lastHeadingReason = "";
    magneticNorm = null;
    baselineSum = 0;
    baseline.length = 0;
    previousDeviation = 0;
    previousMagnitude = null;
    lastStepAt = -Infinity;
    steps = 0;
    x = calibration.originM?.x ?? 0;
    y = calibration.originM?.y ?? 0;
    pathM = 0;
    points.length = 0;
    points.push({ x, y, step: 0, headingDeg: null });
  }

  /**
   * Bir ham satırı işle (her satırda nokta kopyalamamak için görüntü DÖNMEZ;
   * tüketici `snapshot()`u kendi temposunda çağırır).
   * @param {number[]} row — en az 9 sayısal alan
   */
  function pushRow(row) {
    if (!Array.isArray(row) || row.length < 9) {
      lastHeadingReason = "satır 9 alandan kısa";
      return;
    }
    const accel = MAG_ACCEL_SLOTS.map((i) => row[i]);
    const magnetic = MAG_FIELD_SLOTS.map((i) => row[i]);
    if (![...accel, ...magnetic].every(finite)) {
      lastHeadingReason = "satırda sayı olmayan alan var";
      return;
    }
    rows += 1;
    const magnitude = norm3(accel);
    magneticNorm = norm3(magnetic);

    // Yerçekimi tabanı: yürüyüş darbesi bu çizgiden yukarı taşar.
    baseline.push(magnitude);
    baselineSum += magnitude;
    if (baseline.length > baselineSamples) baselineSum -= baseline.shift();
    const mean = baselineSum / baseline.length;
    const deviation = magnitude - mean;

    const heading = tiltCompensatedHeading(accel, magnetic, { headingSign });
    if (heading.ok) {
      headingRad = smoothAngle(headingRad, heading.headingRad, headingAlpha);
      headingDeg = radToDeg(headingRad + headingOffsetRad);
      lastHeadingReason = "";
    } else {
      lastHeadingReason = heading.reason;
    }

    // Adım: taban çizgisinin üstünde bir tepe, iki tepe arası yeterli örnek.
    const peaked =
      deviation > stepThreshold &&
      previousDeviation > 0 &&
      deviation <= previousDeviation &&
      rows - 1 - lastStepAt >= minStepGap;
    if (peaked && headingRad !== null) {
      steps += 1;
      lastStepAt = rows - 1;
      const travelHeading = headingRad + headingOffsetRad;
      x += stepLengthM * Math.sin(travelHeading);
      y += stepLengthM * Math.cos(travelHeading);
      pathM += stepLengthM;
      // `row`: izin hangi HAM örnekte doğduğu — oynatma dilimi bu sayıyla
      // kesilir (kare → satır eşlemesi tahmin edilmez).
      points.push({
        x,
        y,
        step: steps,
        row: rows - 1,
        headingDeg: headingDeg === null ? null : Number(headingDeg.toFixed(2)),
      });
      if (points.length > maxPoints) points.shift();
    }
    previousDeviation = deviation;
    previousMagnitude = magnitude;
  }

  function snapshot() {
    const ok = rows >= MAG_MIN_ROWS && steps >= 2 && points.length >= 2;
    const pathMValue = Number(pathM.toFixed(3));
    const uncertainty = positionUncertainty({
      steps,
      stepLengthM,
      pathM: pathMValue,
      stepLengthErrorRatio: calibration.stepLengthErrorRatio,
      headingErrorDeg: calibration.headingErrorDeg,
      headingRandomDeg: calibration.calibrated
        ? POS_HEADING_RANDOM_CALIBRATED_DEG
        : POS_HEADING_RANDOM_DEG,
    });
    const uncertaintyM = uncertainty.totalM;
    return {
      ok,
      rows,
      steps,
      moving: steps >= 2,
      points: points.map((p) => ({ ...p })),
      x,
      y,
      pathM: pathMValue,
      headingDeg: headingDeg === null ? null : Number(headingDeg.toFixed(2)),
      magneticNorm: magneticNorm === null ? null : Number(magneticNorm.toFixed(2)),
      stepLengthM,
      stepLengthSource: calibration.stepLengthSource,
      assumedStepLength: calibration.stepLengthSource !== "measured",
      calibrated: ok && calibration.calibrated,
      calibrationStatus: !ok
        ? POSITION_STATUS.INSUFFICIENT
        : calibration.calibrated
          ? POSITION_STATUS.CALIBRATED
          : POSITION_STATUS.UNCALIBRATED,
      calibration,
      uncertaintyM,
      uncertainty,
      driftPct: pathMValue > 0 ? Number(((uncertaintyM / pathMValue) * 100).toFixed(1)) : null,
      verticalAvailable: false,
      // Ölçek ölçülmüş değilse mutlak koordinat iddiası yoktur: çıpa verilse
      // bile iz GÖRELİ kalır (adım 0,65 m varsayım).
      relative: !calibration.calibrated,
      anchor: calibration.originM,
      reason:
        rows < MAG_MIN_ROWS
          ? `manyetik konum için yeterli satır yok (${rows} < ${MAG_MIN_ROWS})`
          : steps < 2
            ? `adım algılanmadı (${steps}) — manyetik baş var ama yer değiştirme yok`
            : "",
      headingReason: lastHeadingReason,
      previousMagnitude,
    };
  }

  return { pushRow, snapshot, reset };
}

/**
 * Satır dizisinden çevrimdışı konum izi.
 *
 * @param {{rows?:Array<number[]>, names?:string[], stepLengthM?:number,
 *   stepThreshold?:number, minStepGap?:number, headingSign?:number}} input
 */
export function estimateMagneticTrack({ rows = [], names = [], ...options } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (Array.isArray(names) && names.length > 0 && names.length < 9) {
    return {
      ok: false,
      rows: list.length,
      steps: 0,
      points: [],
      reason: `manyetik konum için en az 9 alan gerekir (${names.length} geldi)`,
      relative: true,
      assumedStepLength: true,
    };
  }
  const tracker = createMagneticPositionTracker(options);
  for (const row of list) tracker.pushRow(row);
  return tracker.snapshot();
}

/**
 * Konum izini 2B haritaya uygula — çerçeve merkezine çapalı.
 *
 * Harita y'si AŞAĞI büyür; modül y'si kuzeydir. Bu yüzden `y = merkez − kuzey`.
 * Çapa keyfî bir ekran yerleşimidir, mutlak konum iddiası değildir; künye
 * `magneticPositionNote` bunu söyler.
 *
 * @param {object|null} result — `estimateMagneticTrack` / tracker snapshot
 * @param {{frame?:{widthM:number,lengthM:number}|null, origin?:{x:number,y:number}|null}} [map]
 * @returns {{ok:boolean, points:Array<{x:number,y:number,step:number}>, reason:string}|null}
 */
export function applyMagneticTrackToMap(result, { frame = null, origin = null } = {}) {
  if (!result || result.ok !== true) return null;
  // Statik çıpa çözümü adım izi taşımaz (`points: []`) ama tek konumu vardır:
  // haritada imleç olarak gösterilir. Manyetik izde bu dal kullanılmaz.
  let source = Array.isArray(result.points) ? result.points : [];
  if (source.length === 0) {
    const px = Number(result.position?.x ?? result.x);
    const py = Number(result.position?.y ?? result.y);
    if (!finite(px) || !finite(py)) return null;
    source = [{ x: px, y: py, step: 0 }];
  }
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  const ox = Number(origin?.x);
  const oy = Number(origin?.y);
  if (!(width > 0) || !(length > 0) || !finite(ox) || !finite(oy)) {
    return { ok: false, points: [], reason: "harita çerçevesi yok — konum yerleştirilemedi" };
  }
  const cx = ox + width / 2;
  const cy = oy + length / 2;
  return {
    ok: true,
    points: source.map((p) => ({ x: cx + p.x, y: cy - p.y, step: p.step })),
    reason: "",
  };
}

/** Tek satır künye — panel kendi cümlesini kurmaz. */
export function magneticPositionNote(result) {
  if (!result || typeof result !== "object") return "manyetik konum ölçülmedi";
  if (result.ok !== true) {
    // CANLI rapor `localization.unknownReason` taşır; panel kendi cümlesini
    // kurmaz, gerekçeyi oradan (yoksa eski alandan) okur.
    const reason = result.localization?.unknownReason || result.reason || "ölçüm yetersiz";
    return `manyetik konum yok — veri yetersiz: ${reason}`;
  }
  const distance = Number(result.pathM);
  const heading = Number(result.headingDeg);
  const length = Number(result.stepLengthM);
  // Belirsizlik İKİNCİ KEZ hesaplanmaz: izleyici (tam iz) ve oynatma dilimi
  // kendi `uncertainty` nesnesini üretir; künye yalnız onu biçimler.
  const uncertainty = result.uncertainty;
  // "Son adım" = izin son ölçülen adım numarası; yön aynı satırda `baş`tır.
  const bits = [`manyetik konum (2B): son adım ${result.steps}`];
  // KOORDİNAT: radar sahnesinin sabit merkezine göre (x doğu, y kuzey).
  // Harita çizimi bu noktayı çerçeve merkezine oturtur; künye aynı sayıyı
  // yazar, böylece "hangi konum" sorusu yalnız adım sayısıyla cevapsız kalmaz.
  const px = Number(result.position?.x ?? result.x);
  const py = Number(result.position?.y ?? result.y);
  if (finite(px) && finite(py)) {
    const coord = (value) => Number(value).toFixed(2).replace(".", ",");
    bits.push(`merkezden (${coord(px)}, ${coord(py)}) m`);
  }
  if (Number.isFinite(distance)) bits.push(`${distance.toFixed(1).replace(".", ",")} m`);
  if (Number.isFinite(heading)) bits.push(`baş ${heading.toFixed(0)}°`);
  if (uncertainty && Number.isFinite(Number(uncertainty.totalM))) {
    const drift = Number(result.driftPct);
    const pct = (v) => String(Math.round(Number(v) * 1000) / 10).replace(".", ",");
    const deg = (v) => String(Math.round(Number(v) * 10) / 10).replace(".", ",");
    const m = (v) => Number(v).toFixed(1).replace(".", ",");
    const source = result.calibrationStatus === POSITION_STATUS.CALIBRATED
      ? `adım kalibrasyonu ±%${pct(uncertainty.stepLengthErrorRatio)}`
      : `adım varsayımı ±%${pct(uncertainty.stepLengthErrorRatio)}`;
    bits.push(
      `belirsizlik ±${m(uncertainty.totalM)} m${
        Number.isFinite(drift) ? ` (%${String(drift).replace(".", ",")} yol)` : ""
      } (${source} → ±${m(uncertainty.stepM)} m · baş drifti ±${deg(uncertainty.headingErrorDeg)}° → ±${m(uncertainty.headingM)} m)`,
    );
  }
  bits.push(
    result.calibrationStatus === POSITION_STATUS.CALIBRATED ? "kalibre" : "kalibrasyonsuz",
  );
  if (result.relative !== false) bits.push("göreli");
  bits.push(result.assumedStepLength ? `adım ${length.toFixed(2).replace(".", ",")} m varsayım` : "adım ölçüldü");
  return bits.join(" · ");
}
