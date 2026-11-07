/**
 * liveSeries.js — KONUMSUZ ÖLÇÜM SERİSİ (|B| tek hat).
 *
 * Neden var: konum kapısı bir kaydı reddettiğinde (`#2/#3` = yerçekimi) 2B
 * harita çizilmez — doğru, çünkü konum yok. Ama ölçüm YOK değil: |B| ölçüldü.
 * Bu modül o ölçümü KONUM UYDURMADAN taşır: nokta yok, sıra + büyüklük var.
 *
 * Karar burada, çizim `ui/liveSeriesView`ta. Eşik/renk TEKRARI YOK: renk
 * `signedScale.colorFor`dan, sayılar `signedScale.ticks`ten gelir — çubuk ile
 * hat aynı ölçeği okur.
 *
 * BİRİM: "nT" yazılmaz — kayıtlarda nT'ye götüren ölçek yok
 * (`reports/cihaz-kimlik/cerceve-ve-birimler.md`). Etiket `magUnit`ten gelir.
 */

import { MAG_UNIT_LABEL } from "../device/magUnit.js";

/** Ölçüm yoksa künye (uydurma seri çizilmez). */
export const LIVE_SERIES_NO_MEASUREMENT = "ölçüm yok — |B| serisi çizilmedi";

/** Tek örnek bir çizgi değildir; en az iki ölçüm istenir. */
export const LIVE_SERIES_MIN_SAMPLES = 2;

/**
 * 2B kartın alt başlığı bu görünümde (üsTEN harita / imleç iddiası YOK).
 * Panel bu sabiti okur — ikinci bir cümle yazmaz.
 */
export const LIVE_SERIES_SUB = "|B| tek hat · ölçüm sırası";

/** Sayıyı kısa yazar (binlik ayırıcı yok — okunur ad tek biçim). */
function numberText(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return Math.abs(n) >= 100 ? String(Math.round(n)) : n.toFixed(1);
}

/**
 * |B| dizisini seri modeline çevirir.
 *
 * @param {number[]} values — ÖLÇÜLEN |B| değerleri (ölçüm sırasıyla)
 * @param {{unit?:string, positionNote?:string}} [options]
 * @returns {{ok:boolean, reason:string|null, samples:Array<{index:number,value:number}>,
 *   count:number, min:number, max:number, unit:string, positionNote:string, note:string}}
 */
export function magSeries(values, { unit = MAG_UNIT_LABEL, positionNote = "" } = {}) {
  // `Number(null) === 0` tuzağı: boş hücre "ölçülen 0" sayılmaz — ölçü yoksa
  // örnek de yok (aksi hâlde sahte bir sıfır noktası seriye girerdi).
  const list = (Array.isArray(values) ? values : [])
    .filter((v) => v !== null && v !== undefined && v !== "")
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
  const base = {
    ok: false,
    reason: LIVE_SERIES_NO_MEASUREMENT,
    samples: [],
    count: 0,
    min: 0,
    max: 0,
    unit: String(unit || MAG_UNIT_LABEL),
    positionNote: String(positionNote || ""),
    note: LIVE_SERIES_NO_MEASUREMENT,
  };
  // Ölçüm yoksa ya da tek örnekse ÇİZGİ çizilmez (tek nokta "trend" gibi
  // okunurdu); sebep künyede yazılır.
  if (list.length < LIVE_SERIES_MIN_SAMPLES) {
    return {
      ...base,
      reason: list.length === 0
        ? LIVE_SERIES_NO_MEASUREMENT
        : `ölçüm yok — ${list.length} örnek (en az ${LIVE_SERIES_MIN_SAMPLES})`,
    };
  }
  const min = Math.min(...list);
  const max = Math.max(...list);
  const model = {
    ...base,
    ok: true,
    reason: null,
    samples: list.map((value, index) => ({ index, value })),
    count: list.length,
    min,
    max,
  };
  return { ...model, note: magSeriesText(model) };
}

/**
 * Serinin künyesi — panel cümle KURMAZ.
 *
 * Yatay eksenin KONUM değil ÖLÇÜM SIRASI olduğu her zaman yazılır: konum
 * reddedildiği için bu görünüm var, "harita" gibi okunmamalı.
 *
 * @param {ReturnType<typeof magSeries>|null} series
 * @param {{positionNote?:string}} [options] — konum reddinin kısa sebebi
 */
export function magSeriesText(series, { positionNote = "" } = {}) {
  if (!series || series.ok !== true) {
    const blocked = String(positionNote || "").trim();
    return blocked ? `${blocked} · ${LIVE_SERIES_NO_MEASUREMENT}` : LIVE_SERIES_NO_MEASUREMENT;
  }
  const unit = String(series.unit || MAG_UNIT_LABEL).trim();
  const range = series.max - series.min > 0
    ? `${numberText(series.min)}–${numberText(series.max)} ${unit}`
    : `sabit ${numberText(series.min)} ${unit}`;
  return [
    `konum yok — |B| tek hat (${series.count} ölçüm · ${range})`,
    "yatay eksen ölçüm sırası, konum değil",
  ].join(" · ");
}
