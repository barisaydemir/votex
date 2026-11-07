/**
 * fieldLabels.js — SAHA ETİKETİ modeli (saf, DOM'suz, testli).
 *
 * CANLI 3D'de bir bulgu (boşluk) sahada kontrol edilir: operatör "doğrulandı"
 * ya da "reddedildi" işaretler. Kayıt diske Rust tarafından yazılır
 * (`%APPDATA%\<mod>\field_labels.json`); burada yalnız KİMLİK ve METİN üretilir:
 *
 *   key     → aynı yerin tek satır olması (`kayıt + 0,1 m konum`)
 *   record  → diske gidecek alanlar (konum ZORUNLU)
 *   mark    → satır başındaki ✓ / ✗
 *   note    → panelin yazdığı tek cümle
 *
 * Motor bu dosyayı OKUMAZ: etiket bir tespit kuralı değil, saha notudur.
 * Konumu ölçülmemiş satır etiketlenemez (sahada bulunamayacak bir kayıt
 * "doğrulandı" diye yazılırsa etiket seti yanlış olur).
 */

export const FIELD_VERDICT_CONFIRMED = "confirmed";
export const FIELD_VERDICT_REJECTED = "rejected";

/** Hüküm → operatörün gördüğü sözcük. */
export const FIELD_VERDICT_LABELS = Object.freeze({
  [FIELD_VERDICT_CONFIRMED]: "doğrulandı",
  [FIELD_VERDICT_REJECTED]: "reddedildi",
});

/** Hüküm → satır başındaki kısa işaret (liste metnini uzatmaz). */
export const FIELD_VERDICT_MARKS = Object.freeze({
  [FIELD_VERDICT_CONFIRMED]: "✓",
  [FIELD_VERDICT_REJECTED]: "✗",
});

/**
 * Aynı yerin kimliği: kayıt adı + 0,1 m'ye yuvarlanmış konum.
 *
 * 0,1 m yuvarlama bilinçli: aynı çukurun 3 cm kayması yeni etiket değildir
 * (etiket setinde kopya üretirdi); 0,1 m bu veride hücre boyuyla (0,09–0,15 m)
 * aynı mertebede.
 *
 * @param {{recording?:string, scanX?:number, scanY?:number}} [input]
 * @returns {string} boş dize = konum ölçülmemiş (etiket kurulmaz)
 */
export function fieldLabelKey({ recording = "", scanX, scanY } = {}) {
  // `Number(null) === 0` tuzağı: ölçülmemiş konum "0 m" sanılıp sahte etiket
  // yazılırdı. Eksik değer SAYIYA çevrilmez.
  const x = numeric(scanX);
  const y = numeric(scanY);
  if (x === null || y === null) return "";
  const base = String(recording || "").split(/[\\/]/).pop().trim();
  return `${base}|${x.toFixed(1)}|${y.toFixed(1)}`;
}

/**
 * Diske gidecek etiket kaydı — konum yoksa `null` (uydurma etiket yok).
 *
 * @param {{row?:object, recording?:string, verdict?:string, at?:string}} [input]
 * @returns {object|null}
 */
export function fieldLabelRecord({ row = null, recording = "", verdict = "", at = "" } = {}) {
  const label = FIELD_VERDICT_LABELS[verdict];
  if (!label) return null;
  const source = row && typeof row === "object" ? row : {};
  const key = fieldLabelKey({ recording, scanX: source.scanX, scanY: source.scanY });
  if (!key) return null;
  const number = numeric;
  return {
    key,
    verdict,
    recording: String(recording || "").split(/[\\/]/).pop().trim() || null,
    scanX: number(source.scanX),
    scanY: number(source.scanY),
    widthM: number(source.widthM),
    lengthM: number(source.lengthM),
    depthM: number(source.depthM),
    kind: typeof source.type === "string" && source.type ? source.type : null,
    at: String(at || ""),
  };
}

/**
 * Satırın kayıtlı hükmü (`null` = işaretlenmemiş).
 * @param {Map<string,string>|null} labels — `key → verdict`
 * @param {object} row
 * @param {string} recording
 */
/**
 * Sayıya çevir — eksik/boş/geçersiz değer `null` döner.
 * `Number(null)` ve `Number("")` 0 verdiği için ölçüsüz alan "0 m" olmasın.
 */
function numeric(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function fieldLabelVerdict(labels, row, recording = "") {
  const key = fieldLabelKey({ recording, scanX: row?.scanX, scanY: row?.scanY });
  if (!key) return null;
  const verdict = labels?.get?.(key) ?? null;
  return FIELD_VERDICT_LABELS[verdict] ? verdict : null;
}

/** Satır öneki: "✓ " / "✗ " · işaretsiz satırda boş dize. */
export function fieldLabelMark(labels, row, recording = "") {
  const verdict = fieldLabelVerdict(labels, row, recording);
  return verdict ? `${FIELD_VERDICT_MARKS[verdict]} ` : "";
}

/**
 * Panel notu — tek cümle: sonucu ve dosya yolunu söyler.
 *
 * @param {{saved?:object|null, error?:string|null, verdict?:string|null}} [input]
 * @returns {string}
 */
export function fieldLabelNoteText({ saved = null, error = null, verdict = null } = {}) {
  if (error) return `Etiket kaydedilemedi: ${error}`;
  if (saved && typeof saved === "object") {
    const word = FIELD_VERDICT_LABELS[saved.verdict] || FIELD_VERDICT_LABELS[verdict] || "işaretlendi";
    const count = Number(saved.count);
    const total = Number.isFinite(count) && count > 0 ? ` · dosyada ${count} etiket` : "";
    const action = saved.updated === true ? "güncellendi" : "kaydedildi";
    const where = String(saved.path || "").trim();
    return `${fieldLabelMarkOf(saved.verdict || verdict)}${word} ${action}${total}${where ? ` · ${where}` : ""}`;
  }
  return "Sahada doğrulama: boşluk satırı seç → ✓ doğrulandı / ✗ reddedildi (konumla birlikte dosyaya yazılır)";
}

/**
 * Kayıtlı etiketlerin TEK satırlık özeti (panel ekstra sözcük kurmaz).
 *
 * Sayılar Rust'tan (`field_labels::summary`) gelir; burada yalnız biçimlenir.
 * Okunamadıysa "0 etiket" DENMEZ (sıfır sanılır) — sebep yazılır.
 *
 * @param {{path?:string, confirmed?:number, rejected?:number, total?:number,
 *   error?:string}|null} [summary]
 * @returns {string}
 */
export function fieldLabelSummaryText(summary = null) {
  if (summary && typeof summary === "object" && summary.error) {
    return `Saha etiketleri okunamadı: ${String(summary.error)}`;
  }
  // Tarayıcı derlemesinde depo yok: "0 etiket" denmez, yüzey söylenir.
  if (summary && typeof summary === "object" && summary.bridge === false) {
    return "Saha etiketleri yalnız masaüstü uygulamasında okunur";
  }
  if (!summary || typeof summary !== "object") return "Saha etiketleri: okunuyor…";
  const count = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
  };
  const confirmed = count(summary.confirmed);
  const rejected = count(summary.rejected);
  const path = String(summary.path || "").trim();
  const where = path ? `dosya: ${path}` : "dosya yolu okunamadı";
  if (confirmed + rejected === 0) return `Saha etiketi yok — ${where}`;
  return `Saha etiketleri: ${confirmed} doğrulandı · ${rejected} reddedildi · ${where}`;
}

function fieldLabelMarkOf(verdict) {
  return FIELD_VERDICT_MARKS[verdict] ? `${FIELD_VERDICT_MARKS[verdict]} ` : "";
}
