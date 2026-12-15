/**
 * KAYIT KANIT SATIRLARI — damga karşılaştırması + bütünlük.
 *
 * Neden ayrı modül: aynı cümleler panelde, testte ve (ileride) dışa aktarımda
 * TEK yerden kurulmalı. Panel kendi biçimini yazarsa iki farklı "sapma" metni
 * doğar.
 *
 * Ölçülen açı kaynağı iki kademelidir:
 *  1. Damga anında yazılmış `measuredDeg` (0.4.816+; "o andaki ekran açısı"),
 *  2. yoksa kaydın satırlarından, damganın `rowIndex`ine kadar aynı baş takip
 *     zinciriyle yeniden hesaplanır (`live/heading` — panel/probe ile AYNI kod).
 * Hiçbiri yoksa açı YAZILMAZ ("—"): eski kayıt için tahmin üretilmez.
 */

import {
  createHeadingTracker,
  headingSampleFromRow,
  headingTrackerFeed,
} from "../live/heading.js";
import { headingReferenceDelta } from "../live/headingReference.js";

/** Base64 kayıt gövdesi → metin (bozuk/boşsa boş dize; fırlatmaz). */
export function decodeRecordingText(base64) {
  try {
    const raw = String(base64 ?? "");
    if (!raw) return "";
    if (typeof atob === "function") return atob(raw);
    return Buffer.from(raw, "base64").toString("binary");
  } catch {
    return "";
  }
}

/** Metin → 12 sütunlu, tamamı sayı olan satırlar (aynı ayrıştırma kuralı). */
export function parseRecordingRows(text) {
  const rows = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(",").map((value) => Number(value.trim()));
    if (parts.length !== 12 || !parts.every((value) => Number.isFinite(value))) continue;
    rows.push(parts);
  }
  return rows;
}

const round1 = (value) => Math.round(Number(value) * 10) / 10;
const fmt = (value) => Number(value).toFixed(1).replace(".", ",");

/**
 * Damgaları okunabilir satırlara çevirir (açı + ekran + sapma + güvenilirlik).
 *
 * @param {{marks?:Array, rows?:number[][]}} [input]
 * @returns {Array<{atMs:number|null, headingDeg:number|null, measuredDeg:number|null,
 *   deltaDeg:number|null, note:string|null, stale:boolean, dataAgeMs:number|null}>}
 */
export function headingMarkRows({ marks = [], rows = [] } = {}) {
  const list = Array.isArray(marks) ? marks : [];
  if (!list.length) return [];
  // `Number(null) === 0` tuzağı: ölçüm YOKLUĞU 0° değildir.
  const numeric = (value) => (value === null || value === undefined || value === ""
    ? Number.NaN
    : Number(value));
  const needsComputed = list.some(
    (mark) => !Number.isFinite(numeric(mark?.measuredDeg))
      && Number.isInteger(Number(mark?.rowIndex))
      && Number(mark.rowIndex) >= 0
  );
  let shown = null;
  if (needsComputed && Array.isArray(rows) && rows.length) {
    const tracker = createHeadingTracker();
    shown = [];
    for (const row of rows) {
      const sample = headingSampleFromRow(row);
      const { facing } = headingTrackerFeed(tracker, sample, { referenceM: 20 });
      shown.push(facing?.ok ? Number(facing.deg) : null);
    }
  }
  return list.map((mark) => {
    const headingDeg = numeric(mark?.headingDeg);
    let measured = numeric(mark?.measuredDeg);
    if (!Number.isFinite(measured)) {
      const index = Number(mark?.rowIndex);
      measured = shown && Number.isInteger(index) && index < shown.length ? shown[index] : null;
    }
    if (!Number.isFinite(measured)) measured = null;
    // BAYAT DAMGA: akış sessizken alınan damganın "ölçülen" açısı taze kanıt
    // değildir (donmuş kare olabilir) → sapma HESAPLANMAZ, satır ayrı sayılır.
    const stale = mark?.stale === true;
    const delta = measured === null || stale ? null : headingReferenceDelta(measured, headingDeg);
    const age = mark?.dataAgeMs;
    return {
      atMs: Number.isFinite(Number(mark?.atMs)) ? Number(mark.atMs) : null,
      headingDeg: Number.isFinite(headingDeg) ? headingDeg : null,
      measuredDeg: measured === null ? null : round1(measured),
      deltaDeg: delta === null ? null : round1(delta),
      note: typeof mark?.note === "string" && mark.note.trim() ? mark.note.trim() : null,
      stale,
      dataAgeMs: Number.isFinite(Number(age)) && age !== null && age !== "" ? Number(age) : null,
    };
  });
}

/** Tek damga satırı: `damga 270,0° · ekran 263,4° · sapma 6,6° · Batı`. */
export function headingMarkText(row) {
  const parts = [
    `damga ${row?.headingDeg === null || row?.headingDeg === undefined ? "—" : `${fmt(row.headingDeg)}°`}`,
    `ekran ${row?.measuredDeg === null || row?.measuredDeg === undefined ? "—" : `${fmt(row.measuredDeg)}°`}`,
    `sapma ${row?.deltaDeg === null || row?.deltaDeg === undefined ? "—" : `${fmt(row.deltaDeg)}°`}`,
  ];
  if (row?.note) parts.push(row.note);
  if (row?.stale === true) {
    parts.push(
      row.dataAgeMs === null
        ? "⚠ damga akış sessizken (hiç veri yok)"
        : `⚠ damga akış sessizken (${fmt(row.dataAgeMs / 1000)} s)`
    );
  }
  return parts.join(" · ");
}

/**
 * Kaydın damga satırı (kayıt analizinde tek satır).
 *
 * @param {{marks?:Array, text?:string}} [input]
 */
export function needsRecordingRows(marks = []) {
  const list = Array.isArray(marks) ? marks : [];
  const missing = (value) => value === null || value === undefined || value === "";
  return list.some(
    (mark) => mark?.stale !== true // bayat damga sapmaya girmeyeceği için çözülmez
      && missing(mark?.measuredDeg)
      && Number.isInteger(Number(mark?.rowIndex))
      && Number(mark.rowIndex) >= 0
  );
}

export function headingReferenceLine({ marks = [], text = "" } = {}) {
  const rows = headingMarkRows({
    marks,
    // Gövde YALNIZ gerekliyse ayrıştırılır (damgalar ölçülen açısını taşıyorsa
    // 32 MiB'e kadar kaydı boşuna çözmeyiz).
    rows: needsRecordingRows(marks) ? parseRecordingRows(text) : [],
  });
  if (!rows.length) {
    return {
      rows,
      freshCount: 0,
      staleCount: 0,
      text: "bilinen yön damgası yok — karşılaştırma için kayıt sürerken ⚑ ile damgala",
    };
  }
  const staleCount = rows.filter((row) => row.stale).length;
  const parts = rows.map(headingMarkText);
  // Bayat damga AYRI sayılır: kaç damganın sapmaya katılmadığı görünür olsun.
  if (staleCount > 0) parts.push(`${staleCount} bayat damga sapmaya katılmaz`);
  return {
    rows,
    freshCount: rows.length - staleCount,
    staleCount,
    text: parts.join(" · "),
  };
}

/**
 * Bütünlük satırı (okuma yolunun `integrity` alanından).
 *
 * `null`/`ok: null` → HÜKÜM YOK (eski kayıt/tamamlanmamış) — "sağlam" denmez.
 */
export function integrityLine(integrity) {
  if (!integrity || typeof integrity !== "object") return "";
  const problems = Array.isArray(integrity.problems) ? integrity.problems.filter(Boolean) : [];
  if (integrity.ok === true) {
    const checked = Array.isArray(integrity.checked) ? integrity.checked : [];
    const what = checked.length ? checked.join(" · ") : "künye";
    return `bütünlük: doğrulandı (${what})`;
  }
  if (integrity.ok === false) {
    return `⚠ bütünlük: ${problems.length ? problems.join(" · ") : "doğrulanamadı"}`;
  }
  return `bütünlük: ${integrity.reason || "doğrulanmadı (eski künye)"}`;
}
