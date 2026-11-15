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
 */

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

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const norm3 = (v) => Math.hypot(v[0], v[1], v[2]);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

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
 * Eğim telafili manyetik baş.
 *
 * Yerçekimi VÜCUT çerçevesinde ölçülür (ivme ölçer specific force verir; aşağı
 * yön `-accel`). Manyetik vektörün yerçekimine dik bileşeni yatay alandır.
 * İleri eksen +X'in yatay izdüşümü, doğu ekseni `ileri × aşağı`dır.
 *
 * @param {number[]} accel — [ax, ay, az]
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
  const g = [-accel[0], -accel[1], -accel[2]]; // aşağı
  const gn = norm3(g);
  if (!(gn > 0)) return out("yerçekimi büyüklüğü sıfır");
  const gx = g.map((v) => v / gn);

  const m = [magnetic[0], magnetic[1], magnetic[2]];
  const mn = norm3(m);
  if (!(mn > 0)) return out("manyetik alan büyüklüğü sıfır");
  const along = dot3(m, gx);
  const horizontal = [m[0] - along * gx[0], m[1] - along * gx[1], m[2] - along * gx[2]];
  const hn = norm3(horizontal);
  const share = hn / mn;
  if (!(share >= MAG_MIN_HORIZONTAL_SHARE)) {
    return out("manyetik alan neredeyse düşey — baş okunamaz", { horizontalShare: share });
  }

  // İleri eksen: +X'in yatay izdüşümü; neredeyse düşeyse +Y'ye düş.
  const project = (axis) => {
    const d = dot3(axis, gx);
    return [axis[0] - d * gx[0], axis[1] - d * gx[1], axis[2] - d * gx[2]];
  };
  let forward = project([1, 0, 0]);
  if (norm3(forward) < 0.2) forward = project([0, 1, 0]);
  const fn = norm3(forward);
  if (!(fn > 0)) return out("ileri eksen yatay düzleme indirilemedi");
  const f = forward.map((v) => v / fn);
  const east = cross3(f, gx);
  const en = norm3(east);
  if (!(en > 0)) return out("doğu ekseni kurulamadı");
  const e = east.map((v) => v / en);
  // Baş = ileri eksenin manyetik kuzeye göre yönü (saat yönü +).
  const headingRad = Math.atan2(-dot3(horizontal, e), dot3(horizontal, f)) * Math.sign(headingSign || 1);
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
  const stepLengthM = finite(Number(options.stepLengthM)) && Number(options.stepLengthM) > 0
    ? Number(options.stepLengthM)
    : MAG_DEFAULT_STEP_M;
  const stepThreshold = finite(Number(options.stepThreshold))
    ? Math.abs(Number(options.stepThreshold))
    : MAG_STEP_THRESHOLD;
  const minStepGap = Math.max(2, Math.floor(Number(options.minStepGap) || MAG_MIN_STEP_GAP));
  const baselineSamples = Math.max(4, Math.floor(Number(options.baselineSamples) || MAG_BASELINE_SAMPLES));
  const headingAlpha = finite(Number(options.headingAlpha))
    ? clamp(Number(options.headingAlpha), 0.01, 1)
    : MAG_HEADING_ALPHA;
  const headingSign = Number(options.headingSign) < 0 ? -1 : 1;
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
  let x = 0;
  let y = 0;
  let pathM = 0;
  const points = [{ x: 0, y: 0, step: 0, headingDeg: null }];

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
    x = 0;
    y = 0;
    pathM = 0;
    points.length = 0;
    points.push({ x: 0, y: 0, step: 0, headingDeg: null });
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
      headingDeg = radToDeg(headingRad);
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
      x += stepLengthM * Math.sin(headingRad);
      y += stepLengthM * Math.cos(headingRad);
      pathM += stepLengthM;
      points.push({ x, y, step: steps, headingDeg: headingDeg === null ? null : Number(headingDeg.toFixed(2)) });
      if (points.length > maxPoints) points.shift();
    }
    previousDeviation = deviation;
    previousMagnitude = magnitude;
  }

  function snapshot() {
    return {
      ok: rows >= MAG_MIN_ROWS && steps >= 2 && points.length >= 2,
      rows,
      steps,
      moving: steps >= 2,
      points: points.map((p) => ({ ...p })),
      x,
      y,
      pathM: Number(pathM.toFixed(3)),
      headingDeg: headingDeg === null ? null : Number(headingDeg.toFixed(2)),
      magneticNorm: magneticNorm === null ? null : Number(magneticNorm.toFixed(2)),
      stepLengthM,
      assumedStepLength: !(finite(Number(options.stepLengthM)) && Number(options.stepLengthM) > 0),
      relative: true,
      anchor: null,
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
  if (!result || result.ok !== true || !Array.isArray(result.points) || result.points.length < 2) {
    return null;
  }
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  const ox = Number(origin?.x);
  const oy = Number(origin?.y);
  if (!(width > 0) || !(length > 0) || !finite(ox) || !finite(oy)) {
    return { ok: false, points: [], reason: "harita çerçevesi yok — manyetik iz yerleştirilemedi" };
  }
  const cx = ox + width / 2;
  const cy = oy + length / 2;
  return {
    ok: true,
    points: result.points.map((p) => ({ x: cx + p.x, y: cy - p.y, step: p.step })),
    reason: "",
  };
}

/** Tek satır künye — panel kendi cümlesini kurmaz. */
export function magneticPositionNote(result) {
  if (!result || typeof result !== "object") return "manyetik konum ölçülmedi";
  if (result.ok !== true) return `manyetik konum yok — ${result.reason || "ölçüm yetersiz"}`;
  const distance = Number(result.pathM);
  const heading = Number(result.headingDeg);
  const length = Number(result.stepLengthM);
  const bits = [`manyetik konum: ${result.steps} adım`];
  if (Number.isFinite(distance)) bits.push(`${distance.toFixed(1).replace(".", ",")} m`);
  if (Number.isFinite(heading)) bits.push(`baş ${heading.toFixed(0)}°`);
  bits.push(result.assumedStepLength ? `adım ${length.toFixed(2).replace(".", ",")} m varsayım` : "adım ölçüldü");
  bits.push("göreli");
  return bits.join(" · ");
}
