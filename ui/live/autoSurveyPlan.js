/**
 * autoSurveyPlan.js — OTONOM TARAMA DÖNGÜSÜNÜN KARAR KATMANI (saf, DOM'suz).
 *
 * Neden ayrı modül: parçalar tek tek vardı — bulgu sınıfı (`objectSummary.objectRow`),
 * hedef penceresi (`targetFocus.focusWindowFor`), dönüş cümlesi
 * (`targetGuidance.turnInstruction`) ve menzil/kerteriz (`hybrid/targetRange`) —
 * ama "operatör bir bulguyu işaretledi → hedef daha ayrıntılı taransın → operatör
 * hedefe yönlendirilsin" zincirini kuran tek bir karar yoktu. Bu modül o zinciri
 * kurar ve HİÇBİR ölçümü yeniden yazmaz:
 *
 *   sınıflandırma → `objectRow` (tür/etiket/derinlik/ayak izi)
 *   pencere       → `focusWindowFor` (ölçülen ayak izi + hücre payı)
 *   menzil/kerteriz → `targetRange` (tek `hypot`/`atan2`)
 *   dönüş         → `turnInstruction` (bant tablosu tek yerde)
 *   "üzerinde"    → ölçülen menzil, hedefin ÖLÇÜLEN kısa kenarının yarısından küçükse
 *
 * Sınırlar (metinlerde yazılır):
 *  - Geçiş SAYISI uydurulmaz: hedefin uzun kenarı / ölçülen hücre boyu (yukarı
 *    yuvarlanır, gösterim için 2–`REFINE_MAX_PASSES` aralığına kırpılır).
 *  - Geçiş YÖNÜ operatör beyanıdır (`scanPlan.PASS_DIRECTION_NOTE` ile aynı dil);
 *    cihaz yaw ölçmediği için kuzey/ileri iddiası yoktur.
 *  - "Hedef üzerindesin" yalnız metre kanıtlı menzil ve ölçülmüş ayak izi varsa
 *    söylenir; birim kanıtsızsa yakınlık iddiası kurulmaz.
 *  - Sınıf etiketi bir TÜR hükmü değildir: `objectRow`un taşıdığı etiket yazılır.
 */

import { objectRow } from "../hybrid/objectSummary.js";
import { targetRange } from "../hybrid/targetRange.js";
import { focusWindowFor } from "./targetFocus.js";
import {
  GUIDANCE_BANDS,
  GUIDANCE_MANUAL_HEADING,
  relativeBearingDeg,
  turnInstruction,
} from "./targetGuidance.js";

/** Ayrıntılı taramada en çok kaç geçiş planlanır (GÖSTERİM POLİTİKASI). */
export const REFINE_MAX_PASSES = 8;

/** Tek geçiş "pencere" değildir; plan en az iki geçiş ister. */
export const REFINE_MIN_PASSES = 2;

/** Her planda yazılan kaynak cümlesi (tek kaynak). */
export const AUTO_SURVEY_SOURCE_NOTE = "aralık: ölçülen hücre boyu · geçiş yönü: operatör beyanı";

/** Hedef yokken yazılan cümle. */
export const AUTO_SURVEY_NO_TARGET = "hedef işaretlenmedi — listeden bir bulgu seç";

/**
 * "Sıcak/soğuk" kararının ölçüm birimi — kural TEK yerde.
 *
 * İki ardışık menzil örneği aynı birimde olmalı; değişim ÖLÇÜLEN hücre boyundan
 * (metre kanıtlıysa `target.cellM`, değilse 1 ham birim = adım ızgarasının bir
 * hücresi) küçükse mesafe "aynı" sayılır — eşik uydurulmaz.
 */
export function rangeTrend({ previous = null, current = null, resolution = null } = {}) {
  const prev = sampleOf(previous);
  const now = sampleOf(current);
  const empty = { ok: false, direction: "unknown", delta: null, unit: null, resolution: null, text: "" };
  if (!prev || !now) return empty;
  if (prev.unit !== now.unit) return empty;
  const res = finite(resolution);
  if (!(res > 0)) return empty;
  const unit = now.unit;
  const delta = unit === "m" ? now.rangeM - prev.rangeM : now.rangeUnits - prev.rangeUnits;
  if (!Number.isFinite(delta)) return empty;
  const label = unit === "m" ? "m" : "birim";
  const change = `son iki ölçümde ${delta >= 0 ? "+" : "−"}${fmt(Math.abs(delta))} ${label}`;
  if (Math.abs(delta) < res) {
    return {
      ok: true,
      direction: "steady",
      delta,
      unit,
      resolution: res,
      text: `soğuma/ısınma yok — mesafe aynı (${change})`,
    };
  }
  if (delta < 0) {
    return { ok: true, direction: "closer", delta, unit, resolution: res, text: `ısınıyorsun — hedefe yaklaşıyorsun (${change})` };
  }
  return {
    ok: true,
    direction: "farther",
    delta,
    unit,
    resolution: res,
    text: `soğuyorsun — hedeften uzaklaşıyorsun (${change}) · yanlış yöne gidiyorsun`,
  };
}

/** Örnek: `{rangeM, rangeUnits, unit}` — okunamayan alan `null`. */
function sampleOf(value) {
  const rangeUnits = finite(value?.rangeUnits);
  if (rangeUnits === null) return null;
  const unit = value?.unit === "m" ? "m" : null;
  const rangeM = unit === "m" ? finite(value?.rangeM) : null;
  if (unit === "m" && rangeM === null) return null;
  return { rangeUnits, rangeM, unit };
}

/** Örnekten menzil örneği (`navigationStep` çıktısı panel durumuna bunu yazar). */
export function rangeSample(range) {
  return sampleOf(range) ? { ...sampleOf(range) } : null;
}

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function fmt(value, digits = 2) {
  const n = finite(value);
  return n === null ? "—" : String(Number(n.toFixed(digits))).replace(".", ",");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Bulguları SINIFLANDIR (tür → sayı). Etiket tek kaynaktan (`objectRow`).
 *
 * @param {Array} detections — `analyzeLiveCells.detections`
 * @returns {{total:number, classes:Array<{type:string,label:string,count:number,
 *   depthKnown:number, metalClassed:number, share:number|null}>, text:string}}
 */
export function classifyFindings(detections = []) {
  const rows = (Array.isArray(detections) ? detections : []).map((det, index) => objectRow(det, index));
  const table = new Map();
  for (const row of rows) {
    const type = row.type || "unknown";
    const entry = table.get(type) || {
      type,
      label: row.label || "OBJE",
      count: 0,
      depthKnown: 0,
      metalClassed: 0,
    };
    entry.count += 1;
    if (row.depthM !== null) entry.depthKnown += 1;
    if (row.metalClass) entry.metalClassed += 1;
    table.set(type, entry);
  }
  const total = rows.length;
  const classes = [...table.values()]
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
    .map((entry) => ({
      ...entry,
      share: total > 0 ? entry.count / total : null,
    }));
  return {
    total,
    classes,
    text: total > 0 ? classes.map((entry) => `${entry.count} ${entry.label}`).join(" · ") : "bulgu yok",
  };
}

/** Boş otonom oturum. */
export function createAutoSurvey() {
  return { target: null, passIndex: 0 };
}

/**
 * Operatörün işaretlediği bulguyu hedef yap.
 *
 * Hedef ancak ÖLÇÜLEN tarama konumu ve ÖLÇÜLMÜŞ ayak izi varsa kurulur: konumu
 * okunmayan tespiti "hedef" saymak operatörü olmayan bir yere yürütür.
 *
 * @param {object} state — `createAutoSurvey` biçimi
 * @param {{detection?:object|null, frame?:object|null, gridRes?:number, atMs?:number|null}} [input]
 * @returns {{state:object, target:object|null, reason:string|null}}
 */
export function markTarget(state, { detection = null, frame = null, gridRes = 0, atMs = null } = {}) {
  const current = state && typeof state === "object" ? state : createAutoSurvey();
  const keep = current.target || null;
  if (!detection) return { state: current, target: keep, reason: "tespit yok" };
  const x = finite(detection.scanX);
  const y = finite(detection.scanY);
  if (x === null || y === null) {
    return { state: current, target: keep, reason: "tarama konumu ölçülmedi (konum kanalı yok)" };
  }
  const widthM = finite(detection.widthM);
  const lengthM = finite(detection.lengthM);
  if (!(widthM > 0) || !(lengthM > 0)) {
    return { state: current, target: keep, reason: "ölçülmüş ayak izi yok — ayrıntılı tarama kurulamaz" };
  }
  const window = focusWindowFor({ detection, frame, gridRes });
  if (!window) {
    return { state: current, target: keep, reason: "ızgara/çerçeve okunamadı — pencere kurulmadı" };
  }
  const res = Math.floor(Number(gridRes) || 0);
  const frameWidth = finite(frame?.widthM);
  const frameLength = finite(frame?.lengthM);
  const cellM = res > 0 && frameWidth > 0 && frameLength > 0
    ? ((frameWidth + frameLength) / 2) / res
    : null;
  const row = objectRow(detection);
  const target = {
    type: row.type,
    label: row.label || "OBJE",
    scanX: x,
    scanY: y,
    widthM,
    lengthM,
    cellM,
    window,
    markedAt: finite(atMs),
  };
  return { state: { target, passIndex: 0 }, target, reason: null };
}

/** Hedefi bırak. */
export function clearTarget(state) {
  return { ...createAutoSurvey(), ...(state && typeof state === "object" ? {} : {}) };
}

/**
 * Ayrıntılı tarama planı: hedefin uzun kenarı ölçülen hücre boyuna bölünür.
 *
 * Geçiş sayısı bir POLİTİKA kırpması taşır (2–8) — türetilen sayı okunur
 * kalsın diye; ölçüm eşiği değildir. Hücre boyu yoksa plan YOKTUR.
 *
 * @param {object|null} target — `markTarget.target`
 * @param {{passIndex?:number}} [options]
 * @returns {{ok:boolean, reason:string|null, passes:Array<{index:number, share:number, text:string}>,
 *   passIndex:number, step:object|null, note:string}}
 */
export function refinePlan(target, { passIndex = 0 } = {}) {
  const cellM = finite(target?.cellM);
  const longSide = target ? Math.max(Number(target.widthM) || 0, Number(target.lengthM) || 0) : 0;
  if (!target) {
    return { ok: false, reason: AUTO_SURVEY_NO_TARGET, passes: [], passIndex: 0, step: null, note: "" };
  }
  if (!(cellM > 0)) {
    return { ok: false, reason: "ölçülen hücre boyu yok — geçiş planı kurulamaz", passes: [], passIndex: 0, step: null, note: "" };
  }
  if (!(longSide > 0)) {
    return { ok: false, reason: "ölçülmüş ayak izi yok — geçiş planı kurulamaz", passes: [], passIndex: 0, step: null, note: "" };
  }
  const count = clamp(Math.ceil(longSide / cellM), REFINE_MIN_PASSES, REFINE_MAX_PASSES);
  const passes = Array.from({ length: count }, (_, index) => ({
    index,
    share: Number(((index + 0.5) / count).toFixed(3)),
    text: `geçiş ${index + 1}/${count} · hedefin kısa ekseninde %${Math.round(((index + 0.5) / count) * 100)}`,
  }));
  const chosen = clamp(Math.floor(Number(passIndex) || 0), 0, passes.length - 1);
  return {
    ok: true,
    reason: null,
    passes,
    passIndex: chosen,
    step: passes[chosen],
    note: `ayrıntılı tarama: ${count} geçiş · aralık ${fmt(cellM)} m · ${AUTO_SURVEY_SOURCE_NOTE}`,
  };
}

/** Bir sonraki geçişe geç (sondaki geçişte kalır). */
export function advancePass(state) {
  const current = state && typeof state === "object" ? state : createAutoSurvey();
  const plan = refinePlan(current.target, { passIndex: current.passIndex });
  if (!plan.ok) return { state: current, plan, done: false };
  const next = clamp(plan.passIndex + 1, 0, plan.passes.length - 1);
  const updated = { ...current, passIndex: next };
  return {
    state: updated,
    plan: refinePlan(updated.target, { passIndex: next }),
    done: next === plan.passes.length - 1,
  };
}

/**
 * Operatörü hedefe yönlendir (menzil · dönüş · "üzerindesin").
 *
 * @param {{target?:object|null, probe?:{x:number,y:number}|null, facing?:object|null,
 *   unit?:string|null, scale?:{x:number,y:number}|null, bands?:Array,
 *   plan?:object|null, previous?:object|null}} [input]
 *   `previous`: ÖNCEKİ menzil örneği (`rangeSample` biçimi) — sıcak/soğuk
 *   karşılaştırması yalnız aynı birimdeki iki ölçümden kurulur.
 * @returns {{ok:boolean, state:string, text:string, onTarget:boolean,
 *   range:object|null, relativeDeg:number|null, turn:object|null,
 *   distanceM:number|null, step:object|null, sample:object|null,
 *   trend:object|null}}
 */
export function navigationStep({
  target = null,
  probe = null,
  facing = null,
  unit = null,
  scale = null,
  bands = GUIDANCE_BANDS,
  plan = null,
  previous = null,
} = {}) {
  const empty = {
    ok: false,
    state: "no-target",
    text: AUTO_SURVEY_NO_TARGET,
    onTarget: false,
    range: null,
    relativeDeg: null,
    turn: null,
    distanceM: null,
    step: null,
    sample: null,
    trend: null,
  };
  if (!target) return empty;
  const from = probe && finite(probe.x) !== null && finite(probe.y) !== null
    ? { x: finite(probe.x), y: finite(probe.y) }
    : null;
  const range = targetRange({
    from,
    to: { x: target.scanX, y: target.scanY },
    unit,
    scale,
    name: target.label,
  });
  const step = plan?.ok ? plan.step : null;
  if (!range.ok) {
    return {
      ...empty,
      state: "no-range",
      text: `hedef menzili: ${range.reason || "menzil okunamadı"}`,
      range,
      step,
    };
  }
  const footprint = Math.min(Number(target.widthM) || 0, Number(target.lengthM) || 0);
  const distanceM = finite(range.rangeM);
  // "Üzerindesin" yalnız METRE kanıtlı menzilde: ham birimle yakınlık iddiası yok.
  const onTarget = distanceM !== null && footprint > 0 && distanceM <= footprint / 2;
  // SICAK/SOĞUK: iki ardışık menzil örneği aynı birimde ise yön ölçülür. Eşik
  // UYDURULMAZ: bir ölçülen hücre (metre kanıtlıysa `cellM`, değilse 1 birim).
  const sample = rangeSample(range);
  const resolution = unit === "m" ? finite(target.cellM) : 1;
  const trend = rangeTrend({ previous, current: sample, resolution });
  const trendText = trend.ok ? ` · ${trend.text}` : "";
  if (onTarget) {
    const planText = plan?.ok ? ` · ${plan.note}` : "";
    return {
      ok: true,
      state: "on-target",
      text: `hedef üzerindesin — ${target.label}${planText}${trendText}`,
      onTarget: true,
      range,
      relativeDeg: null,
      turn: null,
      distanceM,
      step,
      sample,
      trend,
    };
  }
  const relativeDeg = relativeBearingDeg(facing, range.bearingDeg ?? null);
  const turn = turnInstruction({ relativeDeg, distanceM, bands });
  if (relativeDeg === null) {
    return {
      ok: true,
      state: "no-heading",
      text: `${range.text} · cihaz yönü ölçülmedi — dönüş yazılmadı${trendText}`,
      onTarget: false,
      range,
      relativeDeg: null,
      turn: null,
      distanceM,
      step,
      sample,
      trend,
    };
  }
  const head = turn?.key === "duz" && distanceM !== null
    ? `hedef önünde · ${fmt(distanceM)} m — ilerle`
    : `${range.text} · ${turn.text}`;
  // ELLE YÖN: ölçüm yokken/bayatken yönlendirmeyi tamamlar ama sözcüğü
  // "elle yön (doğrulanmadı)"dır — ölçülmüş baş cümlesi taklit edilmez.
  const manualNote = facing?.manual === true ? ` · ${GUIDANCE_MANUAL_HEADING}` : "";
  return {
    ok: true,
    state: "navigate",
    text: `${head}${manualNote}${trendText}${step ? ` · ${step.text}` : ""}`,
    onTarget: false,
    range,
    relativeDeg,
    turn,
    distanceM,
    step,
    sample,
    trend,
  };
}

/**
 * Panel/rapor için tek satırlık otonom tarama özeti.
 *
 * @param {{findings?:object|null, target?:object|null, plan?:object|null,
 *   navigation?:object|null}} [input]
 * @returns {string}
 */
export function autoSurveyText({ findings = null, target = null, plan = null, navigation = null } = {}) {
  const parts = [];
  if (findings?.total) parts.push(findings.text);
  if (!target) {
    parts.push(AUTO_SURVEY_NO_TARGET);
    return `otonom tarama: ${parts.join(" · ")}`;
  }
  parts.push(`hedef ${target.label} @ ${fmt(target.scanX)}/${fmt(target.scanY)}`);
  if (plan?.ok) parts.push(`geçiş ${plan.passIndex + 1}/${plan.passes.length}`);
  if (navigation?.text) parts.push(navigation.text);
  return `otonom tarama: ${parts.join(" · ")}`;
}
