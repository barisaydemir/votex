/**
 * recordingCsv.js — KAYIT ANALİZİ tablosunu CSV metnine çevirir (saf, DOM'suz).
 *
 * Panel kendi CSV biçimini YAZMAZ: sütun sırası, ayırıcı ve kaçış tek yerde.
 * Ayırıcı `;` (Türkçe Excel varsayılanı); sayılar NOKTA ondalıkla yazılır —
 * hücreler sayı olarak okunabilsin. Dosyaya BOM'u çağıran ekler.
 */

import { VERDICT_LABELS } from "./recordingVerdict.js";
import { APPROVAL_LABEL } from "./recordingApproval.js";

/** CSV ayırıcısı (Türkçe Excel). */
export const CSV_SEPARATOR = ";";

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const cell = (value) => {
  const text = String(value ?? "");
  if (!text.includes(CSV_SEPARATOR) && !text.includes("\"") && !/[\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, "\"\"")}"`;
};

const fixed = (value, digits = 2) => {
  const n = num(value);
  return n === null ? "" : n.toFixed(digits);
};

/**
 * @param {Array} rows — `recordingVerdict().rows`
 * @param {{unit?:string, approved?:Set<number>|null}} [options]
 *   `unit`: `" (m)"` ya da boş · `approved`: ✓ görünen satır indeksleri
 *   (`recordingApproval.approvedRowIndices` — eşleme ikinci kez yapılmaz)
 * @returns {string} başlık + satırlar (sonunda yeni satır)
 */
export function recordingCsv(rows = [], { unit = "", approved = null } = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row && typeof row === "object");
  const header = [
    "#",
    "tür",
    "hüküm",
    "tekrar",
    "kademe",
    `en${unit}`,
    `boy${unit}`,
    `derinlik${unit}`,
    "referans",
    "gerekçe",
    // ONAY: operatörün işaretlediği aday. Hüküm/ölçüm DEĞİLDİR — sözcük
    // `APPROVAL_LABEL`ten gelir (panel/CSV aynı sözcüğü okur).
    "onay",
  ];
  const lines = [header.map(cell).join(CSV_SEPARATOR)];
  for (const row of list) {
    lines.push([
      Number(row.index) + 1,
      row.type ?? "",
      VERDICT_LABELS[row.verdict] || row.verdict || "",
      row.repeatCount ?? "",
      row.tier ?? "",
      fixed(row.widthM),
      fixed(row.lengthM),
      row.depthKnown ? fixed(row.depth) : "",
      row.rangeText || "",
      row.reason || "",
      approved?.has?.(Number(row.index)) ? APPROVAL_LABEL : "",
    ].map(cell).join(CSV_SEPARATOR));
  }
  return `${lines.join("\r\n")}\r\n`;
}
