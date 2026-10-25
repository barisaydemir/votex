/**
 * csvUnits.js — CSV koordinat birimi sözleşmesi (saf, DOM'suz, testli).
 *
 * Neden: koordinatlar yalnız ELIC küre CSV'sinde metreye ölçekleniyordu; ızgara
 * taraması ya da farklı bir dışa aktarım HAM birimde kalıyor, ama dilim raporu
 * ve yapı ölçüleri bunu "m" diye yazıyordu. Gerçek arşivde (16 386 nokta, küre
 * yarıçapı 300 birim) aynı tespitler ham birimde **201 m**, cm→m ölçeğinde
 * **2.01 m** okunuyordu. Bu modül birim KARARINI tek yerde toplar:
 *
 *   - `measured`: ayrıştırıcı ölçülmüş kanıtla (ELIC küre yarıçapı) uyguladı.
 *   - `applied` : operatörün seçtiği birim uygulandı (her CSV biçiminde geçerli).
 *   - `spacing` : kanıt yok; yayılım + nokta adımından ÖNERİ (onay bekler).
 *   - `none`    : öneri de yok — metre iddiası YAPILMAZ ("birim" yazılır).
 *
 * Öneri, ölçüm değildir: metin bunu söyler ve arayüz onay ister. Yayılımdan
 * birim uydurmak yanlış olurdu (300 birimlik bir saha da olabilir, 3 m'lik bir
 * küre de) — bu yüzden `spacing` sonucu `confident: false` taşır.
 */

import { FRAME_MIN_M, FRAME_MAX_M } from "./frameScale.js";

/** Birim → metre çarpanı (tek kaynak). */
export const CSV_UNIT_SCALES = Object.freeze({ m: 1, cm: 0.01, mm: 0.001 });

/** Arayüzde gösterilen birim adları. */
export const CSV_UNIT_LABELS = Object.freeze({
  m: "metre",
  cm: "santimetre",
  mm: "milimetre",
});

/** Öneri için kabul edilen nokta adımı aralığı (metre). */
export const STEP_MIN_M = 0.02;
export const STEP_MAX_M = 25;

/** Örnekleme sınırları — 16k noktalı gerçek veride ölçüm ~10 ms kalır. */
const SAMPLE_POINTS = 400;
const CANDIDATE_POINTS = 4000;

/** Ham birim etiketini normalleştir (bilinmeyen/boş → null). */
export function normaliseCsvUnit(value) {
  const key = String(value ?? "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(CSV_UNIT_SCALES, key) ? key : null;
}

/** Metre çarpanından birim etiketi (0.01 → "cm"); tanınmayan → null. */
export function unitFromScale(scale) {
  const s = Number(scale);
  if (!Number.isFinite(s) || s <= 0) return null;
  for (const [unit, value] of Object.entries(CSV_UNIT_SCALES)) {
    if (Math.abs(value - s) < 1e-9) return unit;
  }
  return null;
}

/** Birim etiketi (yoksa "birim") — panel metinleri tek kaynaktan okur. */
export function csvUnitLabel(csvDataOrUnit) {
  const unit = typeof csvDataOrUnit === "string"
    ? normaliseCsvUnit(csvDataOrUnit)
    : normaliseCsvUnit(csvDataOrUnit?.unit);
  return unit ? CSV_UNIT_LABELS[unit] : "birim";
}

/** Ölçü eki: birim biliniyorsa " m", bilinmiyorsa " birim" (uydurma metre yok). */
export function csvUnitSuffix(csvDataOrUnit) {
  const unit = typeof csvDataOrUnit === "string"
    ? normaliseCsvUnit(csvDataOrUnit)
    : normaliseCsvUnit(csvDataOrUnit?.unit);
  return unit ? " m" : " birim";
}

/**
 * Ayrıştırıcının uyguladığı birim (kanıt/operatör kararı) — yoksa null.
 *
 * DİKKAT: `unitScale: 1` tek başına "metre" demek DEĞİLDİR; ham veride de 1'dir
 * (0.4.341 öncesi küre dışı CSV'ler böyle okunuyordu). Bu yüzden karar yalnız
 * `unit` etiketinden gelir; eski kayıtlarda yalnız küre bilgisi kanıt sayılır.
 */
export function appliedCsvUnit(csvData) {
  const unit = normaliseCsvUnit(csvData?.unit);
  if (unit) return unit;
  const sphereUnit = normaliseCsvUnit(csvData?.sphere?.unit);
  const sphereScale = Number(csvData?.sphere?.scaleApplied);
  if (sphereUnit && Number.isFinite(sphereScale)) return sphereUnit;
  return null;
}

function boundsOf(csvData) {
  const xMin = Number(csvData?.xMin);
  const xMax = Number(csvData?.xMax);
  const yMin = Number(csvData?.yMin);
  const yMax = Number(csvData?.yMax);
  const width = xMax - xMin;
  const length = yMax - yMin;
  if (!Number.isFinite(width) || !Number.isFinite(length) || width < 0 || length < 0) return null;
  return { width, length };
}

/** Ham koordinat yayılımı (veri birimi) — birim çarpanı UYGULANMAZ. */
export function csvRawSpan(csvData) {
  const b = boundsOf(csvData);
  if (b) return b;
  const points = Array.isArray(csvData?.points) ? csvData.points : [];
  if (!points.length) return null;
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  for (const p of points) {
    const x = Number(p?.x), y = Number(p?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (x < xMin) xMin = x;
    if (x > xMax) xMax = x;
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  if (!Number.isFinite(xMin) || !Number.isFinite(yMin)) return null;
  return { width: xMax - xMin, length: yMax - yMin };
}

function pointList(csvData) {
  const points = Array.isArray(csvData?.points) ? csvData.points : [];
  const out = [];
  for (const p of points) {
    const x = Number(p?.x), y = Number(p?.y);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x, y });
  }
  return out;
}

/**
 * Ortanca en yakın komşu adımı (ham birim).
 *
 * Tüm çiftler O(n²) olurdu; örnekleme + aday alt kümesi yeterli (birim kararı
 * için kaba ölçek yeter, hassas istatistik değil). Ölçülemezse null.
 */
export function medianNeighbourStep(csvData) {
  const points = pointList(csvData);
  if (points.length < 2) return null;
  const stride = Math.max(1, Math.floor(points.length / SAMPLE_POINTS));
  const samples = [];
  for (let i = 0; i < points.length && samples.length < SAMPLE_POINTS; i += stride) samples.push(points[i]);
  const candStride = Math.max(1, Math.floor(points.length / CANDIDATE_POINTS));
  const candidates = [];
  for (let i = 0; i < points.length; i += candStride) candidates.push(points[i]);

  const steps = [];
  for (const s of samples) {
    let best = Infinity;
    for (const c of candidates) {
      if (c === s) continue;
      const dx = c.x - s.x, dy = c.y - s.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    if (Number.isFinite(best) && best > 0) steps.push(Math.sqrt(best));
  }
  if (!steps.length) return null;
  steps.sort((a, b) => a - b);
  return steps[Math.floor(steps.length / 2)];
}

/**
 * Birim önerisi/kararı.
 *
 * @param {Object} csvData — `analyze_csv_data` sonucu (`points`, `unit`, `unitScale`, `sphere`)
 * @returns {{unit:string|null, scale:number, source:"measured"|"applied"|"spacing"|"none",
 *            confident:boolean, spanUnits:number|null, stepUnits:number|null, note:string}}
 */
export function suggestCsvUnit(csvData) {
  const applied = appliedCsvUnit(csvData);
  const sphereUnit = normaliseCsvUnit(csvData?.sphere?.unit);
  if (applied) {
    const scale = CSV_UNIT_SCALES[applied];
    const radiusUnits = Number(csvData?.sphere?.radiusUnits);
    const radiusM = Number(csvData?.sphere?.radiusM);
    const measured = sphereUnit === applied
      && Number.isFinite(radiusUnits) && Number.isFinite(radiusM)
      && radiusUnits > 0 && radiusM > 0
      && Math.abs(radiusUnits * scale - radiusM) <= Math.max(1e-3, Math.abs(radiusM) * 1e-4);
    const note = measured
      ? `ELIC küre yarıçapı ${Math.round(radiusUnits)} birim → ${radiusM.toFixed(2)} m · birim ${applied} (uygulandı)`
      : `Birim ${applied} uygulandı (koordinatlar metreye ölçekli)`;
    return {
      unit: applied,
      scale,
      source: measured ? "measured" : "applied",
      confident: true,
      spanUnits: null,
      stepUnits: null,
      note,
    };
  }

  const span = csvRawSpan(csvData);
  const step = medianNeighbourStep(csvData);
  const spanUnits = span ? Math.max(span.width, span.length) : null;
  if (!spanUnits || spanUnits <= 0) {
    return {
      unit: null,
      scale: 1,
      source: "none",
      confident: false,
      spanUnits,
      stepUnits: step,
      note: "Birim kanıtı yok (yayılım okunamadı) — dosya birimini seçin.",
    };
  }

  const round = (v) => Math.round(v * 100) / 100;
  const candidates = Object.entries(CSV_UNIT_SCALES)
    .map(([unit, scale]) => {
      const spanM = spanUnits * scale;
      const stepM = Number.isFinite(step) ? step * scale : null;
      const spanOk = spanM >= FRAME_MIN_M && spanM <= FRAME_MAX_M;
      const stepOk = stepM === null || (stepM >= STEP_MIN_M && stepM <= STEP_MAX_M);
      const score = Math.abs(Math.log10(spanM / 30))
        + (stepM === null ? 0 : Math.abs(Math.log10(stepM / 1)));
      return { unit, scale, spanM, stepM, ok: spanOk && stepOk, score };
    })
    .filter((c) => c.ok)
    .sort((a, b) => a.score - b.score);

  const measured = (extra) => {
    const stepText = extra.stepM === null ? "" : `, adım ${round(step)} → ${round(extra.stepM)} m`;
    return `Öneri (doğrulanmadı): ${extra.unit} — yayılım ${round(spanUnits)} → ${round(extra.spanM)} m${stepText}`;
  };

  if (!candidates.length) {
    const stepText = Number.isFinite(step) ? `, adım ${round(step)} birim` : "";
    return {
      unit: null,
      scale: 1,
      source: "none",
      confident: false,
      spanUnits,
      stepUnits: step,
      note: `Birim kanıtı yok — yayılım ${round(spanUnits)} birim${stepText}; m · cm · mm seçin.`,
    };
  }

  const best = candidates[0];
  return {
    unit: best.unit,
    scale: best.scale,
    source: "spacing",
    confident: false,
    spanUnits,
    stepUnits: step,
    note: measured(best),
  };
}

/** Seçicideki değer: uygulanan birim, yoksa öneri; hiçbiri yoksa "". */
export function csvUnitSelection(csvData) {
  const applied = appliedCsvUnit(csvData);
  if (applied) return applied;
  return suggestCsvUnit(csvData)?.unit ?? "";
}
