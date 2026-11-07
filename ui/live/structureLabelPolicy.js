/**
 * structureLabelPolicy.js — CANLI 3B'de hangi gövde ETİKET taşır (saf + testli).
 *
 * Neden ayrı modül: operatör bulgusu (0.4.420 kurulu paket, gerçek kayıt
 * `cihaz-ble-…105444-442`, 34 metal) — her tespite etiket basılınca harita
 * okunmuyordu. Ölçüldü: 34 plaka × **1,00 m²** = 34 m² yazı, gövdelerin toplam
 * ayak izi **0,96 m²**; ekranda 235 ayrı mürekkep bileşeni birbirine giriyor,
 * 34 etiketten ~3'ü okunuyordu (`reports/canli-yuzey/latest.md`).
 *
 * Kural TEK yerde:
 *  1) Yalnız **SEÇİLİ** satır etiket taşır — seçim yoksa sahne etiketsizdir.
 *  2) **KÜÇÜK** gövde hiç etiket taşımaz: 0,1 × 0,2 m metale 2,20 × 0,456 m
 *     plaka basmak kimlik değil gürültü üretir. Küçük gövdenin kimliği listede
 *     ve seçim vurgusundadır.
 *  3) Ölçüsü okunamayan gövdeye etiket basılmaz: plaka boyu gövdeye göre
 *     ölçekleneceği için "ölçü yok" iken basmak, gövdeden büyük yazı yazmak
 *     olurdu (`Number(null) = 0` tuzağı kapalı).
 *
 * Metin bu modülde ÜRETİLMEZ: sözcük `objectSummary.objectSceneLabel`ten gelir
 * (tek kaynak). Burada yalnız "basılır mı" kararı ve sebebi vardır.
 */

/** Bu uzunluğun (m) altındaki gövde etiket taşımaz — plaka gövdeden büyük olur. */
export const SMALL_BODY_LABEL_M = 0.6;

/** Politikanın tek cümlesi (sahne grubunun `labelsNote`u bunu taşır). */
export const LABEL_POLICY_NOTE = "etiket yalnız seçili satıra basılır · 0,6 m altındaki gövde etiketsizdir (kimlik listede ve vurguda)";

/** Sebep kodları — test ve not tek sözlükten okur. */
export const LABEL_REASON = Object.freeze({
  SELECTED: "selected",
  NOT_SELECTED: "not-selected",
  SMALL_BODY: "small-body",
  NO_MEASURE: "no-measure",
  NO_TEXT: "no-text",
});

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçü sayılmaz. */
function numeric(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Gövdenin ÖLÇÜLEN en uzun kenarı (m) — `widthM`/`lengthM`ten.
 * Ölçü yoksa `null` (uydurma boy yazılmaz).
 */
export function bodyLongestSideM(detection) {
  const sides = [numeric(detection?.widthM), numeric(detection?.lengthM)].filter((v) => v !== null);
  if (!sides.length) return null;
  return Math.max(...sides);
}

/**
 * Etiket basılsın mı?
 *
 * @param {object} detection — sahne gövdesini kuran tespit
 * @param {{selected?:boolean, smallBodyM?:number}} [options]
 *   `selected`: gövde listede SEÇİLİ mi (tek karar çağırandan gelir)
 * @returns {{ok:boolean, reason:string, longestSideM:number|null, policy:number}}
 */
export function structureLabelPolicy(detection, options = {}) {
  const selected = options.selected === true;
  const smallBodyM = numeric(options.smallBodyM) ?? SMALL_BODY_LABEL_M;
  const longestSideM = bodyLongestSideM(detection);
  const verdict = (ok, reason) => ({ ok, reason, longestSideM, policy: smallBodyM });
  if (!selected) return verdict(false, LABEL_REASON.NOT_SELECTED);
  if (longestSideM === null) return verdict(false, LABEL_REASON.NO_MEASURE);
  if (longestSideM < smallBodyM) return verdict(false, LABEL_REASON.SMALL_BODY);
  return verdict(true, LABEL_REASON.SELECTED);
}
