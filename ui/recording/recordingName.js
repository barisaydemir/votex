/**
 * recordingName.js — KAYDA VERİLEN OPERATÖR ADI (saf, DOM'suz).
 *
 * Kayıt dosyası adı cihazın ürettiği damgadır (`cihaz-ble-20261124-134339-165`);
 * aynı sahada birden çok çekim yapınca hangisinin ne olduğu dosya adından
 * okunamıyordu. Ad bir ÖLÇÜM DEĞİLDİR: yalnız kaydı tanıtır — hüküm, ölçek,
 * eşik değişmez. Ad kaydın YANINDAKİ analiz notunda durur
 * (`RecordingAnalysisNote.name`, Rust) — ikinci bir depo yoktur.
 *
 * Sınır Rust ile AYNI (`session_record::NOTE_NAME_MAX_CHARS`): iki taraf ayrı
 * sayı yazarsa uzun ad diskte kesilirken panelde kesilmezdi.
 */

/** Adın üst sınırı (karakter) — Rust `NOTE_NAME_MAX_CHARS` ile aynı. */
export const RECORDING_NAME_MAX_CHARS = 80;

/** Denetim karakteri mi (Rust `char::is_control` ile aynı kapsam: C0 + C1). */
const isControl = (code) => code < 0x20 || (code >= 0x7f && code <= 0x9f);

/**
 * Adı temizle: denetim karakterleri atılır, kırpılır, sınırda kesilir.
 * Boş/bozuk girdi BOŞ dize döner — ad uydurulmaz.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function normaliseRecordingName(value) {
  const text = typeof value === "string" ? value : "";
  const cleaned = [...text]
    .filter((ch) => !isControl(ch.codePointAt(0) ?? 0))
    .join("");
  return [...cleaned.trim()].slice(0, RECORDING_NAME_MAX_CHARS).join("");
}

/**
 * Kaydın GÖRÜNEN etiketi: ad varsa "ad · dosya", yoksa dosya adı, o da yoksa
 * "kayıt". Panel/künye aynı sözcüğü okur (ikinci bir biçim yazılmaz).
 *
 * @param {unknown} name — operatör adı
 * @param {unknown} fileName — kayıt dosyası adı
 * @returns {string}
 */
export function recordingLabel(name, fileName) {
  const title = normaliseRecordingName(name);
  const file = typeof fileName === "string" ? fileName.trim() : "";
  if (title && file) return `${title} · ${file}`;
  return title || file || "kayıt";
}

/**
 * Dosya adı güvenli biçim (indirilen CSV/PNG adı): yol ayırıcıları ve Windows'ta
 * yasak karakterler "-" olur. Boş sonuç "kayit" — adsız dosya üretilmez.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function fileSafeName(value) {
  const text = normaliseRecordingName(value)
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return text || "kayit";
}
