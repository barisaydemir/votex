/**
 * captureExport.js — YAKALANAN OBJELERİN listesi → CSV / JSON (saf, DOM'suz).
 *
 * Operatör sorusu: "yakaladığım objeler hangileriydi; ne zaman, nerede, cihaz
 * neredeydi?" Liste panelin kendi satırlarından gelir (`panel.analysis.rows`
 * → `row.capture`, bkz. `live/detectionCapture`). Bu modül YENİ ölçüm yapmaz:
 *
 *  - Kaynak tek: satırın `capture` etiketi (zaman + ölçülmüş obje konumu +
 *    ölçülmüş cihaz konumu). Etiket yoksa satır listeye GİRMEZ.
 *  - Eksik konum boş hücre olur; `0` YAZILMAZ (0 sahte konum olurdu).
 *  - Birim kanıtı yoksa hücrede `birim` yazar (`detectionCapture` ile aynı söz).
 *  - Kapı: hiç yakalanan yoksa dosya YAZILMAZ (boş dosya "kayıt" sanılmasın).
 *
 * Biçim `recordingCsv` ile aynı dilde: `;` ayırıcı (Türkçe Excel), ondalık
 * NOKTA (hücreler sayı olarak okunabilsin), BOM'u çağıran ekler.
 *
 * @module captureExport
 */

import { CAPTURE_UNIT_UNKNOWN, captureCaption } from "./detectionCapture.js";

/** JSON kökünde yazan tür — okuyan taraf dosyayı tanısın. */
export const CAPTURE_EXPORT_KIND = "votex-yakalanan";

/** JSON/CSV'nin dürüstlük notu (dosyanın kendisiyle taşınır). */
export const CAPTURE_EXPORT_NOTE =
  "konumlar ÖLÇÜLMÜŞ tarama koordinatıdır; eksik değer boş bırakılır, 0 yazılmaz";

/** CSV ayırıcısı (Türkçe Excel) — `recordingCsv.CSV_SEPARATOR` ile aynı. */
export const CAPTURE_CSV_SEPARATOR = ";";

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const cell = (value) => {
  const text = String(value ?? "");
  if (!text.includes(CAPTURE_CSV_SEPARATOR) && !text.includes("\"") && !/[\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, "\"\"")}"`;
};

const fixed = (value) => {
  const n = finite(value);
  return n === null ? "" : n.toFixed(2);
};

/**
 * Satırlardan yakalama kayıtları — zaman sırasına göre (aynı zaman: liste sırası).
 *
 * @param {Array} rows — `panel.analysis.rows` (her satır `capture` taşıyabilir)
 * @returns {Array<{n:number, type:string, atMs:number, clock:string,
 *   scanX:number|null, scanY:number|null, deviceX:number|null, deviceY:number|null,
 *   unit:string, caption:string}>}
 */
export function captureRecords(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row && typeof row === "object");
  const out = [];
  for (const [position, row] of list.entries()) {
    const tag = row.capture;
    if (!tag || typeof tag !== "object") continue;
    const atMs = finite(tag.atMs);
    // Zaman okunamıyorsa etiket yok sayılır — "şimdi" uydurulmaz.
    if (atMs === null || atMs <= 0) continue;
    const caption = captureCaption(tag);
    if (!caption) continue;
    out.push({
      n: Number.isInteger(row.index) ? row.index + 1 : position + 1,
      type: row.type ? String(row.type) : "",
      atMs,
      clock: String(tag.clock || ""),
      scanX: finite(tag.scanX),
      scanY: finite(tag.scanY),
      deviceX: finite(tag.deviceX),
      deviceY: finite(tag.deviceY),
      unit: tag.unit === "m" ? "m" : CAPTURE_UNIT_UNKNOWN,
      caption,
    });
  }
  out.sort((a, b) => (a.atMs - b.atMs) || (a.n - b.n));
  return out;
}

/**
 * CSV metni: başlık + bir satır / yakalanan obje.
 *
 * Son sütun `etiket` panelde OKUNAN cümlenin aynısıdır (`captureCaption`) —
 * tabloyu okuyan kişi ile ekranı okuyan kişi aynı sözü görsün.
 *
 * @param {Array} records — `captureRecords` çıktısı
 * @returns {string} sonunda yeni satır (kayıt yoksa yalnız başlık)
 */
export function captureCsv(records = []) {
  const list = (Array.isArray(records) ? records : []).filter((r) => r && typeof r === "object");
  const header = [
    "#",
    "tür",
    "yakalandı",
    "yakalandı ms",
    "obje x",
    "obje y",
    "cihaz x",
    "cihaz y",
    "birim",
    "etiket",
  ];
  const lines = [header.map(cell).join(CAPTURE_CSV_SEPARATOR)];
  for (const record of list) {
    lines.push([
      record.n,
      record.type ?? "",
      record.clock ?? "",
      Number.isFinite(Number(record.atMs)) ? Math.round(Number(record.atMs)) : "",
      fixed(record.scanX),
      fixed(record.scanY),
      fixed(record.deviceX),
      fixed(record.deviceY),
      record.unit || CAPTURE_UNIT_UNKNOWN,
      record.caption || "",
    ].map(cell).join(CAPTURE_CSV_SEPARATOR));
  }
  return `${lines.join("\r\n")}\r\n`;
}

/**
 * JSON metni: dosyanın kendisi ne olduğunu söyler (tür + not + kayıtlar).
 *
 * @param {Array} records
 * @param {{name?:string|null, exportedAt?:Date|number|null}} [options]
 * @returns {string} okunur (2 boşluk) JSON
 */
export function captureJson(records = [], { name = null, exportedAt = null } = {}) {
  const list = (Array.isArray(records) ? records : []).filter((r) => r && typeof r === "object");
  const stamp = exportedAt instanceof Date
    ? (Number.isNaN(exportedAt.getTime()) ? null : exportedAt.toISOString())
    : (finite(exportedAt) !== null ? new Date(Number(exportedAt)).toISOString() : null);
  const payload = {
    kind: CAPTURE_EXPORT_KIND,
    version: 1,
    recording: name ? String(name) : null,
    exportedAt: stamp,
    note: CAPTURE_EXPORT_NOTE,
    count: list.length,
    captures: list.map((record) => ({
      n: record.n,
      type: record.type || null,
      atMs: Number.isFinite(Number(record.atMs)) ? Math.round(Number(record.atMs)) : null,
      clock: record.clock || null,
      scanX: finite(record.scanX),
      scanY: finite(record.scanY),
      deviceX: finite(record.deviceX),
      deviceY: finite(record.deviceY),
      unit: record.unit || CAPTURE_UNIT_UNKNOWN,
      label: record.caption || null,
    })),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** Dosya adı tabanı: `votex-yakalanan-YYYYMMDD-HHMM` (saat VERİLİR). */
export function captureExportBase(now = new Date()) {
  const date = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date(0);
  const pad = (v) => String(v).padStart(2, "0");
  return `votex-yakalanan-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

/**
 * Dışa aktarım planı — metinler + dosya adları + kapı.
 *
 * @param {{rows?:Array, name?:string|null, now?:Date}} [input]
 * @returns {{ok:boolean, reason:string, base:string, csvName:string,
 *   jsonName:string, records:Array, csv:string, json:string}}
 */
export function captureExportPlan({ rows = [], name = null, now = new Date() } = {}) {
  const records = captureRecords(rows);
  const base = captureExportBase(now);
  const plan = {
    ok: false,
    reason: "",
    base,
    csvName: `${base}.csv`,
    jsonName: `${base}.json`,
    records,
    csv: "",
    json: "",
  };
  if (records.length === 0) {
    return { ...plan, reason: "yakalanan obje yok — önce bir objeyi kilitleyin (etiket satırı 'yakalandı …')" };
  }
  return {
    ...plan,
    ok: true,
    csv: captureCsv(records),
    json: captureJson(records, { name, exportedAt: now }),
  };
}
