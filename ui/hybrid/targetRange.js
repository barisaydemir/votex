/**
 * targetRange.js — CİHAZ (prob) ile HEDEF arasındaki MESAFE ve YÖN (saf + testli).
 *
 * Neden ayrı modül: operatör üç yüzeyde de (CANLI 3D · CSV VERİ · HİBRİT) "hedef
 * bana kaç metre, hangi yönde?" sorusunu okumak istiyor. Bugüne kadar her yüzey
 * kendi hesabını kuruyordu (`csvPanel` `Math.hypot` ile "Tıklama mesafesi"/"Yakın"
 * yazıyor, hibrit satırları mesafe taşımıyor, CANLI 3D ise `#2/#3`ten açı
 * türetiyordu). Kural TEK yerde olmalı.
 *
 * ÖLÇÜLEN GERÇEK (bu depoda kanıtlanmış, uydurma yok):
 *  - `#2/#3` çifti **konum değil**: |çift| CV %1,5–7 (yerçekimi büyüklüğü),
 *    salınım 3,97–18,05 m; yani cihaz akışından konum/baş çıkmaz
 *    (`ui/device/positionSource.js`, `reports/yon-gostergesi`).
 *  - Küre yön taramasında (`em3dik.dat`) X/Y/Z **birim yöndür**, |(X,Y,Z)| her
 *    satırda tam 300; yarıçap ölçüm mesafesi değildir → oradan MESAFE çıkmaz
 *    (`reports/yon-bulma`).
 *  - Konum metre cinsinden ancak (a) koordinatlar ölçülmüş bir birimde ise
 *    (`csvUnits`: m/cm/mm kanıtı) ya da (b) 1 m kaydırma kalibrasyonu ölçüldüyse
 *    (`device/positionCalibration`) vardır.
 *
 * TEK YÖNTEM: iki nokta **aynı çerçevede** biliniyorsa
 *   menzil = √(Δx² + Δy²)  ·  kerteriz = atan2(Δy, Δx)
 * ve menzil **yalnız birim kanıtlıysa metre** olarak yazılır.
 *
 * Dürüstlük kapıları (hepsi ölçülen sebeple konuşur):
 *  1. İki noktadan biri okunamıyorsa ne menzil ne yön yazılır.
 *  2. Noktalar çakışıyorsa (menzil 0) YÖN tanımsızdır — açı uydurulmaz.
 *  3. Birim kanıtsızsa metre iddiası ancak **1 m kaydırma kalibrasyonu**
 *     (`device/positionCalibration` → `unitsPerMetre`) varsa yapılır; o da yoksa
 *     menzil ham birimde ("birim") yazılır ve metin bunu söyler. Yön (birimden
 *     bağımsız) yine yazılır.
 *  3b. Kalibrasyon ölçeği **eksen başına** uygulanır (X ve Y ayrı
 *     `unitsPerMetre` taşır: ölçülen 1 250 / 1 180 birim/m gibi). Tek çarpanla
 *     çarpmak eğik menzili şişirir/eksiltir — Δx ve Δy ÖNCE metreye çevrilir.
 *  4. Kerteriz **veri çerçevesindedir**: 0° = +x (haritada sağ/doğu), 90° = +y
 *     (haritada aşağı/güney) — harita ve cetvel diliyle aynı. Pusula kuzeyi
 *     iddiası yoktur (`RANGE_FRAME_NOTE`); kuzeye çevirmek ayrı bir yönelim
 *     ölçümü ister (`ui/live/heading.js` kapıları).
 *
 * Eşik UYDURULMAZ: bu modül "en yakın hedef" seçerken yalnız ölçülen menzile
 * göre sıralar; hiçbir mesafe "yakın/uzak" diye sınıflanmaz.
 */

import { CSV_UNIT_SCALES, normaliseCsvUnit } from "./csvUnits.js";

/** Kerterizin çerçevesi — etiketin sonunda yazılan uyarı (tek kaynak). */
export const RANGE_FRAME_NOTE = "veri çerçevesi";

/** Birim kanıtı yokken menzil satırında kullanılan sözcük. */
export const RANGE_UNIT_UNKNOWN = "birim";

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** `{x,y}` noktası (eksik/bozuk bileşen → `null`). */
function point(value) {
  if (!value || typeof value !== "object") return null;
  const x = finite(value.x);
  const y = finite(value.y);
  return x === null || y === null ? null : { x, y };
}

/**
 * 1 m kaydırma kalibrasyonundan EKSEN ÖLÇEĞİ (`device/positionCalibration`).
 *
 * `unitsPerMetre` cihazın kendi sayacıdır (cm/m DEĞİL) ve X ile Y ayrı ölçülür —
 * bu yüzden tek sayı değil `{x, y}` döner. Kalibrasyon `ok` değilse ya da iki
 * eksenden biri okunamıyorsa ölçek YOKTUR (0'a bölüp "sonsuz tepki" yazma).
 *
 * @param {{ok?:boolean, x?:{unitsPerMetre?:number}, y?:{unitsPerMetre?:number}}|null} calibration
 * @returns {{x:number, y:number}|null}
 */
export function calibrationScale(calibration) {
  if (!calibration?.ok) return null;
  const x = finite(calibration.x?.unitsPerMetre);
  const y = finite(calibration.y?.unitsPerMetre);
  if (x === null || y === null || !(x > 0) || !(y > 0)) return null;
  return { x, y };
}

/** Sayıyı Türkçe ondalıkla, okunur uzunlukta yazar (0,1 m · 12,4 m · 137 m). */
function fmt(value) {
  const n = finite(value);
  if (n === null) return "—";
  const abs = Math.abs(n);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return String(Number(n.toFixed(digits))).replace(".", ",");
}

/**
 * İki nokta arasındaki KERTERİZ (derece, 0..360).
 *
 * Harita dili: 0° = +x (sağ), 90° = +y (aşağı), saat yönünde. Açı veri
 * çerçevesindedir; kuzey iddiası yoktur. Çakışan noktalarda yön tanımsızdır
 * (`null`).
 *
 * @param {{x:number,y:number}} from
 * @param {{x:number,y:number}} to
 * @returns {number|null}
 */
export function bearingBetween(from, to) {
  const a = point(from);
  const b = point(to);
  if (!a || !b) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (!(Math.hypot(dx, dy) > 0)) return null;
  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  return Math.round(deg * 10) / 10;
}

/**
 * MENZİL — birim kanıtı varsa metre, yoksa ham birim.
 *
 * @param {{x:number,y:number}} from
 * @param {{x:number,y:number}} to
 * @param {{unit?:string|null, scale?:{x:number,y:number}|null}} [options]
 *   `unit`: `m` · `cm` · `mm` (kanıtsızsa `null`); `scale`: 1 m kaydırma
 *   kalibrasyonunun eksen ölçeği (`calibrationScale`) — birim yoksa tek metre
 *   kanıtı budur.
 * @returns {{ok:boolean, rangeUnits:number|null, rangeM:number|null,
 *   unit:string|null, scaleSource:string|null, reason:string|null}}
 */
export function rangeBetween(from, to, { unit = null, scale = null } = {}) {
  const a = point(from);
  const b = point(to);
  const base = { ok: false, rangeUnits: null, rangeM: null, unit: normaliseCsvUnit(unit), scaleSource: null, reason: null };
  if (!a || !b) {
    return { ...base, reason: "iki nokta okunamadı — menzil yazılmadı" };
  }
  const rangeUnits = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(rangeUnits > 0)) {
    return { ...base, rangeUnits: 0, reason: "noktalar çakışıyor — menzil 0, yön tanımsız" };
  }
  const normalised = base.unit;
  const unitScale = normalised ? CSV_UNIT_SCALES[normalised] : null;
  if (unitScale) {
    return {
      ok: true,
      rangeUnits: Number(rangeUnits.toFixed(2)),
      rangeM: Number((rangeUnits * unitScale).toFixed(2)),
      unit: normalised,
      scaleSource: "unit",
      reason: null,
    };
  }
  // Birim yok: tek metre kanıtı 1 m kaydırma kalibrasyonudur. Eksen ölçekleri
  // AYRI uygulanır (Δx/sx, Δy/sy) — tek çarpan eğik menzili bozar.
  const sx = finite(scale?.x);
  const sy = finite(scale?.y);
  if (sx !== null && sy !== null && sx > 0 && sy > 0) {
    const metres = Math.hypot((b.x - a.x) / sx, (b.y - a.y) / sy);
    return {
      ok: true,
      rangeUnits: Number(rangeUnits.toFixed(2)),
      rangeM: Number(metres.toFixed(2)),
      unit: null,
      scaleSource: "calibration",
      reason: null,
    };
  }
  // Ne birim ne kalibrasyon: sayı ham birimdir. "m" yazmak uydurma metre olurdu.
  return {
    ok: true,
    rangeUnits: Number(rangeUnits.toFixed(2)),
    rangeM: null,
    unit: null,
    scaleSource: null,
    reason: `birim kanıtsız — menzil ${RANGE_UNIT_UNKNOWN} olarak yazıldı (1 m kaydırma kalibrasyonu da yok)`,
  };
}

/**
 * TEK KARAR: prob → hedef menzili + kerterizi, yazılacak metniyle birlikte verir.
 *
 * Üç yüzey (CANLI 3D kartı · CSV yapı detayı · HİBRİT obje satırı) bunu okur;
 * panel/overlay kendi `hypot`/`atan2`'sini yazmaz.
 *
 * @param {{from?:Object|null, to?:Object|null, unit?:string|null,
 *   scale?:{x:number,y:number}|null, name?:string|null}} [input]
 *   `scale` = 1 m kaydırma kalibrasyonunun eksen ölçeği (`calibrationScale`).
 * @returns {{ok:boolean, reason:string|null, bearingDeg:number|null,
 *   rangeUnits:number|null, rangeM:number|null, unit:string|null,
 *   scaleSource:string|null, text:string}}
 */
export function targetRange({ from = null, to = null, unit = null, scale = null, name = null } = {}) {
  const range = rangeBetween(from, to, { unit, scale });
  const bearingDeg = bearingBetween(from, to);
  const parts = [];
  const named = typeof name === "string" && name ? name : null;
  if (named) parts.push(named);
  if (range.ok) {
    parts.push(
      range.rangeM === null
        ? `${fmt(range.rangeUnits)} ${RANGE_UNIT_UNKNOWN}`
        : `${fmt(range.rangeM)} m`,
    );
  }
  if (bearingDeg !== null) parts.push(`${fmt(bearingDeg).replace(/,0$/, "")}°`);
  if (parts.length === 0) {
    return {
      ok: false,
      reason: range.reason || "menzil okunamadı",
      bearingDeg: null,
      rangeUnits: null,
      rangeM: null,
      unit: range.unit,
      scaleSource: range.scaleSource,
      text: "",
    };
  }
  // Çerçeve uyarısı yalnız YÖN yazıldığında eklenir: mesafe tek başına kuzey
  // dili kullanmaz.
  if (bearingDeg !== null) parts.push(RANGE_FRAME_NOTE);
  return {
    ok: range.ok,
    reason: range.reason,
    bearingDeg,
    rangeUnits: range.rangeUnits,
    rangeM: range.rangeM,
    unit: range.unit,
    scaleSource: range.scaleSource,
    text: parts.join(" · "),
  };
}

/**
 * Hedef listesinden EN YAKIN olanı seçer (yalnız ölçülen menzile göre sıralar).
 *
 * Çakışan hedef (`rangeUnits` 0) "en yakın" sayılmaz: yönü tanımsızdır ve
 * prob üstünde duran bir nokta hedef değildir. Ölçülemeyen hedef listeye girmez
 * ama sessizce düşmez — sayısı `skipped` alanındadır.
 *
 * @param {{from?:Object|null, targets?:Array<{name?:string|null, x?:number, y?:number}>,
 *   unit?:string|null, scale?:{x:number,y:number}|null, limit?:number|null}} [input]
 * @returns {{ok:boolean, reason:string|null, best:Object|null, list:Array, skipped:number}}
 */
export function nearestTarget({ from = null, targets = [], unit = null, scale = null, limit = null } = {}) {
  const list = Array.isArray(targets) ? targets : [];
  const scored = [];
  let skipped = 0;
  for (const target of list) {
    const result = targetRange({
      from,
      to: target,
      unit,
      scale,
      name: typeof target?.name === "string" ? target.name : null,
    });
    if (!result.ok || result.rangeUnits === null || !(result.rangeUnits > 0)) {
      skipped += 1;
      continue;
    }
    scored.push({ ...result, target });
  }
  if (!scored.length) {
    return {
      ok: false,
      reason: `${list.length} hedefin hiçbiri için menzil ölçülemedi (prob ya da hedef noktası okunamadı)`,
      best: null,
      list: [],
      skipped,
    };
  }
  scored.sort((a, b) => a.rangeUnits - b.rangeUnits);
  const max = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : scored.length;
  return {
    ok: true,
    reason: skipped ? `${skipped} hedef ölçülemedi` : null,
    best: scored[0],
    list: scored.slice(0, max),
    skipped,
  };
}

/**
 * Satır/kart metni: "Oda #2 · 12,4 m · 37° · veri çerçevesi".
 *
 * `targetRange(...)` sonucunu olduğu gibi yazar; sayı ya da sözcük ÜRETMEZ.
 *
 * @param {ReturnType<typeof targetRange>|null} range
 * @returns {string}
 */
export function formatTargetRange(range) {
  return typeof range?.text === "string" ? range.text : "";
}
