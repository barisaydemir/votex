/**
 * Seri port denemesi ("Portu Dene") — ÖLÇÜLEN sonucun metni (saf + testli).
 *
 * Sahada cihaz Bluetooth üzerinden SPP (COM) ile konuşur; doğru port/baud
 * seçimi cihazın kendi programı açılmadan yapılmalı. Ölçüm Rust'tan gelir
 * (`serial_link::probe` → `ProbeResult`: bayt · paket · beklenen süre · ilk
 * baytların base64'ü). Bu modül yalnız yazar: sayı uydurulmaz, "veri gelmedi"
 * ile "port açılamadı" AYRI söylenir.
 */

import { formatStageDuration } from "./linkTrace.js";

/** Örnek önizlemesinin en fazla gösterilen karakter sayısı. */
export const PROBE_SAMPLE_PREVIEW_CHARS = 80;

const BASE64_RE = /^[A-Za-z0-9+/=]+$/;

/**
 * Base64 örneği okunur metne çevirir.
 *
 * Çoğu bayt yazdırılabilirse metin, değilse hex gösterilir (ikili protokolde
 * metin gibi göstermek operatörü yanıltırdı). Bozuk/boş girdi "" döner.
 */
export function decodeProbeSample(sampleB64) {
  if (typeof sampleB64 !== "string" || !sampleB64.trim()) return "";
  if (!BASE64_RE.test(sampleB64.trim())) return "";
  let binary = "";
  try {
    binary = atob(sampleB64.trim());
  } catch {
    return "";
  }
  if (!binary) return "";
  const bytes = Array.from(binary, (ch) => ch.charCodeAt(0) & 0xff);
  const printable = bytes.filter(
    (b) => (b >= 0x20 && b <= 0x7e) || b === 0x0a || b === 0x0d || b === 0x09,
  ).length;
  const asHex = printable / bytes.length < 0.8;
  const text = asHex
    ? bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ")
    : binary.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "·");
  return text.slice(0, PROBE_SAMPLE_PREVIEW_CHARS);
}

/**
 * Deneme satırı: "COM5 · 9600 baud · 2.4 sn dinlendi · 348 bayt (7 paket) geldi — bu port veri veriyor".
 *
 * @param {{port?:string, baud?:number, bytes?:number, chunks?:number, waitedMs?:number, error?:string}|null} result
 * @returns {string}
 */
export function probeResultText(result) {
  if (!result || typeof result !== "object") return "";
  if (typeof result.error === "string" && result.error.trim()) {
    return `Port denemesi: ${result.error.trim()}`;
  }
  const port = String(result.port ?? "").trim();
  const baud = Number(result.baud);
  const head = [port || "port", Number.isFinite(baud) && baud > 0 ? `${baud} baud` : ""]
    .filter(Boolean)
    .join(" · ");
  const waited =
    Number.isFinite(Number(result.waitedMs)) && Number(result.waitedMs) > 0
      ? `${formatStageDuration(Number(result.waitedMs))} dinlendi`
      : "dinlendi";
  const bytes = Number(result.bytes);
  const chunks = Number(result.chunks);
  if (Number.isFinite(bytes) && bytes > 0) {
    const packets = Number.isFinite(chunks) && chunks > 0 ? ` (${chunks} paket)` : "";
    return `${head} · ${waited} · ${bytes} bayt${packets} geldi — bu port veri veriyor`;
  }
  return `${head} · ${waited} · veri gelmedi — port ya da baud yanlış olabilir; cihazın akışı kendi programından başlatılıyor olabilir`;
}

/** Örnek satırı (örnek yoksa boş dize — uydurma örnek yazılmaz). */
export function probeSampleText(result) {
  const sample = decodeProbeSample(result?.sampleB64);
  return sample ? `ilk baytlar: ${sample}` : "";
}

/** Deneme sonucunun durumu: `"ok"` (veri geldi) | `"fail"` (gelmedi/hata). */
export function probeState(result) {
  if (!result || typeof result !== "object") return "fail";
  if (typeof result.error === "string" && result.error.trim()) return "fail";
  return Number(result.bytes) > 0 ? "ok" : "fail";
}
